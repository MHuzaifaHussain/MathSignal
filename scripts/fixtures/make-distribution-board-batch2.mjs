// The seven batch-2 DistributionBoard setups, frozen: every string, spoken form, chart, control list and announcement
// the count, sums and hats modules produce, over every state a reader can reach on each setup (a full walk of its
// reducer over the controls it offers) and every state the batch-2 checks build by hand and draw or describe, some of
// which no reader can reach (a hats guess with the pencil parked, a checked sums board with no guess). A state those
// checks only hear announced is held as that announcement, in the record of the state it came from. Plus what each
// chance writer prints for the setups' chances and moments. Written before the board's shared modules grow for the
// distribution curve island, and compared record by record by check-boards after every later change (decision 0035).
// Never regenerate it: a change here is a change to a published page.
//
// node scripts/fixtures/make-distribution-board-batch2.mjs           prints the record counts
// node scripts/fixtures/make-distribution-board-batch2.mjs --write   writes distribution-board-batch2.json.gz
// node scripts/fixtures/make-distribution-board-batch2.mjs --check   recomputes and compares; never writes
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { isDeepStrictEqual } from 'node:util';
import { gunzipSync, gzipSync } from 'node:zlib';
import { fraction, subtractFractions } from '../../src/components/react/boardMath.ts';
import { spokenMath } from '../../src/components/react/spokenMath.ts';
import * as numbers from '../../src/components/react/distributionBoard/chanceNumbers.ts';
import * as countSay from '../../src/components/react/distributionBoard/countDescribe.ts';
import { countChart } from '../../src/components/react/distributionBoard/countChart.ts';
import * as countSt from '../../src/components/react/distributionBoard/countState.ts';
import { columnsOfModel, countModelAt, getCountSetup } from '../../src/components/react/distributionBoard/countSetups.ts';
import * as sumSay from '../../src/components/react/distributionBoard/sumDescribe.ts';
import { sumChart } from '../../src/components/react/distributionBoard/sumChart.ts';
import * as sumSt from '../../src/components/react/distributionBoard/sumState.ts';
import { PAIRINGS, PAIRING_IDS, pairMoments, totals } from '../../src/components/react/distributionBoard/pairings.ts';
import * as hats from '../../src/components/react/distributionBoard/hatsDescribe.ts';
import * as outSay from '../../src/components/react/distributionBoard/describe.ts';
import * as outState from '../../src/components/react/distributionBoard/state.ts';
import * as outSetups from '../../src/components/react/distributionBoard/setups.ts';
import { outcomesOf } from '../../src/components/react/distributionBoard/sources.ts';
import { mean, standardDeviation, torqueSign, variance } from '../../src/components/react/distributionBoard/model.ts';
import { remembered } from '../lib/remember.mjs';
import { assertRecordSerializable } from './make-distribution-board-week2.mjs';

export const BATCH2_SNAPSHOT_PATH = fileURLToPath(new URL('./distribution-board-batch2.json.gz', import.meta.url));

/** The published batch-2 setups, by mode. Listed here, not read from the registries, which grow after this snapshot. */
const COUNT_IDS = ['stars-slices', 'poisson-rate', 'first-six', 'geometric-memory'];
const SUM_IDS = ['two-dice-sum', 'dice-pairings'];
const HATS_ID = 'hats-balance';
const DIRECTIONS = [-1, 1];
const COUNT_REFUSALS = ['read-first', 'read-last', 'tail-first', 'tail-last', 'locked', 'no-guess'];
const SUM_REFUSALS = ['locked', 'no-guess', 'read-first', 'read-last'];
const OUTCOME_REFUSALS = ['below-range', 'above-range', 'locked', 'parked', 'not-editable'];
const COUNT_CHANCE_PLACES = [undefined, 'sentence', 'cell'];

/**
 * A call's result, or the message it throws. Several writers and copy functions throw by design (a denominator past
 * 10,000, a setup with no More than pair), and that refusal is published behavior too.
 */
function attempt(call) {
	try {
		return call();
	} catch (error) {
		return { throws: error.message };
	}
}

/** Each object's key, worked out once: a walk asks for a state's key up to four times, and states share their parts. */
const keysOfObjects = new WeakMap();

/**
 * The state's JSON with its keys sorted, so a state built by spreading fields matches the same state a reducer built.
 * No reducer changes a state it was given, so a key stays right.
 */
function canonicalKey(value) {
	if (value === null || typeof value !== 'object') return JSON.stringify(value);
	const known = keysOfObjects.get(value);
	if (known !== undefined) return known;
	const key = Array.isArray(value) ? `[${value.map(canonicalKey).join(',')}]` : `{${Object.keys(value).sort().map((name) => `${JSON.stringify(name)}:${canonicalKey(value[name])}`).join(',')}}`;
	keysOfObjects.set(value, key);
	return key;
}

