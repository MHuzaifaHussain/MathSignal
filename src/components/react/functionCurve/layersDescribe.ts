// Every sentence the layers board shows or speaks, as { visible, spoken } pairs. Before Check nothing outside the
// question's legend says "passes", "every", "always", "never", "pivot point is", "corner", "ReLU" or "hinge", and the
// answer appears only as its own option: the readouts list the output's values at 0, 1 and 2 and leave the pattern to
// the reader (scanned in check-boards). After Check the ReLU readouts name the corners, the slopes and the dots the
// output passes. Every number goes through numbers.ts. Design and reasoning: decision 0026 (spec "Setup stack-layers").
import { compareFractions, fraction, type Fraction } from '../boardMath.ts';
import type { SpokenLine } from '../guided/spokenLine.ts';
import { tableFoldAnnouncement } from '../guided/tableFold.ts';
import type { CurveTable } from './curveTable.ts';
import { derivativeCoefficients, evaluate, slopeAt, type Activation, type ExactFunction } from './functions.ts';
import { PIVOT_ANSWER, PIVOT_OPTIONS, READ_XS, TABLE_XS, TARGET_PRESETS, UNIT_SHIFTS, V_STOPS, unitValue, type Dot, type TargetPresetId } from './layersSetups.ts';
import { layersCovered, outputCurveOf, targetPresetOf, vOf, type LayersAction, type LayersState } from './layersState.ts';
import { exactNumber, listLine, numberLine, positionLine } from './numbers.ts';
import { at, line } from './rulerText.ts';

export const LAYERS_LABELS = {
	v: 'Weight v',
	pivot: 'Pivot: which dot does every line pass?',
	activation: 'Activation',
	activations: { none: { visible: 'None', spoken: 'None' }, relu: { visible: 'ReLU', spoken: 'relu' } },
	units: 'Show the units',
	check: 'Check',
	showAnswer: 'Show the answer',
	refusal: 'Pick a dot first.',
	presets: 'Target presets',
	presetsCaption: 'Targets',
} as const satisfies Record<string, unknown> & { activations: Readonly<Record<Activation, SpokenLine>> };

const num = (value: Fraction): SpokenLine => numberLine(exactNumber(value));
const ZERO_TO_TWO: SpokenLine = line('x', { visible: ' = ', spoken: ' equals ' }, listLine(READ_XS.map(exactNumber)));
/** "with no activation" or "with ReLU", as the board label and the table caption say it. */
const withActivation = (activation: Activation): SpokenLine => (activation === 'relu' ? line('with ', LAYERS_LABELS.activations.relu) : line('with no activation'));

// ---- Dots ----

/** A dot as the readouts write it, "(2, 0)", spoken "2, 0" after "the dot at" or "the dots at". */
const dotParts = ([x, y]: Dot): SpokenLine => {
	const [px, py] = [positionLine(x), positionLine(y)];
	return { visible: `(${px.visible}, ${py.visible})`, spoken: `${px.spoken}, ${py.spoken}` };
};

/** "(0, 0), (1, 1) and (2, 0)", spoken "the dots at 0, 0; 1, 1; and 2, 0"; two dots "the dots at 0, 0 and 1, 1". */
function dotsLine(dots: readonly Dot[]): SpokenLine {
	const parts = dots.map(dotParts);
	if (parts.length === 1) return { visible: parts[0].visible, spoken: `the dot at ${parts[0].spoken}` };
	const head = parts.slice(0, -1);
	const last = parts[parts.length - 1];
	const visible = `${head.map((part) => part.visible).join(', ')} and ${last.visible}`;
	// Each dot's own comma would run into the list's commas, so a list of three or more is spoken with semicolons.
	const spoken = parts.length === 2 ? `${head[0].spoken} and ${last.spoken}` : `${head.map((part) => part.spoken).join('; ')}; and ${last.spoken}`;
	return { visible, spoken: `the dots at ${spoken}` };
}

const pivotLabel = (value: string): SpokenLine => {
	const option = PIVOT_OPTIONS.find((entry) => entry.value === value);
	if (!option) throw new Error(`FunctionCurveLayers: no choice "${value}"`);
	return option.label;
};

// ---- Status, board label ----

