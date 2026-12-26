// The board configurations pages pick with <VectorRank setup="…" />: a query arrow, the arrows stored beside it, and the
// questions the reader answers before Check. validateRankSetup runs at import, so a setup whose question has no single
// answer, or whose preset teaches something untrue, fails the build. Design and reasoning: decision 0030.
import { fraction, type Fraction } from '../boardMath.ts';
import { joinWords } from '../boardText.ts';
import type { SpokenLine } from '../guided/spokenLine.ts';
import { VIEW_LIMIT, withinView, type Vec2 } from '../vectorBoard/model.ts';
import { MAX_PRESETS } from '../vectorBoard/setups.ts';
import { centeredOf, exactArrows, fitsBoard, isZeroVec, lessonHolds, outsideCrowd, rankingOf, winnersOf, type ExactVec } from './rankModel.ts';

export const RANK_SETUP_IDS = ['three-scores', 'animal-map', 'shared-offset'] as const;
export type RankSetupId = (typeof RANK_SETUP_IDS)[number];

/** How two arrows are compared: dot product, cosine similarity, or the distance between their tips. */
export type Measure = 'dot' | 'cosine' | 'distance';
/** What a preset's sentence says of its arrows. Each has its test in lessonHolds. */
export type LessonId = 'equal-lengths' | 'move-origin' | 'double-x3';
/** An arrow's name as printed and as spoken: "x₁" is said "x 1". */
export type ArrowName = SpokenLine;
/**
 * How the verdict tells a row's answer. picks: "the distance picks x₁". value: "Most similar to cat: dog (cosine …)".
 * runner-up: the winner, then who came just behind.
 */
export type ClauseStyle = 'picks' | 'value' | 'runner-up';

/** One question, answered by picking a stored arrow before Check. */
export interface GuessRow {
	id: string;
	legend: string;
	measure: Measure;
	best: 'largest' | 'smallest';
	clause: ClauseStyle;
}

export interface RankPreset {
	id: string;
	label: string;
	query: Vec2;
	stored: readonly Vec2[];
	lesson: LessonId | null;
}

export interface RankSetup {
	id: RankSetupId;
	names: { query: ArrowName; stored: readonly ArrowName[] };
	opening: { query: Vec2; stored: readonly Vec2[] };
	rows: readonly GuessRow[];
	/** The measures each stored arrow's readout gives, in order. */
	readout: readonly Measure[];
	/** The measure of the "By cosine with cat" line, or null when the board names each row's winner instead. */
	ranking: Measure | null;
	/** Shown only after Check. */
	presets: readonly RankPreset[];
	/** The second view a switch offers after Check: length-1 copies, or every arrow moved back by the average. */
	view: 'unit' | 'center' | null;
	/** The rows' opening winners must all be different arrows, because that is what the page asks the reader to predict. */
	winnersDiffer: boolean;
	/** The verdict says that every arrow but one has a cosine above this. */
	crowd: { above: Fraction } | null;
	chalk: { long: string; short: string };
}

const MAX_ROWS = 3;
const MAX_STORED = 4;
/** "goldfish": a longer name has no room beside its arrow on a phone. */
const MAX_NAME_LENGTH = 8;

const sameSpoken = (name: string): ArrowName => ({ visible: name, spoken: name });
const ANIMAL_NAMES = { query: sameSpoken('cat'), stored: ['dog', 'lion', 'goldfish', 'shark'].map(sameSpoken) };

