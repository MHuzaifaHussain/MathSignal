// Distribution families and their properties, written once (decision 0023, extending 0009). PropertiesTable renders a
// family's rows; a page supplies only its own example column. The family's owner page must show the table, which
// `npm run check:content` enforces.
//
// Every label and statement is prose with $…$ math, like page text: KaTeX never wraps inside \text{}, so prose stays
// outside math, and a literal dollar sign is written \$. Row ids are stable: pages and later hubs name rows by id.

/** @typedef {{ id: string, label: string, statement: string }} PropertyRow */
/**
 * @typedef {object} Family
 * @property {string} id
 * @property {string} name As the caption says it: "Properties of the {name} distribution".
 * @property {string} ownerTopic The topic id of the page that must show the full table.
 * @property {string} statementHeading The second column's heading.
 * @property {PropertyRow[]} rows In display order.
 */

/** @type {readonly Family[]} */
export const DISTRIBUTIONS = [
	{
		id: 'binomial',
		name: 'binomial',
		ownerTopic: 'probability/binomial-distribution',
		statementHeading: 'Statement',
		rows: [
			{ id: 'bernoulli', label: 'Bernoulli', statement: 'With $n = 1$: values 0 and 1, mean $p$, variance $p(1 - p)$' },
			{ id: 'pmf', label: 'Formula', statement: '$P(X = k) = \\binom{n}{k} p^k (1 - p)^{n - k}$' },
			{ id: 'total', label: 'Adds up to 1', statement: 'By the binomial theorem, $\\sum_k P(X = k) = (p + 1 - p)^n = 1$' },
			{ id: 'mean', label: 'Mean', statement: '$np$' },
			{ id: 'variance', label: 'Variance', statement: '$np(1 - p)$, at most $n/4$' },
			{ id: 'tallest', label: 'Tallest bar', statement: 'At $\\lfloor (n + 1)p \\rfloor$ for $0 < p < 1$, tied with the bar below when $(n + 1)p$ is whole' },
			{ id: 'mirror', label: 'Mirror', statement: '$n - X \\sim \\operatorname{Bin}(n, 1 - p)$' },
			{ id: 'sums', label: 'Sums', statement: '$\\operatorname{Bin}(n, p) + \\operatorname{Bin}(m, p) = \\operatorname{Bin}(n + m, p)$ for independent counts' },
			{ id: 'needs', label: 'Needs', statement: 'A fixed $n$, independent trials, the same $p$' },
		],
	},
	{
		id: 'normal',
		name: 'normal',
		ownerTopic: 'statistics/normal-distribution',
		statementHeading: 'Value',
		rows: [
			{ id: 'center', label: 'Mean, median, mode', statement: '$\\vmu$' },
			{ id: 'variance', label: 'Variance', statement: '$\\vsigma^2$' },
			{ id: 'skewness', label: 'Skewness', statement: '0' },
			{ id: 'kurtosis', label: 'Excess kurtosis', statement: '0' },
			{ id: 'entropy', label: 'Entropy', statement: '$\\tfrac{1}{2}\\ln(2\\pi e \\vsigma^2)$' },
			{ id: 'mgf', label: 'Moment generating function', statement: '$\\exp(\\vmu t + \\vsigma^2 t^2 / 2)$' },
		],
	},
	{
		id: 'uniform',
		name: 'uniform',
		ownerTopic: 'probability/probability-density-functions',
		statementHeading: 'Uniform $\\mathcal{U}(a, b)$',
		rows: [
			{ id: 'height', label: 'Height', statement: '$1/(b - a)$' },
			{ id: 'mean', label: 'Mean', statement: '$(a + b)/2$' },
			{ id: 'variance', label: 'Variance', statement: '$(b - a)^2/12$' },
			{ id: 'point', label: '$P(X = x)$', statement: '0' },
		],
	},
];

/**
 * The week-3 families (decision 0027), in a second list so `DISTRIBUTIONS` and `getDistribution` stay exactly as the
 * published pages pin them. PropertiesTable finds a family in either list through `propertiesFamily`.
 * @type {readonly Family[]}
 */
