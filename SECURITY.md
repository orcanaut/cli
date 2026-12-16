# Security policy

## Reporting a vulnerability

Please do **not** open a public issue for a security problem.

Report it privately through GitHub:
[Security → Report a vulnerability](https://github.com/orcanaut/cli/security/advisories/new)
on this repository. Include what you found, how to reproduce it and the impact you expect.

We will acknowledge the report within 5 working days, keep you updated while we work on a fix,
and credit you in the advisory unless you prefer otherwise.

## Scope

Of special interest:

- secrets (API keys, build secrets, `.orcanaut/.env`) reaching the agent, the sandbox image,
  logs or reports;
- an agent influencing its own verification (the captured diff or the test result);
- code from the tested repository running outside the sandbox.

## Supported versions

Until 1.0, only the latest release gets security fixes.
