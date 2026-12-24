// The sentences and values more than one curve board's copy writes (decision 0035), so a wording is changed in one place.
// Each setup's own words stay in its copy module, and every number goes through chanceNumbers.ts.
import type { Fraction } from '../boardMath.ts';
import type { SpokenLine } from '../guided/spokenLine.ts';
import { chanceClause, exactChance, floatChance, ROUNDED_TABLE_SENTENCE, sigmaLine, type ChanceValue } from '../distributionBoard/chanceNumbers.ts';
import type { Exactness } from '../distributionBoard/density.ts';
import { aside, line, withValue, type LinePart } from '../distributionBoard/spokenParts.ts';
import type { TableCell } from '../distributionBoard/tableCell.ts';
import { STAGE_LABELS } from './curveSetups.ts';
import { activePreset, curveSetupOf, presetById, shapeOf, visibleGhost, type CurveState } from './curveState.ts';

/** A share or running total as the chance writers take it. */
export const chanceOfShare = (share: Exactness): ChanceValue => (share.exact ? exactChance(share.value) : floatChance(share.value));

/** The variance showing, which is exact on every setup with the spread switch (the validator checks it). */
export function varianceOf(state: CurveState): Fraction {
	const variance = shapeOf(state).variance();
	if (!variance.exact) throw new Error(`sharedCopy: setup "${state.setupId}" has a variance with no exact value`);
	return variance.value;
}

/** "Before: σ = 10 (Every 10 minutes). Now: σ = 5 (Every 5 minutes).", or null with no earlier spread drawn. */
export function ghostLine(state: CurveState): SpokenLine | null {
	const ghost = visibleGhost(state);
	if (!ghost) return null;
	const before = presetById(curveSetupOf(state).presets, ghost.preset, `DistributionCurve: setup "${state.setupId}"`);
	return line('Before: ', sigmaLine(ghost.variance), aside(before.label), '. Now: ', sigmaLine(varianceOf(state)), aside(activePreset(state).label), '.');
}

/** "F(2.5)" / "F of 2.5". */
export const totalName = (at: SpokenLine): SpokenLine => ({ visible: `F(${at.visible})`, spoken: `F of ${at.spoken}` });

/**
 * "Running total at 1.5 cm: F(1.5) = 23/48 ≈ 0.4792 of the sand." with `noun` "of the sand"; at the ends "F(0) = 0, none
 * of the sand" and "F(4) = 1, all the sand", because "0 of the sand" is no phrase.
 */
export function runningTotalLine(place: LinePart, at: SpokenLine, total: Exactness, noun: string): SpokenLine {
	const [none, all] = total.exact ? [total.value.numerator === 0, total.value.numerator === total.value.denominator] : [false, false];
	const words = none ? `, none ${noun}` : all ? `, all ${noun.replace(/^of /, '')}` : ` ${noun}`;
	return line(`${STAGE_LABELS.running} at `, place, ': ', withValue(totalName(at), chanceClause(chanceOfShare(total), { nearOne: true })), words, '.');
}

/** A table's body sentence, with the shared rounding sentence only when one of its cells is rounded. */
export function withRounding(body: SpokenLine, rows: readonly (readonly TableCell[])[]): SpokenLine {
	const rounded = rows.flat().some((cell) => typeof cell !== 'string' && cell.visible.startsWith('≈'));
	return rounded ? line(body, ' ', ROUNDED_TABLE_SENTENCE) : body;
}
