// The regression board's setups and the family each belongs to. A family is a group of setups with one state shape; the
// island picks its board by family. Design and reasoning: decision 0032.

export type RegressionFamily = 'line';
/** Setups where the reader moves a line through two handles. */
export type LineSetupId = 'arm-span-loss';
export type RegressionSetupId = LineSetupId;

const FAMILIES: Readonly<Record<RegressionSetupId, RegressionFamily>> = {
	'arm-span-loss': 'line',
};

/** The family of a setup. MDX props aren't type-checked, so an unknown id throws with its name and the known ones. */
export function familyOf(setup: RegressionSetupId): RegressionFamily {
	if (!Object.hasOwn(FAMILIES, setup)) throw new Error(`LinearRegression: unknown setup "${setup}". Known setups: ${Object.keys(FAMILIES).join(', ')}.`);
	return FAMILIES[setup];
}
