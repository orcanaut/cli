// Annotate a rendering copy only. The downloadable contract stays identical to the API.
import { readFileSync, writeFileSync } from 'node:fs';
import YAML from 'yaml';

const any = 'skills:push, evals:start or evals:read';
const read = 'evals:read or evals:start';

// Access is operation-specific even where OpenAPI uses the shared Bearer scheme.
function access(path, method, op) {
  if (path.startsWith('/auth/github/') || op.security?.[0]?.session) return 'Browser only';
  if (op.security?.length === 0) return 'Public';
  if (['/generation-instructions', '/task-format'].includes(path)) return any;
  const route = path.replace('/orgs/{org}', '');
  const get = method === 'get';
  if (/^\/projects(\/{project})?$/.test(route) && get) return any;
  if (/\/(evals|tasks|task-sets)(\/|$)/.test(route)) return get ? read : 'evals:start';
  if (/\/(stats|rule-summary|rules-check)$/.test(route)) return read;
  if (/^\/skills(\/{skill}(\/(versions|previews|diff)(\/.*)?)?)?$/.test(route)) {
    return get ? any : 'skills:push';
  }
  if (/\/downloads$/.test(route) || (!get && path.startsWith('/orgs/{org}') &&
      !/\/(checks|skills\/{skill}\/(project|settings))$/.test(route))) return 'Admin';
  return 'User';
}

function example(path, method, op, spec) {
  const auth = access(path, method, op);
  if (path.endsWith('/skills/{skill}/evals') && method === 'post') op.summary = 'Estimate or start an eval';
  if (auth === 'Browser only') {
    op.description = '**Browser only.** Use Orcanaut Cloud. Keep the session in your browser.\n\n' + (op.description ?? '');
    return;
  }
  const user = ['Admin', 'User'].includes(auth);
  const token = user ? 'USER_TOKEN' : 'ORCANAUT_TOKEN';
  const notes = [user ? auth + ' Bearer token only. API tokens cannot call this operation.'
    : auth === 'Public' ? 'No token required.' : 'User token or API token with ' + auth + '.'];
  const prefix = ['base=https://api.orcanaut.com/v2'];
  const dry = method === 'post' && /\/(evals|evals\/{evalId}\/resume)$/.test(path);
  const confirm = !dry && method !== 'get' && !/\/(rules-check|precheck)$/.test(path);
  if (dry) notes.push('Estimate only. No eval starts or resumes. Check verified Tasks and monthly credits first.');
  else if (confirm) {
    notes.push('Review before sending. This request can change data or spend credits. Set CONFIRM=yes only to proceed.');
    prefix.push('# Set CONFIRM=yes to send this request.');
  }
  const vars = [];
  let url = path.replace(/\{(\w+)\}/g, (_, key) => {
    const name = key === 'org' ? 'ORCANAUT_ORG' : key.replace(/[A-Z]/g, '_$&').toUpperCase();
    vars.push(name);
    return '${' + name + ':?}';
  });
  if (vars.length) notes.push('Set URL-encoded path values for ' + vars.join(', ') + '.');
  if (path.endsWith('/file')) url += '?path=SKILL.md';
  if (path.endsWith('/task-sets/push')) {
    url += '?confirmValidation=true';
    notes.push('This approves verification (credits reserved per changed part) and replaces active Tasks on verification.');
  }
  if (url.startsWith('/orgs/')) {
    prefix.push('org="$base/orgs/${ORCANAUT_ORG:?}"');
    url = url.replace('/orgs/${ORCANAUT_ORG:?}', '$org');
  } else url = '$base' + url;
  const args = ['curl -fsS -X ' + method.toUpperCase(), '"' + url + '"'];
  if (auth !== 'Public') args.push('-H "Authorization: Bearer ${' + token + ':?}"');
  for (const param of op.parameters ?? []) {
    const p = param.$ref ? spec.components.parameters[param.$ref.split('/').pop()] : param;
    if (!p.required || p.in !== 'header') continue;
    const value = {
      'Idempotency-Key': '${REQUEST_KEY:?}', 'If-Match': '${ETAG:?}',
      'X-Content-SHA256': '${CONTENT_SHA256:?}', 'X-Kind': '${KIND:?}', 'X-Folder': '${FOLDER:?}',
    }[p.name];
    if (!value) throw Error('Missing header example for ' + p.name);
    if (p.name === 'Idempotency-Key') notes.push('Set REQUEST_KEY to a fresh UUID for each logical request. Reuse it only to retry the same request, including the body. Use a new key for a paid start.');
    if (p.name === 'If-Match') notes.push('Set ETAG from the latest GET and merge your changes into that document.');
    if (p.name === 'X-Kind') notes.push('Set KIND to skill or plugin and CONTENT_SHA256 to the content hash described below.');
    if (p.name === 'X-Folder') notes.push('Set FOLDER to the name of the uploaded folder, URI-encoded.');
    args.push('-H "' + p.name + ': ' + value + '"');
  }
  if (op.requestBody) {
    const [type] = Object.keys(op.requestBody.content);
    args.push("-H 'Content-Type: " + type + "'");
    if (dry) args.push(`--data '{"dryRun":true}'`);
    else {
      notes.push('Set BODY_FILE to a reviewed local ' + (type === 'application/gzip' ? 'gzip archive' : 'JSON file matching the request schema') + '.');
      args.push('--data-binary "@${BODY_FILE:?}"');
    }
  }
  if (/\/(content|tasks\/files)$/.test(path)) args.push('--output "${OUTPUT_FILE:?}"');
  op.description = [...notes, op.description].filter(Boolean).join('\n\n');
  if (confirm) prefix.push('test "$CONFIRM" = yes &&');
  const source = ['# ' + notes[0], ...(dry ? ['# Estimate only. No credits reserved.'] : []),
    ...prefix, args.join(' \\\n  ')].join('\n');
  op['x-codeSamples'] = [{ lang: 'sh', label: 'cURL', source }];
}

// Keep numeric validation bounds in the machine-readable contract. Readers should
// check their own estimate instead of treating input bounds as published prices.
function omitBudgetBounds(node) {
  if (!node || typeof node !== 'object') return;
  for (const key of ['budget', 'evalBudget', 'monthlyBudget']) {
    const field = node.properties?.[key];
    if (!field) continue;
    for (const bound of ['minimum', 'maximum', 'exclusiveMinimum', 'exclusiveMaximum']) delete field[bound];
  }
  for (const child of Object.values(node)) omitBudgetBounds(child);
}

export function reference() {
  const spec = YAML.parse(readFileSync('./public/openapi/orcanaut-api.yaml', 'utf8'));
  omitBudgetBounds(spec);
  const label = tag => tag === 'taskSets' ? 'Tasks' : tag;
  for (const tag of spec.tags) tag.name = label(tag.name);
  for (const [path, item] of Object.entries(spec.paths)) {
    for (const [method, op] of Object.entries(item)) {
      if (op.tags) op.tags = op.tags.map(label);
      if (method !== 'parameters') example(path, method, op, spec);
    }
  }
  writeFileSync('./.reference.json', JSON.stringify(spec));
  return './.reference.json';
}
