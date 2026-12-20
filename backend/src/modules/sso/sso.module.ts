import { SystemSettingsModule } from '../system-settings/system-settings.module';
import { ProvidersService } from './providers.service';
import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { Audit, AuditsSchema } from '../audits/audits.schema';
import {
  SsoController,
  AuthenticationProvidersController,
} from './sso.controller';
import { SsoService } from './sso.service';
import { AccessTokenModule } from '../access-token/access-token.module';
import { MembersModule } from '../members/members.module';

@Module({
  imports: [
    AccessTokenModule,
    MembersModule,
    SystemSettingsModule,
    MongooseModule.forFeature([{ name: Audit.name, schema: AuditsSchema }]),
  ],
  controllers: [SsoController, AuthenticationProvidersController],
  providers: [SsoService, ProvidersService],
})
export class SsoModule {}
