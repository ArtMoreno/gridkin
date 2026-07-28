<p align="center">
  <img src="public/gridkin-mark.png" width="92" alt="GridKin app icon" />
</p>

<h1 align="center">GridKin</h1>

<p align="center">
  A calm, local-first activity heatmap that lives on your Windows desktop.
</p>

<p align="center">
  <a href="https://github.com/ArtMoreno/gridkin/actions/workflows/ci.yml"><img alt="Build status" src="https://img.shields.io/github/actions/workflow/status/ArtMoreno/gridkin/ci.yml?branch=main&style=flat-square&label=build"></a>
  <a href="LICENSE"><img alt="MIT license" src="https://img.shields.io/badge/license-MIT-54d39b?style=flat-square"></a>
  <a href="https://github.com/ArtMoreno/gridkin/releases/latest"><img alt="Latest release" src="https://img.shields.io/github/v/release/ArtMoreno/gridkin?style=flat-square&color=f4a541"></a>
  <img alt="Windows" src="https://img.shields.io/badge/platform-Windows-397dcc?style=flat-square">
</p>

<p align="center">
  <a href="https://github.com/ArtMoreno/gridkin/releases/latest"><strong>Download for Windows</strong></a>
  ·
  <a href="https://artmoreno.github.io/gridkin/">Website</a>
  ·
  <a href="https://buymeacoffee.com/arturom">Buy me a coffee</a>
</p>

<p align="center">
  <img src="site/assets/gridkin-preview.svg" width="100%" alt="GridKin desktop activity heatmaps" />
</p>

GridKin turns the familiar contribution grid into a private desktop companion for the parts of life that matter away from GitHub: movement, sleep, routines, learning, creative work, or anything else you want to practice consistently.

It is intentionally small, glanceable, and yours. There are no accounts, ads, analytics, or GridKin servers.

## Highlights

- **One year at a glance** — GitHub contributions, physical activity, and custom trackers share a compact heatmap language.
- **Local-first by default** — tracker entries and imported health summaries live in SQLite on your device.
- **Health data without a data warehouse** — import Apple Health exports, CSV, or JSON; connect a personal Strava application.
- **Track almost anything** — boolean, number, duration, and rating inputs with flexible goal rules.
- **Built for the desktop** — always on top, launch at startup, compact mode, and single-instance behavior.
- **Open for extension** — a documented provider contract makes Fitbit, Oura, WHOOP, and Health Connect approachable community additions.

## Install

Download the newest `.exe` setup or `.msi` package from [GitHub Releases](https://github.com/ArtMoreno/gridkin/releases/latest).

> [!NOTE]
> GridKin is not yet code-signed. Windows SmartScreen may show an unknown-publisher warning until release signing is added.

## Health integrations

| Provider | Current support | Data handling |
| --- | --- | --- |
| Apple Health | Local ZIP/XML export import | Parsed entirely on-device |
| Strava | Personal OAuth application and activity sync | Tokens stored in Windows Credential Manager |
| CSV / JSON | Documented universal record format | Imported directly into local SQLite |
| Fitbit / Oura / WHOOP | Community-ready provider contract | Contributions welcome |
| Health Connect | Planned companion-app path | Contributions welcome |

Read the [provider implementation guide](docs/PROVIDERS.md) or inspect the optional [stateless OAuth relay](oauth-relay/).

## Privacy

GridKin stores contribution cache data, activity entries, tracker definitions, tracker entries, and imported fitness summaries locally. Credentials are stored through Windows Credential Manager. GridKin contains no telemetry and does not send your tracker or imported health data to a GridKin service.

The optional OAuth relay only exchanges provider authorization codes and refresh tokens. It has no database and never receives health exports or GridKin records.

Read the public [privacy policy](https://artmoreno.github.io/gridkin/privacy.html).

## Build from source

Prerequisites:

- Windows 10 or newer
- Node.js 20 or newer
- Rust stable
- Tauri's Windows build prerequisites

```powershell
git clone https://github.com/ArtMoreno/gridkin.git
Set-Location gridkin
npm install
npm run check
npm run desktop:dev
```

Create installers:

```powershell
npm run desktop:build
```

Relay development:

```powershell
Set-Location oauth-relay
npm install
npm run typecheck
```

## Make it yours

Use GridKin as-is, fork it into something personal, add a health provider, or rethink an interaction. Start with [CONTRIBUTING.md](CONTRIBUTING.md), browse the [open issues](https://github.com/ArtMoreno/gridkin/issues), or open a discussion with an idea.

Useful contribution areas:

- Fitbit, Oura, WHOOP, and Health Connect adapters
- Accessibility and keyboard navigation
- Data export and backup
- Signed release automation
- System-tray controls
- Localization

## Support

If GridKin makes your day a little more intentional, you can [buy me a coffee](https://buymeacoffee.com/arturom). The app remains free and open source.

## License

[MIT](LICENSE) © 2026 Arturo Moreno
