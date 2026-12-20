import {
	ionLogoGithub,
	ionLogoGoogle,
	ionLogoMicrosoft,
} from '@quasar/extras/ionicons-v6';

export const providerApi = '/authenticationProviders';
export const providerTypes = {
	entra: {
		label: 'Microsoft Entra ID',
		icon: ionLogoMicrosoft,
		description: 'Sign in through a single Microsoft tenant.',
	},
	oidc: {
		label: 'Generic OpenID Connect',
		icon: 'sym_o_badge',
		description: 'Connect a trusted OpenID issuer.',
	},
	google: {
		label: 'Google',
		icon: ionLogoGoogle,
		description: 'Allow accounts from Google Workspace domains.',
	},
	github: {
		label: 'GitHub',
		icon: ionLogoGithub,
		description: 'Allow members of selected GitHub organizations.',
	},
};
export type ProviderType = keyof typeof providerTypes;
export interface Method {
	id: string;
	type: ProviderType;
	name: string;
	loginPath: string;
}
export type Policy = 'combined' | 'externalOnly';
export interface Membership {
	source: 'token' | 'userinfo' | 'graph';
	policy: Policy;
	claim?: string;
	scope?: string;
}
export const policyLabels: Record<Policy, string> = {
	combined: 'Combined',
	externalOnly: 'External only',
};
export const guid = /^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i;
export interface Registration {
	id: string;
	type: ProviderType;
	clientId: string;
	tenantId?: string;
	issuer: string;
	callbackUrl: string | null;
	revision: number;
	enabled: boolean;
	configuration: {
		name: string;
		membership?: Membership;
		allowed?: string[];
		usernameClaim?: string;
		algorithm?: 'RS256' | 'HS256';
		clientSecretConfigured: boolean;
		transactionSecretConfigured: boolean;
	};
}
export function formOf(p: Registration) {
	const c = p.configuration;
	const m = c.membership;
	return {
		name: c.name,
		enabled: p.enabled,
		clientId: p.clientId,
		issuer: p.issuer,
		tenantId: p.tenantId ?? '',
		usernameClaim: c.usernameClaim ?? 'preferred_username',
		allowed: c.allowed?.join(', ') ?? '',
		algorithm: c.algorithm ?? 'RS256',
		membership: !!m,
		source: m?.source ?? (p.type === 'entra' ? 'graph' : 'token'),
		policy: m?.policy ?? ('combined' as Policy),
		claim: m?.claim ?? 'groups',
		scope: m?.scope ?? '',
		clientSecret: undefined as string | null | undefined,
		transactionSecret: undefined as string | null | undefined,
	};
}
export type Form = ReturnType<typeof formOf>;
export const social = (type: ProviderType) =>
	type === 'google' || type === 'github';
// The membership settings to save; null: groups are assigned in Tower only
export const membershipOf = (type: ProviderType, f: Form): Membership | null =>
	social(type) || !f.membership
		? null
		: {
				source: f.source,
				policy: f.policy,
				...(type === 'oidc'
					? {
							claim: f.claim.trim(),
							...(f.scope.trim() ? { scope: f.scope.trim() } : {}),
						}
					: {}),
			};
export const needsClientSecret = (type: ProviderType, f: Form) =>
	type !== 'oidc' ||
	f.algorithm === 'HS256' ||
	(f.membership && f.source === 'userinfo');
export const restrictions = (s: string) =>
	s.split(',').map((x) => x.trim().toLowerCase());
export function validate(p: Registration, f: Form, testing: boolean) {
	const active = testing || f.enabled;
	if (!f.name.trim()) return 'Enter a display name.';
	if (!f.clientId.trim()) return 'Enter a client ID.';
	if (p.type === 'entra' && !guid.test(f.tenantId.trim()))
		return 'Enter a tenant ID in GUID format.';
	if (p.type === 'oidc' && !/^https:\/\/[^\s?#|]+$/.test(f.issuer.trim()))
		return 'Enter an HTTPS issuer URL.';
	if (social(p.type)) {
		const github = p.type === 'github';
		if (
			restrictions(f.allowed).some(
				(a) => !(github ? /^[a-z0-9-]+$/ : /^[a-z0-9.-]+$/).test(a),
			)
		)
			return github
				? 'Enter valid organization names.'
				: 'Enter valid domain names.';
	} else if (!f.usernameClaim.trim()) return 'Enter a username claim.';
	if (p.type === 'oidc' && f.membership) {
		if (!f.claim.trim()) return 'Enter the claim that contains the groups.';
		const scope = f.scope.trim();
		if (
			scope &&
			(!/^[A-Za-z0-9.:_/-]+$/.test(scope) || scope === 'offline_access')
		)
			return 'Enter one additional scope, other than offline_access.';
	}
	if (active && !p.callbackUrl)
		return 'Ask your operator to configure TOWER_PUBLIC_URL.';
	if (
		f.clientSecret === '' ||
		(active &&
			needsClientSecret(p.type, f) &&
			!p.configuration.clientSecretConfigured &&
			!f.clientSecret)
	)
		return 'Enter a client secret.';
	if (
		p.type === 'oidc' &&
		((f.transactionSecret != null && f.transactionSecret.length < 32) ||
			(active &&
				!p.configuration.transactionSecretConfigured &&
				!f.transactionSecret))
	)
		return 'Enter a transaction secret of at least 32 characters.';
	return '';
}
export function proposal(p: Registration, f: Form) {
	const { type } = p;
	return {
		revision: p.revision,
		enabled: f.enabled,
		...(!p.revision
			? {
					identity: {
						type,
						clientId: f.clientId.trim(),
						...(type === 'oidc' ? { issuer: f.issuer.trim() } : {}),
						...(type === 'entra' ? { tenantId: f.tenantId.trim() } : {}),
					},
				}
			: {}),
		configuration: {
			name: f.name.trim(),
			...(social(type)
				? { allowed: restrictions(f.allowed) }
				: {
						usernameClaim: f.usernameClaim.trim(),
						membership: membershipOf(type, f),
					}),
			...(type === 'oidc' ? { algorithm: f.algorithm } : {}),
			credentials: {
				clientSecret: f.clientSecret,
				transactionSecret: f.transactionSecret,
			},
		},
	};
}
