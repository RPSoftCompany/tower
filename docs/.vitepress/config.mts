import { copyFileSync, mkdirSync, readFileSync } from 'node:fs';
import { posix } from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitepress';
import { withMermaid } from 'vitepress-plugin-mermaid';

const repository = 'https://github.com/RPSoftCompany/tower';
const root = (path: string) =>
  fileURLToPath(new URL(`../../${path}`, import.meta.url));

// The version of Tower these pages describe: the one of this repository
const version: string = JSON.parse(
  readFileSync(root('package.json'), 'utf8'),
).version;
// Set by the publishing workflow when this version is published on Docker Hub
const released = process.env.TOWER_DOCS_RELEASED === 'true';

// Where the site is served: /tower/ on GitHub Pages, / on a domain of its own
const base = process.env.TOWER_DOCS_BASE ?? '/tower/';

// The logo of Tower comes from the UI, its only source
mkdirSync(root('docs/public/brand'), { recursive: true });
for (const file of ['tower-icon.svg', 'tower-icon-light.svg', 'favicon.svg']) {
  copyFileSync(root(`ui/public/${file}`), root(`docs/public/brand/${file}`));
}

const config = defineConfig({
  title: 'Tower',
  description:
    'Documentation of Tower, an open-source configuration server with a configuration hierarchy defined by each organization.',
  lang: 'en',
  base,
  // The repository's documents at docs/ that are not pages of the site
  srcExclude: ['**/README.md', 'examples/**', 'scripts/**'],
  lastUpdated: false,
  // Links to http://localhost:... are for the reader's own machine
  ignoreDeadLinks: 'localhostLinks',
  head: [
    [
      'link',
      { rel: 'icon', type: 'image/svg+xml', href: `${base}brand/favicon.svg` },
    ],
  ],
  markdown: {
    // The high-contrast variants: the default ones are below 4.5:1 on our
    // backgrounds (comments, keywords and strings)
    theme: {
      light: 'github-light-high-contrast',
      dark: 'github-dark-high-contrast',
    },
    config: (md) => {
      // Documents of the repository's root, such as SECURITY.md, are included
      // in pages as they are: their links to docs/... become links to pages
      md.core.ruler.push('tower-root-links', (state) => {
        const page = state.env.relativePath ?? '';
        for (const token of state.tokens) {
          for (const child of token.children ?? []) {
            const href = child.type === 'link_open' && child.attrGet('href');
            if (href && href.startsWith('docs/')) {
              child.attrSet(
                'href',
                posix.relative(posix.dirname(page), href.slice('docs/'.length)),
              );
            }
          }
        }
      });
    },
  },
  themeConfig: {
    logo: {
      light: '/brand/tower-icon.svg',
      dark: '/brand/tower-icon-light.svg',
      alt: '',
    },
    siteTitle: 'Tower',
    search: { provider: 'local' },
    nav: [
      { text: 'User guide', link: '/user-guide/finding-configurations' },
      { text: 'Administration', link: '/administration/bases-and-values' },
      { text: 'Integrations', link: '/integrations/' },
      { text: 'Installation', link: '/operations/installation' },
      {
        text: released ? `${version}` : `${version} (development)`,
        items: [
          {
            text: 'Changelog',
            link: `${repository}/blob/master/CHANGELOG.md`,
          },
          {
            text: 'Docker image',
            link: 'https://hub.docker.com/r/rpsofttower/tower',
          },
        ],
      },
    ],
    sidebar: [
      {
        text: 'Introduction',
        items: [
          { text: 'What Tower is', link: '/introduction/what-is-tower' },
          { text: 'Core concepts', link: '/introduction/concepts' },
          { text: 'Conceptual architecture', link: '/introduction/architecture' },
          { text: 'Configuration resolution', link: '/introduction/resolution' },
          { text: 'Glossary', link: '/introduction/glossary' },
        ],
      },
      {
        text: 'Getting started',
        items: [
          { text: 'Quick start', link: '/getting-started/quick-start' },
          {
            text: 'Your first configuration',
            link: '/getting-started/first-configuration',
          },
          {
            text: 'Your first application integration',
            link: '/getting-started/first-integration',
          },
        ],
      },
      {
        text: 'Guides and patterns',
        items: [
          { text: 'Overview', link: '/guides/' },
          {
            text: 'Designing the hierarchy',
            link: '/guides/designing-the-hierarchy',
          },
          {
            text: 'Shared defaults with constant variables',
            link: '/guides/shared-defaults',
          },
          {
            text: 'Promoting from test to production',
            link: '/guides/promoting',
          },
          { text: 'Keeping secrets', link: '/guides/keeping-secrets' },
          {
            text: 'Access per team and application',
            link: '/guides/access-per-team',
          },
          {
            text: 'Approving changes with a Hook',
            link: '/guides/approving-changes',
          },
          { text: 'Rotating a leaked secret', link: '/guides/rotating-a-secret' },
        ],
      },
      {
        text: 'User guide',
        items: [
          { text: 'Signing in and your account', link: '/user-guide/signing-in' },
          {
            text: 'Finding a configuration',
            link: '/user-guide/finding-configurations',
          },
          {
            text: 'Editing a configuration',
            link: '/user-guide/editing-configurations',
          },
          {
            text: 'Passwords and secrets',
            link: '/user-guide/passwords-and-secrets',
          },
          { text: 'Constant variables', link: '/user-guide/constant-variables' },
          { text: 'Versions and history', link: '/user-guide/history' },
          { text: 'Comparing configurations', link: '/user-guide/comparing' },
          { text: 'Finding variables', link: '/user-guide/finding-variables' },
          {
            text: 'Importing and exporting variables',
            link: '/user-guide/importing-and-exporting',
          },
          { text: 'Deliveries', link: '/user-guide/deliveries' },
        ],
      },
      {
        text: 'Administration',
        items: [
          {
            text: 'Bases and their values',
            link: '/administration/bases-and-values',
          },
          {
            text: 'Users, groups and permissions',
            link: '/administration/users-and-groups',
          },
          { text: 'Sign-in methods', link: '/administration/sign-in' },
          {
            text: 'Endpoints and templates',
            link: '/administration/endpoints-and-templates',
          },
          { text: 'Promotions', link: '/administration/promotions' },
          { text: 'Audit log', link: '/administration/audit-log' },
        ],
      },
      {
        text: 'Connecting applications',
        items: [
          { text: 'Overview', link: '/integrations/' },
          { text: 'HashiCorp Vault', link: '/integrations/vault' },
          {
            text: 'AWS Secrets Manager',
            link: '/integrations/aws-secrets-manager',
          },
          { text: 'Azure Key Vault', link: '/integrations/azure-key-vault' },
          { text: 'Kubernetes Secrets', link: '/integrations/kubernetes' },
          { text: 'SCP uploads', link: '/integrations/scp' },
          { text: 'Hooks', link: '/integrations/hooks' },
        ],
      },
      {
        text: 'Installation and operations',
        items: [
          { text: 'Installing Tower', link: '/operations/installation' },
          { text: 'Running Tower on Kubernetes', link: '/kubernetes' },
          { text: 'Managing keys with tower-keys', link: '/tower-keys' },
          { text: 'MongoDB index management', link: '/operations/index-management' },
          { text: 'Backups and restore', link: '/operations/backups' },
          { text: 'Troubleshooting', link: '/operations/troubleshooting' },
        ],
      },
      {
        text: 'Security',
        items: [
          { text: 'Overview and checklist', link: '/security/' },
          { text: 'Security policy', link: '/security/policy' },
          { text: 'Cryptography of Tower 4.0', link: '/cryptography-4.0' },
        ],
      },
      {
        text: 'Reference',
        items: [
          { text: 'Environment settings', link: '/reference/environment' },
          { text: 'HTTP API', link: '/reference/api' },
          { text: 'Roles', link: '/reference/roles' },
          { text: 'Variable types', link: '/reference/variable-types' },
          { text: 'Filters', link: '/reference/filters' },
          { text: 'Files of variables', link: '/import-export-4.0' },
        ],
      },
      {
        text: 'Contributing',
        items: [
          { text: 'Contributing to Tower', link: '/contributing/' },
          { text: 'Writing documentation', link: '/contributing/documentation' },
        ],
      },
    ],
    socialLinks: [{ icon: 'github', link: repository, ariaLabel: 'Tower on GitHub' }],
    editLink: {
      pattern: `${repository}/edit/master/docs/:path`,
      text: 'Edit this page on GitHub',
    },
    outline: { level: [2, 3] },
    footer: {
      message: released
        ? `Describes Tower ${version}. Released under the GNU General Public License v3.0.`
        : `Describes the development version of Tower ${version}, which may differ from the released one. Released under the GNU General Public License v3.0.`,
    },
  },
});

// Diagrams are written in Mermaid, and drawn in the browser in the colors of
// the theme, without loading anything from other sites
export default withMermaid({
  ...config,
  mermaid: {
    securityLevel: 'strict',
    theme: 'neutral',
    // The text is measured in this font: the one of the page
    fontFamily: 'Inter, ui-sans-serif, system-ui, sans-serif',
  },
});
