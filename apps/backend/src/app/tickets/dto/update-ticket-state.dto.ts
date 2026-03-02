import { IsIn, IsOptional, IsString } from 'class-validator';
import { TicketState } from '../ticket.types';

export class UpdateTicketStateDto {
  @IsString()
  @IsIn(['open', 'in_progress', 'answered', 'answered_back_by_user', 'closed', 'in-the-progress'])
  state!: TicketState | 'in-the-progress';

  @IsOptional()
  @IsString()
  reason?: string;
}
