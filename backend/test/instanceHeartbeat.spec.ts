import { InstanceService } from '../src/crypto/instance.service';
import { instanceId } from '../src/crypto/instances';

/**
 * The heartbeat of an instance (docs/cryptography-4.0.md, section 9.2).
 */
describe('InstanceService', () => {
  const fakeDb = (maintenance: unknown, revision?: number) => {
    const calls: Array<[string, string, unknown]> = [];
    const db = {
      collection: (name: string) => ({
        findOne: async () => ({ maintenance, revision }),
        updateOne: async (filter: unknown) => {
          calls.push([name, 'updateOne', filter]);
        },
        deleteOne: async (filter: unknown) => {
          calls.push([name, 'deleteOne', filter]);
        },
      }),
    };
    return { calls, service: new InstanceService({ db } as any) };
  };

  afterEach(() => jest.restoreAllMocks());

  it('records this instance', async () => {
    const { calls, service } = fakeDb(null);
    await service.beat();
    expect(calls).toEqual([['instance', 'updateOne', { _id: instanceId }]]);
  });

  it('stops when tower-keys started an operation', async () => {
    const exit = jest
      .spyOn(process, 'exit')
      .mockImplementation((() => undefined) as any);
    const { calls, service } = fakeDb({ operation: 'rotate-data-key' });
    await service.beat();
    expect(exit).toHaveBeenCalledWith(1);
    expect(calls).toEqual([['instance', 'deleteOne', { _id: instanceId }]]);
  });

  it('stops when the keyring changed since it was loaded', async () => {
    const exit = jest
      .spyOn(process, 'exit')
      .mockImplementation((() => undefined) as any);
    const { service } = fakeDb(null, 1);
    await service.beat();
    expect(exit).toHaveBeenCalledWith(1);
  });
});
