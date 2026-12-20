import { MembershipFailure } from './membership';
import { BadRequestException, UnauthorizedException } from '@nestjs/common';
import { createHash, createHmac } from 'crypto';
import { Request, Response } from 'express';
import { setSessionCookie } from '../../auth/sessionCookie';
import { readCredential } from '../../crypto/settingsCredentials';
import { tokenTtl } from '../../helpers/settings';
import { exchange, providers } from './oauth';
import { discover, verifyOidc } from './oidc';
import { complete, Configuration, Provider } from './provider';
import { ProvidersService } from './providers.service';
import { callbackUrl, getUiUrl, route } from './sso.urls';
import { SsoService } from './sso.service';

import { LoginAttempt, random, seal, TestOwner } from './providerTest';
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
  test?: { owner: TestOwner; replaced: string[] },
) {
  try {
    const c = p.configuration;
    complete(p, c);
    const verifier = random();
    const tx: LoginAttempt = {
      _id: random(),
      challenge: challenge(p, c, verifier),
      nonce: random(),
      expires: new Date(Date.now() + 600000),
      providerId: p._id,
      revision: p.revision,
    };
    if (test) {
      tx.owner = test.owner;
      tx.status = 'pending';
      tx.proposal = seal(tx, p, test.replaced);
    }
    const adapter = providers[p.type];
    const location = new URL(
      adapter
        ? adapter.authorizeUrl
        : (await discover(p)).authorization_endpoint,
    );
    const params = {
      ...(adapter
        ? adapter.params
        : {
            scope: [
              'openid profile email',
              c.membership?.source === 'graph'
                ? 'https://graph.microsoft.com/User.Read'
                : c.membership?.scope,
            ]
              .filter(Boolean)
              .join(' '),
            nonce: tx.nonce,
          }),
      client_id: p.clientId,
      redirect_uri: callbackUrl(p),
      state: tx._id,
      ...(p.type === 'oidc' && c.membership?.source !== 'userinfo'
        ? { response_type: 'id_token', response_mode: 'form_post' }
        : {
            response_type: 'code',
            ...(p.type === 'oidc' ? { response_mode: 'form_post' } : {}),
            // PKCE uses S256 even when Tower binds its own cookie with an HMAC.
            code_challenge: createHash('sha256')
              .update(verifier)
              .digest('base64url'),
            code_challenge_method: 'S256',
          }),
    };
    for (const [key, value] of Object.entries(params))
      location.searchParams.set(key, value);
    await store.remember(tx);
    res.cookie(test ? 'tower_sso_test' : 'tower_sso', tx._id + '.' + verifier, {
      ...options(p),
      maxAge: 600000,
    });
    return {
      url: location.href,
      ...(test ? { testId: tx._id, expiresAt: tx.expires } : {}),
    };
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
    const data = req.method === 'POST' ? req.body : req.query;
    const cookies = req.headers.cookie ?? '';
    const testing = /(?:^|;\s*)tower_sso_test=([\w-]+)\.([\w-]+)(?:;|$)/.exec(
      cookies,
    );
    const test = !login && !!testing && testing[1] === data?.state;
    const p = test
      ? await store.testProvider(testing[1])
      : await store.lookup(key);
    if (
      !p ||
      !callbackUrl(p) ||
      route(p) !== req.path.slice(0, req.path.lastIndexOf('/'))
    )
      return res.sendStatus(404);
    oidc = p.type === 'oidc';
    if (login) {
      if (!p.enabled) return res.sendStatus(404);
      return res.redirect((await start(store, p, res)).url);
    }
    if (oidc !== (req.method === 'POST')) return res.sendStatus(404);
    const cookie = test
      ? testing
      : /(?:^|;\s*)tower_sso=([\w-]+)\.([\w-]+)(?:;|$)/.exec(cookies);
    res.clearCookie(test ? 'tower_sso_test' : 'tower_sso', options(p));
    if (!cookie || cookie[1] !== data?.state || (!test && !p.enabled))
      return fail();
    const c = p.configuration;
    complete(p, c);
    tx = await store.consume(p, cookie[1], challenge(p, c, cookie[2]), test);
    if (!tx || !!tx.owner !== test) return fail();
    const value =
      oidc && c.membership?.source !== 'userinfo' ? data.id_token : data.code;
    if (data.error || typeof value !== 'string' || !value) {
      if (test) throw new BadRequestException();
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
            cookie[2],
            value,
            c.membership ? await store.targets(p) : [],
          )
        : await exchange(p, c, callbackUrl(p), value, cookie[2]);
    if (!account.allowed) {
      if (test) throw new BadRequestException();
      await service.audit(key, {
        method: req.method,
        username: account.username,
        error: new Error(),
      });
      return fail('notAllowed');
    }
    if (test) {
      await store.finish(tx, true);
      return res
        .status(200)
        .type('text')
        .send(
          'Authentication verified. No changes were saved. Return to Tower.',
        );
    }
    const { token, ttl, userId } = await service.createSession(
      p,
      account.subject,
      account.username,
      account.ttl ?? tokenTtl(),
      account.matched,
    );
    await service.audit(key, {
      method: req.method,
      userId,
      username: account.username,
    });
    setSessionCookie(res, token, ttl, options(p).secure);
    return res.redirect(getUiUrl() + '/sso/callback');
  } catch (error) {
    if (error instanceof MembershipFailure && tx)
      await store.resolutionFailed(tx).catch(() => undefined);
    if (tx?.owner) {
      await store.finish(tx, false).catch(() => undefined);
      return res
        .status(400)
        .type('text')
        .send(
          'Authentication test failed. Return to Tower to review the settings.',
        );
    }
    if (tx)
      await service.audit(key, {
        method: req.method,
        error: new Error('Provider login failed'),
      });
    if (error instanceof MembershipFailure)
      return res.status(403).type('text').send(error.message);
    return fail('failed', error instanceof UnauthorizedException ? 401 : 400);
  }
}
