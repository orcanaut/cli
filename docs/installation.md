# Installation

The CLI needs only Node.js >= 22. It runs no evals locally, so there is no Docker, Python or
model key to install: evals run in Orcanaut Cloud.

## From source (until the npm release)

```sh
git clone https://github.com/orcanaut/cli.git && cd cli
pnpm install && pnpm build
pnpm run link               # an `orcanaut` launcher in ~/.local/bin (or: pnpm run link <folder>)
```

## From npm (after the release)

```sh
npm install -g orcanaut     # or: npx orcanaut <command>
```

## Sign in

```sh
orcanaut login              # prints a one-time code; enter it at github.com/login/device
orcanaut whoami
```

The token is stored in `~/.config/orcanaut/credentials.json` (mode 0600; `$XDG_CONFIG_HOME`,
`%APPDATA%` on Windows, or `ORCANAUT_CONFIG_DIR`). In CI, set `ORCANAUT_TOKEN` to an API token from
the web and `ORCANAUT_ORG` to the organization instead.

## Updating

When the API needs a newer client it answers `426 client_too_old`; the CLI prints the minimum
version. Update with `npm install -g orcanaut@latest` (or pull and rebuild from source).
