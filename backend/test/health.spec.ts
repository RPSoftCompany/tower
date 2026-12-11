import { HealthController } from '../src/health.controller';

describe('HealthController', () => {
  const check = (readyState: number) =>
    new HealthController({ readyState } as any).check();

  it('is healthy when connected to the database', () => {
    expect(check(1)).toEqual({ status: 'ok' });
  });

  it.each([0, 2, 3])('is not healthy in the state %i', (state) => {
    expect(() => check(state)).toThrow('Database is not available');
  });
});
