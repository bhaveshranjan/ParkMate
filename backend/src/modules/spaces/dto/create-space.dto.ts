import {
  IsEnum,
  IsInt,
  IsLatitude,
  IsLongitude,
  IsNotEmpty,
  IsOptional,
  IsString,
  Length,
  Min,
} from 'class-validator';
import { SpaceType } from '../space.types.js';

export class CreateSpaceDto {
  @IsString()
  @IsNotEmpty()
  name!: string;

  @IsOptional()
  @IsString()
  description?: string;

  @IsEnum(SpaceType)
  spaceType!: SpaceType;

  @IsString()
  @IsNotEmpty()
  addressLine1!: string;

  @IsString()
  @IsNotEmpty()
  city!: string;

  @IsString()
  @IsNotEmpty()
  postalCode!: string;

  @IsString()
  @Length(2, 2)
  countryCode!: string;

  @IsString()
  @IsNotEmpty()
  timezone!: string;

  @IsLatitude()
  latitude!: number;

  @IsLongitude()
  longitude!: number;

  @IsInt()
  @Min(0)
  hourlyRateMinor!: number;
}