export function statusLine(state: LayersState): SpokenLine | null {
	if (!layersCovered(state)) return null;
	return line('Try weights v, then answer the question below and press Check.');
}

/** "The network's output for v = 1 with no activation, and three target dots. …" */
export function boardLabel(state: LayersState): SpokenLine {
	const output = line("The network's output for ", at('v', vOf(state)), ' ', withActivation(state.activation));
	if (layersCovered(state)) return line(output, `, and three target dots. Choose v with the ${LAYERS_LABELS.v} slider, then answer the question below and press Check.`);
	return line(output, `, and the ${targetPresetOf(state).name} target dots. Choose v with the ${LAYERS_LABELS.v} slider and the activation with ${LAYERS_LABELS.activation}.`);
}

// ---- Readouts ----

const valuesAt = (curve: ExactFunction, xs: readonly Fraction[]): Fraction[] => xs.map((x) => evaluate(curve, x));

/** "No activation: y = 2x − 1. At x = 0, 1 and 2 it gives −1, 1 and 3." */
function noneReadout(curve: ExactFunction): SpokenLine {
	return line('No activation: ', curve.name, '. At ', ZERO_TO_TWO, ' it gives ', listLine(valuesAt(curve, READ_XS).map(exactNumber)), '.');
}

/** The corners and the slopes between them: "Corners at x = 0 and x = 1; slopes 0, 1, −1." or "One corner, at x = 0; …". */
function cornersLine(curve: ExactFunction): SpokenLine {
	const corners = curve.pieces.slice(1).flatMap((piece) => (piece.from !== null && slopeAt(curve, piece.from).kind === 'corner' ? [piece.from] : []));
	// A constant piece has no derivative coefficients: its slope is 0.
	const pieceSlopes = curve.pieces.map((piece) => derivativeCoefficients(piece.coefficients)[0] ?? fraction(0, 1));
	// Pieces that meet smoothly share a slope, which is said once.
	const slopes = pieceSlopes.filter((slope, index) => index === 0 || compareFractions(slope, pieceSlopes[index - 1]) !== 0);
	const slopeList = { visible: slopes.map((slope) => num(slope).visible).join(', '), spoken: slopes.map((slope) => num(slope).spoken).join(', ') };
	if (corners.length === 1) return line('One corner, at ', at('x', corners[0]), '; slopes ', slopeList, '.');
	if (corners.length !== 2) throw new Error(`FunctionCurveLayers: ${curve.name.visible} has ${corners.length} corners, which no sentence covers`);
	return line('Corners at ', at('x', corners[0]), ' and ', at('x', corners[1]), '; slopes ', slopeList, '.');
}

/** "It passes (0, 0), (1, 1) and (2, 0).", or with a missed dot "It passes (0, 0) and (1, 1); at x = 2 it gives 2." */
function passesLine(curve: ExactFunction, dots: readonly Dot[]): SpokenLine {
	const hit = dots.filter(([x, y]) => compareFractions(evaluate(curve, x), y) === 0);
	const missed = dots.filter((dot) => !hit.includes(dot));
	if (hit.length === 0) throw new Error(`FunctionCurveLayers: ${curve.name.visible} passes none of the target dots`);
	const tail = missed.map(([x]) => line('; at ', at('x', x), ' it gives ', num(evaluate(curve, x))));
	return line('It passes ', dotsLine(hit), ...tail, '.');
}

/** After Check, with ReLU: "ReLU: y = ReLU(x) − 2 ReLU(x − 1). Corners at … It passes …" */
function reluReadout(curve: ExactFunction, dots: readonly Dot[]): SpokenLine {
	return line(LAYERS_LABELS.activations.relu, ': ', curve.name, '. ', cornersLine(curve), ' ', passesLine(curve, dots));
}

export function readoutLines(state: LayersState): readonly SpokenLine[] {
	const curve = outputCurveOf(state);
	return [state.activation === 'relu' ? reluReadout(curve, targetPresetOf(state).dots) : noneReadout(curve)];
}

// ---- Check ----

