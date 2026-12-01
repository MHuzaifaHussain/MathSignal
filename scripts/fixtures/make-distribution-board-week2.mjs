// The eight published DistributionBoard setups, frozen: every string, spoken form, value, table cell, chart column,
// tick, gridline, mark and announcement the outcome, family and density modes produce, over the states the week-2
// checks reach plus every preset, read, pencil, stage and table state. The snapshot is written once, at the commit
// before the board grows its count and sums modes, and check-boards compares every later build against it record
// by record (decision 0027). Never regenerate it: a change here is a change to a published page.
//
// node scripts/fixtures/make-distribution-board-week2.mjs           prints the record counts
// node scripts/fixtures/make-distribution-board-week2.mjs --write   writes distribution-board-week2.json.gz
// node scripts/fixtures/make-distribution-board-week2.mjs --check   recomputes and compares; never writes
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { gunzipSync, gzipSync } from 'node:zlib';
import { spokenMathLine, spokenMathTwin } from '../../src/components/react/spokenMath.ts';
import * as outSay from '../../src/components/react/distributionBoard/describe.ts';
import * as outState from '../../src/components/react/distributionBoard/state.ts';
import * as outSetups from '../../src/components/react/distributionBoard/setups.ts';
import { outcomesOf } from '../../src/components/react/distributionBoard/sources.ts';
import { mean, standardDeviation, torqueSign } from '../../src/components/react/distributionBoard/model.ts';
import * as famSay from '../../src/components/react/distributionBoard/familyDescribe.ts';
import { familyChart } from '../../src/components/react/distributionBoard/familyChart.ts';
import * as famState from '../../src/components/react/distributionBoard/familyState.ts';
import * as denSay from '../../src/components/react/distributionBoard/densityDescribe.ts';
import { densityChart } from '../../src/components/react/distributionBoard/densityChart.ts';
import * as denState from '../../src/components/react/distributionBoard/densityState.ts';

export const SNAPSHOT_PATH = fileURLToPath(new URL('./distribution-board-week2.json.gz', import.meta.url));

/** The published setups, by mode. Listed here, not read from the registries, which grow after this snapshot. */
const OUTCOME_IDS = ['candy-build', 'coins-heads', 'candy-balance', 'candy-spread'];
const FAMILY_IDS = ['coins-binomial', 'binomial-spread'];
const DENSITY_IDS = ['sand-pour', 'sand-interval'];
const OUTCOME_STAGES = ['pictures', 'numbers', 'symbols'];
const REFUSAL_KINDS = ['below-range', 'above-range', 'locked', 'parked', 'not-editable'];
const FAMILY_REFUSALS = ['no-guess', 'locked', 'read-below', 'read-above'];
const DIRECTIONS = [1, -1];
/** The pencil positions the week-2 sweep presses (cb "No sentence on any setup"), as k. */
const SWEEP_PENCILS = [-3, 6, 18];
/** The goal states the frozen copy block checks on candy-build (cb "The follow-up goal"), as face values. */
const CANDY_GOAL_VALUES = [[1, 0, 1, 0, 1, 5], [0, 0, 0, 1, 1, 5], [1, 0, 0, 0, 0, 5], [1, 1, 1, 1, 0, 5]];
/** The covered walks of the frozen copy block (cb "Covered strings reveal nothing"), as values in outcome order. */
const COVERED_WALKS = { 'candy-build': [[0, 0, 0, 1, 1, 4], [1, 2, 3, 4, 5, 6]], 'coins-heads': [[1, 1, 1, 1], [2, 0, 1, 0]] };

const stateKey = (mode, state) => `${mode} ${JSON.stringify(state)}`;

/** Insertion-ordered states, deduplicated by their JSON, so the order is the order they were first reached. */
function stateSet() {
	const states = new Map();
	return {
		add(state) {
			const key = JSON.stringify(state);
			if (!states.has(key)) states.set(key, state);
			return state;
		},
		has: (state) => states.has(JSON.stringify(state)),
		values: () => [...states.values()],
	};
}

