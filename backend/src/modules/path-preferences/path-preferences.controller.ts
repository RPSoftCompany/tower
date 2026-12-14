import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Inject,
  Injectable,
  Post,
  Query,
  Scope,
  UseGuards,
} from '@nestjs/common';
import { REQUEST } from '@nestjs/core';
import { Request } from 'express';
import {
  ApiBasicAuth,
  ApiBearerAuth,
  ApiQuery,
  ApiTags,
} from '@nestjs/swagger';
import { TowerAuthGuard } from '../../auth/towerAuthGuard';
import { Roles } from '../../auth/roles.decorator';
import { PathPreferencesService } from './path-preferences.service';
import { parsePath } from './pathPreferences';

/**
 * The user's own pinned and recent configuration paths. Not audited: they
 * change nothing in configurations, and every opened path is recorded.
 */
@ApiTags('Path preferences')
@Controller('pathPreferences')
@Injectable({ scope: Scope.REQUEST })
export class PathPreferencesController {
  constructor(
    private readonly service: PathPreferencesService,
    @Inject(REQUEST) private readonly request: Request,
  ) {}

  private get user() {
    const user = (this.request as any).__userData;
    return { id: `${user._id}`, roles: user.__roles as string[] };
  }

  @Get()
  @UseGuards(TowerAuthGuard)
  @Roles(['configuration.view'])
  @ApiQuery({
    name: 'kind',
    required: false,
    enum: ['configuration', 'constants'],
  })
  @ApiBearerAuth()
  @ApiBasicAuth()
  find(@Query('kind') kind?: string) {
    return this.service.find(this.user.id, this.user.roles, kind);
  }

  @Post('pinned')
  @HttpCode(204)
  @UseGuards(TowerAuthGuard)
  @Roles(['configuration.view'])
  @ApiBearerAuth()
  @ApiBasicAuth()
  async pin(@Body('path') path: unknown) {
    await this.service.pin(this.user.id, this.user.roles, parsePath(path));
  }

  // The path as JSON: DELETE has no body everywhere
  @Delete('pinned')
  @HttpCode(204)
  @UseGuards(TowerAuthGuard)
  @Roles(['configuration.view'])
  @ApiQuery({ name: 'path', required: true })
  @ApiBearerAuth()
  @ApiBasicAuth()
  async unpin(@Query('path') path: string) {
    let parsed: unknown;
    try {
      parsed = JSON.parse(path);
    } catch {
      parsed = null;
    }
    await this.service.unpin(this.user.id, parsePath(parsed));
  }

  @Post('recent')
  @HttpCode(204)
  @UseGuards(TowerAuthGuard)
  @Roles(['configuration.view'])
  @ApiBearerAuth()
  @ApiBasicAuth()
  async visit(@Body('path') path: unknown) {
    await this.service.visit(this.user.id, this.user.roles, parsePath(path));
  }

  @Post('cleanup')
  @UseGuards(TowerAuthGuard)
  @Roles(['configuration.view'])
  @ApiBearerAuth()
  @ApiBasicAuth()
  cleanup() {
    return this.service.cleanup(this.user.id);
  }
}
