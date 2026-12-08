// Every sentence the count mode shows or speaks, as { visible, spoken } pairs built from state (decision 0027), so the
// visible text and the live region can't drift. Each setup's own wording is its copy object; this module picks it and
// adds what every setup shares: control names, refusals and announcements. Plain Unicode, no KaTeX.
import type { SpokenLine } from '../guided/spokenLine.ts';
import { tableFoldAnnouncement } from '../guided/tableFold.ts';
import { countOf, ghostLine, lumpWords, presetNamed, type CountCopy, type CountTable } from './countCopy.ts';
import type { CountSetupId } from './countSetups.ts';
import { chartCovered, countSetupOf, spreadVisible, type CountAction, type CountRefusal, type CountState } from './countState.ts';
import { firstSixCopy, geometricMemoryCopy } from './geometricCopy.ts';
import { PICK_A_GUESS } from './guessGate.ts';
import { poissonRateCopy } from './poissonCopy.ts';
import { starsSlicesCopy } from './slicesCopy.ts';
import { line, spokenSentences } from './spokenParts.ts';

export { ghostLine, type CountTable };

/** The board's control names. Sentences that name a control quote these. */
export const COUNT_LABELS = {
	read: 'Read the bar for',
	tail: 'More than',
	spread: 'Show the spread',
	presets: 'Presets',
	check: 'Check',
} as const;

/** Said by a covered read pair, and drawn once for both. */
export const LOCKED_TEXT = 'Lock in your guess first.';

const COPY: Readonly<Record<CountSetupId, CountCopy>> = {
	'stars-slices': starsSlicesCopy,
	'poisson-rate': poissonRateCopy,
	'first-six': firstSixCopy,
	'geometric-memory': geometricMemoryCopy,
};

const copyOf = (state: CountState): CountCopy => COPY[state.setupId];

export const statusLine = (state: CountState): SpokenLine => copyOf(state).status(state);
export const boardLabel = (state: CountState): string => copyOf(state).boardLabel(state);
export const axisCaption = (state: CountState): string => copyOf(state).axisCaption(state);

/** What stands in the chart's place while the gate covers it. */
export function coveredText(state: CountState): string {
	const { cover } = copyOf(state);
	if (!cover) throw new Error(`CountBoard: setup "${state.setupId}" covers its chart but has no panel text`);
	return cover.panel(state);
}

// ---- Read pairs ----

export const readOutput = (state: CountState): string => `Reading the bar for ${copyOf(state).readTarget(state)}.`;

export function readButtonName(state: CountState, direction: 1 | -1): string {
	const { fewer, more } = copyOf(state).readButtons(state);
	return direction < 0 ? fewer : more;
}

function tailCopy(state: CountState): NonNullable<CountCopy['tail']> {
	const { tail } = copyOf(state);
	if (!tail) throw new Error(`CountBoard: setup "${state.setupId}" has no More than pair`);
	return tail;
}

export const tailOutput = (state: CountState): string => tailCopy(state).output(state);

export function tailButtonName(state: CountState, direction: 1 | -1): string {
	const { fewer, more } = tailCopy(state).buttons(state);
	return direction < 0 ? fewer : more;
}

export function refusalText(state: CountState, refusal: CountRefusal): string {
	switch (refusal) {
		case 'read-first':
			return 'This is the first bar.';
		case 'read-last':
			return `This is the last bar: ${lumpWords(state)}.`;
		case 'tail-first':
			return tailCopy(state).first(state);
		case 'tail-last':
			return tailCopy(state).last(state);
		case 'locked':
			return LOCKED_TEXT;
		case 'no-guess':
			return PICK_A_GUESS;
	}
}

/** "5 rolls", "1 flip": the Tries already missed slider's value, in the preset's own words. */
export const missedValueText = (state: CountState, count: number): string => countOf(state, count);
export const missedDescription = (state: CountState, count: number): string => `${countOf(state, count)} already missed`;

// ---- Readouts ----

