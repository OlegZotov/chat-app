import { UserPublicDto } from '../../users/dto/user-public.dto';

export class ConversationDto {
  id: string;
  participants: UserPublicDto[];
  createdAt: Date;
  updatedAt: Date;
  lastMessageAt?: Date;
}
