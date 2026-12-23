import axios from 'axios';
import { guid, identifier } from './membership';
import { transport } from './trust';

export const groupDirectoryScope =
  'https://graph.microsoft.com/Group.ReadBasic.All';

export interface DirectoryGroup {
  id: string;
  displayName: string;
}

export interface DirectoryMatches {
  groups: DirectoryGroup[];
  hasMore: boolean;
}

export async function searchGraphGroups(
  accessToken: string,
  prefix: string,
): Promise<DirectoryMatches> {
  const pageSize = 20;
  const url = 'https://graph.microsoft.com/v1.0/groups';
  const { data } = await axios.get(url, {
    ...transport(url, 'graph'),
    signal: AbortSignal.timeout(10000),
    maxContentLength: 256 * 1024,
    headers: { Authorization: 'Bearer ' + accessToken },
    params: {
      $filter: `startswith(displayName,'${prefix.replace(/'/g, "''")}')`,
      $select: 'id,displayName',
      $top: pageSize + 1,
    },
  });
  const rows: unknown = data?.value;
  if (!Array.isArray(rows) || rows.length > pageSize + 1)
    throw new Error('Invalid directory response');
  const groups = rows.slice(0, pageSize).map((row): DirectoryGroup => {
    const name = typeof row?.displayName === 'string' && row.displayName.trim();
    if (typeof row?.id !== 'string' || !guid.test(row.id) || !identifier(name))
      throw new Error('Invalid directory group');
    return { id: row.id.toLowerCase(), displayName: name };
  });
  if (new Set(groups.map(({ id }) => id)).size !== groups.length)
    throw new Error('Duplicate directory group');
  return {
    groups,
    hasMore: rows.length > pageSize || Boolean(data['@odata.nextLink']),
  };
}
