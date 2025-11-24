import { Injectable, Logger, UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import * as bcrypt from 'bcrypt';
import { UsersService } from '../users/users.service';
import { UserDocument } from '../users/user.schema';
import { AuthRegisterDto } from './dto/auth-register.dto';
import { AuthLoginDto } from './dto/auth-login.dto';
import { AuthResponseDto } from './dto/auth-response.dto';
import { UserPublicDto } from '../users/dto/user-public.dto';

@Injectable()
export class AuthService {
  private readonly logger = new Logger(AuthService.name);

  constructor(
    private readonly usersService: UsersService,
    private readonly jwtService: JwtService,
  ) {}

  async register(dto: AuthRegisterDto): Promise<AuthResponseDto> {
    const createdUser = await this.usersService.create(dto);

    this.logger.log(
      `User registered: ${createdUser.username} (${createdUser.email})`,
    );

    const accessToken = this.jwtService.sign({
      sub: createdUser.id,
      username: createdUser.username,
    });

    return {
      accessToken,
      user: createdUser,
    };
  }

  async login(dto: AuthLoginDto): Promise<AuthResponseDto> {
    const user = await this.validateUser(dto.username, dto.password);
    if (!user) {
      this.logger.warn(`Login failed for username: ${dto.username}`);
      throw new UnauthorizedException('Invalid credentials');
    }

    this.logger.log(`User logged in: ${user.username}`);

    const accessToken = this.jwtService.sign({
      sub: user._id.toString(),
      username: user.username,
    });

    const userPublic = this.toPublicDto(user);
    return {
      accessToken,
      user: userPublic,
    };
  }

  async validateUser(
    username: string,
    password: string,
  ): Promise<UserDocument | null> {
    const user = await this.usersService.findByUsernameWithPassword(username);

    if (!user) {
      return null;
    }

    const isPasswordValid = await bcrypt.compare(password, user.passwordHash);
    if (!isPasswordValid) {
      return null;
    }

    return user;
  }

  private toPublicDto(user: UserDocument): UserPublicDto {
    if (!user._id) {
      throw new Error('Unable to resolve user id');
    }

    const createdAt = user.createdAt;
    const updatedAt = user.updatedAt;

    if (!createdAt || !updatedAt) {
      throw new Error('User timestamps are missing');
    }

    return {
      id: user._id.toString(),
      username: user.username,
      displayName: user.displayName,
      email: user.email,
      createdAt,
      updatedAt,
    };
  }
}
