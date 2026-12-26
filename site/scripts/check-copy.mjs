// The copy rules of the landing page's DESIGN.md (orcanaut/cloud), applied to the docs prose:
// US English, no hype words, the slogan with its full stop, and the product names as written.
// Code blocks, inline code and front matter are left out. Exits 1 and lists what to fix.
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';

const ROOT = join(import.meta.dirname, '..', 'src', 'content', 'docs');
const BRITISH = {
  colour: 'color', centre: 'center', centres: 'centers', organisation: 'organization',
  organise: 'organize', behaviour: 'behavior', analyse: 'analyze', optimise: 'optimize',
  favour: 'favor', catalogue: 'catalog', licence: 'license', cancelled: 'canceled',
};
const HYPE = [/\brevolutionar/i, /\bAI-powered\b/i, /\bworld-class\b/i, /\bcutting-edge\b/i, /\bgame-chang/i, /\bbest-in-class\b/i, /\bseamless/i];

const files = [];
const walk = (dir) => {
  for (const name of readdirSync(dir)) {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) walk(path);
    else if (/\.mdx?$/.test(name)) files.push(path);
  }
};
walk(ROOT);

const problems = [];
for (const file of files) {
  const text = readFileSync(file, 'utf8')
    .replace(/^---[\s\S]*?---/, '')
    .replace(/```[\s\S]*?```/g, '')
    .replace(/`[^`]*`/g, '')
    .replace(/^import .*$/gm, '');
  const where = relative(ROOT, file);
  for (const [uk, us] of Object.entries(BRITISH)) if (new RegExp(`\\b${uk}\\b`, 'i').test(text)) problems.push(`${where}: "${uk}" → "${us}"`);
  for (const r of HYPE) if (r.test(text)) problems.push(`${where}: hype word ${r}`);
  for (const m of text.matchAll(/measure before you merge(.?)/gi)) if (m[1] !== '.') problems.push(`${where}: the slogan needs its full stop`);
  for (const m of text.matchAll(/\bOrcanaut (cloud|Cli|cli)\b/g)) problems.push(`${where}: "${m[0]}" → Orcanaut Cloud / Orcanaut CLI`);
  // owner, 25 December 2026: a gate's result is Pass, as in the CLI and the app; percent has no space (code included)
  if (/\*\*Success\*\*|\bSUCCESS\b/.test(text)) problems.push(`${where}: a gate's result is Pass, not Success`);
  // owner, 26 December 2026: users read "eval tasks"; pack stays in pack.yaml, the commands and the API
  if (!file.endsWith('changelog.md') && /\b(task|evaluation) packs?\b|\bevaluation tasks?\b/i.test(text)) problems.push(`${where}: "task pack" → "eval tasks"`);
  if (!file.endsWith('changelog.md') && /\d[ \u00a0\u202f]%/.test(readFileSync(file, 'utf8'))) problems.push(`${where}: "20 %" → "20%"`);
}
// SSO and your own model API key are Enterprise only, set up on request (owner, 19 December 2026):
// on the plans page every row that names them says No for Developer and Team (Individual removed 20 December 2026).
{
  const plans = readFileSync(join(ROOT, 'plans.md'), 'utf8');
  for (const row of plans.split('\n').filter((l) => l.startsWith('|'))) {
    const cells = row.split('|').slice(1, -1).map((c) => c.trim());
    if (cells.length !== 4) continue;
    for (const [i, name] of ['Developer', 'Team'].entries()) {
      const cell = cells[i + 1];
      const named = /BYOK|own (model |API |Anthropic )*key|\bSSO\b|SAML|single sign-on/i;
      if (named.test(cells[0]) && cell !== 'No') problems.push(`plans.md: "${cells[0]}" must be No on ${name}`);
      if (named.test(cell)) problems.push(`plans.md: ${name} must not offer SSO or your own key ("${cell}")`);
    }
  }
}
// The rows must actually be checked: a plans table with Developer, Team and Enterprise.
if (!/\| *(What )?\| Developer \| Team \| Enterprise \|/.test(readFileSync(join(ROOT, 'plans.md'), 'utf8'))) problems.push('plans.md: no Developer | Team | Enterprise table');
if (files.length < 10) problems.push(`only ${files.length} pages found in ${ROOT}`);
if (problems.length) {
  console.error(problems.join('\n'));
  process.exit(1);
}
console.log(`Copy rules: ${files.length} pages OK`);
