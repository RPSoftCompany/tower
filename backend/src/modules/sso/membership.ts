import axios from 'axios';
import { transport } from './trust';
export interface Membership {
  source: 'token' | 'userinfo' | 'graph';
  policy: 'combined' | 'externalOnly';
  claim?: string;
  scope?: string;
}
interface Evidence {
  claims: Record<string, unknown>;
  accessToken?: string;
  userinfo?: string;
  configured: string[];
}
type Resolver = (m: Membership, e: Evidence) => Promise<string[]>;
export class MembershipFailure extends Error {
  constructor() {
    super('Check group claims, provider consent and availability.');
  }
}
export const guid = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
export const identifier = (v: unknown): v is string =>
  typeof v === 'string' && !!v && v.trim() === v && !/[\x00-\x1f]/.test(v);
function requireValid(value: unknown): asserts value {
  if (!value) throw new MembershipFailure();
}
function extract(data: any, claim: string) {
  requireValid(
    data &&
      !data.error &&
      Object.prototype.hasOwnProperty.call(data, claim) &&
      !data.hasgroups &&
      !data._claim_names?.[claim] &&
      !data['@odata.nextLink'] &&
      !data[claim + '@odata.nextLink'],
  );
  const list = data[claim];
  requireValid(Array.isArray(list) && list.every(identifier));
  return list;
}
const graphUrl = 'https://graph.microsoft.com/v1.0/me/checkMemberGroups';
const resolvers: Record<Membership['source'], Resolver> = {
  token: async (m, e) => extract(e.claims, m.claim),
  userinfo: async (m, e) => {
    requireValid(e.accessToken && e.userinfo);
    const { data, status } = await axios.get(e.userinfo, {
      ...transport(e.userinfo),
      signal: AbortSignal.timeout(10000),
      headers: { Authorization: 'Bearer ' + e.accessToken },
    });
    requireValid(status === 200 && data?.sub === e.claims.sub);
    return extract(data, m.claim);
  },
  graph: async (_, e) => {
    requireValid(e.accessToken);
    const signal = AbortSignal.timeout(15000);
    const result: string[] = [];
    // One batch at a time. Never use partial evidence or retry throttled requests.
    for (let i = 0; i < e.configured.length; i += 20) {
      const groupIds = e.configured.slice(i, i + 20);
      const { data, status } = await axios.post(
        graphUrl,
        { groupIds },
        {
          ...transport(graphUrl, 'graph'),
          signal,
          headers: { Authorization: 'Bearer ' + e.accessToken },
        },
      );
      requireValid(status === 200 && !data?.error);
      const ids = extract(data, 'value').map((id: string) => id.toLowerCase());
      requireValid(
        ids.every((id: string) => groupIds.includes(id)) &&
          new Set(ids).size === ids.length,
      );
      result.push(...ids);
    }
    return result;
  },
};
export async function resolveMembership(m: Membership, e: Evidence) {
  try {
    const verified = new Set(await resolvers[m.source](m, e));
    return e.configured.filter((id) => verified.has(id));
  } catch {
    throw new MembershipFailure();
  }
}
