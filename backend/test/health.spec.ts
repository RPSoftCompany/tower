import { HealthController } from '../src/health.controller';

describe('HealthController', () => {
  const controller = (readyState: number, indexReady = true) =>
    new HealthController(
      { readyState } as any,
      {
        isIndexReconciliationReady: () => indexReady,
        indexReconciliationFailure: () => undefined,
      } as any,
    );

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

    it('is not ready while index reconciliation is incomplete', () => {
      try {
        controller(1, false).ready();
        throw new Error('Expected readiness to be unavailable');
      } catch (error: any) {
        expect(error.getResponse()).toMatchObject({
          reason: 'Database index reconciliation is in progress or failed',
        });
      }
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
