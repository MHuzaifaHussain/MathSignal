// Every sentence the chain board shows or speaks, as { visible, spoken } pairs. Before Check nothing names the rule:
// no "×", "times", "multiply", "product", "add", "tangent" or "close in" (scanned in check-boards); after Check the
// slopes line, the pass and the whole tangent read inner × outer (ruling 5). Every number goes through numbers.ts.
// Design and reasoning: decision 0026 (spec "Setup chain-of-rulers").
import { absoluteFraction, addFractions, compareFractions, divideFractions, fraction, multiplyFractions, subtractFractions, type Fraction } from '../boardMath.ts';
import { canShowAnswer } from '../guided/guided.ts';
import type { SpokenLine } from '../guided/spokenLine.ts';
import { tableFoldAnnouncement } from '../guided/tableFold.ts';
import { CHAIN_GUESS, CHAIN_LADDER, CHAIN_OPENING, CHAIN_PRESETS, chainGuessValue, linkPoint, linkSlope, type ChainLink, type ChainPreset, type ChainPresetId } from './chainSetups.ts';
import {
	allowedChainH,
	chainCovered,
	chainPointOf,
	chainPresetOf,
	chainRulersOf,
	drawsChainTangent,
	type ChainAction,
	type ChainState,
} from './chainState.ts';
import type { CurveTable } from './describe.ts';
import { offBoard, type BoardMiss, type Ruler } from './model.ts';
import { exactNumber, numberLine, positionLine, sizeLine } from './numbers.ts';
import { at, comparison, EQUALS, line, type Part } from './rulerText.ts';
import { pointValue } from './setups.ts';

const num = (value: Fraction): SpokenLine => numberLine(exactNumber(value));
const TIMES: SpokenLine = { visible: ' × ', spoken: ' times ' };
const LINK_NAMES: Readonly<Record<ChainLink, string>> = { inner: 'inner link', outer: 'outer link', whole: 'whole chain' };

export const CHAIN_LABELS = {
	showAs: 'Show as',
	links: { inner: 'Inner link', outer: 'Outer link', whole: 'Whole chain' },
	tangent: 'Tangent',
	guess: { visible: 'Your slope for the whole chain at x = 1', spoken: 'Your slope for the whole chain at x equals 1' },
	h: 'Ruler length h',
	check: 'Check',
	showAnswer: 'Show the answer',
	presets: 'Chain presets',
	presetsCaption: 'Chains',
} as const;

// ---- The parts of a sentence ----

/** The input's letter: x, or w on Loss chain. */
const inputOf = (preset: ChainPreset): string => preset.inner.variable;
/** The loss is named, never "y = …" (as the derivatives board's Loss): "loss 9". */
const namesLoss = (preset: ChainPreset): boolean => preset.id === 'loss-chain';
const outputName = (preset: ChainPreset): string => (namesLoss(preset) ? 'loss' : 'y');
/** A value: "u = 2" or "y = 4", or "loss 9". */
const valueIs = (name: string, value: Fraction): SpokenLine => (name === 'loss' ? line('loss ', num(value)) : line(name, EQUALS, num(value)));
const outputIs = (preset: ChainPreset, value: Fraction): SpokenLine => valueIs(outputName(preset), value);
/** True for two straight links: every ruler then gives the same three slopes. */
const isStraight = (f: ChainPreset['inner']): boolean => f.pieces.length === 1 && f.pieces[0].coefficients.length <= 2;

const questionPreset = (): ChainPreset => CHAIN_PRESETS[CHAIN_OPENING.preset];
const questionPoint = (): Fraction => pointValue(questionPreset().xIndex);

/** "x = 1, u = 2, y = 4": the point on all three links. */
function pointCoordinates(preset: ChainPreset, x: Fraction): SpokenLine {
	const u = linkPoint(preset, 'inner', x).y;
	return line(at(inputOf(preset), x), ', ', valueIs('u', u), ', ', outputIs(preset, linkPoint(preset, 'whole', x).y));
}

