/**
 * Viseme IDs are the contract between the speech engine and the renderer.
 * The names match docs/art/firefly-prompts.md, so a sprite driver built from those images
 * can be plugged in without touching the speech side.
 */
export const VISEME_IDS = ['rest', 'MBP', 'AI', 'E', 'O', 'UW', 'FV', 'L', 'etc'] as const;

export type VisemeId = (typeof VISEME_IDS)[number];

export function isVisemeId(value: unknown): value is VisemeId {
  return typeof value === 'string' && (VISEME_IDS as readonly string[]).includes(value);
}

/** How much of each viseme is showing. Missing IDs weigh zero; weights should add up to about 1. */
export type VisemeWeights = Partial<Record<VisemeId, number>>;

/**
 * A mouth shape as a few continuous parameters. `rest` is all zeros, which reproduces the
 * photograph exactly.
 */
export interface MouthPose {
  /** 0 closed … 1 wide open. */
  jawOpen: number;
  /** −1 pucker … 0 neutral … +1 wide. */
  lipSpread: number;
  /** 0 … 1: round the opening and push the lips forward. */
  lipRound: number;
  /** 0 … 1: lift the upper lip off the teeth. */
  upperLipRaise: number;
  /** −1 tuck the lower lip up and in (F, V) … +1 pull it down off the lower teeth. */
  lowerLipDrop: number;
  /** 0 … 1: press the lips together (M, B, P). */
  lipPress: number;
  /** 0 … 1: raise the tongue tip behind the upper teeth (L, TH). */
  tongue: number;
}

export type PoseKey = keyof MouthPose;

export const POSE_RANGES: Record<PoseKey, readonly [number, number]> = {
  jawOpen: [0, 1],
  lipSpread: [-1, 1],
  lipRound: [0, 1],
  upperLipRaise: [0, 1],
  lowerLipDrop: [-1, 1],
  lipPress: [0, 1],
  tongue: [0, 1],
};

export const POSE_KEYS = Object.keys(POSE_RANGES) as PoseKey[];

export const REST_POSE: Readonly<MouthPose> = Object.freeze({
  jawOpen: 0,
  lipSpread: 0,
  lipRound: 0,
  upperLipRaise: 0,
  lowerLipDrop: 0,
  lipPress: 0,
  tongue: 0,
});

const pose = (values: Partial<MouthPose>): Readonly<MouthPose> =>
  Object.freeze({ ...REST_POSE, ...values });

export const VISEME_POSES: Record<VisemeId, Readonly<MouthPose>> = {
  rest: REST_POSE,
  MBP: pose({ lipPress: 1 }),
  AI: pose({ jawOpen: 0.95, lipSpread: -0.1, upperLipRaise: 0.3, lowerLipDrop: 0.15 }),
  E: pose({ jawOpen: 0.28, lipSpread: 0.85, upperLipRaise: 0.5, lowerLipDrop: 0.6 }),
  O: pose({ jawOpen: 0.66, lipSpread: -0.65, lipRound: 0.85, upperLipRaise: 0.4 }),
  UW: pose({ jawOpen: 0.28, lipSpread: -1, lipRound: 1, upperLipRaise: 0.28 }),
  FV: pose({ jawOpen: 0.1, lipSpread: 0.1, upperLipRaise: 0.6, lowerLipDrop: -1 }),
  L: pose({ jawOpen: 0.45, lipSpread: 0.15, upperLipRaise: 0.3, tongue: 1 }),
  etc: pose({ jawOpen: 0.15, lipSpread: 0.3, upperLipRaise: 0.35, lowerLipDrop: 0.35 }),
};

export function clampPose(input: Partial<MouthPose>): MouthPose {
  const result: MouthPose = { ...REST_POSE };
  for (const key of POSE_KEYS) {
    const [min, max] = POSE_RANGES[key];
    const value = input[key] ?? 0;
    result[key] = Number.isFinite(value) ? Math.min(max, Math.max(min, value)) : 0;
  }
  return result;
}