/** Insertion-ordered states, deduplicated by their canonical JSON, so the order is the order they were first reached. */
function stateSet() {
	const states = new Map();
	return {
		add(state) {
			const key = canonicalKey(state);
			if (!states.has(key)) states.set(key, state);
			return state;
		},
		has: (state) => states.has(canonicalKey(state)),
		values: () => [...states.values()],
	};
}

/** Every state `reducer` reaches from `start` through the actions `actionsOf` offers, breadth first. */
function walk(start, reducer, actionsOf) {
	const seen = stateSet();
	const queue = [seen.add(start)];
	while (queue.length > 0) {
		const state = queue.shift();
		for (const action of actionsOf(state)) {
			const next = reducer(state, action);
			if (!seen.has(next)) queue.push(seen.add(next));
		}
	}
	return seen;
}

/** Adds the hand-built states to the walk's set and says how many the walk had not reached. */
function withHandBuilt(seen, handBuilt) {
	const before = seen.values().length;
	for (const state of handBuilt) seen.add(state);
	return { states: seen.values(), handBuilt: handBuilt.length, beyondWalk: seen.values().length - before };
}

const span = (low, high) => Array.from({ length: high - low + 1 }, (_, index) => low + index);

// ---- Count mode ----

/** Every action the count tray offers now, the presses the board refuses included. */
function countActions(state) {
	const setup = countSt.countSetupOf(state);
	const steps = (type) => DIRECTIONS.map((direction) => ({ type, direction }));
	const offered = {
		dial: () => setup.dial.values.map((_, index) => ({ type: 'dial', index })),
		missed: () => span(0, setup.missed.max).map((count) => ({ type: 'missed', count })),
		guess: () => setup.gate.options.map(({ id }) => ({ type: 'guess', id })),
		check: () => [{ type: 'check' }],
		read: () => steps('read'),
		tail: () => steps('tail'),
		spread: () => [true, false].map((on) => ({ type: 'spread', on })),
		presets: () => setup.presets.map(({ id }) => ({ type: 'preset', id })),
		table: () => [true, false].map((open) => ({ type: 'table', open })),
	};
	return [...countSt.controlsFor(state).flatMap((control) => offered[control]()), { type: 'reset' }];
}

/** The states the batch-2 count blocks build by spreading fields, each setup's own families. */
function countHandBuilt(setupId) {
	const start = countSt.initialCountState(setupId);
	const setup = countSt.countSetupOf(start);
	const checkedWith = (guess) => countSt.countReducer({ ...start, guess }, { type: 'check' });
	const guesses = setup.gate ? [null, ...setup.gate.options.map(({ id }) => id)] : [];
	if (setupId === 'poisson-rate') {
		const ghosts = [null, ...setup.presets.map((preset) => ({ variance: setup.dial.values[preset.dial], preset: preset.id }))];
		const looks = [{ spreadShown: false, ghost: null }, ...ghosts.map((ghost) => ({ spreadShown: true, ghost }))];
		return [...setup.dial.values.keys()].flatMap((dial) => span(0, 16).flatMap((read) => looks.map((look) => ({ ...start, dial, read, ...look }))));
	}
	if (setupId === 'first-six') {
		const after = (guess, read, tail) => ({ ...checkedWith(guess), read, tail });
		return [...guesses.map((guess) => ({ ...start, guess })), ...setup.gate.options.flatMap(({ id }) => span(1, 16).flatMap((read) => span(0, 15).map((tail) => after(id, read, tail))))];
	}
	if (setupId === 'stars-slices') {
		const dials = [...setup.dial.values.keys()];
		const before = dials.flatMap((dial) => span(0, 12).flatMap((read) => guesses.flatMap((guess) => [false, true].map((tableOpen) => ({ ...start, dial, read, guess, tableOpen })))));
		const opened = dials.flatMap((dial) => span(0, 12).map((read) => ({ ...checkedWith('settles'), dial, read })));
		return [...before, ...opened, ...['falls', 'same'].map(checkedWith)];
	}
	// geometric-memory
	const presetDials = setup.presets.map((preset) => preset.dial);
	const die = setup.presets.find((preset) => preset.id === 'die').dial;
	const before = span(0, 5).flatMap((missed) => span(1, 16).flatMap((read) => [false, true].flatMap((spreadShown) => guesses.flatMap((guess) => [false, true].map((tableOpen) => ({ ...start, dial: die, missed, read, spreadShown, guess, tableOpen }))))));
	const opened = presetDials.flatMap((dial) => span(0, 5).flatMap((missed) => span(1, 16).flatMap((read) => [false, true].map((spreadShown) => ({ ...checkedWith('exactly'), dial, missed, read, spreadShown })))));
	const opening = { ...checkedWith('exactly'), dial: die, missed: 0, read: 1 };
	const compared = [{ type: 'spread', on: true }, { type: 'preset', id: 'coin' }].reduce(countSt.countReducer, opening);
	// The checks read the first bar, bar 4 and the lump on every preset before a guess, though presets wait for Check.
	const lump = setup.axis.last + 1;
	const unguessed = presetDials.flatMap((dial) => [setup.axis.first, 4, lump].map((read) => ({ ...start, dial, read })));
	return [...before, ...opened, compared, ...unguessed];
}

