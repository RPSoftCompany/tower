/*
 * Loaded by the tested backend: replaces Google and GitHub with a local server.
 * POST /state changes how it behaves.
 */
const crypto = require('crypto');
const http = require('http');
const path = require('path');

const backend = (name) => require(path.join(process.cwd(), name));
const axios = backend('node_modules/axios');
const { sign } = backend('node_modules/jsonwebtoken');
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
		config.url.replace(/^https:\/\/api\.github\.com/, URL_OF_FAKE);
	return config;
});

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
		res.end(JSON.stringify(output ?? {}));
	})
	.listen(3141, '127.0.0.1');
