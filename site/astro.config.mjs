// @ts-check
import { reference } from './scripts/reference.mjs';
import { defineConfig } from 'astro/config';
import starlight from '@astrojs/starlight';
import starlightLinksValidator from 'starlight-links-validator';
import starlightOpenAPI, { openAPISidebarGroups } from 'starlight-openapi';

// The Orcanaut docs (Orcanaut Cloud, the CLI and the API): Starlight with the look of
// the landing page (orcanaut/cloud web/DESIGN.md). Published at docs.orcanaut.com by
// .github/workflows/site.yml; cli.orcanaut.com redirects here.
export default defineConfig({
	site: 'https://docs.orcanaut.com',
	integrations: [
		starlight({
			routeMiddleware: './src/route-data.ts',
			components: { MarkdownContent: './src/Content.astro', PageFrame: './src/PageFrame.astro' },
			plugins: [
				// The API reference, generated from public/openapi/orcanaut-api.yaml (npm run openapi:sync).
				starlightOpenAPI([
					{
						base: 'api/reference',
						schema: reference(),
						snippets: { operation: false, requestBody: false, response: false },
						sidebar: { label: 'API reference', collapsed: true, operations: { badges: true } },
					},
				]),
				// Fails the build on a link to a missing page or a missing #heading.
				starlightLinksValidator({ errorOnLocalLinks: false, exclude: ['/openapi/**', '/api/reference/**'] }),
			],
			title: 'Orcanaut',
			description: 'Docs for Orcanaut: evals for coding agents on your own repository. Orcanaut Cloud, the CLI and the API. Measure before you merge.',
			logo: { light: './src/assets/orcanaut-mark.svg', dark: './src/assets/orcanaut-mark-dark.svg', alt: '' },
			favicon: '/favicon.svg',
			customCss: ['./src/styles/orcanaut.css'],
			head: [
				{ tag: 'link', attrs: { rel: 'preconnect', href: 'https://fonts.googleapis.com' } },
				{ tag: 'link', attrs: { rel: 'preconnect', href: 'https://fonts.gstatic.com', crossorigin: true } },
				{
					tag: 'link',
					attrs: {
						rel: 'stylesheet',
						href: 'https://fonts.googleapis.com/css2?family=Geist:wght@100..900&family=Geist+Mono:wght@100..900&family=Unbounded:wght@200..900&display=swap',
					},
				},
				{
					// a table wider than the page scrolls sideways: reachable by keyboard then, and only then
					tag: 'script',
					content: `addEventListener('DOMContentLoaded', () => {
	const target = () => {
		if (location.pathname === '/reference/cli/' && location.hash) {
			const link = document.getElementById(location.hash.slice(1));
			if (link instanceof HTMLAnchorElement) location.replace(link.href);
		}
	};
	target();
	addEventListener('hashchange', target);
	document.querySelector('site-search dialog')?.addEventListener('close', () => {
		if (document.activeElement === document.body) document.querySelector('site-search button')?.focus();
	});
	const f = () => document.querySelectorAll('.sl-markdown-content table, main pre').forEach((t) => t.scrollWidth > t.clientWidth ? t.setAttribute('tabindex', '0') : t.removeAttribute('tabindex'));
	f();
	addEventListener('load', f);
	addEventListener('resize', f);
});`,
				},
			],
			expressiveCode: {
				themes: ['github-light', 'github-dark'],
				styleOverrides: {
					borderRadius: '4px',
					borderColor: 'var(--sl-color-hairline)',
					codeFontFamily: "'Geist Mono', ui-monospace, monospace",
					uiFontFamily: "'Geist Mono', ui-monospace, monospace",
					frames: { shadowColor: 'transparent' },
				},
			},
			sidebar: [
				{ label: 'Docs home', link: '/' },
				{ label: 'Start here', items: [
					'get-started/quickstart', 'get-started/plugin', 'get-started/installation',
				] },
				{ label: 'Workflows', items: [
					{ label: 'Connect a repository', slug: 'cloud/projects' },
					{ label: 'Change a skill', slug: 'guides/test-a-skill' },
					{ label: 'Write & verify Tasks', slug: 'guides/write-tasks-with-your-agent' },
					{ label: 'Read a result', slug: 'concepts/reports' },
					{ label: 'Gate a pull request', slug: 'guides/ci' },
					'guides/mcp',
				] },
				{ label: 'Troubleshooting', items: [
					'troubleshooting',
					{ label: 'No verified Tasks', link: '/troubleshooting/#no-verified-tasks' },
					{ label: 'Rules in tasks.yaml', link: '/troubleshooting/#rules_mismatch-and-rules_missing' },
					{ label: 'Budget', link: '/troubleshooting/#budget-and-budget_exceeded' },
					{ label: 'Paused vs failed', link: '/troubleshooting/#paused-vs-failed' },
					{ label: 'Re-verify migration', link: '/troubleshooting/#re-verify-migration' },
				] },
				{ label: 'Reference', items: [
					{ label: 'CLI', collapsed: true, items: [
						'cli', 'cli/sign-in', 'reference/cli', 'reference/cli/account', 'reference/cli/projects',
						'reference/cli/skills', 'reference/cli/tasks', 'reference/cli/evals', 'cli/examples',
					] },
					{ label: 'API', collapsed: true, items: ['api', 'api/authentication', 'api/errors', ...openAPISidebarGroups] },
					'reference/schemas', 'guides/task-format', 'reference/project-settings', 'plans',
				] },
				{ label: 'How it works', collapsed: true, items: [
					'get-started/introduction', 'concepts/organizations', 'concepts/projects', 'concepts/skills',
					'concepts/tasks', 'concepts/evals', 'concepts/verdicts',
					{ label: 'Rules score', link: '/concepts/reports/#the-rules-score' }, 'concepts/gate', 'concepts/where-ai', 'security',
				] },
				{ label: 'Cloud & admin', collapsed: true, items: [
					'cloud', { label: 'Projects', link: '/cloud/projects/' }, 'cloud/skills', 'cloud/evals',
					'cloud/settings', 'cloud/members', 'cloud/connections', 'cloud/api-tokens', 'cloud/billing',
				] },
				{ label: 'Releases', items: ['changelog'] },
			],
		}),
	],
});
