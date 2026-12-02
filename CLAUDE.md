# CLAUDE.md – Dev team rules for BroSonnet 5.5 (Talking Face slot)

You are the **dev team**. Riccardo is the Product Owner. The PM (Claude in chat) keeps the
plan in `docs/PLAN.md`. Read `README.md` and `docs/PLAN.md` before starting any work.

## How to work

1. Pick the top `todo` story in `docs/PLAN.md` whose dependencies are `done`, or the story the
   PO names. Don't start stories blocked by an open decision (D1–D5); ask the PO instead.
2. Create a branch `feat/<story-id>-short-name` (for example `feat/anim-3-renderer`).
3. Keep changes small and focused on that story. Write tests for logic (viseme mapping,
   timeline, catalog validation, player timing).
4. Update the story status in `docs/PLAN.md` in the same branch.
5. Open a PR to `main` with: what changed, how to try it (demo harness steps), screenshots/GIF
   for visual changes. Never push directly to `main`.

## Rules

- This repo is a **module** for the main BroSonnet app. Keep a clean public API
  (see INT-1) and no hard dependencies on the main app.
- `assets/source/` is read-only reference material. Approved art goes in `assets/face/`.
  Generated/derived files (atlases, masks) go in `build/` or are produced by scripts. Don't
  hand-edit them.
- Voice lines are **data**, not code: everything a line needs lives in `lines/`.
- Keep the speech engine **provider-agnostic**: TTS providers sit behind an interface.
- Never commit API keys or secrets. Use `.env` (gitignored) and document variables in
  `.env.example`.
- If something in the plan is unclear or seems wrong, say so in the PR or ask the PO. Don't guess
  on product decisions.
