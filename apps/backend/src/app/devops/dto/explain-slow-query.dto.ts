import { IsString, MaxLength, MinLength } from 'class-validator';

export class ExplainSlowQueryDto {
  @IsString()
  @MinLength(1)
  @MaxLength(20000)
  query!: string;
}
