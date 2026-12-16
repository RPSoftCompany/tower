import { expect, test } from '@playwright/test';
import { api, getAdminToken, loginAsAdmin } from './helpers.js';

// The Content Security Policy that the production backend enforces
// (backend/src/helpers/securityHeaders.ts)
const UI_POLICY =
	"default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self'; font-src 'self'; connect-src 'self'; worker-src 'none'; frame-src 'none'; object-src 'none'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'";
const API_POLICY =
	"default-src 'none'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'";

const policyOf = (response) => response.headers.get('content-security-policy');

// Everything the policy blocks, on every page the test opens
const violations = async (page) => {
	const found = [];
	await page.exposeFunction('reportViolation', (el) => found.push(el));
	await page.addInitScript(() =>
		document.addEventListener('securitypolicyviolation', (e) =>
			window.reportViolation(
				`${location.pathname}: ${e.effectiveDirective} ${e.blockedURI}`,
			),
		),
	);
	return found;
};

test('each kind of answer has its policy and the other headers', async () => {
	const token = await getAdminToken();
	const get = (path, headers = {}) =>
		fetch(`http://localhost:3140${path}`, { headers });

	const page = await get('/settings/hooks', { Accept: 'text/html' });
	const [, script] = /src="(\/assets\/[^"]+\.js)"/.exec(await page.text());
	for (const response of [page, await get(script), await get('/favicon.svg')]) {
		expect(response.status).toBe(200);
		expect(policyOf(response)).toBe(UI_POLICY);
	}

	const authorized = { Authorization: token };
	for (const response of [
		await get('/v1/PROD', authorized),
		await get('/configurations', authorized),
		await get('/configurations'),
		await get('/health'),
		await get('/nothing-here'),
	]) {
		expect(policyOf(response)).toBe(API_POLICY);
		expect(response.headers.get('x-content-type-options')).toBe('nosniff');
		expect(response.headers.get('x-frame-options')).toBe('DENY');
		expect(response.headers.get('referrer-policy')).toBe('same-origin');
	}

	// What a configuration is served as does not change
	const configuration = await get('/v1/PROD', authorized);
	expect(configuration.headers.get('content-type')).toBe(
		'text/plain; charset=utf-8',
	);
	expect(await configuration.text()).toContain('greeting=hello-prod');
});

for (const theme of ['light', 'dark']) {
	test(`blocks nothing Tower needs, ${theme}`, async ({ page }) => {
		test.setTimeout(120000);
		const found = await violations(page);
		await page.emulateMedia({ colorScheme: theme });
		await loginAsAdmin(page);

		for (const path of [
			'/configuration',
			'/deliveries',
			'/archive',
			'/timeArchive',
			'/findVariable',
			'/bases/Environment',
			'/settings/users',
			'/settings/groups',
			'/settings/connections/vault',
			'/settings/connections/aws',
			'/settings/models',
			'/settings/logs',
		]) {
			await page.goto(path);
			await page.waitForLoadState('networkidle');
		}

		// The editor of templates: highlighting, completion and search
		await page.goto('/settings/endpointsAndTemplates');
		const editor = page.locator('.tower-template .ace_editor');
		await expect(editor.locator('.ace_keyword').first()).toBeVisible();
		await editor.locator('.ace_content').click();
		await page.keyboard.press('Control+End');
		await page.keyboard.type(' {{ vari');
		const completion = page.locator('.ace_autocomplete');
		await expect(completion).toBeVisible();
		// Its styles are there: without them the list is part of the page
		await expect(completion).toHaveCSS('position', 'fixed');
		await page.keyboard.press('Escape');
		await page.keyboard.press('Control+f');
		const search = page.locator('.ace_search');
		await expect(search).toBeVisible();
		await expect(search).toHaveCSS('position', 'absolute');

		// The editor of Hooks
		page.on('dialog', (dialog) => dialog.accept());
		await page.goto('/settings/hooks');
		await page
			.locator('#tower-hook-model-ConstantVariable')
			.getByRole('button', { name: /^After create/ })
			.click();
		await page.getByRole('button', { name: 'Add hook' }).click();
		await expect(page.getByLabel('Destination URL')).toBeVisible();

		expect(found).toEqual([]);
	});
}

test('blocks scripts, styles and requests from elsewhere', async ({ page }) => {
	const found = await violations(page);
	await loginAsAdmin(page);

	const ran = await page.evaluate(async () => {
		const add = (name, values) => {
			const element = Object.assign(document.createElement(name), values);
			document.body.append(element);
		};
		add('script', { textContent: 'window.inlineRan = true' });
		add('script', { src: 'data:text/javascript,window.dataRan=true' });
		add('script', { src: 'https://cdn.example/x.js' });
		add('div', { innerHTML: '<img src="x" onerror="window.handlerRan=true">' });
		add('style', { textContent: 'body { outline: 7px solid red }' });
		// In its own task: what Playwright runs itself may use eval
		const evaluated = await new Promise((resolve) =>
			setTimeout(() => {
				try {
					resolve(window.eval('true'));
				} catch {
					resolve(false);
				}
			}),
		);
		const sent = await fetch('https://elsewhere.example/').then(
			() => true,
			() => false,
		);
		await new Promise((resolve) => setTimeout(resolve, 300));
		return [
			window.inlineRan,
			window.dataRan,
			window.handlerRan,
			evaluated,
			sent,
			getComputedStyle(document.body).outlineWidth === '7px',
		].map(Boolean);
	});

	expect(ran).toEqual([false, false, false, false, false, false]);
	const directives = found.map((el) => el.split(' ')[1]);
	for (const directive of [
		'script-src-elem',
		'script-src-attr',
		'script-src',
		'style-src-elem',
		'connect-src',
	]) {
		expect(directives).toContain(directive);
	}
});

test('a configuration opened in the browser runs no script', async ({
	browser,
}) => {
	const token = await getAdminToken();
	const { _id } = await api(
		'POST',
		'/restConfigurations',
		{
			url: 'csp-xml/{Environment}',
			returnType: 'xml',
			template:
				'<html xmlns="http://www.w3.org/1999/xhtml"><body><p>shown</p><script>document.title = "ran"</script></body></html>',
			sequenceNumber: 50,
		},
		token,
	);

	const context = await browser.newContext({
		extraHTTPHeaders: { Authorization: token },
	});
	try {
		const page = await context.newPage();
		// What is asked for as text/html is always the UI
		await page.route('**/v1/**', (route) =>
			route.continue({
				headers: { ...route.request().headers(), accept: 'application/xml' },
			}),
		);
		const response = await page.goto('/v1/csp-xml/PROD');
		expect(response.headers()['content-type']).toContain('text/xml');
		await expect(page.getByText('shown')).toBeVisible();
		expect(await page.title()).not.toBe('ran');
	} finally {
		await context.close();
		await api('DELETE', `/restConfigurations/${_id}`, null, token);
	}
});
