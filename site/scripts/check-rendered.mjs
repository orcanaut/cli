// Check exactly what Expressive Code puts on the clipboard, including generated pages.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { parse } from 'parse5';
import YAML from 'yaml';
import Ajv from 'ajv/dist/2020.js';

const root = process.argv[2] ?? 'dist';
const load = path => readFileSync(root + path, 'utf8');
const host = 'https://docs.orcanaut.com';
const spec = YAML.parse(load('/openapi/orcanaut-api.yaml'));
const paths = [...load('/sitemap-0.xml').matchAll(/<loc>(.*?)<\/loc>/g)].map(m => new URL(m[1]).pathname);
const ids = new Map(), links = [], titles = new Set(), operations = new Set();
const env = { PATH: '/nonexistent', ORCANAUT_TOKEN: 'api', USER_TOKEN: 'user', CONFIRM: 'yes',
  BODY_FILE: 'fixture', REQUEST_KEY: 'fresh-key', ETAG: '3', KIND: 'skill', FOLDER: 'my-skill', CONTENT_SHA256: 'a'.repeat(64), OUTPUT_FILE: 'out' };

function curl(source, page) {
  assert.doesNotMatch(source, /cookie|session=|<token>/i, page);
  const vars = Object.fromEntries([...source.matchAll(/\$\{([A-Z_]+):\?/g)].map(m => [m[1], 'value']));
  const result = spawnSync('/bin/bash', ['-eu', '-c', 'curl() { printf "%s\\\\0" "$@"; }\n' + source],
    { encoding: 'utf8', env: { ...vars, ...env } });
  assert.equal(result.status, 0, page + result.stderr);
  const args = result.stdout.split('\0');
  assert.equal(args.filter(x => x === '-X').length, 1, page);
  const method = args[args.indexOf('-X') + 1].toLowerCase();
  const url = new URL(args.find(x => x.startsWith('https://')));
  assert.equal(url.origin, 'https://api.orcanaut.com');
  const path = Object.keys(spec.paths).find(p => '/v2' + p.replace(/\{[^}]+\}/g, 'value') === url.pathname);
  const op = spec.paths[path]?.[method];
  assert.ok(op, page);
  if (page === '/api/') {
    assert.equal(method + ' ' + path, 'get /orgs/{org}/evals');
    assert.equal(url.searchParams.get('limit'), '5');
  } else {
    operations.add(method + ' ' + path);
    if (path.endsWith('/evals')) assert.ok(source.includes(method === 'get' ? 'evals:read' : 'evals:start'), page);
    if (path.endsWith('/task-sets/push')) assert.equal(url.searchParams.get('confirmValidation'), 'true');
    if (method === 'post' && path.endsWith('/versions')) assert.match(source, /skills:push/);
  }
  const headers = args.filter((_, i) => args[i - 1] === '-H');
  if (op.security?.length === 0) assert.ok(!headers.some(x => x.startsWith('Authorization:')), page);
  else assert.ok(headers.includes('Authorization: Bearer ' + (/^# (Admin|User) Bearer/.test(source) ? 'user' : 'api')), page);
  for (const raw of op.parameters ?? []) {
    const p = raw.$ref ? spec.components.parameters[raw.$ref.split('/').pop()] : raw;
    if (!p.required) continue;
    if (p.in === 'query') assert.ok(url.searchParams.get(p.name), page);
    if (p.in === 'header') assert.ok(headers.some(h => h.startsWith(p.name + ': ')), page);
  }
  if (op.requestBody) {
    assert.ok(headers.includes('Content-Type: ' + Object.keys(op.requestBody.content)[0]), page);
    if (/\/(evals|evals\/{evalId}\/resume)$/.test(path)) {
      assert.deepEqual(JSON.parse(args[args.indexOf('--data') + 1]), {dryRun: true});
      if (path.endsWith('/evals')) assert.ok(headers.includes('Idempotency-Key: fresh-key'));
    } else assert.equal(args[args.indexOf('--data-binary') + 1], '@fixture');
  }
}

for (const path of paths) {
  const anchors = new Set(), snippets = [], content = [];
  ids.set(path, anchors);
  const html = load(path + 'index.html');
  function visit(node) {
    const a = Object.fromEntries((node.attrs ?? []).map(({name,value}) => [name, value]));
    if (node.tagName === 'script' || node.tagName === 'style') return;
    if (node.nodeName === '#text') content.push(node.value);
    if (a.id) anchors.add(a.id);
    if (node.tagName === 'a' && a.href) links.push([path, new URL(a.href, host + path)]);
    if (a['data-code']) snippets.push(a['data-code'].replaceAll('\x7f', '\n'));
    for (const child of node.childNodes ?? []) visit(child);
  }
  visit(parse(html));
  const text = [content.join(''), ...snippets].join('\n');
  assert.doesNotMatch(text, /\$\s*\d|\bUSD\s+\d|\d+(?:\.\d+)? (?:USD|dollars|cents)\b|(?:markup|cost plus)\s+\d+%|(?:budget|\w+Usd)["']?\s*[:= ]\s*\d|\d+ for Sonnet|from \d+ to \d+ \(default \d+\)/i, path);
  assert.doesNotMatch(text, /\b[Pp]acks?\b|\bpack[A-Z_]|TaskPack|Hidden tests|Task works/, path);
  if (path === '/api/') curl(snippets[0], path);
  if (path.endsWith('orgsorgskillsskillversionsversionrule-summary/')) assert.match(html, /firstVersion/);
  if (path.startsWith('/api/reference/')) {
    const title = html.match(/<h1[^>]*>(.*?)<\/h1>/s)?.[1];
    assert.ok(title && title !== 'Overview' && !titles.has(title), path + ' ' + title);
    titles.add(title);
    if (!path.includes('/operations/') || path.includes('/tags/')) continue;
    const browser = /\/(authgithub(start|callback)|orgsorgconnected-agents(agent)?)\/$/.test(path);
    const examples = snippets.filter(s => /\bcurl -/.test(s));
    assert.equal(examples.length, browser ? 0 : 1, path);
    if (browser) assert.match(html, /Browser only/);
    else curl(examples[0], path);
  }
}
assert.equal(operations.size, Object.values(spec.paths).flatMap(item => Object.keys(item).filter(k => k !== 'parameters')).length - 4);
for (const [source, url] of links) {
  if (url.origin !== host) continue;
  const path = url.pathname;
  if (!ids.has(path) && existsSync(root + path) && !url.hash) continue;
  const anchor = decodeURIComponent(url.hash.slice(1));
  assert.ok(ids.has(path) && (!anchor || ids.get(path).has(anchor)), source + ' → ' + url.href);
}

for (const name of ['orcanaut-tasks-validate-dir', 'orcanaut-eval-skill-id', 'orcanaut-push-folder', 'previews']) {
  assert.ok(ids.get('/reference/cli/').has(name), name);
}
assert.ok(ids.get('/concepts/reports/').has('the-result'));

for (const line of readFileSync('public/_redirects', 'utf8').split('\n')) {
  const [before, after] = line.split(/\s+/);
  if (!before.startsWith('/') || !/pack|project-settings-v1json/.test(before)) continue;
  assert.ok(ids.has(after), before + ' → ' + after);
}
const ajv = new Ajv({ strict: false, validateFormats: false });
const blocks = (page, lang) => [...readFileSync('src/content/docs/' + page, 'utf8')
  .matchAll(new RegExp('```' + lang + '\\n([\\s\\S]*?)\\n```', 'g'))].map(m => YAML.parse(m[1]));
const [manifest, rules, task] = blocks('guides/task-format.mdx', 'yaml');
const tasks = JSON.parse(load('/schemas/tasks-v1.json'));
ajv.addSchema(tasks);
for (const [key, data] of [['manifest', manifest], ['manifest', {...manifest, ...rules}], ['task', task]]) {
  assert.ok(ajv.validate(tasks.$id + '#/$defs/' + key, data), ajv.errorsText());
}
const settings = blocks('reference/project-settings.md', 'json').find(o => o.$schema);
assert.ok(ajv.validate(JSON.parse(load('/schemas/project-settings-v3.json')), settings), ajv.errorsText());
assert.equal(settings.gate.rulesScore.maxDrop, 20);
assert.ok(!settings.tests?.command);
assert.ok((settings.environment?.resources?.memory ?? 4) <= 4);
console.log(paths.length, 'pages,', links.length, 'links,', operations.size, 'cURL requests, 4 browser flows and schema fixtures OK');
