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

## 4. Package Windows Installer (`.exe`) & Portable App

Builds both the NSIS Windows installer (`Cadence-Setup-1.0.0-x64.exe`, `arm64`) and a standalone portable executable (`Cadence-Portable-1.0.0-x64.exe`) inside the `release/` folder:

```bash
npm run dist:win
```

To build only the unpacked Windows app folder without creating an installer (faster for local testing):

```bash
npm run pack:win
```

## Architecture Notes

- **Self-Contained Packaged Server**: In packaged `.exe` builds, `electron/main.ts` automatically starts the bundled Express API server strictly on `127.0.0.1` (ephemeral free port) so YouTube Music, synced lyrics, SponsorBlock, Google Sign-In, and YouTube IFrame audio playback work immediately with a single double-click—no external server required.
- **Native Google Sign-In**: Clicking **Sign in** inside Electron opens Google's official login flow directly in a secure Electron modal window and connects your YouTube Music account and library.
- **Local Windows Audio**: Local `.mp3`, `.flac`, `.wav`, `.ogg`, and `.m4a` folders selected via the Windows folder picker stream through a sandboxed custom `cadence-audio://` protocol into the 10-band Web Audio equalizer and 32-band FFT visualizer.
