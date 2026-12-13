import { Module } from '@nestjs/common';
import { AuditsService } from './audits.service';
import { AuditsController } from './audits.controller';
import { MongooseModule } from '@nestjs/mongoose';
import { Audit, AuditsSchema } from './audits.schema';
import { Member, MemberSchema } from '../members/member.schema';

@Module({
  imports: [
    MongooseModule.forFeature([
      { name: Audit.name, schema: AuditsSchema },
      { name: Member.name, schema: MemberSchema },
    ]),
  ],
  controllers: [AuditsController],
  providers: [AuditsService],
})
export class AuditsModule {}
