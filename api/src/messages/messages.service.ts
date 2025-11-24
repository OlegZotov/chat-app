import { Injectable, Logger, NotFoundException } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { FilterQuery, Model, Types } from 'mongoose';
import { ConversationsService } from '../conversations/conversations.service';
import { CreateMessageDto } from './dto/create-message.dto';
import { MessageDto } from './dto/message.dto';
import { MessagesPageDto } from './dto/messages-page.dto';
import { Message, MessageDocument } from './message.schema';

const DEFAULT_LIMIT = 50;
const MAX_LIMIT = 100;

@Injectable()
export class MessagesService {
  constructor(
    @InjectModel(Message.name)
    private readonly messageModel: Model<MessageDocument>,
    private readonly conversationsService: ConversationsService,
  ) {}
  private readonly logger = new Logger(MessagesService.name);

  async createForUser(
    currentUserId: string,
    conversationId: string,
    dto: CreateMessageDto,
  ): Promise<MessageDto> {
    this.logger.log(
      `Create message request user=${currentUserId} conversation=${conversationId}`,
    );
    await this.conversationsService.findByIdForUser(
      conversationId,
      currentUserId,
    );

    const created = await this.messageModel.create({
      conversationId: new Types.ObjectId(conversationId),
      senderId: new Types.ObjectId(currentUserId),
      content: dto.content,
    });

    await this.conversationsService.touchActivity(conversationId);

    this.logger.log(
      `Persisted message id=${created._id?.toString()} conversation=${conversationId} sender=${currentUserId}`,
    );

    return this.mapToDto(created);
  }

  async getPageForConversation(
    userId: string,
    conversationId: string,
    limit?: number,
    cursorId?: string,
  ): Promise<MessagesPageDto> {
    const requestedLimit =
      typeof limit === 'number' && Number.isFinite(limit)
        ? limit
        : DEFAULT_LIMIT;

    const normalizedLimit = Math.min(Math.max(requestedLimit, 1), MAX_LIMIT);

    this.logger.log(
      `Fetching messages for conversation=${conversationId} user=${userId} limit=${normalizedLimit} cursor=${cursorId ?? 'none'}`,
    );
    await this.conversationsService.findByIdForUser(conversationId, userId);

    const filter: FilterQuery<MessageDocument> = {
      conversationId: new Types.ObjectId(conversationId),
    };

    if (cursorId) {
      if (!Types.ObjectId.isValid(cursorId)) {
        throw new NotFoundException('Cursor message not found');
      }

      const cursorMessage = (await this.messageModel
        .findById(cursorId)
        .exec()) as MessageDocument | null;

      if (!cursorMessage) {
        throw new NotFoundException('Cursor message not found');
      }

      if (cursorMessage.conversationId.toString() !== conversationId) {
        throw new NotFoundException('Cursor message not found');
      }

      const cursorObjectId = new Types.ObjectId(cursorMessage._id.toString());

      filter.$or = [
        { createdAt: { $lt: cursorMessage.createdAt } },
        {
          createdAt: cursorMessage.createdAt,
          _id: { $lt: cursorObjectId },
        },
      ];
    }

    const query = this.messageModel
      .find(filter)
      .sort({ createdAt: -1, _id: -1 })
      .limit(normalizedLimit + 1);

    const documents = (await query.exec()) as MessageDocument[];

    const hasMore = documents.length > normalizedLimit;
    const paginated: MessageDocument[] = hasMore
      ? documents.slice(0, normalizedLimit)
      : documents;

    const lastMessage = paginated[paginated.length - 1];
    const nextCursor =
      hasMore && lastMessage ? lastMessage._id.toString() : undefined;

    const items = paginated
      .slice()
      .reverse()
      .map((document) => this.mapToDto(document));

    return {
      items,
      nextCursor,
      hasMore,
    };
  }

  private mapToDto(message: MessageDocument): MessageDto {
    return {
      id: message._id.toString(),
      conversationId: message.conversationId.toString(),
      senderId: message.senderId.toString(),
      content: message.content,
      createdAt: message.createdAt,
      updatedAt: message.updatedAt,
    };
  }
}
