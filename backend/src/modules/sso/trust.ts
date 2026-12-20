import { lookup } from 'dns';
import { Agent } from 'https';
import { BlockList, isIP } from 'net';
import { origin } from './sso.urls';

const forbidden = new BlockList();
for (const [ip, prefix] of [
  ['0.0.0.0', 8],
  ['127.0.0.0', 8],
  ['169.254.0.0', 16],
  ['224.0.0.0', 3],
  ['100.100.100.200', 32],
  ['168.63.129.16', 32],
] as const) {
  forbidden.addSubnet(ip, prefix);
}
for (const [ip, prefix] of [
  ['::', 96],
  ['fe80::', 10],
  ['ff00::', 8],
  ['fd00:ec2::254', 128],
  ['64:ff9b::', 96],
  ['2002::', 16],
] as const)
  forbidden.addSubnet(ip, prefix, 'ipv6');
const mapped = new BlockList();
mapped.addSubnet('::ffff:0:0', 96, 'ipv6');
const restricted = new BlockList();
restricted.addSubnet('fc00::', 7, 'ipv6');
restricted.addSubnet('fec0::', 10, 'ipv6');
restricted.addSubnet('10.0.0.0', 8);
restricted.addSubnet('172.16.0.0', 12);
restricted.addSubnet('192.168.0.0', 16);
restricted.addSubnet('100.64.0.0', 10);

function reject(): never {
  throw new Error('Untrusted identity provider destination');
}

export function deploymentTrust() {
  const policy = new Map<string, BlockList>();
  const entries = JSON.parse(process.env.TOWER_IDP_TRUST ?? '[]');
  if (!Array.isArray(entries)) reject();
  for (const entry of entries) {
    if (
      !entry ||
      typeof entry.origin !== 'string' ||
      Object.keys(entry).some((k) => !['origin', 'privateCidrs'].includes(k)) ||
      (entry.privateCidrs !== undefined && !Array.isArray(entry.privateCidrs))
    )
      reject();
    const host = origin(entry.origin);
    if (policy.has(host)) reject();
    const ranges = new BlockList();
    for (const range of entry.privateCidrs ?? []) {
      if (typeof range !== 'string' || !/^[^/]+\/(0|[1-9]\d{0,2})$/.test(range))
        reject();
      const [ip, bits] = range.split('/');
      const v = isIP(ip);
      if (!v || Number(bits) > (v === 6 ? 128 : 32)) reject();
      ranges.addSubnet(ip, Number(bits), v === 6 ? 'ipv6' : 'ipv4');
    }
    policy.set(host, ranges);
  }
  return policy;
}

export function checkAddress(ip: string, ranges: BlockList) {
  const family = isIP(ip) === 6 ? 'ipv6' : 'ipv4';
  if (
    (family === 'ipv6' && mapped.check(ip, 'ipv6')) ||
    !isIP(ip) ||
    forbidden.check(ip, family) ||
    (restricted.check(ip, family) && !ranges.check(ip, family))
  )
    reject();
}

// Built-in endpoints are available only to their own adapters. A generic
// discovery document cannot use that exception to redirect credentials.
export function destination(
  value: string,
  builtin?: 'graph' | 'entra' | 'google' | 'github',
) {
  if (
    typeof value !== 'string' ||
    !/^https:\/\/[^/@?#]+(?:\/|$)/.test(value) ||
    /[\\\s#]/.test(value)
  )
    reject();
  const url = new URL(value);
  if (url.username || url.password) reject();
  const fixed = {
    graph: ['https://graph.microsoft.com'],
    entra: ['https://login.microsoftonline.com'],
    google: ['https://oauth2.googleapis.com', 'https://accounts.google.com'],
    github: ['https://github.com', 'https://api.github.com'],
  };
  const ranges = builtin
    ? fixed[builtin].includes(url.origin)
      ? new BlockList()
      : reject()
    : deploymentTrust().get(url.origin);
  if (!ranges) reject();
  const host = url.hostname.replace(/^\[|\]$/g, '');
  if (isIP(host)) checkAddress(host, ranges);
  if (host === 'localhost' || host.endsWith('.localhost')) reject();
  return { url, ranges };
}

export function transport(
  value: string,
  builtin?: Parameters<typeof destination>[1],
) {
  const { url, ranges } = destination(value, builtin);
  // Validate exactly the answers handed to the socket, including dual-stack
  // answers. Never re-resolve after checking or disable TLS hostname checks.
  const agent = new Agent({
    lookup(host, options, done) {
      if (host !== url.hostname)
        return done(new Error('Unexpected provider host'), '', 0);
      lookup(host, { ...options, all: true }, (error, addresses) => {
        if (error) return done(error, '', 0);
        try {
          if (!addresses.length) reject();
          for (const entry of addresses) checkAddress(entry.address, ranges);
        } catch {
          return done(new Error('Untrusted provider address'), '', 0);
        }
        if (options.all) return done(null, addresses);
        done(null, addresses[0].address, addresses[0].family);
      });
    },
  });
  return {
    httpsAgent: agent,
    proxy: false as const,
    maxRedirects: 0,
    timeout: 10000,
  };
}
