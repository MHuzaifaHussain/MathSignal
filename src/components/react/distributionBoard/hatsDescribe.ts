// What hats-balance says beyond the outcome mode's own sentences (decision 0027): what X counts on each preset, how the
// three kids' balance points add up to the whole's, and every line's spoken form. The four published outcome setups get
// nothing from here, so their words can't move. Pure; scripts/check-boards.mjs pins the strings.
import { addFractions, compareFractions, type Fraction } from '../boardMath.ts';
import { fractionText, joinWords } from '../boardText.ts';
import type { OutcomeId } from '../eventSpace/model.ts';
import type { SpokenLine } from '../guided/spokenLine.ts';
import { spokenFractions, spokenMath } from '../spokenMath.ts';
import { announcementFor, readoutLines, tableRows } from './describe.ts';
import { distributionOf, mean } from './model.ts';
import { isWeek3OutcomeSetupId } from './setupIds.ts';
import { presetValues, zipValues, type Setup } from './setups.ts';
import { outcomesOf } from './sources.ts';
import { EQUALS, line, NO_BREAK_SPACE, PLUS } from './spokenParts.ts';
import { distributionNow, setupOf, type Action, type DistributionState } from './state.ts';

// ---- Spoken forms ----

/**
 * What spokenMath leaves in an outcome-mode line, in order: "1 − (−0.33)" needs its parentheses gone first, and is said
 * "1 minus negative 0.33" so it isn't heard as a stutter. "+" and "=" go last, after the sum rule has read its "+".
 */
const WEEK3_RULES: readonly (readonly [RegExp, (...groups: string[]) => string])[] = [
	[/\(−([\d.]+)\)/g, (_match, size) => `negative ${size}`],
	[/ − /g, () => ' minus '],
	[/−(?=\d)/g, () => 'minus '],
	[/ ≈ /g, () => ', about '],
	// "(3 + 1 + 0) divided by 6" loses its parentheses when spoken, so the words say that the whole sum is divided.
	[/\((\d+(?: \+ \d+)+)\) divided by (\d+)/g, (_match, terms, count) => `${terms.replaceAll(' + ', ' plus ')}, all divided by ${count}`],
	[/ \+ /g, () => PLUS.spoken],
	[/ = /g, () => EQUALS.spoken],
];

/** The week-3 outcome setups' second spoken pass. It reads spokenMath's output, never the visible text. */
export function week3Spoken(text: string): string {
	return WEEK3_RULES.reduce((spoken, [symbol, words]) => spoken.replace(symbol, words), text);
}

/** A visible outcome-mode line as a week-3 setup speaks it. */
export function hatsSpoken(text: string): string {
	return week3Spoken(spokenMath(text));
}

/** "Ana gets hat b, Ben gets hat c, Cy gets hat a; and …": a screen reader would read the labels "cab" and "bac" as words. */
function spokenMembers(setup: Setup, members: readonly OutcomeId[]): string {
	const outcomes = outcomesOf(setup.source);
	const names = members.map((id) => {
		const outcome = outcomes.find((candidate) => candidate.id === id);
		if (!outcome) throw new Error(`DistributionBoard: setup "${setup.id}" has no outcome "${id}".`);
		return outcome.spoken;
	});
	return names.length === 1 ? names[0] : `${names.slice(0, -1).join('; ')}; and ${names[names.length - 1]}`;
}

// ---- What X counts ----

const PRESET_NOTES: Readonly<Record<string, string>> = {
	'Hats returned': 'X counts every kid who gets their own hat back.',
	"Ana's hat": 'X is 1 when Ana gets hat a back, and 0 otherwise.',
	"Ben's hat": 'X is 1 when Ben gets hat b back, and 0 otherwise.',
	"Cy's hat": 'X is 1 when Cy gets hat c back, and 0 otherwise.',
};

/** What X counts on the preset showing now, for under the status line. */
export function presetNote(state: DistributionState): SpokenLine | null {
	if (!isWeek3OutcomeSetupId(state.setupId) || state.activePreset === null) return null;
	const note = PRESET_NOTES[state.activePreset];
	if (!note) throw new Error(`DistributionBoard: setup "${state.setupId}" has no note for preset "${state.activePreset}".`);
	return line(`${state.activePreset}: ${note}`);
}

// ---- The readouts and the table ----

/** The chance half of a readout, "X = 1: abc. P(X = 1) = …"; throws rather than cut a line that has no ". ". */
export function chanceAfterOutcome(visible: string): string {
	const at = visible.indexOf('. ');
	if (at < 0) throw new Error(`DistributionBoard: the readout "${visible}" has no ". " before its chance.`);
	return visible.slice(at + '. '.length);
}

