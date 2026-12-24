// Every sentence the DistributionCurve island shows or speaks (decision 0035), as { visible, spoken } pairs built from
// state, so the visible text and the live region can't drift. Each setup's own wording is its copy object (busCopy.ts);
// this module picks it and adds what every setup shares: control names, the readout order, refusals and announcements.
import type { SpokenLine } from '../guided/spokenLine.ts';
import { tableFoldAnnouncement } from '../guided/tableFold.ts';
import { positionLine } from '../distributionBoard/chanceNumbers.ts';
import { PICK_A_GUESS } from '../distributionBoard/guessGate.ts';
import { EQUALS, line, spokenSentences } from '../distributionBoard/spokenParts.ts';
import type { TableCell } from '../distributionBoard/tableCell.ts';
import { betaFlipsCopy, betaSureCopy } from './betaCopy.ts';
import { busMemoryCopy, busWaitCopy } from './busCopy.ts';
import type { CurveSetupId } from './curveSetupIds.ts';
import { STAGE_LABELS } from './curveSetups.ts';
import { asksGuess, chanceBack, chartCovered, curveSetupOf, presetById, type CurveAction, type CurveRefusal, type CurveState } from './curveState.ts';
import { sandCopy } from './sandCopy.ts';
import { stairsCopy } from './stairsCopy.ts';

export { STAGE_LABELS };

export interface CurveTable {
	caption: SpokenLine;
	headers: readonly TableCell[];
	rows: readonly (readonly TableCell[])[];
}

/** The tray's sliders: over the axis' stops, and the two counts of flips. */
export type CurveSliderId = 'waited' | 'heads' | 'tails' | 'readAt' | 'from' | 'to';

type Say<T> = (state: CurveState) => T;

/** What one setup says. The readouts, table and stretch of a covered chart are never asked for. */
export interface CurveCopy {
	/** Spoken only: the figure's name, which calls each control what a screen reader hears. */
	boardLabel: Say<string>;
	status: Say<SpokenLine>;
	/** The axis title under the chart, and the height title above it, which a chart of bars leaves out. */
	titles: Say<{ unit: string; heightUnit?: string }>;
	/** The panel in the chart's place while the gate covers it, or null on a setup that never covers it. */
	cover: Say<string> | null;
	readouts: Say<SpokenLine[]>;
	/** The mean, spread and median lines, which the spread switch says when it turns on; null without that switch. */
	spread: Say<SpokenLine[]> | null;
	/** The shaded stretch's line, which From, To and Minutes already waited say; null on a setup that shades none. */
	stretch: Say<SpokenLine> | null;
	/** The one line `Read at` says where the readouts hold others it doesn't move; null where it says them all. */
	reading: Say<SpokenLine> | null;
	/** The flips seen and the curve they make, which Heads seen and Tails seen say; null on a setup without them. */
	counts: Say<SpokenLine> | null;
	verdict: Say<SpokenLine>;
	/** Under the verdict, off the preset the guess was about: which preset the verdict was for (0027 item 19). */
	scope: Say<SpokenLine | null>;
	table: Say<CurveTable>;
	/** The Table view announcement after its fixed opening. */
	tableBody: Say<SpokenLine>;
	/** A slider's stop as it shows it: "10 minutes", "beyond 40 minutes", "−0.5 heads", "1 tail". */
	stopText: (state: CurveState, control: CurveSliderId, index: number) => SpokenLine;
}

const COPY: Readonly<Record<CurveSetupId, CurveCopy>> = {
	'cdf-stairs': stairsCopy,
	'cdf-sand': sandCopy,
	'bus-wait': busWaitCopy,
	'bus-memory': busMemoryCopy,
	'beta-flips': betaFlipsCopy,
	'beta-sure': betaSureCopy,
};

const copyOf = (state: CurveState): CurveCopy => COPY[state.setupId];

/** The board's control names. Sentences that name a control quote these, and each value text starts with its name. */
export const controlLabels = {
	stage: 'Show as',
	waited: 'Minutes already waited',
	heads: 'Heads seen',
	tails: 'Tails seen',
	readAt: 'Read at',
	readBack: 'Read back from a chance',
	from: 'From',
	to: 'To',
	spread: 'Show the mean and spread',
	presets: 'Presets',
	check: 'Check',
} as const;

