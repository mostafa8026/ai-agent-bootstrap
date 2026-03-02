import { IsInt } from 'class-validator';

export class ConfirmChannelJoinDto {
  @IsInt()
  telegramId!: number;
}
