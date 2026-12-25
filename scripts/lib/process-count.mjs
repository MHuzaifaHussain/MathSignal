const BYTES_PER_GB = 2 ** 30;
/** More would not help: the longest group of blocks takes about a quarter of the whole. */
const MOST_PROCESSES = 4;
/** The largest block needs 1.2 GB, and the child processes some blocks start need up to 0.8 GB each. */
const GB_PER_PROCESS = 2;

/** How many processes to use, and why: as many as `wanted` says, or as the CPUs and the free memory allow. */
export function chooseProcessCount({ wanted, cpus, freeBytes }) {
	if (wanted !== undefined && wanted !== '') {
		const count = Number(wanted);
		if (!Number.isInteger(count) || count < 1 || count > MOST_PROCESSES) throw new Error(`BOARD_CHECK_WORKERS must be a whole number from 1 to ${MOST_PROCESSES}, not "${wanted}"`);
		return { count, reason: `BOARD_CHECK_WORKERS is ${count}` };
	}
	const freeGb = freeBytes / BYTES_PER_GB;
	const count = Math.max(1, Math.min(MOST_PROCESSES, cpus, Math.floor(freeGb / GB_PER_PROCESS)));
	return { count, reason: `${cpus} CPUs and ${freeGb.toFixed(1)} GB of free memory, at ${GB_PER_PROCESS} GB each and at most ${MOST_PROCESSES}` };
}
