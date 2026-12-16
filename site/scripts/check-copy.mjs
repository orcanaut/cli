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
}
if (files.length < 10) problems.push(`only ${files.length} pages found in ${ROOT}`);
if (problems.length) {
  console.error(problems.join('\n'));
  process.exit(1);
}
console.log(`Copy rules: ${files.length} pages OK`);
