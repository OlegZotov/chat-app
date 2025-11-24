import { ForbiddenException, NotFoundException } from '@nestjs/common';
import { Types } from 'mongoose';
import { ConversationsService } from '../conversations/conversations.service';
import { MessageDocument } from './message.schema';
import { MessagesService } from './messages.service';

type QueryStub = {
  sort: jest.Mock;
  limit: jest.Mock;
  exec: jest.Mock;
};

describe('MessagesService', () => {
  let service: MessagesService;
  let messageModel: {
    create: jest.Mock;
    find: jest.Mock;
    findById: jest.Mock;
  };
  let conversationsService: {
    findByIdForUser: jest.Mock;
    touchActivity: jest.Mock;
  };

  const conversationId = new Types.ObjectId().toHexString();
  const userId = new Types.ObjectId().toHexString();

  const buildMessage = (
    overrides: Partial<MessageDocument> = {},
  ): MessageDocument => {
    const base = {
      _id: new Types.ObjectId(),
      conversationId: new Types.ObjectId(conversationId),
      senderId: new Types.ObjectId(userId),
      content: 'content',
      createdAt: new Date(),
      updatedAt: new Date(),
    } as MessageDocument;

    return { ...base, ...overrides } as MessageDocument;
  };

  const createQueryStub = (): QueryStub => {
    const query: QueryStub = {
      sort: jest.fn().mockReturnThis(),
      limit: jest.fn().mockReturnThis(),
      exec: jest.fn(),
    };
    messageModel.find.mockReturnValue(query);
    return query;
  };

  beforeEach(() => {
    messageModel = {
      create: jest.fn(),
      find: jest.fn(),
      findById: jest.fn(),
    };
    conversationsService = {
      findByIdForUser: jest.fn().mockResolvedValue({}),
      touchActivity: jest.fn(),
    };

    service = new MessagesService(
      messageModel as unknown as any,
      conversationsService as unknown as ConversationsService,
    );
  });

  describe('createForUser', () => {
    it('creates a message when the user participates and updates activity', async () => {
      const dto = { content: 'hello' };
      const created = buildMessage({ content: dto.content });
      messageModel.create.mockResolvedValue(created);

      const result = await service.createForUser(userId, conversationId, dto);

      expect(conversationsService.findByIdForUser).toHaveBeenCalledWith(
        conversationId,
        userId,
      );
      expect(messageModel.create).toHaveBeenCalledWith(
        expect.objectContaining({
          conversationId: expect.any(Types.ObjectId),
          senderId: expect.any(Types.ObjectId),
          content: dto.content,
        }),
      );
      expect(conversationsService.touchActivity).toHaveBeenCalledWith(
        conversationId,
      );
      expect(result.content).toBe(dto.content);
      expect(result.senderId).toBe(created.senderId.toString());
    });

    it('propagates NotFound when the conversation is missing', async () => {
      conversationsService.findByIdForUser.mockRejectedValue(
        new NotFoundException('missing'),
      );

      await expect(
        service.createForUser(userId, conversationId, { content: 'hi' }),
      ).rejects.toThrow(NotFoundException);
    });

    it('throws Forbidden when the user is not part of the conversation', async () => {
      conversationsService.findByIdForUser.mockRejectedValue(
        new ForbiddenException('not part'),
      );

      await expect(
        service.createForUser(userId, conversationId, { content: 'hi' }),
      ).rejects.toThrow(ForbiddenException);
      expect(messageModel.create).not.toHaveBeenCalled();
      expect(conversationsService.touchActivity).not.toHaveBeenCalled();
    });
  });

  describe('getPageForConversation', () => {
    it('returns the latest page of messages without a cursor', async () => {
      const query = createQueryStub();
      const newest = buildMessage({
        createdAt: new Date('2024-02-01T00:00:00Z'),
        content: 'newest',
      });
      const middle = buildMessage({
        createdAt: new Date('2024-01-15T00:00:00Z'),
        content: 'middle',
      });
      const oldest = buildMessage({
        createdAt: new Date('2024-01-01T00:00:00Z'),
        content: 'oldest',
      });
      query.exec.mockResolvedValue([newest, middle, oldest]);

      const page = await service.getPageForConversation(
        userId,
        conversationId,
        2,
      );

      expect(conversationsService.findByIdForUser).toHaveBeenCalledWith(
        conversationId,
        userId,
      );
      expect(messageModel.find).toHaveBeenCalledWith(
        expect.objectContaining({
          conversationId: expect.any(Types.ObjectId),
        }),
      );
      expect(query.sort).toHaveBeenCalledWith({ createdAt: -1, _id: -1 });
      expect(query.limit).toHaveBeenCalledWith(3);
      expect(page.hasMore).toBe(true);
      expect(page.nextCursor).toBe(middle._id.toString());
      expect(page.items.map((item) => item.content)).toEqual([
        'middle',
        'newest',
      ]);
    });

    it('returns older messages when a cursor is provided', async () => {
      const cursorMessage = buildMessage({
        createdAt: new Date('2024-02-10T00:00:00Z'),
      });
      messageModel.findById.mockReturnValue({
        exec: jest.fn().mockResolvedValue(cursorMessage),
      });

      const query = createQueryStub();
      const older = buildMessage({
        createdAt: new Date('2024-02-01T00:00:00Z'),
        content: 'older',
      });
      const oldest = buildMessage({
        createdAt: new Date('2024-01-15T00:00:00Z'),
        content: 'oldest',
      });
      query.exec.mockResolvedValue([older, oldest]);

      const page = await service.getPageForConversation(
        userId,
        conversationId,
        2,
        cursorMessage._id.toString(),
      );

      expect(messageModel.findById).toHaveBeenCalledWith(
        cursorMessage._id.toString(),
      );
      const filter = messageModel.find.mock.calls[0][0];
      expect(filter.$or).toEqual([
        { createdAt: { $lt: cursorMessage.createdAt } },
        {
          createdAt: cursorMessage.createdAt,
          _id: { $lt: cursorMessage._id },
        },
      ]);
      expect(page.hasMore).toBe(false);
      expect(page.items.map((item) => item.content)).toEqual([
        'oldest',
        'older',
      ]);
    });

    it('propagates forbidden when the user is not a participant', async () => {
      conversationsService.findByIdForUser.mockRejectedValue(
        new ForbiddenException('forbidden'),
      );

      await expect(
        service.getPageForConversation(userId, conversationId),
      ).rejects.toThrow(ForbiddenException);
      expect(messageModel.find).not.toHaveBeenCalled();
    });

    it('throws when the cursor identifier is invalid', async () => {
      await expect(
        service.getPageForConversation(userId, conversationId, 2, 'invalid'),
      ).rejects.toThrow(NotFoundException);
      expect(messageModel.findById).not.toHaveBeenCalled();
    });

    it('throws when the cursor message cannot be resolved', async () => {
      messageModel.findById.mockReturnValue({
        exec: jest.fn().mockResolvedValue(null),
      });

      await expect(
        service.getPageForConversation(
          userId,
          conversationId,
          2,
          new Types.ObjectId().toString(),
        ),
      ).rejects.toThrow(NotFoundException);
    });
  });
});