/** Weighted mix of the viseme presets. Weight that is left over counts as `rest`. */
export function poseFromWeights(weights: VisemeWeights): MouthPose {
  let total = 0;
  for (const id of VISEME_IDS) total += Math.max(0, weights[id] ?? 0);
  const scale = total > 1 ? 1 / total : 1;
  const result: MouthPose = { ...REST_POSE };
  for (const id of VISEME_IDS) {
    const weight = Math.max(0, weights[id] ?? 0) * scale;
    if (weight === 0) continue;
    for (const key of POSE_KEYS) result[key] += VISEME_POSES[id][key] * weight;
  }
  return result;
}

/**
 * Speech sounds as ARPAbet symbols (the set used by CMUdict and most TTS engines), plus `AX` for
 * the unstressed "schwa" and `SIL` for silence.
 */
export const PHONEMES = [
  'AA', 'AE', 'AH', 'AO', 'AW', 'AX', 'AY', 'EH', 'ER', 'EY', 'IH', 'IY', 'OW', 'OY', 'UH', 'UW',
  'B', 'CH', 'D', 'DH', 'F', 'G', 'HH', 'JH', 'K', 'L', 'M', 'N', 'NG', 'P', 'R', 'S', 'SH', 'T',
  'TH', 'V', 'W', 'Y', 'Z', 'ZH', 'SIL',
] as const;

export type Phoneme = (typeof PHONEMES)[number];

const spreadVowel: VisemeWeights = { E: 0.55, AI: 0.45 };
const hissing: VisemeWeights = { etc: 0.5, UW: 0.5 };

/**
 * Phoneme → mouth shapes. Most sounds have one shape; diphthongs move through two. Blends of two
 * viseme IDs describe the sounds that fall between the nine drawn shapes.
 */
export const PHONEME_VISEMES: Record<Phoneme, readonly VisemeWeights[]> = {
  AA: [{ AI: 1 }],
  AE: [{ AI: 0.8, E: 0.2 }],
  AH: [{ AI: 0.7, etc: 0.3 }],
  AX: [{ AI: 0.35, etc: 0.5 }],
  AO: [{ O: 1 }],
  AW: [{ AI: 1 }, { UW: 0.8 }],
  AY: [{ AI: 1 }, { E: 0.8 }],
  EH: [spreadVowel],
  ER: [{ UW: 0.35, etc: 0.65 }],
  EY: [spreadVowel, { E: 0.9 }],
  IH: [{ E: 0.65, etc: 0.35 }],
  IY: [{ E: 1 }],
  OW: [{ O: 1 }, { UW: 0.7 }],
  OY: [{ O: 1 }, { E: 0.8 }],
  UH: [{ UW: 0.65, O: 0.35 }],
  UW: [{ UW: 1 }],
  M: [{ MBP: 1 }],
  B: [{ MBP: 1 }],
  P: [{ MBP: 1 }],
  F: [{ FV: 1 }],
  V: [{ FV: 1 }],
  L: [{ L: 1 }],
  TH: [{ L: 1 }],
  DH: [{ L: 0.85, etc: 0.15 }],
  T: [{ etc: 1 }],
  D: [{ etc: 1 }],
  N: [{ etc: 0.75, L: 0.25 }],
  NG: [{ etc: 1 }],
  K: [{ etc: 0.8, AI: 0.2 }],
  G: [{ etc: 0.8, AI: 0.2 }],
  S: [{ etc: 1 }],
  Z: [{ etc: 1 }],
  SH: [hissing],
  ZH: [hissing],
  CH: [hissing],
  JH: [hissing],
  R: [{ UW: 0.5, etc: 0.5 }],
  W: [{ UW: 0.95 }],
  Y: [{ E: 0.65, etc: 0.35 }],
  HH: [{ etc: 0.4, AI: 0.25 }],
  SIL: [{ rest: 1 }],
};

/**
 * Mouth shapes for one phoneme. Accepts CMUdict stress digits (`AH0` is the schwa) and any case,
 * so phoneme timings from a TTS engine can be fed in directly. Unknown symbols give a neutral
 * slightly open mouth.
 */
export function phonemeToVisemes(symbol: string): readonly VisemeWeights[] {
  const upper = symbol.toUpperCase();
  const name = upper === 'AH0' ? 'AX' : upper.replace(/[0-2]$/, '');
  return (PHONEME_VISEMES as Record<string, readonly VisemeWeights[]>)[name] ?? [{ etc: 0.6 }];
}