function countStates(setupId) {
	const start = countSt.initialCountState(setupId);
	return withHandBuilt(walk(start, countSt.countReducer, countActions), countHandBuilt(setupId));
}

function countRecord(state) {
	const setup = countSt.countSetupOf(state);
	const hasTail = setup.tailOpening !== null;
	return {
		key: `count ${canonicalKey(state)}`,
		state,
		controlsFor: countSt.controlsFor(state),
		statusLine: attempt(() => countSay.statusLine(state)),
		boardLabel: attempt(() => countSay.boardLabel(state)),
		axisCaption: attempt(() => countSay.axisCaption(state)),
		coveredText: attempt(() => countSay.coveredText(state)),
		readOutput: attempt(() => countSay.readOutput(state)),
		readButtonNames: DIRECTIONS.map((direction) => attempt(() => countSay.readButtonName(state, direction))),
		tailOutput: attempt(() => countSay.tailOutput(state)),
		tailButtonNames: DIRECTIONS.map((direction) => attempt(() => countSay.tailButtonName(state, direction))),
		refusalTexts: COUNT_REFUSALS.map((refusal) => attempt(() => countSay.refusalText(state, refusal))),
		missedTexts: setup.missed ? span(0, setup.missed.max).map((count) => ({ count, valueText: countSay.missedValueText(state, count), description: countSay.missedDescription(state, count) })) : null,
		readLine: attempt(() => countSay.readLine(state)),
		meanLine: attempt(() => countSay.meanLine(state)),
		spreadLine: attempt(() => countSay.spreadLine(state)),
		missedNoticeLine: attempt(() => countSay.missedNoticeLine(state)),
		ghostLine: attempt(() => countSay.ghostLine(state)),
		tallestLine: attempt(() => countSay.tallestLine(state)),
		closingLine: attempt(() => countSay.closingLine(state)),
		readoutLines: attempt(() => countSay.readoutLines(state)),
		verdictLine: attempt(() => countSay.verdictLine(state)),
		verdictScopeLine: attempt(() => countSay.verdictScopeLine(state)),
		tableOf: attempt(() => countSay.tableOf(state)),
		tableFoldBody: attempt(() => countSay.tableFoldBody(state)),
		alreadyShowing: setup.presets.map(({ id }) => attempt(() => countSay.alreadyShowingLine(state, id))),
		countChart: attempt(() => countChart(state)),
		covered: countSt.chartCovered(state),
		asksGuess: countSt.asksGuess(state),
		activePreset: countSt.activePreset(state)?.id ?? null,
		visibleGhost: countSt.visibleGhost(state),
		spreadVisible: countSt.spreadVisible(state),
		readsLump: countSt.readsLump(state),
		unit: countSt.unitOf(state),
		readBlocked: DIRECTIONS.map((direction) => countSt.readBlocked(state, direction)),
		tailBlocked: hasTail ? DIRECTIONS.map((direction) => countSt.tailBlocked(state, direction)) : null,
		announcements: countActions(state).map((action) => {
			const next = countSt.countReducer(state, action);
			// CountBoard passes the tries missed when a slider run began: one press from this state is a run from here.
			return { action, announcement: attempt(() => countSay.countAnnouncement(next, action, state.missed)), unchanged: next === state, delay: countSt.announceDelay(state, action) };
		}),
	};
}

/** What a count setup says regardless of state: its labels, its gate's words, every dial position's slider text. */
function countSetupRecord(setupId) {
	const setup = getCountSetup(setupId);
	const { dial } = setup;
	return {
		key: `count setup ${setupId}`,
		COUNT_LABELS: countSay.COUNT_LABELS,
		LOCKED_TEXT: countSay.LOCKED_TEXT,
		initialState: countSt.initialCountState(setupId),
		dial: dial.kind === 'slider' ? { kind: dial.kind, label: dial.label, values: dial.values.map((value) => ({ value, format: dial.format(value), describe: dial.describe(value) })) } : { kind: dial.kind, values: dial.values },
		missed: setup.missed,
		gate: setup.gate,
		presets: setup.presets,
	};
}

