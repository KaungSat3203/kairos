import {
  IsNotEmpty,
  IsIn,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
  ValidateIf,
} from 'class-validator';

const LOCAL_DATE_TIME_PATTERN = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/;

export class UpdateEventDto {
  @IsOptional()
  @IsString()
  @IsNotEmpty()
  @MaxLength(200)
  title?: string;

  @IsOptional()
  @IsString()
  @MaxLength(2000)
  description?: string | null;

  @IsOptional()
  @IsString()
  @Matches(LOCAL_DATE_TIME_PATTERN)
  startAt?: string;

  @IsOptional()
  @IsString()
  @Matches(LOCAL_DATE_TIME_PATTERN)
  endAt?: string;

  @ValidateIf((_object, value) => value !== undefined)
  @IsIn(['cancelled', 'completed', 'missed'])
  status?: 'cancelled' | 'completed' | 'missed';
}
