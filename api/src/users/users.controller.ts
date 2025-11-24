import { Controller, Get, Param, Query, UseGuards } from '@nestjs/common';
import { UsersService } from './users.service';
import { UserPublicDto } from './dto/user-public.dto';
import { ListUsersQueryDto } from './dto/list-users-query.dto';
import { UsersListResponseDto } from './dto/users-list-response.dto';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';

@UseGuards(JwtAuthGuard)
@Controller('users')
export class UsersController {
  constructor(private readonly usersService: UsersService) {}

  @Get()
  async findAll(
    @Query() query: ListUsersQueryDto,
  ): Promise<UsersListResponseDto> {
    return this.usersService.findAll(query);
  }

  @Get(':id')
  async findOne(@Param('id') id: string): Promise<UserPublicDto> {
    return this.usersService.findById(id);
  }
}