export const statusLine = (state: CurveState): SpokenLine => copyOf(state).status(state);
export const boardLabel = (state: CurveState): string => copyOf(state).boardLabel(state);
export const chartTitles = (state: CurveState): { unit: string; heightUnit?: string } => copyOf(state).titles(state);
export function coveredText(state: CurveState): string {
	const { cover } = copyOf(state);
	if (!cover) throw new Error(`DistributionCurve: setup "${state.setupId}" never covers its chart`);
	return cover(state);
}

/** The readouts under the chart, none while the gate covers it. */
export const readoutLines = (state: CurveState): SpokenLine[] => (chartCovered(state) ? [] : copyOf(state).readouts(state));

/** The verdict, once Check has passed; focus moves to it (decision 0019). */
export const feedbackLine = (state: CurveState): SpokenLine | null => (state.checked ? copyOf(state).verdict(state) : null);

/** Shown under the verdict, not announced, only off the preset the guess was about. */
export const scopeLine = (state: CurveState): SpokenLine | null => (state.checked ? copyOf(state).scope(state) : null);

/** Null while the gate covers the chart: the table and its switch arrive with the chart. */
export const tableOf = (state: CurveState): CurveTable | null => (chartCovered(state) ? null : copyOf(state).table(state));
export const tableFoldBody = (state: CurveState): SpokenLine => copyOf(state).tableBody(state);

/** Read back's two buttons. */
export const chanceButtons = { smaller: 'Smaller chance', larger: 'Larger chance' } as const;

/** "u = 0.5" / "u equals 0.5". */
const chanceName = (state: CurveState): SpokenLine => line('u', EQUALS, positionLine(chanceBack(state)));

/** Between Read back's buttons: the chance, and whether the chart is reading it. */
export const readBackOutput = (state: CurveState): SpokenLine => line(chanceName(state), state.reader === 'back' ? '.' : ', not in use yet.');

/** Said once, when the first press of either button puts Read back in use. */
export const readingBackLine = (state: CurveState): SpokenLine => line('Reading back from the chance ', chanceName(state), '.');

const REFUSALS: Readonly<Record<CurveRefusal, string>> = {
	'no-guess': PICK_A_GUESS,
	'first-chance': 'This is the smallest chance on the list.',
	'last-chance': 'This is the largest chance on the list.',
};
export const refusalText = (refusal: CurveRefusal): string => REFUSALS[refusal];

/**
 * A slider's value: shown "10 minutes", heard "From 10 minutes" (the name tells From from To), "10 minutes already
 * waited", "3 heads seen" or "reading at 2.5 heads".
 */
export function valueText(state: CurveState, control: CurveSliderId, index: number): SpokenLine {
	const shown = copyOf(state).stopText(state, control, index);
	if (control === 'waited') return { visible: shown.visible, spoken: `${shown.spoken} already waited` };
	if (control === 'heads' || control === 'tails') return { visible: shown.visible, spoken: `${shown.spoken} seen` };
	if (control === 'readAt') return { visible: shown.visible, spoken: `reading at ${shown.spoken}` };
	return { visible: shown.visible, spoken: `${controlLabels[control]} ${shown.spoken}` };
}

export const alreadyShowingLine = (state: CurveState, presetId: string): string =>
	`${presetById(curveSetupOf(state).presets, presetId, `DistributionCurve: setup "${state.setupId}"`).label.spoken} is already showing.`;

/** "To moved along to 12.5 minutes. " when a From move carried To, and the reverse (the density board's words, 0018 item 9). */
function pushSentence(previous: CurveState, next: CurveState, moved: 'from' | 'to'): string {
	if (moved === 'from' && next.to !== previous.to) return `To moved along to ${copyOf(next).stopText(next, 'to', next.to).spoken}. `;
	if (moved === 'to' && next.from !== previous.from) return `From moved back to ${copyOf(next).stopText(next, 'from', next.from).spoken}. `;
	return '';
}

