// What VectorRank's plane draws and in which order, bottom to top. RankPlane.tsx only turns these marks into Mafs
// elements, so scripts/check-boards.mjs can measure what stays visible: arrows here often share a line, and the one ochre
// mark can lie under the query, an arrowhead or a handle. Pure. Design and reasoning: decision 0030.
import { ARROW_WEIGHT, OCHRE_WEIGHT } from '../vectorBoard/labelLayout.ts';
import { cross, dot, lengthSquared, subtract, type Vec2 } from '../vectorBoard/model.ts';
import { casedArrows, ochreOf, planeLabels, type OchreMark } from './rankDescribe.ts';
import type { RankState } from './rankState.ts';

/** The ochre segment or average where it runs along the query, in base px: it shows on both sides of the query's ink. */
export const OCHRE_UNDER_WEIGHT = 7;
/** The plane-colored line under a cased arrow, in base px. It cuts the query's ink away, so the arrow's dashes show. */
export const CASING_WEIGHT = ARROW_WEIGHT + 3;

/** Bottom to top. PlaneFrame draws the last two itself: the names, then the handles, the query's last. */
export const RANK_LAYERS = ['ochre-under', 'query', 'stored', 'ochre-over', 'labels', 'handles'] as const;
type RankLayer = (typeof RANK_LAYERS)[number];

export type MarkTone = 'ink' | 'ochre' | 'board';

/** An arrow from the origin. `under` is a plain line drawn directly beneath it. Every weight is in base px. */
export interface ArrowMark {
	kind: 'arrow';
	id: string;
	layer: RankLayer;
	tip: Vec2;
	tone: MarkTone;
	weight: number;
	dashed: boolean;
	under: { tone: MarkTone; weight: number } | null;
}
export interface SegmentMark {
	kind: 'segment';
	id: string;
	layer: RankLayer;
	from: Vec2;
	to: Vec2;
	tone: MarkTone;
	weight: number;
}
/** A dotted circle around the origin. */
export interface CircleMark {
	kind: 'circle';
	id: string;
	layer: RankLayer;
	radius: number;
	tone: MarkTone;
	weight: number;
}
export type RankMark = ArrowMark | SegmentMark | CircleMark;

const QUERY = 0;
/** Centered tips are fifths written as floats, so "on one line" allows for their last digits. */
const ON_LINE = 1e-9;

/**
 * Where the ochre segment goes. One grid square long, it would vanish under an arrowhead and two handle dots, so it is
 * drawn over the arrows. Every other ochre mark stays under them, where it can't hide what a casing leaves of the query.
 */
export function ochreLayer(state: RankState): 'under' | 'over' {
	const ochre = ochreOf(state);
	return ochre?.kind === 'segment' && lengthSquared(subtract(ochre.to, ochre.from)) === 1 ? 'over' : 'under';
}

/** True where a line from `from` to `to` runs along the query's own line, so that its ink covers the middle of it. */
function runsAlong(query: Vec2, from: Vec2, to: Vec2): boolean {
	const onLine = Math.abs(cross(from, query)) < ON_LINE && Math.abs(cross(to, query)) < ON_LINE;
	const reach = lengthSquared(query);
	const [one, two] = [dot(from, query), dot(to, query)];
	return onLine && Math.max(one, two) > 0 && Math.min(one, two) < reach;
}

/** The segment to the nearest tip, the average's arrow or the length-1 circle. An ochre arrow of the board's own is drawn in its own place. */
function ochreMarks(ochre: OchreMark | null, query: Vec2, place: 'under' | 'over'): readonly RankMark[] {
	if (!ochre || ochre.kind === 'arrow') return [];
	if (ochre.kind === 'circle') return [{ kind: 'circle', id: 'circle', layer: 'ochre-under', radius: ochre.radius, tone: 'ochre', weight: OCHRE_WEIGHT }];
	if (ochre.kind === 'segment') {
		const { from, to } = ochre;
		const weight = place === 'under' && runsAlong(query, from, to) ? OCHRE_UNDER_WEIGHT : OCHRE_WEIGHT;
		return [{ kind: 'segment', id: 'segment', layer: `ochre-${place}`, from, to, tone: 'ochre', weight }];
	}
	// An arrowhead grows with its arrow's weight, so along the query only a line under the average's arrow is wide.
	const under = runsAlong(query, [0, 0], ochre.tip) ? { tone: 'ochre', weight: OCHRE_UNDER_WEIGHT } as const : null;
	return [{ kind: 'arrow', id: 'average', layer: 'ochre-under', tip: ochre.tip, tone: 'ochre', weight: OCHRE_WEIGHT, dashed: false, under }];
}

/** Everything drawn between the grid and the names, bottom to top. */
export function rankMarks(state: RankState): readonly RankMark[] {
	const ochre = ochreOf(state);
	const cased = casedArrows(state);
	const arrows = planeLabels(state).map(({ index, tip }): RankMark => {
		const isOchre = ochre?.kind === 'arrow' && ochre.index === index;
		return {
			kind: 'arrow',
			id: `arrow ${index}`,
			layer: index === QUERY ? 'query' : 'stored',
			tip,
			tone: isOchre ? 'ochre' : 'ink',
			weight: isOchre ? OCHRE_WEIGHT : ARROW_WEIGHT,
			dashed: index !== QUERY,
			under: cased.includes(index) ? { tone: 'board', weight: CASING_WEIGHT } : null,
		};
	});
	const [{ tip: query }] = planeLabels(state);
	const marks = [...ochreMarks(ochre, query, ochreLayer(state)), ...arrows];
	return RANK_LAYERS.flatMap((layer) => marks.filter((mark) => mark.layer === layer));
}
