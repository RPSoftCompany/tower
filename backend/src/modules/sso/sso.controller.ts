import {
  Body,
  Controller,
  Get,
  Header,
  HttpCode,
  Param,
  Post,
  Req,
  Res,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiParam, ApiTags } from '@nestjs/swagger';
import { Request, Response } from 'express';
import { TowerAuthGuard } from '../../auth/towerAuthGuard';
import { Roles } from '../../auth/roles.decorator';
import { AdminRequest } from '../system-settings/adminReauthentication';
import { ProvidersService } from './providers.service';
import { start, handle } from './sso.config';

import { SsoService } from './sso.service';
@ApiTags('SSO')
@Controller('sso')
export class SsoController {
  constructor(
    private readonly store: ProvidersService,
    private readonly service: SsoService,
  ) {}
  @Get('login')
  @HttpCode(302)
  login(@Req() req: Request, @Res() res: Response) {
    return handle(this.store, this.service, true, req, res);
  }
  @Get(':provider/login')
  @HttpCode(302)
  @ApiParam({ name: 'provider', type: String })
  providerLogin(@Req() req: Request, @Res() res: Response) {
    return handle(this.store, this.service, true, req, res);
  }
  @Post('callback')
  @HttpCode(302)
  callback(@Req() req: Request, @Res() res: Response) {
    return handle(this.store, this.service, false, req, res);
  }
  @Post(':provider/callback')
  @HttpCode(302)
  @ApiParam({ name: 'provider', type: String })
  providerCallback(@Req() req: Request, @Res() res: Response) {
    return handle(this.store, this.service, false, req, res);
  }
  @Get(':provider/callback')
  @HttpCode(302)
  @ApiParam({ name: 'provider', type: String })
  codeCallback(@Req() req: Request, @Res() res: Response) {
    return handle(this.store, this.service, false, req, res);
  }
  @Get('available')
  async isSsoAvailable() {
    return (await this.store.methods()).some((p) => p.alias === 'sso');
  }
  @Get('providers')
  async getProviders() {
    const active = await this.store.methods();
    return ['sso', 'google', 'github'].filter((k) =>
      active.some((p) => p.alias === k),
    );
  }
  @Get('methods')
  methods() {
    return this.store.methods();
  }
}

@ApiTags('Authentication providers')
@ApiBearerAuth()
@Controller('authenticationProviders')
@UseGuards(TowerAuthGuard)
export class AuthenticationProvidersController {
  constructor(private readonly store: ProvidersService) {}
  @Get()
  @Roles(['admin'])
  @Header('Cache-Control', 'no-store')
  list(@Req() req: AdminRequest) {
    return this.store.list(req);
  }
  @Get('mappings')
  @Roles(['admin'])
  @Header('Cache-Control', 'no-store')
  mappings(@Req() req: AdminRequest) {
    return this.store.mappingInventory(req);
  }
  @Get(':id/mappings')
  @Roles(['admin'])
  @Header('Cache-Control', 'no-store')
  inventory(@Req() req: AdminRequest, @Param('id') id: string) {
    return this.store.inventory(req, id);
  }
  @Post('reauthenticate')
  @Roles(['admin'])
  @HttpCode(200)
  verify(@Req() req: AdminRequest, @Body() data: unknown) {
    return this.store.reauthenticate(req, data);
  }
  @Get('new')
  @Roles(['admin'])
  @Header('Cache-Control', 'no-store')
  prepare(@Req() req: AdminRequest) {
    return this.store.prepare(req);
  }
  @Post(':id/test-result')
  @Roles(['admin'])
  @HttpCode(200)
  @Header('Cache-Control', 'no-store')
  result(
    @Req() req: AdminRequest,
    @Param('id') id: string,
    @Body() data: unknown,
  ) {
    return this.store.testResult(req, id, data);
  }
  @Post(':id/test')
  @Roles(['admin'])
  @Header('Cache-Control', 'no-store')
  @HttpCode(200)
  async test(
    @Req() req: AdminRequest,
    @Param('id') id: string,
    @Body() data: unknown,
    @Res({ passthrough: true }) res: Response,
  ) {
    const proposed = await this.store.forTest(req, id, data);
    return start(this.store, proposed.p, res, proposed);
  }
  @Post(':id/group-search')
  @Roles(['admin'])
  @HttpCode(200)
  @Header('Cache-Control', 'no-store')
  async groupSearch(
    @Req() req: AdminRequest,
    @Param('id') id: string,
    @Body() data: unknown,
    @Res({ passthrough: true }) res: Response,
  ) {
    const search = await this.store.forDirectorySearch(req, id, data);
    return start(this.store, search.p, res, search);
  }
  @Post(':id/group-search-result')
  @Roles(['admin'])
  @HttpCode(200)
  @Header('Cache-Control', 'no-store')
  groupSearchResult(
    @Req() req: AdminRequest,
    @Param('id') id: string,
    @Body() data: unknown,
  ) {
    return this.store.directoryResult(req, id, data);
  }
  @Post(':id/:action')
  @Roles(['admin'])
  @HttpCode(200)
  change(
    @Req() req: AdminRequest,
    @Param('id') id: string,
    @Param('action') action: string,
    @Body() data: unknown,
  ) {
    return this.store.change(req, action, id, data);
  }
}