export const pointLabel = (state: ChainState): string => `Point ${inputOf(chainPresetOf(state))}`;

// ---- Status, board label, h note ----

export function statusLine(state: ChainState): SpokenLine | null {
	if (!chainCovered(state)) return null;
	return line("Find the whole chain's slope exactly at ", at(inputOf(questionPreset()), questionPoint()), ': try rulers in each view, set your guess, then press Check.');
}

export function boardLabel(state: ChainState): SpokenLine {
	const preset = chainPresetOf(state);
	const opening = line('The chain ', preset.whole.name, `, shown as the ${LINK_NAMES[state.link]}, with a ruler from `, at(inputOf(preset), chainPointOf(state)), '.');
	if (!chainCovered(state)) return line(opening, ` Move the point with the ${pointLabel(state)} slider and choose the ruler with Ruler length h.`);
	return line(opening, ' Choose the view with Show as and the ruler with the Ruler length h slider, set ', CHAIN_LABELS.guess, ', then press Check.');
}

/** The note under the h slider: why h = 0 is missing, and before Check that shorter rulers come later. */
export function hNote(state: ChainState): SpokenLine {
	const first = line('h', EQUALS, '0 is left out: rise 0 over run 0 has no value.');
	return chainCovered(state) ? line(first, ' Shorter rulers appear after Check.') : first;
}

// ---- Readouts ----

/** Line A: "Point: x = 1, u = 2, y = 4.", the same in every view. */
export function pointLine(state: ChainState): SpokenLine {
	return line('Point: ', pointCoordinates(chainPresetOf(state), chainPointOf(state)), '.');
}

const riseRunSlope = (r: Ruler, run: SpokenLine): SpokenLine => line('rise ', num(r.rise), ' over run ', run, ', slope ', num(r.slope), '.');

/** Line B: the current link's ruler. */
export function rulerLine(state: ChainState): SpokenLine {
	const preset = chainPresetOf(state);
	const r = chainRulersOf(state);
	const to = line('Ruler to ', at(inputOf(preset), r.inner.end.x), ': ');
	switch (state.link) {
		case 'inner': {
			const values = r.outer === null ? line('u is ', num(r.inner.start.y), ' at both ends, ') : line('u goes from ', num(r.inner.start.y), ' to ', num(r.inner.end.y), ', ');
			return line(to, values, riseRunSlope(r.inner, positionLine(r.inner.run)));
		}
		case 'outer':
			if (r.outer === null) return line("The inner link didn't move, so the outer ruler has no length and no slope.");
			return line('Ruler from ', valueIs('u', r.outer.start.x), ' to ', valueIs('u', r.outer.end.x), ': ', riseRunSlope(r.outer, num(r.outer.run)));
		case 'whole':
			return line(to, `${outputName(preset)} goes from `, num(r.whole.start.y), ' to ', num(r.whole.end.y), ', ', riseRunSlope(r.whole, positionLine(r.whole.run)));
	}
}

/** The current link's ruler, or null on the outer link when Δu = 0. */
function linkRuler(state: ChainState): Ruler | null {
	const r = chainRulersOf(state);
	return r[state.link];
}

/** The edge sentence, when the current link's ruler ends off its view. */
export function edgeLine(state: ChainState): SpokenLine | null {
	const preset = chainPresetOf(state);
	const r = linkRuler(state);
	if (r === null || !offBoard(preset.views[state.link].view, r.end)) return null;
	const across = state.link === 'outer' ? 'u' : inputOf(preset);
	const up = state.link === 'inner' ? valueIs('u', r.end.y) : outputIs(preset, r.end.y);
	return {
		visible: `The ruler's other end, (${num(r.end.x).visible}, ${num(r.end.y).visible}), is off the board.`,
		spoken: line("The ruler's other end, at ", valueIs(across, r.end.x), ', ', up, ', is off the board.').spoken,
	};
}

