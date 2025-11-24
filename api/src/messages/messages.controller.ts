import {
  BadRequestException,
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { CurrentUser } from '../auth/current-user.decorator';
import type { CurrentUserPayload } from '../auth/current-user.decorator';
import { CreateMessageDto } from './dto/create-message.dto';
import { MessageDto } from './dto/message.dto';
import { MessagesPageDto } from './dto/messages-page.dto';
import { MessagesService } from './messages.service';

@Controller('conversations/:conversationId/messages')
@UseGuards(JwtAuthGuard)
export class MessagesController {
  constructor(private readonly messagesService: MessagesService) {}

  @Get()
  list(
    @CurrentUser() user: CurrentUserPayload,
    @Param('conversationId') conversationId: string,
    @Query('limit') limit?: string,
    @Query('cursor') cursor?: string,
  ): Promise<MessagesPageDto> {
    const trimmedLimit = limit?.trim();
    const parsedLimit =
      trimmedLimit && trimmedLimit.length ? Number(trimmedLimit) : undefined;

    if (trimmedLimit && Number.isNaN(parsedLimit)) {
      throw new BadRequestException('Limit must be a number');
    }

    return this.messagesService.getPageForConversation(
      user.userId,
      conversationId,
      parsedLimit,
      cursor?.trim(),
    );
  }

  @Post()
  @HttpCode(HttpStatus.CREATED)
  create(
    @CurrentUser() user: CurrentUserPayload,
    @Param('conversationId') conversationId: string,
    @Body() dto: CreateMessageDto,
  ): Promise<MessageDto> {
    return this.messagesService.createForUser(user.userId, conversationId, dto);
  }
}
