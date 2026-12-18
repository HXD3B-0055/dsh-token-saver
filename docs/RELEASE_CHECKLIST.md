# Release checklist

This checklist takes the prepared `token-saver` package to GitHub and npm as **`@hxd3b_23600055/dsh-token-saver@2.0.0`**. Commands are for the maintainer, run from the package directory on the release branch.

> **State of this working copy.** The repository is public at `https://github.com/shichenan23600055-pixel/dsh-token-saver`; `main`, tag `v2.0.0` and the GitHub Release are published, and CI runs on GitHub Actions. npm login succeeded for account `hxd3b_23600055`. npm rejected the unscoped name `dsh-token-saver` as too similar to an existing package (`dsh-tokensaver`), so the package is now scoped as `@hxd3b_23600055/dsh-token-saver`; publish with browser/security-key 2FA (`npm publish --access public`). CI is read-only verification (`.github/workflows/ci.yml`, `permissions: contents: read`); there is no publish workflow or repository secret.

## 0. Decide release identity and ownership

- Package: `@hxd3b_23600055/dsh-token-saver`, scoped to the publisher account; version `2.0.0`; license MIT, copyright `2026 dsh-token-saver contributors`; author `dsh-token-saver contributors`.
- Compatibility: Node.js `>=20`; DSH `^0.3.0-rc.4` (verified against the installed `0.3.0-rc.4` during development, not against every later DSH release).
- GitHub owner/repository: `shichenan23600055-pixel/dsh-token-saver`; `package.json` points `repository`, `homepage` and `bugs` there.
- npm publisher: `hxd3b_23600055`. The unscoped name `dsh-token-saver` was rejected by npm as too similar to the existing `dsh-tokensaver`; publish under the owner's scope with public access and complete the browser/security-key 2FA prompt.

Values such as `<OWNER>`, `<REPO>`, `<profile>`, and the process placeholders below are instructions to fill in, not URLs to publish unresolved.

## 1. Review the frozen release inputs

- [ ] Host and client are frozen for 2.0.0. The verified host in this workspace was `index.js` with SHA-256 `8998381bb66a56e539377571fb69301eaeb5746a88ff664d3c01e5e16319a930`; run `sha256sum index.js` (or `Get-FileHash index.js -Algorithm SHA256` on Windows) and compare before proceeding. If anything changed, rerun the real-runtime checks before claiming they still apply.
- [ ] `package.json` has `version: "2.0.0"`, `engines.node: ">=20"`, `engines.dsh: "^0.3.0-rc.4"`, `license: "MIT"`, `author: "dsh-token-saver contributors"`, no runtime dependencies, and final `exports`/`dsh` metadata. Review its `files` array in the actual manifest, not only this document.
- [ ] Maintainer has filled the **real** `repository`, `homepage`, and `bugs` values in `package.json` (or deliberately omitted optional ones). Do not guess an owner or repository URL. Add the same real URLs to release notes or badge links only when they exist.
- [ ] `dsh-token-saver` is installed or linked only as intended during development; no profile configuration, personal stats file, or machine-specific path is part of the package.
- [ ] Runtime files, `cordis.patch.yml`, `icon.svg`, `locale`, READMEs, license, changelog, docs, community files, and preview assets are in the intended npm file list. `.github`, tests, `.gitignore`, and editor configuration may be repository-only. Packed contents are ultimately determined by `package.json`, not by this checklist.
- [ ] Both locale files and bundle metadata describe the final v2 plugin: progressive tool groups, result compaction/dedupe, bilingual dashboard, and only implemented `token_saver` actions. Update `package.json` description/keywords or locale copy through normal review if the shipped capability differs.

### Evidence gates

- [ ] **Real runtime:** final host tests pass through DSH's supported `agent/pre-step` storage API (`compaction/prune` plus replacement `tool/result`) and real process-level request inspection confirms the outgoing payload changed. The old `llm/stream` attempt was a no-op and must not return or be cited as effective.
- [ ] **Savings wording:** every number attributed to v2 is scoped to the final recorded run. The current evidence is one short synthetic A/B scenario with a local mock provider and three main requests: raw request bodies **176,262 → 121,221 bytes (−55,041, −31.23%)**, tools offered **24 → 12**, with static tools/system accounting for most of the reduction and result compaction appearing only in the third request. It is not a provider bill, tokenizer count, general average, or answer-quality study. Dedupe was covered by unit tests, not that E2E. Do not promote the withdrawn v1 percentages or dashboard sample figures to benchmarks.
- [ ] **Privacy:** [PRIVACY.md](PRIVACY.md) matches final source for fields, defaults, retention limits (40 sessions × 32 history rows), the stats endpoint (`auth: 'required'`, same origin), export, deletion, and backups. Raw text blocks are process memory; full result text is not stored in the stats file. The plugin does not rewrite append-only originals. Check the exact wording before making any stronger backup or recovery claim.
- [ ] **Screenshot provenance:** `assets/dashboard.png` is the final v2 accounting UI preview captured from local data. Its aggregate framing demonstrates the real v2 counters, but request rows/figures in the published preview are synthetic illustrative examples, not measured savings. Both READMEs state this. Recheck for personal labels or paths if the image is replaced.
- [ ] Rerun all checks below after any source, manifest, docs, or asset edit. Do not edit the runtime during a docs-only freeze.

