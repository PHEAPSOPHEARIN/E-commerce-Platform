import {
  applyDecorators,
  Body,
  CanActivate,
  ConflictException,
  Controller,
  createParamDecorator,
  ExecutionContext,
  ForbiddenException,
  Get,
  HttpCode,
  Injectable,
  mixin,
  Post,
  UnauthorizedException,
  UseGuards,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { InjectDataSource } from '@nestjs/typeorm';
import { Throttle, ThrottlerGuard } from '@nestjs/throttler';
import { Transform } from 'class-transformer';
import { IsEmail, IsString, MaxLength, MinLength } from 'class-validator';
import * as bcrypt from 'bcryptjs';
import { DataSource } from 'typeorm';
import { loadPrincipal, PermissionName, Principal, publicUser } from './access';
import { Role, RoleUser, User } from './entities';
import { isDuplicate, Trim } from './input';

@Injectable()
export class AuthGuard implements CanActivate {
  constructor(
    private readonly jwt: JwtService,
    @InjectDataSource() private readonly db: DataSource,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest();
    const [scheme, token] = (request.headers.authorization ?? '').split(' ');
    if (scheme !== 'Bearer' || !token) throw new UnauthorizedException('Please log in');

    let id: number;
    try {
      id = (await this.jwt.verifyAsync<{ sub: number }>(token)).sub;
    } catch {
      throw new UnauthorizedException('Please log in again');
    }
    // Read the user each time so role changes apply immediately.
    const user = await loadPrincipal(this.db.manager, id);
    if (!user) throw new UnauthorizedException('Please log in again');
    request.user = user;
    return true;
  }
}

@Injectable()
export class AdminRoleGuard implements CanActivate {
  canActivate(context: ExecutionContext): boolean {
    if (context.switchToHttp().getRequest().user?.role !== 'admin') {
      throw new ForbiddenException('Admin only');
    }
    return true;
  }
}

export const LoggedIn = () => applyDecorators(UseGuards(AuthGuard));
export const AdminOnly = () => applyDecorators(UseGuards(AuthGuard, AdminRoleGuard));

/** Lets in admins, and staff whose role has the permission (any staff if none is named). */
function permissionGuard(permission?: PermissionName) {
  @Injectable()
  class PermissionGuard implements CanActivate {
    canActivate(context: ExecutionContext): boolean {
      const user: Principal | undefined = context.switchToHttp().getRequest().user;
      if (user?.role === 'admin') return true;
      if (user?.role === 'staff' && (!permission || user.permissions.has(permission))) return true;
      throw new ForbiddenException('You do not have permission to do this');
    }
  }
  return mixin(PermissionGuard);
}

export const Can = (permission: PermissionName) =>
  applyDecorators(UseGuards(AuthGuard, permissionGuard(permission)));
export const StaffOnly = () => applyDecorators(UseGuards(AuthGuard, permissionGuard()));

export const CurrentUser = createParamDecorator(
  (_: unknown, context: ExecutionContext): Principal => context.switchToHttp().getRequest().user,
);

const normalizeEmail = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim().toLowerCase() : value;

class LoginDto {
  @Transform(normalizeEmail)
  @IsEmail()
  email: string;

  @IsString()
  @MinLength(8)
  @MaxLength(72)
  password: string;
}

class RegisterDto extends LoginDto {
  @Trim()
  @IsString()
  @MinLength(1)
  @MaxLength(100)
  name: string;
}

@Controller('auth')
export class AuthController {
  constructor(
    private readonly jwt: JwtService,
    @InjectDataSource() private readonly db: DataSource,
  ) {}

  @Post('register')
  @UseGuards(ThrottlerGuard)
  @Throttle({ default: { limit: 20, ttl: 60_000 } })
  async register(@Body() dto: RegisterDto) {
    const taken = new ConflictException('This email is already registered');
    if (await this.db.manager.existsBy(User, { email: dto.email })) throw taken;
    const [firstName, ...rest] = dto.name.split(/\s+/);
    const passwordHash = await bcrypt.hash(dto.password, 12);
    try {
      const id = await this.db.transaction(async (tx) => {
        const user = await tx.save(
          tx.create(User, { email: dto.email, firstName, lastName: rest.join(' '), passwordHash }),
        );
        const role = await tx.findOneByOrFail(Role, { name: 'customer' });
        await tx.insert(RoleUser, { userId: user.id, roleId: role.id });
        return user.id;
      });
      return this.session(id);
    } catch (error) {
      // Two sign-ups at once both pass the check above; the unique column stops the second.
      if (isDuplicate(error)) throw taken;
      throw error;
    }
  }

  @Post('login')
  @HttpCode(200)
  @UseGuards(ThrottlerGuard)
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  async login(@Body() dto: LoginDto) {
    const found = await this.db.manager.findOne(User, {
      where: { email: dto.email, isActive: true },
      select: { id: true, passwordHash: true },
    });
    if (!found || !(await bcrypt.compare(dto.password, found.passwordHash))) {
      throw new UnauthorizedException('Wrong email or password');
    }
    return this.session(found.id);
  }

  @Get('me')
  @LoggedIn()
  me(@CurrentUser() user: Principal) {
    return publicUser(user);
  }

  private async session(id: number) {
    return {
      token: await this.jwt.signAsync({ sub: id }),
      user: publicUser((await loadPrincipal(this.db.manager, id))!),
    };
  }
}
