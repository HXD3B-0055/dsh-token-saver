## Summary

<!-- What problem does this solve, and what changes for users? Link related issues. -->

## Type of change

- [ ] Bug fix
- [ ] Feature
- [ ] Documentation or repository metadata
- [ ] Tests or CI
- [ ] Refactor with no intended behavior change

## How was this tested?

<!-- List exact commands and results. Include OS, Node.js version, and DSH version. -->

- Environment: OS / Node.js / DSH
- Commands:
  - `node --test test.mjs test-client.mjs`
  - `npm pack --dry-run`
- Not verified (for example, a platform or UI theme you could not check):

## Checklist

- [ ] I read `CONTRIBUTING.md` and `docs/ARCHITECTURE.md`.
- [ ] The change stays zero-dependency, local-first, and adds no network calls, telemetry, or uploads.
- [ ] Request-rewriting safety boundaries are preserved (system/user/assistant text and session logs are not modified; error results, non-text blocks, and `token_saver` calls/results stay intact; DeepSeek tool-call reasoning is kept; tool arguments remain valid JSON).
- [ ] Tests were added or updated for behavior changes, and the full host + client suite passes.
- [ ] Configuration keys, tool actions, stats fields, storage schema, or UI behavior changes are documented in both READMEs and `docs/ARCHITECTURE.md` / `docs/PRIVACY.md` where applicable.
- [ ] `CHANGELOG.md` has an entry for user-visible changes.
- [ ] Screenshots and logs contain no secrets, usernames, absolute paths, or private session content.
- [ ] I did not bump the version, publish a package, or push a release tag unless asked by a maintainer.
