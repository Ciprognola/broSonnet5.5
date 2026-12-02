/**
 * Rough English spelling → sound rules. They only have to be good enough for lip movement: what
 * shows on the face is the lip closures (M, B, P), the lip-teeth sounds (F, V), rounded versus
 * spread vowels, and L/TH. Common words that break the rules are listed outright.
 */
import type { Phoneme } from '../visemes';
import type { LanguageRules, TokenContext } from './language';

const sounds = (spec: string): Phoneme[] => (spec ? (spec.split(' ') as Phoneme[]) : []);

const EXCEPTIONS: Readonly<Record<string, string>> = {
  a: 'AX', an: 'AE N', the: 'DH AX', to: 'T UW', do: 'D UW', of: 'AH V', i: 'AY', "i'm": 'AY M',
  "i've": 'AY V', "i'll": 'AY L', "i'd": 'AY D', you: 'Y UW', your: 'Y AO R', "you're": 'Y AO R',
  are: 'AA R', is: 'IH Z', his: 'HH IH Z', was: 'W AH Z', as: 'AE Z', has: 'HH AE Z',
  what: 'W AH T', who: 'HH UW', whose: 'HH UW Z', one: 'W AH N', once: 'W AH N S', two: 'T UW',
  eight: 'EY T', have: 'HH AE V', give: 'G IH V', live: 'L IH V', love: 'L AH V',
  some: 'S AH M', come: 'K AH M', done: 'D AH N', none: 'N AH N', gone: 'G AO N',
  move: 'M UW V', prove: 'P R UW V', lose: 'L UW Z', use: 'Y UW Z', uses: 'Y UW Z AX Z',
  there: 'DH EH R', their: 'DH EH R', they: 'DH EY', them: 'DH EH M', this: 'DH IH S',
  that: 'DH AE T', these: 'DH IY Z', those: 'DH OW Z', then: 'DH EH N', than: 'DH AE N',
  with: 'W IH DH', other: 'AH DH ER', another: 'AX N AH DH ER', mother: 'M AH DH ER',
  brother: 'B R AH DH ER', said: 'S EH D', says: 'S EH Z', been: 'B IH N', were: 'W ER',
  where: 'W EH R', here: 'HH IY R', does: 'D AH Z', goes: 'G OW Z', "don't": 'D OW N T',
  "can't": 'K AE N T', "won't": 'W OW N T', people: 'P IY P AX L', because: 'B IH K AH Z',
  many: 'M EH N IY', any: 'EH N IY', only: 'OW N L IY', over: 'OW V ER', open: 'OW P AX N',
  most: 'M OW S T', both: 'B OW TH', child: 'CH AY L D', through: 'TH R UW', though: 'DH OW',
  enough: 'IH N AH F', laugh: 'L AE F', work: 'W ER K', word: 'W ER D', world: 'W ER L D',
  worth: 'W ER TH', how: 'HH AW', now: 'N AW', cow: 'K AW', own: 'OW N', known: 'N OW N',
  shown: 'SH OW N', owner: 'OW N ER', good: 'G UH D', foot: 'F UH T', put: 'P UH T',
  push: 'P UH SH', pull: 'P UH L', full: 'F UH L', great: 'G R EY T', break: 'B R EY K',
  head: 'HH EH D', read: 'R IY D', ready: 'R EH D IY', already: 'AO L R EH D IY',
  bread: 'B R EH D', dead: 'D EH D', instead: 'IH N S T EH D', heavy: 'HH EH V IY',
  health: 'HH EH L TH', weather: 'W EH DH ER', get: 'G EH T', girl: 'G ER L', gift: 'G IH F T',
  begin: 'B IH G IH N', together: 'T AX G EH DH ER', again: 'AX G EH N', eye: 'AY',
  buy: 'B AY', guy: 'G AY', build: 'B IH L D', busy: 'B IH Z IY', minute: 'M IH N IH T',
  water: 'W AO T ER', want: 'W AA N T', watch: 'W AA CH', half: 'HH AE F', calm: 'K AA M',
  listen: 'L IH S AX N', often: 'AO F AX N', answer: 'AE N S ER', island: 'AY L AX N D',
  hour: 'AW ER', sure: 'SH UH R', question: 'K W EH S CH AX N', message: 'M EH S IH JH',
  change: 'CH EY N JH', please: 'P L IY Z', maybe: 'M EY B IY', before: 'B IH F AO R',
  friend: 'F R EH N D', idea: 'AY D IY AX', every: 'EH V R IY', very: 'V EH R IY',
  family: 'F AE M AX L IY', reply: 'R IH P L AY', apply: 'AX P L AY', supply: 'S AX P L AY',
  early: 'ER L IY', today: 'T AX D EY', tonight: 'T AX N AY T', tomorrow: 'T AX M AA R OW',
  hello: 'HH AX L OW', hi: 'HH AY', oh: 'OW', ok: 'OW K EY', okay: 'OW K EY', yes: 'Y EH S',
  welcome: 'W EH L K AX M', morning: 'M AO R N IH NG', handover: 'HH AE N D OW V ER',
  brosonnet: 'B R OW S AA N AX T',
};

