import { NextFunction, Request, Response } from 'express';

const policyOf = (directives: Record<string, string>) =>
  Object.entries(directives)
    .map(([name, value]) => `${name} ${value}`)
    .join('; ');

/**
 * Content Security Policies. There is one of each, whatever NODE_ENV is:
 * nothing is relaxed for development, where the development server serves the
 * UI without any of them.
 *
 * The UI: only its own files and API. No inline scripts or styles, no eval,
 * no data: or blob: URLs, no workers (SECURITY.md, Browser protections).
 */
export const UI_POLICY = policyOf({
  'default-src': "'self'",
  'script-src': "'self'",
  'style-src': "'self'",
  'img-src': "'self'",
  'font-src': "'self'",
  'connect-src': "'self'",
  'worker-src': "'none'",
  'frame-src': "'none'",
  'object-src': "'none'",
  'base-uri': "'none'",
  'form-action': "'self'",
  'frame-ancestors': "'none'",
});

/**
 * Everything else: answers of the API, and configurations rendered by
 * templates, which can be XML. They are data: opened in a browser, they load
 * and run nothing. Clients that are not browsers ignore the policy.
 */
export const API_POLICY = policyOf({
  'default-src': "'none'",
  'base-uri': "'none'",
  'form-action': "'none'",
  'frame-ancestors': "'none'",
});

/**
 * The API explorer (Swagger UI), which is off in production unless
 * ENABLE_SWAGGER is set. It has inline styles and data: images.
 */
export const EXPLORER_POLICY = policyOf({
  'default-src': "'none'",
  'script-src': "'self'",
  'style-src': "'self' 'unsafe-inline'",
  'img-src': "'self' data:",
  'connect-src': "'self'",
  'base-uri': "'none'",
  'form-action': "'none'",
  'frame-ancestors': "'none'",
});

/**
 * Headers of every answer. The strictest policy is the default; the UI and
 * the API explorer replace it with theirs.
 */
export const securityHeaders = (
  _req: Request,
  res: Response,
  next: NextFunction,
) => {
  // For browsers without frame-ancestors
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Content-Security-Policy', API_POLICY);
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'same-origin');
  next();
};

export const policy =
  (value: string) => (_req: Request, res: Response, next: NextFunction) => {
    res.setHeader('Content-Security-Policy', value);
    next();
  };
