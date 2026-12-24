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
  Headers,
  HttpCode,
  Injectable,
  Post,
  ServiceUnavailableException,
  UnauthorizedException,
  UseGuards,
} from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { Throttle, ThrottlerGuard } from '@nestjs/throttler';
import { Transform } from 'class-transformer';
import { IsEmail, IsString, MaxLength, MinLength } from 'class-validator';
import * as bcrypt from 'bcryptjs';
import { OAuth2Client } from 'google-auth-library';
import { DataSource, LessThan } from 'typeorm';
import { mergeGuestCart } from './cart-store';
import { AuthToken, isStaff, User } from './entities';
import { hashToken, isDuplicate, newToken, Trim } from './input';

const bearer = (header: unknown) => {
  const [scheme, token] = String(header ?? '').split(' ');
  return scheme === 'Bearer' && token ? token : null;
};

const blockedAccount = () => new ForbiddenException({ statusCode: 403, code: 'blocked', message: 'This account is blocked' });

/** Looks up the session. Roles are read each time, so changes apply immediately. */
async function sessionUser(db: DataSource, header: unknown): Promise<User> {
  const token = bearer(header);
  if (!token) throw new UnauthorizedException('Please log in');
  const session = await db.manager.findOne(AuthToken, {
    where: { tokenHash: hashToken(token), kind: 'session' },
    relations: { user: true },
  });
  if (!session || session.expiresAt <= new Date()) throw new UnauthorizedException('Please log in again');
  if (session.user.blocked) throw blockedAccount();
  return session.user;
}

@Injectable()
export class AuthGuard implements CanActivate {
  constructor(@InjectDataSource() private readonly db: DataSource) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest();
    request.user = await sessionUser(this.db, request.headers.authorization);
    return true;
  }
}

/** Visitors may pass. A token that is sent must still be valid. */
@Injectable()
export class OptionalAuthGuard implements CanActivate {
  constructor(@InjectDataSource() private readonly db: DataSource) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest();
    if (request.headers.authorization) {
      request.user = await sessionUser(this.db, request.headers.authorization);
    }
    return true;
  }
}

@Injectable()
export class AdminRoleGuard implements CanActivate {
  canActivate(context: ExecutionContext): boolean {
    if (!isStaff(context.switchToHttp().getRequest().user?.role)) {
      throw new ForbiddenException({ statusCode: 403, code: 'not_admin', message: 'Admin only' });
    }
    return true;
  }
}

@Injectable()
export class MasterRoleGuard implements CanActivate {
  canActivate(context: ExecutionContext): boolean {
    if (context.switchToHttp().getRequest().user?.role !== 'master') {
      throw new ForbiddenException({ statusCode: 403, code: 'not_master', message: 'Master only' });
    }
    return true;
  }
}

export const LoggedIn = () => applyDecorators(UseGuards(AuthGuard));
export const AdminOnly = () => applyDecorators(UseGuards(AuthGuard, AdminRoleGuard));

export const MasterOnly = () => applyDecorators(UseGuards(AuthGuard, MasterRoleGuard));

export const CurrentUser = createParamDecorator(
  (_: unknown, context: ExecutionContext): User => context.switchToHttp().getRequest().user,
);

const normalizeEmail = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim().toLowerCase() : value;

export class LoginDto {
  @Transform(normalizeEmail)
  @IsEmail()
  email: string;

  @IsString()
  @MinLength(8)
  @MaxLength(72)
  password: string;
}

export class RegisterDto extends LoginDto {
  @Trim()
  @IsString()
  @MinLength(1)
  @MaxLength(100)
  name: string;
}

class GoogleDto {
  /** The signed token that Google's button gives the website. */
  @IsString()
  @MaxLength(5000)
  credential: string;
}

export interface GoogleProfile {
  id: string;
  email: string;
  name: string;
  /** Google runs this mailbox (Gmail or Google Workspace). */
  authoritative: boolean;
}

/** Matches no password, so the account can only be opened through Google. */
const NO_PASSWORD = '!';

