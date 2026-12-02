import { readdirSync, readFileSync } from 'node:fs';
import Ajv from 'ajv/dist/2020';
import { describe, expect, it } from 'vitest';
import { checkLine, createCatalog, parseLine } from '../src/speech/catalog';
import { DEFAULT_LINE_FILES } from '../src/speech/defaultLines';
import { VISEME_IDS } from '../src/speech/visemes';

const read = (path: string) => JSON.parse(readFileSync(new URL(path, import.meta.url), 'utf8'));
const schema = read('../schema/line.schema.json');
const matchesSchema = new Ajv({ allErrors: true }).compile(schema);
const files = readdirSync(new URL('../lines', import.meta.url)).filter((f) => f.endsWith('.json'));

const good = {
  id: 'ok_line',
  text: 'Okay.',
  lang: 'en-GB',
  audio: 'audio/ok.mp3',
  visemes: [
    { viseme: 'O', start: 0, end: 0.2 },
    { viseme: 'etc', start: 0.2, end: 0.3, weight: 0.5 },
  ],
  tags: ['a', 'b'],
};

describe('line catalog', () => {
  it('has three sample lines, each valid and named after its id', () => {
    expect(files.length).toBeGreaterThanOrEqual(3);
    for (const file of files) {
      const data = read(`../lines/${file}`);
      expect(matchesSchema(data), `${file}: ${JSON.stringify(matchesSchema.errors)}`).toBe(true);
      expect(checkLine(data), file).toEqual([]);
      expect(`${data.id}.json`).toBe(file);
    }
  });

  it('bundles every file in lines/', () => {
    expect(DEFAULT_LINE_FILES.map((f) => f.path.split('/').pop())).toEqual([...files].sort());
    expect(createCatalog(DEFAULT_LINE_FILES.map((f) => f.data)).has('hello_intro')).toBe(true);
  });

  it('accepts a fully specified line', () => {
    expect(matchesSchema(good)).toBe(true);
    expect(parseLine({ $schema: 'x', ...good })).toEqual(good);
  });

  it('lists the same viseme IDs in the schema as in the code', () => {
    expect(schema.properties.visemes.items.properties.viseme.enum).toEqual([...VISEME_IDS]);
  });

  it.each([
    ['not an object', []],
    ['a missing id', { text: 'x' }],
    ['an id with spaces', { id: 'Bad Id', text: 'x' }],
    ['blank text', { id: 'a', text: '   ' }],
    ['an unknown field', { id: 'a', text: 'x', speaker: 'me' }],
    ['a bad language tag', { id: 'a', text: 'x', lang: 'english' }],
    ['an empty audio url', { id: 'a', text: 'x', audio: '' }],
    ['repeated tags', { id: 'a', text: 'x', tags: ['t', 't'] }],
    ['no viseme segments', { id: 'a', text: 'x', visemes: [] }],
    ['an unknown viseme', { id: 'a', text: 'x', visemes: [{ viseme: 'ZZ', start: 0, end: 1 }] }],
    ['a negative time', { id: 'a', text: 'x', visemes: [{ viseme: 'O', start: -1, end: 1 }] }],
    ['a weight above one', { id: 'a', text: 'x', visemes: [{ viseme: 'O', start: 0, end: 1, weight: 2 }] }],
  ])('rejects %s, in code and in the schema', (_name, data) => {
    expect(checkLine(data).length).toBeGreaterThan(0);
    expect(matchesSchema(data)).toBe(false);
  });

  it.each([
    ['a segment that ends before it starts', [{ viseme: 'O', start: 1, end: 0.5 }]],
    [
      'overlapping segments',
      [
        { viseme: 'O', start: 0, end: 0.5 },
        { viseme: 'E', start: 0.4, end: 0.8 },
      ],
    ],
  ])('rejects %s', (_name, visemes) => {
    expect(() => parseLine({ id: 'a', text: 'x', visemes })).toThrow(/Invalid line/);
  });

  it('rejects two lines with the same id', () => {
    expect(() => createCatalog([good, good])).toThrow(/ok_line/);
  });
});
