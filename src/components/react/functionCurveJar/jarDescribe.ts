// Every sentence the doubling jar shows or speaks, as { visible, spoken } pairs. Before Check nothing says "log",
// "doublings", "≈", "Backward", "Log scale", "512", "1,024", "10ˣ" or "eˣ", or reads a count past night 6 (scanned in
// check-boards); a miss names the guessed night's count, which is the reader's own commit. After Check the jar reads
// half nights, Backward reads each target's log and Log scale reads one gridline per night. Every number goes through
// numbers.ts. Design and reasoning: decision 0026 (spec "Setup doubling-jar").
import { compareFractions, fraction, type Fraction } from '../boardMath.ts';
import { canShowAnswer } from '../guided/guided.ts';
import type { SpokenLine } from '../guided/spokenLine.ts';
import { tableFoldAnnouncement } from '../guided/tableFold.ts';
import { ROUNDED_VALUES_NOTE, type CurveTable } from '../functionCurve/curveTable.ts';
import { curveValue, labelFitsAcross } from '../functionCurve/model.ts';
import { exactNumber, numberLine, positionLine, type BoardNumber } from '../functionCurve/numbers.ts';
import { line, spokenAll } from '../functionCurve/rulerText.ts';
import { JAR_GUESS, JAR_PRESETS, TARGETS, backCurveOf, jarCurveOf, nightValue, type JarPreset, type JarPresetId, type JarStage } from './jarSetups.ts';
import { allowedNights, guessNightOf, jarCovered, jarPresetOf, nightOf, targetOf, type JarAction, type JarState } from './jarState.ts';

export const JAR_LABELS = {
	night: 'Night',
	guess: 'First night with at least 1,000 candies',
	target: 'Target candies',
	showAs: 'Show as',
	stages: { jar: 'Jar', backward: 'Backward', 'log-scale': 'Log scale' },
	check: 'Check',
	showAnswer: 'Show the answer',
	presets: 'Growth presets',
	presetsCaption: 'Growth',
} as const;

/** The jar's question in numbers: the count to reach, and Check's evidence nights either side of the answer. */
const GOAL = JAR_GUESS.goal;
const ANSWER_NIGHT = JAR_GUESS.nights[JAR_GUESS.answerIndex];
/** Night counts in words on Log scale: "ten doublings above 1". */
const NUMBER_WORDS = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve'] as const;

const num = (n: BoardNumber): SpokenLine => numberLine(n);
const whole = (value: number): SpokenLine => num(exactNumber(fraction(value, 1)));
const isExactly = (n: BoardNumber, value: number): boolean => n.kind === 'exact' && compareFractions(n.value, fraction(value, 1)) === 0;
/** "1 candy" when the count is exactly 1, else "candies". */
const candiesAfter = (n: BoardNumber): string => (isExactly(n, 1) ? 'candy' : 'candies');
const candiesOf = (count: number): SpokenLine => line(whole(count), count === 1 ? ' candy' : ' candies');

const jarValue = (preset: JarPreset, night: Fraction): BoardNumber => curveValue(jarCurveOf(preset), night);
/** The opening jar's count on a whole night, exact. */
const doublingCount = (night: number): BoardNumber => jarValue(JAR_PRESETS.doubling, fraction(night, 1));

// ---- Status, board label ----

export function statusLine(state: JarState): SpokenLine | null {
	if (!jarCovered(state)) return null;
	return line('Find the first night with at least ', whole(GOAL), ' candies: watch the jar double, set your guess, then press Check.');
}

export function boardLabel(state: JarState): SpokenLine {
	const preset = jarPresetOf(state);
	const night = positionLine(nightOf(state));
	if (jarCovered(state)) return line("The jar's candies on night ", night, `, doubling each night. Choose the night with the ${JAR_LABELS.night} slider, set ${JAR_LABELS.guess}, then press Check.`);
	switch (state.stage) {
		case 'jar':
			return line("The jar's candies on night ", night, `, ${preset.growth} each night. Choose the night with the ${JAR_LABELS.night} slider.`);
		case 'backward':
			return line(`Backward: the ${preset.backNoun} for `, candiesOf(targetOf(state)), `. Choose the target with the ${JAR_LABELS.target} slider.`);
		case 'log-scale':
			return line('The jar on a log scale, night ', night, `. Choose the night with the ${JAR_LABELS.night} slider.`);
	}
}

