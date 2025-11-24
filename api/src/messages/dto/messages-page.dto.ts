import { MessageDto } from './message.dto';

export class MessagesPageDto {
  items: MessageDto[];
  nextCursor?: string;
  hasMore: boolean;
}
