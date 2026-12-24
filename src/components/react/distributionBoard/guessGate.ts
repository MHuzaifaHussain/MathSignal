// A one-shot guess with a cover rule (decision 0027 item 4): the count and sums modes hold part of the board back
// until the reader commits a pick, and any committed pick reveals (`recordCheck` with `once`). Mode-neutral, so 0028's
// cdf-stairs, bus-wait, bus-memory and beta-sure reuse it. Pure, so scripts/check-boards.mjs checks it. The setup's
// copy writes every sentence after the lead.
import { recordCheck, type CheckProgress } from '../guided/guided.ts';
import type { SpokenLine } from '../guided/spokenLine.ts';

/**
 * What the gate holds back until Check:
 * - `all`: the whole chart (first-six, two-dice-sum);
 * - `dial-from`: the chart from this dial position on (stars-slices, from 6 slices);
 * - `conditional`: only the conditional heights, the shifted outline and their strings (geometric-memory);
 * - `marks`: only μ, σ and their strings (dice-pairings);
 * - `stage`: only the answer stage, the readouts it unlocks and their strings (0035's cdf-stairs, cdf-sand);
 * - `controls`: nothing drawn; only the controls that would answer the question, and their strings (0035's beta-flips).
 */
export type CoverRule =
	| { kind: 'all' }
	| { kind: 'dial-from'; index: number }
	| { kind: 'conditional' }
	| { kind: 'marks' }
	| { kind: 'stage' }
	| { kind: 'controls' };

/** The values Check sets on named controls (dial, read, tries missed, preset, spread); the mode's reducer applies them. */
export type GateCheckEffect = Readonly<Record<string, number | string | boolean>>;

export interface GuessOption {
	id: string;
	label: SpokenLine;
}

export interface GuessGate {
	question: SpokenLine;
	options: readonly GuessOption[];
	/** The id of the right option. */
	answer: string;
	cover: CoverRule;
	onCheck: GateCheckEffect;
}

/** The part of a mode's state the gate reads. `dialIndex` is the dial's position, which a `dial-from` cover needs. */
export interface GateState extends CheckProgress {
	readonly guess: string | null;
	readonly dialIndex?: number;
}

/** The refusal when Check is pressed with nothing picked. */
export const PICK_A_GUESS = 'Pick a guess first.';
/** A wrong pick's lead; the setup's copy follows it with why. */
export const WRONG_PICK_LEAD: SpokenLine = { visible: 'Not quite:', spoken: 'Not quite:' };

function optionOf(gate: GuessGate, pick: string): GuessOption {
	const option = gate.options.find((candidate) => candidate.id === pick);
	if (!option) throw new Error(`guessGate: "${pick}" is not one of the options ${gate.options.map((candidate) => `"${candidate.id}"`).join(', ')}`);
	return option;
}

/** Whether the gate still holds its part of the board back. */
export function isCovered(gate: GuessGate, state: GateState): boolean {
	if (state.checked) return false;
	if (gate.cover.kind !== 'dial-from') return true;
	if (state.dialIndex === undefined) throw new Error('guessGate.isCovered: a dial-from cover needs the state\'s dial position');
	return state.dialIndex >= gate.cover.index;
}

/** The refusal a Check with no pick gets, or null when Check may run (a pick is made, or Check has already passed). */
export function checkRefusal(state: GateState): string | null {
	return !state.checked && state.guess === null ? PICK_A_GUESS : null;
}

/** The gate's own first problem, or null, for a setup's validator: its guesses have distinct ids, and one is the answer. */
export function gateProblem(gate: GuessGate): string | null {
	if (new Set(gate.options.map((option) => option.id)).size !== gate.options.length) return 'has two guesses with the same id';
	if (!gate.options.some((option) => option.id === gate.answer)) return `has the answer "${gate.answer}", which is not one of its guesses`;
	return null;
}

/** Whether a gate that covers the whole chart would open reading the very value Check sets, so the read gives it away. */
export const opensOnCheckRead = (gate: GuessGate, readOpening: number): boolean => gate.cover.kind === 'all' && gate.onCheck.read === readOpening;

const lowerFirst = (text: string) => text.charAt(0).toLowerCase() + text.slice(1);

/** The verdict's first words: "Yes, roll 1." for the answer only, "Not quite:" for every other pick (the 78dd34c rule). */
export function gateVerdictLead(gate: GuessGate, pick: string): SpokenLine {
	const option = optionOf(gate, pick);
	if (pick !== gate.answer) return WRONG_PICK_LEAD;
	return { visible: `Yes, ${lowerFirst(option.label.visible)}.`, spoken: `Yes, ${lowerFirst(option.label.spoken)}.` };
}

/**
 * The progress after one press of Check. Any committed pick reveals (`once`); with no pick, or once Check has passed,
 * the same object comes back, so a refused or repeated Check changes nothing.
 */
export function applyGateCheck<P extends CheckProgress>(progress: P, pick: string | null, gate: GuessGate): P {
	if (progress.checked || pick === null) return progress;
	optionOf(gate, pick);
	return { ...progress, ...recordCheck(progress, pick === gate.answer, 'once') };
}
