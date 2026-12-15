@AGENTS.md

# Claude Code notes

Project rules live in [AGENTS.md](AGENTS.md) (imported above). Add Claude-specific guidance here; keep shared rules in AGENTS.md so other agents see them too.

## Environment

- Windows 11, PowerShell 5.1: no `&&` / `||`; chain with `;` and check `$?`.
- Branches: work on `dev`; PRs target `main`.
- Frontend: `core/frontend`. Backend: `core/backend`. Never edit `node_modules`.

## Where to look

- Domain language: [CONTEXT.md](CONTEXT.md) and `docs/adr/`.
- Status and open items: [docs/PROJECT_STATUS.md](docs/PROJECT_STATUS.md).
- Issues and specs: GitHub Issues (see `docs/agents/issue-tracker.md`).

## Working agreements

- Docs are drafts; do not treat a planned feature as an approved decision.
- Record settled decisions in the relevant doc or ADR; leave unresolved ones marked **Open**.
- Use shadcn/ui components and theme tokens; no bespoke control styles or hard-coded colours.
- Images are personal data: keep handling in the browser unless the user chooses otherwise.
- Never commit secrets or real credentials.
- Run the checks in `docs/CODING.md` after a change and report what ran.

## Commands

<!-- Add verified build, test and lint commands here (see docs/CODING.md). -->

## Gotchas

<!-- Add pitfalls as we discover them. -->
