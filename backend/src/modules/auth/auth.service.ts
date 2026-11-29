import {
  BadRequestException,
  ConflictException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import bcrypt from 'bcryptjs';
import { DatabaseService } from '../../database/database.service.js';
import { AccountStatus, UserRole } from './auth.types.js';
import { LoginDto } from './dto/login.dto.js';
import { RegisterDto } from './dto/register.dto.js';

interface UserRow {
  id: string;
  email: string;
  display_name: string;
  role: UserRole;
  account_status: AccountStatus;
  password_hash: string | null;
}

@Injectable()
export class AuthService {
  constructor(
    private readonly database: DatabaseService,
    private readonly jwt: JwtService,
  ) {}

  async register(input: RegisterDto) {
    const email = input.email.trim().toLowerCase();
    const role = input.role ?? UserRole.DRIVER;
    if (role === UserRole.ADMIN) {
      throw new BadRequestException('Admin accounts cannot be self-registered');
    }
    const passwordHash = await bcrypt.hash(input.password, 12);

    try {
      const result = await this.database.query<UserRow>(
        `INSERT INTO users (email, display_name, role, password_hash)
         VALUES ($1, $2, $3, $4)
         RETURNING id, email, display_name, role, account_status, password_hash`,
        [email, input.displayName.trim(), role, passwordHash],
      );

      return this.createSession(result.rows[0]);
    } catch (error) {
      if ((error as { code?: string }).code === '23505') {
        throw new ConflictException('An account with this email already exists');
      }

      throw error;
    }
  }

  async login(input: LoginDto) {
    const result = await this.database.query<UserRow>(
      `SELECT id, email, display_name, role, account_status, password_hash
       FROM users
       WHERE email = $1`,
      [input.email.trim().toLowerCase()],
    );
    const user = result.rows[0];

    if (
      !user ||
      user.account_status !== AccountStatus.ACTIVE ||
      !user.password_hash ||
      !(await bcrypt.compare(input.password, user.password_hash))
    ) {
      throw new UnauthorizedException('Invalid email or password');
    }

    return this.createSession(user);
  }

  async getCurrentUser(userId: string) {
    const result = await this.database.query<UserRow>(
      `SELECT id, email, display_name, role, account_status, password_hash
       FROM users
       WHERE id = $1 AND account_status = 'ACTIVE'`,
      [userId],
    );
    const user = result.rows[0];
    if (!user) {
      throw new UnauthorizedException('Account is not active');
    }

    return this.publicUser(user);
  }

  private createSession(user: UserRow) {
    return {
      accessToken: this.jwt.sign({
        sub: user.id,
        email: user.email,
        role: user.role,
      }),
      user: this.publicUser(user),
    };
  }

  private publicUser(user: UserRow) {
    return {
      id: user.id,
      email: user.email,
      displayName: user.display_name,
      role: user.role,
    };
  }
}
