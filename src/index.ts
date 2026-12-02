/** Public API of the BroSonnet talking face module. */
import { DEFAULT_LANDMARKS } from './face/defaultLandmarks';
import { FaceRenderer, type RendererKind, type RendererState } from './face/FaceRenderer';
import { parseLandmarks, type FaceLandmarks, type Point } from './face/landmarks';
import { createCatalog, type VoiceLine } from './speech/catalog';
import { DEFAULT_LINE_FILES } from './speech/defaultLines';
import {
  SpeechPlayer,
  type SpeakOptions,
  type SpeechEvents,
  type SpeechInput,
  type SpeechOutcome,
} from './speech/SpeechPlayer';
import { textToVisemes } from './speech/textToVisemes';
import { clampPose, type MouthPose, type VisemeId, type VisemeWeights } from './speech/visemes';
import { AudioFileVoice } from './speech/voices/AudioFileVoice';
import { SilentVoice } from './speech/voices/SilentVoice';
import type { Voice } from './speech/voices/Voice';
import { WebSpeechVoice } from './speech/voices/WebSpeechVoice';

export interface FaceOptions {
  /** URL of the base portrait. Defaults to the copy shipped next to the built module. */
  portraitUrl?: string;
  /** Landmarks matching the portrait. Defaults to those of the approved base portrait. */
  landmarks?: FaceLandmarks;
  /** Drawing backend. `auto` (default) uses WebGL2 and falls back to Canvas2D. */
  renderer?: 'auto' | RendererKind;
  /** Blinking, breathing and head movement. Default true. */
  idle?: boolean;
  /** Line catalog, as parsed `lines/*.json` objects. Defaults to the lines bundled with the module. */
  lines?: readonly unknown[];
  /**
   * Voice for text and for lines without recorded audio. Default: the browser's speech synthesis,
   * or a silent mouth where there is none.
   */
  voice?: Voice;
  /** Relative `audio` URLs in lines are resolved against this. Default: the page. */
  audioBaseUrl?: string;
}

/** Tools for the demo harness: inspect the mouth and calibrate the landmarks. */
export interface FaceDebug {
  /** Hold exact pose parameters. */
  setPose(pose: Partial<MouthPose>): void;
  holdViseme(id: VisemeId): void;
  blink(): void;
  /** Freeze the eyelids at a closure (0 … 1), or `null` to release them. */
  holdBlink(closure: number | null): void;
  getState(): RendererState;
  getLandmarks(): FaceLandmarks;
  setLandmarks(landmarks: FaceLandmarks): void;
  imageToContainer(point: Point): Point;
}

export interface BroSonnetFace {
  /** Say a catalog line (by ID) or free text. Waits its turn unless `interrupt` is set. */
  speak(input: SpeechInput, options?: SpeakOptions): Promise<SpeechOutcome>;
  /** Silence now and drop everything queued. */
  stop(): void;
  /** `start`, `viseme`, `word`, `end`, `error`. Returns a function that unsubscribes. */
  on<K extends keyof SpeechEvents>(type: K, listener: (payload: SpeechEvents[K]) => void): () => void;
  /** The catalog. */
  lines(): VoiceLine[];
  /** Change the voice used from the next utterance on. */
  setVoice(voice: Voice): void;
  /** Shape the mouth by hand from viseme IDs, e.g. `{ AI: 1 }`. Speech takes over while it runs. */
  setVisemes(weights: VisemeWeights): void;
  /** Turn blinking, breathing and head movement on or off. */
  setIdle(enabled: boolean): void;
  readonly debug: FaceDebug;
  destroy(): void;
}

// Kept out of `new URL(…)`'s literal form so the bundler does not inline the 5 MB picture.
const SHIPPED_PORTRAIT = './assets/bromita_1.png';

async function loadImage(url: string): Promise<HTMLImageElement> {
  const image = new Image();
  image.crossOrigin = 'anonymous';
  image.src = url;
  try {
    await image.decode();
  } catch {
    throw new Error(`Could not load the portrait from ${url}`);
  }
  return image;
}