// ---- Outcome mode ----

const outcomeIdsOf = (setup) => outcomesOf(setup.source).map((outcome) => outcome.id);
const stepAction = (id, direction) => ({ type: 'step', id, direction });
const stepsTo = (setup, values) => outcomeIdsOf(setup).flatMap((id, index) => Array.from({ length: values[index] }, () => stepAction(id, 1)));
const pencilRange = (setup) => {
	const low = outState.parkedPencil(setup);
	const high = setup.range[1] * setup.stepDenominator;
	return Array.from({ length: high - low + 1 }, (_, index) => low + index);
};

/** The week-2 sweep's action list (cb "No sentence on any setup"), with the table switch added. */
function outcomeActions(setup) {
	return [
		...outcomeIdsOf(setup).flatMap((id) => DIRECTIONS.map((direction) => stepAction(id, direction))),
		...setup.presets.map((name) => ({ type: 'preset', name })),
		{ type: 'check' }, { type: 'show-answer' }, { type: 'check-goal' },
		...OUTCOME_STAGES.map((stage) => ({ type: 'stage', stage })),
		...SWEEP_PENCILS.map((k) => ({ type: 'pencil', k })), { type: 'balance' },
		{ type: 'spread', on: true }, { type: 'spread', on: false },
		{ type: 'table', open: true }, { type: 'table', open: false },
		{ type: 'reset' },
	];
}

/** The week-2 sweep's starts: the opening, each preset with every switch on, and a shown answer on goal setups. */
function sweepStarts(setup) {
	const start = outState.initialState(setup.id);
	const presetStates = setup.presets.map((name) => ({
		...start,
		values: outSetups.zipValues(setup, outSetups.presetValues(setup, name)),
		activePreset: name,
		checked: true,
		revealed: true,
		spreadShown: true,
		pencil: 6,
		guess: setup.kind === 'balance' ? 6 : null,
		goal: setup.goalAfterCard ? 'open' : null,
	}));
	const starts = [start, ...presetStates];
	if (setup.card) starts.push([{ type: 'check' }, { type: 'check' }, { type: 'show-answer' }].reduce(outState.reducer, start));
	return starts;
}

function goalSeeds(setup, walk) {
	const start = outState.initialState(setup.id);
	for (const values of COVERED_WALKS[setup.id]) {
		const firstId = outcomeIdsOf(setup)[0];
		walk(start, [...stepsTo(setup, values), { type: 'check' }, { type: 'preset', name: outSetups.ALL_ZERO }, { type: 'stage', stage: 'symbols' }, stepAction(firstId, -1)]);
	}
	walk(start, [{ type: 'check' }, { type: 'check' }, { type: 'show-answer' }]);
	const top = Array.from({ length: setup.range[1] + 1 }, () => stepAction(outcomeIdsOf(setup)[0], 1));
	walk(start, top);
	const matched = walk(start, [...stepsTo(setup, setup.card), { type: 'check' }]);
	for (const name of setup.presets) walk(matched, [{ type: 'preset', name }]);
	for (const stage of OUTCOME_STAGES) walk(matched, [{ type: 'stage', stage }, { type: 'table', open: true }]);
	for (const id of outcomeIdsOf(setup)) for (const direction of DIRECTIONS) walk(matched, [stepAction(id, direction), { type: 'check-goal' }]);
	if (setup.id === 'candy-build') {
		for (const values of CANDY_GOAL_VALUES) {
			const moves = outcomeIdsOf(setup).flatMap((id, index) => {
				const change = values[index] - setup.card[index];
				return Array.from({ length: Math.abs(change) }, () => stepAction(id, Math.sign(change)));
			});
			walk(matched, [...moves, { type: 'check-goal' }]);
		}
	}
}

