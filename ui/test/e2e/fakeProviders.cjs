/*
 * Loaded by the tested backend: replaces Google, GitHub, Microsoft Entra ID with
 * Microsoft Graph, and the OpenID Connect issuer https://id.example.com with a
 * local server. A simulation: it says nothing about the real services.
 * POST /state changes how it behaves.
 */
const crypto = require('crypto');
const http = require('http');
const path = require('path');

const backend = (name) => require(path.join(process.cwd(), name));
const axios = backend('node_modules/axios');
const { sign, decode } = backend('node_modules/jsonwebtoken');
const trust = backend('dist/modules/sso/trust.js');
const { providers } = backend('dist/modules/sso/oauth.js');

const URL_OF_FAKE = 'http://127.0.0.1:3141';
const REPLACED = {
	'https://oauth2.googleapis.com/token': `${URL_OF_FAKE}/token`,
	'https://github.com/login/oauth/access_token': `${URL_OF_FAKE}/token`,
};

providers.google.authorizeUrl = `${URL_OF_FAKE}/auth`;
providers.github.authorizeUrl = `${URL_OF_FAKE}/auth`;

(axios.default ?? axios).interceptors.request.use((config) => {
	config.url =
		REPLACED[config.url] ??
		config.url
			.replace(/^https:\/\/api\.github\.com/, URL_OF_FAKE)
			.replace(/^https:\/\/graph\.microsoft\.com/, URL_OF_FAKE)
			.replace(
				/^https:\/\/(?:login\.microsoftonline\.com|id\.example\.com)\/.*\.well-known\/.*$/,
				(url) => `${URL_OF_FAKE}/oidc/discovery?of=${encodeURIComponent(url)}`,
			);
	return config;
});

// The local server uses http, which the deployment trust policy never accepts;
// the policy has its own tests in the backend
trust.destination = () => ({});
trust.transport = () => ({});

const keys = crypto.generateKeyPairSync('rsa', { modulusLength: 2048 });
// Of the same site as Tower, so that a form post carries its cookie
const SIGN_IN = 'http://localhost:3141/oidc/auth';
const codes = new Map();
// Groups asked from Graph, to prove that it was asked
let graphRequests = 0;

const idToken = ({ issuer, client, nonce }) =>
	sign(
		{
			iss: issuer,
			aud: client,
			sub: state.subject ?? 'subject-1',
			nonce,
			tid: issuer.split('/')[3],
			preferred_username: state.username ?? 'erin@example.com',
			...(state.groups ? { groups: state.groups } : {}),
		},
		keys.privateKey,
		{ algorithm: 'RS256', keyid: 'test', expiresIn: 3600 },
	);

const challenges = new Map();
let state = {};

const readBody = async (req) => {
	let body = '';
	for await (const chunk of req) {
		body += chunk;
	}
	return body;
};

