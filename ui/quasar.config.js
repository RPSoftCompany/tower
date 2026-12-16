/*
 * This file runs in a Node context (it's NOT transpiled by Babel), so use only
 * the ES6 features that are supported by your Node version. https://node.green/
 */

// Configuration for your app
// https://v2.quasar.dev/quasar-cli-vite/quasar-config-js

import { defineConfig } from '#q-app';
import tailwindcss from '@tailwindcss/vite';

export default defineConfig(async (ctx) => {
	return {
		eslint: {
			// fix: true,
			// include = [],
			// exclude = [],
			// rawOptions = {},
			warnings: true,
			errors: true,
		},

		// https://v2.quasar.dev/quasar-cli-vite/prefetch-feature
		// preFetch: true,

		// app boot file (/src/boot)
		// --> boot files are part of "main.js"
		// https://v2.quasar.dev/quasar-cli-vite/boot-files
		boot: ['axios'],

		// https://v2.quasar.dev/quasar-cli-vite/quasar-config-js#css
		css: [
			'~@fontsource-variable/inter',
			'~@fontsource/ibm-plex-mono/400.css',
			'~@fontsource/ibm-plex-mono/500.css',
			'~@fontsource/ibm-plex-mono/600.css',
			'tokens.css',
			'app.scss',
			'tailwind.css',
		],

		// https://github.com/quasarframework/quasar/tree/dev/extras
		extras: [
			// 'ionicons-v4',
			// 'mdi-v5',
			// 'fontawesome-v6',
			// 'eva-icons',
			// 'themify',
			// 'line-awesome',
			// 'roboto-font-latin-ext', // this or either 'roboto-font', NEVER both!

			'material-symbols-outlined',
			'mdi-v7',
			// 'material-icons', // optional, you are not bound to it
			// 'ionicons-v6'
		],

		// Full list of options: https://v2.quasar.dev/quasar-cli-vite/quasar-config-js#build
		build: {
			target: {
				browser: ['es2022', 'edge111', 'firefox128', 'chrome111', 'safari16.4'],
				node: 'node26',
			},

			typescript: {
				strict: true, // (recommended) enables strict settings for TypeScript
				vueShim: true, // required when using ESLint with type-checked rules, will generate a shim file for `*.vue` files
			},

			// @quasar/app-vite v3 no longer provides these aliases by default
			alias: Object.fromEntries(
				['boot', 'components', 'layouts', 'pages', 'stores'].map((dir) => [
					dir,
					ctx.appPaths.resolve.src(dir),
				]),
			),

			vueRouterMode: 'history', // available values: 'hash', 'history'
			// vueRouterBase,
			// vueDevtools,
			// The Liquid editors (vue3-ace-editor) start in mounted(), an Options API hook
			vueOptionsAPI: true,

			// rebuildCache: true, // rebuilds Vite/linter/etc cache on startup

			publicPath: '/',
			// analyze: true,
			// env: {},
			// rawDefine: {}
			// ignorePublicFolder: true,
			minify: true,
			// polyfillModulePreload: true,
			// distDir

			// Every asset is a file: the Content Security Policy of Tower does not
			// allow data: URLs
			extendViteConf(viteConf) {
				viteConf.build.assetsInlineLimit = 0;
			},
			// viteVuePluginOptions: {},

			vitePlugins: [[tailwindcss, {}]],
		},

		// Full list of options: https://v2.quasar.dev/quasar-cli-vite/quasar-config-js#devServer
		devServer: {
			// https: true
			open: true, // opens browser window automatically
		},

		// https://v2.quasar.dev/quasar-cli-vite/quasar-config-js#framework
		framework: {
			config: {
				dark: false,
				ripple: false,
			},

			iconSet: 'svg-material-symbols-outlined', // Quasar icon set
			// lang: 'en-US', // Quasar language pack

			// For special cases outside of where the auto-import strategy can have an impact
			// (like functional components as one of the examples),
			// you can manually specify Quasar components/directives to be available everywhere:
			//
			// components: [],
			// directives: [],

			// Quasar plugins
			plugins: ['Notify', 'Cookies', 'LocalStorage'],
		},

		animations: 'all', // --- includes all animations
		// https://v2.quasar.dev/options/animations
		// animations: [],

		// https://v2.quasar.dev/quasar-cli-vite/quasar-config-js#sourcefiles
		// sourceFiles: {
		//   rootComponent: 'src/App.vue',
		//   router: 'src/router/index',
		//   store: 'src/store/index',
		//   registerServiceWorker: 'src-pwa/register-service-worker',
		//   serviceWorker: 'src-pwa/custom-service-worker',
		//   pwaManifestFile: 'src-pwa/manifest.json',
		//   electronMain: 'src-electron/electron-main',
		//   electronPreload: 'src-electron/electron-preload'
		// },

		// https://v2.quasar.dev/quasar-cli-vite/developing-ssr/configuring-ssr
		ssr: {
			// ssrPwaHtmlFilename: 'offline.html', // do NOT use index.html as name!
			// will mess up SSR

			// extendSSRWebserverConf (esbuildConf) {},
			// extendPackageJson (json) {},

			pwa: false,

			maxAge: 1000 * 60 * 60 * 24,

			manualStoreHydration: false,
			manualPostHydrationTrigger: false,

			prodPort: 3000, // The default port that the production server should use
			// (gets superseded if process.env.PORT is specified at runtime)

			middlewares: [
				'render', // keep this as last one
			],
		},

		// https://v2.quasar.dev/quasar-cli-vite/developing-pwa/configuring-pwa
		pwa: {
			workboxMode: 'generateSW', // or 'injectManifest'
			injectPwaMetaTags: true,
			swFilename: 'sw.js',
			manifestFilename: 'manifest.json',
			useCredentialsForManifestTag: false,
			// useFilenameHashes: true,
			// extendGenerateSWOptions (cfg) {}
			// extendInjectManifestOptions (cfg) {},
			// extendManifestJson (json) {}
			// extendPWACustomSWConf (esbuildConf) {}
		},

		// Full list of options: https://v2.quasar.dev/quasar-cli-vite/developing-cordova-apps/configuring-cordova
		cordova: {
			// noIosLegacyBuildFlag: true, // uncomment only if you know what you are doing
		},

		// Full list of options: https://v2.quasar.dev/quasar-cli-vite/developing-capacitor-apps/configuring-capacitor
		capacitor: {
			hideSplashscreen: true,
		},

		// Full list of options: https://v2.quasar.dev/quasar-cli-vite/developing-electron-apps/configuring-electron
		electron: {
			// extendElectronMainConf (esbuildConf)
			// extendElectronPreloadConf (esbuildConf)

			inspectPort: 5858,

			bundler: 'packager', // 'packager' or 'builder'

			packager: {
				// https://github.com/electron-userland/electron-packager/blob/master/docs/api.md#options
				// OS X / Mac App Store
				// appBundleId: '',
				// appCategoryType: '',
				// osxSign: '',
				// protocol: 'myapp://path',
				// Windows only
				// win32metadata: { ... }
			},

			builder: {
				// https://www.electron.build/configuration/configuration

				appId: 'tower-ui',
			},
		},

		// Full list of options: https://v2.quasar.dev/quasar-cli-vite/developing-browser-extensions/configuring-bex
		bex: {
			contentScripts: ['my-content-script'],

			// extendBexScriptsConf (esbuildConf) {}
			// extendBexManifestJson (json) {}
		},
	};
});