export const readLine = (state: CountState): SpokenLine => copyOf(state).read(state);
export const meanLine = (state: CountState): SpokenLine | null => copyOf(state).mean(state);
export const spreadLine = (state: CountState): SpokenLine | null => (spreadVisible(state) ? copyOf(state).spread(state) : null);
/**
 * With tries already missed, μ + σ would run past the last column, so the μ and σ marks are hidden. This says so, as its
 * own readout whenever there are misses, before and after Check (decision 0027 item 19).
 */
export function missedNoticeLine(state: CountState): SpokenLine | null {
	const { missed } = countSetupOf(state);
	return missed && state.missed > 0 ? line(`The mean and spread marks show only with no misses: set ${missed.label} to 0 to see them.`) : null;
}
export const tallestLine = (state: CountState): SpokenLine | null => copyOf(state).tallest(state);
export const closingLine = (state: CountState): SpokenLine | null => copyOf(state).closing(state);

/** The readouts under the chart, in 0018's order: mean, spread (or the missed notice), ghost, tallest, read; then the closing line. */
export function readoutLines(state: CountState): SpokenLine[] {
	if (chartCovered(state)) return [];
	return [meanLine(state), spreadLine(state), missedNoticeLine(state), ghostLine(state), tallestLine(state), readLine(state), closingLine(state)].filter((found) => found !== null);
}

/** The answer to the guess, once Check has passed. */
export const verdictLine = (state: CountState): SpokenLine | null => (state.checked ? (copyOf(state).verdict?.(state) ?? null) : null);

/** Under the verdict, on a preset the guess wasn't about (decision 0027 item 19); shown, not announced. */
export const verdictScopeLine = (state: CountState): SpokenLine | null => (verdictLine(state) ? (copyOf(state).verdictScope?.(state) ?? null) : null);

// ---- Table ----

/** Null while the gate covers the chart: the table and its switch arrive with the chart. */
export const tableOf = (state: CountState): CountTable | null => (chartCovered(state) ? null : copyOf(state).table(state));

export const tableFoldBody = (state: CountState): SpokenLine => copyOf(state).tableBody(state);

// ---- Announcements ----

export const alreadyShowingLine = (state: CountState, presetId: string): string => `${presetNamed(state, presetId).label.spoken} is already showing.`;

/**
 * What the live region says once `action` has led to `state`; null when something else says it. `missedBefore` is the
 * tries missed when a slider run began: the missed notice is said only when a run leaves 0, so a walk doesn't repeat it.
 */
export function countAnnouncement(state: CountState, action: CountAction, missedBefore: number = state.missed): string | null {
	switch (action.type) {
		case 'missed':
			return spokenSentences(statusLine(state), readLine(state), missedBefore === 0 ? missedNoticeLine(state) : null);
		case 'dial':
			if (chartCovered(state)) {
				const moved = copyOf(state).cover?.moved;
				if (!moved) throw new Error(`CountBoard: setup "${state.setupId}" says nothing for a slider move while covered`);
				return moved(state);
			}
			return spokenSentences(statusLine(state), readLine(state));
		case 'read':
			return state.refusal ? refusalText(state, state.refusal) : readLine(state).spoken;
		case 'tail':
			return state.refusal ? refusalText(state, state.refusal) : spokenSentences(closingLine(state));
		case 'spread':
			// Turned on while the marks are hidden, the switch says why nothing appears.
			return spreadLine(state)?.spoken ?? (action.on ? missedNoticeLine(state)?.spoken : undefined) ?? 'Spread hidden.';
		case 'preset': {
			const mean = meanLine(state);
			// A board with no mean says the bar the preset changed instead.
			return mean ? spokenSentences(statusLine(state), mean, ghostLine(state)) : spokenSentences(statusLine(state), readLine(state));
		}
		case 'guess':
			// The radio says its own name and state.
			return null;
		case 'check':
			// A passed Check moves focus to the verdict, which is read there (decision 0019).
			return state.refusal ? refusalText(state, state.refusal) : null;
		case 'table':
			return tableFoldAnnouncement(action.open, tableFoldBody(state).spoken);
		case 'reset':
			return 'Board reset.';
	}
}
