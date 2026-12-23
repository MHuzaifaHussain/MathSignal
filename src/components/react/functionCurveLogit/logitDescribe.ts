// Every sentence the sigmoid-logit board shows or speaks, as { visible, spoken } pairs. Before Check nothing names the
// tangent, the logit, the odds, the loss or the answer (scanned in check-boards). The sigmoid is always "sigmoid(z)",
// spoken "sigmoid of z". Every number goes through numbers.ts: what is exact comes from p, and "≈" marks what is not.
// Design and reasoning: decision 0034.
import { fraction, type Fraction } from '../boardMath.ts';
import { ROUNDED_VALUES_NOTE, numberCell, tableCell, type CurveCell, type CurveTable } from '../functionCurve/curveTable.ts';
import { LOGIT_FAMILY_CURVES } from '../functionCurve/floatCurves.ts';
import { equalsLine, listLine, numberLine, positionLine, type BoardNumber } from '../functionCurve/numbers.ts';
import { EQUALS, at, comparison, hNoteLine, line, missCell, movePointSentence, showsRise } from '../functionCurve/rulerText.ts';
import { canShowAnswer } from '../guided/guided.ts';
import type { SpokenLine } from '../guided/spokenLine.ts';
import { TABLE_FOLD_LABEL, tableFoldAnnouncement } from '../guided/tableFold.ts';
import { complement, logitNumbers, oddsOf, preCheckSlopes, sigmoidRuler, zOf, type LogitNumbers, type LogitOutcome } from './logitModel.ts';
import { LOGIT_SETUP, PROBABILITY_LADDER, QUESTION_P_INDEX, logitGuessValue, type LogitStage } from './logitSetups.ts';
import { allowedLogitH, logitCovered, type LogitAction, type LogitState } from './logitState.ts';

const SIGMOID: SpokenLine = { visible: 'sigmoid(z)', spoken: 'sigmoid of z' };
const LOGIT = LOGIT_FAMILY_CURVES.logit.name;
const TIMES: SpokenLine = { visible: ' × ', spoken: ' times ' };
const MINUS: SpokenLine = { visible: ' − ', spoken: ' minus ' };

const QUESTION_P = PROBABILITY_LADDER[QUESTION_P_INDEX];
/** Where the sigmoid is steepest, and where a guess of 0.25 would be right. */
const STEEPEST_P = fraction(1, 2);

const pOf = (state: LogitState): Fraction => PROBABILITY_LADDER[state.pIndex];
const guessLine = (index: number): SpokenLine => positionLine(logitGuessValue(index));

// ---- The parts of a sentence ----

/** "sigmoid(z) = 0.75": how a sentence names the point. */
const sigmoidIs = (p: Fraction): SpokenLine => line(SIGMOID, EQUALS, positionLine(p));
/** "z ≈ 1.0986", or "z = 0" at p = 0.5, where it is exact. */
const zIs = (z: BoardNumber): SpokenLine => line('z ', equalsLine(z));
/** " (y = 1)", spoken ", y equals 1". */
const outcomeValue = (y: LogitOutcome): SpokenLine => ({ visible: ` (y = ${y})`, spoken: `, y equals ${y}` });
const OUTCOME_WORDS: Readonly<Record<LogitOutcome, string>> = { 1: 'rained', 0: 'stayed dry' };
/** "It rained (y = 1)", or "it rained (y = 1)" inside a sentence. */
const outcomePhrase = (subject: 'It' | 'it', y: LogitOutcome): SpokenLine => line(`${subject} ${OUTCOME_WORDS[y]}`, outcomeValue(y));

// ---- Control names ----

