// npm run openapi:sync -- <path to openapi.yaml>: writes the public API reference's spec
// (site/public/openapi/orcanaut-api.yaml) from the Orcanaut API's OpenAPI contract.
//
// The contract is written for the people who build the API. The public copy keeps every path,
// schema and response but leaves out what users cannot call (the GitHub webhook, the GitHub App's
// setup redirect, deprecated endpoints), replaces the overview and the tag texts with ones written
// for users, and drops references to internal documents. It fails when an internal word is left.
//
// `npm run openapi:check` runs only the word check on the committed copy (CI has no access to the
// contract).
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import YAML from 'yaml';

const OUT = join(import.meta.dirname, '..', 'public', 'openapi', 'orcanaut-api.yaml');
const SETTINGS_SCHEMA_FILE = join(import.meta.dirname, '..', 'public', 'schemas', 'project-settings-v1.json');
const SETTINGS_SCHEMA_URL = 'https://docs.orcanaut.com/schemas/project-settings-v1.json';
export const DOCS = 'https://docs.orcanaut.com';

const DESCRIPTION = `The API of Orcanaut Cloud: organizations, projects, skills and their versions, task packs,
evals, reports and usage. Orcanaut Cloud (cloud.orcanaut.com) and the Orcanaut CLI use the same API.

- **Base URL** \`https://api.orcanaut.com/v1\` (API v1): the paths below are relative to it, so
  \`/orgs\` is \`https://api.orcanaut.com/v1/orgs\`. See ${DOCS}/api/#versions. JSON everywhere except skill
  tarballs (\`application/gzip\`) and progress streams (\`text/event-stream\`).
- **Authentication**: \`Authorization: Bearer <token>\` with a user token (\`orc_u_…\`, from
  \`orcanaut login\`) or an API token (\`orc_…\`, created in Orcanaut Cloud under Settings → API tokens).
  Orcanaut Cloud uses a session cookie. See ${DOCS}/api/authentication/.
- **Names**: organizations, projects and skills are addressed by name; evals, packs, checks,
  connections and tokens by id.
- **Lists** use cursor pagination: \`?cursor=&limit=\` and \`{ items, nextCursor }\`.
- **Errors**: \`{ "error": { "code", "message", "details"? } }\`. The codes are listed at
  ${DOCS}/api/errors/.
- **Idempotency**: \`Idempotency-Key\` on version upload and eval start; the same key with the same
  body returns the stored answer for 24 hours.
- **Access**: you must be a member of the organization (others get \`404\`); admin-only endpoints say
  so. API tokens work only where an endpoint accepts one of their permissions (\`skills:push\`,
  \`evals:start\`, \`evals:read\`).`;

const TAGS = {
  auth: 'Sign-in with GitHub (web and device flow) and API tokens for CI.',
  me: 'The signed-in user and their organizations.',
  orgs: 'Organizations and their members.',
  connections: 'GitHub connections (installations of the Orcanaut GitHub App) and the repositories they reach.',
  projects: 'Projects (one repository each), their repo checks and settings.',
  skills: 'Skills and their versions: upload, list, read files, compare versions.',
  packs: 'Task packs of a project and skill: generated in Orcanaut Cloud or imported from a folder of the repository.',
  evals: 'Evals of a skill version against a baseline: start, follow, cancel, read the report.',
  usage: 'Spend per eval and per organization, in USD.',
  stats: 'Statistics of evals over a period.',
};

/** Paths users cannot call: GitHub's webhook and the GitHub App's setup redirect. */
const DROP_PATHS = new Set(['/webhooks/github', '/connections/github/setup']);

/** The public server: API v1. Contract paths are relative to it; a stray `/v1` prefix is dropped. */
export const SERVER = 'https://api.orcanaut.com/v1';
const relative = (path) => path.replace(/^\/v1(?=\/)/, '');

