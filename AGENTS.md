# Agent Guidelines

Bundle-specific rules for `@miorin/dsh-archived-session-viewer`, supplementing the enclosing workspace `AGENTS.md`,
`AGENTS.local.md`, `plugins/AGENTS.md`, and `.agents/skills/`.

## Scope

This viewer is read-only. Keep the plugin row and the optional Client service stable,
and coordinate changes to the service with `dsh-session-mention` and `dsh-workspace-switcher`.

## Documentation and locales

- Read [DESIGN.md](DESIGN.md) before changing product behavior, and index implementation notes
  and verification records in [docs/README.md](docs/README.md).
- Screenshots are defined in `scripts/shots.mts`; refresh them with `npx @miorin/dsh-plugin-shots --write`.