/** What the spread switch says; a setup that offers the switch without its lines fails here rather than going silent. */
function spreadAnnouncement(state: CurveState, on: boolean): string {
	const { spread } = copyOf(state);
	if (!spread) throw new Error(`DistributionCurve: setup "${state.setupId}" has no mean and spread to say`);
	return on ? spokenSentences(...spread(state)) : 'Mean and spread hidden.';
}

function stretchLine(state: CurveState): SpokenLine {
	const { stretch } = copyOf(state);
	if (!stretch) throw new Error(`DistributionCurve: setup "${state.setupId}" has no shaded stretch to say`);
	return stretch(state);
}

function countsLine(state: CurveState): SpokenLine {
	const { counts } = copyOf(state);
	if (!counts) throw new Error(`DistributionCurve: setup "${state.setupId}" has no flips to say`);
	return counts(state);
}

function readingAnnouncement(state: CurveState): string {
	const { reading } = copyOf(state);
	return spokenSentences(...(reading ? [reading(state)] : readoutLines(state)));
}

/** Whether Read back came into use, or moved to another chance, from `state` to `next`. */
const readingBackChanged = (state: CurveState, next: CurveState): boolean => next.reader === 'back' && (state.reader === 'at' || state.readBack !== next.readBack);

/** A line said at once, led by the reading of the Read back run it would otherwise cut off; `state` is where that run began. */
const withCutReading = (state: CurveState, next: CurveState, said: string): string => (readingBackChanged(state, next) ? `${readBackAnnouncement(state, next)} ${said}` : said);

/**
 * What a press on the preset already showing says. It changes nothing, so a refusal stays in `state`, but the press
 * answers it. `cutRun` is where a Read back run still waiting to be said began, or null.
 */
export function alreadyShowingAnnouncement(cutRun: CurveState | null, state: CurveState, presetId: string): string {
	const said = alreadyShowingLine(state, presetId);
	return cutRun ? withCutReading(cutRun, { ...state, refusal: null }, said) : said;
}

/**
 * What a run of Read back presses says: the reading, led by a notice when `state`, where the run began, was still reading
 * at a value. A refusal cuts off the run's line, so it brings the reading along when the run changed it; on its own it
 * says only itself.
 */
function readBackAnnouncement(state: CurveState, next: CurveState): string {
	const startsReading = state.reader === 'at' && next.reader === 'back';
	const refusal = next.refusal ? refusalText(next.refusal) : null;
	if (refusal && !readingBackChanged(state, next)) return refusal;
	const reading = spokenSentences(startsReading ? readingBackLine(next) : null, ...readoutLines(next));
	return refusal ? `${reading} ${refusal}` : reading;
}

/**
 * What the live region says once `action` took `state` to `next`; null when something else says it. For a slider run,
 * `state` is the state when the run began, so a push made and undone inside one run isn't said; for Read back
 * presses, and for Table view when it cuts such a run short, the state that run began in (pressRun.ts).
 */
export function announcementFor(state: CurveState, action: CurveAction, next: CurveState): string | null {
	switch (action.type) {
		case 'from':
		case 'to':
			return chartCovered(next) ? null : `${pushSentence(state, next, action.type)}${stretchLine(next).spoken}`;
		case 'waited':
			return chartCovered(next) ? null : spokenSentences(statusLine(next), stretchLine(next));
		case 'stage':
			return spokenSentences(line(`${STAGE_LABELS[next.stage]}.`), ...readoutLines(next));
		case 'readAt':
			return chartCovered(next) ? null : readingAnnouncement(next);
		case 'readBack':
			return readBackAnnouncement(state, next);
		case 'spread':
			return chartCovered(next) ? null : spreadAnnouncement(next, action.on);
		case 'preset':
			return asksGuess(next) ? null : spokenSentences(statusLine(next), ...readoutLines(next));
		case 'guess':
			// The radio says its own name and state.
			return null;
		case 'check':
			// A passed Check moves focus to the verdict, which is read there (decision 0019).
			return next.refusal ? refusalText(next.refusal) : null;
		case 'table':
			return chartCovered(next) ? null : withCutReading(state, next, tableFoldAnnouncement(action.open, tableFoldBody(next).spoken));
		case 'reset':
			return 'Board reset.';
		case 'heads':
		case 'tails':
			return countsLine(next).spoken;
	}
}