export const LOGIT_LABELS = {
	guess: line('Your slope where ', sigmoidIs(QUESTION_P)),
	h: 'Ruler length h',
	point: 'Probability p',
	check: 'Check',
	showAnswer: 'Show the answer',
	showAs: 'Show as',
	stages: { ruler: 'Ruler', tangent: 'Tangent', logit: 'Logit', loss: 'Loss' } satisfies Record<LogitStage, string>,
	outcome: 'Outcome',
	outcomes: { 1: outcomePhrase('It', 1), 0: outcomePhrase('It', 0) } satisfies Record<LogitOutcome, SpokenLine>,
} as const;

export type LogitSliderKey = 'guess' | 'h' | 'point';
export type LogitControlId = LogitSliderKey | 'show-as' | 'outcome' | 'check' | 'table';

/**
 * What a screen reader calls each control, a choice's legend before its options. A slider with a spoken label keeps its
 * visible label first (TraySlider, WCAG 2.5.3); an Outcome option's spoken form replaces its text.
 */
export const controlNames: Readonly<Record<LogitControlId, readonly string[]>> = {
	guess: [`${LOGIT_LABELS.guess.visible}, ${LOGIT_LABELS.guess.spoken}`],
	h: [LOGIT_LABELS.h],
	point: [LOGIT_LABELS.point],
	'show-as': [LOGIT_LABELS.showAs, ...LOGIT_SETUP.stages.map((stage) => LOGIT_LABELS.stages[stage])],
	outcome: [LOGIT_LABELS.outcome, ...LOGIT_SETUP.outcomes.map((y) => LOGIT_LABELS.outcomes[y].spoken)],
	check: [LOGIT_LABELS.check, LOGIT_LABELS.showAnswer],
	table: [TABLE_FOLD_LABEL],
};

const drawsRuler = (stage: LogitStage): boolean => stage === 'ruler' || stage === 'tangent';

/** The controls the tray draws now, in tray order. */
export function controlsFor(state: LogitState): readonly LogitControlId[] {
	const covered = logitCovered(state);
	const drawn: readonly (readonly [LogitControlId, boolean])[] = [
		['guess', covered],
		['point', !covered],
		['h', drawsRuler(state.stage)],
		['show-as', !covered],
		['outcome', state.stage === 'loss'],
		['check', covered],
		['table', true],
	];
	return drawn.filter(([, shown]) => shown).map(([id]) => id);
}

// ---- Status, board label, notes ----

export function statusLine(state: LogitState): SpokenLine | null {
	if (!logitCovered(state)) return null;
	return line('Find the slope where ', sigmoidIs(QUESTION_P), ': try rulers on both sides, set your guess, then press Check.');
}

export function boardLabel(state: LogitState): SpokenLine {
	const p = pOf(state);
	const movePoint = ` Move the point with the ${LOGIT_LABELS.point} slider`;
	switch (state.stage) {
		case 'ruler':
		case 'tangent': {
			const opening = line('The curve ', SIGMOID, ' with a ruler from the point where it equals ', positionLine(p), '.');
			if (!logitCovered(state)) return line(opening, movePointSentence(LOGIT_LABELS.point));
			return line(opening, ` Choose the ruler with the ${LOGIT_LABELS.h} slider, set `, LOGIT_LABELS.guess, ', then press Check.');
		}
		case 'logit':
			return line('The curve ', LOGIT, ' with its tangent at ', at('p', p), '.', movePoint, '.');
		case 'loss':
			return line('The loss if ', outcomePhrase('it', state.outcome), ', along z, with its tangent where ', sigmoidIs(p), '.', movePoint, ` and choose the outcome with ${LOGIT_LABELS.outcome}.`);
	}
}

/** The note under the h slider, the ruler boards' own. */
export const hNote = (state: LogitState): SpokenLine => hNoteLine(logitCovered(state));

/** The handwritten note, on the Tangent stage only. */
export function chalkNote(state: LogitState): { long: string; short: string } | null {
	return state.stage === 'tangent' ? { long: 'flatter as p nears 0 or 1', short: 'flatter near 0 and 1' } : null;
}

// ---- Readouts ----

