import {
  IsIn,
  IsOptional,
  IsString,
  MaxLength,
  MinLength,
} from 'class-validator';
import { Transform } from 'class-transformer';
import {
  ASSISTANT_LANGUAGES,
  ASSISTANT_PERSONALITIES,
  ASSISTANT_RESPONSE_STYLES,
  DATE_FORMATS,
  TIME_FORMATS,
  WEEK_STARTS,
  type AssistantLanguage,
  type AssistantPersonality,
  type AssistantResponseStyle,
  type DateFormat,
  type TimeFormat,
  type WeekStart,
} from '../profile-preferences.js';

export class UpdateProfileDto {
  @IsOptional()
  @IsString()
  @MinLength(1)
  @MaxLength(100)
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  name?: string;

  @IsOptional()
  @IsString()
  @MinLength(1)
  @MaxLength(100)
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  timeZone?: string;

  @IsOptional()
  @IsString()
  @MinLength(2)
  @MaxLength(30)
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  aiName?: string;

  @IsOptional()
  @IsIn(ASSISTANT_PERSONALITIES)
  assistantPersonality?: AssistantPersonality;

  @IsOptional()
  @IsIn(ASSISTANT_RESPONSE_STYLES)
  assistantResponseStyle?: AssistantResponseStyle;

  @IsOptional()
  @IsIn(ASSISTANT_LANGUAGES)
  assistantLanguage?: AssistantLanguage;

  @IsOptional()
  @IsIn(TIME_FORMATS)
  timeFormat?: TimeFormat;

  @IsOptional()
  @IsIn(DATE_FORMATS)
  dateFormat?: DateFormat;

  @IsOptional()
  @IsIn(WEEK_STARTS)
  weekStartsOn?: WeekStart;
}