const handlers = {
	'/state': async (req) => {
		state = JSON.parse(await readBody(req));
		return {};
	},

	'/auth': (req, res, url) => {
		const target = new URL(url.searchParams.get('redirect_uri'));
		target.searchParams.set('state', url.searchParams.get('state'));

		if (state.cancel) {
			target.searchParams.set('error', 'access_denied');
		} else {
			const code = crypto.randomUUID();
			challenges.set(code, url.searchParams.get('code_challenge'));
			target.searchParams.set('code', code);
		}

		res.writeHead(302, { location: target.href });
	},

	'/token': async (req) => {
		const params = new URLSearchParams(await readBody(req));
		const challenge = crypto
			.createHash('sha256')
			.update(params.get('code_verifier') ?? '')
			.digest('base64url');

		if (
			challenges.get(params.get('code')) !== challenge ||
			params.get('client_secret') !== 'provider-secret'
		) {
			return { error: 'invalid_grant' };
		}

		return {
			access_token: 'access-token',
			id_token: sign(
				{
					iss: 'https://accounts.google.com',
					aud: 'google-id',
					sub: state.subject ?? '123',
					email: state.email ?? 'alice@example.com',
					email_verified: true,
					hd: state.domain ?? 'example.com',
				},
				'any',
				{ expiresIn: 600 },
			),
		};
	},

	'/graphRequests': () => ({ count: graphRequests }),

	'/oidc/discovery': (req, res, url) => ({
		issuer: url.searchParams.get('of').replace(/\/\.well-known.*$/, ''),
		authorization_endpoint: `${SIGN_IN}?of=${encodeURIComponent(url.searchParams.get('of'))}`,
		token_endpoint: `${URL_OF_FAKE}/oidc/token`,
		jwks_uri: `${URL_OF_FAKE}/oidc/keys`,
		userinfo_endpoint: `${URL_OF_FAKE}/oidc/userinfo`,
	}),

	'/oidc/keys': () => ({
		keys: [
			{
				...keys.publicKey.export({ format: 'jwk' }),
				kid: 'test',
				use: 'sig',
				alg: 'RS256',
			},
		],
	}),

	'/oidc/auth': (req, res, url) => {
		const get = (name) => url.searchParams.get(name);
		const signIn = {
			issuer: get('of').replace(/\/\.well-known.*$/, ''),
			client: get('client_id'),
			nonce: get('nonce'),
			challenge: get('code_challenge'),
			directory: get('scope')
				?.split(' ')
				.includes('https://graph.microsoft.com/Group.ReadBasic.All'),
		};
		const answer = { state: get('state') };
		if (get('response_type') === 'id_token') {
			answer.id_token = idToken(signIn);
		} else {
			answer.code = crypto.randomUUID();
			codes.set(answer.code, signIn);
		}
		if (get('response_mode') !== 'form_post') {
			res.writeHead(302, {
				location: `${get('redirect_uri')}?${new URLSearchParams(answer)}`,
			});
			return;
		}
		res.writeHead(200, { 'content-type': 'text/html' });
		res.end(
			`<form method="post" action="${get('redirect_uri')}">${Object.entries(
				answer,
			)
				.map(([name, value]) => `<input name="${name}" value="${value}">`)
				.join('')}</form><script>document.forms[0].submit()</script>`,
		);
	},

	'/oidc/token': async (req, res) => {
		const params = new URLSearchParams(await readBody(req));
		const signIn = codes.get(params.get('code'));
		const challenge = crypto
			.createHash('sha256')
			.update(params.get('code_verifier') ?? '')
			.digest('base64url');
		if (
			signIn?.challenge !== challenge ||
			params.get('client_secret') !== 'provider-secret'
		) {
			res.writeHead(400, { 'content-type': 'application/json' });
			return { error: 'invalid_grant' };
		}
		const id_token = idToken(signIn);
		return {
			access_token: signIn.directory
				? 'fictional-directory-access-token'
				: id_token,
			token_type: 'Bearer',
			id_token,
		};
	},

	'/oidc/userinfo': (req) => ({
		sub: decode(req.headers.authorization.slice(7)).sub,
		...(state.groups ? { groups: state.groups } : {}),
	}),

	'/v1.0/groups': (req, res, url) => {
		if (
			req.headers.authorization !== 'Bearer fictional-directory-access-token' ||
			state.directoryUnavailable
		) {
			res.writeHead(403, { 'content-type': 'application/json' });
			return { error: 'fictional-directory-diagnostics' };
		}
		const filter = url.searchParams.get('$filter');
		const prefix = /^startswith\(displayName,'(.*)'\)$/.exec(filter)?.[1];
		if (!prefix || url.searchParams.get('$select') !== 'id,displayName') {
			res.writeHead(400, { 'content-type': 'application/json' });
			return { error: 'invalid_directory_query' };
		}
		return {
			value: (state.directoryGroups ?? [])
				.filter(({ displayName }) =>
					displayName
						.toLowerCase()
						.startsWith(prefix.replaceAll("''", "'").toLowerCase()),
				)
				.slice(0, Number(url.searchParams.get('$top'))),
		};
	},

	'/v1.0/me/checkMemberGroups': async (req) => {
		graphRequests++;
		const { groupIds } = JSON.parse(await readBody(req));
		return state.graphFails
			? null
			: { value: groupIds.filter((id) => state.groups?.includes(id)) };
	},

	'/user': () => ({ id: 7, login: 'alice' }),

	'/user/memberships/orgs/example': () =>
		state.notMember ? null : { state: 'active' },
};

http
	.createServer(async (req, res) => {
		const url = new URL(req.url, URL_OF_FAKE);
		const output = await handlers[url.pathname]?.(req, res, url);

		if (!res.headersSent) {
			res.writeHead(output ? 200 : 404, { 'content-type': 'application/json' });
		}
		if (!res.writableEnded) {
			res.end(JSON.stringify(output ?? {}));
		}
	})
	.listen(3141, '127.0.0.1');
