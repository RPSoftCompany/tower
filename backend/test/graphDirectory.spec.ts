import axios from 'axios';
import { randomUUID } from 'crypto';
import { searchGraphGroups } from '../src/modules/sso/graphDirectory';

afterEach(() => jest.restoreAllMocks());

it('searches only the fixed Graph directory endpoint by a literal display-name prefix', async () => {
  const match = { id: randomUUID(), displayName: "Engineering's team" };
  const get = jest.spyOn(axios, 'get').mockResolvedValue({
    data: {
      value: [{ ...match, description: 'Unrequested data' }],
      '@odata.nextLink': 'https://graph.microsoft.com/example-continuation',
    },
  });
  const result = await searchGraphGroups('fictional-token', "Engineering's");
  expect(get).toHaveBeenCalledTimes(1);
  expect(get).toHaveBeenCalledWith(
    'https://graph.microsoft.com/v1.0/groups',
    expect.objectContaining({
      maxRedirects: 0,
      headers: { Authorization: 'Bearer fictional-token' },
      params: {
        $filter: "startswith(displayName,'Engineering''s')",
        $select: 'id,displayName',
        $top: 21,
      },
    }),
  );
  expect(result).toEqual({ groups: [match], hasMore: true });
});

it('bounds results and preserves distinct groups that have the same display name', async () => {
  const groups = Array.from({ length: 21 }, () => ({
    id: randomUUID(),
    displayName: 'Engineering',
  }));
  jest.spyOn(axios, 'get').mockResolvedValue({ data: { value: groups } });
  expect(await searchGraphGroups('fictional-token', 'Eng')).toEqual({
    groups: groups.slice(0, 20),
    hasMore: true,
  });
});

it('rejects malformed Graph results', async () => {
  jest.spyOn(axios, 'get').mockResolvedValue({
    data: { value: [{ id: 'group-without-guid', displayName: 'Engineering' }] },
  });
  await expect(searchGraphGroups('fictional-token', 'Eng')).rejects.toThrow(
    'Invalid directory group',
  );
});
