// The DistributionCurve state and every transition, as a pure reducer on the 0027 contract (decision 0035): covered
// states ignore what waits for Check, a value change clears a stale refusal, a no-op returns the same object, and Check
// moves only what its gate names. Pure, so scripts/check-boards.mjs checks every rule.
import type { Fraction } from '../boardMath.ts';
import { KEYBOARD_COMMIT_DELAY_MS } from '../boardTiming.ts';
import type { CheckProgress } from '../guided/guided.ts';
import { stageAllowed as guidedStageAllowed } from '../guided/guided.ts';
import { applyGateCheck, checkRefusal, isCovered } from '../distributionBoard/guessGate.ts';
import type { CurveAxis } from './curveAxis.ts';
import type { CurveShape } from './curveShapes.ts';
import type { CurveSetupId } from './curveSetupIds.ts';
import { axisOf, beliefAfter, getCurveSetup, isStairsPreset, readStopsOf, scaleOf, stretchPositions, TRAY_ORDER, type CurveControlId, type CurvePreset, type CurveSetup, type CurveStage, type Scale, type StairsPreset } from './curveSetups.ts';

export { MAX_PRESETS } from './curveSetups.ts';
export type { CurveControlId, CurveStage };

/** Why a press was refused; the board says the matching sentence. */
export type CurveRefusal = 'no-guess' | 'first-chance' | 'last-chance';

export interface CurveState extends CheckProgress {
	readonly setupId: CurveSetupId;
	readonly preset: string;
	readonly stage: CurveStage;
	/** `Read at`'s stop, `Read back from a chance`'s position, and which of the two the chart and readouts use. */
	readonly readAt: number;
	readonly readBack: number;
	readonly reader: 'at' | 'back';
	/** From and To, as stop positions; on an axis with a lump, To's last position is "beyond" the axis end. */
	readonly from: number;
	readonly to: number;
	/** "Minutes already waited" as a slider position, and "Heads seen" and "Tails seen" as counts. */
	readonly waited: number;
	readonly heads: number;
	readonly tails: number;
	readonly spreadShown: boolean;
	/** The previous preset's variance, kept exact so its σ reads like the live one (0018 item 7). */
	readonly ghost: { readonly variance: Fraction; readonly preset: string } | null;
	readonly guess: string | null;
	/** "Table view" (decision 0017): off at the start and after Reset. */
	readonly tableOpen: boolean;
	readonly refusal: CurveRefusal | null;
}

export type CurveAction =
	| { type: 'stage'; stage: CurveStage }
	| { type: 'readAt'; index: number }
	| { type: 'readBack'; direction: 1 | -1 }
	| { type: 'from'; index: number }
	| { type: 'to'; index: number }
	| { type: 'waited'; index: number }
	| { type: 'heads'; count: number }
	| { type: 'tails'; count: number }
	| { type: 'spread'; on: boolean }
	| { type: 'preset'; id: string }
	| { type: 'guess'; id: string }
	| { type: 'check' }
	| { type: 'table'; open: boolean }
	| { type: 'reset' };

/** The control names an error uses for an action the setup has no control for. */
const CONTROL_NAMES = { stage: 'Show as', readAt: 'Read at', readBack: 'Read back from a chance', waited: 'Minutes already waited', heads: 'Heads seen', tails: 'Tails seen' } as const;

// withChanges and presetById are written again here, not imported: sharedState.ts imports boardSetups.ts, which would
// pull the outcome registry into this island's chunk (spec "The island and its registry").

/** The new values with any stale refusal cleared, or the same object when nothing changes. */
export function withChanges<State extends { readonly refusal: string | null }>(state: State, values: Partial<State>): State {
	const next: State = { ...state, refusal: null, ...values };
	const keys = Object.keys(next) as (keyof State)[];
	return keys.every((key) => next[key] === state[key]) ? state : next;
}

/** The preset with this id; `owner` names the board and setup in the error. */
export function presetById<Preset extends { readonly id: string }>(presets: readonly Preset[], id: string, owner: string): Preset {
	const found = presets.find((preset) => preset.id === id);
	if (!found) throw new Error(`${owner} has no preset "${id}"`);
	return found;
}

