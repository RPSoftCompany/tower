/**
 * Health check of the Docker image. Ends with the code 0 if Tower works.
 */
import * as fs from 'fs';
import * as http from 'http';
import * as https from 'https';
import * as process from 'process';

if (fs.existsSync('.env')) {
  // Does not override variables which are already set
  process.loadEnvFile('.env');
}

const ssl = process.env.SSL_KEY_PATH && process.env.SSL_CERT_PATH;
const host = process.env.HOST || '::1';

const request = (ssl ? https : http).get(
  {
    host: { '0.0.0.0': '127.0.0.1', '::': '::1' }[host] ?? host,
    port: process.env.PORT || 3000,
    path: '/health',
    timeout: 4000,
    // The certificate is issued for the public name of Tower
    ...(ssl && { rejectUnauthorized: false }),
  },
  (response) => process.exit(response.statusCode === 200 ? 0 : 1),
);

request.on('timeout', () => request.destroy());
request.on('error', () => process.exit(1));