/** Every pencil position before and after "Balance it" on every preset, and the exploration after it. */
function balanceSeeds(setup, walk) {
	const start = outState.initialState(setup.id);
	walk(start, [{ type: 'balance' }]);
	for (const name of setup.presets) {
		const opening = walk(start, [{ type: 'preset', name }]);
		const balancedK = (() => {
			const center = mean(outState.distributionNow(opening));
			return (center.numerator * setup.stepDenominator) / center.denominator;
		})();
		for (const k of pencilRange(setup)) {
			const moved = walk(opening, [{ type: 'pencil', k }]);
			if (k !== outState.parkedPencil(setup)) walk(moved, [{ type: 'balance' }]);
		}
		for (const guess of [balancedK, 0]) {
			const revealed = walk(opening, [{ type: 'pencil', k: guess }, { type: 'balance' }]);
			for (const k of pencilRange(setup)) walk(revealed, [{ type: 'pencil', k }]);
			walk(revealed, [{ type: 'table', open: true }]);
			for (const id of outcomeIdsOf(setup)) for (const direction of DIRECTIONS) walk(revealed, [stepAction(id, direction)]);
		}
	}
}

function spreadSeeds(setup, walk) {
	const start = outState.initialState(setup.id);
	const shown = walk(start, [{ type: 'spread', on: true }]);
	for (const from of setup.presets) {
		walk(start, [{ type: 'preset', name: from }]);
		const at = walk(shown, [{ type: 'preset', name: from }]);
		for (const to of setup.presets) walk(at, [{ type: 'preset', name: to }, { type: 'table', open: true }, { type: 'spread', on: false }]);
	}
	for (const id of outcomeIdsOf(setup)) for (const direction of DIRECTIONS) walk(shown, [stepAction(id, direction)]);
}

/** The frozen spoken-lines block's walk (cb "every line a screen reader can reach"), in its order. */
function spokenBlockWalk(setup, walk) {
	const start = outState.initialState(setup.id);
	walk(start, [
		{ type: 'stage', stage: 'symbols' }, { type: 'check' }, { type: 'check' }, { type: 'show-answer' },
		{ type: 'stage', stage: 'symbols' }, { type: 'check-goal' }, stepAction(outcomeIdsOf(setup)[0], 1),
		{ type: 'pencil', k: 3 }, { type: 'balance' }, { type: 'spread', on: true },
		...setup.presets.map((name) => ({ type: 'preset', name })),
	]);
}

function outcomeStates() {
	const states = stateSet();
	for (const setupId of OUTCOME_IDS) {
		const setup = outSetups.getSetup(setupId);
		const walk = (from, actions) => actions.reduce((state, action) => states.add(outState.reducer(state, action)), from);
		// The week-2 sweep: each start, each action once and twice.
		for (const start of sweepStarts(setup)) {
			states.add(start);
			for (const action of outcomeActions(setup)) walk(start, [action, action]);
		}
		spokenBlockWalk(setup, walk);
		if (setup.kind === 'goal') goalSeeds(setup, walk);
		if (setup.kind === 'balance') balanceSeeds(setup, walk);
		if (setup.kind === 'spread') spreadSeeds(setup, walk);
	}
	return states.values();
}

/** The actions each record replays for its announcements: the sweep's list, plus the pencil track's two ends. */
function outcomeRecordActions(setup) {
	const ends = setup.kind === 'balance' ? [outState.parkedPencil(setup), setup.range[1] * setup.stepDenominator].map((k) => ({ type: 'pencil', k })) : [];
	return [...outcomeActions(setup), ...ends];
}

const spokenOf = (line) => (line === null ? null : spokenMathLine(line).spoken);

