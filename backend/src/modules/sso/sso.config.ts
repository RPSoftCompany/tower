import { BadRequestException, UnauthorizedException } from '@nestjs/common';
import { createHash, createHmac, randomBytes } from 'crypto';
import { Request, Response } from 'express';
import { setSessionCookie } from '../../auth/sessionCookie';
import { readCredential } from '../../crypto/settingsCredentials';
import { tokenTtl } from '../../helpers/settings';
import { exchange, providers } from './oauth';
import { discover, verifyOidc } from './oidc';
import { complete, Configuration, Provider } from './provider';
import { ProvidersService, LoginAttempt } from './providers.service';
import { callbackUrl, getUiUrl, route } from './sso.urls';
import { SsoService } from './sso.service';

const random = () => randomBytes(32).toString('base64url');
function challenge(p: Provider, c: Configuration, verifier: string) {
  const hash =
    p.type === 'oidc'
      ? createHmac(
          'sha256',
          readCredential(p, c.credentials, 'transactionSecret'),
        )
      : createHash('sha256');
  return hash.update(verifier).digest('base64url');
}
function options(p: Provider) {
  const secure = callbackUrl(p).startsWith('https://');
  return {
    httpOnly: true,
    secure,
    path: route(p),
    sameSite:
      p.type === 'oidc' && secure ? ('none' as const) : ('lax' as const),
  };
}
export async function start(
  store: ProvidersService,
  p: Provider,
  res: Response,
  tester?: LoginAttempt['tester'],
) {
  try {
    const c = tester ? p.draft : p.active;
    complete(p, c);
    const verifier = random();
    const tx: LoginAttempt = {
      _id: random(),
      challenge: challenge(p, c, verifier),
      nonce: random(),
      expires: new Date(Date.now() + 600000),
      providerId: p._id,
      revision: p.revision,
      ...(tester ? { tester } : {}),
    };
    const adapter = providers[p.type];
    const location = new URL(
      adapter
        ? adapter.authorizeUrl
        : (await discover(p)).authorization_endpoint,
    );
    const params = {
      ...(adapter
        ? adapter.params
        : { scope: 'openid profile email', nonce: tx.nonce }),
      client_id: p.clientId,
      redirect_uri: callbackUrl(p),
      state: tx._id,
      ...(p.type === 'oidc'
        ? { response_type: 'id_token', response_mode: 'form_post' }
        : {
            response_type: 'code',
            code_challenge: tx.challenge,
            code_challenge_method: 'S256',
          }),
    };
    for (const [key, value] of Object.entries(params))
      location.searchParams.set(key, value);
    await store.remember(tx);
    res.cookie('tower_sso', (tester ? 'test.' : '') + tx._id + '.' + verifier, {
      ...options(p),
      maxAge: 600000,
    });
    return location.href;
  } catch {
    throw new BadRequestException();
  }
}

export async function handle(
  store: ProvidersService,
  service: SsoService,
  login: boolean,
  req: Request,
  res: Response,
) {
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('Referrer-Policy', 'no-referrer');
  const key = String(req.params.provider ?? 'sso');
  let tx: LoginAttempt;
  let oidc = false;
  const fail = (reason = 'failed', status = 400) =>
    oidc
      ? res.sendStatus(status)
      : res.redirect(getUiUrl() + '/login?ssoError=' + reason);
  try {
    const p = await store.lookup(key);
    if (
      !p ||
      !callbackUrl(p) ||
      route(p) !== req.path.slice(0, req.path.lastIndexOf('/'))
    )
      return res.sendStatus(404);
    oidc = p.type === 'oidc';
    if (login) {
      if (!p.enabled) return res.sendStatus(404);
      return res.redirect(await start(store, p, res));
    }
    if (oidc !== (req.method === 'POST')) return res.sendStatus(404);
    const data = oidc ? req.body : req.query;
    const cookie =
      /(?:^|;\s*)tower_sso=(test\.)?([\w-]+)\.([\w-]+)(?:;|$)/.exec(
        req.headers.cookie ?? '',
      );
    res.clearCookie('tower_sso', options(p));
    if (!cookie || cookie[2] !== data?.state) return fail();
    const test = !!cookie[1];
    const c = test ? p.draft : p.active;
    if (!c || (!test && !p.enabled)) return fail();
    complete(p, c);
    tx = await store.consume(p, cookie[2], challenge(p, c, cookie[3]));
    // The database decides purpose. A cookie may only select a slot.
    if (!tx || !!tx.tester !== test) return fail();
    const value = oidc ? data.id_token : data.code;
    if (data.error || typeof value !== 'string' || !value) {
      await service.audit(key, {
        method: req.method,
        error: new Error('Provider login failed'),
      });
      return fail(data.error === 'access_denied' ? 'cancelled' : 'failed');
    }
    const account =
      oidc || p.type === 'entra'
        ? await verifyOidc(
            p,
            c,
            callbackUrl(p),
            tx._id,
            tx.nonce,
            cookie[3],
            value,
          )
        : await exchange(p, c, callbackUrl(p), value, cookie[3]);
    if (!account.allowed) {
      await service.audit(key, {
        method: req.method,
        username: account.username,
        error: new Error(),
      });
      return fail('notAllowed');
    }
    if (tx.tester) {
      await store.tested(p, tx.tester);
      return res.sendStatus(200);
    }
    const { token, ttl, userId } = await service.createSession(
      p,
      account.subject,
      account.username,
      account.ttl ?? tokenTtl(),
    );
    await service.audit(key, {
      method: req.method,
      userId,
      username: account.username,
    });
    setSessionCookie(res, token, ttl, options(p).secure);
    return res.redirect(getUiUrl() + '/sso/callback');
  } catch (error) {
    if (tx)
      await service.audit(key, {
        method: req.method,
        error: new Error('Provider login failed'),
      });
    return fail('failed', error instanceof UnauthorizedException ? 401 : 400);
  }
}
