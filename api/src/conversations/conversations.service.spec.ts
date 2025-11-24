import {
  BadRequestException,
  NotFoundException,
  ForbiddenException,
} from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { getModelToken } from '@nestjs/mongoose';
import { Types } from 'mongoose';
import { ConversationsService } from './conversations.service';
import { Conversation } from './conversation.schema';
import { UsersService } from '../users/users.service';

type QueryChain = {
  populate: jest.Mock;
  sort: jest.Mock;
  exec: jest.Mock;
};

describe('ConversationsService', () => {
  let service: ConversationsService;
  const mockModel = {
    findOneAndUpdate: jest.fn() as jest.MockedFunction<() => QueryChain>,
    find: jest.fn() as jest.MockedFunction<() => QueryChain>,
    findById: jest.fn() as jest.MockedFunction<() => QueryChain>,
    findByIdAndUpdate: jest.fn() as jest.MockedFunction<() => QueryChain>,
  };
  const mockUsersService = {
    findById: jest.fn(),
  };

  const buildChain = (value: unknown): QueryChain => {
    const chain: QueryChain = {
      populate: jest.fn().mockReturnThis(),
      sort: jest.fn().mockReturnThis(),
      exec: jest.fn().mockResolvedValue(value),
    };
    return chain;
  };

  const baseTime = new Date('2023-01-01T00:00:00Z');
  const ownerId = new Types.ObjectId();
  const participantId = new Types.ObjectId();
  const outsiderId = new Types.ObjectId();
  const conversationId = new Types.ObjectId().toString();

  const ownerUser = {
    id: ownerId.toString(),
    username: 'owner',
    displayName: 'Owner',
    email: 'owner@example.com',
    createdAt: baseTime,
    updatedAt: baseTime,
  };
  const participantUser = {
    id: participantId.toString(),
    username: 'participant',
    displayName: 'Participant',
    email: 'participant@example.com',
    createdAt: baseTime,
    updatedAt: baseTime,
  };
  const outsiderUser = {
    id: outsiderId.toString(),
    username: 'outsider',
    displayName: 'Outsider',
    email: 'outsider@example.com',
    createdAt: baseTime,
    updatedAt: baseTime,
  };

  const serializedConversation = {
    id: conversationId,
    participants: [ownerUser, participantUser],
    lastMessageAt: baseTime,
    createdAt: baseTime,
    updatedAt: baseTime,
  };

  const buildPopulatedConversationDoc = () => ({
    _id: new Types.ObjectId(conversationId),
    id: conversationId,
    participants: [ownerUser, participantUser],
    lastMessageAt: baseTime,
    createdAt: baseTime,
    updatedAt: baseTime,
    toJSON: jest.fn().mockReturnValue(serializedConversation),
  });

  const buildRawConversationDoc = ({
    participantIds = [ownerId, participantId],
    populatedParticipants = [ownerUser, participantUser],
  }: {
    participantIds?: Types.ObjectId[];
    populatedParticipants?: (typeof ownerUser)[];
  } = {}) => {
    const conversation: any = {
      _id: new Types.ObjectId(conversationId),
      id: conversationId,
      participants: [...participantIds],
      lastMessageAt: baseTime,
      createdAt: baseTime,
      updatedAt: baseTime,
      populate: jest.fn().mockImplementation(function () {
        this.participants = populatedParticipants;
        return Promise.resolve(this);
      }),
      toJSON: jest.fn().mockReturnValue({
        id: conversationId,
        participants: populatedParticipants,
        lastMessageAt: baseTime,
        createdAt: baseTime,
        updatedAt: baseTime,
      }),
    };
    return conversation;
  };

  const buildConversationWithoutUser = () =>
    buildRawConversationDoc({
      participantIds: [participantId, outsiderId],
      populatedParticipants: [participantUser, outsiderUser],
    });

  beforeEach(async () => {
    jest.clearAllMocks();
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        ConversationsService,
        { provide: getModelToken(Conversation.name), useValue: mockModel },
        { provide: UsersService, useValue: mockUsersService },
      ],
    }).compile();

    service = module.get<ConversationsService>(ConversationsService);
  });

  describe('createForUsers', () => {
    it('cannot start a conversation with yourself', async () => {
      await expect(service.createForUsers('owner', 'owner')).rejects.toThrow(
        BadRequestException,
      );
      expect(mockUsersService.findById).not.toHaveBeenCalled();
    });

    it('creates a new conversation with a fresh participant', async () => {
      mockUsersService.findById.mockResolvedValue(participantUser);
      const conversationDoc = buildPopulatedConversationDoc();
      mockModel.findOneAndUpdate.mockReturnValue(buildChain(conversationDoc));

      const result = await service.createForUsers('owner', 'participant');

      expect(mockUsersService.findById).toHaveBeenCalledWith('participant');
      expect(mockModel.findOneAndUpdate).toHaveBeenCalledWith(
        { participantsKey: 'owner|participant' },
        expect.objectContaining({
          $setOnInsert: expect.objectContaining({
            participants: ['owner', 'participant'],
            participantsKey: 'owner|participant',
          }),
        }),
        expect.objectContaining({
          new: true,
          upsert: true,
          setDefaultsOnInsert: true,
        }),
      );
      expect(result).toEqual(serializedConversation);
    });

    it('returns the existing conversation when called twice', async () => {
      mockUsersService.findById.mockResolvedValue(participantUser);
      const conversationDoc = buildPopulatedConversationDoc();
      mockModel.findOneAndUpdate.mockReturnValue(buildChain(conversationDoc));

      const first = await service.createForUsers('owner', 'participant');
      const second = await service.createForUsers('owner', 'participant');

      expect(first).toEqual(serializedConversation);
      expect(second).toEqual(serializedConversation);
      expect(mockModel.findOneAndUpdate).toHaveBeenCalledTimes(2);
    });

    it('throws when the target participant does not exist', async () => {
      mockUsersService.findById.mockRejectedValue(
        new NotFoundException('User not found'),
      );

      await expect(service.createForUsers('owner', 'missing')).rejects.toThrow(
        NotFoundException,
      );
      expect(mockModel.findOneAndUpdate).not.toHaveBeenCalled();
    });
  });

  describe('findAllForUser', () => {
    it('returns only conversations where the user participates', async () => {
      const conversationDoc = buildPopulatedConversationDoc();
      mockModel.find.mockReturnValue(buildChain([conversationDoc]));

      const result = await service.findAllForUser(ownerUser.id);

      expect(mockModel.find).toHaveBeenCalledWith({
        participants: ownerUser.id,
      });
      expect(result).toHaveLength(1);
      expect(result[0].id).toBe(serializedConversation.id);
      const chain = mockModel.find.mock.results[0].value;
      expect(chain.sort).toHaveBeenCalledWith({
        lastMessageAt: -1,
        updatedAt: -1,
      });
      expect(chain.populate).toHaveBeenCalledWith('participants');
    });

    it('returns an empty array when no conversations exist', async () => {
      mockModel.find.mockReturnValue(buildChain([]));

      const result = await service.findAllForUser(ownerUser.id);

      expect(result).toEqual([]);
    });
  });

  describe('findByIdForUser', () => {
    it('returns a conversation when the user participates', async () => {
      const conversationDoc = buildRawConversationDoc();
      const query = buildChain(conversationDoc);
      mockModel.findById.mockReturnValue(query);

      const result = await service.findByIdForUser(
        conversationId,
        ownerUser.id,
      );

      expect(result).toEqual(serializedConversation);
      expect(conversationDoc.populate).toHaveBeenCalledWith('participants');
      expect(query.populate).not.toHaveBeenCalled();
    });

    it('throws NotFound when the conversation is missing', async () => {
      mockModel.findById.mockReturnValue(buildChain(null));

      await expect(
        service.findByIdForUser(conversationId, 'owner'),
      ).rejects.toThrow(NotFoundException);
    });

    it('throws NotFound when the user is not part of the conversation', async () => {
      const conversationDoc = buildConversationWithoutUser();
      const query = buildChain(conversationDoc);
      mockModel.findById.mockReturnValue(query);

      await expect(
        service.findByIdForUser(conversationId, ownerUser.id),
      ).rejects.toThrow(ForbiddenException);
      expect(conversationDoc.populate).not.toHaveBeenCalled();
      expect(query.populate).not.toHaveBeenCalled();
    });

    it('throws NotFound when provided an invalid conversation id', async () => {
      await expect(
        service.findByIdForUser('invalid-id', ownerUser.id),
      ).rejects.toThrow(NotFoundException);
      expect(mockModel.findById).not.toHaveBeenCalled();
    });
  });

  describe('touchActivity', () => {
    it('updates the lastMessageAt timestamp', async () => {
      const query: QueryChain = {
        populate: jest.fn().mockReturnThis(),
        sort: jest.fn().mockReturnThis(),
        exec: jest.fn().mockResolvedValue(null),
      };
      mockModel.findByIdAndUpdate.mockReturnValue(query);

      const timestamp = new Date('2024-01-01T10:00:00Z');
      await service.touchActivity(conversationId, timestamp);

      expect(mockModel.findByIdAndUpdate).toHaveBeenCalledWith(conversationId, {
        lastMessageAt: timestamp,
      });
      expect(query.exec).toHaveBeenCalled();
    });
  });
});