function outcomeRecord(state) {
	const setup = outState.setupOf(state);
	const ids = outcomeIdsOf(setup);
	const distribution = outState.distributionNow(state);
	const verdict = outSay.feedbackLine(state) ?? outSay.balanceLine(state);
	return {
		key: stateKey('outcome', state),
		state,
		statusLine: outSay.statusLine(state),
		feedbackLine: outSay.feedbackLine(state),
		goalLine: outSay.goalLine(state),
		readoutLines: outSay.readoutLines(state),
		symbolLines: outSay.symbolLines(state),
		tableRows: outSay.tableRows(state),
		tableFoldSentence: outSay.tableFoldSentence(state),
		formatPencil: outSay.formatPencil(setup, state.pencil),
		describePencil: outSay.describePencil(setup, state.pencil),
		balanceLine: outSay.balanceLine(state),
		pencilLine: outSay.pencilLine(state),
		meanLines: outSay.meanLines(state),
		spreadLines: outSay.spreadLines(state),
		ghostLine: outSay.ghostLine(state),
		stepperHeaders: outSay.stepperHeaders(setup, state.stage),
		chartLabels: outSay.chartLabels(state),
		rows: ids.map((id) => ({
			id,
			rowText: outSay.rowText(state, id),
			raise: outSay.stepperName(state, id, 1),
			lower: outSay.stepperName(state, id, -1),
			raiseBlocked: outState.stepBlocked(state, id, 1),
			lowerBlocked: outState.stepBlocked(state, id, -1),
		})),
		refusalText: state.refusal ? outSay.refusalText(setup, state.refusal) : null,
		covered: outState.isCovered(state),
		allowedStages: OUTCOME_STAGES.filter((stage) => outState.stageAllowed(state, stage)),
		spoken: {
			statusLine: spokenOf(outSay.statusLine(state)),
			goalLine: spokenOf(outSay.goalLine(state)),
			readouts: [...outSay.readoutLines(state), ...outSay.meanLines(state), ...[outSay.pencilLine(state)].filter(Boolean), ...outSay.spreadLines(state), ...[outSay.ghostLine(state)].filter(Boolean)].map(spokenOf),
			symbolLines: outSay.symbolLines(state).map(spokenOf),
			verdict: spokenOf(verdict),
		},
		distributionNow: distribution,
		mean: mean(distribution),
		standardDeviation: standardDeviation(distribution),
		torqueSign: setup.kind === 'balance' ? torqueSign(distribution, state.pencil, setup.stepDenominator) : null,
		announcements: outcomeRecordActions(setup).map((action) => {
			const next = outState.reducer(state, action);
			return { action, announcement: outSay.announcementFor(next, action), unchanged: next === state };
		}),
	};
}

/** What a setup says regardless of state: names, headers, every refusal, every pencil position's slider text. */
function outcomeSetupRecord(setupId) {
	const setup = outSetups.getSetup(setupId);
	const outcomes = outcomesOf(setup.source);
	return {
		key: `outcome setup ${setupId}`,
		boardLabel: outSay.boardLabel(setup),
		coveredText: outSay.coveredText(setup),
		tableHeaders: outSay.tableHeaders(setup),
		stepperHeaders: OUTCOME_STAGES.map((stage) => outSay.stepperHeaders(setup, stage)),
		refusalTexts: REFUSAL_KINDS.map((kind) => outSay.refusalText(setup, { kind })),
		pencilSlider: pencilRange(setup).map((k) => ({ k, format: outSay.formatPencil(setup, k), describe: outSay.describePencil(setup, k) })),
		outcomesOf: outcomes,
		wording: {
			outcomeWord: setup.wording.outcomeWord,
			valueTexts: Array.from({ length: setup.range[1] + 1 }, (_, value) => setup.wording.valueText(value)),
			names: outcomes.map((outcome) => [setup.wording.raiseName(outcome.label), setup.wording.lowerName(outcome.label)]),
		},
		STAGE_LABELS: outSay.STAGE_LABELS,
		CONTROL_LABELS: outSay.CONTROL_LABELS,
		parkedPencil: outState.parkedPencil(setup),
		initialState: outState.initialState(setupId),
	};
}

// ---- Family mode ----

const famRun = (state, actions) => actions.reduce(famState.familyReducer, state);
const span = ([low, high]) => Array.from({ length: high - low + 1 }, (_, index) => low + index);

