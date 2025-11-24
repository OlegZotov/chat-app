import { ConflictException, UnauthorizedException } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { JwtService } from '@nestjs/jwt';
import * as bcrypt from 'bcrypt';
import { Types } from 'mongoose';
import { AuthService } from './auth.service';
import { UsersService } from '../users/users.service';
import { AuthRegisterDto } from './dto/auth-register.dto';

jest.mock('bcrypt');

describe('AuthService', () => {
  let service: AuthService;
  let mockUsersService: {
    create: jest.Mock;
    findByUsernameWithPassword: jest.Mock;
  };
  let mockJwtService: {
    sign: jest.Mock;
  };

  const buildUser = () => {
    const id = new Types.ObjectId('507f1f77bcf86cd799439011');
    return {
      _id: id,
      username: 'loginuser',
      displayName: 'Login User',
      email: 'login@example.com',
      passwordHash: 'hashed-password',
      createdAt: new Date('2024-01-01T00:00:00Z'),
      updatedAt: new Date('2024-01-02T00:00:00Z'),
    };
  };

  beforeEach(async () => {
    mockUsersService = {
      create: jest.fn(),
      findByUsernameWithPassword: jest.fn(),
    };
    mockJwtService = {
      sign: jest.fn().mockReturnValue('signed-token'),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        AuthService,
        { provide: UsersService, useValue: mockUsersService },
        { provide: JwtService, useValue: mockJwtService },
      ],
    }).compile();

    service = module.get<AuthService>(AuthService);
    mockUsersService.create.mockReset();
    mockUsersService.findByUsernameWithPassword.mockReset();
    (bcrypt.compare as jest.Mock).mockReset();
  });

  describe('register', () => {
    it('creates a user and returns an auth response', async () => {
      const dto: AuthRegisterDto = {
        username: 'testuser',
        email: 'test@example.com',
        displayName: 'Test User',
        password: 'password123',
      };
      const createdUser = {
        id: 'user-id',
        username: dto.username,
        email: dto.email,
        displayName: dto.displayName,
        createdAt: new Date(),
        updatedAt: new Date(),
      };

      mockUsersService.create.mockResolvedValue(createdUser);

      const result = await service.register(dto);

      expect(mockUsersService.create).toHaveBeenCalledWith(dto);
      expect(mockJwtService.sign).toHaveBeenCalledWith({
        sub: createdUser.id,
        username: createdUser.username,
      });
      expect(result.accessToken).toBe('signed-token');
      expect(result.user).toEqual(createdUser);
    });

    it('propagates conflicts from the user service', async () => {
      const dto: AuthRegisterDto = {
        username: 'conflict',
        email: 'yes@example.com',
        displayName: 'Conflict United',
        password: 'password123',
      };
      mockUsersService.create.mockRejectedValue(
        new ConflictException('Username already taken'),
      );

      await expect(service.register(dto)).rejects.toThrow(ConflictException);
    });
  });

  describe('validateUser', () => {
    it('returns the document when credentials match', async () => {
      const mockUser = buildUser();
      mockUsersService.findByUsernameWithPassword.mockResolvedValue(mockUser);
      (bcrypt.compare as jest.Mock).mockResolvedValue(true);

      const result = await service.validateUser(
        mockUser.username,
        'password123',
      );

      expect(result).toBe(mockUser);
      expect(bcrypt.compare).toHaveBeenCalledWith(
        'password123',
        mockUser.passwordHash,
      );
    });

    it('returns null when no user exists', async () => {
      mockUsersService.findByUsernameWithPassword.mockResolvedValue(null);

      const result = await service.validateUser('missing', 'password123');

      expect(result).toBeNull();
      expect(bcrypt.compare).not.toHaveBeenCalled();
    });

    it('returns null when the password is invalid', async () => {
      const mockUser = buildUser();
      mockUsersService.findByUsernameWithPassword.mockResolvedValue(mockUser);
      (bcrypt.compare as jest.Mock).mockResolvedValue(false);

      const result = await service.validateUser(mockUser.username, 'wrong');

      expect(result).toBeNull();
    });
  });

  describe('login', () => {
    it('returns a token and public user when credentials are valid', async () => {
      const mockUser = buildUser();
      mockUsersService.findByUsernameWithPassword.mockResolvedValue(mockUser);
      (bcrypt.compare as jest.Mock).mockResolvedValue(true);

      const result = await service.login({
        username: mockUser.username,
        password: 'password123',
      });

      expect(mockUsersService.findByUsernameWithPassword).toHaveBeenCalledWith(
        mockUser.username,
      );
      expect(mockJwtService.sign).toHaveBeenCalledWith({
        sub: mockUser._id.toString(),
        username: mockUser.username,
      });
      expect(result.user.id).toBe(mockUser._id.toString());
      expect(result.user).not.toHaveProperty('passwordHash');
      expect(result.accessToken).toBe('signed-token');
    });

    it('throws when the user is missing', async () => {
      mockUsersService.findByUsernameWithPassword.mockResolvedValue(null);

      await expect(
        service.login({ username: 'missing', password: 'password123' }),
      ).rejects.toThrow(UnauthorizedException);
      expect(mockJwtService.sign).not.toHaveBeenCalled();
    });

    it('throws when the password is wrong', async () => {
      const mockUser = buildUser();
      mockUsersService.findByUsernameWithPassword.mockResolvedValue(mockUser);
      (bcrypt.compare as jest.Mock).mockResolvedValue(false);

      await expect(
        service.login({ username: mockUser.username, password: 'wrong' }),
      ).rejects.toThrow(UnauthorizedException);
      expect(mockJwtService.sign).not.toHaveBeenCalled();
    });
  });
});
