import {
  BadRequestException,
  Controller,
  Get,
  Injectable,
  Logger,
  Param,
  Query,
  Scope,
  UseGuards,
} from '@nestjs/common';
import { AuditsService } from './audits.service';
import {
  ApiBasicAuth,
  ApiBearerAuth,
  ApiOperation,
  ApiQuery,
  ApiTags,
} from '@nestjs/swagger';
import { TowerAuthGuard } from '../../auth/towerAuthGuard';
import { Roles } from '../../auth/roles.decorator';
import { MAX_LIMIT, parseAuditQuery } from './auditQuery';
import { errorForLog } from '../../helpers/errorForLog';

const LEGACY_FILTER =
  'A filter as for other lists. `where` and `order` accept only `_id`, `entity`, `url`, `method`, `status`, `statusCode`, `date`, `user` and `userId`, with `like`, `ilike` and simple comparison operators; `limit` is at most 1000. Request bodies, query parameters and errors are returned without credentials and cannot be matched.';

@ApiTags('Audits')
@UseGuards(TowerAuthGuard)
@Roles(['admin'])
@ApiBearerAuth()
@ApiBasicAuth()
@Controller('audits')
@Injectable({ scope: Scope.REQUEST })
export class AuditsController {
  private readonly logger = new Logger(AuditsController.name);

  constructor(private readonly auditService: AuditsService) {}

  @Get('events')
  @Roles(['admin'])
  @ApiOperation({
    summary: 'Audit events matching the filters, the newest first',
    description: `Returns { items, total }: a page of events, without what the requests contained, and how many match. \`q\` matches paths, entities and user names, ignoring case. \`from\` and \`to\` are ISO 8601 times with a time zone. \`user\` is a user's id, or none for requests without one. \`method\` and \`notMethod\` are HTTP methods. \`outcome\` is success or failure, as recorded. \`statusCode\` is a code (404), a family (4xx) or unknown. \`sort\` is date, user, method, entity or outcome; \`order\` asc or desc. \`limit\` is at most ${MAX_LIMIT}.`,
  })
  @ApiQuery({ name: 'q', required: false })
  @ApiQuery({ name: 'from', required: false })
  @ApiQuery({ name: 'to', required: false })
  @ApiQuery({ name: 'user', required: false })
  @ApiQuery({ name: 'entity', required: false })
  @ApiQuery({ name: 'method', required: false })
  @ApiQuery({ name: 'notMethod', required: false })
  @ApiQuery({ name: 'outcome', required: false, enum: ['success', 'failure'] })
  @ApiQuery({ name: 'statusCode', required: false })
  @ApiQuery({
    name: 'sort',
    required: false,
    enum: ['date', 'user', 'method', 'entity', 'outcome'],
  })
  @ApiQuery({ name: 'order', required: false, enum: ['asc', 'desc'] })
  @ApiQuery({ name: 'skip', required: false })
  @ApiQuery({ name: 'limit', required: false })
  async events(@Query() query: Record<string, unknown>) {
    return this.auditService.events(parseAuditQuery(query));
  }

  @Get('facets')
  @Roles(['admin'])
  @ApiOperation({
    summary: 'Entities, methods, status codes and users recorded',
  })
  async facets() {
    return this.auditService.facets();
  }

  @Get('events/:id')
  @Roles(['admin'])
  @ApiOperation({
    summary: 'An audit event with what the request contained',
    description:
      'Query parameters, body and error are returned without credentials or protected values. What cannot be checked is withheld.',
  })
  async event(@Param('id') id: string) {
    return this.auditService.event(id);
  }

  @Get()
  @Roles(['admin'])
  @ApiQuery({ name: 'filter', required: false, description: LEGACY_FILTER })
  async find(@Query('filter') filter?: string) {
    return this.auditService.find(this.parseFilter(filter));
  }

  @Get('/count')
  @Roles(['admin'])
  @ApiQuery({ name: 'filter', required: false, description: LEGACY_FILTER })
  async count(@Query('filter') filter?: string) {
    return { count: await this.auditService.count(this.parseFilter(filter)) };
  }

  private parseFilter(filter?: string) {
    if (!filter) {
      return undefined;
    }

    try {
      return JSON.parse(filter);
    } catch (e) {
      this.logger.error(errorForLog(e));
      throw new BadRequestException('Invalid filter', { cause: e });
    }
  }
}
