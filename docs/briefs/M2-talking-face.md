# Dev brief M2: Talking face prototype (mesh-warp driver + placeholder speech)

From: PM · To: Dev team (Claude Code) · PO: Riccardo · Date: 2026-12-02

## Goal

Open a demo page, type a sentence, press **Speak**: the BroSonnet face says it with lip
movement that matches the speech, blinks and looks alive while idle. Everything uses **only the
approved base portrait**, `assets/source/bromita_1.png` (2048×2048, front-facing, mouth closed,
flat light-grey background).

Stories covered: ANIM-1, ANIM-3, ANIM-4, ANIM-5, SPEECH-1, SPEECH-2, SPEECH-4 (basic), SPEECH-7.
Read `README.md`, `CLAUDE.md` and `docs/PLAN.md` first.

## Hard constraints

- The main app is an **HTML app**. Use TypeScript + Vite, with no UI framework inside the module.
  Render into a `<canvas>` with **WebGL2** (Canvas2D fallback is allowed to look simpler).
- **No ML at runtime.** Landmark detection is a one-time offline/dev step whose result is
  committed as JSON.
- Library code lives in `src/` and stays separate from the demo (`demo/`). The demo only
  uses the public API.
- 60 fps on a normal laptop. Resolution follows the canvas size and devicePixelRatio, with
  the texture loaded once.
- Viseme IDs are the contract between the speech engine and the renderer. Use exactly:
  `rest, MBP, AI, E, O, UW, FV, L, etc` (same names as `docs/art/firefly-prompts.md`), so a
  sprite driver built from Firefly images can be plugged in later without touching the
  speech side.

## Architecture (suggested; improve it if you have a better idea, but explain why)

```
src/
  face/
    FaceRenderer.ts        // owns canvas + GL, render loop, compositing, idle layer
    drivers/MouthDriver.ts // interface: setPose(pose), draw(ctx)
    drivers/MeshWarpDriver.ts
    idle.ts                // blink, breathing, micro head sway
    landmarks.ts           // types + loader for assets/face/base.landmarks.json
  speech/
    visemes.ts             // VisemeId, pose presets, phoneme→viseme table
    textToVisemes.ts       // text → timed viseme estimate (English rules first, per-language module)
    timeline.ts            // timeline type, sampling, coarticulation smoothing
    SpeechPlayer.ts        // speak(lineId|text), stop(), queue, events
    voices/WebSpeechVoice.ts  // placeholder voice via speechSynthesis + boundary resync
    voices/Voice.ts        // provider interface (future: audio file + timings, cloud TTS)
  index.ts                 // public API: createBroSonnetFace(container, opts)
lines/                     // line catalog: <id>.json  {id, text, audio?, visemes?, tags?}
tools/
  detect-landmarks.*       // one-time: MediaPipe Face Landmarker on the base portrait → JSON
demo/
  index.html, main.ts      // demo harness
```

### Mesh-warp driver (ANIM-5), the core of this sprint
- Landmarks: run MediaPipe Face Landmarker (tasks-vision) once in a dev tool on
  `bromita_1.png`. Save the lip contour, mouth corners, jaw/chin line and eye points to
  `assets/face/base.landmarks.json`. Add a **calibration overlay** in the demo (toggle) that
  draws the points, so the PO can see they sit right. Allow manual nudging and saving if the
  detection is off.
- Mouth pose = a few continuous parameters, not images: `jawOpen`, `lipSpread`
  (−1 pucker … +1 wide), `lipRound`, `upperLipRaise`, `lowerLipDrop`, `lipPress`. Each viseme is
  a preset of these parameters.
- Split the face at the lip seam. The lower lip, chin and beard follow the jaw downward. The
  upper lip moves slightly. Use smooth falloff into the cheeks and neck so nothing tears. The
  glasses, eyes and upper face must never move with the mouth.
- Fill the gap between the lips with a procedural mouth interior: a dark cavity with a soft
  gradient, a hint of upper teeth when open (and of lower teeth for `E`/`etc`), and a tongue
  hint for `L`. Use a soft edge and lip-colored inner rim. It should look natural at normal
  viewing size. It does not need to be perfect when zoomed in.
- `FV`: lower lip tucks slightly up and in under the upper teeth. `MBP`: lips pressed with a
  slight compression. `UW`/`O`: corners pulled in and lips pushed forward.

### Motion quality
- Interpolate between poses with a critically damped spring (or similar). No linear snapping.
- Coarticulation: look ahead ~1 viseme, so short visemes blend instead of popping, and
  `MBP` still visibly closes the lips.
- Idle: blink every 2–6 s at random (eyelid shading/warp over the eye region, ~120–150 ms),
  occasional double blink, subtle breathing (≤0.5% scale) and tiny head sway (≤1°). While
  speaking, add a small head motion that follows speech energy.

### Speech (SPEECH-1/2/4/7)
- `textToVisemes`: simple grapheme → phoneme → viseme rules for English (digraphs such as th,
  sh, ch, oo, ee and silent-e handled roughly). Estimate durations per phoneme class. Keep the
  rules in a per-language module so NL/FR/IT can be added later (decision D6).
- `WebSpeechVoice`: speaks through `speechSynthesis`, builds the estimated timeline, and
  **re-syncs** it at each `boundary` (word) event, so mouth and audio don't drift. Handle
  browsers without boundary events (stretch the timeline to the estimated duration).
- Line catalog: JSON schema + validation, with 3 sample lines in `lines/`. `speak("hello_intro")`
  plays a catalog line. `speak({text})` plays free text.
- Events: `start`, `viseme`, `word`, `end`, `error`. Plus `stop()` and a queue.

### Demo harness (`npm run dev`)
- The face, centered and responsive.
- A text box with a **Speak** button, a dropdown of catalog lines, and a voice picker
  (from `speechSynthesis.getVoices()`).
- A debug panel (collapsible): buttons to hold each viseme, sliders for each pose
  parameter, a landmark overlay toggle, a current-viseme readout and an FPS counter.

## Done when

- [ ] `npm install && npm run dev` works on Windows. `npm run build` outputs an ES module in `dist/`.
- [ ] `npm test` (Vitest) covers phoneme→viseme mapping, textToVisemes, timeline sampling and
      smoothing, and catalog validation. All tests are green.
- [ ] Landmarks JSON is committed and the overlay shows the points on the lips, jaw and eyes.
- [ ] Each viseme held in the debug panel is recognisable, and nothing tears or smears at the
      jaw, beard or neck.
- [ ] Speaking "Hello, I'm BroSonnet. How can I help you today?" visibly closes the lips on
      M/B/P, rounds them on O/U, and the mouth stops moving when the audio ends.
- [ ] Idle blinking and breathing run when not speaking.
- [ ] `docs/PLAN.md` statuses updated. The README has a "Run the demo" section and an API
      snippet.
- [ ] PR open on GitHub with a short description, how to test, and known limitations.

## Out of scope for this sprint

- The sprite driver (waits for ART-2), the custom voice and the TTS build script (SPEECH-3),
  and packaging for the main repo (INT-2).

## Git

- First commit the pending changes already in the working tree (`assets/source/bromita_1.png`
  and `docs/PLAN.md`) on the feature branch.
- Use one branch for this sprint: `feat/m2-talking-face`, with one commit per story ID in the
  message (for example `ANIM-5: mesh-warp mouth driver`).
- Push, then open a PR to `main`. Don't merge it, because the PO reviews it.
