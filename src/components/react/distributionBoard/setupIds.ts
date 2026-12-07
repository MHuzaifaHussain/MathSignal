// The family, density, count and sums setup ids, kept apart from their registries so DistributionBoard can pick a mode without
// loading that mode's code (decisions 0018 and 0027). Each registry is typed Record<Id, Setup>, so an id listed here with no
// setup, or a setup missing from this list, fails the type check.
/** Outcome setups added after the four in setups.ts, whose own list stays as published. */
export const WEEK3_OUTCOME_SETUP_IDS = ['hats-balance'] as const;
export const FAMILY_SETUP_IDS = ['coins-binomial', 'binomial-spread'] as const;
export const DENSITY_SETUP_IDS = ['sand-pour', 'sand-interval'] as const;
export const COUNT_SETUP_IDS = ['stars-slices', 'poisson-rate', 'first-six', 'geometric-memory'] as const;
export const SUM_SETUP_IDS = ['two-dice-sum', 'dice-pairings'] as const;

export type Week3OutcomeSetupId = (typeof WEEK3_OUTCOME_SETUP_IDS)[number];
export type FamilySetupId = (typeof FAMILY_SETUP_IDS)[number];
export type DensitySetupId = (typeof DENSITY_SETUP_IDS)[number];
export type CountSetupId = (typeof COUNT_SETUP_IDS)[number];
export type SumSetupId = (typeof SUM_SETUP_IDS)[number];

export function isWeek3OutcomeSetupId(id: string): id is Week3OutcomeSetupId {
	return (WEEK3_OUTCOME_SETUP_IDS as readonly string[]).includes(id);
}

export function isFamilySetupId(id: string): id is FamilySetupId {
	return (FAMILY_SETUP_IDS as readonly string[]).includes(id);
}

export function isDensitySetupId(id: string): id is DensitySetupId {
	return (DENSITY_SETUP_IDS as readonly string[]).includes(id);
}

export function isCountSetupId(id: string): id is CountSetupId {
	return (COUNT_SETUP_IDS as readonly string[]).includes(id);
}

export function isSumSetupId(id: string): id is SumSetupId {
	return (SUM_SETUP_IDS as readonly string[]).includes(id);
}
