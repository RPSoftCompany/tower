import {
  Body,
  Controller,
  Get,
  Header,
  HttpCode,
  HttpException,
  Inject,
  Injectable,
  Logger,
  NotFoundException,
  Param,
  Post,
  Query,
  Scope,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { ConfigurationsService } from './configurations.service';
import { CreateConfigurationDto } from './dto/create-configuration.dto';
import {
  ApiBasicAuth,
  ApiBearerAuth,
  ApiOperation,
  ApiQuery,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';
import { TowerAuthGuard } from '../../auth/towerAuthGuard';
import { keysLoaded } from '../../crypto/keys';
import {
  PasswordValuesInterceptor,
  ShowsPasswords,
} from '../../crypto/password-values.interceptor';
import { revealedPassword } from '../../crypto/passwordVariables';
import { decryptPasswordVariable } from '../../crypto/secrets';
import { RevealPasswordDto } from '../../crypto/reveal-password.dto';
import { FindPasswordDto } from './dto/find-password.dto';
import { variableQueryOf } from './variableSearch';
import { ExportVariablesDto } from '../../crypto/export-variables.dto';
import { Configuration } from './configuration.schema';
import { Roles } from '../../auth/roles.decorator';
import { CRUDExceptionWrapper } from '../../helpers/crudHelpers';
import { BaseModelStatementDto } from './dto/base-model-statement.dto';
import { AuditInterceptor } from '../../audit-interceptor/audit-interceptor.interceptor';
import { REQUEST } from '@nestjs/core';
import { Request } from 'express';
import { errorForLog } from '../../helpers/errorForLog';

@ApiTags('Configurations')
@UseInterceptors(AuditInterceptor, PasswordValuesInterceptor)
@Controller('configurations')
@Injectable({ scope: Scope.REQUEST })
export class ConfigurationsController {
  private readonly logger = new Logger(ConfigurationsController.name);

  constructor(
    private readonly configurationsService: ConfigurationsService,
    @Inject(REQUEST) private readonly request: Request,
  ) {}

  /**
   * Whether Tower can serve requests: it does not start without its keys
   * (docs/cryptography-4.0.md), so this is only a health signal now.
   */
  @Get('initialized')
  initialized() {
    return keysLoaded();
  }

  @Get('findVariable')
  @ApiOperation({
    description:
      'Variables of the latest versions of configurations and constant variables. `target`: name, value or type; `match`: contains (ignores case), exact or regex (ignores case); `text`: what to find (for type, a variable type); `scope`: JSON of the first bases of a path, null for an empty value. A search in values never looks at passwords: use POST /configurations/findPassword. The 3.x parameters `searchText`, `valueOrName` and `isRegex` still work.',
  })
  @UseGuards(TowerAuthGuard)
  @Roles(['configuration.view'])
  @ApiBearerAuth()
  @ApiBasicAuth()
  @ApiQuery({ name: 'target', required: false })
  @ApiQuery({ name: 'match', required: false })
  @ApiQuery({ name: 'text', required: false })
  @ApiQuery({ name: 'scope', required: false })
  async findVariable(@Query() params: Record<string, unknown>) {
    return CRUDExceptionWrapper(async () =>
      this.configurationsService.findVariable(
        (this.request as any).__userData.__roles,
        variableQueryOf(params ?? {}),
      ),
    );
  }

  @Post('findPassword')
  @ApiOperation({
    description:
      'Where a password is the value of a variable of a latest version, among configurations and constant variables the user can see: `{ "password": "...", "scope": {...} }`. Exact and case-sensitive; history is not searched. Results do not hold values. 503 when the password index has to be rebuilt.',
  })
  @UseGuards(TowerAuthGuard)
  @Roles(['configuration.view'])
  @ApiBearerAuth()
  @ApiBasicAuth()
  @HttpCode(200)
  async findPassword(@Body() body: FindPasswordDto) {
    // The audit records what was searched, never the password
    (this.request as any).__auditBody = {
      search: 'password',
      scope: body?.scope ?? null,
    };
    return CRUDExceptionWrapper(async () =>
      this.configurationsService.findPassword(
        (this.request as any).__userData.__roles,
        body?.password,
        body?.scope,
      ),
    );
  }

  @Post()
  @ApiOperation({
    description:
      'Saves a new version of a configuration. `basedOnVersion` is required: the latest version the change is based on, 0 for a new configuration. If another version was saved since, the answer is 409 with `currentVersion`, and nothing is saved or delivered. Where `configurationModel.<base>.<name>.modify` roles exist, the user needs them for every model of the configuration.',
  })
  @UseGuards(TowerAuthGuard)
  @Roles(['configuration.view', 'configuration.modify'])
  @ApiBearerAuth()
  @ApiBasicAuth()
  async create(@Body() createConfigurationDto: CreateConfigurationDto) {
    return CRUDExceptionWrapper(async () => {
      return this.configurationsService.create(
        createConfigurationDto,
        (this.request as any).__userData.__roles,
        (this.request as any).__userData._id,
      );
    });
  }

  @Get('count')
  @UseGuards(TowerAuthGuard)
  @Roles(['configuration.view'])
  @ApiBearerAuth()
  @ApiBasicAuth()
  @ApiQuery({ name: 'filter', required: false })
  async count(@Query('filter') filter?: string): Promise<number> {
    if (filter) {
      try {
        const jFilter = JSON.parse(filter);
        return await this.configurationsService.count(
          (this.request as any).__userData.__roles,
          jFilter,
        );
      } catch (e) {
        this.logger.error(errorForLog(e));
        throw new HttpException('Invalid filter', 400, { cause: e });
      }
    } else {
      return await this.configurationsService.count(
        (this.request as any).__userData.__roles,
        undefined,
      );
    }
  }

  @Get()
  @UseGuards(TowerAuthGuard)
  @Roles(['configuration.view'])
  @ApiBearerAuth()
  @ApiBasicAuth()
  @ApiQuery({ name: 'filter', required: false })
  findAll(@Query('filter') filter?: string): Promise<Configuration[]> {
    if (filter) {
      try {
        const jFilter = JSON.parse(filter);
        return this.configurationsService.find(
          (this.request as any).__userData.__roles,
          jFilter,
        );
      } catch (e) {
        this.logger.error(errorForLog(e));
        throw new HttpException('Invalid filter', 400, { cause: e });
      }
    } else {
      return this.configurationsService.find(
        (this.request as any).__userData.__roles,
      );
    }
  }

  @Get('findByDate')
  @UseGuards(TowerAuthGuard)
  @Roles(['configuration.view'])
  @ApiQuery({ name: 'date', required: false })
  @ApiQuery({ name: 'filter', required: true })
  @ApiBearerAuth()
  @ApiBasicAuth()
  findByDate(@Query('filter') filter: string, @Query('date') date?: Date) {
    try {
      if (!date) {
        date = new Date();
      } else {
        date = new Date(date);
      }
    } catch (e) {
      this.logger.error(errorForLog(e));
      throw new HttpException('Invalid date parameter', 400, { cause: e });
    }

    try {
      const jFilter = JSON.parse(filter);
      return CRUDExceptionWrapper(async () => {
        return this.configurationsService.findByDate(
          (this.request as any).__userData.__roles,
          jFilter,
          date,
        );
      });
    } catch (e) {
      this.logger.error(errorForLog(e));
      throw new HttpException('Invalid filter', 400, { cause: e });
    }
  }

  @Get('paths')
  @UseGuards(TowerAuthGuard)
  @Roles(['configuration.view'])
  @ApiQuery({ name: 'q', required: false })
  @ApiQuery({
    name: 'kind',
    required: false,
    enum: ['all', 'configuration', 'constants'],
  })
  @ApiQuery({ name: 'limit', required: false })
  @ApiBearerAuth()
  @ApiBasicAuth()
  findPaths(
    @Query('q') q?: string,
    @Query('kind') kind?: string,
    @Query('limit') limit?: string,
  ) {
    return this.configurationsService.findPaths(
      (this.request as any).__userData.__roles,
      q,
      kind,
      limit,
    );
  }

  @Get(':id')
  @UseGuards(TowerAuthGuard)
  @Roles(['configuration.view'])
  @ApiBearerAuth()
  @ApiBasicAuth()
  findOne(@Param('id') id: string) {
    return this.configurationsService.findById(
      (this.request as any).__userData.__roles,
      id,
    );
  }

  @Get(':id/exists')
  @UseGuards(TowerAuthGuard)
  @Roles(['configuration.view'])
  @ApiBearerAuth()
  @ApiBasicAuth()
  async exists(@Param('id') id: string) {
    const exists = await this.configurationsService.findById(
      (this.request as any).__userData.__roles,
      id,
    );
    return { exists: !!exists };
  }

  @Post('/promotionCandidates')
  @UseGuards(TowerAuthGuard)
  @Roles(['configuration.view'])
  @ApiBearerAuth()
  @ApiBasicAuth()
  @ApiResponse({ status: 200 })
  @HttpCode(200)
  async findPromotionCandidates(
    @Body() configuration: BaseModelStatementDto,
  ): Promise<Configuration[]> {
    return await this.configurationsService.findPromotionCandidates(
      configuration as any,
      (this.request as any).__userData.__roles,
    );
  }

  @Post('/:id/promote')
  @UseGuards(TowerAuthGuard)
  @Roles(['configuration.view', 'configuration.modify'])
  @ApiBearerAuth()
  @ApiBasicAuth()
  @ApiResponse({ status: 200 })
  @HttpCode(200)
  async promoteConfiguration(@Param('id') id: string) {
    return await this.configurationsService.promoteConfiguration(
      id,
      (this.request as any).__userData.__roles,
    );
  }

  @Post(':id/export')
  @ApiOperation({
    description:
      'A saved version of configuration as a file with the values of its passwords, body `{ "passwords": "included" }`, for a user who can see it: the same permission as reveal. Recorded in the audit log with the number of passwords included. A password that cannot be decrypted is omitted as unreadable. 404 when the version cannot be found or seen.',
  })
  @UseGuards(TowerAuthGuard)
  @Roles(['configuration.view'])
  @ApiBearerAuth()
  @ApiBasicAuth()
  @ShowsPasswords()
  @HttpCode(200)
  @Header('Content-Disposition', 'attachment')
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  async export(@Param('id') id: string, @Body() body: ExportVariablesDto) {
    const exported = await this.configurationsService.exportFile(
      (this.request as any).__userData.__roles,
      id,
    );
    if (!exported) {
      throw new NotFoundException();
    }
    (this.request as any).__auditBody = {
      included: exported.included,
      omitted: exported.omitted,
    };
    return exported.file;
  }

  @Post(':id/reveal')
  @ApiOperation({
    description:
      'The value of one password of a saved version, `{ "name": "..." }`, for a user who can see the configuration. Reads never return values of passwords. 404 when the version cannot be found or seen, 409 when the value cannot be decrypted.',
  })
  @UseGuards(TowerAuthGuard)
  @Roles(['configuration.view'])
  @ApiBearerAuth()
  @ApiBasicAuth()
  @ShowsPasswords()
  @HttpCode(200)
  async reveal(@Param('id') id: string, @Body() body: RevealPasswordDto) {
    const record = await this.configurationsService.findById(
      (this.request as any).__userData.__roles,
      id,
    );
    const revealed = revealedPassword(
      decryptPasswordVariable('configuration', record, body.name),
      body?.name,
    );
    if (!revealed) {
      throw new NotFoundException();
    }
    return revealed;
  }
}
