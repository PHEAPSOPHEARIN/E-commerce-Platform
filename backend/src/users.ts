import { BadRequestException, Body, Controller, Get, NotFoundException, Param, Patch, Query } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { IsIn, IsInt, IsOptional, Max, Min } from 'class-validator';
import { DataSource } from 'typeorm';
import { describeUsers, loadPrincipal, Principal, publicUser } from './access';
import { AdminOnly, CurrentUser } from './auth';
import { Role, RoleUser, User } from './entities';
import { IdPipe, MAX_ID } from './input';
import { PageQuery, skipTake, toPage } from './pagination';

class UserRoleDto {
  @IsIn(['customer', 'staff', 'admin'])
  role: 'customer' | 'staff' | 'admin';

  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(MAX_ID)
  roleId?: number;
}

@Controller('users')
@AdminOnly()
export class UsersController {
  constructor(@InjectDataSource() private readonly db: DataSource) {}

  @Get()
  async list(@Query() query: PageQuery) {
    const [users, total] = await this.db.manager.findAndCount(User, {
      order: { id: 'DESC' },
      ...skipTake(query),
    });
    const described = await describeUsers(this.db.manager, users);
    return toPage([described.map((user) => user.public), total], query);
  }

  /** Replaces all of the user's roles with the chosen one. */
  @Patch(':id/role')
  async setRole(@CurrentUser() me: Principal, @Param('id', IdPipe) id: number, @Body() dto: UserRoleDto) {
    // Stops the last admin from locking everyone out.
    if (me.id === id) throw new BadRequestException('You cannot change your own role');
    await this.db.transaction(async (tx) => {
      if (!(await tx.existsBy(User, { id }))) throw new NotFoundException('User not found');

      let role: Role | null;
      if (dto.role === 'staff') {
        role = dto.roleId ? await tx.findOneBy(Role, { id: dto.roleId }) : null;
        if (!role || role.name === 'admin' || role.name === 'customer') {
          throw new BadRequestException('Choose a role for this staff member');
        }
      } else {
        role = await tx.findOneByOrFail(Role, { name: dto.role });
      }
      await tx.delete(RoleUser, { userId: id });
      await tx.insert(RoleUser, { userId: id, roleId: role.id, assignedBy: me.id });
    });
    const user = await loadPrincipal(this.db.manager, id);
    if (!user) throw new NotFoundException('User not found');
    return publicUser(user);
  }
}