const WHY: SpokenLine = line(
	{ visible: 'Every v gives y = (1 + v)x − v', spoken: 'Every v gives y equals 1 plus v, times x, minus v' },
	', which is 1 at ',
	at('x', READ_XS[1]),
	' whatever v is. So with no activation one v can also pass through ',
	pivotLabel('0,0'),
	' or ',
	pivotLabel('2,0'),
	', never both.',
);

/** The one-shot verdict ("Right: (1, 1)." passes, decision 0026), or null before Check. */
export function feedbackLine(state: LayersState): SpokenLine | null {
	if (!state.checked) return null;
	const answer = pivotLabel(PIVOT_ANSWER);
	if (state.choice === PIVOT_ANSWER) return line('Right: ', answer, '. ', WHY);
	return line('Not quite: it is ', answer, '. ', WHY);
}

/** The RefusalNote while Check waits for a dot. */
export function checkRefusal(state: LayersState): string | null {
	if (state.checked || state.choice !== null) return null;
	return LAYERS_LABELS.refusal;
}

// ---- Controls ----

export type LayersControlId = 'v' | 'pivot' | 'activation' | 'check' | 'presets' | 'units' | 'table';

/** The controls the tray draws now, in tray order: the question before Check; Activation, presets and units after. */
export function controlsFor(state: LayersState): readonly LayersControlId[] {
	const covered = layersCovered(state);
	const drawn: readonly (readonly [LayersControlId, boolean])[] = [
		['v', true],
		['pivot', covered],
		['activation', !covered],
		['check', true],
		['presets', !covered],
		['units', !covered],
		['table', true],
	];
	return drawn.filter(([, shown]) => shown).map(([id]) => id);
}

export function presetsFor(state: LayersState): readonly { id: TargetPresetId; label: SpokenLine }[] {
	if (layersCovered(state)) return [];
	return Object.values(TARGET_PRESETS).map((preset) => ({ id: preset.id, label: preset.label }));
}

/** "Tent: dots at 0, 0; 1, 1; and 2, 0 is already showing.": said when a press of the preset in view changes nothing. */
export const alreadyShowingLine = (id: TargetPresetId): string => `${TARGET_PRESETS[id].label.spoken} is already showing.`;

// ---- Table view ----

const COLUMNS: readonly SpokenLine[] = [line('x'), { visible: 'a₁', spoken: 'a 1' }, { visible: 'a₂', spoken: 'a 2' }, line('y')];

export function layersTable(state: LayersState): CurveTable {
	const curve = outputCurveOf(state);
	const caption = line('The network ', withActivation(state.activation), ' at five inputs, ', at('v', vOf(state)));
	const rows = TABLE_XS.map((x) => ({
		key: positionLine(x).visible,
		header: positionLine(x),
		cells: [...UNIT_SHIFTS.map((shift) => ({ line: num(unitValue(state.activation, shift, x)) })), { line: num(evaluate(curve, x)) }],
	}));
	return { caption, columns: COLUMNS, rows };
}

export const tableFoldBody = (): SpokenLine => line(`It lists the two units and the output at ${TABLE_XS.length} inputs.`);

// ---- Slider value text ----

export const vFormat = (position: number): string => positionLine(V_STOPS[position]).visible;
/** "v equals minus 2". */
export const vDescription = (position: number): string => at('v', V_STOPS[position]).spoken;

// ---- Announcements ----

const spokenAll = (lines: readonly SpokenLine[]) => lines.map((entry) => entry.spoken).join(' ');

/** What the live region says when an interaction ends; null when the control speaks for itself or focus moves. */
export function announcementFor(state: LayersState, action: LayersAction): string | null {
	switch (action.type) {
		case 'v':
		case 'activation':
			return spokenAll(readoutLines(state));
		case 'preset':
			// Under no activation the readout doesn't change, so the new dots are said first.
			return `${targetPresetOf(state).label.spoken}. ${spokenAll(readoutLines(state))}`;
		case 'choice':
		case 'units':
			// The radio and the switch speak for themselves.
			return null;
		case 'check':
		case 'show-answer':
			// A refused Check says why; once checked, focus moves to the verdict, which is read there (decision 0019).
			return state.refused ? checkRefusal(state) : null;
		case 'table':
			return tableFoldAnnouncement(action.open, tableFoldBody().spoken);
		case 'reset':
			return statusLine(state)?.spoken ?? null;
	}
}
