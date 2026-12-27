import axios, { AxiosRequestConfig } from 'axios';
import * as dns from 'dns';
import * as http from 'http';
import * as https from 'https';
import { BlockList, isIP } from 'net';
import * as process from 'process';
import { SafeError } from '../../helpers/safeError';

const TIMEOUT_MS = 30000;

// Addresses of cloud metadata services, which return credentials of the server
const blocked = new BlockList();
blocked.addSubnet('169.254.0.0', 16, 'ipv4');
blocked.addSubnet('fe80::', 10, 'ipv6');
blocked.addAddress('fd00:ec2::254', 'ipv6'); // AWS
blocked.addAddress('100.100.100.200', 'ipv4'); // Alibaba
blocked.addAddress('168.63.129.16', 'ipv4'); // Azure

const checkAddress = (address: string) => {
  if (
    process.env.HOOKS_ALLOW_LINK_LOCAL !== 'true' &&
    blocked.check(address, isIP(address) === 6 ? 'ipv6' : 'ipv4')
  ) {
    throw new SafeError(`Hooks are not allowed to call ${address}`);
  }
};

const checkHost = (hostname: string) => {
  const host = hostname.toLowerCase().replace(/^\[|\]$/g, '');
  const allowed = (process.env.HOOKS_ALLOWED_HOSTS ?? '')
    .split(',')
    .map((el) => el.trim().toLowerCase())
    .filter((el) => el);

  if (allowed.length > 0 && !allowed.includes(host)) {
    throw new SafeError(`Hooks are not allowed to call ${host}`);
  }

  if (isIP(host)) {
    checkAddress(host);
  }
};

// The address is checked here, because a host name can resolve to a different
// address each time
const lookup: any = (hostname: string, options: any, callback: any) => {
  dns.lookup(hostname, options, (error, address: any, family) => {
    if (!error) {
      try {
        (Array.isArray(address)
          ? address.map((el) => el.address)
          : [address]
        ).forEach(checkAddress);
      } catch (e) {
        return callback(e);
      }
    }

    callback(error, address, family);
  });
};

const httpAgent = new http.Agent({ lookup } as any);
const httpsAgent = new https.Agent({ lookup } as any);

/**
 * Calls a URL of a hook, which is provided by a user.
 */
export const hookRequest = async (config: AxiosRequestConfig) => {
  const { origin, hostname } = new URL(config.url);
  checkHost(hostname);
  const own = Object.keys(config.headers ?? {}).map((el) => el.toLowerCase());

  return axios({
    ...config,
    httpAgent,
    httpsAgent,
    timeout: TIMEOUT_MS,
    beforeRedirect: (options) => {
      try {
        checkHost(options.hostname);
      } catch {
        // Not named: it is part of the answer
        throw new SafeError(
          'The answer redirects to a host that Hooks are not allowed to call',
        );
      }

      // Headers of a Hook often hold credentials, which are for its server
      // only: axios removes Authorization, but no other
      const to = new URL(options.href);
      const upgraded =
        to.hostname === hostname &&
        origin.startsWith('http:') &&
        to.protocol === 'https:';
      if (to.origin !== origin && !upgraded) {
        for (const name of Object.keys(options.headers)) {
          if (
            own.includes(name.toLowerCase()) &&
            !/^(content-type|accept)$/i.test(name)
          ) {
            delete options.headers[name];
          }
        }
      }
    },
  });
};
