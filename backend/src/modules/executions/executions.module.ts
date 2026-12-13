import { forwardRef, Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { Execution, ExecutionSchema } from './execution.schema';
import { ExecutionsService } from './executions.service';
import { ExecutionsController } from './executions.controller';
import { ConnectionsModule } from '../connections/connections.module';
import { HooksModule } from '../hooks/hooks.module';
import { Audit, AuditsSchema } from '../audits/audits.schema';

@Module({
  imports: [
    MongooseModule.forFeature([
      { name: Execution.name, schema: ExecutionSchema },
      // For the guard
      { name: Audit.name, schema: AuditsSchema },
    ]),
    forwardRef(() => ConnectionsModule),
    HooksModule,
  ],
  controllers: [ExecutionsController],
  providers: [ExecutionsService],
  exports: [ExecutionsService],
})
export class ExecutionsModule {}
