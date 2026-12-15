// Writes reference/environment.md from backend/.env_template and
// env-notes.json, and with --check, fails when they drifted apart from what
// backend/src reads, or when the page is out of date.
//
//   node scripts/env-reference.mjs          writes the page
//   node scripts/env-reference.mjs --check  checks, writes nothing

import { readFileSync, readdirSync, writeFileSync, existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const docs = join(dirname(fileURLToPath(import.meta.url)), '..');
const backend = join(docs, '..', 'backend');
const page = join(docs, 'reference', 'environment.md');
const check = process.argv.includes('--check');

// The settings of the template: each NAME=value line, set or commented out,
// with the comment lines just above it
const template = readFileSync(join(backend, '.env_template'), 'utf8');
const settings = new Map();
let comment = [];
for (const raw of template.split('\n')) {
  const line = raw.trim();
  const setting = /^(#\s*)?([A-Z][A-Z0-9_]*)=(.*)$/.exec(line);
  if (setting) {
    settings.set(setting[2], {
      value: setting[3],
      set: !setting[1],
      // Lines of a comment are sentences, often without a full stop
      comment: comment
        .map((el, i) =>
          i < comment.length - 1 &&
          !/[.:,;!?]$/.test(el) &&
          /^[A-Z]/.test(comment[i + 1])
            ? `${el}.`
            : el,
        )
        .join(' '),
    });
    // Settings that follow each other share the comment above them
  } else if (line.startsWith('#')) {
    if (comment.done) {
      comment = [];
    }
    const text = line.replace(/^#\s?/, '');
    // Defaults are verified in env-notes.json instead
    if (!/^default\b/i.test(text)) {
      comment.push(text);
    }
    continue;
  } else {
    comment = [];
    continue;
  }
  comment.done = true;
}

const notes = JSON.parse(readFileSync(join(docs, 'scripts', 'env-notes.json'), 'utf8'));

// What backend/src reads: process.env.NAME, process.env['NAME'], and names
// written as strings, which are read through a variable
const sources = [];
const walk = (dir) => {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) {
      walk(path);
    } else if (entry.name.endsWith('.ts') && !entry.name.endsWith('.spec.ts')) {
      sources.push(readFileSync(path, 'utf8'));
    }
  }
};
walk(join(backend, 'src'));
const code = sources.join('\n');
const read = new Set();
for (const match of code.matchAll(/process\.env\.([A-Z][A-Z0-9_]*)/g)) {
  read.add(match[1]);
}
for (const match of code.matchAll(/process\.env\[\s*['"`]([A-Z][A-Z0-9_]*)['"`]\s*\]/g)) {
  read.add(match[1]);
}
const mentioned = (name) => read.has(name) || code.includes(`'${name}'`);

const problems = [];
const documented = new Set([...settings.keys(), ...Object.keys(notes.extra)]);
for (const name of read) {
  if (!documented.has(name)) {
    problems.push(`${name} is read by backend/src, but is neither in .env_template nor in extra of env-notes.json`);
  }
}
for (const name of documented) {
  if (!mentioned(name)) {
    problems.push(`${name} is documented, but backend/src does not read it`);
  }
  if (!notes.unset[name]) {
    problems.push(`${name} has no "unset" entry in env-notes.json`);
  }
}
for (const name of Object.keys(notes.unset)) {
  if (!documented.has(name)) {
    problems.push(`env-notes.json describes ${name}, which is not a setting`);
  }
}
const grouped = notes.groups.flatMap((group) => group.names);
for (const name of documented) {
  if (grouped.filter((el) => el === name).length !== 1) {
    problems.push(`${name} must be in exactly one group of env-notes.json`);
  }
}
for (const name of grouped) {
  if (!documented.has(name)) {
    problems.push(`A group of env-notes.json lists ${name}, which is not a setting`);
  }
}

// Comments of the template are plain: < would start an HTML tag
const cell = (text) =>
  text
    .split('`')
    .map((part, i) => (i % 2 === 0 ? part.replace(/</g, '&lt;') : part))
    .join('`')
    .replace(/\|/g, '\\|')
    .replace(/\s+/g, ' ')
    .trim();
const lines = [
  '<!-- Written by docs/scripts/env-reference.mjs from backend/.env_template and docs/scripts/env-notes.json: change those, then run npm run env-reference. -->',
  '',
  '# Environment settings',
  '',
  'Tower is set up with environment variables. It also reads them from a file `.env` in its working directory, if there is one; variables already set take precedence. `backend/.env_template` lists them with comments, and the Docker image uses it as its `.env`: its values apply unless you set others.',
  '',
  'For each setting: its value in the template, so in the Docker image, and what Tower does when it is not set at all, as verified in the code. Settings marked **Required** or **Keep it set** must have a value.',
  '',
  '`npm run env-reference -- --check`, in `docs/`, fails when the backend reads a setting this page does not list, when it lists one the backend no longer reads, or when the page is out of date. The continuous integration runs it.',
  '',
];
for (const group of notes.groups) {
  lines.push(`## ${group.title}`, '', '| Setting | In the template | When not set |', '|---|---|---|');
  for (const name of group.names) {
    const setting = settings.get(name);
    const inTemplate = setting
      ? setting.set
        ? `\`${cell(setting.value)}\``
        : 'Not set'
      : 'Not listed';
    const about = setting?.comment ? cell(setting.comment) : cell(notes.extra[name] ?? '');
    lines.push(`| \`${name}\`<br>${about} | ${inTemplate} | ${cell(notes.unset[name] ?? '')} |`);
  }
  lines.push('');
}
const content = lines.join('\n');

if (problems.length > 0) {
  console.error(problems.map((el) => `- ${el}`).join('\n'));
  process.exit(1);
}

if (check) {
  const current = existsSync(page) ? readFileSync(page, 'utf8') : '';
  if (current !== content) {
    console.error('reference/environment.md is out of date: run npm run env-reference in docs/');
    process.exit(1);
  }
  console.log(`Environment settings checked: ${documented.size} settings, no drift.`);
} else {
  writeFileSync(page, content);
  console.log(`reference/environment.md written: ${documented.size} settings.`);
}
