import { Type } from 'class-transformer';
import {
  IsArray,
  IsOptional,
  IsIn,
  IsBoolean,
  MaxLength,
  ArrayMaxSize,
  IsDateString,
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

export class PartialClosure {
  @Matches(/^\d{4}-\d{2}-\d{2}$/) @IsDateString({ strict: true }) date!: string;
  @Matches(localTimePattern) start!: string;
  @Matches(localTimePattern) end!: string;
}
export class ReplaceAvailabilityDto {
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(180)
  @ValidateNested({ each: true })
  @Type(() => PartialClosure)
  partial?: PartialClosure[];
  @IsOptional() @IsInt() @Min(0) version?: number;
  @IsOptional() @IsBoolean() paused?: boolean;
  @IsOptional() @IsInt() @Min(0) @Max(60) bufferMinutes?: number;
  @IsOptional()
  @IsIn(['Bike', 'Compact', 'Sedan', 'SUV', 'Ask host'])
  vehicleFit?: string;
  @IsOptional() @IsString() @MaxLength(55) publicArea?: string;
  @IsOptional()
  @IsString()
  @MaxLength(85000)
  @Matches(/^(?:data:image\/jpeg;base64,\/9j\/[a-zA-Z0-9+/]+=*)?$/)
  photo?: string;
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(180)
  @IsDateString({ strict: true }, { each: true })
  @Matches(/^\d{4}-\d{2}-\d{2}$/, { each: true })
  closed?: string[];
  @IsArray()
  @ArrayMaxSize(50)
  @ValidateNested({ each: true })
  @Type(() => AvailabilityWindowInput)
  windows!: AvailabilityWindowInput[];
}
