# Orcanaut CLI docs site

The documentation of the Orcanaut CLI, built with [Starlight](https://starlight.astro.build)
(Astro) and published at **https://cli.orcanaut.com** by [`.github/workflows/site.yml`](../.github/workflows/site.yml)
on every push to `main` that changes `site/`. The look follows the landing page's design rules
(`web/DESIGN.md` in `orcanaut/cloud`). Pages marked "Draft" are short stand-ins.

## Run it

```sh
npm install
npm run dev       # http://localhost:4321
npm run check     # copy rules: US English, no hype words, slogan, product names
npm run build     # static site in dist/; fails on a broken link or #heading
```

## Files

| Path | What it is |
|---|---|
| `astro.config.mjs` | Site title, logo, fonts, code block style and the sidebar |
| `src/content/docs/` | The pages (Markdown and MDX); the folder is the URL |
| `src/styles/orcanaut.css` | The Orcanaut look on top of Starlight: colors, fonts, rail labels, ruled tables, small pagination |
| `src/assets/` | The Sken mark, in a light and a dark version |
| `public/favicon.svg` | The favicon (the small Sken mark) |

## Keeping it in sync with the CLI

`src/content/docs/reference/cli.md` is written from `docs/cli.md` by `pnpm run docs:sync` (in the
repository root); edit `docs/cli.md`, not the copy. The CLI's tests fail while the copy differs, and
while any page names an `orcanaut` command that does not exist. Installation copies text from
`docs/installation.md`; change both together.
