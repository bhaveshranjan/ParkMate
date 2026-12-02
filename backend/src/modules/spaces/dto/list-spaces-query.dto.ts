import { IsEnum, IsOptional, IsString, MaxLength } from 'class-validator';
import { SpaceType } from '../space.types.js';

export class ListSpacesQueryDto {
  @IsOptional()
  @IsString()
  @MaxLength(80)
  city?: string;

  @IsOptional()
  @IsEnum(SpaceType)
  spaceType?: SpaceType;
}