/** coins-binomial: every state the reader can reach, by a full walk over every control. */
function coinsBinomialStates(add) {
	const start = famState.initialFamilyState('coins-binomial');
	const setup = famState.familySetupOf(start);
	const actions = [
		...span(setup.nRange).map((n) => ({ type: 'n', n })),
		...DIRECTIONS.map((direction) => ({ type: 'read', direction })),
		...setup.guess.options.map((guess) => ({ type: 'guess', guess })),
		{ type: 'table', open: true }, { type: 'table', open: false },
		...setup.presets.map(({ name }) => ({ type: 'preset', name })),
		{ type: 'check' }, { type: 'reset' },
	];
	const seen = stateSet();
	const queue = [seen.add(start)];
	while (queue.length > 0) {
		const state = queue.shift();
		for (const action of actions) {
			const next = famState.familyReducer(state, action);
			if (!seen.has(next)) queue.push(seen.add(next));
		}
	}
	for (const state of seen.values()) add(state);
}

/** Every value "Read the bar for" can point at, by read presses from where the n and p moves leave it. */
function readSweep(state) {
	const reads = [];
	let at = state;
	while (at.read > 0) at = famState.familyReducer(at, { type: 'read', direction: -1 });
	reads.push(at);
	while (at.read < at.n) {
		at = famState.familyReducer(at, { type: 'read', direction: 1 });
		reads.push(at);
	}
	return reads;
}

/**
 * binomial-spread: every (n, p) × every read, both read refusals, the spread and the table switched on where the n and
 * p moves leave the read, and every preset-to-preset ghost. The spread and table lines don't depend on the read, so
 * their product with it would repeat records. A full walk is out of reach: the ghost survives every later move.
 */
function binomialSpreadStates(add) {
	const start = famState.initialFamilyState('binomial-spread');
	const setup = famState.familySetupOf(start);
	for (const n of span(setup.nRange)) {
		for (const j of span(setup.jRange)) {
			const at = add(famRun(start, [{ type: 'n', n }, { type: 'p', j }]));
			const reads = readSweep(at);
			for (const read of reads) add(read);
			add(famState.familyReducer(reads[0], { type: 'read', direction: -1 }));
			add(famState.familyReducer(reads.at(-1), { type: 'read', direction: 1 }));
			for (const [spread, open] of [[true, false], [false, true], [true, true]]) add(famRun(at, [{ type: 'spread', on: spread }, { type: 'table', open }]));
		}
	}
	const shown = famState.familyReducer(start, { type: 'spread', on: true });
	for (const from of setup.presets) {
		add(famState.familyReducer(start, { type: 'preset', name: from.name }));
		const at = famState.familyReducer(shown, { type: 'preset', name: from.name });
		for (const to of setup.presets) {
			const ghosted = add(famState.familyReducer(at, { type: 'preset', name: to.name }));
			add(famState.familyReducer(ghosted, { type: 'table', open: true }));
			add(famState.familyReducer(ghosted, { type: 'read', direction: -1 }));
			add(famState.familyReducer(ghosted, { type: 'n', n: Math.max(setup.nRange[0], ghosted.n - 1) }));
			add(famState.familyReducer(ghosted, { type: 'p', j: Math.min(setup.jRange[1], ghosted.j + 1) }));
			add(famState.familyReducer(ghosted, { type: 'spread', on: false }));
		}
	}
}

function familyStates() {
	const states = stateSet();
	coinsBinomialStates(states.add);
	binomialSpreadStates(states.add);
	return states.values();
}

/** A slider's neighbors and its two ends: what one key press, Home or End, reaches. */
const sliderStops = (value, [low, high]) => [...new Set([low, value - 1, value + 1, high])].filter((stop) => stop >= low && stop <= high);

