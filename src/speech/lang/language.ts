/** What a language has to provide so that text can drive the mouth (decision D6: English first). */
import type { Phoneme } from '../visemes';

export interface TokenContext {
  /** The whole text is in capitals, so capitals do not mark an abbreviation. */
  shouted: boolean;
}

export interface LanguageRules {
  /**
   * The sounds of one written token: a word (apostrophes included), a number such as `3.5` or
   * `1,000`, or one of the symbols `% & @ + =`. An empty list means the token is not said.
   */
  pronounce(token: string, context: TokenContext): Phoneme[];
}
