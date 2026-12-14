/*
 * Checks the links of the built site (.vitepress/dist): every internal link
 * must lead to a page or file of the site, and every #anchor to an element of
 * that page. With --external, links to other sites are requested too: a page
 * that is not found fails, and a failure that may pass (a timeout, 429, 5xx)
 * is retried and then only reported.
 *
 *   npm run build && npm run check-links [-- --external]
 */
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

const dist = fileURLToPath(new URL('../.vitepress/dist', import.meta.url));
const base = process.env.TOWER_DOCS_BASE ?? '/tower/';
const external = process.argv.includes('--external');

if (!existsSync(dist)) {
  console.error('Build the site first: npm run build');
  process.exit(1);
}

const htmlFiles = (dir) =>
  readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) {
      return htmlFiles(path);
    }
    return name.endsWith('.html') ? [path] : [];
  });

const decode = (text) =>
  text
    .replaceAll('&amp;', '&')
    .replaceAll('&quot;', '"')
    .replaceAll('&#39;', "'")
    .replaceAll('&lt;', '<')
    .replaceAll('&gt;', '>');

// The ids of each page, and its links (only from the content, not from the
// copies of the navigation in every page)
const pages = new Map();
for (const file of htmlFiles(dist)) {
  const html = readFileSync(file, 'utf8');
  const ids = new Set(
    [...html.matchAll(/\sid="([^"]+)"/g)].map((match) => decode(match[1])),
  );
  const links = [...html.matchAll(/<a\s[^>]*href="([^"]*)"/g)].map((match) =>
    decode(match[1]),
  );
  pages.set(file, { ids, links });
}

// The file of the site a path of the site is served from
const fileOf = (pathname) => {
  if (!pathname.startsWith(base)) {
    return null;
  }
  const path = join(dist, decodeURIComponent(pathname.slice(base.length)));
  for (const candidate of [path, `${path}.html`, join(path, 'index.html')]) {
    if (existsSync(candidate) && statSync(candidate).isFile()) {
      return candidate;
    }
  }
  return null;
};

const problems = [];
const externalLinks = new Map();

for (const [file, { links }] of pages) {
  const page = `/${relative(dist, file)}`;
  const here = new URL(`https://site${base}${relative(dist, file)}`);
  for (const href of new Set(links)) {
    if (href === '' || /^(mailto|tel|javascript):/.test(href)) {
      continue;
    }
    const url = new URL(href, here);
    // Addresses on the reader's own machine
    if (['localhost', '127.0.0.1'].includes(url.hostname)) {
      continue;
    }
    if (url.origin !== 'https://site') {
      if (!externalLinks.has(url.href)) {
        externalLinks.set(url.href, page);
      }
      continue;
    }
    const target = fileOf(url.pathname);
    if (!target) {
      problems.push(`${page}: no page at ${href}`);
      continue;
    }
    if (url.hash && target.endsWith('.html')) {
      const id = decodeURIComponent(url.hash.slice(1));
      if (!pages.get(target)?.ids.has(id)) {
        problems.push(`${page}: no #${id} in ${href}`);
      }
    }
  }
}

console.log(
  `Internal links of ${pages.size} pages checked: ${problems.length} problems.`,
);

const warnings = [];
if (external) {
  const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
  const check = async (href) => {
    for (let attempt = 1; ; attempt++) {
      let status;
      try {
        const response = await fetch(href, {
          redirect: 'follow',
          signal: AbortSignal.timeout(15000),
          headers: { 'User-Agent': 'tower-docs-link-check' },
        });
        status = response.status;
      } catch (e) {
        status = e.name;
      }
      const transient =
        typeof status !== 'number' || status === 429 || status >= 500;
      if (!transient) {
        return status;
      }
      if (attempt === 3) {
        return { transient: status };
      }
      await sleep(2000 * attempt);
    }
  };
  for (const [href, page] of externalLinks) {
    const status = await check(href);
    if (typeof status === 'object') {
      warnings.push(`${page}: ${href} answered ${status.transient} (may pass)`);
    } else if (status >= 400) {
      problems.push(`${page}: ${href} answered ${status}`);
    }
  }
  console.log(`External links checked: ${externalLinks.size}.`);
}

for (const warning of warnings) {
  console.warn(`warning: ${warning}`);
}
for (const problem of problems) {
  console.error(`error: ${problem}`);
}
process.exit(problems.length > 0 ? 1 : 0);
