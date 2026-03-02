import { IsInt, IsNotEmpty, IsString, Min } from 'class-validator';

export class BotAuthDto {
  @IsInt()
  @Min(1)
  telegramId!: number;

  @IsString()
  @IsNotEmpty()
  authData!: string;

  @IsString()
  @IsNotEmpty()
  hash!: string;
}