## 2. Initialize Git and publish to GitHub

These commands have **not** been run by the assistant. Initialize only when ready; the workspace is not assumed to already be a Git repository.

```sh
# From the package directory, after reviewing the tree.
git init -b main
git status --short
git add .
# Review exactly what will be committed, including new docs/.github/assets.
git diff --cached --stat
# Optional: inspect for machine-specific files or secrets before committing.
git diff --cached --check
git commit -m "release: dsh-token-saver 2.0.0"
```

Before pushing, verify that no `token-saver-stats.json`, export, real session log, API token, `.env`, tarball, temporary screenshot/user path, or unrelated profile file is staged. The preview delivered here is a checked PNG, not a live dashboard dump.

Create an empty GitHub repository under the chosen owner (do not add generated README/license/gitignore), then:

```sh
git remote add origin https://github.com/<OWNER>/<REPO>.git
# Or use the SSH remote you configured: git@github.com:<OWNER>/<REPO>.git
git push -u origin main
```

Finish repository settings:

- [ ] **Description:** `Local-first, zero-dependency token-saving plugin for DeepSeek Harness — reversible result compaction, dedupe and a bilingual dashboard.`
- [ ] **Topics:** `deepseek-harness`, `dsh`, `dsh-plugin`, `token-saver`, `context-management`, `llm`, `developer-tools`, `local-first`, `privacy`, `nodejs`. Adjust only to match what is actually shipped.
- [ ] Enable Issues and confirm the issue forms render. `.github/ISSUE_TEMPLATE/config.yml` intentionally disables blank issues in favor of the forms.
- [ ] Enable GitHub private vulnerability reporting for Security advisories, matching [SECURITY.md](../SECURITY.md). Add a private conduct-reporting contact (for example a maintainer-only email or private contact route) and update [CODE_OF_CONDUCT.md](../CODE_OF_CONDUCT.md) with the real method before inviting contributions; do not invent an address.
- [ ] Optionally enable Discussions/Wiki only if you will maintain them; neither is required by the docs.
- [ ] Confirm the README preview at `assets/dashboard.png`, relative docs/community links, Mermaid diagrams, and static badges render correctly on GitHub. Badges are static shields with no guessed repository owner.
- [ ] Add the real `repository`, `homepage` (usually the GitHub URL), and `bugs` (usually the GitHub issues URL) to `package.json` before publishing to npm, then commit through normal review.

### Metadata cleanup before tagging

1. Search the package for owner/repository placeholders or accidental local paths, excluding generated/dependency directories. On bash:

   ```sh
   grep -RInE "OWNER|YOUR_ORG|<maintainer-email>|<repo-url>|REPLACE_ME" . --exclude-dir=.git --exclude-dir=node_modules --exclude=package-lock.json
   ```

   The intentional placeholders in this release checklist are maintainer instructions and may stay in the source repository. Do not publish a README or manifest containing unresolved owner URLs.

2. `CHANGELOG.md` uses relative/internal repository links and no invented GitHub links. If you add absolute release-tag links after choosing a URL, replace every affected entry consistently. Issue templates and the code of conduct need no fabricated URLs.
3. Commit metadata/doc fixes for review; do not rewrite unrelated source.

## 3. Local verification

Prerequisites: Node.js 20, 22, or 24 and npm. There are **no runtime or development npm dependencies to install** for the tests. A usable `pnpm` is additionally required by DSH's plugin manager for installation testing; install it from your normal package manager if needed. On Windows, if `pnpm` is not on PATH, install it globally with npm or enable Corepack where available, then reopen the terminal. No globally installed tooling belongs in the repository.

```sh
node --version
npm --version
npm test
npm run test:docs
npm run check:pack
node .github/scripts/verify-pack.mjs
```

`npm test` runs `node --test test.mjs test-client.mjs`; at the verified freeze it reported all 16 host groups passing (Node reports 13 tests) and all 12 client checks passing. `npm run test:docs` checks relative documentation links/anchors. `npm run check:pack` shows the npm dry-run listing. The pack verifier reads `pack-dry-run.json` when given that path: to reproduce the CI check in Git Bash/WSL, run the following, or run the workflow command in a POSIX shell. On PowerShell ensure the JSON file is UTF-8 without a BOM before passing it.