/** Spelling patterns, tried in this order at each position. Lookarounds see the whole word. */
const RULES: ReadonlyArray<readonly [RegExp, string]> = (
  [
    // How words start.
    ['^kn', 'N'], ['^wr', 'R'], ['^gn', 'N'], ['^ps', 'S'], ['^wh(?=o)', 'HH'], ['^wh', 'W'],
    ['^y(?=[aeiou])', 'Y'], ['^gh', 'G'],
    // Endings and consonant groups.
    ['tion', 'SH AX N'], ['(?<=[aeiou])sion', 'ZH AX N'], ['sion', 'SH AX N'],
    ['[ct]ious', 'SH AX S'], ['[ct]ial', 'SH AX L'], ['ture', 'CH ER'], ['ous$', 'AX S'],
    ['eigh', 'EY'], ['igh', 'AY'], ['ough(?=t)', 'AO'], ['ough', 'OW'], ['augh', 'AO'],
    ['ould$', 'UH D'], ['tch', 'CH'], ['dge', 'JH'], ['sch', 'S K'], ['ch', 'CH'], ['sh', 'SH'],
    ['(?<=[aeiou])th(?=er)', 'DH'], ['th', 'TH'], ['ph', 'F'], ['gh', ''], ['ck', 'K'],
    ['qu', 'K W'], ['ange$', 'EY N JH'], ['nge', 'N JH'], ['ng', 'NG'], ['nk', 'NG K'],
    ['mb$', 'M'], ['al(?=k)', 'AO'], ['all', 'AO L'], ['old', 'OW L D'], ['ind$', 'AY N D'],
    // Vowels coloured by R.
    ['air', 'EH R'], ['are$', 'EH R'], ['ear(?=[^aeiouys])', 'ER'], ['ear', 'IY R'],
    ['eer', 'IY R'], ['ire$', 'AY ER'], ['ore$', 'AO R'], ['ure$', 'Y UH R'], ['oor', 'AO R'],
    ['our', 'AW ER'], ['arr(?=[aeiouy])', 'AE R'], ['err', 'EH R'], ['irr', 'IH R'],
    ['orr', 'AO R'], ['ar(?![aeiou])', 'AA R'], ['or(?![aeiou])', 'AO R'],
    ['[eiu]r(?![aeiou])', 'ER'], ['or', 'AO R'],
    // Vowel pairs.
    ['ee', 'IY'], ['ea', 'IY'], ['oo(?=k)', 'UH'], ['oo', 'UW'], ['ou', 'AW'], ['ow$', 'OW'],
    ['ow(?=n|l|d|er)', 'AW'], ['ow', 'OW'], ['o[iy]', 'OY'], ['a[iy]', 'EY'], ['a[uw]', 'AO'],
    ['(?<=[nrlj])ew', 'UW'], ['ew', 'Y UW'], ['ue$', 'UW'], ['ui', 'UW'], ['oa', 'OW'],
    ['oe', 'OW'], ['ie$', 'AY'], ['ie', 'IY'], ['ei', 'EY'], ['ey$', 'IY'], ['ey', 'EY'],
    ['eo', 'IY OW'], ['io', 'IY OW'], ['ia', 'IY AX'],
    // A silent final E makes the vowel before it long.
    ['a(?=(?:[^aeiouwxr]|th|st)e$)', 'EY'], ['e(?=[^aeiouwxr]e$)', 'IY'],
    ['i(?=[^aeiouwxr]e$)', 'AY'], ['o(?=[^aeiouwxr]e$)', 'OW'],
    ['(?<=[rlj])u(?=[^aeiouwxr]e$)', 'UW'], ['u(?=[^aeiouwxr]e$)', 'Y UW'],
    ['(?<=[^aeiouy])le$', 'AX L'], ['(?<=^[^aeiouy]+)e$', 'IY'], ['(?<=.)e$', ''],
    // Vowels at the end of a word.
    ['o$', 'OW'], ['(?<=^[^aeiouy]+)i$', 'AY'], ['i$', 'IY'], ['a$', 'AX'],
    ['(?<=^[^aeiouy]+)y$', 'AY'], ['y$', 'IY'],
    // Unstressed syllables.
    ['^a(?=[^aeiouyr][aeiouy])', 'AX'], ['(?<=[aeiouy].+)al$', 'AX L'],
    ['(?<=[aeiouy].+)[eo]n$', 'AX N'],
    // Doubled consonants sound once.
    ['([bcdfgklmnprstz])(?=\\1)', ''],
    // Single letters.
    ['a', 'AE'], ['e', 'EH'], ['i', 'IH'], ['o', 'AA'], ['u', 'AH'], ['y', 'IH'],
    ['c(?=[eiy])', 'S'], ['c', 'K'], ['g(?=[ey])', 'JH'], ['g', 'G'], ['j', 'JH'], ['x', 'K S'],
    ['h', 'HH'], ['q', 'K'], ['(?<=[aeiou])s$', 'Z'], ['s', 'S'], ['b', 'B'], ['d', 'D'],
    ['f', 'F'], ['k', 'K'], ['l', 'L'], ['m', 'M'], ['n', 'N'], ['p', 'P'], ['r', 'R'],
    ['t', 'T'], ['v', 'V'], ['w', 'W'], ['z', 'Z'],
  ] as const
).map(([pattern, spec]) => [new RegExp(pattern, 'y'), spec] as const);

