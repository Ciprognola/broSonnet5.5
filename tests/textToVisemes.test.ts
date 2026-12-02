import { describe, expect, it } from 'vitest';
import { MouthMotion } from '../src/face/mouthMotion';
import { english, numberWords } from '../src/speech/lang/en';
import { DEFAULT_LEAD } from '../src/speech/SpeechPlayer';
import { PAUSES, textToVisemes } from '../src/speech/textToVisemes';
import { sampleTimeline, strongestViseme, type Timeline } from '../src/speech/timeline';
import { PHONEMES, type VisemeId } from '../src/speech/visemes';

const say = (word: string) => english.pronounce(word, { shouted: false }).join(' ');

/** The main shape of every segment, in order. */
const shapes = (timeline: Timeline): VisemeId[] =>
  timeline.segments.map((s) => strongestViseme(s.weights));

describe('English spelling rules', () => {
  it.each([
    // digraphs
    ['think', 'TH IH NG K'],
    ['mother', 'M AH DH ER'],
    ['ship', 'SH IH P'],
    ['chat', 'CH AE T'],
    ['moon', 'M UW N'],
    ['book', 'B UH K'],
    ['see', 'S IY'],
    ['phone', 'F OW N'],
    ['night', 'N AY T'],
    ['quick', 'K W IH K'],
    ['sing', 'S IH NG'],
    ['when', 'W EH N'],
    ['know', 'N OW'],
    ['write', 'R AY T'],
    // silent e
    ['make', 'M EY K'],
    ['time', 'T AY M'],
    ['home', 'HH OW M'],
    ['five', 'F AY V'],
    ['cube', 'K Y UW B'],
    ['rule', 'R UW L'],
    ['table', 'T AE B AX L'],
    // endings
    ['making', 'M EY K IH NG'],
    ['stopping', 'S T AA P IH NG'],
    ['picked', 'P IH K T'],
    ['moved', 'M UW V D'],
    ['wanted', 'W AA N T AX D'],
    ['opened', 'OW P AX N D'],
    ['notes', 'N OW T S'],
    ['boxes', 'B AA K S AX Z'],
    ['tries', 'T R AY Z'],
    ['slowly', 'S L OW L IY'],
    ['action', 'AE K SH AX N'],
    // short words
    ['me', 'M IY'],
    ['go', 'G OW'],
    ['my', 'M AY'],
    ['happy', 'HH AE P IY'],
    ['bomb', 'B AA M'],
  ])('%s → %s', (word, expected) => {
    expect(say(word)).toBe(expected);
  });

  it('handles contractions', () => {
    expect(say("I'm")).toBe('AY M');
    expect(say('I’ve')).toBe('AY V');
    expect(say("it's")).toBe('IH T S');
    expect(say("she'll")).toBe('SH IY AX L');
  });

  it('spells short abbreviations, but not shouted text', () => {
    expect(say('PR')).toBe('P IY AA R');
    expect(english.pronounce('STOP', { shouted: true }).join(' ')).toBe('S T AA P');
  });

  it('says numbers', () => {
    expect(numberWords('7')).toEqual(['seven']);
    expect(numberWords('42')).toEqual(['forty', 'two']);
    expect(numberWords('1,250')).toEqual(['one', 'thousand', 'two', 'hundred', 'fifty']);
    expect(numberWords('3.5')).toEqual(['three', 'point', 'five']);
    expect(numberWords('10:30')).toEqual(['ten', 'thirty']);
    expect(numberWords('007')).toEqual(['zero', 'zero', 'seven']);
    expect(say('%')).toContain('S EH N T');
  });

  it('only ever produces known phonemes', () => {
    const text =
      'the quick brown fox jumps over a lazy dog while xylophones, jewellery and psychology ' +
      'bewildered eighteen thoroughly exhausted queueing zoologists in Reykjavik yesterday';
    for (const word of text.split(/\W+/)) {
      const result = english.pronounce(word, { shouted: false });
      expect(result.length, word).toBeGreaterThan(0);
      for (const phoneme of result) expect(PHONEMES).toContain(phoneme);
    }
  });
});

