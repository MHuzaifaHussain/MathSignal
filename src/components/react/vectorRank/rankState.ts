// VectorRank's state and every transition, as a pure reducer. React only stores the result; what waits for Check, how far
// an arrow may go and what clears the verdict are all here, so scripts/check-boards.mjs checks them. Design and
// reasoning: decision 0030.
import { recordCheck, type CheckProgress } from '../guided/guided.ts';
import { VIEW_LIMIT, add, equals, isZero, snapInto, symmetricBox, withinView, type Vec2 } from '../vectorBoard/model.ts';
import type { Axis, Direction } from '../vectorBoard/state.ts';
import { centeredOf, exactArrows, fitsBoard, winnersOf } from './rankModel.ts';
import { getRankSetup, type RankPreset, type RankSetup, type RankSetupId } from './rankSetups.ts';

/** arrows: as the reader placed them. unit: length-1 copies. center: every arrow moved back by the average. */
export type RankView = 'arrows' | NonNullable<RankSetup['view']>;

/**
 * Why a press did nothing. `no-pick`: Check needs a pick in every row. `off-board`: subtracting the average would push a
 * tip off the board. `no-direction`: length-1 copies need a query that isn't zero. `edge`: the arrow is at the edge.
 */
export type RankRefusal = 'no-pick' | 'off-board' | 'no-direction' | { readonly edge: { readonly axis: Axis; readonly direction: Direction } };

export interface RankState extends CheckProgress {
	readonly setupId: RankSetupId;
	/** The query, then the stored arrows, so index 1 is x₁. Whole numbers within ±5, in every view. */
	readonly arrows: readonly Vec2[];
	/** The stored arrow picked in each row, or null. They stay after Check, so the verdict can name each miss. */
	readonly picks: readonly (number | null)[];
	/** The arrow the step buttons move. */
	readonly mover: number;
	readonly view: RankView;
	/** The preset the arrows came from, or null once the reader has moved away from it. */
	readonly activePreset: string | null;
	/** How many rows matched; null before Check, and again once the arrows or the view change. */
	readonly feedback: { readonly matched: number } | null;
	readonly refusal: RankRefusal | null;
	/** True while the refusal is Check's own: useGuidedBoard then says a repeated press again. */
	readonly refused: boolean;
	readonly tableOpen: boolean;
}

export type RankAction =
	| { type: 'pick'; row: number; index: number }
	| { type: 'check' }
	| { type: 'move'; index: number; to: Vec2 }
	| { type: 'step'; axis: Axis; direction: Direction }
	| { type: 'mover'; index: number }
	| { type: 'preset'; id: string }
	| { type: 'view'; view: RankView }
	| { type: 'table'; open: boolean }
	| { type: 'reset' };

const BOARD = symmetricBox(VIEW_LIMIT);
const QUERY = 0;

const sameArrows = (a: readonly Vec2[], b: readonly Vec2[]): boolean => a.every((v, index) => equals(v, b[index]));
const arrowsOf = ({ query, stored }: { query: Vec2; stored: readonly Vec2[] }): readonly Vec2[] => [query, ...stored];

function openingState(setup: RankSetup): RankState {
	const arrows = arrowsOf(setup.opening);
	return {
		setupId: setup.id,
		arrows,
		picks: setup.rows.map(() => null),
		mover: QUERY,
		view: 'arrows',
		activePreset: setup.presets.find((preset) => sameArrows(arrowsOf(preset), arrows))?.id ?? null,
		checked: false,
		failedChecks: 0,
		feedback: null,
		refusal: null,
		refused: false,
		tableOpen: false,
	};
}

const OPENINGS = new Map<RankSetupId, RankState>();

/** The same object every time, so Reset can tell that there is nothing to reset. */
export function initialRankState(setupId: RankSetupId): RankState {
	const known = OPENINGS.get(setupId);
	if (known) return known;
	const opening = openingState(getRankSetup(setupId));
	OPENINGS.set(setupId, opening);
	return opening;
}

const withoutRefusal = (state: RankState): RankState => (state.refusal === null ? state : { ...state, refusal: null, refused: false });