// ---- Sums mode ----

function sumActions(state) {
	const setup = sumSt.sumSetupOf(state);
	const offered = {
		guess: () => setup.gate.options.map(({ id }) => ({ type: 'guess', guess: id })),
		check: () => [{ type: 'check' }],
		read: () => DIRECTIONS.map((direction) => ({ type: 'read', direction })),
		spread: () => [true, false].map((on) => ({ type: 'spread', on })),
		presets: () => setup.presets.map(({ id }) => ({ type: 'preset', id })),
		table: () => [true, false].map((open) => ({ type: 'table', open })),
	};
	return [...sumSt.controlsFor(state).flatMap((control) => offered[control]()), { type: 'reset' }];
}

/** The states the batch-2 sums blocks build by spreading fields. */
function sumHandBuilt(setupId) {
	const start = sumSt.initialSumState(setupId);
	const setup = sumSt.sumSetupOf(start);
	const run = (...actions) => actions.reduce(sumSt.sumReducer, start);
	const guesses = [null, ...setup.gate.options.map(({ id }) => id)];
	const reads = span(setup.axis.first, setup.axis.last);
	/** The label checks draw the marks without a guess, which Check would refuse. */
	const uncovered = { ...start, checked: true };
	if (setupId === 'two-dice-sum') {
		const after = (read, guess) => ({ ...run({ type: 'guess', guess }, { type: 'check' }), read });
		return [...guesses.map((guess) => ({ ...start, guess })), ...reads.flatMap((read) => setup.gate.options.flatMap(({ id }) => [false, true].map((tableOpen) => ({ ...after(read, id), tableOpen })))), uncovered];
	}
	// dice-pairings
	const checked = run({ type: 'guess', guess: 'between' }, { type: 'check' });
	const before = reads.flatMap((read) => guesses.flatMap((guess) => [false, true].map((tableOpen) => ({ ...start, read, guess, tableOpen }))));
	const ghosts = [null, ...PAIRING_IDS];
	const looks = [{ spreadShown: false, ghost: null }, ...ghosts.map((ghost) => ({ spreadShown: true, ghost }))];
	const after = setup.gate.options.flatMap(({ id: guess }) => PAIRING_IDS.flatMap((pairing) => reads.flatMap((read) => looks.map((look) => ({ ...checked, guess, pairing, read, ...look })))));
	// Another pairing with the spread hidden and its ghost kept, which the switch would clear.
	const hiddenSpread = [['between', 'copy'], ['between', 'mirror'], ['twice', 'copy']].map(([guess, id]) => ({ ...run({ type: 'guess', guess }, { type: 'check' }, { type: 'preset', id }), spreadShown: false }));
	return [...before, ...after, uncovered, ...hiddenSpread];
}

function sumStates(setupId) {
	return withHandBuilt(walk(sumSt.initialSumState(setupId), sumSt.sumReducer, sumActions), sumHandBuilt(setupId));
}

function sumRecord(state) {
	const setup = sumSt.sumSetupOf(state);
	return {
		key: `sums ${canonicalKey(state)}`,
		state,
		controlsFor: sumSt.controlsFor(state),
		statusLine: attempt(() => sumSay.statusLine(state)),
		boardLabel: attempt(() => sumSay.boardLabel(state)),
		readOutput: attempt(() => sumSay.readOutput(state)),
		verdictLine: attempt(() => sumSay.verdictLine(state)),
		verdictScopeLine: attempt(() => sumSay.verdictScopeLine(state)),
		meanLine: attempt(() => sumSay.meanLine(state)),
		spreadLines: attempt(() => sumSay.spreadLines(state)),
		ghostLine: attempt(() => sumSay.ghostLine(state)),
		readLine: attempt(() => sumSay.readLine(state)),
		convolutionLine: attempt(() => sumSay.convolutionLine(state)),
		tallestLine: attempt(() => sumSay.tallestLine(state)),
		readoutLines: attempt(() => sumSay.readoutLines(state)),
		chalkNote: attempt(() => sumSay.chalkNote(state)),
		tableOf: attempt(() => sumSay.tableOf(state)),
		tableFoldBody: attempt(() => sumSay.tableFoldBody(state)),
		alreadyShowing: setup.presets.map(({ id }) => attempt(() => sumSay.alreadyShowingLine(state, id))),
		sumChart: attempt(() => sumChart(state)),
		covered: sumSt.chartCovered(state),
		marksUncovered: sumSt.marksUncovered(state),
		visibleGhost: sumSt.visibleGhost(state),
		readBlocked: DIRECTIONS.map((direction) => sumSt.readBlocked(state, direction)),
		announcements: sumActions(state).map((action) => {
			const next = sumSt.sumReducer(state, action);
			return { action, announcement: attempt(() => sumSay.sumAnnouncement(next, action)), unchanged: next === state, delay: sumSt.announceDelay(state, action) };
		}),
	};
}

