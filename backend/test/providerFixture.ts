import { legacyProviders } from '../src/modules/sso/provider';
import { LoginAttempt } from '../src/modules/sso/providers.service';
import { useTestKeys } from './testKeys';

export function providerFixture(disabled = false) {
  useTestKeys();
  const providers = disabled ? [] : legacyProviders();
  const pending = new Map<string, LoginAttempt>();
  return {
    methods: async () => providers,
    lookup: async (key: string) => providers.find((p) => p.alias === key),
    remember: async (tx: LoginAttempt) => pending.set(tx._id, tx),
    consume: async (
      p: (typeof providers)[number],
      state: string,
      challenge: string,
    ) => {
      const tx = pending.get(state);
      if (tx?.challenge !== challenge || tx.providerId !== p._id) return null;
      pending.delete(state);
      return tx;
    },
    login: async (_p: unknown, run: () => Promise<unknown>) => run(),
  };
}
