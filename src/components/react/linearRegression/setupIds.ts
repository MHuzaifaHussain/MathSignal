// The regression board's setups and the family each belongs to. A family is a group of setups with one state shape; the
// island picks its board by family. Design and reasoning: decision 0032.

/** Setups where the reader moves a line through two handles. */
export type LineSetupId = 'arm-span-loss';

/** Every family with its setups. A new family adds its line here, its ids to FAMILIES and its case to the island. */
interface FamilySetups {
	line: LineSetupId;
}
export type RegressionFamily = keyof FamilySetups;
/** The setups of one family. */
export type SetupOf<Family extends RegressionFamily> = FamilySetups[Family];
export type RegressionSetupId = SetupOf<RegressionFamily>;

/** Typed so that each id can name only its own family: the island relies on it to hand a board its own setups. */
const FAMILIES: { readonly [Family in RegressionFamily as SetupOf<Family>]: Family } = {
	'arm-span-loss': 'line',
};

/** The family of a setup. MDX props aren't type-checked, so an unknown id throws with its name and the known ones. */
export function familyOf(setup: RegressionSetupId): RegressionFamily {
	if (!Object.hasOwn(FAMILIES, setup)) throw new Error(`LinearRegression: unknown setup "${setup}". Known setups: ${Object.keys(FAMILIES).join(', ')}.`);
	return FAMILIES[setup];
}