/** The slopes line, in every view: three slopes before Check, inner × outer = whole after. */
export function slopesLine(state: ChainState): SpokenLine {
	const r = chainRulersOf(state);
	if (r.outer === null) return line('Inner 0: the whole ruler is flat, slope 0.');
	if (chainCovered(state)) return line("This ruler's slopes: inner ", num(r.inner.slope), ', outer ', num(r.outer.slope), ', whole ', num(r.whole.slope), '.');
	const product = line('Inner ', num(r.inner.slope), TIMES, 'outer ', num(r.outer.slope), EQUALS, 'whole ', num(r.whole.slope), '.');
	const preset = chainPresetOf(state);
	return isStraight(preset.inner) && isStraight(preset.outer) ? line(product, ' Straight links: every ruler gives the same slopes.') : product;
}

/** "2 × 4", or "2 × (−6)": a negative right-hand factor in brackets, spoken "2 times minus 6". */
function productOf(left: Fraction, right: Fraction): SpokenLine {
	const rightText = num(right);
	const bracketed = right.numerator < 0 ? { visible: `(${rightText.visible})`, spoken: rightText.spoken } : rightText;
	return line(num(left), TIMES, bracketed);
}

function wholeMiss(rulerSlope: Fraction, tangent: Fraction): BoardMiss {
	const gap = subtractFractions(rulerSlope, tangent);
	const order = compareFractions(gap, fraction(0, 1));
	if (order === 0) return { kind: 'matches' };
	return { kind: order > 0 ? 'above' : 'below', size: exactNumber(absoluteFraction(gap)) };
}

/** On the loss: which way a step to the right moves it. */
function lossDirection(slope: Fraction): string {
	const sign = Math.sign(slope.numerator);
	if (sign === 0) return ' The loss is flat here.';
	return ` A step to the right ${sign < 0 ? 'lowers' : 'raises'} the loss.`;
}

/** Line C, with the Tangent switch on after Check: the current link's tangent. */
export function tangentLine(state: ChainState): SpokenLine | null {
	if (!drawsChainTangent(state)) return null;
	const preset = chainPresetOf(state);
	const x = chainPointOf(state);
	const where = at(inputOf(preset), x);
	const u = linkPoint(preset, 'inner', x).y;
	switch (state.link) {
		case 'inner':
			return line('Tangent of the inner link at ', where, ': slope ', num(linkSlope(preset.inner, x)), '.');
		case 'outer':
			return line('Tangent of the outer link at ', valueIs('u', u), ': slope ', num(linkSlope(preset.outer, u)), '.');
		case 'whole': {
			const inner = linkSlope(preset.inner, x);
			const outer = linkSlope(preset.outer, u);
			const whole = linkSlope(preset.whole, x);
			if (compareFractions(whole, multiplyFractions(inner, outer)) !== 0) throw new Error(`FunctionCurveChain: ${preset.id}'s whole tangent at ${num(x).visible} is not inner × outer`);
			const opening = line('Tangent of the whole chain at ', where, ': slope ', num(whole), ', which is ', productOf(inner, outer), '.');
			if (namesLoss(preset)) return line(opening, lossDirection(whole));
			return line(opening, comparison(exactNumber(chainRulersOf(state).whole.slope), wholeMiss(chainRulersOf(state).whole.slope, whole)));
		}
	}
}

/** Lines A and B, the edge sentence, the slopes line and the tangent, in that order. */
export function readoutLines(state: ChainState): readonly SpokenLine[] {
	return [pointLine(state), rulerLine(state), edgeLine(state), slopesLine(state), tangentLine(state)].filter((entry): entry is SpokenLine => entry !== null);
}

// ---- Check ----