function applyRules(word: string): Phoneme[] {
  const result: Phoneme[] = [];
  let i = 0;
  while (i < word.length) {
    let used = 1;
    for (const [pattern, spec] of RULES) {
      pattern.lastIndex = i;
      const match = pattern.exec(word);
      if (!match) continue;
      result.push(...sounds(spec));
      used = match[0].length;
      break;
    }
    i += used;
  }
  return result;
}

const VOICELESS = new Set<Phoneme>(['P', 'T', 'K', 'F', 'TH', 'S', 'SH', 'CH', 'HH']);

const plural = (stem: Phoneme[]): Phoneme[] => [
  ...stem,
  VOICELESS.has(stem[stem.length - 1]) ? 'S' : 'Z',
];

const hasVowel = (text: string): boolean => /[aeiouy]/.test(text);

/** The dictionary form behind `-ed` and `-ing`: `stopp` → `stop`, `mak` → `make`. */
function restoreStem(stem: string): string {
  if (/([bdgmnprt])\1$/.test(stem)) return stem.slice(0, -1);
  const oneSyllable = (stem.match(/[aeiouy]+/g)?.length ?? 0) === 1;
  if (oneSyllable && /(^|[^aeiou])[aeiou][^aeiouwxy]$/.test(stem)) return `${stem}e`;
  if (/(v|c|dg|ng|[^s]s|z)$/.test(stem) && !stem.endsWith('ing')) return `${stem}e`;
  return stem;
}

