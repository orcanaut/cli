# @orcanaut/cli

The command line client of [Orcanaut Cloud](https://cloud.orcanaut.com/): evals for coding agents on
your own repository. Push a new version of a skill, run an eval against the previous one in the
cloud and gate pull requests on the verdict. Measure before you merge.

Cloud runs the evals. Local task validation runs your project’s install and test commands. Review them first.

Use Node.js 22+ and [connect a trusted repository](https://docs.orcanaut.com/get-started/quickstart/) to the **default** project as an admin.
Start from the pushed default branch with tests, a tracked root `AGENTS.md` or `CLAUDE.md` and `skills/db-migrations/SKILL.md`.
Cloud looks for one supported test runner. For local `tasks instructions` and `tasks validate`, pass `--test-command` if the project has no saved command.

```sh
npm install -g @orcanaut/cli
orcanaut login
orcanaut whoami
```

Check the organization. On Developer, push the skill, write Tasks with your own agent, validate locally, then push and verify Tasks before estimating or starting an eval. Follow the [first skill eval](https://docs.orcanaut.com/get-started/quickstart/) for commands and a preview.

For [CI](https://docs.orcanaut.com/guides/ci/), set `ORCANAUT_ORG` and store `ORCANAUT_TOKEN` as a secret. Exit 0 includes NO GATE. Require a completed PASS to approve a change.

## Docs

- [Quickstart](https://docs.orcanaut.com/get-started/quickstart/)
- [Installation](https://docs.orcanaut.com/get-started/installation/)
- [Command reference](https://docs.orcanaut.com/reference/cli/)
- [CI and GitHub Actions](https://docs.orcanaut.com/guides/ci/)
- [Changelog](https://docs.orcanaut.com/changelog/)

## License

[MIT](LICENSE)
