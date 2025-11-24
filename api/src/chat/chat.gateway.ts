import { Logger } from '@nestjs/common';
import {
  ConnectedSocket,
  MessageBody,
  OnGatewayConnection,
  OnGatewayDisconnect,
  SubscribeMessage,
  WebSocketGateway,
  WebSocketServer,
  WsException,
} from '@nestjs/websockets';
import { JwtService } from '@nestjs/jwt';
import { Server, Socket } from 'socket.io';
import { MessagesService } from '../messages/messages.service';
import { ConversationsService } from '../conversations/conversations.service';
import { MessageDto } from '../messages/dto/message.dto';
import type { CurrentUserPayload } from '../auth/current-user.decorator';

interface JwtPayload {
  sub: string;
  username: string;
}

type SocketData = Record<string, unknown> & {
  user?: CurrentUserPayload;
};

@WebSocketGateway({ namespace: 'chat', cors: { origin: '*' } })
export class ChatGateway implements OnGatewayConnection, OnGatewayDisconnect {
  @WebSocketServer()
  server: Server;

  private readonly socketUsers = new WeakMap<Socket, CurrentUserPayload>();
  private readonly logger = new Logger(ChatGateway.name);

  constructor(
    private readonly jwtService: JwtService,
    private readonly messagesService: MessagesService,
    private readonly conversationsService: ConversationsService,
  ) {}

  handleConnection(client: Socket) {
    this.logger.log(`Socket ${client.id} connection attempt`);
    const token = this.extractToken(client);
    if (!token) {
      this.logger.warn(`Socket ${client.id} rejected because token missing`);
      client.disconnect(true);
      return;
    }

    try {
      const payload = this.jwtService.verify<JwtPayload>(token);
      const socketUser: CurrentUserPayload = {
        userId: payload.sub,
        username: payload.username,
      };
      this.socketUsers.set(client, socketUser);
      const data = (client.data ?? {}) as SocketData;
      data.user = socketUser;
      client.data = data;
      this.logger.log(
        `Socket ${client.id} authenticated user=${socketUser.userId}`,
      );
    } catch (error) {
      const reason =
        error instanceof Error ? error.message : 'token verification failed';
      this.logger.warn(`Socket ${client.id} authentication failed: ${reason}`);
      client.disconnect(true);
    }
  }

  handleDisconnect(client: Socket) {
    const socketUser = this.resolveSocketUser(client);
    this.logger.log(
      `Socket ${client.id} disconnected user=${socketUser?.userId ?? 'unknown'}`,
    );
    this.socketUsers.delete(client);
    if (
      client.data &&
      typeof client.data === 'object' &&
      'user' in client.data
    ) {
      delete (client.data as SocketData).user;
    }
  }

  @SubscribeMessage('conversation:join')
  async handleConversationJoin(
    @MessageBody()
    payload: {
      conversationId: string;
    },
    @ConnectedSocket() client: Socket,
  ) {
    const socketUser = this.resolveSocketUser(client);
    if (!socketUser) {
      this.logger.warn(`Socket ${client.id} join attempt failed: Unauthorized`);
      throw new WsException('Unauthorized');
    }

    this.logger.log(
      `User ${socketUser.userId} attempts to join conversation=${payload.conversationId}`,
    );
    try {
      await this.conversationsService.findByIdForUser(
        payload.conversationId,
        socketUser.userId,
      );
      await client.join(`conversation:${payload.conversationId}`);
      this.logger.log(
        `User ${socketUser.userId} joined conversation=${payload.conversationId}`,
      );
    } catch (error) {
      const reason = error instanceof Error ? error.message : 'unknown reason';
      this.logger.warn(
        `User ${socketUser.userId} failed to join conversation=${payload.conversationId}: ${reason}`,
      );
      throw new WsException(
        this.resolveGatewayErrorMessage(error, 'Unable to join conversation'),
      );
    }

    return { success: true };
  }

  @SubscribeMessage('message:send')
  async handleSendMessage(
    @MessageBody()
    payload: {
      conversationId: string;
      content: string;
    },
    @ConnectedSocket() client: Socket,
    ack?: (message: MessageDto) => void,
  ) {
    const socketUser = this.resolveSocketUser(client);
    if (!socketUser) {
      this.logger.warn(`Socket ${client.id} send attempt failed: Unauthorized`);
      throw new WsException('Unauthorized');
    }

    this.logger.log(
      `User ${socketUser.userId} sending message to conversation=${payload.conversationId}`,
    );
    let message: MessageDto;
    try {
      message = await this.messagesService.createForUser(
        socketUser.userId,
        payload.conversationId,
        { content: payload.content },
      );
    } catch (error) {
      const reason = error instanceof Error ? error.message : 'unknown reason';
      this.logger.warn(
        `User ${socketUser.userId} failed to send message to conversation=${payload.conversationId}: ${reason}`,
      );
      throw new WsException(
        this.resolveGatewayErrorMessage(error, 'Unable to send message'),
      );
    }

    this.server
      .to(`conversation:${payload.conversationId}`)
      .emit('message:new', message);

    if (ack) {
      ack(message);
    }

    this.logger.log(
      `Message ${message.id} dispatched to conversation=${payload.conversationId}`,
    );
    return message;
  }

  private resolveGatewayErrorMessage(error: unknown, fallback: string): string {
    if (error instanceof Error && typeof error.message === 'string') {
      return error.message;
    }

    return fallback;
  }

  private resolveSocketUser(client: Socket): CurrentUserPayload | undefined {
    if (
      client.data &&
      typeof client.data === 'object' &&
      'user' in client.data
    ) {
      return (client.data as SocketData).user;
    }

    return this.socketUsers.get(client);
  }

  private extractToken(client: Socket): string | undefined {
    const handshake = client.handshake as {
      auth?: { token?: string | undefined };
      headers?: { authorization?: string | string[] | undefined };
    };

    const authToken = handshake.auth?.token;
    if (typeof authToken === 'string' && authToken.trim()) {
      return authToken.trim();
    }

    const headerValue = handshake.headers?.authorization;
    const authorization = Array.isArray(headerValue)
      ? headerValue[0]
      : headerValue;

    if (
      typeof authorization === 'string' &&
      authorization.toLowerCase().startsWith('bearer ')
    ) {
      return authorization.slice(7).trim();
    }

    return undefined;
  }
}
