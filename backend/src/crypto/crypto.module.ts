import { Global, Module } from '@nestjs/common';
import { KeyUsageService } from './key-usage.service';
import { InstanceService } from './instance.service';
import { PasswordIndexService } from './password-index.service';

@Global()
@Module({
  providers: [KeyUsageService, InstanceService, PasswordIndexService],
})
export class CryptoModule {}
