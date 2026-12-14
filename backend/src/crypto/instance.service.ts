import {
  Injectable,
  Logger,
  OnApplicationShutdown,
  OnModuleInit,
} from '@nestjs/common';
import { InjectConnection } from '@nestjs/mongoose';
import { Connection } from 'mongoose';
import {
  HEARTBEAT_MS,
  keyringChanged,
  recordInstance,
  removeInstance,
} from './instances';
import { STATE, STATE_ID } from './keyring';

/**
 * The heartbeat of this instance (docs/cryptography-4.0.md, section 9.2).
 * An instance that finds an offline key operation started, or the keyring
 * changed since it loaded it, stops: its keys may no longer be those of the
 * keyring.
 */
@Injectable()
export class InstanceService implements OnModuleInit, OnApplicationShutdown {
  private readonly logger = new Logger('Keyring');
  private timer: NodeJS.Timeout;

  constructor(@InjectConnection() private readonly connection: Connection) {}

  onModuleInit() {
    this.timer = setInterval(() => void this.beat(), HEARTBEAT_MS);
    this.timer.unref();
    void this.beat();
  }

  async onApplicationShutdown() {
    clearInterval(this.timer);
    await removeInstance(this.connection.db).catch(() => undefined);
  }

  async beat() {
    const db = this.connection.db;
    try {
      const state = await db
        .collection<any>(STATE)
        .findOne(
          { _id: STATE_ID },
          { projection: { maintenance: 1, revision: 1 } },
        );
      if (keyringChanged(state)) {
        this.logger.error(
          `tower-keys ${state.maintenance ? `started ${state.maintenance.operation}` : 'changed the keyring'} while Tower was running: Tower stops, start it again`,
        );
        clearInterval(this.timer);
        await removeInstance(db).catch(() => undefined);
        process.exit(1);
        return;
      }
      await recordInstance(db);
    } catch (e) {
      this.logger.error(
        `The heartbeat of this instance could not be saved (${e?.name ?? 'error'})`,
      );
    }
  }
}