export const WEEK3_DISTRIBUTIONS = [
	{
		id: 'poisson',
		name: 'Poisson',
		ownerTopic: 'probability/poisson-distribution',
		statementHeading: 'Statement',
		rows: [
			{ id: 'pmf', label: 'Formula', statement: '$P(X = k) = e^{-\\lambda}\\lambda^k / k!$, $k = 0, 1, 2, \\dots$' },
			{ id: 'total', label: 'Adds up to 1', statement: '$\\sum_k \\lambda^k/k! = e^{\\lambda}$' },
			{ id: 'mean', label: 'Mean', statement: '$\\lambda$' },
			{ id: 'variance', label: 'Variance', statement: '$\\lambda$, equal to the mean' },
			{ id: 'tallest', label: 'Tallest bar', statement: 'At $\\lfloor\\lambda\\rfloor$, tied with $\\lambda - 1$ when $\\lambda$ is whole' },
			{ id: 'limit', label: 'Binomial limit', statement: '$\\operatorname{Bin}(n, \\lambda/n) \\to \\operatorname{Poisson}(\\lambda)$ as $n \\to \\infty$' },
			{ id: 'gap', label: 'Gap from a binomial', statement: '$\\sum_k \\lvert \\text{binomial} - \\text{Poisson} \\rvert \\le 2np^2$' },
			{ id: 'window', label: 'Window', statement: '$\\lambda = \\text{rate} \\times \\text{length}$' },
			{ id: 'sums', label: 'Sums', statement: '$\\operatorname{Poisson}(\\lambda_1) + \\operatorname{Poisson}(\\lambda_2) = \\operatorname{Poisson}(\\lambda_1 + \\lambda_2)$, independent' },
			{ id: 'needs', label: 'Needs', statement: 'A steady rate, independent events, one at a time' },
		],
	},
	{
		id: 'geometric',
		name: 'geometric',
		ownerTopic: 'probability/waiting-times-geometric-distribution',
		statementHeading: 'Statement',
		rows: [
			{ id: 'pmf', label: 'Formula', statement: '$P(T = k) = (1 - p)^{k-1} p$ for $k = 1, 2, 3, \\ldots$' },
			{ id: 'total', label: 'Adds up to 1', statement: 'A geometric series: $\\sum_{k \\ge 1} (1 - p)^{k-1} p = 1$' },
			{ id: 'tail', label: 'Waiting more than $k$', statement: '$P(T > k) = (1 - p)^k$' },
			{ id: 'mean', label: 'Mean', statement: '$1/p$' },
			{ id: 'variance', label: 'Variance', statement: '$(1 - p)/p^2$' },
			{ id: 'tallest', label: 'Tallest bar', statement: 'At $k = 1$, for every $0 < p < 1$' },
			{ id: 'memoryless', label: 'Memoryless', statement: '$P(T > r + k \\mid T > r) = P(T > k)$' },
			{ id: 'counts', label: 'What it counts', statement: 'Trials up to and including the first success. Counting failures instead gives $T - 1$, with mean $(1 - p)/p$' },
			{ id: 'needs', label: 'Needs', statement: 'Independent trials, the same $p$, stop at the first success' },
		],
	},
];

/**
 * The batch-3 families (decision 0023), in a third list: the published block pins `allDistributions()` to five ids, so
 * the exponential and beta families can't join `WEEK3_DISTRIBUTIONS`. `propertiesFamily` and `propertyFamilies` reach
 * this list.
 * @type {readonly Family[]}
 */
