# Orcanaut CLI

[![CI](https://github.com/orcanaut/cli/actions/workflows/ci.yml/badge.svg)](https://github.com/orcanaut/cli/actions/workflows/ci.yml)
[![Discord](https://img.shields.io/badge/Discord-join-5865F2?logo=discord&logoColor=white)](https://discord.gg/kVtfrhUcHF)

Orcanaut tests the skills you give your coding agent. It runs the agent on tasks from your own repository and shows whether a new version of a skill made the agent better or worse.

This CLI uploads your skills, generates tasks, starts evals and shows the results. Evals run in Orcanaut Cloud.

## Before you start

You need:

- Node.js 22 or later.
- A GitHub repository you trust. Sign in to [Orcanaut Cloud](https://cloud.orcanaut.com/) with GitHub and [connect the repository](https://docs.orcanaut.com/get-started/quickstart/#connect-the-repository) to your **default** project.
- A skill: a folder with a `SKILL.md` file that tells your agent how to do one kind of work.

## Install and sign in

```sh
npm install -g @orcanaut/cli
orcanaut login
orcanaut whoami
```

`login` gives you a code to enter on GitHub. `whoami` shows the organization your commands use. To change it, run `orcanaut org use <org>`.

## Run your first eval

Run these commands from the top folder of a clone of the connected repository, on the default branch, with everything pushed to GitHub. The example skill is `db-migrations`; use the name from your own `SKILL.md`.

Uploading a skill, generating its tasks and running an eval can use credits from your plan.

1. **Upload the skill.** Orcanaut finds the rules in it.

   ```sh
   orcanaut push ./skills/db-migrations --kind skill --wait
   ```

2. **Generate tasks.** A task is a piece of work for the agent that brings up some of the skill's rules. Orcanaut writes them from your repository. `--dry-run` shows the estimated cost and starts nothing.

   ```sh
   orcanaut tasks generate db-migrations --count 3 --dry-run
   orcanaut tasks generate db-migrations --count 3 --wait
   ```

3. **Run the eval.** `--dry-run` shows the estimated cost and starts nothing.

   ```sh
   orcanaut eval db-migrations --dry-run
   orcanaut eval db-migrations --wait
   ```

   The first version of a skill is compared with the agent working without the skill. Later versions are compared with the previous version.

4. **Read the report.**

   ```sh
   orcanaut report db-migrations
   ```

The report gives the [Rules score](https://docs.orcanaut.com/concepts/reports/#the-rules-score): how often the agent kept the skill's rules, and its change from the previous version. With only three tasks the change is rarely proven. [Generate more tasks](https://docs.orcanaut.com/concepts/tasks/#generate-tasks) to know more.

## Use it in CI

Run an eval on every pull request that changes a skill, and see the Rules score before you merge. The score never fails the job. Set `ORCANAUT_ORG`, store an API token as the secret `ORCANAUT_TOKEN` and copy the workflow from the [CI guide](https://docs.orcanaut.com/guides/ci/).

## Documentation

- [First skill eval](https://docs.orcanaut.com/get-started/quickstart/): the steps above in more detail
- [How Orcanaut works](https://docs.orcanaut.com/get-started/introduction/)
- [CLI reference](https://docs.orcanaut.com/reference/cli/)
- [Troubleshooting](https://docs.orcanaut.com/troubleshooting/)
- [Plans and limits](https://docs.orcanaut.com/plans/)
- [Changelog](https://docs.orcanaut.com/changelog/)
- Questions and feedback: [join our Discord](https://discord.gg/kVtfrhUcHF)

## License

[MIT](LICENSE)