// ---- Readouts ----

/** "Night 6: 64 candies.", "Night 0: 1 candy.", "Night 9.5: ≈ 724.0773 candies." */
export function nightLine(state: JarState): SpokenLine {
	const value = jarValue(jarPresetOf(state), nightOf(state));
	return line('Night ', positionLine(nightOf(state)), ': ', num(value), ` ${candiesAfter(value)}.`);
}

/** Before Check, under the night: the goal is off the board. */
export const farAboveLine = (): SpokenLine => line(whole(GOAL), ' candies is far above the top of the board.');

/** "= 3" spoken "equals 3", or "≈ 9.9658" spoken "is about 9.9658" ("log base 2 of 1,000 is about 9.9658"). */
function logEquals(value: BoardNumber): SpokenLine {
	if (value.kind === 'exact') return line({ visible: '= ', spoken: 'equals ' }, num(value));
	return line({ visible: '', spoken: 'is ' }, num(value));
}

/**
 * Backward: "1,000 candies: log₂ 1,000 ≈ 9.9658 doublings.", "8 candies: log₂ 8 = 3 doublings exactly.",
 * "2 candies: log₁₀ 2 ≈ 0.3010 tenfolds.", "64 candies: log 64 ≈ 4.1589." An exact value says "exactly".
 */
export function backwardLineFor(preset: JarPreset, target: number): SpokenLine {
	const value = curveValue(backCurveOf(preset), fraction(target, 1));
	const unit = preset.step === null ? '' : ` ${isExactly(value, 1) ? preset.step.one : preset.step.many}`;
	const exactly = value.kind === 'exact' ? ' exactly' : '';
	return line(candiesOf(target), ': ', preset.logName, ' ', whole(target), ' ', logEquals(value), `${unit}${exactly}.`);
}

/**
 * Log scale: one gridline per night. "night 10 is 1,024, ten doublings above 1."; night 0 "is 1, on the night
 * axis." (log 1 = 0); a half night "is ≈ 724.0773, halfway between the gridlines for 512 and 1,024."
 */
export function logScaleLine(state: JarState): SpokenLine {
	const preset = jarPresetOf(state);
	if (preset.step === null) throw new Error(`FunctionCurveJar: Log scale is not drawn on "${preset.id}"`);
	const night = nightOf(state);
	const value = jarValue(preset, night);
	const opening = line('On a log scale each night climbs one gridline: night ', positionLine(night), ' is ', num(value));
	if (night.denominator !== 1) {
		const below = Math.floor(night.numerator / night.denominator);
		const gridlines = [below, below + 1].map((power) => num(jarValue(preset, fraction(power, 1))));
		return line(opening, ', halfway between the gridlines for ', gridlines[0], ' and ', gridlines[1], '.');
	}
	const n = night.numerator;
	if (n === 0) return line(opening, ', on the night axis.');
	return line(opening, `, ${NUMBER_WORDS[n]} ${n === 1 ? preset.step.one : preset.step.many} above 1.`);
}

/**
 * On a Log scale plane too narrow for some gridline labels, which are then left out, the counts of those gridlines:
 * "The board is too narrow to number the gridlines for 1,024 and 4,096." Null where every label fits.
 */
export function gridlinesLeftOutLine(state: JarState, planeSize: number): SpokenLine | null {
	if (jarCovered(state) || state.stage !== 'log-scale') return null;
	const yScale = jarPresetOf(state).logPlane?.yScale;
	if (yScale?.kind !== 'log') throw new Error('FunctionCurveJar: Log scale needs a log plane');
	const counts = yScale.labeled.map(whole).filter(({ visible }) => !labelFitsAcross(visible, planeSize));
	if (counts.length === 0) return null;
	const list = counts.flatMap((count, index) => [index === 0 ? '' : index === counts.length - 1 ? ' and ' : ', ', count]);
	return line('The board is too narrow to number the gridline', counts.length === 1 ? '' : 's', ' for ', ...list, '.');
}