const SETUP_LIST: readonly RankSetup[] = [
	{
		id: 'three-scores',
		names: {
			query: sameSpoken('q'),
			stored: [
				{ visible: 'x₁', spoken: 'x 1' },
				{ visible: 'x₂', spoken: 'x 2' },
				{ visible: 'x₃', spoken: 'x 3' },
			],
		},
		opening: { query: [4, 0], stored: [[3, 1], [4, 3], [2, 0]] },
		rows: [
			{ id: 'dot', legend: 'Largest dot product', measure: 'dot', best: 'largest', clause: 'picks' },
			{ id: 'cosine', legend: 'Largest cosine similarity', measure: 'cosine', best: 'largest', clause: 'picks' },
			{ id: 'distance', legend: 'Nearest tip', measure: 'distance', best: 'smallest', clause: 'picks' },
		],
		readout: ['dot', 'cosine', 'distance'],
		ranking: null,
		presets: [
			{ id: 'start', label: 'Start', query: [4, 0], stored: [[3, 1], [4, 3], [2, 0]], lesson: null },
			{ id: 'equal-lengths', label: 'All three agree', query: [4, 0], stored: [[5, 0], [4, 3], [3, 4]], lesson: 'equal-lengths' },
			{ id: 'move-origin', label: 'Move the origin', query: [1, 0], stored: [[0, 1], [1, 3], [-1, 0]], lesson: 'move-origin' },
			{ id: 'double-x3', label: 'Double x₃', query: [4, 0], stored: [[3, 1], [4, 3], [4, 0]], lesson: 'double-x3' },
		],
		view: 'unit',
		winnersDiffer: true,
		crowd: null,
		chalk: { long: 'same arrows, three rankings', short: 'three rankings' },
	},
	{
		id: 'animal-map',
		names: ANIMAL_NAMES,
		opening: { query: [1, 2], stored: [[1, 1], [-1, 1], [1, -3], [-2, -1]] },
		rows: [
			{ id: 'most', legend: 'Most similar to cat', measure: 'cosine', best: 'largest', clause: 'value' },
			{ id: 'least', legend: 'Least similar to cat', measure: 'cosine', best: 'smallest', clause: 'value' },
		],
		readout: ['cosine', 'distance'],
		ranking: 'cosine',
		presets: [],
		view: null,
		winnersDiffer: false,
		crowd: null,
		chalk: { long: 'alike things point alike', short: 'point alike' },
	},
	{
		id: 'shared-offset',
		names: ANIMAL_NAMES,
		// The animal map with every arrow moved by (4, 2), so subtracting the average gives that map back.
		opening: { query: [5, 4], stored: [[5, 3], [3, 3], [5, -1], [2, 1]] },
		rows: [{ id: 'most', legend: 'Largest cosine with cat', measure: 'cosine', best: 'largest', clause: 'runner-up' }],
		readout: ['cosine', 'distance'],
		ranking: 'cosine',
		presets: [],
		view: 'center',
		winnersDiffer: false,
		crowd: { above: fraction(97, 100) },
		chalk: { long: 'a shared shove hides differences', short: 'shared shove' },
	},
];

function setupError(setup: RankSetup, detail: string): Error {
	return new Error(`VectorRank: setup "${setup.id}" ${detail}`);
}

/** The first value that appears twice, or undefined. */
const firstRepeat = (values: readonly string[]): string | undefined => values.find((value, at) => values.indexOf(value) !== at);

const arrowsOf = ({ query, stored }: { query: Vec2; stored: readonly Vec2[] }): readonly ExactVec[] => exactArrows([query, ...stored]);
const nameAt = (setup: RankSetup, index: number): string => setup.names.stored[index - 1].visible;
const namesAt = (setup: RankSetup, indices: readonly number[]): string => joinWords(indices.map((index) => nameAt(setup, index)));

function checkNames(setup: RankSetup): void {
	const arrows = [setup.names.query, ...setup.names.stored];
	const names = arrows.map(({ visible }) => visible);
	const repeated = firstRepeat(names) ?? firstRepeat(arrows.map(({ spoken }) => spoken));
	if (repeated !== undefined) throw setupError(setup, `names two arrows "${repeated}".`);
	const long = names.find((name) => Array.from(name).length > MAX_NAME_LENGTH);
	if (long !== undefined) throw setupError(setup, `name "${long}" is longer than ${MAX_NAME_LENGTH} characters.`);
}

function checkCounts(setup: RankSetup): void {
	const { opening, rows, presets } = setup;
	const arrows = opening.stored.length;
	if (arrows < 1 || arrows > MAX_STORED) throw setupError(setup, `has ${arrows} stored arrows; it needs 1 to ${MAX_STORED}.`);
	if (rows.length < 1 || rows.length > MAX_ROWS) throw setupError(setup, `has ${rows.length} guess rows; it needs 1 to ${MAX_ROWS}.`);
	if (presets.length > MAX_PRESETS) throw setupError(setup, `has ${presets.length} presets; the most is ${MAX_PRESETS}.`);
	const row = firstRepeat(rows.map(({ id }) => id));
	if (row !== undefined) throw setupError(setup, `has two guess rows with the id "${row}".`);
	const preset = firstRepeat(presets.map(({ id }) => id));
	if (preset !== undefined) throw setupError(setup, `has two presets with the id "${preset}".`);
}

/** Whole numbers within the board, one arrow for each name. */
function checkVectors(setup: RankSetup): void {
	const places = [{ where: 'opening', ...setup.opening }, ...setup.presets.map(({ id, query, stored }) => ({ where: `preset "${id}"`, query, stored }))];
	const names = [setup.names.query, ...setup.names.stored];
	for (const { where, query, stored } of places) {
		if (stored.length !== setup.names.stored.length) throw setupError(setup, `${where} has ${stored.length} stored arrows for ${setup.names.stored.length} names.`);
		[query, ...stored].forEach((v, index) => {
			const arrow = `${where}: ${names[index].visible} = (${v.join(', ')})`;
			if (!v.every(Number.isInteger)) throw setupError(setup, `${arrow} must have whole numbers.`);
			if (!withinView(v)) throw setupError(setup, `${arrow} is outside ±${VIEW_LIMIT}.`);
		});
	}
}

