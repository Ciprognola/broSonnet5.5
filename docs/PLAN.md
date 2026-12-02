# BroSonnet 5.5 – Talking Face: Plan

PM: Claude · PO: Riccardo · Last update: 2026-12-02

## Approach (proposed, needs PO confirmation: D2)

A **2D viseme-based talking face**: one high-res base portrait, plus a small set of mouth
shapes (visemes) and a blink frame. At runtime the renderer shows the base portrait and swaps
or blends only the mouth region according to a timeline of visemes. Idle blinking and subtle
breathing keep it alive between lines.

Why this approach and not a neural talking-head model (Wav2Lip, SadTalker, LivePortrait…):
- Lightweight and real-time, so no GPU or heavy model needs to ship inside the main app
- Deterministic, so the same line always looks the same (easy to test)
- Works for any future line: once a line has audio, we derive its viseme timing automatically
- Firefly can produce all the needed assets

A neural pre-render per line remains a fallback if the sprite look isn't convincing (see D3).

**Pluggable mouth drivers.** The renderer drives the face from viseme *IDs*. How a viseme is
drawn is up to a "mouth driver":
1. **Mesh-warp driver** (built first): deforms the single base portrait with a WebGL mesh
   (jaw open, lip spread/round) and draws a procedural mouth interior. Needs no extra art, so
   the face can talk before ART-2 is done.
2. **Sprite driver** (after ART-2): cross-fades the aligned Firefly viseme images in the mouth
   region.
The PO compares both in the demo and picks one (or a hybrid).

**Tech (D1 resolved):** the main app is an HTML app. This module is TypeScript + Vite and renders
into a `<canvas>` (WebGL2, with a Canvas2D fallback). It ships as an ES module with a small
API and no framework dependency.

Speech pipeline per line:
`line text` → TTS with custom voice → `audio` + `phoneme timings` → `viseme timeline` → stored
in the line catalog → at runtime: play audio + drive the mouth from the timeline.

## Milestones

| # | Milestone | Done when |
|---|---|---|
| M0 | Kick-off | Repo, plan, Firefly prompts in place ✅ |
| M1 | Face assets | Base portrait + 8 visemes + blink approved by PO, aligned in `assets/face/` |
| M2 | Renderer prototype | Demo page shows the face idling, blinking and mouthing a hard-coded viseme sequence ✅ |
| M3 | Speech engine | `speak(lineId)` plays a placeholder-voice line with synced mouth and subtitle |
| M4 | Custom voice | BroSonnet voice chosen/built; all defined lines generated with it |
| M5 | Integration | Module packaged with a documented API and merged into the main repo |

## Backlog

Sprint M2 (2026-12-02, branch `feat/m2-talking-face`) is `done`: the PO accepted it and PR #1
was merged on 2026-12-02. Fine-tuning (teeth, closed eyes, weak visemes, sync) comes later.

Status: `todo` · `doing` · `review` · `done`. The dev team picks the top `todo` story whose
dependencies are done.

### Epic ART – Face assets (Firefly + PO)
| ID | Story | Owner | Status |
|---|---|---|---|
| ART-1 | Generate base portrait with Prompt 1; PO picks the best likeness → `assets/source/bromita_1.png` (2048×2048), approved 2026-12-02 | Firefly/PO | done |
| ART-2 | Generate the viseme set + blink from the approved base | Firefly/PO | todo |

### Epic ANIM – Face renderer (Claude Code)
| ID | Story | Depends | Status |
|---|---|---|---|
| ANIM-1 | Project scaffold per D1 (stack), lint, test runner, demo harness page | D1 | done |
| ANIM-2 | Asset pipeline script: align every frame to the base (feature-point or ECC alignment), crop the mouth and eye regions, build feathered masks, export an atlas + JSON | ART-2 | todo |
| ANIM-3 | Renderer: draw base, composite mouth region from viseme with ~60–80 ms cross-fade (M2: renderer drives the mesh-warp mouth with spring smoothing; the image cross-fade comes with the sprite driver) | ANIM-5 | done |
| ANIM-4 | Idle life: random blink every 2–6 s, subtle breathing/scale, optional slight head sway | ANIM-3 | done |
| ANIM-5 | Mesh-warp mouth driver: face landmarks for the base portrait, WebGL mesh deformation of lips/jaw, procedural mouth interior (cavity, teeth, tongue), so the face talks before ART-2 | ANIM-1 | done |

### Epic SPEECH – Speech engine (Claude Code)
| ID | Story | Depends | Status |
|---|---|---|---|
| SPEECH-1 | Line catalog format: `lines/<id>.json` {id, text, audio, visemes[], tags} + schema validation | ANIM-1 | done |
| SPEECH-2 | Phoneme → viseme mapping table (8 visemes + rest) | – | done |
| SPEECH-3 | Build script: text → TTS (placeholder voice) → audio + timings → viseme timeline → catalog entry | SPEECH-1/2, D4 | todo |
| SPEECH-4 | Runtime player: `speak(lineId)` → audio playback synced to the viseme timeline, events `start/end/viseme`, `stop()`, queueing | SPEECH-1, ANIM-3 | done |
| SPEECH-5 | Fallback lip sync from audio amplitude when a line has no timings | SPEECH-4 | todo |
| SPEECH-6 | Subtitles/caption event for each line | SPEECH-4 | todo |
| SPEECH-7 | Placeholder voice: browser Web Speech API + text→viseme estimate, re-synced on word-boundary events, so any typed sentence can be tested before the custom voice exists | SPEECH-2, SPEECH-4 | done |

### Epic VOICE – Custom voice
| ID | Story | Depends | Status |
|---|---|---|---|
| VOICE-1 | Voice direction brief (tone, pace, accent, language) | Lines defined | todo |
| VOICE-2 | Pick a provider/approach and produce the custom voice | VOICE-1, D4, D5 | todo |
| VOICE-3 | Regenerate all catalog lines with the custom voice | VOICE-2, SPEECH-3 | todo |

### Epic INT – Integration
| ID | Story | Depends | Status |
|---|---|---|---|
| INT-1 | Public API doc: mount(container), speak(id), stop(), on(event), setIdle(bool) | SPEECH-4 | todo |
| INT-2 | Package/build for the main repo + integration guide | INT-1, D1 | todo |

## Open decisions (PO)

| ID | Question | PM recommendation |
|---|---|---|
| D1 | ~~What stack does the main app use?~~ **Resolved 2026-12-02: HTML app → TypeScript + Vite, canvas/WebGL2, ES module.** | ✅ |
| D2 | Approve the 2D viseme approach? Pick mesh-warp vs sprite driver after the demo | Yes, for MVP |
| D6 | Which language(s) will BroSonnet speak (EN / NL / FR / IT)? Affects text→viseme rules and voice | Decide with the lines; build EN first, keep rules per language |
| D3 | Look: photoreal face or slightly stylized? | Photoreal, from the Firefly base |
| D4 | TTS/voice provider: cloud (e.g. ElevenLabs, Azure) or local/offline (e.g. Piper)? Language(s)? | Decide when the lines are known; build engine provider-agnostic |
| D5 | Is the leaving colleague on board with his face, and possibly a voice resembling his, being used? Get his OK in writing. | Must-have before M4 |

## Definition of Done (every story)

- Code on a feature branch, PR opened against `main`, CI/tests green
- Demo harness updated if behaviour is visible
- `docs/PLAN.md` status updated in the same PR
- PO accepts anything visual or audible