export function readoutLines(state: JarState): readonly SpokenLine[] {
	if (jarCovered(state)) return [nightLine(state), farAboveLine()];
	switch (state.stage) {
		case 'jar':
			return [nightLine(state)];
		case 'backward':
			return [backwardLineFor(jarPresetOf(state), targetOf(state))];
		case 'log-scale':
			return [logScaleLine(state)];
	}
}

export function noticeLine(state: JarState): SpokenLine | null {
	if (state.notice === null) return null;
	return line(`Showing ${JAR_LABELS.stages.jar}: the log scale is drawn for Doubling and Tenfold only.`);
}

// ---- Check ----

/** "tenth" for 10: the doubling during which the jar passes the goal is the answer night's own. */
const ORDINAL_WORDS: Readonly<Record<number, string>> = { 7: 'seventh', 8: 'eighth', 9: 'ninth', 10: 'tenth', 11: 'eleventh', 12: 'twelfth' };
function ordinal(n: number): string {
	const word = ORDINAL_WORDS[n];
	if (word === undefined) throw new Error(`FunctionCurveJar: no ordinal word for ${n}`);
	return word;
}

/** "Night 9 holds 512 candies and night 10 holds 1,024, so the jar passes 1,000 during the tenth doubling." */
function verdictEvidence(): SpokenLine {
	return line(
		'Night ',
		whole(ANSWER_NIGHT - 1),
		' holds ',
		num(doublingCount(ANSWER_NIGHT - 1)),
		' candies and night ',
		whole(ANSWER_NIGHT),
		' holds ',
		num(doublingCount(ANSWER_NIGHT)),
		', so the jar passes ',
		whole(GOAL),
		` during the ${ordinal(ANSWER_NIGHT)} doubling.`,
	);
}

/** Check's verdict, or null while there is none. A miss names the guessed night's count, never a log. */
export function feedbackLine(state: JarState): SpokenLine | null {
	if (state.answerShown) return line('Here it is: night ', whole(ANSWER_NIGHT), '. ', verdictEvidence());
	if (state.checked) return line('Yes, night ', whole(ANSWER_NIGHT), '. ', verdictEvidence());
	if (!state.missShown) return null;
	const guess = guessNightOf(state);
	const count = doublingCount(guess);
	const where = guess < ANSWER_NIGHT ? line(' ', whole(GOAL), ' is still above that.') : line(' That is already past ', whole(GOAL), '; try an earlier night.');
	const nudge = canShowAnswer(state) ? ' You can now show the answer.' : '';
	return line('Not yet: night ', whole(guess), ' holds ', num(count), ' candies.', where, nudge);
}

// ---- Controls ----

export function presetsFor(state: JarState): readonly { id: JarPresetId; label: SpokenLine }[] {
	if (jarCovered(state)) return [];
	return Object.values(JAR_PRESETS).map((preset) => ({ id: preset.id, label: preset.label }));
}

/** "Tenfold: 10 to the x is already showing.": said when a press of the preset in view changes nothing. */
export const alreadyShowingLine = (id: JarPresetId): string => `${JAR_PRESETS[id].label.spoken} is already showing.`;

export type JarControlId = 'night' | 'target' | 'guess' | 'show-as' | 'check' | 'presets' | 'table';

/** The controls the tray draws now, in tray order: the guess before Check; Show as, presets and Target after. */
export function controlsFor(state: JarState): readonly JarControlId[] {
	const covered = jarCovered(state);
	const backward = !covered && state.stage === 'backward';
	const drawn: readonly (readonly [JarControlId, boolean])[] = [
		['night', !backward],
		['target', backward],
		['guess', covered],
		['show-as', !covered],
		['check', true],
		['presets', !covered],
		['table', true],
	];
	return drawn.filter(([, shown]) => shown).map(([id]) => id);
}

export const STAGE_OPTIONS: readonly { value: JarStage; label: string }[] = (['jar', 'backward', 'log-scale'] as const).map((value) => ({ value, label: JAR_LABELS.stages[value] }));

