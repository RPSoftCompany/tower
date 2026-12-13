import { Global, Module } from '@nestjs/common';
import { KeyUsageService } from './key-usage.service';
import { InstanceService } from './instance.service';

@Global()
@Module({
  providers: [KeyUsageService, InstanceService],
})
export class CryptoModule {}
