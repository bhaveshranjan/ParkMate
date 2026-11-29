import { IsDateString, IsUUID } from 'class-validator';

export class CreateHoldDto {
  @IsUUID()
  spaceId!: string;

  @IsDateString()
  startAt!: string;

  @IsDateString()
  endAt!: string;
}
