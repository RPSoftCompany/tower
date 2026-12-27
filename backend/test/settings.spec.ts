import { readFileSync } from 'fs';
import { join } from 'path';
import { parseEnv } from 'util';
import {
  auditTtlDays,
  DEFAULT_LOG_LEVELS,
  DEFAULT_MAX_REQUEST_SIZE,
  DEFAULT_SECRETS_TIMEOUT,
  DEFAULT_TOKEN_TTL,
  logLevels,
  maxRequestSize,
  secretsTimeout,
  tokenHeaders,
  tokenTtl,
} from '../src/helpers/settings';

describe('settings', () => {
  const names = [
    'TTL',
    'TOKEN_HEADERS',
    'AUDIT_TTL',
    'MAX_REQUEST_SIZE',
    'SECRETS_TIMEOUT',
    'LOG_LEVEL',
  ];
  const saved: Record<string, string | undefined> = {};

  beforeEach(() => {
    for (const name of names) {
      saved[name] = process.env[name];
      delete process.env[name];
    }
  });

  afterEach(() => {
    for (const name of names) {
      if (saved[name] === undefined) {
        delete process.env[name];
      } else {
        process.env[name] = saved[name];
      }
    }
  });

  describe('TTL', () => {
    it('is one day when not set or empty', () => {
      expect(tokenTtl()).toBe(DEFAULT_TOKEN_TTL);
      process.env.TTL = ' ';
      expect(tokenTtl()).toBe(86400);
    });

    it('is the number of seconds set', () => {
      process.env.TTL = '3600';
      expect(tokenTtl()).toBe(3600);
    });

    it.each(['abc', '0', '-5', '1.5', '1d'])('refuses %s', (value) => {
      process.env.TTL = value;
      expect(() => tokenTtl()).toThrow(/^TTL must be a whole number/);
    });
  });

  describe('SECRETS_TIMEOUT', () => {
    it('is 5 seconds when not set or empty', () => {
      expect(secretsTimeout()).toBe(DEFAULT_SECRETS_TIMEOUT);
      process.env.SECRETS_TIMEOUT = ' ';
      expect(secretsTimeout()).toBe(5);
    });

    it('is the number of seconds set', () => {
      process.env.SECRETS_TIMEOUT = '2.5';
      expect(secretsTimeout()).toBe(2.5);
    });

    it.each(['abc', '0', '-5', '10s', '3601'])('refuses %s', (value) => {
      process.env.SECRETS_TIMEOUT = value;
      expect(() => secretsTimeout()).toThrow(/^SECRETS_TIMEOUT must be/);
    });
  });

  describe('TOKEN_HEADERS', () => {
    it('is no other header when not set or empty', () => {
      expect(tokenHeaders()).toEqual([]);
      process.env.TOKEN_HEADERS = '';
      expect(tokenHeaders()).toEqual([]);
    });

    it('is the list of names set', () => {
      process.env.TOKEN_HEADERS = '["Authorization", "X-Tower-Token"]';
      expect(tokenHeaders()).toEqual(['Authorization', 'X-Tower-Token']);
    });

    it.each(['Authorization', '"Authorization"', '[1]', '[""]', '{}'])(
      'refuses %s',
      (value) => {
        process.env.TOKEN_HEADERS = value;
        expect(() => tokenHeaders()).toThrow(/^TOKEN_HEADERS must be/);
      },
    );
  });

  describe('AUDIT_TTL', () => {
    it('keeps records indefinitely when not set or empty', () => {
      expect(auditTtlDays()).toBeUndefined();
      process.env.AUDIT_TTL = '';
      expect(auditTtlDays()).toBeUndefined();
    });

    it('is the number of days set', () => {
      process.env.AUDIT_TTL = '365';
      expect(auditTtlDays()).toBe(365);
      process.env.AUDIT_TTL = '0.5';
      expect(auditTtlDays()).toBe(0.5);
    });

    it.each(['abc', '0', '-1', '1d'])('refuses %s', (value) => {
      process.env.AUDIT_TTL = value;
      expect(() => auditTtlDays()).toThrow(/^AUDIT_TTL must be/);
    });
  });

  describe('MAX_REQUEST_SIZE', () => {
    it('is 10 MiB when not set or empty', () => {
      expect(maxRequestSize()).toBe(DEFAULT_MAX_REQUEST_SIZE);
      expect(DEFAULT_MAX_REQUEST_SIZE).toBe(10);
      process.env.MAX_REQUEST_SIZE = ' ';
      expect(maxRequestSize()).toBe(10);
    });

    it('is the number of MiB set', () => {
      process.env.MAX_REQUEST_SIZE = '25';
      expect(maxRequestSize()).toBe(25);
      process.env.MAX_REQUEST_SIZE = '0.5';
      expect(maxRequestSize()).toBe(0.5);
    });

    it.each(['abc', '0', '-1', '10mb', 'Infinity'])('refuses %s', (value) => {
      process.env.MAX_REQUEST_SIZE = value;
      expect(() => maxRequestSize()).toThrow(/^MAX_REQUEST_SIZE must be/);
    });
  });

  describe('LOG_LEVEL', () => {
    it('includes warnings when not set or empty', () => {
      expect(logLevels()).toEqual(['log', 'warn', 'error']);
      process.env.LOG_LEVEL = '';
      expect(logLevels()).toEqual(['log', 'warn', 'error']);
    });

    // The Docker image uses the template as its .env, over the default above
    it('has the same default in .env_template', () => {
      const template = parseEnv(
        readFileSync(join(__dirname, '..', '.env_template'), 'utf8'),
      );
      expect(JSON.parse(template.LOG_LEVEL)).toEqual(DEFAULT_LOG_LEVELS);
    });

    it('is exactly the list set', () => {
      process.env.LOG_LEVEL = '["log","error"]';
      expect(logLevels()).toEqual(['log', 'error']);
    });
  });
});
