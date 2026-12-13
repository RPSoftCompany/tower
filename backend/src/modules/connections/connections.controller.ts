import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpException,
  Injectable,
  Logger,
  Param,
  Patch,
  Post,
  Query,
  Scope,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { ConnectionsService } from './connections.service';
import {
  CreateAWSConnectionDto,
  CreateAzureConnectionDto,
  CreateKubernetesConnectionDto,
  CreateLDAPConnectionDto,
  CreateSCPConnectionDto,
  CreateVaultConnectionDto,
} from './dto/create-connection.dto';
import {
  ApiBasicAuth,
  ApiBearerAuth,
  ApiBody,
  ApiExtraModels,
  ApiOperation,
  ApiQuery,
  ApiResponse,
  ApiTags,
  getSchemaPath,
} from '@nestjs/swagger';
import { TowerAuthGuard } from '../../auth/towerAuthGuard';
import { Roles } from '../../auth/roles.decorator';
import { CRUDExceptionWrapper } from '../../helpers/crudHelpers';
import { LDAP } from './ldapConnection.schema';
import { Vault } from './VaultConnection.schema';
import { SCP } from './ScpConnection.schema';
import { AuditInterceptor } from '../../audit-interceptor/audit-interceptor.interceptor';
import { AWSConnection } from './AWSConnection.schema';
import { AzureConnection } from './AzureConnection.schema';
import { KubernetesConnection } from './KubernetesConnection.schema';
import { errorForLog } from '../../helpers/errorForLog';

@ApiTags('Connections')
@UseGuards(TowerAuthGuard)
@UseInterceptors(AuditInterceptor)
@ApiBearerAuth()
@ApiBasicAuth()
@Controller('connections')
@Injectable({ scope: Scope.REQUEST })
export class ConnectionsController {
  private readonly logger = new Logger(ConnectionsController.name);

  constructor(private readonly connectionsService: ConnectionsService) {}

  @Patch()
  @Roles(['admin'])
  @ApiOperation({
    summary: 'Creates or changes a connection',
    description:
      'Credentials (bindCredentials, globalToken, the token of each Vault token, password, key, secretAccessKey, clientSecret, token) are write-only. Leave one out to keep the saved one, send a new value to replace it, or null to remove it where the connection works without it. An empty string is refused. The response has <field>Configured instead of each credential.',
  })
  @ApiExtraModels(
    CreateLDAPConnectionDto,
    CreateSCPConnectionDto,
    CreateVaultConnectionDto,
    CreateAzureConnectionDto,
    CreateAWSConnectionDto,
    CreateKubernetesConnectionDto,
  )
  @ApiBody({
    schema: {
      oneOf: [
        {
          $ref: getSchemaPath(CreateLDAPConnectionDto),
        },
        {
          $ref: getSchemaPath(CreateSCPConnectionDto),
        },
        {
          $ref: getSchemaPath(CreateVaultConnectionDto),
        },
        {
          $ref: getSchemaPath(CreateAWSConnectionDto),
        },
        {
          $ref: getSchemaPath(CreateAzureConnectionDto),
        },
        {
          $ref: getSchemaPath(CreateKubernetesConnectionDto),
        },
      ],
    },
  })
  patch(
    @Body()
    createConnectionDto:
      | CreateLDAPConnectionDto
      | CreateSCPConnectionDto
      | CreateVaultConnectionDto
      | CreateAWSConnectionDto
      | CreateAzureConnectionDto
      | CreateKubernetesConnectionDto,
  ) {
    return CRUDExceptionWrapper(async () => {
      return this.connectionsService.upsert(createConnectionDto);
    });
  }

  @Get()
  @Roles(['admin'])
  @ApiOperation({
    summary: 'Connections, without their credentials',
    description:
      'Each credential is replaced with <field>Configured, true when one is saved and can be decrypted. Vault tokens have tokenConfigured.',
  })
  @UseGuards(TowerAuthGuard)
  @ApiQuery({ name: 'filter', required: false })
  findAll(@Query('filter') filter?: string) {
    if (filter) {
      try {
        const jFilter = JSON.parse(filter);
        return this.connectionsService.find(jFilter);
      } catch (e) {
        this.logger.error(errorForLog(e));
        throw new HttpException('Invalid filter', 400, { cause: e });
      }
    } else {
      return this.connectionsService.find();
    }
  }

  @Get(':id')
  @Roles(['admin'])
  findOne(@Param('id') id: string) {
    return this.connectionsService.findOne(id);
  }

  @Delete(':id')
  @Roles(['admin'])
  @ApiResponse({ status: 204 })
  @HttpCode(204)
  remove(@Param('id') id: string) {
    return this.connectionsService.remove(id);
  }

  @Post('/testConnection')
  @Roles(['admin'])
  @ApiOperation({
    summary: 'Tests a connection without saving it',
    description:
      'With the _id of a saved connection of the same type, credentials left out are the saved ones. Nothing is saved, and credentials are never in the answer.',
  })
  @ApiResponse({ status: 204 })
  @HttpCode(204)
  @ApiExtraModels(LDAP, Vault, SCP)
  @ApiBody({
    schema: {
      oneOf: [
        {
          $ref: getSchemaPath(LDAP),
        },
        {
          $ref: getSchemaPath(Vault),
        },
        {
          $ref: getSchemaPath(SCP),
        },
      ],
    },
  })
  @ApiQuery({ name: 'type', required: false })
  testConnection(
    @Body()
    connection:
      | LDAP
      | Vault
      | SCP
      | AWSConnection
      | AzureConnection
      | KubernetesConnection,
    @Query('type') type: string,
  ) {
    return this.connectionsService.testConnection(type, connection);
  }
}
