import { HealthController } from '../src/health.controller';

describe('HealthController', () => {
  const controller = (readyState: number) =>
    new HealthController({ readyState } as any);

  it('is healthy when connected to the database', () => {
    expect(controller(1).check()).toEqual({ status: 'ok' });
  });

  it.each([0, 2, 3])('is not healthy in the state %i', (state) => {
    expect(() => controller(state).check()).toThrow(
      'Database is not available',
    );
  });

  describe('live', () => {
    it.each([0, 1, 2, 3])(
      'answers whatever the database, in the state %i',
      (state) => {
        expect(controller(state).live()).toEqual({ status: 'ok' });
      },
    );

    it('answers while Tower is stopping', () => {
      const health = controller(1);
      health.onModuleDestroy();
      expect(health.live()).toEqual({ status: 'ok' });
    });
  });

  describe('ready', () => {
    it('is ready when connected to the database', () => {
      expect(controller(1).ready()).toEqual({ status: 'ok' });
    });

    it.each([0, 2, 3])('is not ready in the state %i', (state) => {
      expect(() => controller(state).ready()).toThrow(
        'Database is not available',
      );
    });

    it('is not ready once Tower is stopping', () => {
      const health = controller(1);
      health.onModuleDestroy();
      expect(() => health.ready()).toThrow('Tower is stopping');
      // The Docker health check is not changed
      expect(health.check()).toEqual({ status: 'ok' });
    });
  });
});
