import {
  Body,
  Controller,
  Get,
  Param,
  Patch,
  Post,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import { Roles } from '../auth/decorators/roles.decorator.js';
import { UserRole } from '../auth/auth.types.js';
import type { AuthenticatedRequest } from '../auth/auth.types.js';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard.js';
import { RolesGuard } from '../auth/guards/roles.guard.js';
import { CreateSpaceDto } from './dto/create-space.dto.js';
import { ListSpacesQueryDto } from './dto/list-spaces-query.dto.js';
import { UpdateSpaceDto } from './dto/update-space.dto.js';
import { SpacesService } from './spaces.service.js';

@Controller('spaces')
export class SpacesController {
  constructor(private readonly spaces: SpacesService) {}

  @Get()
  listPublished(@Query() query: ListSpacesQueryDto) {
    return this.spaces.listPublished(query);
  }

  @Get('mine')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.HOST, UserRole.ADMIN)
  listMine(@Req() request: AuthenticatedRequest) {
    return this.spaces.findOwned(request.user);
  }

  @Get(':spaceId/reviews')
  reviews(@Param('spaceId') id: string) {
    return this.spaces.reviews(id);
  }

  @Get(':spaceId')
  getPublished(@Param('spaceId') spaceId: string) {
    return this.spaces.findPublishedById(spaceId);
  }

  @Post()
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.HOST, UserRole.ADMIN)
  create(@Req() request: AuthenticatedRequest, @Body() input: CreateSpaceDto) {
    return this.spaces.create(request.user, input);
  }

  @Patch(':spaceId')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.HOST, UserRole.ADMIN)
  update(
    @Param('spaceId') spaceId: string,
    @Req() request: AuthenticatedRequest,
    @Body() input: UpdateSpaceDto,
  ) {
    return this.spaces.update(spaceId, request.user, input);
  }

  @Post(':spaceId/publish')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.HOST, UserRole.ADMIN)
  publish(
    @Param('spaceId') spaceId: string,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.spaces.publish(spaceId, request.user);
  }
}
