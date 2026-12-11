# Cadence for Windows (React + Electron)

Desktop YouTube Music & local high-resolution audio player for Windows featuring live YouTube Music streaming, word-synced lyrics (Apple Music / LRCLIB), SponsorBlock auto-skip, 10-band Web Audio equalizer, Pulse Halo visualizer, Kinetic Stage mode, Google Account sign-in, Windows system tray, taskbar controls, and global media keys.

## Prerequisites

- **Node.js 20+** (LTS recommended) on Windows 10 or Windows 11

## 1. Install Dependencies

```bash
npm install
```

## 2. Run in Desktop Development Mode

Starts the live backend + Vite frontend and launches the frameless Windows Electron desktop window:

```bash
npm run electron:dev
```

## 3. Preview the Production Desktop Build Locally

Builds the React UI (`dist/`) and the self-contained Electron main/preload bundle (`dist-electron/`, including the embedded `127.0.0.1` API server) and launches Electron directly:

```bash
npm run electron:start
```

## 4. Package Desktop Installers Locally

Builds both the NSIS Windows installer (`Cadence-Setup-1.0.0-x64.exe`, which detects existing Cadence installs and updates them directly in-place) and a standalone portable executable (`Cadence-Portable-1.0.0-x64.exe`) inside `release/`:

```bash
npm run dist:win
```

To build only the unpacked Windows app folder without creating an installer (faster for local testing):

```bash
npm run pack:win
```

macOS and Linux packaging targets are also available (`npm run dist:mac`, `npm run dist:linux`).

## 5. GitHub Actions CI & Automatic Releases

Pushing to `main`/`master` or pushing a version tag (e.g. `git tag v1.0.1 && git push origin v1.0.1`) runs `.github/workflows/ci-release.yml` on `windows-latest`:

1. Runs TypeScript checks (`npm run lint`), unit tests (`npm test`), production build (`npm run build`), Electron compilation (`npm run electron:compile`), and embedded server verification (`npm run test:server`).
2. Builds the Windows NSIS Installer (`Cadence-Setup-*-x64.exe`) and Portable `.exe`.
3. Runs the installer on Windows to verify both a clean install and a second-run direct in-place upgrade that preserves user data.
4. Publishes a GitHub Release automatically only when every check passes.

## Architecture Notes

- **Self-Contained Packaged Server**: In packaged builds, `electron/main.ts` automatically starts the bundled Express API server strictly on `127.0.0.1` (ephemeral free port) so YouTube Music, synced lyrics, SponsorBlock, Google Sign-In, and YouTube IFrame audio playback work immediately with a single double-click—no external server required.
- **In-Place Windows Installer Updates**: `electron-builder.yml` and `build/installer.nsh` use a fixed Windows application GUID so re-running a newer `Cadence-Setup-*.exe` detects your installed copy, closes any running instance, upgrades directly in-place, and preserves your playlists, settings, and sign-in state.
- **Native Google Sign-In**: Clicking **Sign in** inside Electron opens Google's official login flow directly in a secure Electron modal window and connects your YouTube Music account and library.
- **Local Audio Playback**: Local `.mp3`, `.flac`, `.wav`, `.ogg`, and `.m4a` folders selected via the folder picker stream through a sandboxed custom `cadence-audio://` protocol into the 10-band Web Audio equalizer and 32-band FFT visualizer.