describe('textToVisemes', () => {
  const hello = "Hello, I'm BroSonnet. How can I help you today?";
  const line = textToVisemes(hello);

  it('produces a contiguous timeline', () => {
    expect(line.segments[0].start).toBe(0);
    for (let i = 1; i < line.segments.length; i++) {
      expect(line.segments[i].start).toBeCloseTo(line.segments[i - 1].end, 9);
      expect(line.segments[i].end).toBeGreaterThan(line.segments[i].start);
    }
    expect(line.duration).toBeCloseTo(line.segments[line.segments.length - 1].end, 9);
  });

  it('has a natural length', () => {
    expect(line.duration).toBeGreaterThan(2.4);
    expect(line.duration).toBeLessThan(4.2);
  });

  it('knows where each word is in the text', () => {
    expect(line.words.map((w) => w.text)).toEqual(
      ['Hello', "I'm", 'BroSonnet', 'How', 'can', 'I', 'help', 'you', 'today'],
    );
    for (const word of line.words) {
      expect(hello.slice(word.charIndex, word.charIndex + word.charLength)).toBe(word.text);
    }
  });

  /** The shapes shown during one word. */
  const during = (text: string) => {
    const word = line.words.find((w) => w.text === text)!;
    return shapes({
      ...line,
      segments: line.segments.filter((s) => s.start < word.end - 1e-6 && s.end > word.start + 1e-6),
    });
  };

  it('closes the lips on M, B and P and rounds them on O and U', () => {
    expect(during("I'm")).toContain('MBP');
    expect(during('BroSonnet')[0]).toBe('MBP');
    expect(during('help')).toContain('MBP');
    expect(during('Hello')).toContain('O');
    expect(during('you')).toContain('UW');
  });

  it('is really shut at the middle of every closure', () => {
    for (const segment of line.segments.filter((s) => s.weights.MBP === 1)) {
      expect(sampleTimeline(line, (segment.start + segment.end) / 2)).toEqual({ MBP: 1 });
    }
  });

  it('pauses at punctuation, longer at a full stop than at a comma', () => {
    const rests = line.segments.filter((s) => s.weights.rest === 1).map((s) => s.end - s.start);
    expect(rests).toHaveLength(2);
    expect(rests[0]).toBeCloseTo(PAUSES.clause);
    expect(rests[1]).toBeCloseTo(PAUSES.sentence);
  });

  it('does not pause inside a number or at a trailing mark', () => {
    expect(shapes(textToVisemes('3.5 and 1,000.'))).not.toContain('rest');
  });

  it('shortens with a higher rate', () => {
    expect(textToVisemes(hello, 'en', { rate: 2 }).duration).toBeCloseTo(line.duration / 2);
  });

  it('merges identical neighbouring shapes', () => {
    // "mm" and the first b of "bob" are a single closure.
    expect(shapes(textToVisemes('mm bob'))).toEqual(['MBP', 'AI', 'MBP']);
  });

  it('returns an empty timeline when there is nothing to say', () => {
    expect(textToVisemes('… !? 🙂')).toEqual({ segments: [], words: [], duration: 0 });
  });

  it('reads an unknown language with the English rules and accents as plain letters', () => {
    expect(textToVisemes('café', 'fr').segments.length).toBeGreaterThan(2);
  });
});

describe('the sentence from the brief, as drawn at 60 fps', () => {
  const line = textToVisemes("Hello, I'm BroSonnet. How can I help you today?");
  const motion = new MouthMotion();
  const frames: Array<{ t: number; jaw: number; press: number; round: number }> = [];
  for (let t = 0; t < line.duration + 0.5; t += 1 / 60) {
    motion.setVisemes(sampleTimeline(line, t + DEFAULT_LEAD));
    const { pose } = motion.step(1 / 60);
    frames.push({ t, jaw: pose.jawOpen, press: pose.lipPress, round: pose.lipRound });
  }
  const around = (start: number, end: number) =>
    frames.filter((f) => f.t > start - 0.05 && f.t < end + 0.07);

  it("visibly closes the lips for the M-B of I'm BroSonnet and the P of help", () => {
    const closures = line.segments.filter((s) => s.weights.MBP === 1);
    // The M and the B that follows it are one closure.
    expect(closures).toHaveLength(2);
    for (const closure of closures) {
      const near = around(closure.start, closure.end);
      expect(Math.min(...near.map((f) => f.jaw))).toBeLessThan(0.18);
      expect(Math.max(...near.map((f) => f.press))).toBeGreaterThan(0.7);
    }
  });

  it.each(['Hello', 'you'])('rounds the lips in "%s"', (text) => {
    const word = line.words.find((w) => w.text === text)!;
    expect(Math.max(...around(word.start, word.end).map((f) => f.round))).toBeGreaterThan(0.55);
  });

  it('has the mouth shut again just after the end', () => {
    expect(frames[frames.length - 1].jaw).toBeLessThan(0.02);
  });
});
