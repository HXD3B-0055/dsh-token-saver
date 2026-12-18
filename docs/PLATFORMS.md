# Platform support (Windows, macOS, Linux)

Token Saver ships as **one npm package for all three operating systems**. It is pure ES modules with no native addons, build step, runtime dependencies, or OS-specific shell commands. There are deliberately no separate `win32` / `darwin` / `linux` source forks: one source of truth keeps the fixes, tests and token-saving behavior identical everywhere.

## Support matrix

| | Windows 10/11 | macOS 12+ | Linux (desktop app or headless web UI) |
| --- | --- | --- | --- |
| Architectures | x64, arm64 | Intel, Apple Silicon | x64, arm64 |
| Node.js | >= 20 | >= 20 | >= 20 |
| DeepSeek Harness | `^0.3.0-rc.4` | `^0.3.0-rc.4` | `^0.3.0-rc.4` |
| Host requirement | DSH desktop or CLI + pnpm for CLI installs | same | same; a headless server needs the DSH web UI reachable in a browser for the dashboard |
| State location | `%USERPROFILE%\.dsh` or `DSH_HOME` | `~/.dsh` or `DSH_HOME` | `~/.dsh` or `DSH_HOME` |
| Statistics file | `<DSH_HOME>/token-saver-stats.json` | same | same |
| Package | identical `@hxd3b_23600055/dsh-token-saver` tarball | same | same |

The plugin resolves the state directory with `DSH_HOME` when set, otherwise `os.homedir() + '.dsh'`, and uses Node path APIs throughout. The browser dashboard receives all data from the local DSH web route and does not read files directly.

## Install per platform

Use **Plugins → Add plugin** from DSH where available, then enable the Token Saver bundle and restart DSH if prompted. The CLI form is the same on every OS after `pnpm` is available to DSH (`corepack enable` or `npm install -g pnpm`):

```sh
dsh plugin --profile <profile> add @hxd3b_23600055/dsh-token-saver
```

For a local checkout, use a quoted absolute path:

```powershell
# Windows PowerShell
dsh plugin --profile desktop add "D:\path\to\token-saver"
```

```sh
# macOS / Linux (bash or zsh)
dsh plugin --profile desktop add "/path/to/token-saver"
```

Published npm and GitHub specs become usable once the maintainer completes `docs/RELEASE_CHECKLIST.md`; none of the platform paths require a different package build.

## Test coverage and release evidence

- Local frozen-tree validation ran on **Windows**: `node --test test.mjs test-client.mjs` passed (host suite and 12 client tests; 13 Node test entries), docs link check passed, and `npm pack --dry-run` contains the expected 18 files.
- The real isolated headless-DSH end-to-end run (final `index.js` SHA-256 `8998381b…`) also ran on **Windows**. In its single synthetic short scenario, three main request bodies went from 176,262 to 121,221 bytes (−31.23%) and tools per request from 24 to 12. This is one narrow measurement, not a cross-platform average or a provider bill.
- `.github/workflows/ci.yml` runs the host/client tests, docs verification and package manifest check on `ubuntu-latest`, `windows-latest` and `macos-latest` with Node 20, 22 and 24. That workflow is verification-only (`contents: read`) and has **not yet been executed on GitHub**; do not describe macOS/Linux as runtime-certified until the matrix is green.

## What “different versions” means here

There are two usage modes, not two codebases:

1. **Desktop mode (Windows, macOS, Linux):** DSH desktop with the sidebar dashboard and client plugin hot-loading after restart.
2. **Headless/server mode (Linux servers, containers, remote Macs/Windows boxes):** install the same package into a DSH profile, use `token_saver` and the filesystem/statistics APIs normally, and open the DSH web GUI to view the dashboard. No display server is required by the plugin itself.

If OS-specific installers are ever needed, generate them from this single package (for example, a wrapper that runs the DSH CLI); do not fork the host or client code, because doing so would create three copies of the session-replacement and security fixes.
