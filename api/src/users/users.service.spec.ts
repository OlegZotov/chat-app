import { ConflictException, NotFoundException } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { getModelToken } from '@nestjs/mongoose';
import * as bcrypt from 'bcrypt';
import { Types } from 'mongoose';
import { UsersService } from './users.service';
import { User } from './user.schema';
import { CreateUserWithPasswordDto } from './dto/create-user-with-password.dto';
import escapeStringRegexp from 'escape-string-regexp';

type ModelQuery = {
  lean: jest.Mock;
  exec: jest.Mock;
};

type FindQueryChain = ModelQuery & {
  skip: jest.Mock;
  limit: jest.Mock;
};

type MockUserModel = {
  findOne: jest.Mock<ModelQuery>;
  create: jest.Mock;
  findById: jest.Mock<ModelQuery>;
  find: jest.Mock<FindQueryChain>;
  countDocuments: jest.Mock;
};

jest.mock('bcrypt');

describe('UsersService', () => {
  let service: UsersService;
  let mockModel: MockUserModel;

  const buildLeanQuery = (value: unknown): ModelQuery => {
    const query: ModelQuery = {
      lean: jest.fn().mockReturnThis(),
      exec: jest.fn().mockResolvedValue(value),
    };
    return query;
  };

  const buildFindChain = (value: unknown): FindQueryChain => {
    const chain: FindQueryChain = {
      lean: jest.fn().mockReturnThis(),
      skip: jest.fn().mockReturnThis(),
      limit: jest.fn().mockReturnThis(),
      exec: jest.fn().mockResolvedValue(value),
    };
    return chain;
  };

  const buildCountQuery = (value: unknown) => ({
    exec: jest.fn().mockResolvedValue(value),
  });

  beforeEach(async () => {
    mockModel = {
      findOne: jest.fn(),
      create: jest.fn(),
      findById: jest.fn(),
      find: jest.fn(),
      countDocuments: jest.fn(),
    };

    jest.clearAllMocks();
    (bcrypt.hash as jest.Mock).mockReset();

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        UsersService,
        { provide: getModelToken(User.name), useValue: mockModel },
      ],
    }).compile();

    service = module.get<UsersService>(UsersService);
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  describe('create', () => {
    it('creates a user when username and email are unique', async () => {
      const usernameValidator = jest
        .spyOn(service, 'validateUsernameUniqueness')
        .mockResolvedValue();
      const emailValidator = jest
        .spyOn(service, 'validateEmailUniqueness')
        .mockResolvedValue();

      const saved = {
        _id: new Types.ObjectId(),
        username: 'new-user',
        displayName: 'New User',
        email: 'new@example.com',
        createdAt: new Date(),
        updatedAt: new Date(),
        toObject: () => ({
          id: 'new-id',
          username: 'new-user',
          displayName: 'New User',
          email: 'new@example.com',
          createdAt: new Date(),
          updatedAt: new Date(),
        }),
      };
      mockModel.create.mockResolvedValue(saved);
      (bcrypt.hash as jest.Mock).mockResolvedValue('secure-hash');

      const dto: CreateUserWithPasswordDto = {
        username: 'new-user',
        displayName: 'New User',
        email: 'new@example.com',
        password: 'password123',
      };

      const result = await service.create(dto);

      expect(usernameValidator).toHaveBeenCalledWith(dto.username);
      expect(emailValidator).toHaveBeenCalledWith(dto.email);
      expect(bcrypt.hash).toHaveBeenCalledWith('password123', 10);
      expect(mockModel.create).toHaveBeenCalledWith({
        username: dto.username,
        displayName: dto.displayName,
        email: dto.email,
        passwordHash: 'secure-hash',
      });
      expect(result.username).toBe(dto.username);
      expect(result.email).toBe(dto.email);
    });

    it('throws when the username validator rejects', async () => {
      const conflict = new ConflictException();
      jest
        .spyOn(service, 'validateUsernameUniqueness')
        .mockRejectedValue(conflict);
      const emailValidator = jest
        .spyOn(service, 'validateEmailUniqueness')
        .mockResolvedValue();

      await expect(
        service.create({
          username: 'existing',
          displayName: 'User',
          email: 'unique@example.com',
          password: 'password123',
        } as CreateUserWithPasswordDto),
      ).rejects.toThrow(ConflictException);
      expect(emailValidator).not.toHaveBeenCalled();
      expect(mockModel.create).not.toHaveBeenCalled();
    });

    it('throws when the email validator rejects', async () => {
      jest.spyOn(service, 'validateUsernameUniqueness').mockResolvedValue();
      jest
        .spyOn(service, 'validateEmailUniqueness')
        .mockRejectedValue(new ConflictException());

      await expect(
        service.create({
          username: 'another',
          displayName: 'User',
          email: 'taken@example.com',
          password: 'password123',
        } as CreateUserWithPasswordDto),
      ).rejects.toThrow(ConflictException);
      expect(mockModel.create).not.toHaveBeenCalled();
    });
  });

  describe('findAll', () => {
    it('returns paginated users with default options', async () => {
      const docs = [
        {
          _id: new Types.ObjectId(),
          username: 'user-one',
          displayName: 'User One',
          email: 'one@example.com',
          createdAt: new Date(),
          updatedAt: new Date(),
        },
      ];
      const chain = buildFindChain(docs);
      mockModel.find.mockReturnValue(chain);
      mockModel.countDocuments.mockReturnValue(buildCountQuery(1));

      const result = await service.findAll();

      expect(mockModel.find).toHaveBeenCalledWith({});
      expect(chain.skip).toHaveBeenCalledWith(0);
      expect(chain.limit).toHaveBeenCalledWith(20);
      expect(mockModel.countDocuments).toHaveBeenCalledWith({});
      expect(result.items[0].id).toBe(docs[0]._id.toString());
      expect(result.meta).toEqual({
        total: 1,
        page: 1,
        limit: 20,
        pages: 1,
      });
    });

    it('applies search filters, limit clamp, and pagination info', async () => {
      const search = 'special+name';
      const escapedSearch = escapeStringRegexp(search);
      const docs = [
        {
          _id: new Types.ObjectId(),
          username: 'special-user',
          displayName: 'Special User',
          email: 'special@example.com',
          createdAt: new Date(),
          updatedAt: new Date(),
        },
      ];
      const chain = buildFindChain(docs);
      const options = { search, limit: 150, page: 3 };
      mockModel.find.mockReturnValue(chain);
      mockModel.countDocuments.mockReturnValue(buildCountQuery(250));

      const result = await service.findAll(options);
      const expectedQuery = {
        $or: [
          { username: { $regex: escapedSearch, $options: 'i' } },
          { displayName: { $regex: escapedSearch, $options: 'i' } },
          { email: { $regex: escapedSearch, $options: 'i' } },
        ],
      };

      expect(mockModel.find).toHaveBeenCalledWith(expectedQuery);
      expect(chain.skip).toHaveBeenCalledWith(200);
      expect(chain.limit).toHaveBeenCalledWith(100);
      expect(mockModel.countDocuments).toHaveBeenCalledWith(expectedQuery);
      expect(result.items[0].username).toBe('special-user');
      expect(result.meta).toEqual({
        total: 250,
        page: 3,
        limit: 100,
        pages: 3,
      });
    });
  });

  describe('validateUsernameUniqueness', () => {
    it('throws when a user with that username already exists', async () => {
      mockModel.findOne.mockImplementationOnce(() =>
        buildLeanQuery({ _id: 'existing' }),
      );

      await expect(
        service.validateUsernameUniqueness('existing'),
      ).rejects.toThrow(ConflictException);
    });

    it('resolves when the username is unique', async () => {
      mockModel.findOne.mockImplementationOnce(() => buildLeanQuery(null));

      await expect(
        service.validateUsernameUniqueness('new-user'),
      ).resolves.toBeUndefined();
    });

    it('excludes a provided id from the uniqueness check', async () => {
      mockModel.findOne.mockImplementationOnce(() => buildLeanQuery(null));

      await service.validateUsernameUniqueness('me', 'exclude-id');

      expect(mockModel.findOne).toHaveBeenCalledWith({
        username: 'me',
        _id: { $ne: 'exclude-id' },
      });
    });
  });

  describe('validateEmailUniqueness', () => {
    it('returns early when no email is provided', async () => {
      await expect(
        service.validateEmailUniqueness(undefined),
      ).resolves.toBeUndefined();
      expect(mockModel.findOne).not.toHaveBeenCalled();
    });

    it('resolves when the email is unique', async () => {
      mockModel.findOne.mockImplementationOnce(() => buildLeanQuery(null));

      await expect(
        service.validateEmailUniqueness('new@example.com'),
      ).resolves.toBeUndefined();
    });

    it('throws when a user with that email already exists', async () => {
      mockModel.findOne.mockImplementationOnce(() =>
        buildLeanQuery({ _id: 'existing' }),
      );

      await expect(
        service.validateEmailUniqueness('taken@example.com'),
      ).rejects.toThrow(ConflictException);
    });

    it('excludes a provided id from the uniqueness check', async () => {
      mockModel.findOne.mockImplementationOnce(() => buildLeanQuery(null));

      await service.validateEmailUniqueness('me@example.com', 'exclude-id');

      expect(mockModel.findOne).toHaveBeenCalledWith({
        email: 'me@example.com',
        _id: { $ne: 'exclude-id' },
      });
    });
  });

  describe('findById', () => {
    it('returns a user when it exists', async () => {
      const id = new Types.ObjectId().toString();
      const doc = {
        _id: new Types.ObjectId(id),
        username: 'found',
        displayName: 'Found User',
        email: 'found@example.com',
        createdAt: new Date(),
        updatedAt: new Date(),
      };
      mockModel.findById.mockImplementationOnce(() => buildLeanQuery(doc));

      const result = await service.findById(id);

      expect(result.id).toBe(id);
      expect(result.username).toBe('found');
    });

    it('throws NotFoundException when user is missing', async () => {
      const id = new Types.ObjectId().toString();
      mockModel.findById.mockImplementationOnce(() => buildLeanQuery(null));

      await expect(service.findById(id)).rejects.toThrow(NotFoundException);
    });

    it('throws NotFoundException when the id format is invalid', async () => {
      await expect(service.findById('invalid')).rejects.toThrow(
        NotFoundException,
      );
      expect(mockModel.findById).not.toHaveBeenCalled();
    });
  });

  describe('findByUsername', () => {
    it('returns the user when found', async () => {
      const doc = {
        _id: new Types.ObjectId(),
        username: 'byname',
        displayName: 'By Name',
        email: 'byname@example.com',
        createdAt: new Date(),
        updatedAt: new Date(),
      };
      mockModel.findOne.mockImplementationOnce(() => buildLeanQuery(doc));

      const result = await service.findByUsername('byname');

      expect(result.username).toBe('byname');
    });

    it('throws when the username does not exist', async () => {
      mockModel.findOne.mockImplementationOnce(() => buildLeanQuery(null));

      await expect(service.findByUsername('missing')).rejects.toThrow(
        NotFoundException,
      );
    });
  });

  describe('findByUsernameWithPassword', () => {
    it('returns the user document when found', async () => {
      const userDoc = {
        _id: new Types.ObjectId(),
        username: 'with-password',
        passwordHash: 'secret-hash',
      };
      const query = {
        select: jest.fn().mockReturnThis(),
        exec: jest.fn().mockResolvedValue(userDoc),
      };
      mockModel.findOne.mockReturnValue(query as any);

      const result = await service.findByUsernameWithPassword(userDoc.username);

      expect(mockModel.findOne).toHaveBeenCalledWith({
        username: userDoc.username,
      });
      expect(query.select).toHaveBeenCalledWith('+passwordHash');
      expect(result).toBe(userDoc);
    });

    it('returns null when no matching user exists', async () => {
      const query = {
        select: jest.fn().mockReturnThis(),
        exec: jest.fn().mockResolvedValue(null),
      };
      mockModel.findOne.mockReturnValue(query as any);

      const result = await service.findByUsernameWithPassword('missing');

      expect(result).toBeNull();
    });
  });
});
