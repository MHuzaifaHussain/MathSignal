// A table caption, header or cell that may be spoken differently from how it looks (decision 0027).
import type { SpokenLine } from '../guided/spokenLine.ts';

export type TableCell = string | SpokenLine;

/** A React key for a header or row: the text it shows. */
export function keyOf(cell: TableCell): string {
	return typeof cell === 'string' ? cell : cell.visible;
}
