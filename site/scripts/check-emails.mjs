// Cloudflare rewrites what looks like an e-mail address in the served HTML, `cli@0.52.0` too, to
// "[email protected]" that only a browser with JavaScript restores. It leaves alone what is between its
// email_off comments (src/PageFrame.astro). Fails when a built page has such text outside them.
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

const root = process.argv[2] ?? 'dist';
const address = /[\w.%+-]+@[\w-]+(?:\.[\w-]+)+/g;
let kept = 0;
const pages = readdirSync(root, { recursive: true }).filter((f) => f.endsWith('.html'));
for (const page of pages) {
	const html = readFileSync(join(root, page), 'utf8');
	const open = html.replace(/<!--email_off-->[\s\S]*?<!--\/email_off-->/g, '');
	// Cloudflare never rewrites the head or scripts
	const seen = open.replace(/<(head|script)\b[\s\S]*?<\/\1>/g, '');
	assert.deepEqual(seen.match(address) ?? [], [], `${page}: Cloudflare would mask this text; keep it inside the email_off comments`);
	kept += html.match(address)?.length ?? 0;
}
assert.ok(pages.length && kept, `no page with an address or a package version in ${root}: is it the built site?`);
console.log(pages.length, 'pages, no address or package version that Cloudflare would mask');
