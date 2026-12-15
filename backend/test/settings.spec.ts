import {
  auditTtlDays,
  DEFAULT_TOKEN_TTL,
  tokenHeaders,
  tokenTtl,
} from '../src/helpers/settings';

describe('settings', () => {
  const names = ['TTL', 'TOKEN_HEADERS', 'AUDIT_TTL'];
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
});