/** The one stored arrow that answers a row at the opening. A question with no answer, or with two, can't be checked. */
function openingWinner(setup: RankSetup, row: GuessRow): number {
	const arrows = arrowsOf(setup.opening);
	const winners = winnersOf(arrows, row);
	if (winners.length === 0) throw setupError(setup, `row "${row.legend}" has no winner at the opening.`);
	if (winners.length > 1) throw setupError(setup, `row "${row.legend}" has a tie at the opening: ${namesAt(setup, winners)}.`);
	const [winner] = winners;
	if (isZeroVec(arrows[winner])) throw setupError(setup, `row "${row.legend}" is won at the opening by ${nameAt(setup, winner)}, the zero vector.`);
	return winner;
}

/** "Just ahead of dog" names one arrow, so exactly one must come second. */
function checkRunnerUp(setup: RankSetup): void {
	const row = setup.rows.find(({ clause }) => clause === 'runner-up');
	if (!row) return;
	const second = rankingOf(arrowsOf(setup.opening), row.measure)[1] ?? [];
	if (second.length !== 1) throw setupError(setup, `row "${row.legend}" needs exactly one arrow in second place at the opening, and has ${second.length}.`);
}

function checkRows(setup: RankSetup): void {
	const winners = setup.rows.map((row) => openingWinner(setup, row));
	checkRunnerUp(setup);
	if (!setup.winnersDiffer) return;
	const second = winners.findIndex((winner, at) => winners.indexOf(winner) !== at);
	if (second < 0) return;
	const first = winners.indexOf(winners[second]);
	throw setupError(setup, `needs a different winner in every row, but ${nameAt(setup, winners[second])} wins "${setup.rows[first].legend}" and "${setup.rows[second].legend}".`);
}

/** Subtracting the average must keep the opening on the board and change the first row's answer, or it shows nothing. */
function checkCentered(setup: RankSetup): void {
	if (setup.view !== 'center') return;
	const centered = centeredOf(arrowsOf(setup.opening));
	if (!fitsBoard(centered)) throw setupError(setup, `opening leaves the board (±${VIEW_LIMIT}) once the average is subtracted.`);
	const [row] = setup.rows;
	const before = openingWinner(setup, row);
	if (winnersOf(centered, row).includes(before)) throw setupError(setup, `has the same winner, ${nameAt(setup, before)}, before and after the average is subtracted.`);
}

/** "Every animal but goldfish now scores above 0.97" names one arrow. */
function checkCrowd(setup: RankSetup): void {
	if (!setup.crowd) return;
	const outside = outsideCrowd(arrowsOf(setup.opening), setup.crowd.above);
	if (outside.length === 1) return;
	const found = outside.length === 0 ? '0' : `${outside.length}: ${namesAt(setup, outside)}`;
	throw setupError(setup, `crowd needs exactly one arrow at or below its cosine, and has ${found}.`);
}

function checkLessons(setup: RankSetup): void {
	const opening = arrowsOf(setup.opening);
	for (const preset of setup.presets) {
		if (preset.lesson && !lessonHolds(preset.lesson, arrowsOf(preset), opening)) {
			throw setupError(setup, `preset "${preset.id}": its lesson "${preset.lesson}" is false of its arrows.`);
		}
	}
}

/** Throws, naming the setup, if any part of it can't work. */
export function validateRankSetup(setup: RankSetup): RankSetup {
	checkCounts(setup);
	checkNames(setup);
	checkVectors(setup);
	checkRows(setup);
	checkCentered(setup);
	checkCrowd(setup);
	checkLessons(setup);
	return setup;
}

/** Every setup, validated once at import, so a bad one fails the build and renders don't repeat the work. */
export const RANK_SETUPS: Readonly<Record<RankSetupId, RankSetup>> = Object.freeze(
	Object.fromEntries(SETUP_LIST.map((setup) => [setup.id, validateRankSetup(setup)])) as Record<RankSetupId, RankSetup>,
);

export function assertRankSetupId(id: string): asserts id is RankSetupId {
	if (!(RANK_SETUP_IDS as readonly string[]).includes(id)) throw new Error(`VectorRank: unknown setup "${id}".`);
}

export function getRankSetup(id: string): RankSetup {
	assertRankSetupId(id);
	return RANK_SETUPS[id];
}
