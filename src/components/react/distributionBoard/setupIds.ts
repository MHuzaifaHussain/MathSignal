// The family, density and count setup ids, kept apart from their registries so DistributionBoard can pick a mode without
// loading that mode's code (decisions 0018 and 0027). Each registry is typed Record<Id, Setup>, so an id listed here with no
// setup, or a setup missing from this list, fails the type check.
export const FAMILY_SETUP_IDS = ['coins-binomial', 'binomial-spread'] as const;
export const DENSITY_SETUP_IDS = ['sand-pour', 'sand-interval'] as const;
export const COUNT_SETUP_IDS = ['stars-slices', 'poisson-rate', 'first-six', 'geometric-memory'] as const;

export type FamilySetupId = (typeof FAMILY_SETUP_IDS)[number];
export type DensitySetupId = (typeof DENSITY_SETUP_IDS)[number];
export type CountSetupId = (typeof COUNT_SETUP_IDS)[number];

export function isFamilySetupId(id: string): id is FamilySetupId {
	return (FAMILY_SETUP_IDS as readonly string[]).includes(id);
}

export function isDensitySetupId(id: string): id is DensitySetupId {
	return (DENSITY_SETUP_IDS as readonly string[]).includes(id);
}

export function isCountSetupId(id: string): id is CountSetupId {
	return (COUNT_SETUP_IDS as readonly string[]).includes(id);
}
