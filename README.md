# BroSonnet 5.5 – Talking Face feature slot

BroSonnet 5.5 is the AI that takes over from a colleague who is leaving. This repo is **one
feature slot** of that app: the animated face (based on `assets/source/bromita.png`) and the
speech engine that makes the mouth move in sync with pre-made voice lines.

When it's ready, the module is plugged into the main BroSonnet repo. The main app decides
*which* line to say (triggered by actions inside the app). This module decides *how* it is
said and shown.

## Scope

In scope:
- Upscaled, animation-ready face assets (base frame, mouth shapes, blink)
- Talking-face renderer: idle, blink, lip sync driven by audio/phoneme timing
- Speech engine: play a line by ID → audio + synced mouth animation + subtitle text
- A line catalog format (`lines/`), so lines can be added later without code changes
- A custom voice for BroSonnet once the text lines are defined
- A small demo/test harness to try lines in isolation
- A clean integration API for the main app

Out of scope (handled in the main repo):
- Deciding when to speak (app actions → line IDs)
- The final wording of the lines (defined later together with the core app)

## Team

| Role | Who | Responsibility |
|---|---|---|
| Product Owner | Riccardo | Vision, priorities, acceptance, final say |
| Project Manager | Claude (chat) | Planning, backlog, specs, prompts, coordination |
| Dev team | Claude Code | Implementation, tests, PRs; follows `CLAUDE.md` |
| Graphic design | Adobe Firefly (Nano Banana Pro) | Face assets; prompts in `docs/art/` |

## Where things are

- `docs/PLAN.md` – roadmap, backlog, open decisions
- `docs/art/firefly-prompts.md` – prompts and settings for the face assets
- `assets/source/` – original reference material (do not modify)
- `assets/face/` – approved, animation-ready face frames
- `CLAUDE.md` – working rules for Claude Code
