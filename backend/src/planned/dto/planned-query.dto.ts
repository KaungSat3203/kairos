import { Type } from 'class-transformer';
import { IsInt, Max, Min } from 'class-validator';

export class PlannedQueryDto {
  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(10000)
  historyPage = 0;
}