/** readoutLines with each outcome spoken as who gets which hat. The visible halves are readoutLines' own. */
export function hatsReadoutLines(state: DistributionState): readonly SpokenLine[] {
	if (!isWeek3OutcomeSetupId(state.setupId)) return [];
	const setup = setupOf(state);
	const { bars } = distributionNow(state);
	return readoutLines(state).map((visible, index) => {
		// The last line adds the bars up and names no outcome.
		if (index >= bars.length) return { visible, spoken: hatsSpoken(visible) };
		return { visible, spoken: `${hatsSpoken(setup.wording.valueText(bars[index].value))}: ${spokenMembers(setup, bars[index].members)}. ${hatsSpoken(chanceAfterOutcome(visible))}` };
	});
}

export interface OutcomeTable {
	headers: readonly SpokenLine[];
	/** The first cell of each row is its row header. */
	rows: readonly { key: string; cells: readonly SpokenLine[] }[];
}

const HATS_TABLE_HEADERS: readonly SpokenLine[] = [line('X'), line('Outcomes'), { visible: `P(X${NO_BREAK_SPACE}=${NO_BREAK_SPACE}x)`, spoken: 'the chance that X is x' }];

/** A cell breaks only before "=" and between outcomes, so "≈ 0.67" and "and cba" stay whole at 320 px. */
const boundCell = (text: string) => text.replace(/(?<=[=≈]|\band) | (?=≈)/g, NO_BREAK_SPACE);

/** tableRows with spoken cells, or null for a setup that shows tableRows as they are. */
export function hatsTableRows(state: DistributionState): OutcomeTable | null {
	if (!isWeek3OutcomeSetupId(state.setupId)) return null;
	const setup = setupOf(state);
	const { bars } = distributionNow(state);
	const rows = tableRows(state).map(({ value, members, probability }, index) => ({
		key: value,
		cells: [line(value), { visible: boundCell(members), spoken: spokenMembers(setup, bars[index].members) }, { visible: boundCell(probability), spoken: hatsSpoken(probability) }],
	}));
	return { headers: HATS_TABLE_HEADERS, rows };
}

// ---- The parts and the whole ----

const NO_TWO_LINE = line('No outcome returns exactly 2 hats: if two kids have their own, so does the third.');

const numberLine = (value: Fraction): SpokenLine => ({ visible: fractionText(value), spoken: spokenFractions(fractionText(value)) });
const sumLine = (terms: readonly SpokenLine[]) => line(...terms.flatMap((term, index) => (index === 0 ? [term] : [PLUS, term])));

function balancePoint(setup: Setup, preset: string): Fraction {
	return mean(distributionOf(outcomesOf(setup.source), zipValues(setup, presetValues(setup, preset))));
}

/** The one point every part balances at, which the whole's line calls "each"; throws when the parts differ. */
export function sharedPoint(points: readonly Fraction[], setupId: string): Fraction {
	if (points.length === 0) throw new Error(`DistributionBoard: setup "${setupId}" has no parts to balance.`);
	const other = points.find((point) => compareFractions(point, points[0]) !== 0);
	if (other) throw new Error(`DistributionBoard: setup "${setupId}" has parts that balance at ${fractionText(points[0])} and ${fractionText(other)}, so no one point is "each".`);
	return points[0];
}

/** "Ana's" from the preset "Ana's hat". */
const ownerOf = (preset: string) => preset.replace(/ hat$/, '');

/**
 * After Balance it: what balances where, and how the kids' balance points add up to the whole's. On a kid's preset the
 * sum waits until the whole has been balanced, because it states the answer to the page's first task. The line on the
 * empty slot at 2 waits too, so the reader can notice the gap first.
 */
export function hatsLines(state: DistributionState): readonly SpokenLine[] {
	const setup = setupOf(state);
	const { activePreset, revealed, wholeBalanced } = state;
	if (setup.wholePreset === undefined || activePreset === null) return [];
	const whole = setup.wholePreset;
	const parts = setup.presets.filter((preset) => preset !== whole);
	const points = parts.map((preset) => balancePoint(setup, preset));
	const sum = sumLine(points.map(numberLine));
	const total = numberLine(points.reduce(addFractions));
	const balances = line(`${activePreset} balances at `, numberLine(balancePoint(setup, activePreset)));
	if (activePreset === whole) {
		const equalParts = line(balances, { visible: ' = ', spoken: ', which equals ' }, sum, `: ${joinWords(parts.map(ownerOf))} hats, each `, numberLine(sharedPoint(points, setup.id)), '.');
		return [...(revealed ? [equalParts] : []), ...(wholeBalanced ? [NO_TWO_LINE] : [])];
	}
	if (!revealed) return [];
	if (!wholeBalanced) return [line(balances, '.')];
	return [line(balances, '. ', sumLine(parts.map((preset) => line(ownerOf(preset)))), ': ', sum, EQUALS, total, `, the balance point of ${whole}.`)];
}

// ---- Announcements ----

/** What the live region says: the outcome mode's words, and on a new preset first what X now counts. */
export function hatsAnnouncement(state: DistributionState, action: Action): string {
	const said = week3Spoken(announcementFor(state, action));
	const note = action.type === 'preset' ? presetNote(state) : null;
	return note ? `${note.spoken} ${said}` : said;
}
