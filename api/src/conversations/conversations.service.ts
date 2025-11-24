import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import { UserPublicDto } from '../users/dto/user-public.dto';
import { UsersService } from '../users/users.service';
import { Conversation, ConversationDocument } from './conversation.schema';
import { ConversationDto } from './dto/conversation.dto';

type PopulatedUser = UserPublicDto & {
  _id?: Types.ObjectId;
};

type PopulatedConversation = ConversationDocument & {
  participants: PopulatedUser[];
};

@Injectable()
export class ConversationsService {
  private readonly logger = new Logger(ConversationsService.name);

  constructor(
    @InjectModel(Conversation.name)
    private readonly conversationModel: Model<ConversationDocument>,
    private readonly usersService: UsersService,
  ) {}

  async createForUsers(
    currentUserId: string,
    participantId: string,
  ): Promise<ConversationDto> {
    this.logger.log(
      `Creating conversation (self=${currentUserId === participantId ? 'yes' : 'no'}) between users ${currentUserId} and ${participantId}`,
    );
    if (currentUserId === participantId) {
      this.logger.warn('Attempted to create a conversation with the same user');
      throw new BadRequestException(
        'Cannot start a conversation with yourself',
      );
    }

    await this.usersService.findById(participantId);

    const participantsKey = this.buildParticipantsKey(
      currentUserId,
      participantId,
    );

    const conversation = (await this.conversationModel
      .findOneAndUpdate(
        { participantsKey },
        {
          $setOnInsert: {
            participants: [currentUserId, participantId],
            lastMessageAt: new Date(),
            participantsKey,
          },
        },
        {
          new: true,
          upsert: true,
          setDefaultsOnInsert: true,
        },
      )
      .populate('participants')
      .exec()) as PopulatedConversation | null;

    if (!conversation) {
      this.logger.error('Conversation lookup failed unexpectedly after upsert');
      throw new NotFoundException('Conversation not found');
    }

    const participantIds = (conversation.participants as PopulatedUser[])
      .map((user) => user._id?.toString() ?? user.id ?? 'unknown')
      .join(',');

    this.logger.log(
      `Conversation ready id=${conversation._id.toString()} participants=${participantIds}`,
    );

    return this.mapToDto(conversation);
  }

  async findAllForUser(userId: string): Promise<ConversationDto[]> {
    this.logger.log(`Listing conversations for user=${userId}`);
    const conversations = await this.conversationModel
      .find({ participants: userId })
      .sort({ lastMessageAt: -1, updatedAt: -1 })
      .populate('participants')
      .exec();

    return (conversations as PopulatedConversation[]).map((conversation) =>
      this.mapToDto(conversation),
    );
  }

  async findByIdForUser(
    conversationId: string,
    userId: string,
  ): Promise<ConversationDto> {
    this.logger.log(
      `Loading conversation id=${conversationId} for user=${userId}`,
    );
    if (!Types.ObjectId.isValid(conversationId)) {
      this.logger.warn(
        `Invalid conversationId format for user ${userId}: ${conversationId}`,
      );
      throw new NotFoundException('Conversation not found');
    }

    const conversation = await this.conversationModel
      .findById(conversationId)
      .exec();

    if (!conversation) {
      throw new NotFoundException('Conversation not found');
    }

    if (!this.isParticipant(conversation, userId)) {
      throw new ForbiddenException(
        'You are not a participant of this conversation',
      );
    }

    const populatedConversation = (await conversation.populate(
      'participants',
    )) as PopulatedConversation;

    return this.mapToDto(populatedConversation);
  }

  async touchActivity(
    conversationId: string,
    at: Date = new Date(),
  ): Promise<void> {
    this.logger.debug(
      `Touching activity for conversation id=${conversationId} at=${at.toISOString()}`,
    );
    await this.conversationModel
      .findByIdAndUpdate(conversationId, { lastMessageAt: at })
      .exec();
  }

  private isParticipant(
    conversation: ConversationDocument,
    userId: string,
  ): boolean {
    const normalized = userId.toString();

    return (conversation.participants ?? []).some(
      (participantId) => participantId?.toString() === normalized,
    );
  }

  private mapToDto(conversation: PopulatedConversation): ConversationDto {
    const participants = conversation.participants as PopulatedUser[];
    const participantDtos = participants.map((user) => this.mapToUserDto(user));

    return {
      id: conversation._id.toString(),
      participants: participantDtos,
      createdAt: conversation.createdAt,
      updatedAt: conversation.updatedAt,
      lastMessageAt: conversation.lastMessageAt,
    };
  }

  private mapToUserDto(user: PopulatedUser): UserPublicDto {
    const id = user._id?.toString() ?? user.id;
    if (!id) {
      throw new Error('Unable to resolve participant id');
    }

    return {
      id,
      username: user.username,
      displayName: user.displayName,
      email: user.email,
      createdAt: user.createdAt,
      updatedAt: user.updatedAt,
    };
  }

  private buildParticipantsKey(userA: string, userB: string): string {
    return [userA, userB].sort().join('|');
  }
}
