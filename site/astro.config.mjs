// @ts-check
import { defineConfig } from 'astro/config';
import starlight from '@astrojs/starlight';
import starlightLinksValidator from 'starlight-links-validator';
import starlightOpenAPI, { openAPISidebarGroups } from 'starlight-openapi';

// The Orcanaut docs (Orcanaut Cloud, the web app, the CLI and the API): Starlight with the look of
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
			description: 'Docs for Orcanaut: evals for coding agents on your own repository. Orcanaut Cloud, the web app, the CLI and the API. Measure before you merge.',
			logo: { light: './src/assets/orcanaut-mark.svg', dark: './src/assets/orcanaut-mark-dark.svg', alt: '' },
			favicon: '/favicon.svg',
			social: [{ icon: 'github', label: 'Orcanaut CLI on GitHub', href: 'https://github.com/orcanaut/cli' }],
			editLink: { baseUrl: 'https://github.com/orcanaut/cli/edit/main/site/' },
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
						{ label: 'Reports', slug: 'concepts/reports' },
					],
				},
				{
					label: 'Web app',
					items: [
						{ label: 'Overview', slug: 'web' },
						{ label: 'Projects', slug: 'web/projects' },
						{ label: 'Skills', slug: 'web/skills' },
						{ label: 'Evals', slug: 'web/evals' },
						{ label: 'Stats', slug: 'web/stats' },
						{ label: 'General settings', slug: 'web/settings' },
						{ label: 'Members', slug: 'web/members' },
						{ label: 'Connections', slug: 'web/connections' },
						{ label: 'API tokens', slug: 'web/api-tokens' },
						{ label: 'Billing', slug: 'web/billing' },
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