function familyRecordActions(state) {
	const setup = famState.familySetupOf(state);
	const common = [
		...DIRECTIONS.map((direction) => ({ type: 'read', direction })),
		{ type: 'table', open: true }, { type: 'table', open: false },
		...setup.presets.map(({ name }) => ({ type: 'preset', name })),
		{ type: 'reset' },
	];
	if (setup.kind === 'guess') {
		return [...span(setup.nRange).map((n) => ({ type: 'n', n })), ...common, ...setup.guess.options.map((guess) => ({ type: 'guess', guess })), { type: 'check' }];
	}
	return [
		...sliderStops(state.n, setup.nRange).map((n) => ({ type: 'n', n })),
		...sliderStops(state.j, setup.jRange).map((j) => ({ type: 'p', j })),
		...common,
		{ type: 'spread', on: true }, { type: 'spread', on: false },
	];
}

function familyRecord(state) {
	const setup = famState.familySetupOf(state);
	const verdict = famSay.verdictLine(state);
	return {
		key: stateKey('family', state),
		state,
		statusLine: famSay.statusLine(state),
		sequenceItems: famSay.sequenceItems(state),
		readOutput: famSay.readOutput(state),
		readLine: famSay.readLine(state),
		tallestLine: famSay.tallestLine(state),
		totalLine: famSay.totalLine(state),
		meanLine: famSay.meanLine(state),
		spreadLine: famSay.spreadLine(state),
		ghostLine: famSay.ghostLine(state),
		readoutLines: famSay.readoutLines(state),
		guessLine: famSay.guessLine(state),
		verdictLine: verdict,
		refusalTexts: FAMILY_REFUSALS.map((refusal) => famSay.refusalText(state, refusal)),
		readButtonNames: DIRECTIONS.map((direction) => famSay.readButtonName(state, direction)),
		readBlocked: DIRECTIONS.map((direction) => famState.readBlocked(state, direction)),
		chartLabels: famSay.chartLabels(state),
		tableOf: famSay.tableOf(state),
		tableFoldSentence: famSay.tableFoldSentence(state),
		familyChart: familyChart(state),
		activePreset: famState.activePreset(state),
		covered: famState.isCovered(state),
		presetsLocked: famState.presetsLocked(state),
		visibleGhost: famState.visibleGhost(state),
		spoken: {
			statusLine: spokenMathTwin(famSay.statusLine(state)).spoken,
			readoutLines: famSay.readoutLines(state).map((line) => spokenMathTwin(line).spoken),
			verdict: verdict === null ? null : spokenMathLine(verdict).spoken,
		},
		kind: setup.kind,
		announcements: familyRecordActions(state).map((action) => {
			const next = famState.familyReducer(state, action);
			return { action, announcement: famSay.familyAnnouncement(state, next, action), unchanged: next === state };
		}),
	};
}

function familySetupRecord(setupId) {
	const start = famState.initialFamilyState(setupId);
	const setup = famState.familySetupOf(start);
	return {
		key: `family setup ${setupId}`,
		initialState: start,
		nSlider: span(setup.nRange).map((n) => ({ n, coins: famSay.formatCoins(n), trials: famSay.formatTrials(n), describeTrials: famSay.describeTrials(n) })),
		pSlider: span(setup.jRange).map((j) => ({ j, format: famSay.formatChance(j), describe: famSay.describeChance(j) })),
		FAMILY_LABELS: famSay.FAMILY_LABELS,
		GUESS_LABELS: famSay.GUESS_LABELS,
		FAMILY_BOARD_LABELS: famSay.FAMILY_BOARD_LABELS,
		COVER_FROM_N: famState.COVER_FROM_N,
	};
}

// ---- Density mode ----

function densityWalkActions(state) {
	const setup = denState.densitySetupOf(state);
	const quarters = span([0, denState.LAST_QUARTER]);
	return [
		...setup.stages.map((stage) => ({ type: 'stage', stage })),
		...setup.binWidths.map((binsPerCm) => ({ type: 'bin-width', binsPerCm })),
		...(setup.openingInterval ? quarters.flatMap((at) => [{ type: 'from', quarters: at }, { type: 'to', quarters: at }]) : []),
		...(setup.spreadSwitch ? [{ type: 'spread', on: true }, { type: 'spread', on: false }] : []),
		{ type: 'table', open: true }, { type: 'table', open: false },
		...setup.shapes.map((id) => ({ type: 'preset', name: denState.sandOf({ ...state, shape: id }).name })),
		{ type: 'reset' },
	];
}