/** The two named wrong answers: the outer slope read at x instead of u (4), and the slopes added (6). */
function namedMisses(): { atX: number; added: number } {
	const preset = questionPreset();
	const x = questionPoint();
	const u = linkPoint(preset, 'inner', x).y;
	const inner = linkSlope(preset.inner, x);
	const indexOf = (value: Fraction): number => {
		const index = divideFractions(value, CHAIN_GUESS.step);
		if (index.denominator !== 1) throw new Error(`FunctionCurveChain: the wrong answer ${num(value).visible} is not on the guess grid`);
		return index.numerator;
	};
	return { atX: indexOf(multiplyFractions(linkSlope(preset.outer, x), inner)), added: indexOf(addFractions(linkSlope(preset.outer, u), inner)) };
}

function verdictEvidence(): SpokenLine {
	const preset = questionPreset();
	const x = questionPoint();
	const u = linkPoint(preset, 'inner', x).y;
	const inner = linkSlope(preset.inner, x);
	const outer = linkSlope(preset.outer, u);
	return line("Every ruler's whole slope is its inner slope times its outer slope, and those close in on ", num(inner), ' and ', num(outer), ': ', productOf(inner, outer), EQUALS, num(linkSlope(preset.whole, x)), '.');
}

/** Check's verdict, or null while there is none. */
export function feedbackLine(state: ChainState): SpokenLine | null {
	const answer = positionLine(chainGuessValue(CHAIN_GUESS.answerIndex));
	if (state.answerShown) return line('Here it is: ', answer, '. ', verdictEvidence());
	if (state.checked) return line('Yes, ', answer, '. ', verdictEvidence());
	if (!state.missShown) return null;
	const nudge = canShowAnswer(state) ? ' You can now show the answer.' : '';
	const preset = questionPreset();
	const x = questionPoint();
	const misses = namedMisses();
	if (state.guessIndex === misses.atX) {
		return line('Not yet: the outer link sees ', valueIs('u', linkPoint(preset, 'inner', x).y), ', not ', num(x), '. Look at the Outer link view: where does its point sit?', nudge);
	}
	const guess = positionLine(chainGuessValue(state.guessIndex));
	if (state.guessIndex === misses.added) return line('Not yet: ', guess, " adds the two slopes. Compare one ruler's whole slope with its inner and outer slopes.", nudge);
	return line('Not yet: ', guess, ' is not where the whole rulers close in. Rulers to the right and left of ', at(inputOf(preset), x), ' bracket it.', nudge);
}

// ---- Controls ----

export function presetsFor(state: ChainState): readonly { id: ChainPresetId; label: SpokenLine }[] {
	if (chainCovered(state)) return [];
	return Object.values(CHAIN_PRESETS).map((preset) => ({ id: preset.id, label: preset.label }));
}

/** "Gears: 2 times 3 x at 0 is already showing.": said when a press of the preset in view changes nothing. */
export const alreadyShowingLine = (id: ChainPresetId): string => `${CHAIN_PRESETS[id].label.spoken} is already showing.`;

export type ChainControlId = 'guess' | 'point' | 'h' | 'show-as' | 'check' | 'presets' | 'tangent' | 'table';

/** The controls the tray draws now, in tray order: the guess before Check; Point x, presets and Tangent after. */
export function controlsFor(state: ChainState): readonly ChainControlId[] {
	const covered = chainCovered(state);
	const drawn: readonly (readonly [ChainControlId, boolean])[] = [
		['guess', covered],
		['point', !covered],
		['h', true],
		['show-as', true],
		['check', true],
		['presets', !covered],
		['tangent', !covered],
		['table', true],
	];
	return drawn.filter(([, shown]) => shown).map(([id]) => id);
}

// ---- Table view ----

const missCell = (result: BoardMiss): SpokenLine => (result.kind === 'matches' ? line('matches') : line(sizeLine(result.size), ` ${result.kind}`));
/** True when the table compares each whole ruler with the whole chain's tangent: the switch is on after Check. */
const tableShowsMiss = (state: ChainState): boolean => drawsChainTangent(state);

