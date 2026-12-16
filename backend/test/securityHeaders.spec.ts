import {
  API_POLICY,
  EXPLORER_POLICY,
  policy,
  securityHeaders,
  UI_POLICY,
} from '../src/helpers/securityHeaders';

const env = { ...process.env };
afterEach(() => {
  process.env = { ...env };
});

describe('Security headers', () => {
  const headersOf = (...middlewares: any[]) => {
    const headers: Record<string, string> = {};
    const res = {
      setHeader: (name: string, value: string) => (headers[name] = value),
    };
    const next = jest.fn();
    middlewares.forEach((el) => el({}, res, next));
    expect(next).toHaveBeenCalledTimes(middlewares.length);
    return headers;
  };

  it.each(['production', 'development', undefined])(
    'are the strictest unless replaced, whatever NODE_ENV is: %s',
    (value) => {
      process.env.NODE_ENV = value;
      expect(headersOf(securityHeaders)).toEqual({
        'Content-Security-Policy': API_POLICY,
        'X-Frame-Options': 'DENY',
        'X-Content-Type-Options': 'nosniff',
        'Referrer-Policy': 'same-origin',
      });
    },
  );

  it('of the API explorer replace only the policy', () => {
    const headers = headersOf(securityHeaders, policy(EXPLORER_POLICY));
    expect(headers['Content-Security-Policy']).toBe(EXPLORER_POLICY);
    expect(headers['X-Frame-Options']).toBe('DENY');
  });

  it('allow no inline or evaluated scripts, and no other origins', () => {
    for (const value of [UI_POLICY, API_POLICY, EXPLORER_POLICY]) {
      expect(value).toContain("frame-ancestors 'none'");
      expect(value).toContain("base-uri 'none'");
      expect(value).not.toMatch(/unsafe-eval|\*|https?:|blob:/);
      expect(value.match(/script-src [^;]*/)?.[0] ?? '').not.toMatch(
        /unsafe|data:/,
      );
    }
    expect(UI_POLICY).not.toMatch(/unsafe|data:/);
  });
});