const isTableAction = (action) => action.type === 'table';

/**
 * Every density state with the table closed: shapes × views × bar widths × intervals × spread, by a full walk over
 * every other control. Then the table opened on each of them at the opening interval: the table switch changes no
 * line but the fold's, so opening it at every interval would repeat records.
 */
function densityStates() {
	const states = stateSet();
	for (const setupId of DENSITY_IDS) {
		const start = denState.initialDensityState(setupId);
		const seen = stateSet();
		const queue = [seen.add(start)];
		while (queue.length > 0) {
			const state = queue.shift();
			for (const action of densityWalkActions(state).filter((candidate) => !isTableAction(candidate))) {
				const next = denState.densityReducer(state, action);
				if (!seen.has(next)) queue.push(seen.add(next));
			}
		}
		const closed = seen.values();
		for (const state of closed) states.add(state);
		for (const state of closed) {
			if (state.from === start.from && state.to === start.to) states.add(denState.densityReducer(state, { type: 'table', open: true }));
		}
	}
	return states.values();
}

/** The walk's actions, with From and To cut to what one key press, Home or End reaches. */
function densityRecordActions(state) {
	const range = [0, denState.LAST_QUARTER];
	return densityWalkActions(state).filter((action) => {
		if (action.type === 'from') return sliderStops(state.from, range).includes(action.quarters);
		if (action.type === 'to') return sliderStops(state.to, range).includes(action.quarters);
		return true;
	});
}

function densityRecord(state) {
	return {
		key: stateKey('density', state),
		state,
		statusLine: denSay.statusLine(state),
		tallestLine: denSay.tallestLine(state),
		curveLine: denSay.curveLine(state),
		shadedShare: denSay.shadedShare(state),
		intervalLine: denSay.intervalLine(state),
		spreadLines: denSay.spreadLines(state),
		readoutLines: denSay.readoutLines(state),
		chartLabels: denSay.chartLabels(state),
		tableOf: denSay.tableOf(state),
		tableFoldSentence: denSay.tableFoldSentence(state),
		binWidthOptions: denSay.binWidthOptions(state),
		densityChart: densityChart(state),
		spoken: {
			statusLine: spokenMathLine(denSay.statusLine(state)).spoken,
			readoutLines: denSay.readoutLines(state).map((line) => spokenMathTwin(line).spoken),
		},
		announcements: densityRecordActions(state).map((action) => {
			const next = denState.densityReducer(state, action);
			return { action, announcement: denSay.densityAnnouncement(state, next, action), unchanged: next === state };
		}),
	};
}

function densitySetupRecord(setupId) {
	const start = denState.initialDensityState(setupId);
	const quarters = span([0, denState.LAST_QUARTER]);
	return {
		key: `density setup ${setupId}`,
		initialState: start,
		shapes: denState.densitySetupOf(start).shapes.map((id) => denState.sandOf({ ...start, shape: id }).name),
		quarterSlider: quarters.map((at) => ({ quarters: at, format: denSay.formatQuarters(at), from: denSay.describeFrom(at), to: denSay.describeTo(at), cm: denSay.cm(denState.quartersToCm(at)) })),
		binWidthLabels: [1, 2, 4].map((perCm) => denSay.binWidthLabel(perCm)),
		DENSITY_LABELS: denSay.DENSITY_LABELS,
		STAGE_LABELS: denSay.STAGE_LABELS,
		DENSITY_BOARD_LABELS: denSay.DENSITY_BOARD_LABELS,
	};
}

// ---- The snapshot ----

