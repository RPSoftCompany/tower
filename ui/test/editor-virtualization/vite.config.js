import { fileURLToPath } from 'node:url';
import vue from '@vitejs/plugin-vue';
import { quasar, transformAssetUrls } from '@quasar/vite-plugin';
import { defineConfig } from 'vite';

const path = (relative) => fileURLToPath(new URL(relative, import.meta.url));

export default defineConfig({
	root: path('./'),
	plugins: [vue({ template: { transformAssetUrls } }), quasar()],
	resolve: {
		alias: {
			'boot/axios': path('./syntheticReveal.ts'),
			components: path('../../src/components/'),
		},
	},
});
