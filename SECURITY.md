# Security Policy

## Supported versions

Token Saver is maintained on the latest major release line.

| Version | Supported |
| --- | --- |
| 2.x (currently 2.0.0) | Yes |
| < 2.0.0 (pre-release local builds) | No |

## Reporting a vulnerability

Please do not disclose security problems in a public issue, discussion, or pull
request. Once the repository is published on GitHub, use **Security → Report a
vulnerability** (GitHub private vulnerability reporting) to contact the
maintainers privately.

Include:

- the Token Saver version, DSH version, operating system, and Node.js version;
- a concise description of the issue and its impact;
- minimal reproduction steps or a proof of concept;
- relevant logs or request excerpts with **secrets and personal data removed**.

Never send API keys, access tokens, private conversation content, or raw session
logs. If a credential may have been exposed, revoke it first.

The maintainers will review the report, ask for clarification if needed, and
coordinate disclosure and a fix with you. Response times are best effort; this
is a volunteer-run open-source project.

## Scope

In scope:

- bypassing authentication or authorization on `/token-saver/stats`;
- reading or writing files outside the documented local statistics store;
- unintended network access, telemetry, or exfiltration of prompts, tool output,
  or statistics;
- a bug that causes secrets or session content to be persisted where the
  privacy documentation says they are not;
- a compaction, recall, or tool-visibility bug that corrupts a tool result,
  makes an error result or `token_saver` output disappear, or changes the
  semantics of a model request outside the documented boundaries;
- a reference that returns text from a different result or exposes data from a
  different session.

Out of scope:

- vulnerabilities in DeepSeek Harness itself or a model provider — report those
  to the respective upstream project or vendor;
- differences between the 4-characters-per-token estimate and a provider bill;
- an attacker who already controls the local machine, the DSH process, or the
  user's profile directory;
- social engineering, denial of service, or automated scanner output without a
  reproducible impact.

See [docs/PRIVACY.md](docs/PRIVACY.md) for what Token Saver stores and what it
never sends.
