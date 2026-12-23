import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { Audit, AuditsSchema } from '../audits/audits.schema';
import { AdminReauthentication } from './adminReauthentication';
import { SystemSettingsService } from './system-settings.service';

@Module({
  imports: [
    MongooseModule.forFeature([{ name: Audit.name, schema: AuditsSchema }]),
  ],
  providers: [AdminReauthentication, SystemSettingsService],
  exports: [AdminReauthentication, SystemSettingsService],
})
export class SystemSettingsModule {}
