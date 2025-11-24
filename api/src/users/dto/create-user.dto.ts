import { IsEmail, IsNotEmpty, IsString, Length } from 'class-validator';
import { MaxLength } from 'class-validator';

export class CreateUserDto {
  @IsString()
  @IsNotEmpty()
  @Length(3, 30)
  readonly username: string;

  @IsString()
  @IsNotEmpty()
  @Length(1, 100)
  readonly displayName: string;

  @IsEmail()
  @IsNotEmpty()
  @MaxLength(255)
  readonly email: string;
}
