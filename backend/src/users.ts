import {
  BadRequestException,
  Body,
  ConflictException,
  Controller,
  Delete,
  Get,
  HttpCode,
  NotFoundException,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { PartialType } from '@nestjs/mapped-types';
import * as bcrypt from 'bcryptjs';
import { IsBoolean, IsIn } from 'class-validator';
import { DataSource, QueryFailedError } from 'typeorm';
import { AdminOnly, CurrentUser, MasterOnly, RegisterDto } from './auth';
import { AuthToken, Order, Role, ShopApplication, User } from './entities';
import { isDuplicate } from './input';
import { PageQuery, skipTake, toPage } from './pagination';

class UserRoleDto {
  /** `shop` is not chosen here: approving a shop application gives it. */
  @IsIn(['customer', 'admin', 'master'])
  role: Role;
}

class CreateUserDto extends RegisterDto {
  @IsIn(['customer', 'admin', 'master'])
  role: Role;
}

/** Name, email and password. Each one may be left out. */
class UpdateUserDto extends PartialType(RegisterDto) {}

class BlockDto {
  @IsBoolean()
  blocked: boolean;
}

const emailTaken = (error: unknown) => (isDuplicate(error) ? new ConflictException('This email is already registered') : error);
/** Orders and shops are records of sales, so their owner is never deleted. */
const inUse = () => new ConflictException('This account has orders or a shop. Block it instead.');

@Controller('users')
@AdminOnly()
export class UsersController {
  constructor(@InjectDataSource() private readonly db: DataSource) {}

  @Get()
  async list(@Query() query: PageQuery) {
    const found = await this.db.manager.findAndCount(User, {
      order: { createdAt: 'DESC', id: 'ASC' },
      ...skipTake(query),
    });
    return toPage(found, query);
  }

  @Patch(':id/role')
  @MasterOnly()
  async setRole(@CurrentUser() me: User, @Param('id', ParseUUIDPipe) id: string, @Body() dto: UserRoleDto) {
    // Stops the last master from locking everyone out.
    if (me.id === id) throw new BadRequestException('You cannot change your own role');
    // The owner of an approved shop goes back to being a shop, not a plain customer.
    const owner = await this.db.manager.existsBy(ShopApplication, { userId: id, status: 'approved' });
    const role = dto.role === 'customer' && owner ? 'shop' : dto.role;
    const changed = await this.db.manager.update(User, id, { role });
    if (!changed.affected) throw new NotFoundException('User not found');
    return this.db.manager.findOneByOrFail(User, { id });
  }

  @Post()
  @MasterOnly()
  async create(@Body() { password, ...dto }: CreateUserDto) {
    const passwordHash = await bcrypt.hash(password, 12);
    try {
      const { identifiers } = await this.db.manager.insert(User, { ...dto, passwordHash });
      return this.db.manager.findOneByOrFail(User, { id: identifiers[0].id });
    } catch (error) {
      throw emailTaken(error);
    }
  }

  @Patch(':id')
  @MasterOnly()
  async update(@CurrentUser() me: User, @Param('id', ParseUUIDPipe) id: string, @Body() { password, name, email }: UpdateUserDto) {
    const change: Partial<User> = {};
    if (name) change.name = name;
    if (email) change.email = email;
    if (password) change.passwordHash = await bcrypt.hash(password, 12);
    await this.find(id);
    try {
      if (Object.keys(change).length) await this.db.manager.update(User, id, change);
    } catch (error) {
      throw emailTaken(error);
    }
    // A new password logs the account out everywhere, except the master doing it.
    if (password && id !== me.id) await this.db.manager.delete(AuthToken, { userId: id });
    return this.find(id);
  }

  @Patch(':id/block')
  @MasterOnly()
  async block(@CurrentUser() me: User, @Param('id', ParseUUIDPipe) id: string, @Body() { blocked }: BlockDto) {
    if (me.id === id) throw new BadRequestException('You cannot block your own account');
    await this.find(id);
    await this.db.manager.update(User, id, { blocked });
    if (blocked) await this.db.manager.delete(AuthToken, { userId: id });
    return this.find(id);
  }

  @Delete(':id')
  @HttpCode(204)
  @MasterOnly()
  async remove(@CurrentUser() me: User, @Param('id', ParseUUIDPipe) id: string) {
    if (me.id === id) throw new BadRequestException('You cannot delete your own account');
    await this.find(id);
    const used =
      (await this.db.manager.existsBy(Order, { userId: id })) ||
      (await this.db.manager.existsBy(ShopApplication, { userId: id, status: 'approved' }));
    if (used) throw inUse();
    try {
      await this.db.manager.delete(User, id);
    } catch (error) {
      // The database also refuses while anything still points at the account.
      if (error instanceof QueryFailedError && (error.driverError as { code?: string }).code === '23503') throw inUse();
      throw error;
    }
  }

  private async find(id: string) {
    const user = await this.db.manager.findOneBy(User, { id });
    if (!user) throw new NotFoundException('User not found');
    return user;
  }
}
