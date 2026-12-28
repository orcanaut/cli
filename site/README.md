# Orcanaut docs site

The public documentation of Orcanaut (Orcanaut Cloud at cloud.orcanaut.com, the CLI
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
npm run build     # static site in dist/; fails on a broken link or #heading, or text Cloudflare would mask as an e-mail address
```

## Files

| Path | What it is |
|---|---|
| `astro.config.mjs` | Site title, logo, fonts, code block style and the sidebar |
| `src/content/docs/` | The pages (Markdown and MDX); the folder is the URL |
| `src/styles/orcanaut.css` | The Orcanaut look on top of Starlight: colors, fonts, rail labels, ruled tables, small pagination |
| `src/PageFrame.astro` | Keeps Cloudflare from masking `cli@<version>` and the contact address (`email_off` comments) |
| `src/assets/` | The Sken mark, in a light and a dark version |
| `public/favicon.svg` | The favicon (the small Sken mark) |
| `public/openapi/orcanaut-api.yaml` | The public OpenAPI spec; the API reference (`/api/reference/`) is generated from it |
| `public/_redirects` | Redirects of renamed pages |
| `scripts/sync-openapi.mjs` | Copies the public spec from the API, and checks that the copy is current |

## Keeping it in sync with the CLI

This site is the only place for user documentation; `docs/` in the repository root keeps only
developer docs. `src/content/docs/reference/cli.md` is the CLI reference itself: the CLI's tests
fail while it misses a command or option, and while any page names an `orcanaut` command that does
not exist.

## The API reference

`public/openapi/orcanaut-api.yaml` is a copy of the contract the API serves about itself,
`https://api.orcanaut.com/v1/openapi.json`. `npm run openapi:sync` writes it. `npm run check` fails while the copy
is not what the API serves now, in a pull request, before a deploy and once a day.
