/**
 * The line catalog: voice lines are data, one `lines/<id>.json` per line, described by
 * schema/line.schema.json. This validator enforces the same rules without shipping a schema library.
 */
import { isVisemeId, type VisemeId } from './visemes';

/** One timed mouth shape of a recorded line. Times are in seconds from the start of the audio. */
export interface LineViseme {
  viseme: VisemeId;
  start: number;
  end: number;
  /** How strongly the shape shows, default 1. */
  weight?: number;
}

export interface VoiceLine {
  id: string;
  text: string;
  /** BCP 47 language tag, default `en`. */
  lang?: string;
  audio?: string;
  visemes?: LineViseme[];
  tags?: string[];
}

const ID = /^[a-z0-9]+([_-][a-z0-9]+)*$/;
const LANG = /^[a-z]{2}(-[A-Z]{2})?$/;
const LINE_KEYS = new Set(['$schema', 'id', 'text', 'lang', 'audio', 'visemes', 'tags']);
const VISEME_KEYS = new Set(['viseme', 'start', 'end', 'weight']);

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);
const isText = (value: unknown): value is string => typeof value === 'string' && /\S/.test(value);
const isTime = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value);

/** Everything that is wrong with a line, as readable messages. Empty means valid. */
export function checkLine(data: unknown): string[] {
  if (!isObject(data)) return ['a line must be a JSON object'];
  const errors: string[] = [];
  for (const key of Object.keys(data)) {
    if (!LINE_KEYS.has(key)) errors.push(`unknown field "${key}"`);
  }
  const { id, text, lang, audio, visemes, tags } = data;
  if (typeof id !== 'string' || !ID.test(id) || id.length > 64) {
    errors.push('"id" must be lowercase words joined by _ or -');
  }
  if (!isText(text) || text.length > 1000) errors.push('"text" must be 1–1000 characters');
  if (lang !== undefined && (typeof lang !== 'string' || !LANG.test(lang))) {
    errors.push('"lang" must look like "en" or "en-GB"');
  }
  if (audio !== undefined && !isText(audio)) errors.push('"audio" must be a URL');
  if (tags !== undefined) {
    const valid = Array.isArray(tags) && tags.every(isText) && new Set(tags).size === tags.length;
    if (!valid) errors.push('"tags" must be a list of different words');
  }
  if (visemes !== undefined) {
    if (!Array.isArray(visemes) || visemes.length === 0) {
      errors.push('"visemes" must be a non-empty list');
    } else {
      let previousEnd = 0;
      visemes.forEach((segment: unknown, i) => {
        const at = `visemes[${i}]`;
        if (!isObject(segment)) return errors.push(`${at} must be an object`);
        if (Object.keys(segment).some((key) => !VISEME_KEYS.has(key))) {
          errors.push(`${at} has an unknown field`);
        }
        const { viseme, start, end, weight } = segment;
        if (!isVisemeId(viseme)) errors.push(`${at}.viseme is not a viseme ID`);
        if (weight !== undefined && !(isTime(weight) && weight > 0 && weight <= 1)) {
          errors.push(`${at}.weight must be above 0 and at most 1`);
        }
        if (!isTime(start) || !isTime(end) || start < 0 || end <= start) {
          return errors.push(`${at} needs 0 <= start < end`);
        }
        if (start < previousEnd - 1e-6) errors.push(`${at} overlaps the segment before it`);
        previousEnd = end;
      });
    }
  }
  return errors;
}

export function parseLine(data: unknown, source = 'line'): VoiceLine {
  const errors = checkLine(data);
  if (errors.length) throw new Error(`Invalid ${source}: ${errors.join('; ')}`);
  const line = { ...(data as VoiceLine & { $schema?: string }) };
  delete line.$schema;
  return line;
}

export type LineCatalog = ReadonlyMap<string, VoiceLine>;

export function createCatalog(lines: readonly unknown[]): LineCatalog {
  const catalog = new Map<string, VoiceLine>();
  lines.forEach((data, i) => {
    const line = parseLine(data, `line #${i + 1}`);
    if (catalog.has(line.id)) throw new Error(`Invalid catalog: two lines have the id "${line.id}"`);
    catalog.set(line.id, line);
  });
  return catalog;
}