function sumSetupRecord(setupId) {
	const start = sumSt.initialSumState(setupId);
	const setup = sumSt.sumSetupOf(start);
	return {
		key: `sums setup ${setupId}`,
		SUM_LABELS: sumSay.SUM_LABELS,
		refusalTexts: SUM_REFUSALS.map((refusal) => attempt(() => sumSay.refusalText(refusal))),
		squareLines: PAIRING_IDS.map((pairing) => ({ pairing, lines: PAIRINGS[pairing].map((pair) => sumSay.squareLine(pair)) })),
		initialState: start,
		gate: setup.gate,
		presets: setup.presets,
	};
}

// ---- hats-balance, on the outcome mode ----

const hatsSetup = () => outSetups.getSetup(HATS_ID);
const pencilRange = (setup) => span(outState.parkedPencil(setup), setup.range[1] * setup.stepDenominator);
const firstOutcome = (setup) => outcomesOf(setup.source)[0].id;

/** What the hats board offers: every pencil position, Balance it, the presets, the table, a refused stepper press, Reset. */
function hatsActions(setup) {
	return [
		...pencilRange(setup).map((k) => ({ type: 'pencil', k })),
		{ type: 'balance' },
		...setup.presets.map((name) => ({ type: 'preset', name })),
		{ type: 'table', open: true }, { type: 'table', open: false },
		{ type: 'step', id: firstOutcome(setup), direction: 1 },
		{ type: 'reset' },
	];
}

/**
 * The states the batch-2 hats block builds by spreading fields: every preset balanced, with every guess and every place
 * the pencil goes afterward, the parked guess included, which Balance it refuses.
 */
function hatsHandBuilt(setup) {
	const start = outState.initialState(HATS_ID);
	const pencils = pencilRange(setup);
	return setup.presets.flatMap((name) => [false, true].flatMap((wholeBalanced) => {
		if (name === setup.wholePreset && !wholeBalanced) return []; // Balance it on Hats returned sets the flag.
		const balanced = { ...outState.reducer(start, { type: 'preset', name }), revealed: true, ...(wholeBalanced ? { wholeBalanced: true } : {}) };
		return pencils.flatMap((guess) => pencils.map((pencil) => ({ ...balanced, guess, pencil })));
	}));
}

function hatsStates() {
	const setup = hatsSetup();
	const actions = hatsActions(setup);
	return withHandBuilt(walk(outState.initialState(HATS_ID), outState.reducer, () => actions), hatsHandBuilt(setup));
}

const hatsSpoken = remembered(hats.hatsSpoken);
/** A visible outcome-mode line and what the hats board speaks for it (OutcomeBoard's week-3 speech). */
const hatsPair = (text) => (text === null ? null : { visible: text, spoken: hatsSpoken(text) });

function hatsRecord(state) {
	const setup = outState.setupOf(state);
	const distribution = outState.distributionNow(state);
	return {
		key: `outcome ${canonicalKey(state)}`,
		state,
		statusLine: attempt(() => hatsPair(outSay.statusLine(state))),
		feedbackLine: attempt(() => outSay.feedbackLine(state)),
		readoutLines: attempt(() => outSay.readoutLines(state)),
		chanceAfterOutcome: attempt(() => outSay.readoutLines(state).map((visible) => attempt(() => hats.chanceAfterOutcome(visible)))),
		hatsReadoutLines: attempt(() => hats.hatsReadoutLines(state)),
		tableRows: attempt(() => outSay.tableRows(state)),
		hatsTableRows: attempt(() => hats.hatsTableRows(state)),
		tableFoldSentence: attempt(() => hatsPair(outSay.tableFoldSentence(state))),
		formatPencil: attempt(() => outSay.formatPencil(setup, state.pencil)),
		describePencil: attempt(() => hatsPair(outSay.describePencil(setup, state.pencil))),
		balanceLine: attempt(() => hatsPair(outSay.balanceLine(state))),
		pencilLine: attempt(() => hatsPair(outSay.pencilLine(state))),
		meanLines: attempt(() => outSay.meanLines(state).map(hatsPair)),
		spreadLines: attempt(() => outSay.spreadLines(state).map(hatsPair)),
		ghostLine: attempt(() => hatsPair(outSay.ghostLine(state))),
		chartLabels: attempt(() => outSay.chartLabels(state)),
		presetNote: attempt(() => hats.presetNote(state)),
		hatsLines: attempt(() => hats.hatsLines(state)),
		refusalText: state.refusal ? attempt(() => hatsPair(outSay.refusalText(setup, state.refusal))) : null,
		covered: outState.isCovered(state),
		distributionNow: distribution,
		mean: mean(distribution),
		standardDeviation: standardDeviation(distribution),
		torqueSign: torqueSign(distribution, state.pencil, setup.stepDenominator),
		announcements: hatsActions(setup).map((action) => {
			const next = outState.reducer(state, action);
			return { action, announcement: attempt(() => hats.hatsAnnouncement(next, action)), unchanged: next === state };
		}),
	};
}

