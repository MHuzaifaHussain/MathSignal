// What the plane draws for the line family, and the key that names it: the children, the reader's line with its misses
// and handles, and after the reveal the least-squares line. One thing is ochre at a time: before the reveal the line the
// reader moves, after it the line the page is about. Design and reasoning: decision 0032.
import { toNumber } from '../boardMath.ts';
import { AXIS_NAMES, KEY_NAMES } from './lineDescribe.ts';
import { LINE_SETUPS, LINE_SIDES, leastSquaresLine, readerLine } from './lineSetups.ts';
import type { LineState } from './lineState.ts';
import { predict, type Line } from './model.ts';
import { clippedSegment, type Dot, type KeyEntry, type LineStyle, type MarkColor, type PlaneLine, type Scene } from './scene.ts';

const READER_STYLE: LineStyle = 'dashed';
const FIT_STYLE: LineStyle = 'solid';
const DOT: Pick<Dot, 'shape' | 'color'> = { shape: 'dot', color: 'ink' };
const MISS_COLOR: MarkColor = 'miss';
const LOOK_HERE: MarkColor = 'ochre';

const planeLine = ({ slope, intercept }: Line, style: LineStyle, color: MarkColor): PlaneLine => ({ slope: toNumber(slope), intercept: toNumber(intercept), style, color });

function keyFor(checked: boolean, readerColor: MarkColor): readonly KeyEntry[] {
	const fit: KeyEntry = { sample: { kind: 'line', style: FIT_STYLE, color: LOOK_HERE, handle: false }, name: KEY_NAMES.leastSquaresLine };
	return [
		{ sample: { kind: 'dot', ...DOT }, name: KEY_NAMES.child },
		...(checked ? [fit] : []),
		{ sample: { kind: 'line', style: READER_STYLE, color: readerColor, handle: true }, name: KEY_NAMES.readerLine },
		{ sample: { kind: 'segment', color: MISS_COLOR }, name: KEY_NAMES.readerMisses },
	];
}

export function lineScene(state: LineState): Scene {
	const setup = LINE_SETUPS[state.setupId];
	const { view, ticks, gridStep, data, handleHeights } = setup;
	const reader = readerLine(setup, state);
	const readerColor: MarkColor = state.checked ? 'muted' : LOOK_HERE;
	const readerMark = planeLine(reader, READER_STYLE, readerColor);
	return {
		view,
		ticks,
		gridStep,
		axisNames: AXIS_NAMES,
		dots: data.map(([x, y]) => ({ at: [toNumber(x), toNumber(y)], ...DOT })),
		// The least-squares line comes last, so it covers the reader's where the two are the same.
		lines: state.checked ? [readerMark, planeLine(leastSquaresLine(setup), FIT_STYLE, LOOK_HERE)] : [readerMark],
		segments: data.map(([x, y]) => clippedSegment([toNumber(x), toNumber(y)], toNumber(predict(reader, x)), view, MISS_COLOR)),
		handles: LINE_SIDES.map((side) => ({ id: side, at: [handleHeights[side], state[side]], color: readerColor })),
		key: keyFor(state.checked, readerColor),
	};
}
