import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { MembersModule } from './modules/members/members.module';
import { AuthModule } from './auth/auth.module';
import { AccessTokenModule } from './modules/access-token/access-token.module';
import { GroupsModule } from './modules/groups/groups.module';
import { RolesModule } from './modules/roles/roles.module';
import { ConnectionsModule } from './modules/connections/connections.module';
import { ExecutionsModule } from './modules/executions/executions.module';
import { ScheduleModule } from '@nestjs/schedule';
import { ConfigurationModelsModule } from './modules/configuration-models/configuration-models.module';
import { ConfigurationsModule } from './modules/configurations/configurations.module';
import { V1Module } from './modules/v1/v1.module';
import { ConstantVariablesModule } from './modules/constant-variables/constant-variables.module';
import { PromotionsModule } from './modules/promotions/promotions.module';
import { AuditsModule } from './modules/audits/audits.module';
import { HooksModule } from './modules/hooks/hooks.module';
import { RestConfigurationsModule } from './modules/rest-configurations/rest-configurations.module';
import { BaseConfigurationsModule } from './modules/base-configurations/base-configurations.module';
import { MaxConfigurationModule } from './modules/max-configuration/max-configuration.module';
import { HealthController } from './health.controller';
import { CryptoModule } from './crypto/crypto.module';
import { SsoModule } from './modules/sso/sso.module';
import { SystemSettingsModule } from './modules/system-settings/system-settings.module';
import { PathPreferencesModule } from './modules/path-preferences/path-preferences.module';

@Module({
  imports: [
    MongooseModule.forRoot(process.env.DATABASE_URL),
    CryptoModule,
    ScheduleModule.forRoot(),
    MaxConfigurationModule,
    V1Module,
    ConnectionsModule,
    ExecutionsModule,
    MembersModule,
    AccessTokenModule,
    BaseConfigurationsModule,
    AuditsModule,
    AuthModule,
    ConfigurationModelsModule,
    ConfigurationsModule,
    ConstantVariablesModule,
    GroupsModule,
    HooksModule,
    PromotionsModule,
    RestConfigurationsModule,
    RolesModule,
    SsoModule,
    SystemSettingsModule,
    PathPreferencesModule,
  ],
  providers: [],
  controllers: [HealthController],
})
export class AppModule {}