```sh
npm pack --dry-run --json > pack-dry-run.json
node .github/scripts/verify-pack.mjs pack-dry-run.json
rm pack-dry-run.json
```

Confirm the list includes at least `package.json`, `README.md`, `README.zh-CN.md`, `LICENSE`, `CHANGELOG.md`, `CONTRIBUTING.md`, `SECURITY.md`, `CODE_OF_CONDUCT.md`, `docs/ARCHITECTURE.md`, `docs/PRIVACY.md`, `assets/dashboard.png`, `index.js`, `client.js`, `cordis.patch.yml`, `icon.svg`, `locale/en.json`, and `locale/zh.json`; adjust the manifest/verifier together if final layout changes. To inspect the actual tarball before publishing:

```sh
npm pack
tar -tzf dsh-token-saver-2.0.0.tgz
rm dsh-token-saver-2.0.0.tgz
```

A local pass on one OS is not a substitute for the GitHub matrix. After pushing, wait for Ubuntu/Windows/macOS × Node 20/22/24 jobs to pass on the exact release commit. The workflow is queued/running on GitHub Actions for the release commit; record the final run URL and conclusion before announcing npm availability.

## 4. Verify npm identity and contents

```sh
npm config get registry
npm whoami
npm view @hxd3b_23600055/dsh-token-saver name version
npm view @hxd3b_23600055/dsh-token-saver versions --json
```

- Log in interactively with `npm login` if needed. Never put a publish token in a repository file. Use the intended public npm registry.
- If no package is published yet, `npm view @hxd3b_23600055/dsh-token-saver` returns `E404`/not found; that is expected. If an unexpected package exists under this scope, stop and investigate before publishing.
- Recheck the package name and `latest` tag immediately before publishing. Never reuse an already published version.
- The dry-run list describes filenames, not contents. Inspect generated docs/assets and the final tarball for accidental personal data, credentials, or machine paths before upload.

## 5. Publish to npm

Only after tests are green on the release commit, metadata is final, and the working tree is clean:

```sh
npm publish --access public
```

For a scoped package `--access public` is required. npm now requires browser/security-key 2FA for publishing; the CLI redacts the web-auth URL in non-TTY shells, so run in a terminal or pseudo-terminal and keep the process alive until the browser verification completes. Never commit a token. Do not disable lifecycle protections or blindly use `--ignore-scripts`; inspect the manifest instead. Publishing is a manual maintainer decision: there is no configured automation.

Verify from a clean environment:

```sh
npm view @hxd3b_23600055/dsh-token-saver version dist-tags dist.tarball
npm view @hxd3b_23600055/dsh-token-saver@2.0.0 name version license engines dependencies
```

Expected: `2.0.0` on `latest`, MIT, Node `>=20`, DSH `^0.3.0-rc.4`, and no dependencies. If metadata is wrong, fix forward in a patch release. Do not overwrite a published version or publish a different build over it.

## 6. Tag and create the GitHub release

Tag the exact commit whose contents match the published tarball, then push the tag:

```sh
git tag -a v2.0.0 -m "dsh-token-saver 2.0.0"
git push origin v2.0.0
```

Use signed tags (`-s`) instead if that is your repository policy. On GitHub, create release `v2.0.0` titled `dsh-token-saver 2.0.0` and paste the `[2.0.0]` section of [CHANGELOG.md](../CHANGELOG.md), or link to it. Keep the measurement caveats with the scoped v2 result. Do not call v1 replay estimates or the illustrative screenshot a benchmark. If the actual release date differs from `2026-12-19`, update the changelog date before tagging.

If the npm publish fails after a tag exists, fix the problem and use a new patch version/tag; never move a public tag silently.

## 7. Installation smoke test on a fresh DSH profile

This is the final release gate for announcing that the published artifact installs. Use a disposable profile, not your daily driver.