/** "Point: z ≈ 1.0986, sigmoid(z) = 0.75." */
const pointLine = (p: Fraction, { z }: LogitNumbers): SpokenLine => line('Point: ', zIs(z), ', ', sigmoidIs(p), '.');

/** "Ruler to z ≈ 2.0986: rise ≈ 0.1408 over run 1, slope ≈ 0.1408.": a short ruler states its slope only. */
function rulerLine(state: LogitState): SpokenLine {
	const ruler = sigmoidRuler(pOf(state), LOGIT_SETUP.hLadder[state.hIndex]);
	const measured = showsRise(ruler) ? line('rise ', numberLine(ruler.rise), ' over run ', positionLine(ruler.run), ', ') : '';
	return line('Ruler to ', zIs(ruler.end), ': ', measured, 'slope ', numberLine(ruler.slope), '.');
}

/** "Tangent at z ≈ 1.0986: slope 0.1875, which is 0.75 × 0.25.", then how this ruler's slope compares. */
function tangentLine(p: Fraction, { z, tangentSlope, slope, miss }: LogitNumbers): SpokenLine {
	const product = line(positionLine(p), TIMES, positionLine(complement(p)));
	return line('Tangent at ', zIs(z), ': slope ', numberLine(tangentSlope), ', which is ', product, '.', comparison(slope, miss));
}

const oddsLine = (p: Fraction): SpokenLine => {
	const { forOne, againstOne } = oddsOf(p);
	return line(`${forOne} to ${againstOne}`);
};

/** "p = 0.75: odds 3 to 1, logit ≈ 1.0986." */
const logitLine = (p: Fraction, { logit }: LogitNumbers): SpokenLine => line(at('p', p), ': odds ', oddsLine(p), ', logit ', numberLine(logit), '.');

/** "Tangent of logit(p) at p = 0.75: slope 16/3 ≈ 5.3333, which is 1 ÷ (0.75 × 0.25)." */
function logitTangentLine(p: Fraction, { logitSlope }: LogitNumbers): SpokenLine {
	const left = positionLine(p);
	const right = positionLine(complement(p));
	const reciprocal: SpokenLine = {
		visible: `1 ÷ (${left.visible} × ${right.visible})`,
		spoken: `1 divided by the product of ${left.spoken} and ${right.spoken}`,
	};
	return line('Tangent of ', LOGIT, ' at ', at('p', p), ': slope ', numberLine(logitSlope), ', which is ', reciprocal, '.');
}

/** "It rained (y = 1). At p = 0.75 the loss is −log 0.75 ≈ 0.2877; its slope along z is 0.75 − 1 = −0.25." */
function lossLine(p: Fraction, y: LogitOutcome, { loss, lossSlope }: LogitNumbers): SpokenLine {
	// The chance the model gave to what happened: p when y = 1, 1 − p when y = 0.
	const chance = positionLine(y === 1 ? p : complement(p));
	const logOfChance = line({ visible: '−log ', spoken: 'minus log ' }, chance, { visible: ' ', spoken: ', ' }, numberLine(loss));
	const difference = line(positionLine(p), MINUS, `${y}`, { visible: ' = ', spoken: ', which equals ' }, numberLine(lossSlope));
	return line(outcomePhrase('It', y), '. At ', at('p', p), ' the loss is ', logOfChance, '; its slope along z is ', difference, '.');
}

/** The stage's lines, the point (or its odds) first. */
export function readoutLines(state: LogitState): readonly SpokenLine[] {
	const p = pOf(state);
	const numbers = logitNumbers(state);
	switch (state.stage) {
		case 'ruler':
			return [pointLine(p, numbers), rulerLine(state)];
		case 'tangent':
			return [pointLine(p, numbers), rulerLine(state), tangentLine(p, numbers)];
		case 'logit':
			return [logitLine(p, numbers), logitTangentLine(p, numbers)];
		case 'loss':
			return [pointLine(p, numbers), lossLine(p, state.outcome, numbers)];
	}
}

