import { HttpException, HttpStatus } from '@nestjs/common';
import * as process from 'process';

const WINDOW_MS = 15 * 60 * 1000;

/**
 * Limits failed logins from one IP address, also for usernames that do not exist.
 *
 * Users who already logged in from that address are not limited, so that nobody
 * can lock out everyone behind a shared address (for example a proxy). Guessing
 * their passwords is stopped by the temporary block of the account.
 */
// ponytail: kept in memory, so every Tower instance counts on its own
export class LoginLimiter {
  private readonly failures = new Map<string, { count: number; end: number }>();
  private readonly known = new Set<string>();

  check(ip: string, username: string) {
    const limit = Number(process.env.LOGIN_FAILURES_LIMIT ?? 50);
    const entry = this.failures.get(ip);

    if (
      limit > 0 &&
      entry?.end > Date.now() &&
      entry.count >= limit &&
      !this.known.has(`${ip}|${username}`)
    ) {
      throw new HttpException(
        'Too many failed logins, try again later',
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }
  }

  success(ip: string, username: string) {
    this.known.add(`${ip}|${username}`);
  }

  failure(ip: string) {
    const now = Date.now();
    let entry = this.failures.get(ip);

    if (!entry || entry.end <= now) {
      if (this.failures.size >= 10000) {
        this.failures.forEach((el, key) => {
          if (el.end <= now) {
            this.failures.delete(key);
          }
        });
      }

      entry = { count: 0, end: now + WINDOW_MS };
      this.failures.set(ip, entry);
    }

    entry.count++;
  }
}
