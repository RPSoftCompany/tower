import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Inject,
  Injectable,
  Post,
  Query,
  Scope,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import {
  ApiBasicAuth,
  ApiBearerAuth,
  ApiOperation,
  ApiQuery,
  ApiTags,
} from '@nestjs/swagger';
import { REQUEST } from '@nestjs/core';
import { Request } from 'express';
import { TowerAuthGuard } from '../../auth/towerAuthGuard';
import { Roles } from '../../auth/roles.decorator';
import { AuditInterceptor } from '../../audit-interceptor/audit-interceptor.interceptor';
import { ExecutionsService } from './executions.service';

const parse = (value: string | undefined, name: string) => {
  if (value === undefined || value === '') {
    return undefined;
  }
  try {
    return JSON.parse(value);
  } catch (e) {
    throw new BadRequestException(`Invalid ${name}`, { cause: e });
  }
};

@ApiTags('Executions')
@UseGuards(TowerAuthGuard)
@UseInterceptors(AuditInterceptor)
@ApiBearerAuth()
@ApiBasicAuth()
@Controller('executions')
@Injectable({ scope: Scope.REQUEST })
export class ExecutionsController {
  constructor(
    private readonly executionsService: ExecutionsService,
    @Inject(REQUEST) private readonly request: Request,
  ) {}

  private get user() {
    return (this.request as any).__userData;
  }

  @Get()
  @ApiOperation({
    summary: 'Deliveries of configurations the user may see',
    description:
      'Each delivery of a configuration to an SCP or Kubernetes destination, the newest first. Records never contain values of variables or credentials. `filter` is a filter as for other lists; `limit` is at most 1000.',
  })
  @Roles(['configuration.view'])
  @ApiQuery({ name: 'filter', required: false })
  async find(@Query('filter') filter?: string) {
    return this.executionsService.find(
      this.user.__roles,
      parse(filter, 'filter'),
    );
  }

  @Get('count')
  @Roles(['configuration.view'])
  @ApiQuery({ name: 'filter', required: false })
  async count(@Query('filter') filter?: string) {
    return {
      count: await this.executionsService.count(
        this.user.__roles,
        parse(filter, 'filter'),
      ),
    };
  }

  @Get('destinations')
  @ApiOperation({
    summary: 'Destinations of a configuration',
    description:
      '`bases` is a JSON object of the base values of the configuration. Answers the latest version, and each destination its definitions match now, with the latest delivery and the latest that succeeded.',
  })
  @Roles(['configuration.view'])
  @ApiQuery({ name: 'bases', required: true })
  async destinations(@Query('bases') bases: string) {
    return this.executionsService.destinations(
      this.user.__roles,
      parse(bases, 'bases') ?? {},
    );
  }

  @Post('redeliver')
  @ApiOperation({
    summary: 'Delivers a configuration again',
    description:
      'Delivers the latest version of the configuration of `bases` again, to the destination of `destinationKey`, or to all its destinations without it. No version is created. Answers the deliveries started.',
  })
  @Roles(['configuration.view', 'configuration.modify'])
  async redeliver(
    @Body() body: { bases?: Record<string, unknown>; destinationKey?: string },
  ) {
    if (!body?.bases || typeof body.bases !== 'object') {
      throw new BadRequestException('bases is required');
    }
    return this.executionsService.redeliver(
      this.user.__roles,
      this.user._id,
      body.bases,
      body.destinationKey,
      (this.request as any).__membership,
    );
  }
}
