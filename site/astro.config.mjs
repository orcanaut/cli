// @ts-check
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
			plugins: [
				// The API reference, generated from public/openapi/orcanaut-api.yaml (npm run openapi:sync).
				starlightOpenAPI([
					{
						base: 'api/reference',
						schema: './public/openapi/orcanaut-api.yaml',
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
	const f = () => document.querySelectorAll('.sl-markdown-content table').forEach((t) => t.scrollWidth > t.clientWidth ? t.setAttribute('tabindex', '0') : t.removeAttribute('tabindex'));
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
				{
					label: 'Get started',
					items: [
						{ label: 'How Orcanaut works', slug: 'get-started/introduction' },
						{ label: 'Quickstart', slug: 'get-started/quickstart' },
					],
				},
				{
					label: 'Concepts',
					items: [
						{ label: 'Organizations', slug: 'concepts/organizations' },
						{ label: 'Projects', slug: 'concepts/projects' },
						{ label: 'Skills and versions', slug: 'concepts/skills' },
						{ label: 'Task packs', slug: 'concepts/task-packs' },
						{ label: 'Evals', slug: 'concepts/evals' },
						{ label: 'Verdicts', slug: 'concepts/verdicts' },
						{ label: 'The gate', slug: 'concepts/gate' },
						{ label: 'Reports', slug: 'concepts/reports' },
					],
				},
				{
					label: 'Cloud',
					items: [
						{ label: 'Overview', slug: 'cloud' },
						{ label: 'Projects', slug: 'cloud/projects' },
						{ label: 'Skills', slug: 'cloud/skills' },
						{ label: 'Connect an agent', slug: 'cloud/connect-an-agent' },
						{ label: 'Evals', slug: 'cloud/evals' },
						{ label: 'Project settings reference', slug: 'reference/project-settings' },
						{ label: 'General settings', slug: 'cloud/settings' },
						{ label: 'Members', slug: 'cloud/members' },
						{ label: 'Connections', slug: 'cloud/connections' },
						{ label: 'API tokens', slug: 'cloud/api-tokens' },
						{ label: 'Billing', slug: 'cloud/billing' },
					],
				},
				{
					label: 'CLI',
					items: [
						{ label: 'Overview', slug: 'cli' },
						{ label: 'Installation', slug: 'get-started/installation' },
						{ label: 'Sign in', slug: 'cli/sign-in' },
						{ label: 'Command reference', slug: 'reference/cli' },
						{ label: 'Examples', slug: 'cli/examples' },
						{ label: 'Exit codes', link: '/reference/cli/#exit-codes' },
						{ label: 'Configuration', link: '/reference/cli/#configuration' },
						{ label: 'CI and GitHub Actions', slug: 'guides/ci' },
						{ label: 'Test a skill change', slug: 'guides/test-a-skill' },
						{ label: 'Write a pack with your agent', slug: 'guides/write-a-pack-with-your-agent' },
						{ label: 'Author a task pack locally', slug: 'guides/author-a-task-pack' },
					],
				},
				{ label: 'Plans and limits', slug: 'plans' },
				{
					label: 'API',
					items: [
						{ label: 'Overview', slug: 'api' },
						{ label: 'Authentication', slug: 'api/authentication' },
						{ label: 'Errors', slug: 'api/errors' },
						...openAPISidebarGroups,
					],
				},
				{ label: 'Security and data', slug: 'security' },
				{ label: 'Changelog', slug: 'changelog' },
			],
		}),
	],
});
