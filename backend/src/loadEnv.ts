import { existsSync } from 'fs';
import { settingsFileWarning } from './helpers/settingsFile';

/**
 * Loads .env before anything else is imported. Variables already set take
 * precedence. Node keeps no copy of the file, so TOWER_MASTER_KEY is gone
 * from memory once it is taken from process.env (docs/cryptography-4.0.md,
 * section 2.1); ConfigModule of NestJS would keep the whole file.
 */
if (existsSync('.env')) {
  process.loadEnvFile('.env');

  const warning = settingsFileWarning('.env');
  if (warning) {
    console.warn(`WARNING: ${warning}`);
  }
}
