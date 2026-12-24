import {
  BadRequestException,
  Body,
  Controller,
  Get,
  NotFoundException,
  Param,
  ParseUUIDPipe,
  Patch,
  Query,
} from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { IsIn } from 'class-validator';
import { DataSource } from 'typeorm';
import { AdminOnly, CurrentUser } from './auth';
import { Role, User } from './entities';
import { PageQuery, skipTake, toPage } from './pagination';

class UserRoleDto {
  @IsIn(['customer', 'admin'])
  role: Role;
}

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
  async setRole(@CurrentUser() me: User, @Param('id', ParseUUIDPipe) id: string, @Body() dto: UserRoleDto) {
    // Stops the last admin from locking everyone out.
    if (me.id === id) throw new BadRequestException('You cannot change your own role');
    const changed = await this.db.manager.update(User, id, { role: dto.role });
    if (!changed.affected) throw new NotFoundException('User not found');
    return this.db.manager.findOneByOrFail(User, { id });
  }
}