export const BATCH3_DISTRIBUTIONS = [
	{
		id: 'exponential',
		name: 'exponential',
		ownerTopic: 'probability/exponential-distribution',
		statementHeading: 'Statement',
		rows: [
			{ id: 'density', label: 'Density', statement: '$p(t) = \\lambda e^{-\\lambda t}$ for $t \\ge 0$' },
			{ id: 'survival', label: 'Longer than $t$', statement: '$P(T > t) = e^{-\\lambda t}$' },
			{ id: 'cdf', label: 'CDF', statement: '$F(t) = 1 - e^{-\\lambda t}$' },
			{ id: 'mean', label: 'Mean', statement: '$1/\\lambda$' },
			{ id: 'variance', label: 'Variance', statement: '$1/\\lambda^2$, so $\\vsigma = 1/\\lambda$' },
			{ id: 'median', label: 'Median', statement: '$\\log 2 / \\lambda$' },
			{ id: 'memoryless', label: 'Memoryless', statement: '$P(T > r + t \\mid T > r) = P(T > t)$' },
			{ id: 'hazard', label: 'Hazard', statement: 'Constant, $h(t) = \\lambda$' },
			{ id: 'minimum', label: 'First of two', statement: '$\\min(T_1, T_2) \\sim \\operatorname{Exp}(\\lambda_1 + \\lambda_2)$, independent' },
			{ id: 'poisson', label: 'Counts', statement: 'Events in a window of length $t$: $\\operatorname{Poisson}(\\lambda t)$' },
		],
	},
	{
		id: 'beta',
		name: 'beta',
		ownerTopic: 'probability/beta-distribution',
		statementHeading: 'Beta(α, β)',
		rows: [
			{ id: 'density', label: 'Density', statement: '$p(x) = x^{\\alpha-1}(1-x)^{\\beta-1}/B(\\alpha, \\beta)$ on $[0, 1]$' },
			{ id: 'constant', label: 'Makes the area 1', statement: 'For whole $\\alpha$ and $\\beta$, $B(\\alpha, \\beta) = (\\alpha-1)!\\,(\\beta-1)!/(\\alpha+\\beta-1)!$' },
			{ id: 'mean', label: 'Mean', statement: '$\\alpha/(\\alpha+\\beta)$' },
			{ id: 'mode', label: 'Mode', statement: '$(\\alpha-1)/(\\alpha+\\beta-2)$ for $\\alpha, \\beta > 1$' },
			{ id: 'variance', label: 'Variance', statement: '$\\alpha\\beta/((\\alpha+\\beta)^2(\\alpha+\\beta+1))$' },
			{ id: 'uniform', label: 'Flat case', statement: '$\\operatorname{Beta}(1, 1)$ is $\\mathcal{U}(0, 1)$' },
			{ id: 'mirror', label: 'Mirror', statement: '$1 - X \\sim \\operatorname{Beta}(\\beta, \\alpha)$' },
			{ id: 'shapes', label: 'Shapes', statement: 'Both numbers above 1: one hump. Both below 1: a U' },
		],
	},
];

/** A family by id, or an error naming it. */
export function getDistribution(id) {
	const family = DISTRIBUTIONS.find((entry) => entry.id === id);
	if (!family) throw new Error(`PropertiesTable: unknown distribution family "${id}"; add it to src/data/distributions.mjs`);
	return family;
}

/**
 * The families the published pages pin: the published list, then the week-3 list. Frozen at these five ids.
 * @returns {readonly Family[]}
 */
export function allDistributions() {
	return [...DISTRIBUTIONS, ...WEEK3_DISTRIBUTIONS];
}

/**
 * Every family PropertiesTable can show, in order: the published list, the week-3 list, then the batch-3 list.
 * @returns {readonly Family[]}
 */
export function propertyFamilies() {
	return [...DISTRIBUTIONS, ...WEEK3_DISTRIBUTIONS, ...BATCH3_DISTRIBUTIONS];
}

/**
 * A family from any of the three lists by id. An unknown id falls through to `getDistribution`, so the error is its own.
 * @param {string} id
 * @returns {Family}
 */
export function propertiesFamily(id) {
	return [...WEEK3_DISTRIBUTIONS, ...BATCH3_DISTRIBUTIONS].find((entry) => entry.id === id) ?? getDistribution(id);
}