function hatsSetupRecord() {
	const setup = hatsSetup();
	const start = outState.initialState(HATS_ID);
	const kids = setup.presets.filter((name) => name !== setup.wholePreset);
	const kidMeans = kids.map((name) => mean(outState.distributionNow(outState.reducer(start, { type: 'preset', name }))));
	return {
		key: `outcome setup ${HATS_ID}`,
		boardLabel: hatsPair(outSay.boardLabel(setup)),
		coveredText: attempt(() => outSay.coveredText(setup)),
		tableHeaders: attempt(() => outSay.tableHeaders(setup)),
		refusalTexts: OUTCOME_REFUSALS.map((kind) => attempt(() => hatsPair(outSay.refusalText(setup, { kind })))),
		pencilSlider: pencilRange(setup).map((k) => ({ k, format: outSay.formatPencil(setup, k), describe: hatsPair(outSay.describePencil(setup, k)) })),
		sharedPoint: attempt(() => hats.sharedPoint(kidMeans, HATS_ID)),
		week3Spoken: ['P(X = 1) = 1/3', 'X = 0 + 1/3', '−0.50'].map((text) => ({ text, spokenMath: spokenMath(text), week3Spoken: hats.week3Spoken(spokenMath(text)) })),
		STAGE_LABELS: outSay.STAGE_LABELS,
		CONTROL_LABELS: outSay.CONTROL_LABELS,
		parkedPencil: outState.parkedPencil(setup),
		initialState: start,
	};
}

// ---- What the chance writers print for the setups' values ----

/** Every writer that takes one chance, on one chance. */
const chanceWriters = (value) => ({
	value,
	chanceLine: attempt(() => numbers.chanceLine(value)),
	chanceLineNamed: attempt(() => numbers.chanceLine(value, { named: true })),
	chanceClause: attempt(() => numbers.chanceClause(value)),
	chanceTableCell: attempt(() => numbers.chanceTableCell(value)),
	floatTableCell: value.kind === 'float' ? attempt(() => numbers.floatTableCell(value.value)) : null,
	sizeLine: attempt(() => numbers.sizeLine(value)),
});

/** Every writer that takes a mean or a variance. */
const momentWriters = (mu, sigmaSquared) => ({
	mean: mu,
	variance: sigmaSquared,
	meanAmount: attempt(() => numbers.amountLine(mu)),
	meanPosition: attempt(() => numbers.positionLine(mu)),
	varianceAmount: attempt(() => numbers.amountLine(sigmaSquared)),
	root: attempt(() => numbers.rootLine(sigmaSquared)),
	sigma: attempt(() => numbers.sigmaLine(sigmaSquared)),
	marks: [attempt(() => numbers.markLabel('mu', mu)), attempt(() => numbers.markLabel('sigma', sigmaSquared)), attempt(() => numbers.markLabel('ghost', sigmaSquared))],
});

function countWriterRecords(setupId) {
	const setup = getCountSetup(setupId);
	const { axis } = setup;
	return setup.dial.values.map((parameter, dial) => {
		const model = countModelAt(setup, dial);
		const columns = columnsOfModel(model);
		const powersOf = (base) => span(0, axis.last).map((k) => attempt(() => numbers.powerLine(base, k)));
		return {
			key: `writers count ${setupId} dial ${dial}`,
			parameter,
			parameterAmount: attempt(() => numbers.amountLine(parameter)),
			parameterPosition: attempt(() => numbers.positionText(parameter)),
			exp: setup.family === 'poisson' ? attempt(() => numbers.expLine(parameter)) : null,
			ratio: attempt(() => numbers.ratioLine(parameter.numerator, parameter.denominator)),
			powers: powersOf(parameter),
			complementPowers: setup.family === 'geometric' ? powersOf(subtractFractions(fraction(1, 1), parameter)) : null,
			factorials: span(0, axis.last).map((k) => numbers.factorialLine(k)),
			chances: columns.map(chanceWriters),
			barsList: attempt(() => numbers.listLine(model.bars)),
			tallestList: attempt(() => numbers.listLine(model.tallest.map((value) => columns[value - axis.first]))),
			moments: momentWriters(model.mean, model.variance),
		};
	});
}