/** Finds, links or creates the account for a Google profile. Returns the user's id. */
export function signInWithGoogle(db: DataSource, { id, email, name, authoritative }: GoogleProfile) {
  return db.transaction(async (tx) => {
    const linked = await tx.findOneBy(User, { googleId: id });
    if (linked) return linked.id;

    const same = await tx.findOneBy(User, { email });
    if (!same) {
      const { identifiers } = await tx.insert(User, { email, name, googleId: id, passwordHash: NO_PASSWORD });
      return identifiers[0].id as string;
    }
    if (isStaff(same.role) || !authoritative) {
      throw new ConflictException('This email already has an account. Log in with your password.');
    }
    // Registering never proved who owns the email, and Google just did. Whoever
    // chose the old password is logged out and can no longer use it.
    await tx.update(User, same.id, { googleId: id, passwordHash: NO_PASSWORD });
    await tx.delete(AuthToken, { userId: same.id });
    return same.id;
  });
}

/** Checks Google's signature, that the token was made for this website, and that it is current. */
async function googleProfile(credential: string, clientId: string): Promise<GoogleProfile> {
  const refused = new UnauthorizedException('Google sign-in failed');
  const payload = await new OAuth2Client()
    .verifyIdToken({ idToken: credential, audience: clientId })
    .then((ticket) => ticket.getPayload())
    .catch((error) => {
      console.error('Google sign-in:', error.message);
      throw refused;
    });
  if (!payload?.email || !payload.email_verified) throw refused;
  const email = payload.email.toLowerCase();
  return {
    id: payload.sub,
    email,
    name: (payload.name || email.split('@')[0]).slice(0, 100),
    authoritative: email.endsWith('@gmail.com') || !!payload.hd,
  };
}

@Controller('auth')
export class AuthController {
  constructor(@InjectDataSource() private readonly db: DataSource) {}

  @Post('register')
  @UseGuards(ThrottlerGuard)
  @Throttle({ default: { limit: 20, ttl: 60_000 } })
  async register(@Body() dto: RegisterDto, @Headers('x-cart-token') cartToken?: string) {
    const taken = new ConflictException('This email is already registered');
    if (await this.db.manager.existsBy(User, { email: dto.email })) throw taken;
    const passwordHash = await bcrypt.hash(dto.password, 12);
    try {
      const { identifiers } = await this.db.manager.insert(User, {
        email: dto.email,
        name: dto.name,
        passwordHash,
      });
      return this.startSession(identifiers[0].id, cartToken);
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
  async login(@Body() dto: LoginDto, @Headers('x-cart-token') cartToken?: string) {
    const found = await this.db.manager.findOne(User, {
      where: { email: dto.email },
      select: { id: true, passwordHash: true },
    });
    if (!found || !(await bcrypt.compare(dto.password, found.passwordHash))) {
      throw new UnauthorizedException('Wrong email or password');
    }
    return this.startSession(found.id, cartToken);
  }

  /** What the website needs to show Google's button. Null while it is not set up. */
  @Get('google')
  googleSettings() {
    return { clientId: process.env.GOOGLE_CLIENT_ID || null };
  }

  @Post('google')
  @HttpCode(200)
  @UseGuards(ThrottlerGuard)
  @Throttle({ default: { limit: 20, ttl: 60_000 } })
  async google(@Body() dto: GoogleDto, @Headers('x-cart-token') cartToken?: string) {
    const clientId = process.env.GOOGLE_CLIENT_ID;
    if (!clientId) throw new ServiceUnavailableException('Google sign-in is not set up');
    const profile = await googleProfile(dto.credential, clientId);
    return this.startSession(await signInWithGoogle(this.db, profile), cartToken);
  }

  @Post('logout')
  @HttpCode(204)
  @LoggedIn()
  async logout(@Headers('authorization') header: string) {
    await this.db.manager.delete(AuthToken, { tokenHash: hashToken(bearer(header)!) });
  }

  @Get('me')
  @LoggedIn()
  me(@CurrentUser() user: User) {
    return user;
  }

  private async startSession(userId: string, cartToken?: string) {
    if (await this.db.manager.existsBy(User, { id: userId, blocked: true })) throw blockedAccount();
    const token = newToken();
    const days = Number(process.env.SESSION_DAYS || 7);
    await this.db.transaction(async (tx) => {
      await tx.delete(AuthToken, { userId, expiresAt: LessThan(new Date()) });
      await tx.insert(AuthToken, {
        userId,
        kind: 'session',
        tokenHash: hashToken(token),
        expiresAt: new Date(Date.now() + days * 86_400_000),
      });
      if (cartToken) await mergeGuestCart(tx, userId, cartToken);
    });
    return { token, user: await this.db.manager.findOneByOrFail(User, { id: userId }) };
  }
}
