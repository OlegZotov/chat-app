import { UserPublicDto } from '../../users/dto/user-public.dto';

export class AuthResponseDto {
  accessToken: string;
  user: UserPublicDto;
}
