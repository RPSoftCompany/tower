import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { lastValueFrom, throwError } from 'rxjs';
import {
  BadRequestException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import { AuditInterceptor } from '../src/audit-interceptor/audit-interceptor.interceptor';
import {
  errorForAudit,
  errorOf,
  PERMITTED_ERROR_MESSAGES,
  STRUCTURED_ERROR,
} from '../src/helpers/auditSanitizer';

// Fictional, unique, and in forms no credential name or pattern recognizes
const U = {
  // Words, as a passphrase
  phrase: 'violet-anchor-fict-tundra-Qw31',
  // Short, with symbols, after an innocent word
  symbols: 'fict~K9!p%Zq',
  // Inside a value echoed by a validation message
  type: 'fict-type-Hb62Lm0X',
  // In a duplicate key of the database
  duplicate: 'fict-dup-Rs85Ve4N',
  // Base32, as a one-time password seed
  seed: 'FICTJBSWY3DPEHPK3PXP',
  // Spaced, as read aloud
  spaced: 'f i c t 7 3 9 1 a z',
};
const ALL = Object.values(U);

const expectNone = (value: unknown) => {
  const text = typeof value === 'string' ? value : JSON.stringify(value);

  for (const secret of ALL) {
    expect(text).not.toContain(secret);
  }
};

const STRUCTURED = { errorFormat: STRUCTURED_ERROR, errorDescription: false };

describe('permitted error messages', () => {
  // Messages written as literals in Tower's code
  const literals = () => {
    const found = new Set<string>();
    const walk = (dir: string) => {
      for (const name of readdirSync(dir)) {
        const path = join(dir, name);

        if (statSync(path).isDirectory()) {
          walk(path);
        } else if (path.endsWith('.ts')) {
          const source = readFileSync(path, 'utf8');

          for (const m of source.matchAll(
            /(?:new\s+\w+Exception|\bbad)\(\s*(['"])((?:(?!\1)[^\\\n])*)\1\s*[,)]/g,
          )) {
            found.add(m[2]);
          }
          for (const m of source.matchAll(
            /(?:new\s+\w+Exception|\bbad)\(\s*`([^`$]*)`\s*[,)]/g,
          )) {
            found.add(m[1]);
          }
        }
      }
    };
    walk(join(__dirname, '../src'));

    return found;
  };

  it('include every literal message of the code', () => {
    const missing = [...literals()].filter(
      (el) => !PERMITTED_ERROR_MESSAGES.has(el),
    );

    // A new literal message: add it to PERMITTED_ERROR_MESSAGES
    expect(missing).toEqual([]);
  });

  it('are literals, without data', () => {
    for (const message of PERMITTED_ERROR_MESSAGES) {
      expect(message).not.toMatch(/\$\{|%s/);
    }
  });
});

describe('errorForAudit', () => {
  const saved = (error: unknown) => {
    const result = errorForAudit(error);
    expectNone(result);

    return {
      summary: result.value ? JSON.parse(result.value) : undefined,
      omitted: result.omitted,
    };
  };

  it('keeps permitted messages, with the class of the error', () => {
    expect(saved(new NotFoundException())).toEqual({
      summary: { type: 'NotFoundException', message: 'Not Found' },
      omitted: false,
    });
    expect(
      saved(new ForbiddenException('Invalid username or password')),
    ).toEqual({
      summary: {
        type: 'ForbiddenException',
        message: 'Invalid username or password',
      },
      omitted: false,
    });
    expect(saved('Unauthorized').summary).toEqual({ message: 'Unauthorized' });
  });

  it('never saves other messages, whatever their form', () => {
    expect(
      saved(new BadRequestException(`Invalid variable type: ${U.type}`)),
    ).toEqual({ summary: { type: 'BadRequestException' }, omitted: true });

    // A database error repeats the duplicate value; its code is kept
    const duplicate = Object.assign(
      new Error(
        `E11000 duplicate key error dup key: { name: "${U.duplicate}" }`,
      ),
      { code: 11000 },
    );
    expect(saved(duplicate)).toEqual({
      summary: { type: 'Error', code: 11000 },
      omitted: true,
    });

    // Validation answers a list of messages
    expect(
      saved(new BadRequestException([`name ${U.phrase} is invalid`])).omitted,
    ).toBe(true);

    for (const text of [
      `connect failed for svc ${U.symbols}`,
      `seed ${U.seed} rejected`,
      `user said ${U.spaced}`,
      `Login failed: ${U.phrase}`,
    ]) {
      expect(saved(text)).toEqual({ summary: {}, omitted: true });
      expect(saved(new Error(text)).omitted).toBe(true);
    }
  });

  it('keeps only codes and classes that are names', () => {
    const error = Object.assign(new Error('x'), { code: U.type });
    expect(saved(error).summary).toEqual({ type: 'Error' });
    expect(
      saved(Object.assign(new Error('x'), { code: 'ECONNREFUSED' })).summary,
    ).toEqual({ type: 'Error', code: 'ECONNREFUSED' });
    expect(saved({ message: 'Not Found', type: U.type }).summary).toEqual({
      message: 'Not Found',
    });
  });

  it('records nothing for no error', () => {
    expect(errorForAudit(undefined)).toEqual({
      value: undefined,
      omitted: false,
    });
  });
});

describe('errorOf', () => {
  it('withholds historical free text, whatever it holds', () => {
    for (const stored of [
      `Vault refused ${U.symbols}`,
      `{"message":"${U.phrase}"}`,
      'Unauthorized',
    ]) {
      // Before 4.0: no redaction, or no structured format
      expect(errorOf(stored)).toEqual({
        state: 'withheld',
        reason: 'historical',
      });
      expect(errorOf(stored, { errorDescription: false } as any)).toEqual({
        state: 'withheld',
        reason: 'historical',
      });
    }
  });

  it('returns only the permitted fields of a summary', () => {
    const payload = errorOf(
      JSON.stringify({
        type: 'BadRequestException',
        message: `Invalid variable type: ${U.type}`,
        detail: U.phrase,
        code: U.seed.toLowerCase(),
      }),
      STRUCTURED,
    );

    expectNone(payload);
    expect(payload).toEqual({
      state: 'recorded',
      format: 'json',
      text: JSON.stringify({ type: 'BadRequestException' }, null, 2),
      redactedBeforeSaving: false,
      redactedOnReading: true,
    });
  });

  it('says when the message was left out', () => {
    expect(
      errorOf('{"type":"Error"}', { ...STRUCTURED, errorDescription: true }),
    ).toMatchObject({ state: 'recorded', redactedBeforeSaving: true });
    expect(errorOf('{}', { ...STRUCTURED, errorDescription: true })).toEqual({
      state: 'withheld',
      reason: 'omitted',
    });
    expect(errorOf('{}', STRUCTURED)).toEqual({ state: 'notRecorded' });
    expect(errorOf('not json', STRUCTURED)).toEqual({
      state: 'withheld',
      reason: 'unparseable',
    });
  });
});

describe('AuditInterceptor', () => {
  it('saves failed requests without the message of their error', async () => {
    const model = { create: jest.fn().mockResolvedValue({}) } as any;
    const interceptor = new AuditInterceptor(model);
    (interceptor as any).logger.error = jest.fn();
    const context = {
      getHandler: () => ({}),
      switchToHttp: () => ({
        getRequest: () => ({
          _parsedUrl: { pathname: '/configurations' },
          method: 'POST',
          query: {},
          body: { variables: [{ name: 'a', type: U.type, value: 'x' }] },
        }),
        getResponse: () => ({ statusCode: 400 }),
      }),
    } as any;

    await expect(
      lastValueFrom(
        await interceptor.intercept(context, {
          handle: () =>
            throwError(
              () => new BadRequestException(`Invalid variable type: ${U.type}`),
            ),
        }),
      ),
    ).rejects.toThrow();
    await new Promise((resolve) => setTimeout(resolve, 20));

    const record = model.create.mock.calls[0][0];
    expect(record.errorDescription).not.toContain(U.type);
    expect(JSON.parse(record.errorDescription)).toEqual({
      type: 'BadRequestException',
    });
    expect(record.redaction).toMatchObject({
      version: 2,
      errorFormat: 'structured',
      errorDescription: true,
    });
    expect(record).toMatchObject({ status: 'ERROR', statusCode: 400 });
  });
});