/** The chances a distribution of equally likely outcomes gives, as a count of outcomes and as an exact chance. */
function countedWriters(distribution) {
	return distribution.bars.map(({ value, weight }) => ({
		value,
		counted: COUNT_CHANCE_PLACES.map((place) => attempt(() => numbers.countChanceLine(weight, distribution.totalWeight, { place }))),
		...chanceWriters(numbers.exactChance(fraction(weight, distribution.totalWeight))),
	}));
}

function sumWriterRecords() {
	return PAIRING_IDS.map((pairing) => {
		const moments = pairMoments(pairing);
		return {
			key: `writers sums ${pairing}`,
			chances: countedWriters(totals(pairing)),
			moments: momentWriters(moments.meanTotal, moments.varianceTotal),
			parts: Object.fromEntries(Object.entries(moments).map(([name, value]) => [name, { value, amount: attempt(() => numbers.amountLine(value)), position: attempt(() => numbers.positionLine(value)) }])),
		};
	});
}

function hatsWriterRecords() {
	const start = outState.initialState(HATS_ID);
	return hatsSetup().presets.map((name) => {
		const distribution = outState.distributionNow(outState.reducer(start, { type: 'preset', name }));
		return { key: `writers outcome ${HATS_ID} ${name}`, chances: countedWriters(distribution), moments: momentWriters(mean(distribution), variance(distribution)) };
	});
}

/** The writers' fixed texts. */
const constantsRecord = () => ({
	key: 'writers constants',
	CHANCE_PLACES: numbers.CHANCE_PLACES,
	MARK_PLACES: numbers.MARK_PLACES,
	MAX_SHOWN_DENOMINATOR: numbers.MAX_SHOWN_DENOMINATOR,
	ROUNDING_GUARD: numbers.ROUNDING_GUARD,
	UNDER_TEXT: numbers.UNDER_TEXT,
	ROUNDED_TABLE_SENTENCE: numbers.ROUNDED_TABLE_SENTENCE,
	LE_CAM_BOUND_LINE: numbers.LE_CAM_BOUND_LINE,
});

// ---- The snapshot ----

export function batch2DistributionSnapshot() {
	const count = Object.fromEntries(COUNT_IDS.map((id) => [id, countStates(id)]));
	const sums = Object.fromEntries(SUM_IDS.map((id) => [id, sumStates(id)]));
	const outcome = { [HATS_ID]: hatsStates() };
	const all = { ...count, ...sums, ...outcome };
	const writers = [constantsRecord(), ...COUNT_IDS.flatMap(countWriterRecords), ...sumWriterRecords(), ...hatsWriterRecords()];
	return {
		counts: {
			count: COUNT_IDS.length + COUNT_IDS.reduce((total, id) => total + count[id].states.length, 0),
			sums: SUM_IDS.length + SUM_IDS.reduce((total, id) => total + sums[id].states.length, 0),
			outcome: 1 + outcome[HATS_ID].states.length,
			writers: writers.length,
			states: Object.fromEntries(Object.entries(all).map(([id, found]) => [id, found.states.length])),
			handBuilt: Object.fromEntries(Object.entries(all).map(([id, found]) => [id, { built: found.handBuilt, beyondWalk: found.beyondWalk }])),
		},
		count: [...COUNT_IDS.map(countSetupRecord), ...COUNT_IDS.flatMap((id) => count[id].states.map(countRecord))],
		sums: [...SUM_IDS.map(sumSetupRecord), ...SUM_IDS.flatMap((id) => sums[id].states.map(sumRecord))],
		outcome: [hatsSetupRecord(), ...outcome[HATS_ID].states.map(hatsRecord)],
		writers,
	};
}

const MODES = ['count', 'sums', 'outcome', 'writers'];

// ---- Storage ----
// Written out record by record the snapshot is about 390 MB of JSON, near Node's longest string and too much to parse
// in every check run. Most field values repeat across states (the same chart, table or announcement), so the file
// keeps each distinct value of a field once, in a table, and a stored record holds the value's index in its field's
// table; an announcement list holds one index per announcement. The key stays inline, so a failure still names it.

