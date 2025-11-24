import {
  ConflictException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { FilterQuery, Model, Types, isValidObjectId } from 'mongoose';
import { User, UserDocument } from './user.schema';
import { UserPublicDto } from './dto/user-public.dto';
import { CreateUserWithPasswordDto } from './dto/create-user-with-password.dto';
import { ListUsersQueryDto } from './dto/list-users-query.dto';
import { UsersListResponseDto } from './dto/users-list-response.dto';
import * as bcrypt from 'bcrypt';
import escapeStringRegexp from 'escape-string-regexp';

type LeanUser = UserPublicDto & {
  _id?: Types.ObjectId;
  id?: string;
};
type UserSource = LeanUser | UserDocument;

@Injectable()
export class UsersService {
  private readonly saltRounds = 10;
  private readonly logger = new Logger(UsersService.name);

  constructor(
    @InjectModel(User.name) private readonly userModel: Model<UserDocument>,
  ) {}

  async validateUsernameUniqueness(
    username: string,
    excludeId?: string,
  ): Promise<void> {
    const query: FilterQuery<UserDocument> = { username };
    if (excludeId) {
      query._id = { $ne: excludeId };
    }
    const exists = await this.userModel.findOne(query).lean().exec();
    if (exists) {
      throw new ConflictException('Username is already taken');
    }
  }

  async validateEmailUniqueness(
    email: string | undefined,
    excludeId?: string,
  ): Promise<void> {
    if (!email) return;
    const query: FilterQuery<UserDocument> = { email };
    if (excludeId) {
      query._id = { $ne: excludeId };
    }
    const exists = await this.userModel.findOne(query).lean().exec();
    if (exists) {
      throw new ConflictException('Email is already taken');
    }
  }

  private toPublic(user: UserSource): UserPublicDto {
    const id = user._id?.toString();
    if (!id) {
      throw new Error('Unable to resolve user id');
    }

    const createdAt = user.createdAt;
    const updatedAt = user.updatedAt;
    if (!createdAt || !updatedAt) {
      throw new Error('User timestamps are missing');
    }

    return {
      id,
      username: user.username,
      displayName: user.displayName,
      email: user.email,
      createdAt,
      updatedAt,
    };
  }

  async create(
    createUserDto: CreateUserWithPasswordDto,
  ): Promise<UserPublicDto> {
    this.logger.log(`Creating user account username=${createUserDto.username}`);
    await this.validateUsernameUniqueness(createUserDto.username);
    await this.validateEmailUniqueness(createUserDto.email);

    const passwordHash = await bcrypt.hash(
      createUserDto.password,
      this.saltRounds,
    );

    const created = await this.userModel.create({
      username: createUserDto.username,
      displayName: createUserDto.displayName,
      email: createUserDto.email,
      passwordHash,
    });
    this.logger.log(
      `User created id=${created._id?.toString()} username=${created.username}`,
    );
    return this.toPublic(created);
  }

  async findAll(
    options: ListUsersQueryDto = {},
  ): Promise<UsersListResponseDto> {
    const query: FilterQuery<LeanUser> = {};
    if (options.search) {
      const escapedSearch = escapeStringRegexp(options.search);
      query.$or = [
        { username: { $regex: escapedSearch, $options: 'i' } },
        { displayName: { $regex: escapedSearch, $options: 'i' } },
        { email: { $regex: escapedSearch, $options: 'i' } },
      ];
    }

    const limit = Math.min(options.limit ?? 20, 100);
    const page = options.page && options.page > 0 ? options.page : 1;
    const skip = (page - 1) * limit;
    this.logger.log(
      `Listing users search=${options.search ?? 'none'} page=${page} limit=${limit}`,
    );

    const [docs, total] = await Promise.all([
      this.userModel
        .find<LeanUser>(query)
        .lean()
        .skip(skip)
        .limit(limit)
        .exec(),
      this.userModel.countDocuments(query).exec(),
    ]);

    const items = docs.map((doc) => this.toPublic(doc));

    return {
      items,
      meta: {
        total,
        page,
        limit,
        pages: Math.ceil(total / limit),
      },
    };
  }

  async findById(id: string): Promise<UserPublicDto> {
    this.logger.log(`Fetching user profile id=${id}`);
    if (!isValidObjectId(id)) {
      throw new NotFoundException('User not found');
    }
    const doc = await this.userModel.findById<LeanUser>(id).lean().exec();
    if (!doc) throw new NotFoundException('User not found');
    return this.toPublic(doc);
  }

  async findByUsername(username: string): Promise<UserPublicDto> {
    this.logger.log(`Fetching user profile username=${username}`);
    const doc = await this.userModel
      .findOne<LeanUser>({ username })
      .lean()
      .exec();
    if (!doc) throw new NotFoundException('User not found');
    return this.toPublic(doc);
  }

  async findByUsernameWithPassword(
    username: string,
  ): Promise<UserDocument | null> {
    this.logger.debug(`Loading credentials for username=${username}`);
    return this.userModel.findOne({ username }).select('+passwordHash').exec();
  }
}
