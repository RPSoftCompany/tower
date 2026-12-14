import { Injectable, Logger, OnApplicationBootstrap } from '@nestjs/common';
import { InjectConnection } from '@nestjs/mongoose';
import { Connection } from 'mongoose';
import { passwordSearchKey } from './keys';
import {
  buildPasswordIndex,
  createIndexIndexes,
  PASSWORD_INDEX,
  passwordIndexBuilt,
  passwordIndexNeeded,
} from './passwordIndex';

/**
 * Builds the password index at startup, before requests are accepted, when
 * it is missing or the latest versions were rebuilt.
 */
@Injectable()
export class PasswordIndexService implements OnApplicationBootstrap {
  private readonly logger = new Logger('PasswordIndex');

  constructor(@InjectConnection() private readonly connection: Connection) {}

  async onApplicationBootstrap() {
    const db = this.connection.db;
    await createIndexIndexes(db);
    if (!(await passwordIndexNeeded(db))) {
      return;
    }

    const started = Date.now();
    this.logger.log('Building the password index');
    await db.collection(PASSWORD_INDEX).deleteMany({});
    const { indexed, unreadable } = await buildPasswordIndex(
      db,
      passwordSearchKey(),
    );
    passwordIndexBuilt();
    this.logger.log(
      `Password index built: ${indexed} passwords in ${Date.now() - started} ms${
        unreadable > 0
          ? `; ${unreadable} cannot be decrypted (tower-keys verify lists them)`
          : ''
      }`,
    );
  }
}