export const curveSetupOf = (state: CurveState): CurveSetup => getCurveSetup(state.setupId);
const owner = (state: CurveState) => `DistributionCurve: setup "${state.setupId}"`;
export const activePreset = (state: CurveState): CurvePreset => presetById(curveSetupOf(state).presets, state.preset, owner(state));
/** The preset the verdict answers: Check runs before any preset is drawn, so it is the opening one. */
export const checkedPreset = (state: CurveState): CurvePreset => presetById(curveSetupOf(state).presets, curveSetupOf(state).opening.preset, owner(state));

/** The density a preset draws; a count has bars instead. */
export function shapeOfPreset(preset: CurvePreset): CurveShape {
	if (isStairsPreset(preset)) throw new Error(`DistributionCurve: preset "${preset.id}" is a count, which has no curve`);
	return preset.shape;
}
/** The curve showing: the preset's, or on a setup that counts flips, the belief after the flips seen. */
export const shapeOf = (state: CurveState): CurveShape => (curveSetupOf(state).flips === null ? shapeOfPreset(activePreset(state)) : beliefAfter(state.heads, state.tails));

/** The preset as a count with its bars; a density has none. */
export function asStairs(preset: CurvePreset): StairsPreset {
	if (!isStairsPreset(preset)) throw new Error(`DistributionCurve: preset "${preset.id}" is a curve, which has no bars`);
	return preset;
}

/** The axis the preset showing is drawn on. */
export const axisNow = (state: CurveState): CurveAxis => axisOf(curveSetupOf(state).axis, activePreset(state));

/** The scale the stage showing is drawn on. */
export const scaleNow = (state: CurveState): Scale => scaleOf(curveSetupOf(state), state.stage);

/** Where `Read at` can stand on the preset showing, and where it stands. */
export const readStops = (state: CurveState): Fraction[] => readStopsOf(axisNow(state), activePreset(state));
export const readingAt = (state: CurveState): Fraction => readStops(state)[state.readAt];

/** The chance u that Read back stands on, whether or not it is in use. */
export function chanceBack(state: CurveState): Fraction {
	const { readBack } = curveSetupOf(state);
	if (!readBack) throw new Error(`${owner(state)} has no ${CONTROL_NAMES.readBack}`);
	return readBack.chances[state.readBack];
}

/** True on an axis with a lump while To stands on its last position, "beyond" the axis end. */
export const toIsBeyond = (state: CurveState): boolean => {
	const { axis } = curveSetupOf(state);
	return axis.kind === 'continuous' && axis.lump !== null && state.to === stretchPositions(axis).to - 1;
};

/** The minutes already waited, or null on a setup without that control. */
export function minutesWaited(state: CurveState): Fraction | null {
	const { waits } = curveSetupOf(state);
	return waits ? waits[state.waited] : null;
}

export function initialCurveState(setupId: CurveSetupId): CurveState {
	const { opening, readBack } = getCurveSetup(setupId);
	return {
		setupId,
		preset: opening.preset,
		stage: opening.stage,
		// A field whose control the setup lacks keeps its opening value and never moves.
		readAt: opening.readAt,
		readBack: readBack?.opening ?? 0,
		reader: 'at',
		from: opening.from,
		to: opening.to,
		waited: opening.waited,
		heads: 0,
		tails: 0,
		spreadShown: false,
		ghost: null,
		guess: null,
		checked: false,
		failedChecks: 0,
		tableOpen: false,
		refusal: null,
	};
}

/** True while the board asks its guess: the guess and Check are drawn, and the presets wait. */
export const asksGuess = (state: CurveState): boolean => curveSetupOf(state).gate !== null && !state.checked;

/** Whether an `all` cover hides the whole chart now, and with it the readouts and the table. */
export function chartCovered(state: CurveState): boolean {
	const { gate } = curveSetupOf(state);
	return gate !== null && gate.cover.kind === 'all' && isCovered(gate, state);
}

/** Whether the stage may be shown now: one the setup has, and not an answer stage before Check (0013). */
export function stageAllowed(state: CurveState, stage: CurveStage): boolean {
	const { stages, waitsForCheck } = curveSetupOf(state);
	return stages.includes(stage) && guidedStageAllowed(stage, { stages: true, waitsForCheck, covered: asksGuess(state) });
}

