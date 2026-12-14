import { existsSync } from 'fs';
import { CliError, runKeys } from './keysCommands';

/**
 * tower-keys: node dist/cli/keys.js <command> (docs/cryptography-4.0.md,
 * section 9). Variables already set take precedence over .env, as for Tower.
 */

if (existsSync('.env')) {
  process.loadEnvFile('.env');
}

// Typed on the terminal without being shown
const readSecret = (question: string) =>
  new Promise<string>((resolve, reject) => {
    const stdin = process.stdin;
    let text = '';
    const finish = (error?: Error) => {
      stdin.off('data', onData);
      stdin.setRawMode(false);
      stdin.pause();
      process.stderr.write('\n');
      if (error) {
        reject(error);
      } else {
        resolve(text);
      }
    };
    const onData = (chunk: string) => {
      for (const char of chunk) {
        if (char === '\r' || char === '\n') {
          return finish();
        }
        if (char === '\u0003' || char === '\u0004') {
          return finish(new CliError('Cancelled'));
        }
        text =
          char === '\u007f' || char === '\b' ? text.slice(0, -1) : text + char;
      }
    };
    process.stderr.write(question);
    stdin.setRawMode(true);
    stdin.setEncoding('utf8');
    stdin.on('data', onData);
    stdin.resume();
  });

runKeys(process.argv.slice(2), {
  env: process.env,
  out: (line) => process.stdout.write(`${line}\n`),
  err: (line) => process.stderr.write(`${line}\n`),
  readSecret: process.stdin.isTTY ? readSecret : undefined,
}).then(
  (code) => {
    process.exitCode = code;
  },
  () => {
    process.stderr.write('tower-keys failed\n');
    process.exitCode = 1;
  },
);