// ---- Check ----

/** After "Yes, 0.1875." or "Here it is: 0.1875.": what the pre-Check rulers showed, and the product behind the answer. */
function verdictEvidence(answer: SpokenLine): SpokenLine {
	const { right, left } = preCheckSlopes();
	const product = line(positionLine(QUESTION_P), TIMES, positionLine(complement(QUESTION_P)));
	return line(' Rulers to the right gave ', listLine(right), '; rulers to the left gave ', listLine(left), '. Both sides close in on ', answer, ', which is ', product, '.');
}

function missLine(guessIndex: number): SpokenLine {
	const guess = guessLine(guessIndex);
	if (guessIndex === LOGIT_SETUP.guess.missHintIndex) {
		return line('Not yet: ', guess, ' is the slope at ', zIs(zOf(STEEPEST_P)), ', where ', sigmoidIs(STEEPEST_P), '. Here the curve has started to flatten: compare a ruler to the right with one to the left.');
	}
	return line('Not yet: ', guess, ' is not where the rulers close in. The slope where ', sigmoidIs(QUESTION_P), ' sits between the left and right rulers.');
}

/** Check's verdict, or null while there is none. It stays on screen after Check, wherever the point and stage go. */
export function feedbackLine(state: LogitState): SpokenLine | null {
	if (state.checked) {
		const answer = guessLine(LOGIT_SETUP.guess.answerIndex);
		return line(state.answerShown ? 'Here it is: ' : 'Yes, ', answer, '.', verdictEvidence(answer));
	}
	if (!state.missShown) return null;
	return line(missLine(state.guessIndex), canShowAnswer(state) ? ' You can now show the answer.' : '');
}

/** Under the verdict once the board shows another point or another curve: what the verdict was about. */
export function scopeLine(state: LogitState): SpokenLine | null {
	if (!state.checked) return null;
	if (drawsRuler(state.stage)) {
		if (state.pIndex === QUESTION_P_INDEX) return null;
		return line('That verdict is for the point where ', sigmoidIs(QUESTION_P), '; the point is now at ', at('p', pOf(state)), '.');
	}
	return line('That verdict is for the slope of ', SIGMOID, ' where it equals ', positionLine(QUESTION_P), '; this plane shows ', state.stage === 'logit' ? LOGIT : 'the loss', '.');
}

// ---- Table view ----

/** A row header, marked on the row the plane draws. */
const rowHeader = (value: Fraction, shown: boolean): SpokenLine => line(positionLine(value), shown ? ' (shown)' : '');

/** One row for each ruler on offer. */
function rulerRows(state: LogitState): CurveTable['rows'] {
	return allowedLogitH(state).map((hIndex) => {
		const { rise, slope, miss } = logitNumbers({ ...state, hIndex });
		const h = LOGIT_SETUP.hLadder[hIndex];
		const cells = state.stage === 'tangent'
			? [numberCell(slope), missCell(miss)]
			: [showsRise({ rise, run: h }) ? numberCell(rise) : tableCell(line('not shown'), false), numberCell(slope)];
		return { key: String(hIndex), header: rowHeader(h, hIndex === state.hIndex), cells };
	});
}

/** One row for each probability on the ladder. */
function probabilityRows(state: LogitState, cellsAt: (p: Fraction, numbers: LogitNumbers) => readonly CurveCell[]): CurveTable['rows'] {
	return PROBABILITY_LADDER.map((p, pIndex) => ({
		key: String(pIndex),
		header: rowHeader(p, pIndex === state.pIndex),
		cells: cellsAt(p, logitNumbers({ ...state, pIndex })),
	}));
}

const columnsOf = (...names: string[]): readonly SpokenLine[] => names.map((name) => line(name));