/** Whether the tray draws this control now: the question while it is asked, everything else once the chart shows. */
function drawsNow(state: CurveState, control: CurveControlId): boolean {
	switch (control) {
		case 'guess':
		case 'check':
			return asksGuess(state);
		case 'heads':
		case 'tails':
		case 'presets':
			return !asksGuess(state);
		case 'stage':
			// One stage is no choice.
			return curveSetupOf(state).stages.filter((stage) => stageAllowed(state, stage)).length > 1;
		case 'readBack':
			return state.stage === 'running' && !asksGuess(state);
		case 'from':
		case 'to':
			return state.stage !== 'running' && !chartCovered(state);
		case 'readAt':
			// Where From and To shade the curve, the reading is the running total's alone.
			return (state.stage === 'running' || !curveSetupOf(state).controls.includes('from')) && !chartCovered(state);
		default:
			return !chartCovered(state);
	}
}

/** The controls the tray draws now, in the tray's order. Answer controls are left out before Check, never drawn refused. */
export function controlsFor(state: CurveState): readonly CurveControlId[] {
	const { controls } = curveSetupOf(state);
	return TRAY_ORDER.filter((control) => controls.includes(control) && drawsNow(state, control));
}

/** The ghost shows only with the spread, and only while it differs from the preset showing: an identical one compares nothing. */
export function visibleGhost(state: CurveState): CurveState['ghost'] {
	if (!state.ghost || !state.spreadShown) return null;
	return state.ghost.preset === state.preset ? null : state.ghost;
}

/**
 * How long to wait before saying an action: a run of Read back presses is said once, after its last press, and everything
 * else at once, a refusal included. Passing it also makes the shared hook empty the live region when an action has
 * nothing to say, so a refusal doesn't outlive the pick that answers it.
 */
export const announceDelay = (state: CurveState, action: CurveAction): number => (action.type === 'readBack' && !state.refusal ? KEYBOARD_COMMIT_DELAY_MS : 0);

/** Why a Read back press in this direction would be refused now, or null. The first press only starts reading back, so it never is. */
export function readBackBlocked(state: CurveState, direction: 1 | -1): CurveRefusal | null {
	const { readBack } = curveSetupOf(state);
	if (!readBack) throw new Error(`${owner(state)} has no ${CONTROL_NAMES.readBack}`);
	if (state.reader === 'at') return null;
	const next = state.readBack + direction;
	if (next < 0) return 'first-chance';
	return next < readBack.chances.length ? null : 'last-chance';
}

function stop(state: CurveState, end: 'from' | 'to', index: number): number {
	const positions = stretchPositions(curveSetupOf(state).axis)[end];
	if (!Number.isInteger(index) || index < 0 || index >= positions) throw new Error(`${owner(state)} has no ${end === 'from' ? 'From' : 'To'} stop ${index}`);
	return index;
}

/** From and To keep 0018 item 9's push rule: moving one past the other carries the other along. */
function moveStretch(state: CurveState, end: 'from' | 'to', index: number): CurveState {
	if (!curveSetupOf(state).controls.includes(end)) throw new Error(`${owner(state)} has no ${end === 'from' ? 'From' : 'To'}`);
	const at = stop(state, end, index);
	if (!drawsNow(state, end)) return state;
	return end === 'from' ? withChanges(state, { from: at, to: Math.max(state.to, at) }) : withChanges(state, { to: at, from: Math.min(state.from, at) });
}

/** "Minutes already waited" moves before Check too: the chart keeps its starting heights until then. */
function moveWait(state: CurveState, index: number): CurveState {
	const { waits } = curveSetupOf(state);
	if (!waits) throw new Error(`${owner(state)} has no ${CONTROL_NAMES.waited}`);
	if (!waits[index]) throw new Error(`${owner(state)} has no ${CONTROL_NAMES.waited} stop ${index}`);
	return chartCovered(state) ? state : withChanges(state, { waited: index });
}

/** "Heads seen" and "Tails seen" wait for Check: they would draw the curve the guess is about. */
function moveFlips(state: CurveState, side: 'heads' | 'tails', count: number): CurveState {
	const { flips } = curveSetupOf(state);
	if (flips === null) throw new Error(`${owner(state)} has no ${CONTROL_NAMES[side]}`);
	if (!Number.isInteger(count) || count < 0 || count > flips) throw new Error(`${owner(state)} has no ${CONTROL_NAMES[side]} stop ${count}`);
	return asksGuess(state) ? state : withChanges(state, side === 'heads' ? { heads: count } : { tails: count });
}