export function week2DistributionSnapshot() {
	const outcome = outcomeStates();
	const family = familyStates();
	const density = densityStates();
	const countBy = (states, ids) => Object.fromEntries(ids.map((id) => [id, states.filter((state) => state.setupId === id).length]));
	return {
		counts: {
			outcome: outcome.length + OUTCOME_IDS.length,
			family: family.length + FAMILY_IDS.length,
			density: density.length + DENSITY_IDS.length,
			states: { ...countBy(outcome, OUTCOME_IDS), ...countBy(family, FAMILY_IDS), ...countBy(density, DENSITY_IDS) },
		},
		outcome: [...OUTCOME_IDS.map(outcomeSetupRecord), ...outcome.map(outcomeRecord)],
		family: [...FAMILY_IDS.map(familySetupRecord), ...family.map(familyRecord)],
		density: [...DENSITY_IDS.map(densitySetupRecord), ...density.map(densityRecord)],
	};
}

const MODES = ['outcome', 'family', 'density'];

/**
 * JSON drops functions and turns NaN, ±Infinity and −0 into other values: none may be in a record. An optional
 * property set to undefined is dropped, which reads the same as absent; anywhere else (a record field, an array
 * entry) undefined would hide a missing value.
 */
function assertSerializable(value, where, optionalProperty = false) {
	if (typeof value === 'function') throw new Error(`make-distribution-board-week2: ${where} is a function, which JSON would drop`);
	if (value === undefined && !optionalProperty) throw new Error(`make-distribution-board-week2: ${where} is undefined, which JSON would drop`);
	if (typeof value === 'number' && (!Number.isFinite(value) || Object.is(value, -0))) throw new Error(`make-distribution-board-week2: ${where} is ${Object.is(value, -0) ? '-0' : value}, which JSON would change`);
	if (value === null || typeof value !== 'object') return;
	if (Array.isArray(value)) {
		value.forEach((entry, index) => assertSerializable(entry, `${where}.${index}`));
		return;
	}
	for (const [name, entry] of Object.entries(value)) assertSerializable(entry, `${where}.${name}`, true);
}

export function assertRecordSerializable(record, where) {
	for (const [name, entry] of Object.entries(record)) assertSerializable(entry, `${where}.${name}`);
}

/** The counts, then every record in order; a failure names the record's key. Both --check and check-boards call it. */
export function compareWithFixture(actual, fixture) {
	assert.deepEqual(actual.counts, fixture.counts, 'the week-2 distribution state counts');
	for (const mode of MODES) {
		assert.equal(actual[mode].length, fixture[mode].length, `${mode} records`);
		for (let index = 0; index < actual[mode].length; index += 1) {
			const record = actual[mode][index];
			// The JSON round trip below would turn a −0, NaN or Infinity into another value and hide it: refuse them first.
			assertRecordSerializable(record, record.key);
			assert.deepEqual(JSON.parse(JSON.stringify(record)), fixture[mode][index], record.key);
		}
	}
}

const readFixture = () => JSON.parse(gunzipSync(readFileSync(SNAPSHOT_PATH)).toString('utf8'));

function writeSnapshot() {
	const snapshot = week2DistributionSnapshot();
	for (const mode of MODES) snapshot[mode].forEach((record) => assertRecordSerializable(record, record.key));
	const json = JSON.stringify(snapshot);
	const zipped = gzipSync(json, { level: 9 });
	writeFileSync(SNAPSHOT_PATH, zipped);
	console.log(`outcome ${snapshot.counts.outcome} family ${snapshot.counts.family} density ${snapshot.counts.density} records`);
	console.log(`wrote ${SNAPSHOT_PATH}: ${json.length} bytes of JSON, ${zipped.length} gzipped`);
}

function checkSnapshot() {
	try {
		compareWithFixture(week2DistributionSnapshot(), readFixture());
	} catch (error) {
		console.error(`distribution snapshot differs from the fixture: ${error.message.split('\n')[0]}`);
		process.exit(1);
	}
	console.log('distribution snapshot matches the fixture');
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
	if (process.argv.includes('--write')) writeSnapshot();
	else if (process.argv.includes('--check')) checkSnapshot();
	else {
		const { counts } = week2DistributionSnapshot();
		console.log(`${JSON.stringify(counts)} (pass --write to write the snapshot, --check to compare)`);
	}
}
