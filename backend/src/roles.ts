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
  Post,
  Put,
} from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { ArrayUnique, IsIn, IsString, MaxLength, MinLength } from 'class-validator';
import { DataSource, EntityManager, In, Not } from 'typeorm';
import { describeRole, GROUPS, PERMISSION_GROUPS, PermissionGroup, SYSTEM_ROLES } from './access';
import { AdminOnly } from './auth';
import { Permission, PermissionRole, Role, RoleUser } from './entities';
import { IdPipe, isDuplicate, Trim } from './input';

class RoleDto {
  @Trim()
  @IsString()
  @MinLength(1)
  @MaxLength(50)
  name: string;

  @IsIn(GROUPS, { each: true })
  @ArrayUnique()
  permissions: PermissionGroup[];
}

const RELATIONS = { grants: { permission: true } } as const;

const sentence = (name: string) => {
  const [area, action] = name.split('.');
  const words = `${action} ${area}`.replace(/_/g, ' ');
  return words[0].toUpperCase() + words.slice(1);
};

/** Sets the ticked groups. Permissions outside every group (e.g. reviews.approve) are kept. */
async function grant(db: EntityManager, roleId: number, groups: PermissionGroup[]) {
  const managed: string[] = Object.values(PERMISSION_GROUPS).flat();
  const old = await db.find(Permission, { where: { name: In(managed) } });
  if (old.length) await db.delete(PermissionRole, { roleId, permissionId: In(old.map((p) => p.id)) });

  for (const group of groups) {
    for (const name of PERMISSION_GROUPS[group]) {
      const permission =
        (await db.findOneBy(Permission, { name })) ??
        (await db.save(
          db.create(Permission, {
            name,
            displayName: sentence(name),
            group: group[0].toUpperCase() + group.slice(1),
          }),
        ));
      await db.insert(PermissionRole, { roleId, permissionId: permission.id });
    }
  }
}

// Only admins: whoever can edit roles can give themself any permission.
@Controller('roles')
@AdminOnly()
export class RolesController {
  constructor(@InjectDataSource() private readonly db: DataSource) {}

  /** Staff roles. "Admin" and "Customer" are fixed choices, so they are not listed. */
  @Get()
  async list() {
    const roles = await this.db.manager.find(Role, {
      where: { name: Not(In(['admin', 'customer'])) },
      relations: RELATIONS,
      order: { displayName: 'ASC' },
    });
    return roles.map(describeRole);
  }

  @Post()
  async create(@Body() dto: RoleDto) {
    if (SYSTEM_ROLES.includes(dto.name.toLowerCase())) {
      throw new ConflictException(`${dto.name} already exists`);
    }
    return this.save(dto, (tx) => tx.save(tx.create(Role, { name: dto.name, displayName: dto.name })));
  }

  @Put(':id')
  async update(@Param('id', IdPipe) id: number, @Body() dto: RoleDto) {
    const role = await this.find(id);
    const renamed = dto.name !== role.displayName;
    if (renamed && SYSTEM_ROLES.includes(role.name)) {
      throw new BadRequestException('This role cannot be renamed');
    }
    return this.save(dto, async (tx) => {
      if (renamed) await tx.update(Role, id, { name: dto.name, displayName: dto.name });
      return role;
    });
  }

  @Delete(':id')
  @HttpCode(204)
  async remove(@Param('id', IdPipe) id: number) {
    const role = await this.find(id);
    if (SYSTEM_ROLES.includes(role.name)) throw new BadRequestException('This role cannot be deleted');
    if (await this.db.manager.existsBy(RoleUser, { roleId: id })) {
      throw new ConflictException('Some users still have this role');
    }
    await this.db.manager.delete(Role, id);
  }

  private async find(id: number) {
    const role = await this.db.manager.findOneBy(Role, { id });
    if (!role || role.name === 'admin' || role.name === 'customer') {
      throw new NotFoundException('Role not found');
    }
    return role;
  }

  private async save(dto: RoleDto, write: (tx: EntityManager) => Promise<Role>) {
    try {
      return await this.db.transaction(async (tx) => {
        const { id } = await write(tx);
        await grant(tx, id, dto.permissions);
        return describeRole(await tx.findOneOrFail(Role, { where: { id }, relations: RELATIONS }));
      });
    } catch (error) {
      if (isDuplicate(error)) throw new ConflictException(`${dto.name} already exists`);
      throw error;
    }
  }
}
