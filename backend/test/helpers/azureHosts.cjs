// Loaded into Tower by secretFailures.e2e-spec.ts: its requests to Azure Key
// Vault and to the sign-in of Microsoft go to a local server instead. The SDK
// accepts no other addresses than https.
/* eslint-disable @typescript-eslint/no-require-imports */
const http = require('node:http');
const https = require('node:https');
const { syncBuiltinESMExports } = require('node:module');

const HOSTS = /(\.vault\.azure\.net|login\.microsoftonline\.com)$/;
const request = https.request;

https.request = (options, ...rest) => {
  const host = `${options?.hostname ?? options?.host ?? ''}`;
  return HOSTS.test(host)
    ? http.request(
        {
          method: options.method,
          path: options.path,
          headers: { ...options.headers, 'x-azure-host': host },
          signal: options.signal,
          hostname: '127.0.0.1',
          port: process.env.TEST_AZURE_PORT,
        },
        ...rest,
      )
    : request(options, ...rest);
};
syncBuiltinESMExports();