/** Words that must not reach the public reference. */
export const FORBIDDEN = [
  /\bR\d{1,2}\b/, /\bdesign\b/i, /\bapp\/(api|docs|web)/, /\bengine[/-]/, /\bE2B\b/i, /\bGCP\b/, /\bGCS\b/, /Cloud Run/, /Cloud SQL/,
  /Postgres/i, /Terraform/, /\blegacy\b/i, /\bLiteLLM\b/i, /ORCANAUT_(?!TOKEN|ORG|PROJECT|API_URL)[A-Z_]+/, /\bspend_holds\b/, /llm\.keys/,
  /localhost/, /\bworker\b/i, /dispatcher/, /cli\/packages/, /\bzod\b/, /@orcanaut\//, /\bour\b/i, /\bE2B\b/, /\bstep 3\b/, /\b2\.\d(\.\d)?\b/, /secret manager/i, /cli\.orcanaut\.com/,
];

/** Removes references to internal documents from a description. */
const clean = (s) =>
  s
    .replace(/\s*\((?:see |per |design[^)]*|R\d{1,2}(?:[,;] ?R\d{1,2})*[^)]*)\)/g, '')
    .replace(/\b(?:Per|per) R\d{1,2},?\s*/g, '')
    .replace(/,? ?R\d{1,2}\b/g, '')
    .replace(/\s*\(?`?(?:cloud\/)?app\/api\/src\/[\w/.-]+`?\)?/g, '')
    .replace(/\s*Effects are in [\d.]+\./g, '')
    .replace(/\s*\(?design [\d.]+ ?\w*\)?/g, '')
    .replace(/\bapp\/api\b/g, 'the API')
    .replace(/writes the eval as `queued` and lets the dispatcher\s+start the worker\./g, 'stores the eval as `queued` and starts it.')
    .replace(/\(the worker's usage, or their LLM keys' spend when more: /g, '(')
    .replace(/The pack is queued and handed to the worker\s+\(`run --pack <id>`\), at most/g, 'The pack is queued and starts when there is room, at most')
    .replace(/the verdicts the worker stored/g, 'the verdicts')
    .replace(/Commit SHA of orcanaut\/cloud \(worker image tag\)/g, 'Version of Orcanaut Cloud that ran the eval')
    .replace(/\s*(?:Read from|Source:) the eval (?:tables|events table) the worker writes\./g, '')
    .replace(/The worker fills/g, 'Orcanaut Cloud fills')
    .replace(/ \(`task_packs`\)/g, '')
    .replace(/\bour GitHub App\b/g, 'the Orcanaut GitHub App')
    .replace(/\bin our cloud\b/g, 'in Orcanaut Cloud')
    .replace(/\bon our side\b/g, 'in Orcanaut')
    .replace(/the CLI gets our own/g, 'the CLI gets an Orcanaut')
    .replace(/`ThresholdsSchema` from `@orcanaut\/core` \([^)]*\): /g, 'The gate\'s thresholds: ')
    .replace(/ \(`mergeThresholds`\)/g, '')
    .replace(/, owned by `@orcanaut\/report`/g, '')
    .replace(/\(type `ValidationReport` in [^)]*\)\. Not redefined here: only the\s+discriminator is pinned\.[\s\S]*?replaces this stub with `\$ref` to the generated file\./g, `(the JSON that \`orcanaut report --json\` prints). Only \`schema\`, \`id\` and \`createdAt\` are fixed here; see ${DOCS}/concepts/reports/.`)
    .replace(/ ?Signed GCS upload URLs\s+are not used now;[^.]*\./g, '')
    .replace(/^the API/gm, 'The API')
    .replace(/[ \t]+\n/g, '\n')
    .replace(/ {2,}/g, ' ');

