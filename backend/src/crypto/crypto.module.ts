import { Global, Module } from '@nestjs/common';
import { KeyUsageService } from './key-usage.service';

@Global()
@Module({
  providers: [KeyUsageService],
})
export class CryptoModule {}