// ---- Table view ----

const CAPTION_GROWTH: Readonly<Record<JarPresetId, string>> = { doubling: 'doubling', tenfold: 'tenfold', 'base-e': 'base e' };
const BACKWARD_COLUMN: Readonly<Record<JarPresetId, string>> = { doubling: 'Doublings', tenfold: 'Tenfolds', 'base-e': 'Log' };

/** The whole nights the Night slider offers now, as night values. */
const wholeNights = (state: JarState): number[] => allowedNights(state).filter((index) => index % 2 === 0).map((index) => index / 2);
const hasRounded = (table: CurveTable): boolean => table.rows.some((row) => row.cells.some((cell) => cell.line.visible.includes('≈')));

function nightsTable(state: JarState): CurveTable {
	const preset = jarPresetOf(state);
	const rows = wholeNights(state).map((night) => ({ key: String(night), header: positionLine(nightValue(night * 2)), cells: [{ line: num(jarValue(preset, fraction(night, 1))) }] }));
	return { caption: line(`Candies on each whole night, ${CAPTION_GROWTH[preset.id]}`), columns: [line('Night'), line('Candies')], rows };
}

function backwardTable(state: JarState): CurveTable {
	const preset = jarPresetOf(state);
	const rows = TARGETS.map((target, index) => ({ key: String(index), header: whole(target), cells: [{ line: num(curveValue(backCurveOf(preset), fraction(target, 1))) }] }));
	const caption = preset.step === null ? line('Log of each target') : line(`${BACKWARD_COLUMN[preset.id]} to reach each target`);
	return { caption, columns: [line('Candies'), line(BACKWARD_COLUMN[preset.id])], rows };
}

export const jarTable = (state: JarState): CurveTable => (!jarCovered(state) && state.stage === 'backward' ? backwardTable(state) : nightsTable(state));

/** The body of the Table view announcement, after the shared opening. */
export function tableFoldBody(state: JarState): SpokenLine {
	const table = jarTable(state);
	const rounded = hasRounded(table) ? ROUNDED_VALUES_NOTE : '';
	if (!jarCovered(state) && state.stage === 'backward') {
		const preset = jarPresetOf(state);
		const targets = whole(TARGETS.length);
		const opening = preset.step === null ? line('It lists the log of each of the ', targets, ' targets.') : line(`It lists the ${preset.backNoun} for each of the `, targets, ' targets.');
		return line(opening, rounded);
	}
	return line('It lists the candies on each of the ', whole(table.rows.length), ' whole nights.', rounded);
}

// ---- Slider value texts ----

/** The guess states only its own value ("night 10"), so the spoiler scans may exempt it. */
export const guessFormat = (index: number): string => whole(JAR_GUESS.nights[index]).visible;
export const guessDescription = (index: number): string => `night ${whole(JAR_GUESS.nights[index]).spoken}`;

/** The Night slider: "9.5"; spoken with the night's own readout, "night 9.5, about 724.0773 candies". */
export const nightFormat = (state: JarState) => (position: number): string => positionLine(nightValue(allowedNights(state)[position])).visible;
export function nightDescription(state: JarState) {
	return (position: number): string => {
		const night = nightValue(allowedNights(state)[position]);
		const value = jarValue(jarPresetOf(state), night);
		return `night ${positionLine(night).spoken}, ${num(value).spoken} ${candiesAfter(value)}`;
	};
}

export const targetFormat = (position: number): string => whole(TARGETS[position]).visible;
export const targetDescription = (position: number): string => candiesOf(TARGETS[position]).spoken;

// ---- Announcements ----

/** What the live region says when an interaction ends; null when focus moves to the verdict. A notice comes first. */
export function announcementFor(state: JarState, action: JarAction): string | null {
	switch (action.type) {
		case 'guess':
			return `${JAR_LABELS.guess}: ${guessDescription(state.guessIndex)}.`;
		case 'night':
		case 'target':
		case 'stage':
		case 'preset': {
			const notice = noticeLine(state);
			return spokenAll(notice ? [notice, ...readoutLines(state)] : readoutLines(state));
		}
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
