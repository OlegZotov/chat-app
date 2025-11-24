import { UserPublicDto } from './user-public.dto';

export class UsersListResponseDto {
  items: UserPublicDto[];
  meta: {
    total: number;
    page: number;
    limit: number;
    pages: number;
  };
}