export async function createBroSonnetFace(
  container: HTMLElement,
  options: FaceOptions = {},
): Promise<BroSonnetFace> {
  let landmarks = parseLandmarks(options.landmarks ?? DEFAULT_LANDMARKS);
  const catalog = createCatalog(options.lines ?? DEFAULT_LINE_FILES.map((file) => file.data));
  const url =
    options.portraitUrl ?? new URL(/* @vite-ignore */ SHIPPED_PORTRAIT, import.meta.url).href;
  const image = await loadImage(url);
  const { width, height } = landmarks.image;
  if (image.naturalWidth !== width || image.naturalHeight !== height) {
    throw new Error('The portrait size does not match the landmarks');
  }

  let voice: Voice =
    options.voice ??
    (WebSpeechVoice.isSupported() ? new WebSpeechVoice() : new SilentVoice(textToVisemes));
  const recorded = new AudioFileVoice({
    baseUrl: options.audioBaseUrl ?? document.baseURI,
    estimate: textToVisemes,
  });
  const player = new SpeechPlayer({
    catalog,
    voiceFor: (request) => (request.line?.audio ? recorded : voice),
  });

  let spoke = false;
  const renderer: FaceRenderer = new FaceRenderer(container, image, landmarks, {
    renderer: options.renderer,
    beforeFrame: (now) => {
      if (player.speaking) {
        renderer.setVisemes(player.update(now));
        spoke = true;
      } else if (spoke) {
        renderer.setVisemes({ rest: 1 });
        spoke = false;
      }
    },
  });
  renderer.setIdle(options.idle ?? true);

  return {
    speak: (input, speakOptions) => player.speak(input, speakOptions),
    stop: () => player.stop(),
    on: (type, listener) => player.on(type, listener),
    lines: () => structuredClone([...catalog.values()]),
    setVoice: (next) => (voice = next),
    setVisemes: (weights) => renderer.setVisemes(weights),
    setIdle: (enabled) => renderer.setIdle(enabled),
    debug: {
      setPose: (pose) => renderer.setPose(clampPose(pose)),
      holdViseme: (id) => renderer.setVisemes({ [id]: 1 }),
      blink: () => renderer.blink(),
      holdBlink: (closure) => renderer.holdBlink(closure),
      getState: () => renderer.state(),
      getLandmarks: () => structuredClone(landmarks),
      setLandmarks(next) {
        landmarks = parseLandmarks(structuredClone(next));
        renderer.setLandmarks(landmarks);
      },
      imageToContainer: (point) => renderer.imageToContainer(point),
    },
    destroy: () => {
      player.destroy();
      renderer.destroy();
    },
  };
}

export type { RendererKind, RendererState } from './face/FaceRenderer';
export { checkLine, parseLine, createCatalog } from './speech/catalog';
export type { VoiceLine, LineViseme, LineCatalog } from './speech/catalog';
export type {
  SpeakOptions,
  SpeechEvents,
  SpeechInput,
  SpeechOutcome,
  Utterance,
} from './speech/SpeechPlayer';
export { sampleTimeline, stretchTimeline, timelineFromVisemes } from './speech/timeline';
export type { Timeline, TimelineSegment, TimelineWord } from './speech/timeline';
export { AudioFileVoice } from './speech/voices/AudioFileVoice';
export { SilentVoice } from './speech/voices/SilentVoice';
export { WebSpeechVoice } from './speech/voices/WebSpeechVoice';
export type { WebSpeechVoiceOptions } from './speech/voices/WebSpeechVoice';
export { textToVisemes } from './speech/textToVisemes';
export type { TextToVisemesOptions } from './speech/textToVisemes';
export type {
  Playback,
  SpeechRequest,
  TimelineEstimator,
  Voice,
  VoiceEvents,
} from './speech/voices/Voice';
export { parseLandmarks, formatLandmarks, loadLandmarks } from './face/landmarks';
export type { FaceLandmarks, EyeLandmarks, Point } from './face/landmarks';
export {
  VISEME_IDS,
  VISEME_POSES,
  PHONEMES,
  PHONEME_VISEMES,
  phonemeToVisemes,
  type Phoneme,
  POSE_KEYS,
  POSE_RANGES,
  REST_POSE,
  isVisemeId,
  type VisemeId,
  type VisemeWeights,
  type MouthPose,
  type PoseKey,
} from './speech/visemes';
