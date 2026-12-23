import axios from 'axios';
import {
  resolveMembership,
  MembershipFailure,
} from '../src/modules/sso/membership';
import {
  newProvider,
  configuration,
  securitySettings,
} from '../src/modules/sso/provider';
import { randomUUID } from 'crypto';

const configured = Array.from({ length: 45 }, () => randomUUID());
const graph = { source: 'graph', policy: 'externalOnly' } as const;
const token = { source: 'token', policy: 'combined', claim: 'teams' } as const;
const evidence = {
  configured,
  claims: { sub: 'fictional' },
  accessToken: 'fictional',
};
afterEach(() => jest.restoreAllMocks());
it.each([
  {},
  { teams: null },
  { teams: 'a' },
  { teams: [false] },
  { teams: [''] },
  { teams: [], _claim_names: { teams: 'elsewhere' } },
  { teams: [], hasgroups: true },
])('rejects incomplete or malformed claims %#', async (claims) => {
  await expect(
    resolveMembership(token, { configured, claims }),
  ).rejects.toThrow(MembershipFailure);
});
it('keeps only configured matches and distinguishes an empty list', async () => {
  for (const expected of [[], configured.slice(0, 2)])
    expect(
      await resolveMembership(token, {
        configured,
        claims: { teams: [...expected, 'unrelated'] },
      }),
    ).toEqual(expected);
});
it.each([
  {},
  { hasgroups: true, _claim_names: { groups: 'untrusted' } },
  { groups: ['unverified'] },
])(
  'uses delegated transitive checks independent of claims %#',
  async (claims) => {
    const post = jest
      .spyOn(axios, 'post')
      .mockImplementation(async (url, body: any, options) => {
        expect(url).toBe(
          'https://graph.microsoft.com/v1.0/me/checkMemberGroups',
        );
        expect(options.headers.Authorization).toBe('Bearer fictional');
        expect(options.maxRedirects).toBe(0);
        return { status: 200, data: { value: body.groupIds.slice(0, 1) } };
      });
    expect(await resolveMembership(graph, { ...evidence, claims })).toEqual([
      configured[0],
      configured[20],
      configured[40],
    ]);
    expect(post.mock.calls.map((c) => (c[1] as any).groupIds.length)).toEqual([
      20, 20, 5,
    ]);
  },
);
it.each([401, 403, 429, 503, 'timeout', 'extra', 'shape', 'partial'])(
  'never accepts a partial Graph result after %s',
  async (fault) => {
    const post = jest
      .spyOn(axios, 'post')
      .mockResolvedValueOnce({ status: 200, data: { value: [configured[0]] } });
    if (fault === 'timeout') post.mockRejectedValueOnce(new Error('secret'));
    else
      post.mockResolvedValueOnce({
        status: typeof fault === 'number' ? fault : 200,
        data: {
          value:
            fault === 'extra' ? [configured[0]] : fault === 'shape' ? null : [],
          ...(fault === 'partial' ? { '@odata.nextLink': 'ignored' } : {}),
        },
      });
    await expect(resolveMembership(graph, evidence)).rejects.toThrow(
      MembershipFailure,
    );
    expect(post).toHaveBeenCalledTimes(2);
  },
);
it('accepts a verified empty response', async () => {
  jest
    .spyOn(axios, 'post')
    .mockResolvedValue({ status: 200, data: { value: [] } });
  expect(await resolveMembership(graph, evidence)).toEqual([]);
});
it('binds policy to the proof and rejects contradictory sources', () => {
  const p = newProvider({
    type: 'entra',
    tenantId: randomUUID(),
    clientId: 'test',
  });
  const c = { name: 'Tenant', usernameClaim: 'name' };
  const key = (membership: unknown) =>
    securitySettings({
      ...p,
      configuration: configuration(p, { ...c, membership }),
    });
  expect(key(graph)).not.toBe(key({ ...graph, policy: 'combined' }));
  for (const membership of [
    token,
    { policy: 'externalOnly' },
    { ...graph, source: 'disabled' },
  ])
    expect(() => key(membership)).toThrow();
});
