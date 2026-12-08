// How wide a chart label is (decision 0027): an upper bound from the glyphs and the label's font, measured in the
// browser. Its own small file because the clamped μ and σ labels on the published family boards need only this, not
// the rest of the support axis. Pure, so scripts/check-boards.mjs checks it against the CSS.

export type LabelKind = 'tick' | 'mark' | 'pair';

/** Pixels per rem at the default text size; a text scale multiplies every rem size. */
export const REM_PX = 16;
/** `.ms-cols-tick`: 0.8125rem in the tabular mono font, whose digits advance 0.632em. */
export const TICK_FONT_REM = 0.8125;
export const TICK_GLYPH_EM = 0.64;
/** `.ms-mark-label` and `.ms-span-label`: 0.8125rem, 600 weight, the UI font. */
export const MARK_FONT_REM = 0.8125;
/**
 * Upper bounds per glyph class, in em, over the advances measured in the browser: 0.656 for the widest digit, 0.303 for
 * a space, 0.695 for "≈", 0.324 for a parenthesis.
 */
export const MARK_EM = { digit: 0.66, letter: 0.68, space: 0.31, symbol: 0.7, punctuation: 0.33 } as const;
/** The pair grid's cells, "2,5": tabular digits advance 0.632em and the comma 0.252em. */
export const PAIR_FONT_REM = 0.75;
export const PAIR_EM = { digit: 0.64, comma: 0.26 } as const;

const MARK_SYMBOLS = new Set(['≈', '=', '+', 'μ', 'σ']);
const MARK_PUNCTUATION = new Set(['.', ',', ':', '(', ')']);
/** The ordinary space, and the no-break space chanceNumbers.ts holds "≈" to its number with. */
const MARK_SPACES = new Set([' ', '\u00a0']);

function markGlyphEm(glyph: string, text: string): number {
	if (/^\d$/u.test(glyph)) return MARK_EM.digit;
	if (MARK_SYMBOLS.has(glyph)) return MARK_EM.symbol;
	if (MARK_PUNCTUATION.has(glyph)) return MARK_EM.punctuation;
	if (MARK_SPACES.has(glyph)) return MARK_EM.space;
	if (/^\p{L}$/u.test(glyph)) return MARK_EM.letter;
	throw new Error(`labelWidths.labelWidthPx: no width class for "${glyph}" in "${text}"`);
}

function pairGlyphEm(glyph: string, text: string): number {
	if (/^\d$/u.test(glyph)) return PAIR_EM.digit;
	if (glyph === ',') return PAIR_EM.comma;
	throw new Error(`labelWidths.labelWidthPx: no width class for "${glyph}" in the pair "${text}"`);
}

/** A label's width by the model: glyph ems × font rem × 16 × scale, an upper bound. */
export function labelWidthPx(text: string, kind: LabelKind, scale = 1): number {
	if (!(scale > 0)) throw new Error(`labelWidths.labelWidthPx: the scale must be positive, got ${scale}`);
	const glyphs = Array.from(text);
	if (kind === 'tick') return glyphs.length * TICK_GLYPH_EM * TICK_FONT_REM * REM_PX * scale;
	const glyphEm = kind === 'mark' ? markGlyphEm : pairGlyphEm;
	const em = glyphs.reduce((sum, glyph) => sum + glyphEm(glyph, text), 0);
	return em * (kind === 'mark' ? MARK_FONT_REM : PAIR_FONT_REM) * REM_PX * scale;
}
