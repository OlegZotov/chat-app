import { IsNotEmpty, IsString, MaxLength } from 'class-validator';

const MAX_MESSAGE_LENGTH = 2000;

export class CreateMessageDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(MAX_MESSAGE_LENGTH)
  content: string;
}