function walk(node, f) {
  if (Array.isArray(node)) return node.forEach((n) => walk(n, f));
  if (node && typeof node === 'object') {
    for (const [k, v] of Object.entries(node)) {
      // a summary is a page title: no Markdown code marks in it
      if (typeof v === 'string' && k === 'summary') node[k] = f(v).replace(/`/g, '');
      else if (typeof v === 'string' && k === 'description') node[k] = f(v);
      else walk(v, f);
    }
  }
}

const METHODS = ['get', 'put', 'post', 'delete', 'patch', 'options', 'head', 'trace'];

export function publicSpec(source) {
  const api = YAML.parse(source);
  api.info = { title: 'Orcanaut API', version: api.info?.version ?? '1.0.0', description: DESCRIPTION };
  api.servers = [{ url: SERVER, description: 'Orcanaut Cloud, API v1' }];
  api.paths = Object.fromEntries(Object.entries(api.paths).map(([path, item]) => [relative(path), item]));
  api.externalDocs = { description: 'Orcanaut docs', url: `${DOCS}/api/` };
  for (const [path, item] of Object.entries(api.paths)) {
    delete item.servers;
    if (DROP_PATHS.has(path)) {
      delete api.paths[path];
      continue;
    }
    for (const m of METHODS) {
      const op = item[m];
      if (op && (op.deprecated || op.tags?.includes('legacy'))) delete item[m];
    }
    if (!METHODS.some((m) => item[m])) delete api.paths[path];
  }
  if (api.components?.securitySchemes?.projectToken) {
    delete api.components.securitySchemes.projectToken;
  }
  // the settings' JSON Schema (published next to this reference, public/schemas/): inlined, so the reference needs no
  // network to render; the contract keeps the $ref to the published file
  const settings = api.components?.schemas?.ProjectSettingsInput;
  if (settings?.$ref === SETTINGS_SCHEMA_URL) {
    const { $schema: _s, $id: _i, 'x-orcanaut-settings-version': _v, title: _t, description: _d, ...schema } = JSON.parse(readFileSync(SETTINGS_SCHEMA_FILE, 'utf8'));
    api.components.schemas.ProjectSettingsInput = {
      ...schema,
      description: `A project's settings, schema v1 (${SETTINGS_SCHEMA_URL}). Unknown keys are refused with \`422 settings_invalid\`. Every key: ${DOCS}/reference/project-settings/`,
    };
  }
  api.tags = api.tags.filter((t) => TAGS[t.name]).map((t) => ({ name: t.name, description: TAGS[t.name] }));
  const { info, ...rest } = api;
  walk(rest, clean);
  return { ...rest, info };
}

/** Internal words left in the text, as `path: word` lines. */
export function leftovers(text) {
  const found = [];
  text.split('\n').forEach((line, i) => {
    for (const r of FORBIDDEN) if (r.test(line)) found.push(`line ${i + 1}: ${r} in ${line.trim().slice(0, 120)}`);
  });
  return found;
}

const HEADER = (hash) => `# Generated by site/scripts/sync-openapi.mjs from the Orcanaut API contract (sha256 ${hash.slice(0, 16)}).
# Do not edit by hand: change the contract and run npm run openapi:sync -- <path to openapi.yaml>.
`;

const main = () => {
  const [arg] = process.argv.slice(2);
  const from = arg === 'check' ? undefined : arg;
  if (arg === 'check') {
    const problems = leftovers(readFileSync(OUT, 'utf8'));
    if (problems.length) {
      console.error(`public/openapi/orcanaut-api.yaml has internal words:\n${problems.join('\n')}`);
      process.exit(1);
    }
    console.log('OpenAPI: public copy OK');
    return;
  }
  if (!from) {
    console.error('usage: npm run openapi:sync -- <path to openapi.yaml>');
    process.exit(2);
  }
  const source = readFileSync(from, 'utf8');
  const spec = publicSpec(source);
  const order = ['openapi', 'info', 'externalDocs', 'servers', 'security', 'tags', 'paths', 'components'];
  const sorted = Object.fromEntries([...order.filter((k) => k in spec), ...Object.keys(spec).filter((k) => !order.includes(k))].map((k) => [k, spec[k]]));
  const text = HEADER(createHash('sha256').update(source).digest('hex')) + YAML.stringify(sorted, { lineWidth: 0, aliasDuplicateObjects: false });
  const problems = leftovers(text);
  writeFileSync(OUT, text);
  if (problems.length) {
    console.error(`written, but internal words are left; fix them in the contract:\n${problems.join('\n')}`);
    process.exit(1);
  }
  console.log(`public/openapi/orcanaut-api.yaml written (${Object.keys(spec.paths).length} paths)`);
};

if (process.argv[1] === import.meta.filename) main();
