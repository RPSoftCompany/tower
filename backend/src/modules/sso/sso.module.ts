import { Module } from '@nestjs/common';
import { SsoController } from './sso.controller';
import { SsoService } from './sso.service';
import { AccessTokenModule } from '../access-token/access-token.module';
import { MembersModule } from '../members/members.module';

@Module({
  imports: [AccessTokenModule, MembersModule],
  controllers: [SsoController],
  providers: [SsoService],
})
export class SsoModule {}
