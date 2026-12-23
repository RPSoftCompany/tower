import { existsSync } from 'fs';
import { runIndexes } from './indexesCommands';

if (existsSync('.env')) process.loadEnvFile('.env');

runIndexes(process.argv.slice(2), process.env, (line) =>
  process.stdout.write(`${line}\n`),
).then(
  () => undefined,
  (error) => {
    process.stderr.write(`tower-indexes failed: ${(error as Error).message}\n`);
    process.exitCode = 1;
  },
);
