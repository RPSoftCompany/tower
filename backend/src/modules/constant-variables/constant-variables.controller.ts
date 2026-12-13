import {
  BadRequestException,
  Body,
  Controller,
  Get,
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
import { ConstantVariablesService } from './constant-variables.service';
import { CreateConstantVariableDto } from './dto/create-constant-variable.dto';
import {
  ApiBasicAuth,
  ApiBearerAuth,
  ApiOperation,
  ApiQuery,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';
import { TowerAuthGuard } from '../../auth/towerAuthGuard';
import { Roles } from '../../auth/roles.decorator';
import { ConstantVariable } from './constant-variables.schema';
import { CRUDExceptionWrapper } from '../../helpers/crudHelpers';
import { AuditInterceptor } from '../../audit-interceptor/audit-interceptor.interceptor';
import {
  PasswordValuesInterceptor,
  ShowsPasswords,
} from '../../crypto/password-values.interceptor';
import { revealedPassword } from '../../crypto/passwordVariables';
import { RevealPasswordDto } from '../../crypto/reveal-password.dto';
import { REQUEST } from '@nestjs/core';
import { Statement } from '../../helpers/clauses';
import { Request } from 'express';

@ApiTags('Constant Variables')
@UseGuards(TowerAuthGuard)
@UseInterceptors(AuditInterceptor, PasswordValuesInterceptor)
@ApiBearerAuth()
@ApiBasicAuth()
@Controller('constantVariables')
@Injectable({ scope: Scope.REQUEST })
export class ConstantVariablesController {
  private readonly logger = new Logger(ConstantVariablesController.name);

  constructor(
    @Inject(REQUEST) private readonly request: Request,
    private readonly constantVariablesService: ConstantVariablesService,
  ) {}

  @Post()
  @ApiOperation({
    description:
      'Saves a new version of the constant variables of these bases. `basedOnVersion` is required: the latest version the change is based on, 0 when there is none. If another version was saved since, the answer is 409 with `currentVersion`. Refused with 403 when the constants apply to configurations the user is not allowed to see.',
  })
  @Roles(['configuration.view', 'constantVariable.modify'])
  @ApiResponse({ status: 201 })
  @HttpCode(201)
  create(@Body() createConstantVariableDto: CreateConstantVariableDto) {
    return this.constantVariablesService.create(
      (this.request as any).__userData.__roles,
      (this.request as any).__userData._id,
      createConstantVariableDto,
    );
  }

  @Get()
  @Roles(['configuration.view'])
  @ApiQuery({ name: 'filter', required: false })
  findAll(@Query('filter') filter?: string): Promise<ConstantVariable[]> {
    if (filter) {
      try {
        const jFilter = JSON.parse(filter);
        return this.constantVariablesService.find(
          (this.request as any).__userData.__roles,
          jFilter,
        );
      } catch (e) {
        this.logger.error(e);
        throw new HttpException('Invalid filter', 400, { cause: e });
      }
    } else {
      return this.constantVariablesService.find(
        (this.request as any).__userData.__roles,
      );
    }
  }

  @Get('count')
  @Roles(['configuration.view'])
  @ApiQuery({ name: 'filter', required: false })
  async count(@Query('filter') filter?: string) {
    let all = [];
    if (filter) {
      try {
        const jFilter = JSON.parse(filter);
        jFilter.fields = { _id: true };
        all = await this.constantVariablesService.find(
          (this.request as any).__userData.__roles,
          jFilter,
        );
      } catch (e) {
        this.logger.error(e);
        throw new HttpException('Invalid filter', 400, { cause: e });
      }
    } else {
      const filter: Statement = {
        fields: { _id: true },
      };
      all = await this.constantVariablesService.find(
        (this.request as any).__userData.__roles,
        filter,
      );
    }

    return all.length;
  }

  @Get('/findByDate')
  @Roles(['configuration.view'])
  @ApiQuery({ name: 'date', required: false })
  @ApiQuery({ name: 'filter', required: true })
  async findByDate(
    @Query('filter') filter: string,
    @Query('date') date?: Date,
  ): Promise<ConstantVariable[]> {
    try {
      if (!date) {
        date = new Date();
      } else {
        date = new Date(date);
      }
    } catch (e) {
      this.logger.error(e);
      throw new HttpException('Invalid date parameter', 400, { cause: e });
    }

    try {
      const jFilter = JSON.parse(filter);
      return CRUDExceptionWrapper(async () => {
        return this.constantVariablesService.findByDate(
          (this.request as any).__userData.__roles,
          jFilter,
          date,
        );
      });
    } catch (e) {
      this.logger.error(e);
      throw new HttpException('Invalid filter', 400, { cause: e });
    }
  }

  @Get('/findLatest')
  @Roles(['configuration.view'])
  @ApiQuery({ name: 'filter', required: true })
  async findLatest(
    @Query('filter') filter: string,
  ): Promise<ConstantVariable[]> {
    if (filter) {
      try {
        const jFilter = JSON.parse(filter);
        return CRUDExceptionWrapper(async () => {
          return this.constantVariablesService.findByDate(
            (this.request as any).__userData.__roles,
            jFilter,
            new Date(),
          );
        });
      } catch (e) {
        this.logger.error(e);
        throw new HttpException('Invalid filter', 400, { cause: e });
      }
    } else {
      throw new BadRequestException('Model filter is mandatory');
    }
  }

  @Get(':id')
  @Roles(['configuration.view'])
  async findOne(@Param('id') id: string) {
    return this.constantVariablesService.findById(
      (this.request as any).__userData.__roles,
      id,
    );
  }

  @Get(':id/exists')
  @Roles(['configuration.view'])
  async exists(@Param('id') id: string) {
    const exists = await this.constantVariablesService.findById(
      (this.request as any).__userData.__roles,
      id,
    );
    return { exists: !!exists };
  }

  @Post(':id/reveal')
  @ApiOperation({
    description:
      'The value of one password of a saved version of constant variables, `{ "name": "..." }`, for a user who can see them. Reads never return values of passwords. 404 when the version cannot be found or seen, 409 when the value cannot be decrypted.',
  })
  @Roles(['configuration.view'])
  @ShowsPasswords()
  @HttpCode(200)
  async reveal(@Param('id') id: string, @Body() body: RevealPasswordDto) {
    const revealed = revealedPassword(
      await this.constantVariablesService.findById(
        (this.request as any).__userData.__roles,
        id,
      ),
      body?.name,
    );
    if (!revealed) {
      throw new NotFoundException();
    }
    return revealed;
  }
}
