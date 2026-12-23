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
  Post,
  UnauthorizedException,
  UseGuards,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { InjectRepository } from '@nestjs/typeorm';
import { Throttle, ThrottlerGuard } from '@nestjs/throttler';
import { Transform } from 'class-transformer';
import { IsEmail, IsString, MaxLength, MinLength } from 'class-validator';
import * as bcrypt from 'bcryptjs';
import { Repository } from 'typeorm';
import { User } from './entities';

@Injectable()
export class AuthGuard implements CanActivate {
  constructor(
    private readonly jwt: JwtService,
    @InjectRepository(User) private readonly users: Repository<User>,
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
    const user = await this.users.findOneBy({ id });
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

export const CurrentUser = createParamDecorator(
  (_: unknown, context: ExecutionContext): User => context.switchToHttp().getRequest().user,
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
  @IsString()
  @MinLength(1)
  @MaxLength(100)
  name: string;
}

@Controller('auth')
export class AuthController {
  constructor(
    private readonly jwt: JwtService,
    @InjectRepository(User) private readonly users: Repository<User>,
  ) {}

  @Post('register')
  @UseGuards(ThrottlerGuard)
  @Throttle({ default: { limit: 20, ttl: 60_000 } })
  async register(@Body() dto: RegisterDto) {
    if (await this.users.existsBy({ email: dto.email })) {
      throw new ConflictException('This email is already registered');
    }
    const user = await this.users.save({
      email: dto.email,
      name: dto.name,
      passwordHash: await bcrypt.hash(dto.password, 12),
      role: 'customer',
    });
    return this.session(user.id);
  }

  @Post('login')
  @HttpCode(200)
  @UseGuards(ThrottlerGuard)
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  async login(@Body() dto: LoginDto) {
    const found = await this.users.findOne({
      where: { email: dto.email },
      select: { id: true, passwordHash: true },
    });
    if (!found || !(await bcrypt.compare(dto.password, found.passwordHash))) {
      throw new UnauthorizedException('Wrong email or password');
    }
    return this.session(found.id);
  }

  @Get('me')
  @LoggedIn()
  me(@CurrentUser() user: User) {
    return user;
  }

  private async session(id: number) {
    return {
      token: await this.jwt.signAsync({ sub: id }),
      user: await this.users.findOneByOrFail({ id }),
    };
  }
}
