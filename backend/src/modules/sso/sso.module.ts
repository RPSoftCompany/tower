import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { Audit, AuditsSchema } from '../audits/audits.schema';
import { SsoController } from './sso.controller';
import { SsoService } from './sso.service';
import { AccessTokenModule } from '../access-token/access-token.module';
import { MembersModule } from '../members/members.module';

@Module({
  imports: [
    AccessTokenModule,
    MembersModule,
    MongooseModule.forFeature([{ name: Audit.name, schema: AuditsSchema }]),
  ],
  controllers: [SsoController],
  providers: [SsoService],
})
export class SsoModule {}
