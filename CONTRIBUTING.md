# Contributing to GridKin

Thanks for helping make GridKin better. Small fixes, provider adapters, design refinements, documentation, and thoughtful experiments are all welcome.

## Before you begin

- Search existing issues before opening a new one.
- Keep health data local unless a feature explicitly requires a provider API.
- Never include access tokens, health exports, local databases, or personal screenshots in an issue or pull request.
- For larger product changes, open an issue first so the approach can be discussed.

## Local development

You need Node.js 20+, Rust stable, and the standard Tauri 2 prerequisites for Windows.

```powershell
npm install
npm run desktop:dev
```

Before submitting:

```powershell
npm run check
Set-Location src-tauri
cargo check
```

If you changed the OAuth relay:

```powershell
Set-Location oauth-relay
npm install
npm run typecheck
```

## Pull requests

Keep each pull request focused. Explain:

- what changed;
- why the change is useful;
- how it was tested;
- whether it affects privacy, stored data, migrations, or provider credentials.

UI changes should include a clean screenshot that contains no personal data.

## Adding a provider

Read [docs/PROVIDERS.md](docs/PROVIDERS.md) before starting. Provider implementations must normalize records into GridKin's local schema, remain idempotent when synced repeatedly, and clearly document credential and data handling.

By contributing, you agree that your contribution is licensed under the MIT License.