/** The rulers at another h from the same point, for the table's rows. */
const chainRulersOfAt = (state: ChainState, hIndex: number) => chainRulersOf({ ...state, hIndex });

export function chainTable(state: ChainState): CurveTable {
	const preset = chainPresetOf(state);
	const x = chainPointOf(state);
	const withMiss = tableShowsMiss(state);
	const tangent = linkSlope(preset.whole, x);
	const columns: Part[] = withMiss ? ['h', 'Whole', 'Miss'] : ['h', 'Inner', 'Outer', 'Whole'];
	const rows = allowedChainH(state).map((hIndex) => {
		const h = CHAIN_LADDER[hIndex];
		const r = chainRulersOfAt(state, hIndex);
		const cells = withMiss
			? [num(r.whole.slope), missCell(wholeMiss(r.whole.slope, tangent))]
			: [num(r.inner.slope), r.outer === null ? line('none') : num(r.outer.slope), num(r.whole.slope)];
		return { key: String(hIndex), header: line(positionLine(h), hIndex === state.hIndex ? ' (shown)' : ''), cells: cells.map((cell) => ({ line: cell })) };
	});
	return { caption: line('Rulers of length h from ', at(inputOf(preset), x), ' through ', preset.whole.name), columns: columns.map((column) => line(column)), rows };
}


/** The body of the Table view announcement, after the shared opening. */
export function tableFoldBody(state: ChainState): SpokenLine {
	const preset = chainPresetOf(state);
	const opening = line(`It lists the ${allowedChainH(state).length} rulers from `, at(inputOf(preset), chainPointOf(state)));
	if (tableShowsMiss(state)) return line(opening, ", with the whole slope of each and how far it misses the whole chain's tangent.");
	return line(opening, ', with the inner, outer and whole slope of each.');
}

// ---- Slider value text ----

export const guessFormat = (index: number): string => positionLine(chainGuessValue(index)).visible;
/** The guess states only its own value ("your slope 8.5"), so the spoiler scans may exempt it. */
export const guessDescription = (index: number): string => `your slope ${positionLine(chainGuessValue(index)).spoken}`;

export const hFormat = (state: ChainState) => (position: number): string => positionLine(CHAIN_LADDER[allowedChainH(state)[position]]).visible;
export function hDescription(state: ChainState) {
	return (position: number): string => {
		const h = CHAIN_LADDER[allowedChainH(state)[position]];
		return line('h', EQUALS, positionLine(h), ', ruler to ', at(inputOf(chainPresetOf(state)), addFractions(chainPointOf(state), h))).spoken;
	};
}

export const pointFormat = (xIndex: number): string => positionLine(pointValue(xIndex)).visible;
export function pointDescription(state: ChainState) {
	return (xIndex: number): string => pointCoordinates(chainPresetOf(state), pointValue(xIndex)).spoken;
}

// ---- Announcements ----

const spokenAll = (lines: readonly SpokenLine[]) => lines.map((entry) => entry.spoken).join(' ');

/** What the live region says when an interaction ends; null when the control speaks for itself or focus moves. */
export function announcementFor(state: ChainState, action: ChainAction): string | null {
	switch (action.type) {
		case 'guess':
			return line(CHAIN_LABELS.guess, ': ', positionLine(chainGuessValue(state.guessIndex)), '.').spoken;
		case 'h':
			return spokenAll(readoutLines(state).slice(1));
		case 'point':
		case 'link':
		case 'preset':
			return spokenAll(readoutLines(state));
		case 'tangent':
			return tangentLine(state)?.spoken ?? null;
		case 'check':
		case 'show-answer':
			// Once checked, focus moves to the verdict, which is read there (decision 0019).
			return state.checked ? null : (feedbackLine(state)?.spoken ?? null);
		case 'table':
			return tableFoldAnnouncement(action.open, tableFoldBody(state).spoken);
		case 'reset':
			return statusLine(state)?.spoken ?? null;
	}
}

