// The HTTP API reference: reference/openapi.json, made from the backend, and
// reference/api.md, rendered from it with the reviewed texts of
// api-notes.json. No interactive console: Tower's own /explorer is one.
//
//   node scripts/api-reference.mjs                 renders api.md
//   node scripts/api-reference.mjs --check         checks api.md and the notes
//   node scripts/api-reference.mjs --export        writes openapi.json, needs backend/dist
//   node scripts/api-reference.mjs --check-export  checks openapi.json against backend/dist
//
// --export and --check-export need the backend built (npm run build in
// backend/), and nothing else: no database and no keys.

import { readFileSync, readdirSync, writeFileSync, existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const docs = join(dirname(fileURLToPath(import.meta.url)), '..');
const backend = join(docs, '..', 'backend');
const specFile = join(docs, 'reference', 'openapi.json');
const pageFile = join(docs, 'reference', 'api.md');
const notesFile = join(docs, 'scripts', 'api-notes.json');
const args = process.argv.slice(2);
const METHODS = ['get', 'post', 'put', 'patch', 'delete'];

const fail = (problems) => {
  console.error(problems.map((el) => `- ${el}`).join('\n'));
  process.exit(1);
};

/** The OpenAPI document of the backend, with the roles each operation needs */
const exportSpec = async () => {
  const dist = join(backend, 'dist');
  if (!existsSync(join(dist, 'app.module.js'))) {
    fail(['backend/dist is missing: run npm run build in backend/ first']);
  }
  // The backend reads .env from its working directory: docs/ has none
  process.chdir(docs);
  const require = createRequire(join(backend, 'package.json'));
  const { NestFactory } = require('@nestjs/core');
  const { SwaggerModule, DocumentBuilder } = require('@nestjs/swagger');
  const { AppModule } = require(join(dist, 'app.module.js'));
  const version = JSON.parse(readFileSync(join(backend, 'package.json'), 'utf8')).version;

  // Preview: the modules are resolved, but nothing is created or connected
  const app = await NestFactory.create(AppModule, { preview: true, logger: false });
  const spec = SwaggerModule.createDocument(
    app,
    new DocumentBuilder()
      .setTitle('Tower')
      .setDescription('The HTTP API of Tower')
      .setVersion(version)
      .addBasicAuth()
      .addBearerAuth({ type: 'http', in: 'header', scheme: 'bearer', bearerFormat: 'JWT' })
      .build(),
  );

  // Controllers by class name, to read the metadata of their handlers
  const controllers = new Map();
  const walk = (dir) => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const path = join(dir, entry.name);
      if (entry.isDirectory()) {
        walk(path);
      } else if (entry.name.endsWith('.controller.js')) {
        for (const value of Object.values(require(path))) {
          if (typeof value === 'function') {
            controllers.set(value.name, value);
          }
        }
      }
    }
  };
  walk(dist);

  const problems = [];
  for (const [path, item] of Object.entries(spec.paths)) {
    for (const method of METHODS) {
      const operation = item[method];
      if (!operation) {
        continue;
      }
      const [controllerName, handlerName] = operation.operationId.split('_');
      const controller = controllers.get(controllerName);
      const handler = controller?.prototype[handlerName];
      if (!handler) {
        problems.push(`${method.toUpperCase()} ${path}: handler ${operation.operationId} not found`);
        continue;
      }
      const guarded =
        (Reflect.getMetadata('__guards__', controller) ?? []).length > 0 ||
        (Reflect.getMetadata('__guards__', handler) ?? []).length > 0;
      operation['x-tower-authentication'] = guarded;
      operation['x-tower-roles'] = guarded ? (Reflect.getMetadata('roles', handler) ?? []) : [];
    }
  }
  await app.close();
  if (problems.length > 0) {
    fail(problems);
  }

  return `${JSON.stringify(spec, null, 2)}\n`;
};

if (args.includes('--export') || args.includes('--check-export')) {
  const fresh = await exportSpec();
  if (args.includes('--export')) {
    writeFileSync(specFile, fresh);
    console.log('reference/openapi.json written: render it with npm run api-reference in docs/');
  } else if (!existsSync(specFile) || readFileSync(specFile, 'utf8') !== fresh) {
    fail([
      'docs/reference/openapi.json differs from the backend: run npm run build in backend/, then npm run api-reference -- --export and npm run api-reference in docs/, and review the changes and api-notes.json',
    ]);
  } else {
    console.log('reference/openapi.json matches the backend.');
  }
  process.exit(0);
}

