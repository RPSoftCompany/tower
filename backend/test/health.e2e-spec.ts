import axios from 'axios';

/**
 * The probes of Kubernetes (docs/kubernetes.md) answer without signing in
 */
describe('Health (e2e)', () => {
  const HOST = process.env.HOST ? process.env.HOST : 'localhost';
  const PORT = process.env.PORT ? process.env.PORT : 3000;
  const url = (path: string) => `http://${HOST}:${PORT}${path}`;

  it.each(['/health', '/health/live', '/health/ready'])(
    'GET %s answers without signing in',
    async (path) => {
      const response = await axios.get(url(path));
      expect(response.status).toBe(200);
      expect(response.data).toEqual({ status: 'ok' });
      expect(response.headers['content-type']).toContain('application/json');
    },
  );
});