/** One lowercase word of letters and apostrophes → sounds. */
function wordSounds(word: string): Phoneme[] {
  const known = EXCEPTIONS[word];
  if (known !== undefined) return sounds(known);

  if (word.includes("'")) {
    const contraction = /^(.+?)(n't|'s|'m|'re|'ve|'ll|'d)$/.exec(word);
    if (!contraction) return wordSounds(word.replaceAll("'", ''));
    const [, base, ending] = contraction;
    const stem = wordSounds(base);
    if (ending === "'s") return plural(stem);
    const tail: Record<string, string> = {
      "n't": 'AX N T', "'m": 'M', "'re": 'ER', "'ve": 'V', "'ll": 'AX L', "'d": 'D',
    };
    return [...stem, ...sounds(tail[ending])];
  }

  if (word.length > 3 && word.endsWith('ies')) return plural(wordSounds(`${word.slice(0, -3)}y`));
  if (word.length > 3 && /(ch|sh|x|ss)es$/.test(word)) {
    return [...wordSounds(word.slice(0, -2)), 'AX', 'Z'];
  }
  if (word.length > 3 && /[sz]es$/.test(word)) return [...wordSounds(word.slice(0, -1)), 'AX', 'Z'];
  if (word.length > 3 && word.endsWith('s') && !/(ss|us|is|ous)$/.test(word)) {
    return plural(wordSounds(word.slice(0, -1)));
  }
  if (word.length > 3 && word.endsWith('ed') && !word.endsWith('eed') && hasVowel(word.slice(0, -2))) {
    const stem = wordSounds(restoreStem(word.slice(0, -2)));
    const last = stem[stem.length - 1];
    if (last === 'T' || last === 'D') return [...stem, 'AX', 'D'];
    return [...stem, VOICELESS.has(last) ? 'T' : 'D'];
  }
  if (word.length > 4 && word.endsWith('ing') && hasVowel(word.slice(0, -3))) {
    return [...wordSounds(restoreStem(word.slice(0, -3))), 'IH', 'NG'];
  }
  if (word.length > 4 && word.endsWith('ly') && hasVowel(word.slice(0, -2))) {
    return [...wordSounds(word.slice(0, -2)), 'L', 'IY'];
  }
  return applyRules(word);
}

const LETTER_NAMES: Readonly<Record<string, string>> = {
  a: 'EY', b: 'B IY', c: 'S IY', d: 'D IY', e: 'IY', f: 'EH F', g: 'JH IY', h: 'EY CH', i: 'AY',
  j: 'JH EY', k: 'K EY', l: 'EH L', m: 'EH M', n: 'EH N', o: 'OW', p: 'P IY', q: 'K Y UW',
  r: 'AA R', s: 'EH S', t: 'T IY', u: 'Y UW', v: 'V IY', w: 'D AH B AX L Y UW', x: 'EH K S',
  y: 'W AY', z: 'Z IY',
};

const ONES = [
  'zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven',
  'twelve', 'thirteen', 'fourteen', 'fifteen', 'sixteen', 'seventeen', 'eighteen', 'nineteen',
];
const TENS = ['twenty', 'thirty', 'forty', 'fifty', 'sixty', 'seventy', 'eighty', 'ninety'];

function integerWords(value: number): string[] {
  if (value < 20) return [ONES[value]];
  if (value < 100) {
    const rest = value % 10;
    return [TENS[Math.floor(value / 10) - 2], ...(rest ? [ONES[rest]] : [])];
  }
  const [size, name] = value < 1000 ? [100, 'hundred'] : value < 1e6 ? [1000, 'thousand'] : [1e6, 'million'];
  const rest = value % size;
  return [
    ...integerWords(Math.floor(value / size)),
    name,
    ...(rest ? integerWords(rest) : []),
  ];
}

const digitWords = (digits: string): string[] => [...digits].map((d) => ONES[Number(d)]);

/** A written number such as `42`, `3.5`, `1,000` or `10:30` → the words that are said. */
export function numberWords(token: string): string[] {
  const whole = (digits: string): string[] =>
    digits.length > 9 || (digits.length > 1 && digits.startsWith('0'))
      ? digitWords(digits)
      : integerWords(Number(digits));
  if (token.includes(':')) {
    return token.split(':').flatMap((part) => (part === '00' ? [] : whole(part)));
  }
  const [integer, ...decimals] = token.replaceAll(',', '').split('.');
  return [...whole(integer), ...decimals.flatMap((part) => ['point', ...digitWords(part)])];
}

const SYMBOLS: Readonly<Record<string, string>> = {
  '%': 'percent', '&': 'and', '@': 'at', '+': 'plus', '=': 'equals',
};

export const english: LanguageRules = {
  pronounce(token: string, { shouted }: TokenContext): Phoneme[] {
    if (/^\d/.test(token)) return numberWords(token).flatMap(wordSounds);
    if (token in SYMBOLS) return wordSounds(SYMBOLS[token]);
    const plain = token.normalize('NFD').replace(/\p{M}/gu, '').replaceAll('’', "'");
    const lower = plain.toLowerCase();
    // "PR" or "FPS" are said letter by letter.
    if (!shouted && /^[A-Z]{2,4}$/.test(plain) && !(lower in EXCEPTIONS)) {
      return [...lower].flatMap((letter) => sounds(LETTER_NAMES[letter]));
    }
    return wordSounds(lower.replace(/[^a-z']/g, ''));
  },
};
