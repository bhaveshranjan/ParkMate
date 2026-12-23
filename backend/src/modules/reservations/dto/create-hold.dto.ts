import { IsOptional, IsInt, Min, IsDateString, IsUUID } from 'class-validator';

export class CreateHoldDto {
  @IsOptional() @IsInt() @Min(0) expectedMinor?: number;
  @IsUUID()
  spaceId!: string;

  @IsDateString()
  startAt!: string;

  @IsDateString()
  endAt!: string;
}
