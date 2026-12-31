import { Type } from 'class-transformer';
import { IsInt, IsString, Matches, Max, MaxLength, Min } from 'class-validator';

export class CreateScanDto {
  @IsString()
  @MaxLength(300)
  repoUrl!: string;
}

export class GetScanQueryDto {
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(1000)
  limit: number = 500;

  @Matches(/^\d{1,18}$/)
  cursor: string = '0';
}
