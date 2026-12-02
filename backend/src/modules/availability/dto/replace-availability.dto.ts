import { Type } from 'class-transformer';
import {
  IsArray,
  IsInt,
  IsNotEmpty,
  IsString,
  Matches,
  Max,
  Min,
  ValidateNested,
} from 'class-validator';

const localTimePattern = /^([01]\d|2[0-3]):[0-5]\d$/;

export class AvailabilityWindowInput {
  @IsInt()
  @Min(1)
  @Max(7)
  weekday!: number;

  @IsString()
  @IsNotEmpty()
  @Matches(localTimePattern, { message: 'startLocal must use HH:mm format' })
  startLocal!: string;

  @IsString()
  @IsNotEmpty()
  @Matches(localTimePattern, { message: 'endLocal must use HH:mm format' })
  endLocal!: string;
}

export class ReplaceAvailabilityDto {
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => AvailabilityWindowInput)
  windows!: AvailabilityWindowInput[];
}
