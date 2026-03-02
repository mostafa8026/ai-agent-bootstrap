import { IsString, Length } from 'class-validator';

export class LoginDto {
  @IsString()
  @Length(3, 120)
  username!: string;

  @IsString()
  @Length(6, 200)
  password!: string;
}