/** "Show as". The reader goes back to `Read at`, because the bars have no Read back and a stale one must not return with the stairs. */
function showStage(state: CurveState, stage: CurveStage): CurveState {
	if (!curveSetupOf(state).stages.includes(stage)) throw new Error(`${owner(state)} has no stage "${stage}"`);
	if (state.stage === stage || !stageAllowed(state, stage)) return state;
	return withChanges(state, { stage, reader: 'at' });
}

/** `Read at` moves before Check too, over whatever stage shows. */
function moveReading(state: CurveState, index: number): CurveState {
	const stops = readStops(state);
	if (!stops[index]) throw new Error(`${owner(state)} has no ${CONTROL_NAMES.readAt} stop ${index}`);
	return drawsNow(state, 'readAt') ? withChanges(state, { readAt: index, reader: 'at' }) : state;
}

/** The first press reads back at the chance already shown; later ones step along the list. */
function stepBack(state: CurveState, direction: 1 | -1): CurveState {
	if (!drawsNow(state, 'readBack')) return state;
	const refusal = readBackBlocked(state, direction);
	// A refused press is a new state every time, so each one says why.
	if (refusal) return { ...state, refusal };
	return withChanges(state, state.reader === 'at' ? { reader: 'back' } : { readBack: state.readBack + direction });
}

/** The preset's variance, exact on every setup with the spread switch (the validator checks it). */
function exactVariance(state: CurveState): Fraction {
	const variance = shapeOf(state).variance();
	if (!variance.exact) throw new Error(`${owner(state)} has a preset whose variance is not exact`);
	return variance.value;
}

function applyPreset(state: CurveState, id: string): CurveState {
	const preset = presetById(curveSetupOf(state).presets, id, owner(state));
	if (asksGuess(state) || state.preset === preset.id) return state;
	if (isStairsPreset(preset)) return withChanges(state, { preset: preset.id, readAt: preset.readAt, readBack: curveSetupOf(state).readBack?.opening ?? 0, reader: 'at' });
	// Decision 0012's ghost: a change from one named preset to another, while the spread shows.
	return withChanges(state, { preset: preset.id, ghost: state.spreadShown ? { variance: exactVariance(state), preset: state.preset } : null });
}

/** A refused Check is a new state every time, so each press says why. */
function applyCheck(state: CurveState): CurveState {
	const { gate } = curveSetupOf(state);
	if (!gate) throw new Error(`${owner(state)} has no guess to check`);
	if (state.checked) return state;
	if (checkRefusal(state)) return { ...state, refusal: 'no-guess' };
	return { ...applyGateCheck(state, state.guess, gate), ...gate.onCheck, refusal: null };
}

function pickGuess(state: CurveState, id: string): CurveState {
	const { gate } = curveSetupOf(state);
	if (!gate?.options.some((option) => option.id === id)) throw new Error(`${owner(state)} has no guess "${id}"`);
	return state.checked ? state : withChanges(state, { guess: id });
}

/** Throws for an action whose control the setup doesn't have: such a press can only come from a bug. */
function assertControl(state: CurveState, control: keyof typeof CONTROL_NAMES): void {
	if (!curveSetupOf(state).controls.includes(control)) throw new Error(`${owner(state)} has no ${CONTROL_NAMES[control]}`);
}

export function curveReducer(state: CurveState, action: CurveAction): CurveState {
	switch (action.type) {
		case 'stage':
			assertControl(state, 'stage');
			return showStage(state, action.stage);
		case 'readAt':
			assertControl(state, 'readAt');
			return moveReading(state, action.index);
		case 'readBack':
			assertControl(state, 'readBack');
			return stepBack(state, action.direction);
		case 'from':
		case 'to':
			return moveStretch(state, action.type, action.index);
		case 'waited':
			return moveWait(state, action.index);
		case 'spread':
			if (!curveSetupOf(state).controls.includes('spread')) throw new Error(`${owner(state)} has no spread switch`);
			if (chartCovered(state)) return state;
			return withChanges(state, action.on ? { spreadShown: true } : { spreadShown: false, ghost: null });
		case 'preset':
			return applyPreset(state, action.id);
		case 'guess':
			return pickGuess(state, action.id);
		case 'check':
			return applyCheck(state);
		case 'table':
			// A covered board draws no table and so no switch.
			return chartCovered(state) ? state : withChanges(state, { tableOpen: action.open });
		case 'reset':
			return withChanges(state, initialCurveState(state.setupId));
		case 'heads':
		case 'tails':
			return moveFlips(state, action.type, action.count);
	}
}
