import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Header,
  HttpCode,
  HttpException,
  Inject,
  Injectable,
  Ip,
  Logger,
  Param,
  ParseBoolPipe,
  Patch,
  Post,
  Put,
  Query,
  Req,
  Res,
  Scope,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { MembersService } from './members.service';
import { CreateMemberDto } from './dto/create-member.dto';
import { UpdateMemberDto } from './dto/update-member.dto';
import {
  ApiBasicAuth,
  ApiBearerAuth,
  ApiQuery,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';
import { Request, Response } from 'express';
import {
  clearSessionCookie,
  isUiRequest,
  setSessionCookie,
} from '../../auth/sessionCookie';
import { Member } from './member.schema';
import { LoginDto } from './dto/login.dto';
import { TowerAuthGuard } from '../../auth/towerAuthGuard';
import { Roles } from '../../auth/roles.decorator';
import { UpsertMemberDto } from './dto/upsert-member.dto';
import { REQUEST } from '@nestjs/core';
import { NewPasswordDto } from './dto/newPassword.dto';
import { Types } from 'mongoose';
import { AccessTokenService } from '../access-token/access-token.service';
import { AuditInterceptor } from '../../audit-interceptor/audit-interceptor.interceptor';
import { errorForLog } from '../../helpers/errorForLog';

@Controller('members')
@ApiTags('Members')
@Injectable({ scope: Scope.REQUEST })
export class MembersController {
  private readonly logger = new Logger(MembersController.name);

  constructor(
    private readonly membersService: MembersService,
    private readonly accessTokenService: AccessTokenService,
    @Inject(REQUEST) private request: Record<string, unknown>,
  ) {}

  /**
   * PATCH /members
   *
   * @param upsertMemberDto
   */
  @Patch()
  @UseGuards(TowerAuthGuard)
  @UseInterceptors(AuditInterceptor)
  @Roles(['admin'])
  @ApiBearerAuth()
  @ApiBasicAuth()
  upsert(@Body() upsertMemberDto: UpsertMemberDto) {
    if (upsertMemberDto._id) {
      return this.membersService.upsert(upsertMemberDto._id, upsertMemberDto);
    } else {
      return this.membersService.create({
        type: upsertMemberDto.type,
        display: upsertMemberDto.display,
        blocked: upsertMemberDto.blocked,
        groups: upsertMemberDto.groups,
        newUser: upsertMemberDto.newUser,
        password: upsertMemberDto.password,
        technicalUser: upsertMemberDto.technicalUser,
        username: upsertMemberDto.username,
      });
    }
  }

  /**
   * GET /members
   *
   * @param filter
   */
  @Get()
  @UseGuards(TowerAuthGuard)
  @Roles(['admin'])
  @ApiBearerAuth()
  @ApiBasicAuth()
  @ApiQuery({ name: 'filter', required: false })
  findAll(@Query('filter') filter?: string): Promise<Array<Member>> {
    if (filter) {
      try {
        const jFilter = JSON.parse(filter);
        return this.membersService.find(jFilter);
      } catch (e) {
        this.logger.error(errorForLog(e));
        throw new HttpException('Invalid filter', 400, { cause: e });
      }
    } else {
      return this.membersService.find();
    }
  }

  /**
   * POST /members
   *
   * @param createMemberDto
   */
  @Post()
  @UseGuards(TowerAuthGuard)
  @UseInterceptors(AuditInterceptor)
  @Roles(['admin'])
  @ApiResponse({ status: 201 })
  @HttpCode(201)
  @ApiBearerAuth()
  @ApiBasicAuth()
  create(@Body() createMemberDto: CreateMemberDto) {
    return this.membersService.create(createMemberDto);
  }

  /**
   * PATCH /members/:id
   *
   * @param id
   * @param upsertMemberDto
   */
  @Patch(':id')
  @UseGuards(TowerAuthGuard)
  @UseInterceptors(AuditInterceptor)
  @Roles(['admin'])
  @ApiBearerAuth()
  @ApiBasicAuth()
  update(@Param('id') id: string, @Body() upsertMemberDto: UpsertMemberDto) {
    return this.membersService.upsert(id, upsertMemberDto);
  }

  /**
   * getTechnicalUserToken
   *
   * @param userId
   */
  @Get('/getTechnicalUserToken')
  @UseGuards(TowerAuthGuard)
  @UseInterceptors(AuditInterceptor)
  @Roles(['admin'])
  @ApiBearerAuth()
  @ApiBasicAuth()
  @ApiQuery({ name: 'userId', required: false })
  async getTechnicalUserToken(@Query('userId') userId?: string) {
    const user = await this.membersService.findOne(userId);
    if (user && user.type !== 'openId' && user.technicalUser) {
      const token = await this.accessTokenService.find({
        where: {
          userId: new Types.ObjectId(userId),
          ttl: -1,
        },
      });

      if (token[0]) {
        return await this.accessTokenService.signTechnicalAccessToken(
          (token[0] as any)._id,
        );
      }
    }

    throw new BadRequestException('Invalid user');
  }

  /**
   * getUserRoles
   */
  @Get('/getUserRoles')
  @UseGuards(TowerAuthGuard)
  @Roles([])
  @ApiBearerAuth()
  @ApiBasicAuth()
  async getUserRoles() {
    return (this.request.__userData as any).__roles;
  }

  /**
   * getUserData
   */
  @Get('/getUserData')
  @UseGuards(TowerAuthGuard)
  @Roles([])
  @ApiBearerAuth()
  @ApiBasicAuth()
  async getUserData() {
    return {
      username: (this.request.__userData as Member).username,
      type: (this.request.__userData as Member).type,
      display: (this.request.__userData as Member).display,
      groups: (this.request.__userData as Member).groups,
      roles: (this.request.__userData as any).__roles,
    };
  }

  /**
   * GET /members/:id/access
   *
   * @param id
   */
  @Get(':id/access')
  @UseGuards(TowerAuthGuard)
  @Roles(['admin'])
  @Header('Cache-Control', 'no-store')
  @ApiBearerAuth()
  @ApiBasicAuth()
  access(@Param('id') id: string) {
    return this.membersService.access(id);
  }

  /**
   * GET /members/:id
   *
   * @param id
   */
  @Get(':id')
  @UseGuards(TowerAuthGuard)
  @Roles(['admin'])
  @ApiBearerAuth()
  @ApiBasicAuth()
  async findOne(@Param('id') id: string): Promise<Member> {
    return await this.membersService.findOne(id);
  }

  /**
   * GET /members/:id/exists
   *
   * @param id
   */
  @Get(':id/exists')
  @UseGuards(TowerAuthGuard)
  @Roles(['admin'])
  @ApiBearerAuth()
  @ApiBasicAuth()
  async checkIfExists(@Param('id') id: string) {
    const exists = await this.membersService.findOne(id);
    return { exists: !!exists };
  }

  /**
   * PUT /members/:id
   *
   * @param id
   * @param updateMemberDto
   */
  @Put(':id')
  @UseGuards(TowerAuthGuard)
  @UseInterceptors(AuditInterceptor)
  @ApiResponse({ status: 200 })
  @Roles(['admin'])
  @ApiBearerAuth()
  @ApiBasicAuth()
  async replace(
    @Param('id') id: string,
    @Body() updateMemberDto: UpdateMemberDto,
  ) {
    return this.membersService.replace(id, updateMemberDto);
  }

  @Post('/changeUserPassword')
  @UseGuards(TowerAuthGuard)
  @UseInterceptors(AuditInterceptor)
  @Roles([])
  @ApiResponse({ status: 204 })
  @HttpCode(204)
  @ApiBearerAuth()
  @ApiBasicAuth()
  async changeUserPassword(@Body() newPassword: NewPasswordDto) {
    if (this.request.__userData && (this.request.__userData as any)._id) {
      const id = (this.request.__userData as any)._id;
      return this.membersService.upsert(
        id,
        {
          _id: id,
          password: newPassword.newPassword,
          newUser: false,
        },
        this.request.__accessToken as string,
      );
    }
  }

  /**
   * login
   *
   * @param loginDto
   * @param ip
   * @param include
   */
  @Post('/login')
  @UseInterceptors(AuditInterceptor)
  @ApiResponse({ status: 200 })
  @HttpCode(200)
  @ApiQuery({ name: 'include', required: false })
  async login(
    @Body() loginDto: LoginDto,
    @Ip() ip: string,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
    @Query('include') include?: string,
  ) {
    // The answer holds the token (or sets it): never kept by a cache
    res.setHeader('Cache-Control', 'no-store');

    const output: any = await this.membersService.login(
      loginDto,
      true,
      include,
      ip,
    );

    // For the audit
    (req as any).__userData = { _id: output.userId };

    if (isUiRequest(req)) {
      // Scripts of the UI have no access to the token
      const { id, ttl, ...rest } = output;
      setSessionCookie(res, id, ttl, req.secure);
      return rest;
    }

    return output;
  }

  /**
   * logout
   */
  @Post('/logout')
  @UseGuards(TowerAuthGuard)
  @UseInterceptors(AuditInterceptor)
  @Roles([])
  @ApiBearerAuth()
  @ApiBasicAuth()
  @ApiResponse({ status: 204, description: 'Logout successful' })
  @HttpCode(204)
  async logout(@Req() req: Request, @Res({ passthrough: true }) res: Response) {
    clearSessionCookie(res, req.secure);

    if (this.request.__accessToken) {
      await this.accessTokenService.logout(
        this.request.__accessToken as string,
      );
    }
  }

  /**
   * setAsTechnicalUser
   */
  @Post('/setAsTechnicalUser')
  @UseGuards(TowerAuthGuard)
  @UseInterceptors(AuditInterceptor)
  @Roles(['admin'])
  @ApiBearerAuth()
  @ApiBasicAuth()
  @ApiResponse({ status: 200 })
  @HttpCode(200)
  @ApiQuery({ name: 'userId', required: true })
  @ApiQuery({ name: 'isTechUser', required: true, type: Boolean })
  async setAsTechnicalUser(
    @Query('userId') userId: string,
    @Query('isTechUser', ParseBoolPipe) isTechUser: boolean,
  ) {
    return await this.membersService.setAsTechnicalUser(userId, isTechUser);
  }
}