// Rendering
const spec = JSON.parse(readFileSync(specFile, 'utf8'));
const notes = JSON.parse(readFileSync(notesFile, 'utf8'));
const problems = [];

const operations = [];
for (const [path, item] of Object.entries(spec.paths)) {
  for (const method of METHODS) {
    if (item[method]) {
      operations.push({ key: `${method.toUpperCase()} ${path}`, path, method, operation: item[method] });
    }
  }
}
const keys = new Set(operations.map((el) => el.key));
for (const el of operations) {
  if (!notes.operations[el.key]) {
    problems.push(`${el.key} has no text in api-notes.json`);
  } else if (notes.operations[el.key] === true && !(el.operation.description || el.operation.summary)) {
    problems.push(`${el.key} is marked to use the backend's description, which it has not`);
  }
}
for (const key of Object.keys(notes.operations)) {
  if (!keys.has(key)) {
    problems.push(`api-notes.json describes ${key}, which is not an operation of openapi.json`);
  }
}
const tags = [...new Set(operations.map((el) => el.operation.tags?.[0] ?? ''))];
for (const tag of tags) {
  if (!notes.tags[tag]) {
    problems.push(`The tag "${tag}" has no title in api-notes.json`);
  }
}
if (problems.length > 0) {
  fail(problems);
}

// Texts of the backend are plain: < outside code would start an HTML tag
const escapeHtml = (text) =>
  text
    .split('`')
    .map((part, i) => (i % 2 === 0 ? part.replace(/</g, '&lt;') : part))
    .join('`');
const cell = (text) => `${text ?? ''}`.replace(/\|/g, '\\|').replace(/\s+/g, ' ').trim();
const typeOf = (schema) => {
  if (!schema) {
    return '';
  }
  if (schema.$ref) {
    return schema.$ref.split('/').pop();
  }
  if (schema.type === 'array') {
    return `${typeOf(schema.items)}[]`;
  }
  if (schema.enum) {
    return schema.enum.map((el) => `\`${el}\``).join(', ');
  }
  return schema.type ?? 'object';
};
const roleText = (operation) => {
  if (!operation['x-tower-authentication']) {
    return 'None: no authentication';
  }
  const roles = operation['x-tower-roles'];
  return roles.length > 0
    ? roles.map((el) => `\`${el}\``).join(' and ')
    : 'Any signed-in user';
};

const lines = [
  '<!-- Written by docs/scripts/api-reference.mjs from reference/openapi.json and scripts/api-notes.json: change those, then run npm run api-reference. -->',
  '',
  '# HTTP API',
  '',
  notes.introduction,
  '',
];
for (const tag of tags.sort((a, b) => notes.tags[a].order - notes.tags[b].order)) {
  lines.push(`## ${notes.tags[tag].title}`, '');
  if (notes.tags[tag].text) {
    lines.push(notes.tags[tag].text, '');
  }
  for (const el of operations.filter((op) => (op.operation.tags?.[0] ?? '') === tag)) {
    const { operation } = el;
    lines.push(`### <span v-pre>${el.method.toUpperCase()} ${el.path}</span>`, '');
    // true: the description of the backend, reviewed
    const text = notes.operations[el.key];
    lines.push(text === true ? escapeHtml(el.operation.description || el.operation.summary) : text, '');
    lines.push(`**Roles:** ${roleText(operation)}`, '');
    const parameters = operation.parameters ?? [];
    if (parameters.length > 0) {
      lines.push('| Parameter | In | Type | Required | Description |', '|---|---|---|---|---|');
      for (const p of parameters) {
        lines.push(
          `| \`${p.name}\` | ${p.in} | ${cell(typeOf(p.schema))} | ${p.required ? 'yes' : 'no'} | ${cell(escapeHtml(p.description ?? ''))} |`,
        );
      }
      lines.push('');
    }
    const body = operation.requestBody?.content?.['application/json']?.schema;
    if (body) {
      lines.push(`**Body:** ${cell(typeOf(body))}`, '');
    }
  }
}
const content = `${lines.join('\n').replace(/\n+$/, '')}\n`;

if (args.includes('--check')) {
  if (!existsSync(pageFile) || readFileSync(pageFile, 'utf8') !== content) {
    fail(['reference/api.md is out of date: run npm run api-reference in docs/']);
  }
  console.log(`API reference checked: ${operations.length} operations, all described.`);
} else {
  writeFileSync(pageFile, content);
  console.log(`reference/api.md written: ${operations.length} operations.`);
}
