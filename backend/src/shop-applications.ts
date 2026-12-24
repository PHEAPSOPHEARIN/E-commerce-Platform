// A customer asks to open a shop. An admin approves or rejects the request.
import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpException,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { Throttle, ThrottlerGuard } from '@nestjs/throttler';
import { IsIn, IsOptional, IsString, MaxLength, MinLength } from 'class-validator';
import { DataSource, Not } from 'typeorm';
import { AdminOnly, CurrentUser, LoggedIn } from './auth';
import { ShopApplication, ShopStatus, User } from './entities';
import { isDuplicate, Trim } from './input';
import { PageQuery, skipTake, toPage } from './pagination';

const problem = (status: number, code: string, message: string) =>
  new HttpException({ statusCode: status, code, message }, status);

class ApplyDto {
  @Trim() @IsString() @MinLength(2) @MaxLength(100)
  shopName: string;

  @Trim() @IsString() @MinLength(6) @MaxLength(30)
  phone: string;

  @Trim() @IsString() @MinLength(1) @MaxLength(300)
  address: string;

  @Trim() @IsString() @MinLength(1) @MaxLength(1000)
  description: string;
}

const describe = ({ id, shopName, phone, address, description, status, rejectReason, createdAt }: ShopApplication) =>
  ({ id, shopName, phone, address, description, status, rejectReason, createdAt });

@Controller('shop-applications')
export class ShopApplicationsController {
  constructor(@InjectDataSource() private readonly db: DataSource) {}

  /** Your newest application, or null. */
  @Get('mine')
  @LoggedIn()
  async mine(@CurrentUser() user: User) {
    const found = await this.db.manager.findOne(ShopApplication, {
      where: { userId: user.id },
      order: { createdAt: 'DESC' },
    });
    return { application: found && describe(found) };
  }

  @Post()
  @LoggedIn()
  @UseGuards(ThrottlerGuard)
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  async apply(@CurrentUser() user: User, @Body() dto: ApplyDto) {
    const nameKey = dto.shopName.normalize('NFC').toLowerCase().replace(/\s+/g, ' ');
    try {
      await this.db.manager.insert(ShopApplication, { ...dto, nameKey, userId: user.id });
    } catch (error) {
      // The unique rules decide, so two requests at the same moment cannot both pass.
      if (!isDuplicate(error)) throw error;
      if (await this.db.manager.existsBy(ShopApplication, { userId: user.id, status: Not('rejected') })) {
        throw problem(409, 'application_exists', 'You already sent an application');
      }
      throw problem(409, 'shop_name_taken', 'This shop name is already taken');
    }
    return this.mine(user);
  }
}

class ApplicationQuery extends PageQuery {
  @IsOptional() @IsIn(['pending', 'approved', 'rejected'])
  status?: ShopStatus;
}

// Optional here so that an empty one gets its own error code.
class RejectDto {
  @IsOptional() @IsString() @MaxLength(500)
  reason?: string;
}

@Controller('admin/shop-applications')
@AdminOnly()
export class AdminShopApplicationsController {
  constructor(@InjectDataSource() private readonly db: DataSource) {}

  /** Oldest first. Waiting ones unless another status is asked for. */
  @Get()
  async list(@Query() query: ApplicationQuery) {
    const [found, total] = await this.db.manager.findAndCount(ShopApplication, {
      where: { status: query.status ?? 'pending' },
      relations: { user: true },
      order: { createdAt: 'ASC', id: 'ASC' },
      ...skipTake(query),
    });
    const items = found.map((application) => ({
      ...describe(application),
      applicant: { name: application.user.name, email: application.user.email },
    }));
    return toPage([items, total], query);
  }

  @Post(':id/approve')
  @HttpCode(204)
  async approve(@CurrentUser() admin: User, @Param('id', ParseUUIDPipe) id: string) {
    await this.answer(id, admin, { status: 'approved' });
  }

  @Post(':id/reject')
  @HttpCode(204)
  async reject(@CurrentUser() admin: User, @Param('id', ParseUUIDPipe) id: string, @Body() dto: RejectDto) {
    const rejectReason = dto.reason?.trim();
    if (!rejectReason) throw problem(400, 'reason_required', 'Enter the reason');
    await this.answer(id, admin, { status: 'rejected', rejectReason });
  }

  private async answer(id: string, admin: User, change: { status: ShopStatus; rejectReason?: string }) {
    // Only a waiting application changes, so a second admin's answer does nothing.
    const answered = await this.db.transaction(async (tx) => {
      const done = await tx.update(
        ShopApplication,
        { id, status: 'pending' },
        { ...change, reviewedBy: admin.id, reviewedAt: new Date() },
      );
      if (!done.affected) return false;
      if (change.status === 'approved') {
        const { userId } = await tx.findOneByOrFail(ShopApplication, { id });
        // Staff who open a shop keep their own role.
        await tx.update(User, { id: userId, role: 'customer' }, { role: 'shop' });
      }
      return true;
    });
    if (answered) return;
    if (!(await this.db.manager.existsBy(ShopApplication, { id }))) {
      throw problem(404, 'application_not_found', 'Application not found');
    }
    throw problem(409, 'application_not_waiting', 'This application was already answered');
  }
}
