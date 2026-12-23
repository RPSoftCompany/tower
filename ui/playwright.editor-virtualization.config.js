import { defineConfig } from '@playwright/test';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const baseURL = 'http://127.0.0.1:35452';
const output = mkdtempSync(join(tmpdir(), 'tower-editor-build-'));
const config =
	'--config test/editor-virtualization/vite.config.js --configLoader runner';
const outDir = JSON.stringify(output);

export default defineConfig({
	testDir: './test/editor-virtualization',
	workers: 1,
	retries: 0,
	reporter: 'list',
	use: { baseURL, channel: 'chrome', viewport: { width: 1440, height: 900 } },
	webServer: {
		command: `vite build ${config} --outDir ${outDir} && vite preview ${config} --outDir ${outDir} --host 127.0.0.1 --port 35452 --strictPort`,
		url: baseURL,
		reuseExistingServer: false,
	},
});
