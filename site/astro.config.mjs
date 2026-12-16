// @ts-check
import { defineConfig } from 'astro/config';
import starlight from '@astrojs/starlight';
import starlightLinksValidator from 'starlight-links-validator';

// Orcanaut CLI docs: Starlight with the look of the landing page (orcanaut/cloud web/DESIGN.md).
export default defineConfig({
	// The docs site of the Orcanaut CLI, published at cli.orcanaut.com (.github/workflows/site.yml).
	site: 'https://cli.orcanaut.com',
	integrations: [
		starlight({
			// Fails the build on a link to a missing page or a missing #heading.
			plugins: [starlightLinksValidator()],
			title: 'Orcanaut CLI',
			description: 'Docs for the Orcanaut CLI, the client of Orcanaut Cloud: evals for coding agents. Measure before you merge.',
			logo: { light: './src/assets/orcanaut-mark.svg', dark: './src/assets/orcanaut-mark-dark.svg', alt: '' },
			favicon: '/favicon.svg',
			social: [{ icon: 'github', label: 'Orcanaut CLI on GitHub', href: 'https://github.com/orcanaut/cli' }],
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
						{ label: 'Introduction', slug: 'get-started/introduction' },
						{ label: 'Quickstart', slug: 'get-started/quickstart' },
						{ label: 'Installation', slug: 'get-started/installation' },
					],
				},
				{
					label: 'Concepts',
					items: [
						{ label: 'Projects and skills', slug: 'concepts/projects-and-skills' },
						{ label: 'Task packs', slug: 'concepts/task-packs' },
						{ label: 'Evals', slug: 'concepts/evals' },
						{ label: 'Statistics', slug: 'concepts/statistics' },
						{ label: 'The gate', slug: 'concepts/gate' },
						{ label: 'Report card', slug: 'concepts/report-card' },
					],
				},
				{
					label: 'Guides',
					items: [
						{ label: 'Test a skill change', slug: 'guides/test-a-skill' },
						{ label: 'Fail a PR in CI', slug: 'guides/ci' },
					],
				},
				{
					label: 'Reference',
					items: [
						{ label: 'CLI', slug: 'reference/cli' },
					],
				},
				{ label: 'Changelog', slug: 'changelog' },
			],
		}),
	],
});
