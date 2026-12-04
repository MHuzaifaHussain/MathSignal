// The path data behind OutlinePath.tsx (decision 0027). Pure, so scripts/check-boards.mjs checks its geometry.

/** One column slot and the outline's height over it, all in percent, as `ChartColumn` writes them. */
export interface OutlineStep {
	left: number;
	width: number;
	height: number;
}

const SLOT_TOLERANCE = 1e-9;

/**
 * One step skyline in a 0 to 100 box with y measured down from the top: up from the baseline, across each slot's full
 * width at its height, with the risers at the slot edges, and back down. Slots must touch, or a riser would slant.
 */
export function outlinePathData(steps: readonly OutlineStep[]): string {
	if (steps.length === 0) return '';
	const tops = steps.map((step, index) => {
		const previous = steps[index - 1];
		if (previous && Math.abs(previous.left + previous.width - step.left) > SLOT_TOLERANCE) {
			throw new Error(`outlinePathData: slot ${index} starts at ${step.left}, not where slot ${index - 1} ends`);
		}
		return `V${100 - step.height}H${step.left + step.width}`;
	});
	return `M${steps[0].left},100${tops.join('')}V100`;
}
