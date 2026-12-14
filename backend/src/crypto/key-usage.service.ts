import {
  Injectable,
  Logger,
  OnApplicationShutdown,
  OnModuleInit,
} from '@nestjs/common';
import { InjectConnection } from '@nestjs/mongoose';
import { Connection } from 'mongoose';
import { KEYS } from './keyring';
import { restoreUsage, takeUsage } from './keys';

// How often the encryptions of this instance are added to the keyring
const FLUSH_MS = 30000;

/**
 * Counts encryptions per key in the keyring, for the limit of each data key
 * (docs/cryptography-4.0.md, section 4.2).
 */
@Injectable()
export class KeyUsageService implements OnModuleInit, OnApplicationShutdown {
  private readonly logger = new Logger('Keyring');
  private timer: NodeJS.Timeout;

  constructor(@InjectConnection() private readonly connection: Connection) {}

  onModuleInit() {
    this.timer = setInterval(() => void this.flush(), FLUSH_MS);
    this.timer.unref();
  }

  async onApplicationShutdown() {
    clearInterval(this.timer);
    await this.flush();
  }

  async flush() {
    const usage = takeUsage();
    if (usage.length === 0) {
      return;
    }
    try {
      await this.connection.db.collection<any>(KEYS).bulkWrite(
        usage.map(([id, count]) => ({
          updateOne: {
            filter: { _id: id },
            update: { $inc: { 'usage.encryptions': count } },
          },
        })),
      );
    } catch (e) {
      restoreUsage(usage);
      this.logger.error(
        `Encryption counts could not be saved (${e?.name ?? 'error'})`,
      );
    }
  }
}