export function logitTable(state: LogitState): CurveTable {
	switch (state.stage) {
		case 'ruler':
		case 'tangent':
			return {
				caption: line('Rulers of length h on ', SIGMOID, ' from the point where it equals ', positionLine(pOf(state))),
				columns: state.stage === 'tangent' ? columnsOf('h', 'Slope', 'Miss') : columnsOf('h', 'Rise', 'Slope'),
				rows: rulerRows(state),
				fitBox: true,
			};
		case 'logit':
			return {
				caption: line('Odds and logits for nine probabilities'),
				columns: columnsOf('p', 'Odds', 'Logit'),
				rows: probabilityRows(state, (p, { logit }) => [tableCell(oddsLine(p), true), numberCell(logit)]),
				fitBox: true,
			};
		case 'loss':
			return {
				caption: line('The loss if ', outcomePhrase('it', state.outcome), { visible: ' ', spoken: ', ' }, 'at nine probabilities'),
				columns: columnsOf('p', 'Loss', 'Slope along z'),
				rows: probabilityRows(state, (_, { loss, lossSlope }) => [numberCell(loss), numberCell(lossSlope)]),
				fitBox: true,
			};
	}
}

/** The body of the Table view announcement, after the shared opening. Every table holds a rounded value. */
export function tableFoldBody(state: LogitState): SpokenLine {
	const rulers = line(`It lists the ${allowedLogitH(state).length} rulers from the point where `, sigmoidIs(pOf(state)));
	switch (state.stage) {
		case 'ruler': {
			const shortRulers = logitCovered(state) ? '' : '; rises are shown for rulers of length 0.25 or more';
			return line(rulers, `, with their rise and slope${shortRulers}.`, ROUNDED_VALUES_NOTE);
		}
		case 'tangent':
			return line(rulers, ", with their slope and how far each misses the tangent's slope.", ROUNDED_VALUES_NOTE);
		case 'logit':
			return line(`It lists the odds and logit for each of the ${PROBABILITY_LADDER.length} probabilities.`, ROUNDED_VALUES_NOTE);
		case 'loss':
			return line(`It lists the loss and its slope along z at each of the ${PROBABILITY_LADDER.length} probabilities.`, ROUNDED_VALUES_NOTE);
	}
}

// ---- Slider value text ----

/** A slider's readout and its aria-valuetext, by the slider's position. */
export interface SliderTexts {
	format: (position: number) => string;
	describe: (position: number) => string;
}

export function sliderTexts(state: LogitState): Readonly<Record<LogitSliderKey, SliderTexts>> {
	const hAt = (position: number): Fraction => LOGIT_SETUP.hLadder[allowedLogitH(state)[position]];
	return {
		// The guess states only its own value, so the spoiler scans may exempt it.
		guess: { format: (index) => guessLine(index).visible, describe: (index) => `your slope ${guessLine(index).spoken}` },
		h: {
			format: (position) => positionLine(hAt(position)).visible,
			describe: (position) => line(at('h', hAt(position)), ', ruler to ', zIs(sigmoidRuler(pOf(state), hAt(position)).end)).spoken,
		},
		point: {
			format: (pIndex) => positionLine(PROBABILITY_LADDER[pIndex]).visible,
			describe: (pIndex) => line(at('p', PROBABILITY_LADDER[pIndex]), ', ', zIs(zOf(PROBABILITY_LADDER[pIndex]))).spoken,
		},
	};
}

// ---- Announcements ----

const spokenAll = (lines: readonly SpokenLine[]): string => lines.map((entry) => entry.spoken).join(' ');

/** What the live region says when an interaction ends; null when focus moves instead. `state` is the state after it. */
export function announcementFor(state: LogitState, action: LogitAction): string | null {
	switch (action.type) {
		case 'guess':
			return line(LOGIT_LABELS.guess, ': ', guessLine(state.guessIndex), '.').spoken;
		case 'h':
			return spokenAll(readoutLines(state).slice(1));
		case 'point':
		case 'stage':
		case 'outcome':
			return spokenAll(readoutLines(state));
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
