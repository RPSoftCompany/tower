import { Types } from 'mongoose';
import {
  checkLegacyWhere,
  legacyFieldsOf,
  legacyMatchOf,
  legacyPageOf,
  legacySortOf,
  matchOf,
  parseAuditQuery,
  sortOf,
} from '../src/modules/audits/auditQuery';

describe('audit events query', () => {
  it('defaults to the newest first, 20 a page', () => {
    const query = parseAuditQuery({});

    expect(query).toMatchObject({
      sort: 'date',
      descending: true,
      skip: 0,
      limit: 20,
    });
    expect(sortOf(query)).toEqual({ date: -1, _id: -1 });
    expect(matchOf(query)).toEqual({});
  });

  it('reads every filter', () => {
    const user = '6b1c61c32b3e20762be87841';
    const query = parseAuditQuery({
      q: ' models ',
      from: '2026-03-29T00:30:00.000+01:00',
      to: '2026-03-29T03:30:00Z',
      user,
      entity: 'configurationModels',
      notMethod: 'GET',
      outcome: 'failure',
      statusCode: '4xx',
      sort: 'user',
      order: 'asc',
      skip: '40',
      limit: '100',
    });

    expect(query).toMatchObject({
      q: 'models',
      user: new Types.ObjectId(user),
      entity: 'configurationModels',
      notMethod: 'GET',
      outcome: 'failure',
      statusCode: { family: 4 },
      sort: 'user',
      descending: false,
      skip: 40,
      limit: 100,
    });
    // Times keep their instant, across a change of daylight saving time
    expect(query.from.toISOString()).toBe('2026-03-28T23:30:00.000Z');
    expect(query.to.toISOString()).toBe('2026-03-29T03:30:00.000Z');
    expect(sortOf(query)).toEqual({ sortUser: 1, date: -1, _id: -1 });

    const and = (matchOf(query) as any).$and;
    expect(and).toContainEqual({ status: 'ERROR' });
    expect(and).toContainEqual({ method: { $ne: 'GET' } });
    expect(and).toContainEqual({ userId: new Types.ObjectId(user) });
  });

  it.each([
    [{ limit: '101' }],
    [{ limit: '0' }],
    [{ skip: '-1' }],
    [{ sort: 'body' }],
    [{ order: 'up' }],
    [{ user: 'admin' }],
    [{ method: 'get' }],
    [{ outcome: 'ok' }],
    [{ statusCode: '-1' }],
    [{ from: '2026-01-01T10:00' }],
    [{ from: '2026-02-01T00:00Z', to: '2026-01-01T00:00Z' }],
    [{ q: 'x'.repeat(201) }],
    [{ q: ['a', 'b'] }],
    [{ body: 'x' }],
    [{ where: '{}' }],
  ])('refuses %j', (raw) => {
    expect(() => parseAuditQuery(raw as any)).toThrow();
  });

  it('searches only metadata, escaped', () => {
    const named = [new Types.ObjectId()];
    const match = JSON.stringify(
      matchOf(parseAuditQuery({ q: 'a.b(' }), named),
    );

    expect(match).toContain('a\\\\.b\\\\(');
    expect(match).not.toMatch(/body|query|errorDescription/);
    expect(match).toContain('redaction');
  });

  it('treats unknown codes as such', () => {
    const match: any = matchOf(parseAuditQuery({ statusCode: 'unknown' }));

    expect(match.$and[0].statusCode.$nin).toContain(404);
    expect(match.$and[0].statusCode.$nin).toContain('404');
  });
});

describe('legacy audit filter', () => {
  it.each([
    [{ body: { like: 'password' } }],
    [{ query: 'x' }],
    [{ errorDescription: { $exists: true } }],
    [{ or: [{ body: { $regex: 'pass' } }] }],
    [{ and: [{ or: [{ redaction: null }] }] }],
    [{ url: { $where: 'true' } }],
    [{ url: { $elemMatch: {} } }],
    [{ $expr: { $eq: [1, 1] } }],
    [{ url: { $in: [{ $regex: 'x' }] } }],
  ])('refuses %j', (where) => {
    expect(() => checkLegacyWhere(where)).toThrow();
  });

  it('accepts metadata conditions', () => {
    expect(() =>
      checkLegacyWhere({
        entity: 'configurations',
        method: { $in: ['POST', 'PUT'] },
        or: [{ user: { ilike: 'adm' } }, { statusCode: { $gte: 400 } }],
      }),
    ).not.toThrow();
  });

  it('matches user by recorded and current names', async () => {
    const id = new Types.ObjectId();
    const match = await legacyMatchOf({ user: 'admin' }, async () => [id]);

    expect(match.$and[0].$or).toEqual([
      { username: 'admin' },
      { username: { $exists: false }, userId: { $in: [id] } },
    ]);
  });

  it('keeps matching codes and times as the text it returns', async () => {
    const match = await legacyMatchOf(
      { statusCode: '200', date: { ilike: '2026-12' } },
      async () => [],
    );

    expect(match.$and[0]).toEqual({ statusCode: { $in: [200, '200'] } });
    expect(match.$and[1].$expr.$regexMatch.input).toEqual({
      $toString: '$date',
    });
  });

  it('guards paths saved before 4.0', async () => {
    const match = JSON.stringify(
      await legacyMatchOf({ url: { like: 'v1' } }, async () => []),
    );

    expect(match).toContain('redaction');
  });

  it('orders, selects and pages only what is allowed', () => {
    expect(legacySortOf('date ASC')).toEqual({ date: 1, _id: -1 });
    expect(legacySortOf({ 'userId.username': -1 })).toEqual({
      sortUser: -1,
      date: -1,
      _id: -1,
    });
    expect(() => legacySortOf({ body: 1 })).toThrow();
    expect(() => legacySortOf('errorDescription DESC')).toThrow();
    expect(legacyFieldsOf({ url: true, body: true })).toEqual(['url', 'body']);
    expect(() => legacyFieldsOf({ redaction: true })).toThrow();
    expect(legacyPageOf({})).toEqual({ skip: 0, limit: 1000 });
    expect(legacyPageOf({ limit: 5000, skip: 3 })).toEqual({
      skip: 3,
      limit: 1000,
    });
    expect(() => legacyPageOf({ limit: -1 })).toThrow();
  });
});
