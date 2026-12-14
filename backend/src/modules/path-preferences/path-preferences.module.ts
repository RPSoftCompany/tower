import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import {
  PathPreference,
  PathPreferenceSchema,
} from './path-preferences.schema';
import {
  BaseConfiguration,
  BaseConfigurationSchema,
} from '../base-configurations/base-configurations.schema';
import {
  ConfigurationModel,
  ConfigurationModelSchema,
} from '../configuration-models/configuration-models.schema';
import { Role, RoleSchema } from '../roles/roles.schema';
import { Audit, AuditsSchema } from '../audits/audits.schema';
import { PathPreferencesService } from './path-preferences.service';
import { PathPreferencesController } from './path-preferences.controller';

@Module({
  imports: [
    MongooseModule.forFeature([
      { name: PathPreference.name, schema: PathPreferenceSchema },
      { name: BaseConfiguration.name, schema: BaseConfigurationSchema },
      { name: ConfigurationModel.name, schema: ConfigurationModelSchema },
      { name: Role.name, schema: RoleSchema },
      // For the auth guard
      { name: Audit.name, schema: AuditsSchema },
    ]),
  ],
  controllers: [PathPreferencesController],
  providers: [PathPreferencesService],
})
export class PathPreferencesModule {}
