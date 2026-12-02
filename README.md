# BroSonnet 5.5 – Talking Face feature slot

BroSonnet 5.5 is the AI that takes over from a colleague who is leaving. This repo is **one
feature slot** of that app: the animated face (based on `assets/source/bromita_1.png`) and the
speech engine that makes the mouth move in sync with pre-made voice lines.

When it's ready, the module is plugged into the main BroSonnet repo. The main app decides
*which* line to say (triggered by actions inside the app). This module decides *how* it is
said and shown.

## Run the demo

Needs Node 22 or newer and a current Chrome or Edge.

```powershell
npm install
npm run dev
```

Open the address that Vite prints (normally http://localhost:5173/).

- Type a sentence and press **Speak** (or Enter; Shift+Enter makes a new line). **Stop** or Escape
  silences it. Pressing Speak while it is talking queues the next sentence.
- **Line** picks a sentence from the catalog in `lines/`.
- **Voice** picks a browser voice, or *No sound, mouth only*.
- The **debug panel** holds single visemes, has a slider per mouth parameter, blinks on demand,
  and shows the current viseme and the frame rate. **Landmark overlay** draws the face points;
  drag one to nudge it and **Save to repo** writes `assets/face/base.landmarks.json`.
- Add `?renderer=canvas2d` to the address to see the fallback for browsers without WebGL2.

### About the placeholder voice

It is the browser's own speech synthesis, so it sounds different on every computer.

- If no English voice is installed, English text may be read with another language's accent. On
  Windows, add one under *Settings → Time & language → Speech → Manage voices*, then restart the
  browser.
- Voices marked **online** in the list send the typed text to the browser vendor's servers.
  *Automatic* takes a voice that runs on your computer whenever one fits the language.
- Lip sync is best with voices that report word boundaries (installed Windows voices do). With
  voices that don't, the mouth follows an estimate that improves after the first sentence.

## Use the module

`npm run build` writes an ES module with type declarations to `dist/`. It has no runtime
dependencies. Keep `dist/assets/` next to `dist/brosonnet-face.js`: the portrait is loaded from
there. If your bundler moves the module, serve the picture yourself and pass `portraitUrl`.

```ts
import { createBroSonnetFace } from 'brosonnet-face';

// The face fills the container, which needs a size (a square suits the portrait).
const face = await createBroSonnetFace(document.querySelector<HTMLElement>('#face')!);

face.on('word', ({ word }) => console.log(word));
face.on('error', ({ error }) => console.warn(error.message));

// A line from the catalog, or free text. Calls are queued; the promise tells how it ended:
// 'finished', 'stopped' or 'error'.
await face.speak('hello_intro');
await face.speak({ text: 'Anything else I can do?' });

face.speak('task_done', { interrupt: true }); // cut in instead of waiting
face.stop();
face.setIdle(false); // no blinking or breathing
face.destroy();
```

Events: `start`, `viseme`, `word`, `end`, `error`. Options of `createBroSonnetFace`:
`portraitUrl`, `landmarks`, `renderer`, `idle`, `lines`, `voice`, `audioBaseUrl` (see
`FaceOptions` in [src/index.ts](src/index.ts)).

Browsers only let a page talk after the user has clicked or pressed a key on it.

Another speech provider plugs in by implementing `Voice`
([src/speech/voices/Voice.ts](src/speech/voices/Voice.ts)) and passing it as `voice` or to
`face.setVoice`.

## Voice lines

One file per line, `lines/<id>.json`, described by [schema/line.schema.json](schema/line.schema.json):

```json
{
  "$schema": "../schema/line.schema.json",
  "id": "hello_intro",
  "text": "Hello, I'm BroSonnet. How can I help you today?",
  "lang": "en",
  "tags": ["greeting"]
}
```

A recorded line adds `audio` (a URL) and, ideally, `visemes`: timed mouth shapes
`{ "viseme": "AI", "start": 0.12, "end": 0.21 }`. The files in `lines/` are bundled into the
module at build time; a host app can pass its own list as the `lines` option.

## Development

| Command | What it does |
|---|---|
| `npm test` | Unit tests (Vitest) |
| `npm run build` | Type check, ES module and declarations in `dist/` |
| `npm run lint` | ESLint |
| `npm run visemes` | Renders every viseme and blink stage to `build/visemes/` for review (needs Chrome or Edge) |
| `npm run landmarks` | Re-detects the face landmarks of the portrait; downloads MediaPipe's model to `build/` |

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

- `src/` – the module (`face/` drawing, `speech/` lip sync and voices); public API in `src/index.ts`
- `demo/` – the demo harness, which uses only the public API
- `lines/` – the voice line catalog
- `tools/` – development scripts
- `docs/PLAN.md` – roadmap, backlog, open decisions
- `docs/art/firefly-prompts.md` – prompts and settings for the face assets
- `assets/source/` – original reference material (do not modify)
- `assets/face/` – approved, animation-ready face data
- `CLAUDE.md` – working rules for Claude Code
