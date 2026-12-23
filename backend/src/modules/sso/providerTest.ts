import { createHash, randomBytes } from 'crypto';
import { Types } from 'mongoose';
import { aadOf } from '../../crypto/aad';
import { encryptSecret, decryptSecret } from '../../crypto/keys';
import { readCredential } from '../../crypto/settingsCredentials';
import { AdminRequest } from '../system-settings/adminReauthentication';
import type { DirectoryMatches } from './graphDirectory';
import { Provider, securitySettings } from './provider';
import { callbackUrl } from './sso.urls';

export interface TestOwner {
  member: Types.ObjectId;
  sessionHash: string;
}
export interface LoginAttempt {
  _id: string;
  challenge: string;
  nonce: string;
  expires: Date;
  providerId: string;
  revision: number;
  owner?: TestOwner;
  purpose?: 'directory';
  proposal?: string;
  status?: 'pending' | 'checking' | 'failed' | 'verified';
}
export const random = () => randomBytes(32).toString('base64url');
export const ownerOf = (req: AdminRequest) => ({
  member: req.__userData._id,
  sessionHash: createHash('sha256').update(req.__accessToken).digest('hex'),
});
export const live = { $expr: { $gt: ['$expires', '$$NOW'] } };

function context(tx: LoginAttempt, purpose = 'provider-test') {
  return aadOf(
    purpose,
    tx._id,
    tx.providerId,
    tx.revision,
    tx.owner.member.toString(),
    tx.owner.sessionHash,
    tx.challenge,
    tx.nonce,
    tx.expires.getTime(),
  );
}

export function seal(tx: LoginAttempt, provider: Provider, replaced: string[]) {
  return encryptSecret(
    context(tx),
    JSON.stringify({ provider, replaced, url: callbackUrl(provider) }),
  );
}
export function open(tx: LoginAttempt) {
  const payload = JSON.parse(decryptSecret(context(tx), tx.proposal)) as {
    provider: Provider;
    replaced: string[];
    url: string;
  };
  if (payload.url !== callbackUrl(payload.provider))
    throw new Error('Public origin changed');
  return payload;
}
export function matches(tx: LoginAttempt, p: Provider, replaced: string[]) {
  const tested = open(tx);
  if (
    securitySettings(p) !== securitySettings(tested.provider) ||
    JSON.stringify(replaced) !== JSON.stringify(tested.replaced)
  )
    return false;
  // Omitted credentials come from the same immutable revision. Compare
  // explicit replacements only, since encryption generates a fresh nonce.
  for (const field of ['clientSecret', 'transactionSecret'] as const) {
    if (!replaced.includes(field)) continue;
    const a = p.configuration.credentials,
      b = tested.provider.configuration.credentials;
    if (!a[field] || !b[field]) {
      if (a[field] !== b[field]) return false;
    } else if (
      readCredential(p, a, field) !== readCredential(tested.provider, b, field)
    )
      return false;
  }
  return true;
}

type DirectoryPayload =
  { prefix: string; sessionId: string; url: string } | DirectoryMatches;

export function sealDirectory(tx: LoginAttempt, data: DirectoryPayload) {
  return encryptSecret(context(tx, 'provider-directory'), JSON.stringify(data));
}

export function openDirectory(tx: LoginAttempt): DirectoryPayload {
  return JSON.parse(
    decryptSecret(context(tx, 'provider-directory'), tx.proposal),
  );
}
