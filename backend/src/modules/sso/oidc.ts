import { resolveMembership } from './membership';
import { UnauthorizedException } from '@nestjs/common';
import axios from 'axios';
import { Issuer, custom } from 'openid-client';
import { readCredential } from '../../crypto/settingsCredentials';
import { Account } from './oauth';
import { Configuration, Provider } from './provider';
import { destination, transport } from './trust';

// Instantiate per exchange. Do not retain client credentials or allow a
// discovery document to configure additional endpoints or client options.
export async function discover(p: Provider) {
  const builtin = p.type === 'entra' ? 'entra' : undefined;
  const url = p.issuer.replace(/\/$/, '') + '/.well-known/openid-configuration';
  const { data } = await axios.get(url, transport(url, builtin));
  if (data?.issuer !== p.issuer) throw new Error('Issuer mismatch');
  for (const key of [
    'authorization_endpoint',
    'jwks_uri',
    'token_endpoint',
    'userinfo_endpoint',
  ]) {
    if (
      data[key] !== undefined ||
      key === 'authorization_endpoint' ||
      (builtin && key !== 'userinfo_endpoint')
    ) {
      // Entra UserInfo lives on Graph. It is not used for sign-in.
      if (
        builtin &&
        key === 'userinfo_endpoint' &&
        data[key] === 'https://graph.microsoft.com/oidc/userinfo'
      )
        continue;
      destination(data[key], builtin);
    }
  }
  return {
    userinfo_endpoint: p.type === 'oidc' ? data.userinfo_endpoint : undefined,
    issuer: p.issuer,
    authorization_endpoint: data.authorization_endpoint as string,
    jwks_uri: data.jwks_uri as string,
    token_endpoint: data.token_endpoint as string,
  };
}

async function exchangeOidc(
  p: Provider,
  c: Configuration,
  redirectUri: string,
  state: string,
  nonce: string,
  verifier: string,
  response: string,
) {
  const entra = p.type === 'entra';
  const code = entra || c.membership?.source === 'userinfo';
  const metadata = await discover(p);
  const issuer = new Issuer(metadata);
  const guarded: (typeof issuer)[typeof custom.http_options] = (options) => {
    const { httpsAgent, timeout } = transport(
      String(options.url),
      entra ? 'entra' : undefined,
    );
    return {
      ...options,
      agent: { https: httpsAgent },
      followRedirect: false,
      timeout,
    };
  };
  issuer[custom.http_options] = guarded;
  const client = new issuer.Client({
    client_id: p.clientId,
    client_secret:
      code || c.algorithm === 'HS256'
        ? readCredential(p, c.credentials, 'clientSecret')
        : undefined,
    token_endpoint_auth_method: code ? 'client_secret_post' : 'none',
    id_token_signed_response_alg: entra ? 'RS256' : c.algorithm,
    response_types: [code ? 'code' : 'id_token'],
    redirect_uris: [redirectUri],
  });
  client[custom.http_options] = guarded;
  const tokens = await client.callback(
    redirectUri,
    code ? { state, code: response } : { state, id_token: response },
    {
      state,
      nonce,
      response_type: code ? 'code' : 'id_token',
      ...(code ? { code_verifier: verifier } : {}),
    },
  );
  const claims = tokens.claims();
  if (claims.iss !== p.issuer || (entra && claims.tid !== p.tenantId))
    throw new UnauthorizedException();
  return { claims, tokens, metadata };
}

export async function directoryAccessToken(
  p: Provider,
  redirectUri: string,
  state: string,
  nonce: string,
  verifier: string,
  code: string,
) {
  if (p.type !== 'entra') throw new UnauthorizedException();
  const { tokens } = await exchangeOidc(
    p,
    p.configuration,
    redirectUri,
    state,
    nonce,
    verifier,
    code,
  );
  if (typeof tokens.access_token !== 'string' || !tokens.access_token)
    throw new UnauthorizedException();
  return tokens.access_token;
}

export async function verifyOidc(
  p: Provider,
  c: Configuration,
  redirectUri: string,
  state: string,
  nonce: string,
  verifier: string,
  response: string,
  configured: string[] = [],
): Promise<Account> {
  const { claims, tokens, metadata } = await exchangeOidc(
    p,
    c,
    redirectUri,
    state,
    nonce,
    verifier,
    response,
  );
  const field = c.usernameClaim;
  const username = claims[field];
  const ttl = claims.exp - Math.floor(Date.now() / 1000);
  if (
    !Number.isSafeInteger(ttl) ||
    ttl <= 0 ||
    typeof claims.sub !== 'string' ||
    !claims.sub ||
    !Object.prototype.hasOwnProperty.call(claims, field) ||
    typeof username !== 'string' ||
    !username ||
    (field === 'email' && claims.email_verified === false)
  )
    throw new UnauthorizedException();
  const matched = c.membership
    ? await resolveMembership(c.membership, {
        claims,
        configured,
        accessToken: tokens.access_token,
        userinfo: metadata.userinfo_endpoint,
      })
    : undefined;
  const remaining = claims.exp - Math.floor(Date.now() / 1000);
  if (remaining <= 0) throw new UnauthorizedException();
  return {
    matched,
    subject: p.issuer + '|' + claims.sub,
    username,
    allowed: true,
    ttl: remaining,
  };
}
