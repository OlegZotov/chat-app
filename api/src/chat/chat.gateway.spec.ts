import { JwtService } from '@nestjs/jwt';
import { Server, Socket } from 'socket.io';
import { ChatGateway } from './chat.gateway';
import { ConversationsService } from '../conversations/conversations.service';
import { MessageDto } from '../messages/dto/message.dto';
import { MessagesService } from '../messages/messages.service';

describe('ChatGateway', () => {
  let gateway: ChatGateway;
  let jwtService: { verify: jest.Mock };
  let messagesService: { createForUser: jest.Mock };
  let conversationsService: { findByIdForUser: jest.Mock };
  let serverEmit: jest.Mock;

  beforeEach(() => {
    jwtService = { verify: jest.fn() };
    messagesService = { createForUser: jest.fn() };
    conversationsService = { findByIdForUser: jest.fn() };

    gateway = new ChatGateway(
      jwtService as unknown as JwtService,
      messagesService as unknown as MessagesService,
      conversationsService as unknown as ConversationsService,
    );

    serverEmit = jest.fn();
    const server = {
      to: jest.fn().mockReturnValue({ emit: serverEmit }),
    } as unknown as Server;
    gateway['server'] = server;
  });

  describe('handleConnection', () => {
    it('registers socket user when the token is valid', () => {
      const client = {
        handshake: {
          auth: { token: 'valid-token' },
          headers: {},
        },
        disconnect: jest.fn(),
      } as unknown as Socket;

      jwtService.verify.mockReturnValue({ sub: 'user-id', username: 'user' });

      gateway.handleConnection(client);

      expect(jwtService.verify).toHaveBeenCalledWith('valid-token');
      expect(gateway['socketUsers'].get(client)).toEqual({
        userId: 'user-id',
        username: 'user',
      });
      expect((client.data as { user?: unknown }).user).toEqual({
        userId: 'user-id',
        username: 'user',
      });
      expect(client.disconnect).not.toHaveBeenCalled();
    });

    it('disconnects when the token is missing', () => {
      const client = {
        handshake: { auth: {}, headers: {} },
        disconnect: jest.fn(),
      } as unknown as Socket;

      gateway.handleConnection(client);

      expect(client.disconnect).toHaveBeenCalledWith(true);
      expect(gateway['socketUsers'].has(client)).toBe(false);
    });

    it('disconnects when the token is invalid', () => {
      const client = {
        handshake: {
          auth: { token: 'bad-token' },
          headers: {},
        },
        disconnect: jest.fn(),
      } as unknown as Socket;

      jwtService.verify.mockImplementation(() => {
        throw new Error('invalid');
      });

      gateway.handleConnection(client);

      expect(client.disconnect).toHaveBeenCalledWith(true);
      expect(gateway['socketUsers'].has(client)).toBe(false);
    });
  });

  describe('handleSendMessage', () => {
    it('creates a message and broadcasts it to the conversation room', async () => {
      const client: Socket = {
        handshake: {
          auth: { token: 'valid-token' },
          headers: {},
        },
        disconnect: jest.fn(),
      } as unknown as Socket;

      jwtService.verify.mockReturnValue({
        sub: 'sender-id',
        username: 'sender',
      });
      gateway.handleConnection(client);

      const message: MessageDto = {
        id: 'msg-1',
        conversationId: 'conversation-1',
        senderId: 'sender-id',
        content: 'hello',
        createdAt: new Date(),
        updatedAt: new Date(),
      };
      messagesService.createForUser.mockResolvedValue(message);

      const ack = jest.fn();

      const result = await gateway.handleSendMessage(
        { conversationId: message.conversationId, content: message.content },
        client,
        ack,
      );

      expect(messagesService.createForUser).toHaveBeenCalledWith(
        'sender-id',
        message.conversationId,
        { content: message.content },
      );
      expect(gateway['server'].to).toHaveBeenCalledWith(
        `conversation:${message.conversationId}`,
      );
      expect(serverEmit).toHaveBeenCalledWith('message:new', message);
      expect(ack).toHaveBeenCalledWith(message);
      expect(result).toEqual(message);
    });

    it('falls back to the cached socket user entry when client data is missing', async () => {
      const client: Socket = {
        handshake: {
          auth: { token: 'valid-token' },
          headers: {},
        },
        disconnect: jest.fn(),
      } as unknown as Socket;

      jwtService.verify.mockReturnValue({
        sub: 'cached-id',
        username: 'cached',
      });
      gateway.handleConnection(client);
      delete (client as { data?: unknown }).data;

      const message: MessageDto = {
        id: 'msg-2',
        conversationId: 'conversation-2',
        senderId: 'cached-id',
        content: 'fallback',
        createdAt: new Date(),
        updatedAt: new Date(),
      };
      messagesService.createForUser.mockResolvedValue(message);

      await gateway.handleSendMessage(
        { conversationId: message.conversationId, content: message.content },
        client,
      );

      expect(messagesService.createForUser).toHaveBeenCalledWith(
        'cached-id',
        message.conversationId,
        { content: message.content },
      );
      expect(serverEmit).toHaveBeenCalledWith('message:new', message);
    });
  });
});
