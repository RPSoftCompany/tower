import { BlockList } from 'net';
import axios from 'axios';
import { getBaseUrl } from '../src/modules/sso/sso.urls';
import {
  checkAddress,
  deploymentTrust,
  destination,
  transport,
} from '../src/modules/sso/trust';
import { discover } from '../src/modules/sso/oidc';
import { newProvider } from '../src/modules/sso/provider';

const original = { ...process.env };
beforeEach(() => {
  delete process.env.OIDC_CALLBACK_HOST_OVERWRITE;
  delete process.env.OIDC_CALLBACK_HOST;
  delete process.env.TOWER_PUBLIC_URL;
  delete process.env.TOWER_IDP_TRUST;
});
afterEach(() => {
  process.env = { ...original };
  jest.restoreAllMocks();
});
it('uses the deployment origin and preserves legacy host precedence', () => {
  expect(getBaseUrl()).toBeNull();
  process.env.OIDC_CALLBACK_HOST = '127.0.0.1:3000';
  process.env.SSL_KEY_PATH = 'key';
  process.env.SSL_CERT_PATH = 'cert';
  expect(getBaseUrl()).toBe('https://127.0.0.1:3000');
  process.env.OIDC_CALLBACK_HOST_OVERWRITE = 'https://public.example:4433/';
  process.env.TOWER_PUBLIC_URL = 'https://public.example:4433';
  expect(getBaseUrl()).toBe('https://public.example:4433');
  process.env.TOWER_PUBLIC_URL = 'https://other.example';
  expect(() => getBaseUrl()).toThrow();
});
it.each([
  'http://example.org',
  'https://user@example.com',
  'https://example.com/a',
  'https://example.com?',
  'https://example.com/#',
  '*',
  'https://*.example.com',
])('rejects invalid public URL %s', (value) => {
  process.env.TOWER_PUBLIC_URL = value;
  expect(() => getBaseUrl()).toThrow();
});
it.each([
  '{}',
  '[null]',
  '[{"origin":"http://localhost"}]',
  '[{"origin":"https://*.example"}]',
  '[{"origin":"https://login.example","privateCidrs":["10.1.1.1/99"]}]',
  '[{"origin":"https://example.com","redirects":true}]',
])('rejects malformed deployment trust %s', (value) => {
  process.env.TOWER_IDP_TRUST = value;
  expect(() => deploymentTrust()).toThrow();
});
it('checks literal, resolved and mapped addresses against exact per-origin grants', () => {
  expect(() => destination('https://accounts.google.com')).toThrow();
  expect(transport('https://accounts.google.com', 'google')).toMatchObject({
    proxy: false,
    maxRedirects: 0,
  });
  process.env.TOWER_IDP_TRUST = JSON.stringify([
    {
      origin: 'https://login.example',
      privateCidrs: ['10.20.0.0/16', 'fd00:1::/48'],
    },
    { origin: 'https://keys.example' },
    { origin: 'https://127.0.0.1' },
    { origin: 'https://[::1]' },
  ]);
  const { ranges } = destination('https://login.example/path');
  for (const ip of [
    '10.20.1.1',
    'fd00:1::1',
    '8.8.8.8',
    '2606:4700:4700::1111',
  ])
    expect(() => checkAddress(ip, ranges)).not.toThrow();
  expect(() =>
    checkAddress('10.20.1.1', destination('https://keys.example').ranges),
  ).toThrow();
  for (const url of [
    'https://login.example:444',
    'https://x.login.example',
    'https://login.example@keys.example',
    'https://127.0.0.1',
    'https://[::1]',
  ])
    expect(() => destination(url)).toThrow();
  for (const ip of [
    '10.30.0.1',
    'fc00::1',
    '127.1.2.3',
    '::1',
    '0.0.0.0',
    '::',
    '::ffff:7f00:1',
    'fe80::a',
    '169.254.169.254',
    '100.100.100.200',
    'fd00:ec2::254',
    '168.63.129.16',
  ])
    expect(() => checkAddress(ip, ranges)).toThrow();
  const wide = new BlockList();
  wide.addSubnet('0.0.0.0', 0);
  expect(() => checkAddress('127.0.0.1', wide)).toThrow();
});
it.each([
  'authorization_endpoint',
  'jwks_uri',
  'userinfo_endpoint',
  'token_endpoint',
])('rejects unapproved discovery %s', async (key) => {
  const issuer = 'https://trusted.example';
  process.env.TOWER_IDP_TRUST = JSON.stringify([{ origin: issuer }]);
  const provider = newProvider({ type: 'oidc', issuer, clientId: 'demo' });
  jest
    .spyOn(axios, 'get')
    .mockResolvedValue({
      data: {
        issuer,
        authorization_endpoint: issuer + '/auth',
        [key]: 'https://other.example',
      },
    });
  await expect(discover(provider)).rejects.toThrow();
});
it('validates tenant-specific Entra identity and rejects client-controlled origins', () => {
  expect(() =>
    newProvider({ type: 'entra', clientId: 'demo', tenantId: 'common' }),
  ).toThrow();
  expect(() =>
    newProvider({
      type: 'github',
      clientId: 'demo',
      issuer: 'https://example.com',
    }),
  ).toThrow();
  const tenantId = '73354db0-1f30-42ca-8b99-4584adbd031d';
  expect(
    newProvider({ type: 'entra', clientId: 'demo', tenantId }).issuer,
  ).toBe('https://login.microsoftonline.com/' + tenantId + '/v2.0');
});
