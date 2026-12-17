import axios from 'axios';

// The largest body of a request, MAX_REQUEST_SIZE: 10 MiB when not set, as
// the backend of the tests runs
describe('Size of requests (e2e)', () => {
  jest.setTimeout(30000);

  const HOST = process.env.HOST ? process.env.HOST : 'localhost';
  const PORT = process.env.PORT ? process.env.PORT : '3000';
  const url = `http://${HOST}:${PORT}`;
  const MiB = 1024 * 1024;

  const post = (data: string, type: string) =>
    axios.post(`${url}/members/login`, data, {
      headers: { 'Content-Type': type },
      maxBodyLength: Infinity,
      validateStatus: () => true,
    });

  // A sign-in that fails, with a field this large
  const json = (bytes: number) =>
    JSON.stringify({
      username: 'request-size',
      password: 'x',
      padding: 'a'.repeat(bytes),
    });

  it.each([
    ['application/json', json],
    [
      'application/x-www-form-urlencoded',
      (bytes: number) => `username=request-size&padding=${'a'.repeat(bytes)}`,
    ],
  ])('accepts %s bodies larger than 100 KiB', async (type, body) => {
    const response = await post(body(5 * MiB), type);
    expect(response.status).not.toBe(413);
  });

  it('refuses a body over the limit with 413', async () => {
    const response = await post(json(11 * MiB), 'application/json');
    expect(response.status).toBe(413);
    expect(JSON.stringify(response.data)).not.toContain('aaaa');
  });
});