const LIST_FIELDS = ['announcements'];
const tableName = (mode, field) => `${mode}.${field}`;

/** The record with every field but its key replaced by the index of its value in that field's table. */
function storedRecord(record, mode, tables) {
	const indexOf = (name, value) => {
		const json = JSON.stringify(value);
		const table = tables.get(name) ?? tables.set(name, new Map()).get(name);
		if (!table.has(json)) table.set(json, table.size);
		return table.get(json);
	};
	return Object.fromEntries(Object.entries(record).map(([field, value]) => {
		if (field === 'key') return [field, value];
		const name = tableName(mode, field);
		return [field, LIST_FIELDS.includes(field) ? value.map((entry) => indexOf(name, entry)) : indexOf(name, value)];
	}));
}

/** The record a stored one stands for, its values read back from the tables. */
function resolvedRecord(stored, mode, tables) {
	return Object.fromEntries(Object.entries(stored).map(([field, value]) => {
		if (field === 'key') return [field, value];
		const table = tables[tableName(mode, field)];
		if (!table) throw new Error(`make-distribution-board-batch2: the fixture has no table for ${mode} field "${field}"`);
		return [field, LIST_FIELDS.includes(field) ? value.map((index) => table[index]) : table[value]];
	}));
}

/** The first field, in the record's order, that the two records don't share. */
function firstDifferingField(actual, expected) {
	return [...new Set([...Object.keys(actual), ...Object.keys(expected)])].find((field) => !(field in actual && field in expected && isDeepStrictEqual(actual[field], expected[field])));
}

/** The counts, then every record in order; a failure names the record's key and field. Both --check and check-boards call it. */
export function compareBatch2WithFixture(actual, fixture) {
	assert.deepEqual(actual.counts, fixture.counts, 'the batch-2 distribution state counts');
	for (const mode of MODES) {
		assert.equal(actual[mode].length, fixture[mode].length, `${mode} records`);
		for (let index = 0; index < actual[mode].length; index += 1) {
			const record = actual[mode][index];
			// The JSON round trip below would turn a −0, NaN or Infinity into another value and hide it: refuse them first.
			assertRecordSerializable(record, record.key);
			const expected = resolvedRecord(fixture[mode][index], mode, fixture.tables);
			// A record equal to what the fixture's JSON holds is the same after a round trip, so most need none.
			if (isDeepStrictEqual(record, expected)) continue;
			const found = JSON.parse(JSON.stringify(record));
			if (isDeepStrictEqual(found, expected)) continue;
			assert.deepEqual(found, expected, `${record.key}: ${firstDifferingField(found, expected)}`);
		}
	}
}

export const readBatch2Fixture = () => JSON.parse(gunzipSync(readFileSync(BATCH2_SNAPSHOT_PATH)).toString('utf8'));

function writeSnapshot() {
	const snapshot = batch2DistributionSnapshot();
	const tables = new Map();
	const stored = { counts: snapshot.counts };
	for (const mode of MODES) {
		snapshot[mode].forEach((record) => assertRecordSerializable(record, record.key));
		stored[mode] = snapshot[mode].map((record) => storedRecord(record, mode, tables));
	}
	stored.tables = Object.fromEntries([...tables].map(([name, values]) => [name, [...values.keys()].map((json) => JSON.parse(json))]));
	const json = JSON.stringify(stored);
	const zipped = gzipSync(json, { level: 9 });
	writeFileSync(BATCH2_SNAPSHOT_PATH, zipped);
	console.log(MODES.map((mode) => `${mode} ${snapshot.counts[mode]}`).join(' '), 'records');
	console.log(`wrote ${BATCH2_SNAPSHOT_PATH}: ${json.length} bytes of JSON, ${zipped.length} gzipped`);
}

function checkSnapshot() {
	try {
		compareBatch2WithFixture(batch2DistributionSnapshot(), readBatch2Fixture());
	} catch (error) {
		console.error(`batch-2 distribution snapshot differs from the fixture: ${error.message.split('\n')[0]}`);
		process.exit(1);
	}
	console.log('batch-2 distribution snapshot matches the fixture');
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
	if (process.argv.includes('--write')) writeSnapshot();
	else if (process.argv.includes('--check')) checkSnapshot();
	else {
		const snapshot = batch2DistributionSnapshot();
		console.log(`${JSON.stringify(snapshot.counts)} (pass --write to write the snapshot, --check to compare)`);
		for (const mode of MODES) console.log(`${mode}: ${JSON.stringify(snapshot[mode]).length} bytes of JSON`);
	}
}
