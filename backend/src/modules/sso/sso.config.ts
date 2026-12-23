import { MembershipFailure } from './membership';
import { BadRequestException, UnauthorizedException } from '@nestjs/common';
import { createHash, createHmac } from 'crypto';
import { Request, Response } from 'express';
import { setSessionCookie } from '../../auth/sessionCookie';
import { readCredential } from '../../crypto/settingsCredentials';
import { tokenTtl } from '../../helpers/settings';
import { exchange, providers } from './oauth';
import { UsernameTakenException } from './identities';
import { discover, verifyOidc } from './oidc';
import { groupDirectoryScope } from './graphDirectory';
import { complete, Configuration, Provider } from './provider';
import { ProvidersService } from './providers.service';
import { callbackUrl, getUiUrl, route } from './sso.urls';
import { SsoService } from './sso.service';

import {
  LoginAttempt,
  random,
  seal,
  sealDirectory,
  TestOwner,
} from './providerTest';

const directoryCookie = 'tower_sso_directory';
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
const overHttps = (p: Provider) => callbackUrl(p).startsWith('https://');
function options(p: Provider) {
  // A form post from the provider's site carries only SameSite=None cookies,
  // which must be Secure. Browsers also accept those from local HTTP addresses.
  const local = ['localhost', '127.0.0.1', '[::1]'].includes(
    new URL(callbackUrl(p)).hostname,
  );
  const posted = p.type === 'oidc' && (overHttps(p) || local);
  return {
    httpOnly: true,
    secure: overHttps(p) || posted,
    path: route(p),
    sameSite: posted ? ('none' as const) : ('lax' as const),
  };
}
export async function start(
  store: ProvidersService,
  p: Provider,
  res: Response,
  attempt?:
    | { owner: TestOwner; replaced: string[] }
    | { owner: TestOwner; directory: { prefix: string; sessionId: string } },
): Promise<{
  url: string;
  expiresAt?: Date;
  testId?: string;
  searchId?: string;
}> {
  try {
    const directory =
      attempt && 'directory' in attempt ? attempt.directory : undefined;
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
    if (attempt) {
      tx.owner = attempt.owner;
      tx.status = 'pending';
      if ('directory' in attempt) {
        tx.purpose = 'directory';
        tx.proposal = sealDirectory(tx, {
          ...attempt.directory,
          url: callbackUrl(p),
        });
      } else {
        tx.proposal = seal(tx, p, attempt.replaced);
      }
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
              directory
                ? groupDirectoryScope
                : c.membership?.source === 'graph'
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
    res.cookie(
      directory ? directoryCookie : attempt ? 'tower_sso_test' : 'tower_sso',
      tx._id + '.' + verifier,
      {
        ...options(p),
        maxAge: 600000,
      },
    );
    return {
      url: location.href,
      ...(attempt ? { expiresAt: tx.expires } : {}),
      ...(directory ? { searchId: tx._id } : attempt ? { testId: tx._id } : {}),
    };
  } catch {
    throw new BadRequestException();
  }
}

async function handleDirectory(
  store: ProvidersService,
  key: string,
  state: string,
  verifier: string,
  req: Request,
  res: Response,
) {
  let tx: LoginAttempt;
  try {
    const provider = await store.lookup(key);
    if (
      provider?.type !== 'entra' ||
      !callbackUrl(provider) ||
      req.path !== route(provider) + '/callback'
    )
      return res.sendStatus(404);
    res.clearCookie(directoryCookie, options(provider));
    tx = await store.consume(
      provider,
      state,
      challenge(provider, provider.configuration, verifier),
      'directory',
    );
    if (!tx) return res.sendStatus(404);
    if (
      req.query.error ||
      typeof req.query.code !== 'string' ||
      !req.query.code
    )
      throw new BadRequestException();

    await store.confirmDirectory(
      tx,
      provider,
      verifier,
      req.query.code,
      req.ip,
    );
    return res
      .type('text')
      .send('Directory search completed. Return to Tower.');
  } catch {
    if (tx) await store.finishDirectory(tx).catch(() => undefined);
    return res
      .status(400)
      .type('text')
      .send('Directory search failed. Return to Tower.');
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
  if (!login && req.method === 'GET') {
    const cookie =
      /(?:^|;\s*)tower_sso_directory=([\w-]+)\.([\w-]+)(?:;|$)/.exec(
        req.headers.cookie ?? '',
      );
    if (cookie && cookie[1] === req.query.state)
      return handleDirectory(store, key, cookie[1], cookie[2], req, res);
  }
  let tx: LoginAttempt;
  let username: string;
  let oidc = false;
  const toLogin = (reason: string) =>
    res.redirect(getUiUrl() + '/login?ssoError=' + reason);
  const fail = (reason = 'failed', status = 400) =>
    oidc ? res.sendStatus(status) : toLogin(reason);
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
    tx = await store.consume(
      p,
      cookie[1],
      challenge(p, c, cookie[2]),
      test ? 'test' : 'login',
    );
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
    username = account.username;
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
    setSessionCookie(res, token, ttl, overHttps(p));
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
    const taken = error instanceof UsernameTakenException;
    if (tx)
      await service.audit(key, {
        method: req.method,
        ...(taken
          ? { username, error }
          : { error: new Error('Provider login failed') }),
      });
    // The provider verified this username, so the answer tells nothing new
    if (taken) return toLogin('usernameTaken');
    if (error instanceof MembershipFailure)
      return res.status(403).type('text').send(error.message);
    return fail('failed', error instanceof UnauthorizedException ? 401 : 400);
  }
}