/** A new object each time, so the island says the reason on every press. */
const refuse = (state: RankState, refusal: RankRefusal): RankState => ({ ...state, refusal });

/** Every change of arrows or view goes through here: a verdict must never stand beside arrows it didn't judge. */
function withArrows(state: RankState, change: Partial<Pick<RankState, 'arrows' | 'mover' | 'view' | 'activePreset'>>): RankState {
	return { ...state, activePreset: null, feedback: null, refusal: null, ...change };
}

function pick(state: RankState, setup: RankSetup, row: number, index: number): RankState {
	if (state.checked) return state;
	if (!(row in setup.rows)) throw new Error(`VectorRank: setup "${setup.id}" has no guess row ${row}.`);
	if (!(index - 1 in setup.names.stored)) throw new Error(`VectorRank: setup "${setup.id}" has no stored arrow ${index}.`);
	const cleared = withoutRefusal(state);
	return state.picks[row] === index ? cleared : { ...cleared, picks: state.picks.map((old, at) => (at === row ? index : old)) };
}

function check(state: RankState, setup: RankSetup): RankState {
	if (state.checked || state.refused) return state;
	if (state.picks.includes(null)) return { ...state, refusal: 'no-pick', refused: true };
	const arrows = exactArrows(state.arrows);
	// A row that ends in a tie accepts any of the tied arrows.
	const matched = setup.rows.filter((row, at) => winnersOf(arrows, row).some((winner) => winner === state.picks[at])).length;
	return { ...state, ...recordCheck(state, matched === setup.rows.length, 'once'), feedback: { matched } };
}

/** The arrows move only after Check, and only in the view that shows them where the reader put them. */
export const canMove = (state: RankState): boolean => state.checked && state.view === 'arrows';

function assertArrow(state: RankState, index: number): void {
	if (!(index in state.arrows)) throw new Error(`VectorRank: setup "${state.setupId}" has no arrow ${index}.`);
}

function move(state: RankState, index: number, to: Vec2): RankState {
	if (!canMove(state)) return state;
	assertArrow(state, index);
	if (!to.every(Number.isFinite)) throw new Error(`VectorRank: (${to.join(', ')}) is not a place for an arrow.`);
	const tip = snapInto(to, BOARD);
	if (equals(tip, state.arrows[index])) return state;
	return withArrows(state, { arrows: state.arrows.map((old, at) => (at === index ? tip : old)), mover: index });
}

const stepped = (state: RankState, axis: Axis, direction: Direction): Vec2 => add(state.arrows[state.mover], axis === 'x' ? [direction, 0] : [0, direction]);

/** Why this step button would do nothing, or null, so the board can say it before the press. A view without the buttons has no refusal. */
export const stepRefusal = (state: RankState, axis: Axis, direction: Direction): RankRefusal | null =>
	!canMove(state) || withinView(stepped(state, axis, direction)) ? null : { edge: { axis, direction } };

function step(state: RankState, axis: Axis, direction: Direction): RankState {
	if (!canMove(state)) return state;
	const refusal = stepRefusal(state, axis, direction);
	return refusal ? refuse(state, refusal) : move(state, state.mover, stepped(state, axis, direction));
}

function chooseMover(state: RankState, index: number): RankState {
	if (!canMove(state)) return state;
	assertArrow(state, index);
	return index === state.mover ? state : { ...withoutRefusal(state), mover: index };
}

function presetOf(setup: RankSetup, id: string): RankPreset {
	const preset = setup.presets.find((candidate) => candidate.id === id);
	if (!preset) throw new Error(`VectorRank: setup "${setup.id}" has no preset "${id}".`);
	return preset;
}

function applyPreset(state: RankState, setup: RankSetup, id: string): RankState {
	if (!state.checked) return state;
	if (state.activePreset === id) return withoutRefusal(state);
	return withArrows(state, { arrows: arrowsOf(presetOf(setup, id)), activePreset: id });
}

