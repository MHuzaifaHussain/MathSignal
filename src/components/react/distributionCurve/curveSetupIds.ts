// The DistributionCurve island's setup ids (decision 0035), with no imports, so a page's id is checked before any setup
// module loads. These ids belong to no DistributionBoard mode: boardModeOf refuses each, and check-boards keeps the two
// id sets apart.

export const CURVE_SETUP_IDS = ['cdf-stairs', 'cdf-sand', 'bus-wait', 'bus-memory', 'beta-flips', 'beta-sure'] as const;

export type CurveSetupId = (typeof CURVE_SETUP_IDS)[number];

export function isCurveSetupId(id: string): id is CurveSetupId {
	return (CURVE_SETUP_IDS as readonly string[]).includes(id);
}

/** Throws the unknown-id message, listing every id, so a page that names the wrong island fails at build. */
export function assertCurveSetupId(id: string): asserts id is CurveSetupId {
	if (!isCurveSetupId(id)) throw new Error(`DistributionCurve: unknown setup "${id}". Known setups: ${CURVE_SETUP_IDS.join(', ')}.`);
}
