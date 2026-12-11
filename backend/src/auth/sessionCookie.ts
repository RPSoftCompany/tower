import { CookieOptions, Request, Response } from 'express';

const SESSION_COOKIE = 'tower_session';

/**
 * Only the UI uses cookies. It marks its requests with a header, which other
 * websites cannot add, so they cannot use the cookie (CSRF).
 */
export const isUiRequest = (req: Request) =>
  req.headers['x-requested-with'] === 'Tower';

const getOptions = (secure: boolean): CookieOptions => ({
  httpOnly: true,
  sameSite: 'strict',
  secure,
  path: '/',
});

export const setSessionCookie = (
  res: Response,
  token: string,
  ttl: number,
  secure: boolean,
) => {
  res.cookie(SESSION_COOKIE, token, {
    ...getOptions(secure),
    maxAge: ttl * 1000,
  });
};

export const clearSessionCookie = (res: Response, secure: boolean) => {
  res.clearCookie(SESSION_COOKIE, getOptions(secure));
};

export const getSessionToken = (req: Request): string | null => {
  if (!isUiRequest(req)) {
    return null;
  }

  const match = new RegExp(`(?:^|;\\s*)${SESSION_COOKIE}=([^;]+)`).exec(
    req.headers.cookie ?? '',
  );

  return match ? match[1] : null;
};