function setView(state: RankState, setup: RankSetup, view: RankView): RankState {
	const offered = view === 'arrows' || view === setup.view;
	if (!state.checked || !offered || view === state.view) return state;
	if (view === 'center' && !fitsBoard(centeredOf(exactArrows(state.arrows)))) return refuse(state, 'off-board');
	if (view === 'unit' && isZero(state.arrows[QUERY])) return refuse(state, 'no-direction');
	// No arrow moved, so the preset they came from is still the one in view.
	return withArrows(state, { view, activePreset: state.activePreset });
}

function reset(state: RankState): RankState {
	const opening = initialRankState(state.setupId);
	return (Object.keys(opening) as (keyof RankState)[]).every((key) => state[key] === opening[key]) ? state : opening;
}

export function rankReducer(state: RankState, action: RankAction): RankState {
	const setup = getRankSetup(state.setupId);
	switch (action.type) {
		case 'pick':
			return pick(state, setup, action.row, action.index);
		case 'check':
			return check(state, setup);
		case 'move':
			return move(state, action.index, action.to);
		case 'step':
			return step(state, action.axis, action.direction);
		case 'mover':
			return chooseMover(state, action.index);
		case 'preset':
			return applyPreset(state, setup, action.id);
		case 'view':
			return setView(state, setup, action.view);
		case 'table':
			return action.open === state.tableOpen ? state : { ...state, tableOpen: action.open };
		case 'reset':
			return reset(state);
	}
}

export interface RankWalkOptions {
	/** The preset whose arrows the single-arrow moves start from, in place of the opening's. */
	from?: string;
}

/** Every way to fill the rows, an empty row included, reached one pick at a time. */
function pickedStates(setup: RankSetup): readonly RankState[] {
	return setup.rows.reduce<readonly RankState[]>(
		(states, _, row) => states.flatMap((state) => [state, ...setup.names.stored.map((_, at) => rankReducer(state, { type: 'pick', row, index: at + 1 }))]),
		[initialRankState(setup.id)],
	);
}

/** Every whole-number place on the board. */
function boardPlaces(): readonly Vec2[] {
	const entries = Array.from({ length: 2 * VIEW_LIMIT + 1 }, (_, at) => at - VIEW_LIMIT);
	return entries.flatMap((x) => entries.map((y): Vec2 => [x, y]));
}

/**
 * The states the checks sweep, each once and all reached through the reducer. Before Check: every combination of picks,
 * and Check refused. After it: the verdict on every answer, every preset, and each arrow at each of its 121 places with
 * the others left alone, in every view the setup offers or with that view refused. All but those moves come with the
 * table folded and open. Refusals at the board's edge are left out.
 */
export function allRankStates(setupId: RankSetupId, options: RankWalkOptions = {}): RankState[] {
	const setup = getRankSetup(setupId);
	const send = (state: RankState, ...actions: readonly RankAction[]) => actions.reduce(rankReducer, state);
	const pressed = pickedStates(setup).flatMap((state) => [state, send(state, { type: 'check' })]);
	const [answered] = pressed.filter((state) => state.checked);
	const start = options.from === undefined ? answered : send(answered, { type: 'preset', id: options.from });
	// Another preset first, so the one the board opens on is also reached without the verdict.
	const last = setup.presets.at(-1);
	const withoutVerdict = last ? send(answered, { type: 'preset', id: last.id }) : answered;
	const presets = setup.presets.map(({ id }) => send(withoutVerdict, { type: 'preset', id }));
	const throughView = (state: RankState): readonly RankState[] => {
		if (!setup.view) return [state];
		const switched = send(state, { type: 'view', view: setup.view });
		return [state, switched, send(switched, { type: 'view', view: 'arrows' })];
	};
	const pinned = [...pressed, ...presets.flatMap(throughView), ...throughView(start)];
	const places = boardPlaces();
	const moves = start.arrows.flatMap((_, index) => places.map((to) => send(start, { type: 'move', index, to })));
	const walked = [...pinned.flatMap((state) => [state, send(state, { type: 'table', open: true })]), ...moves.flatMap(throughView)];
	return [...new Map(walked.map((state) => [JSON.stringify(state), state])).values()];
}