1. Create a clean profile with no Token Saver bundle/row and no Token Saver statistics file. Back up anything you touch outside disposable profiles.
2. Install the **published package by name** from DSH **Plugins → Add plugin** (spec `@hxd3b_23600055/dsh-token-saver`), or the CLI equivalent `dsh plugin --profile <profile> add @hxd3b_23600055/dsh-token-saver`. DSH handles dependency resolution and bundle selection; `pnpm` must be available. If DSH reports that a client plugin restart is required, restart the client. If installed but not enabled, enable the bundle/row in Plugins.
3. Check that the plugin row/details show the intended localized title, description and icon, with no metadata diagnostic. Check English and Simplified Chinese where DSH exposes both. A local checkout can also be tested with the absolute path to `token-saver` through the UI or `dsh plugin --profile <profile> add "<absolute path>"`; remember that linked directories do not honor npm's `files` list, so also validate the published tarball path above.
4. In a fresh session, confirm the bundled behavior:
   - `token_saver` is callable; `status`/`list` report real state and `load` makes chosen hidden groups available on a following request. Tools were only hidden from the model's offer, not uninstalled.
   - Optional groups start hidden when `hideToolGroups` is enabled; unknown/core tools are not accidentally hidden. MCP server grouping follows `groupMcpServers`.
   - **Current real user turn and later messages:** tool arguments/reasoning are untouched and dedupe does not run. Older long tool results in that current turn may compact using `current` thresholds, **except the newest tool result, which stays raw**. Do not describe the whole current turn as uncompacted.
   - **Completed history:** tool results compact using `recent`/`old` thresholds. Dedupe only runs when `dedupeResults !== false`, at least two real user messages exist, and the message index is strictly before `prevHuman` (the real user message immediately before the latest one). Thus the most recently completed turn can be compacted by size but is **not** deduplicated; older eligible turns can be. A third real user message is normally needed before an older turn becomes eligible for dedupe.
   - Under defaults, compacted/deduped results carry a ref and `token_saver recall` returns the stored original text block in bounded slices. Unknown refs are not counted as savings. Error results, non-text blocks, `token_saver` arguments/results, and already marked text are not rewritten. Tool arguments, reasoning and assistant text are never compressed in v2.
   - `compactResults: false` disables normalisation, JSON minification and head/tail result compaction. Older eligible duplicates are folded only when their raw strings match exactly. `dedupeResults: false` independently disables dedupe while compaction can remain enabled.
   - Disabling the plugin or setting `enabled: false` stops future optimization/accounting and releases tool restrictions. Replacements already appended to the session surface remain part of that session's record; verify that distinction rather than claiming earlier edits magically vanish.
   - The full-width **省Token / Token Saver** panel renders English/Chinese, refreshes about every four seconds, searches sessions, exports JSON locally, and reports three savings categories (tool exposure, long results, dedupe). Dedupe is a subset, not a fourth additive bucket. Estimated tokens use four characters per token and are not a bill.
   - `/token-saver/stats` requires DSH authentication and only serves the same-origin dashboard; it returns counters/metadata, not raw recall text.
   - With `$DSH_HOME` set, the statistics file is `$DSH_HOME/token-saver-stats.json`; otherwise it is `~/.dsh/token-saver-stats.json` (`%USERPROFILE%\.dsh\token-saver-stats.json` on Windows). Check its fields against [PRIVACY.md](PRIVACY.md) and confirm the documented deletion steps remove only Token Saver artifacts. Old schema 1 data is quarantined and not mixed into real v2 totals.
5. Test on at least one clean published install on Windows, macOS or Linux as available for your release; the author verified the frozen host in a local real DSH process on Windows, while CI tests are platform matrix checks, not a claim that every OS was manually smoke-tested.
6. Record OS, DSH version, Node version, install method, outputs and warnings in the release notes or issue. Clean up only the disposable profile and Token Saver artifacts you created.

If the published install fails, do not overwrite the version. Deprecate/withdraw if necessary, document the impact, fix forward as `2.0.1` (or the next free version), update the changelog, and repeat the gates.

## 8. Post-release updates

- [ ] Update [CHANGELOG.md](../CHANGELOG.md) with the actual release date, any post-freeze fixes and a new `Unreleased` section only when real changes exist. Do not replace the scoped v2 evidence with a headline general savings rate.
- [ ] Optionally add a “Latest release” or release badge only using the real repository URL. Existing README badges stay static and show compatibility metadata, not build status until CI actually exists remotely.
- [ ] File follow-up issues for anything deliberately out of scope: broader tokenizer/provider measurements, real-model recall behavior, additional clients/providers, or packaging automation. No release/publish workflow ships today; adding provenance/automation requires separate review.
- [ ] Refresh screenshots only with sanitized real previews or clearly labeled synthetic illustrations; keep README captions and PRIVACY.md consistent.

## Rollback and incident notes

- **Bad docs or metadata only:** publish a patch version. npm metadata cannot be edited in place for an existing version; do not overwrite tarballs.
- **Broken runtime:** disable the plugin or row to stop future changes, release restrictions and restore normal tool exposure. Already appended replacements remain in that session log; starting a fresh session avoids them. Shipped settings are defaults; verify behavior on the frozen implementation and fix forward.
- **Accidental private data in a commit:** if local only, stop and scrub with a reviewed tool before pushing; rotate any exposed credentials. If already pushed/published, treat secrets as exposed and rotate/remove at the source; deleting one latest commit is insufficient.
- **npm unpublish:** allowed only within npm's policy window and for strong reasons. Prefer `npm deprecate @hxd3b_23600055/dsh-token-saver@2.0.0 "Use <fixed-version>"` and a patch release. Deleting local stats or logs is separate from unpublishing and follows [PRIVACY.md](PRIVACY.md).
