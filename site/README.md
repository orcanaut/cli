# Orcanaut docs site

The public documentation of Orcanaut (Orcanaut Cloud, the web app at cloud.orcanaut.com, the CLI
and the API at api.orcanaut.com), built with [Starlight](https://starlight.astro.build) (Astro) and
published at **https://docs.orcanaut.com** by [`.github/workflows/site.yml`](../.github/workflows/site.yml)
on every push to `main` that changes `site/` (Cloudflare Pages project `orcanaut-cli`).
`cli.orcanaut.com` redirects to it with the path kept. The look follows the landing page's design
rules (`web/DESIGN.md` in `orcanaut/cloud`).

Write for users: short, task-oriented pages. Leave out anything internal (infrastructure,
providers, secret names, our costs).

## Run it

```sh
npm install
npm run dev       # http://localhost:4321
npm run check     # copy rules (US English, no hype words, slogan, product names) and the public API spec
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
| `public/openapi/orcanaut-api.yaml` | The public OpenAPI spec; the API reference (`/api/reference/`) is generated from it |
| `public/_redirects` | Redirects of renamed pages |
| `scripts/sync-openapi.mjs` | Writes the public spec from the API's OpenAPI contract |

## Keeping it in sync with the CLI

`src/content/docs/reference/cli.md` is written from `docs/cli.md` by `pnpm run docs:sync` (in the
repository root); edit `docs/cli.md`, not the copy. The CLI's tests fail while the copy differs, and
while any page names an `orcanaut` command that does not exist. Installation copies text from
`docs/installation.md`; change both together.

## The API reference

`public/openapi/orcanaut-api.yaml` is a public copy of the API's OpenAPI contract (kept outside this
repository): `npm run openapi:sync -- <path to openapi.yaml>` writes it, leaving out endpoints users
cannot call and internal references, and fails while an internal word is left. Run it whenever
the contract changes; `npm run check` repeats the word check in CI.
