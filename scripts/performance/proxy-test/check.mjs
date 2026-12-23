import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { connect } from 'node:http2';
import { setTimeout as delay } from 'node:timers/promises';

const base = process.argv[2];
if (!base || !/^https?:\/\//.test(base))
  throw new Error('Usage: node check.mjs http://proxy:8080');

const admin = `Basic ${Buffer.from('admin:fictional-proxy-admin-password').toString('base64')}`;
const viewer = `Basic ${Buffer.from('fictional-viewer:fictional-benchmark-viewer-password').toString('base64')}`;
const requested = async (path, authorization = admin) => {
  const start = performance.now();
  const response = await fetch(`${base}${path}`, {
    headers: { authorization, 'accept-encoding': 'gzip' },
  });
  const firstByte = performance.now();
  const bytes = Buffer.from(await response.arrayBuffer());
  return {
    response,
    bytes,
    firstByteMs: +(firstByte - start).toFixed(1),
    totalMs: +(performance.now() - start).toFixed(1),
  };
};

const complete = await requested('/configurations');
assert.equal(complete.response.status, 200);
assert.match(complete.response.headers.get('content-type') ?? '', /json/);
assert.equal(complete.response.headers.get('content-length'), null);
assert.equal(complete.response.headers.get('etag'), null);
if (base.includes('8080') || base.includes('8081'))
  assert.equal(complete.response.headers.get('content-encoding'), 'gzip');
const configurations = JSON.parse(complete.bytes.toString('utf8'));
assert.equal(configurations.length, 100);
let passwords = 0;
for (const configuration of configurations) {
  for (const variable of configuration.variables ?? []) {
    if (variable.type !== 'password') continue;
    passwords++;
    assert.equal(variable.valueConfigured, true);
    assert.equal(Object.hasOwn(variable, 'value'), false);
  }
}
assert(passwords > 0);
const text = complete.bytes.toString('utf8');
assert(!text.includes('fictional-secret-'));
assert(!text.includes('tv3.'));

const restricted = await requested('/configurations', viewer);
assert.equal(restricted.response.status, 200);
const visible = JSON.parse(restricted.bytes.toString('utf8'));
assert(visible.length <= configurations.length);
for (const configuration of visible)
  assert(configurations.some(({ _id }) => _id === configuration._id));

const denied = await requested(
  '/configurations',
  `Basic ${Buffer.from('fictional-no-access:invalid').toString('base64')}`,
);
assert([401, 403].includes(denied.response.status));

const slowStarted = performance.now();
const slow = await fetch(`${base}/configurations`, {
  headers: { authorization: admin, 'accept-encoding': 'identity' },
});
assert.equal(slow.status, 200);
const slowReader = slow.body.getReader();
const chunks = [];
for (;;) {
  const { done, value } = await slowReader.read();
  if (done) break;
  chunks.push(Buffer.from(value));
  await delay(5);
}
const slowBody = Buffer.concat(chunks);
assert.equal(JSON.parse(slowBody.toString('utf8')).length, 100);

const cancelled = await fetch(`${base}/configurations`, {
  headers: { authorization: admin },
});
assert.equal(cancelled.status, 200);
const cancellationReader = cancelled.body.getReader();
const firstChunk = await cancellationReader.read();
assert.equal(firstChunk.done, false);
await cancellationReader.cancel('synthetic proxy disconnect');

const output = {
  proxy: base,
  status: complete.response.status,
  completeRecords: configurations.length,
  responseSha256: createHash('sha256').update(complete.bytes).digest('hex'),
  restrictedRecords: visible.length,
  maskedPasswords: passwords,
  gzip: complete.response.headers.get('content-encoding'),
  contentLengthAbsent: complete.response.headers.get('content-length') === null,
  etagAbsent: complete.response.headers.get('etag') === null,
  completeFirstByteMs: complete.firstByteMs,
  completeTotalMs: complete.totalMs,
  slowClientComplete: true,
  cancellationSent: true,
};

if (base.startsWith('https://')) {
  const h2 = await new Promise((resolve, reject) => {
    const client = connect(base, { rejectUnauthorized: false });
    client.once('error', reject);
    client.once('connect', () => {
      assert.equal(client.alpnProtocol, 'h2');
      const request = client.request({
        ':path': '/configurations',
        authorization: admin,
        'accept-encoding': 'identity',
      });
      let status;
      const responseChunks = [];
      request.on('response', (headers) => (status = headers[':status']));
      request.on('data', (chunk) => responseChunks.push(chunk));
      request.on('end', () => {
        client.close();
        try {
          assert.equal(status, 200);
          const records = JSON.parse(Buffer.concat(responseChunks).toString('utf8'));
          assert.equal(records.length, 100);
          resolve({
            protocol: client.alpnProtocol,
            records: records.length,
            sha256: createHash('sha256')
              .update(Buffer.concat(responseChunks))
              .digest('hex'),
          });
        } catch (error) {
          reject(error);
        }
      });
      request.on('error', reject);
      request.end();
    });
  });
  output.http2 = h2;
}

console.log(JSON.stringify(output));
