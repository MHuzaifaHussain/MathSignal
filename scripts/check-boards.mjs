// Checks the pure logic behind the interactive boards (math, copy, state transitions) with node:assert,
// before every build. Node 24 runs the TypeScript modules directly, so no test framework is needed.
// Each section names the behavior it pins; the exact values come from the board's design doc.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fraction, formatFraction, addFractions, subtractFractions, divideFractions, multiplyFractions, compareFractions, toNumber, isPerfectSquare, squareRoot, absoluteFraction, fractionSign, maxFraction } from '../src/components/react/boardMath.ts';
import { joinWords, plural, equalsDecimal, fractionText, terminatesWithin, decimalText, amountText } from '../src/components/react/boardText.ts';
import { probability, checkGoal, pour, intersect, union, complement, WEIGHT_TOTAL } from '../src/components/react/eventSpace/model.ts';
import { SCENARIOS, hasWordedRowHeaders } from '../src/components/react/eventSpace/scenarios.ts';
import { getSetup } from '../src/components/react/eventSpace/setups.ts';
import { spokenMath } from '../src/components/react/spokenMath.ts';
import { distributionOf, distributionFromPmf, mean, variance, standardDeviation, torqueSign, classifyGuess } from '../src/components/react/distributionBoard/model.ts';

// Git may check files out with CRLF (core.autocrlf on Windows); the checks below search for '\n', so they read LF text.
function readText(path) {
	return readFileSync(path, 'utf8').replace(/\r\n/g, '\n');
}

// ---- Shared board helpers ----

assert.deepEqual(addFractions(fraction(1, 6), fraction(1, 3)), fraction(1, 2));
assert.deepEqual(multiplyFractions(fraction(5, 6), fraction(6, 5)), fraction(1, 1));
assert.equal(compareFractions(fraction(7, 6), fraction(1, 1)), 1);
assert.equal(compareFractions(fraction(2, 4), fraction(1, 2)), 0);
assert.throws(() => multiplyFractions(fraction(2 ** 30, 1), fraction(2 ** 30, 1)), /overflowed safe integers/);
assert.throws(() => compareFractions(fraction(2 ** 30, 2 ** 30 - 1), fraction(2 ** 30 + 1, 2 ** 30)), /overflowed safe integers/);
assert.equal(toNumber(fraction(1, 4)), 0.25);
assert.deepEqual(addFractions(fraction(0, 1), fraction(1, 3)), fraction(1, 3));
assert.throws(() => addFractions(fraction(1, 2 ** 30), fraction(1, 2 ** 30 - 1)), /overflowed safe integers/);
// Adding goes through the least common denominator: cross-multiplying 2^26·3 by 2^26·5 would pass 2^53.
assert.deepEqual(addFractions(fraction(1, 2 ** 26 * 3), fraction(1, 2 ** 26 * 5)), fraction(8, 2 ** 26 * 15));
assert.deepEqual(addFractions(fraction(1, 60500000), fraction(1, 30250000)), fraction(3, 60500000));
assert.deepEqual(subtractFractions(fraction(1, 4), fraction(3, 4)), fraction(-1, 2));
assert.deepEqual(subtractFractions(fraction(2, 3), fraction(2, 3)), fraction(0, 1));
// A negative divisor's sign moves to the numerator, since fraction() refuses a negative denominator.
assert.deepEqual(divideFractions(fraction(3, 2), fraction(-1, 4)), fraction(-6, 1));
assert.deepEqual(divideFractions(fraction(-1, 1000), fraction(-1, 1000)), fraction(1, 1));
assert.deepEqual(divideFractions(fraction(3, 1000), fraction(-1, 1000)), fraction(-3, 1));
assert.deepEqual(divideFractions(fraction(0, 1), fraction(-5, 7)), fraction(0, 1));
assert.deepEqual(divideFractions(fraction(5, 6), fraction(5, 3)), fraction(1, 2));
assert.throws(() => divideFractions(fraction(3, 4), fraction(0, 1)), (error) => error.message === 'boardMath: divide by zero (3/4 ÷ 0)');

// Absolute value, sign and max, exact, for the norm and lasso math (decision 0021).
assert.deepEqual(absoluteFraction(fraction(-3, 4)), fraction(3, 4));
assert.deepEqual(absoluteFraction(fraction(5, 2)), fraction(5, 2));
assert.deepEqual(absoluteFraction(fraction(0, 1)), fraction(0, 1));
assert.deepEqual([fraction(-1, 2), fraction(0, 1), fraction(7, 3)].map(fractionSign), [-1, 0, 1]);
assert.deepEqual(maxFraction(fraction(-1, 2), fraction(0, 1)), fraction(0, 1));
assert.deepEqual(maxFraction(fraction(5, 2), fraction(7, 3)), fraction(5, 2));
assert.deepEqual(maxFraction(fraction(2, 4), fraction(1, 2)), fraction(1, 2));

// Sweep: 3,000 seeded pairs with numerators up to ±10,000 and denominators up to 120. No call may throw, and every
// result matches a reference computed from scratch with BigInt.
{
	const nextRandom = (() => {
		let seed = 20261125;
		return () => {
			seed = (seed + 0x6d2b79f5) | 0;
			let t = Math.imul(seed ^ (seed >>> 15), seed | 1);
			t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
			return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
		};
	})();
	const randomInteger = (low, high) => low + Math.floor(nextRandom() * (high - low + 1));
	const bigGcd = (a, b) => (b === 0n ? (a < 0n ? -a : a) : bigGcd(b, a % b));
	const reference = (numerator, denominator) => {
		if (denominator === 0n) throw new Error('reference: zero denominator');
		const sign = denominator < 0n ? -1n : 1n;
		const divisor = bigGcd(numerator, denominator);
		return numerator === 0n ? '0/1' : `${(sign * numerator) / divisor}/${(sign * denominator) / divisor}`;
	};
	const asText = (value) => `${value.numerator}/${value.denominator}`;
	const randomFraction = () => {
		const numerator = randomInteger(0, 9) === 0 ? 0 : randomInteger(-10000, 10000);
		return [numerator, randomInteger(1, 120)];
	};
	for (let pair = 0; pair < 3000; pair += 1) {
		const [an, ad] = randomFraction();
		const [bn, bd] = randomFraction();
		const a = fraction(an, ad);
		const b = fraction(bn, bd);
		const [A, AD, B, BD] = [an, ad, bn, bd].map(BigInt);
		const context = `${an}/${ad} and ${bn}/${bd}`;
		assert.equal(asText(addFractions(a, b)), reference(A * BD + B * AD, AD * BD), `add ${context}`);
		assert.equal(asText(subtractFractions(a, b)), reference(A * BD - B * AD, AD * BD), `subtract ${context}`);
		assert.equal(asText(multiplyFractions(a, b)), reference(A * B, AD * BD), `multiply ${context}`);
		if (bn !== 0) assert.equal(asText(divideFractions(a, b)), reference(A * BD, AD * B), `divide ${context}`);
	}
}
// A square root is exact only when the fraction is a square of a fraction; otherwise it is a float to round.
assert.equal(isPerfectSquare(64), true);
assert.equal(isPerfectSquare(0), true);
assert.equal(isPerfectSquare(72), false);
assert.equal(isPerfectSquare(2.25), false);
assert.equal(isPerfectSquare(-4), false);
assert.deepEqual(squareRoot(fraction(64, 1)), { exact: true, value: fraction(8, 1) });
assert.deepEqual(squareRoot(fraction(9, 4)), { exact: true, value: fraction(3, 2) });
assert.deepEqual(squareRoot(fraction(0, 1)), { exact: true, value: fraction(0, 1) });
const rootOf72 = squareRoot(fraction(72, 1));
assert.equal(rootOf72.exact, false);
assert.equal(rootOf72.value.toFixed(4), '8.4853');
assert.throws(() => squareRoot(fraction(-1, 4)), /negative/);
assert.equal(joinWords(['1', '2', '3']), '1, 2 and 3');
assert.equal(plural(1, 'candy', 'candies'), '1 candy');
assert.equal(equalsDecimal(1, 6), '≈ 0.17');
assert.equal(equalsDecimal(1, 2), '= 0.50');
// Exact fractions as reader text: reduced, whole numbers plain, and a real minus sign on the numerator.
assert.equal(fractionText(fraction(105, 512)), '105/512');
assert.equal(fractionText(fraction(210, 1024)), '105/512');
assert.equal(fractionText(fraction(1, 1)), '1');
assert.equal(fractionText(fraction(4, 2)), '2');
assert.equal(fractionText(fraction(0, 7)), '0');
assert.equal(fractionText(fraction(-3, 4)), '−3/4');
assert.equal(fractionText(fraction(-6, 2)), '−3');
assert.equal(fractionText(divideFractions(fraction(3, 4), fraction(-1, 1000))), '−750');
assert.equal(fractionText(subtractFractions(fraction(1, 8), fraction(1, 2))), '−3/8');
// Exact decimals: one predicate on the reduced denominator, digits from integer long division.
assert.equal(terminatesWithin(fraction(7, 12), 3), false);
assert.equal(terminatesWithin(fraction(1, 8), 3), true);
assert.equal(terminatesWithin(fraction(1, 16), 3), false, '1/16 = 0.0625 needs 4 places');
assert.equal(terminatesWithin(fraction(1, 16), 4), true);
assert.equal(terminatesWithin(fraction(3, 1), 0), true);
assert.equal(terminatesWithin({ numerator: 6, denominator: 12 }, 1), true, 'an unreduced literal is reduced first');
assert.throws(() => terminatesWithin(fraction(1, 2), -1), /digits must be a whole number/);
assert.throws(() => terminatesWithin({ numerator: 0.5, denominator: 1 }, 3), /not a fraction of safe integers/);
assert.equal(decimalText(fraction(7, 8), 3), '0.875');
assert.equal(decimalText(fraction(-3, 2), 3), '−1.5');
assert.equal(decimalText(fraction(1, 2), 3), '0.5');
assert.equal(decimalText(fraction(0, 1), 3), '0');
assert.equal(decimalText(fraction(9, 16), 9), '0.5625');
assert.equal(decimalText(fraction(2001, 1000), 9), '2.001');
assert.equal(decimalText(fraction(2001, 1000000), 9), '0.002001');
assert.equal(decimalText(fraction(-6754501, 10 ** 9), 9), '−0.006754501');
assert.equal(decimalText(fraction(3, 1), 9), '3');
assert.equal(decimalText(fraction(-1, 1), 9), '−1');
assert.equal(decimalText(fraction(3381754501, 10 ** 9), 9), '3.381754501');
assert.equal(decimalText({ numerator: 10, denominator: 4 }, 1), '2.5');
assert.throws(() => decimalText(fraction(1, 3), 9), (error) => error.message === 'boardText.decimalText: 1/3 has no exact decimal within 9 places');
assert.throws(() => decimalText(fraction(1, 16), 3), /1\/16 has no exact decimal within 3 places/);
// Amounts: whole, else up to 3 exact decimals, else the fraction and a rounded value, never a false equation.
assert.equal(amountText(fraction(5, 1)), '5');
assert.equal(amountText(fraction(1, 2)), '0.5');
assert.equal(amountText(fraction(91, 40)), '2.275');
assert.equal(amountText(fraction(19, 400)), '19/400 ≈ 0.05');
assert.equal(amountText(fraction(9, 16)), '9/16 ≈ 0.56');
assert.equal(amountText(fraction(5, 3)), '5/3 ≈ 1.67');
assert.equal(amountText(fraction(13, 18)), '13/18 ≈ 0.72');
assert.equal(amountText(fraction(4, 3)), '4/3 ≈ 1.33');
assert.equal(amountText(fraction(-5, 3)), '−5/3 ≈ −1.67');
assert.equal(amountText(fraction(-3, 4)), '−0.75');
assert.equal(amountText(fraction(0, 1)), '0');
assert.equal(amountText({ numerator: 10, denominator: 6 }), '5/3 ≈ 1.67');

const coins = SCENARIOS['two-coins'];
const dice = SCENARIOS['two-dice'];
const die = SCENARIOS['one-die'];
const coinsOutcome = (id) => coins.outcomes.find((outcome) => outcome.id === id);
const ids = (scenario, event) => new Set(scenario.outcomes.filter(scenario.events[event].members).map((outcome) => outcome.id));

// Fractions are reduced and refuse a zero denominator.
assert.deepEqual(fraction(6, 36), { numerator: 1, denominator: 6 });
assert.equal(formatFraction(fraction(3, 4)), '3/4');
assert.equal(formatFraction(fraction(0, 4)), '0');
assert.throws(() => fraction(1, 0));

// Outcome spaces are ordered: HT and TH are different outcomes.
assert.deepEqual(coins.outcomes.map((outcome) => outcome.label), ['HH', 'HT', 'TH', 'TT']);
assert.equal(coins.outcomes[2].spoken, 'first coin tails, second coin heads');
assert.equal(dice.outcomes.length, 36);
assert.equal(coins.mirrorOf('HT'), 'TH');

// The probabilities the pages state.
assert.deepEqual(probability(ids(coins, 'at-least-one-head'), coins.outcomes), fraction(3, 4));
assert.deepEqual(probability(ids(dice, 'sum-7'), dice.outcomes), fraction(6, 36));
assert.deepEqual(probability(ids(dice, 'sum-2'), dice.outcomes), fraction(1, 36));
const sum7 = ids(dice, 'sum-7');
const first6 = ids(dice, 'first-6');
assert.equal(intersect(sum7, first6).size, 1);
assert.equal(union(sum7, first6).size, 11);
assert.equal(complement(sum7, dice.outcomes).size, 30);
assert.deepEqual(probability(ids(die, 'even'), die.outcomes, { 1: 2, 2: 2, 3: 2, 4: 2, 5: 2, 6: 2 }), fraction(6, 12));
assert.throws(() => probability(ids(die, 'even'), die.outcomes, { 1: 2, 2: 2, 3: 2, 4: 2, 5: 2 }), /outcome "6" has no weight/);

// Check names the specific mistake.
const goal = ids(coins, 'at-least-one-head');
assert.deepEqual(checkGoal(new Set(['HH', 'HT', 'TH']), goal, coins.mirrorOf), { kind: 'correct' });
assert.deepEqual(checkGoal(new Set(['HH', 'HT']), goal, coins.mirrorOf), { kind: 'missed-mirror', have: 'HT', missing: 'TH' });
assert.deepEqual(checkGoal(new Set(['HH', 'HT', 'TH', 'TT']), goal, coins.mirrorOf), { kind: 'extra', extra: ['TT'] });
assert.deepEqual(checkGoal(new Set(['TT']), goal, coins.mirrorOf), { kind: 'partial', found: 0, needed: 3, wrong: 1 });

// Pour refusals: no cup below zero, nothing poured from an empty jug.
const emptyCups = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0, 6: 0 };
assert.deepEqual(pour(emptyCups, '3', -1), { ok: false, reason: 'cup-empty' });
const fairDie = { 1: 2, 2: 2, 3: 2, 4: 2, 5: 2, 6: 2 };
assert.deepEqual(pour(fairDie, '3', 1), { ok: false, reason: 'jug-empty' });
assert.deepEqual(pour(fairDie, '3', -1), { ok: true, weights: { 1: 2, 2: 2, 3: 1, 4: 2, 5: 2, 6: 2 } });
assert.equal(WEIGHT_TOTAL, 12);

// A typo in a page's setup fails loudly.
assert.throws(() => getSetup('coins-bild'), /unknown setup "coins-bild"/);
assert.throws(() => getSetup('toString'), /unknown setup "toString"/);
assert.equal(getSetup('coins-build').goal, 'at-least-one-head');

// ---- State transitions and copy (EventSpace state.ts and describe.ts) ----
const { initialState, reducer, isLocked } = await import('../src/components/react/eventSpace/state.ts');
const describe = await import('../src/components/react/eventSpace/describe.ts');
const run = (setupId, ...actions) => actions.reduce(reducer, initialState(setupId));
const toggles = (...outcomeIds) => outcomeIds.map((id) => ({ type: 'toggle', id }));

// Status and marked count on the goal setup, before Check: no probability shown.
const fresh = initialState('coins-build');
assert.equal(describe.statusLine(fresh), '4 equally likely outcomes. Event A: at least one head. Tap the squares that belong to A.');
assert.equal(describe.markedLine(run('coins-build', ...toggles('HH', 'HT'))), 'You have marked 2 squares.');
assert.equal(describe.markedLine(run('coins-build', ...toggles('HH'))), 'You have marked 1 square.');
assert.deepEqual(describe.readoutLines(run('coins-build', ...toggles('HH', 'HT', 'TH'))), []);

// Check feedback, word for word.
const passed = run('coins-build', ...toggles('HH', 'HT', 'TH'), { type: 'check' });
assert.equal(describe.feedbackLine(passed), 'Yes: HH, HT and TH. 3 of 4 squares, so P(A) = 3/4 = 0.75.');
assert.deepEqual(describe.readoutLines(passed), ['A = {HH, HT, TH}. 3 of 4 outcomes. P(A) = 3/4 = 0.75.']);
const mirrorMiss = run('coins-build', ...toggles('HH', 'HT'), { type: 'check' });
assert.equal(describe.feedbackLine(mirrorMiss), 'Not yet. You have HT but not TH. First coin tails, second coin heads is a different way to land from first coin heads, second coin tails.');
assert.equal(describe.missedOutcome(mirrorMiss), 'TH');
assert.equal(describe.feedbackLine(run('coins-build', ...toggles('HH', 'HT', 'TH', 'TT'), { type: 'check' })), 'TT has no head; remove it.');
assert.equal(describe.feedbackLine(run('coins-build', ...toggles('TT'), { type: 'check' })), "You have 0 of the squares A needs, and 1 that doesn't belong.");
assert.equal(describe.feedbackLine(run('coins-build', ...toggles('HH', 'TT'), { type: 'check' })), "You have 1 of the squares A needs, and 1 that doesn't belong.");
// No goal setup today has two wrong squares to mark, so the plural is pinned on a built feedback value.
assert.equal(describe.feedbackLine({ ...fresh, feedback: { kind: 'partial', found: 1, needed: 3, wrong: 2 } }), "You have 1 of the squares A needs, and 2 that don't belong.");
assert.equal(describe.cellName(passed, coinsOutcome('HT')), 'HT. First coin heads, second coin tails. In A.');

// presets locked before Check: a refused action returns the same state object.
assert.equal(isLocked(fresh), true);
assert.equal(reducer(fresh, { type: 'preset', event: 'A', preset: 'at-least-one-head' }), fresh);
assert.equal(isLocked(passed), false);

// reset relocks a goal setup.
const afterReset = reducer(passed, { type: 'reset' });
assert.equal(isLocked(afterReset), true);
assert.equal(afterReset.feedback, null);
assert.equal(afterReset.events.A.size, 0);

// show answer needs two failed checks.
const oneFail = run('coins-build', ...toggles('TT'), { type: 'check' });
assert.equal(reducer(oneFail, { type: 'show-answer' }), oneFail);
const shown = run('coins-build', ...toggles('TT'), { type: 'check' }, { type: 'check' }, { type: 'show-answer' });
assert.equal(shown.checked, true);
assert.deepEqual([...shown.events.A], ['HH', 'HT', 'TH']);
// A shown answer isn't praised with "Yes".
assert.equal(describe.feedbackLine(shown), 'The answer: HH, HT and TH. 3 of 4 squares, so P(A) = 3/4 = 0.75.');
// Focus moves to the shown answer, which is read there, so the live region stays quiet (decision 0019).
assert.equal(describe.announcementFor(shown, { type: 'show-answer' }), '');

// editing B leaves A alone.
const operations = initialState('dice-operations');
const editedB = run('dice-operations', { type: 'edit', event: 'B' }, { type: 'toggle', id: '1-1' }, { type: 'preset', event: 'B', preset: 'second-6' });
assert.deepEqual([...editedB.events.A], [...operations.events.A]);
assert.equal(editedB.events.A.size, 6);
assert.deepEqual(describe.readoutLines(operations), [
	'A = sum is 7: 6 of 36 = 1/6 (≈ 0.17)',
	'B = first die is 6: 6 of 36 = 1/6 (≈ 0.17)',
	'not A: 30 of 36',
	'A and B = {(6,1)}: 1 of 36',
	'A or B: 6 + 6 − 1 = 11 of 36 ≈ 0.31',
]);
assert.equal(describe.statusLine(operations), '36 equally likely outcomes. Editing A.');
// An empty A ∩ B is worded, not drawn as "{}", on every two-event setup.
assert.equal(describe.readoutLines(run('dice-operations', { type: 'preset', event: 'B', preset: 'clear' }))[3], 'A and B: no shared outcome, 0 of 36');
// dice-condition holds its "A and B" line before shrinking (holdOverlap), so an empty A ∩ B shows no line there.
assert.equal(describe.readoutLines(run('dice-condition', { type: 'preset', event: 'A', preset: 'clear' })).length, 2);

// pour refusals keep the weights and say why.
const pourFresh = initialState('die-pour');
const refusedIn = reducer(pourFresh, { type: 'pour', id: '3', direction: 1 });
assert.deepEqual(refusedIn.weights, pourFresh.weights);
assert.equal(refusedIn.refusal.reason, 'jug-empty');
assert.equal(describe.refusalText('jug-empty'), 'The jug is empty.');
assert.equal(describe.refusalText('cup-empty'), "A cup can't hold less than nothing.");
const startedOver = reducer(pourFresh, { type: 'weight-preset', name: 'Start over' });
assert.equal(reducer(startedOver, { type: 'pour', id: '3', direction: -1 }).refusal.reason, 'cup-empty');
assert.equal(describe.totalLine(pourFresh), 'All 12 units poured: the cups add up to 1.');
const eightPoured = run('die-pour', ...['1', '2', '3', '4'].map((id) => ({ type: 'pour', id, direction: -1 })));
assert.equal(describe.totalLine(eightPoured), "8 of 12 units poured. The cups add up to 8/12, not 1, so this isn't a probability yet.");
assert.equal(describe.jugLine(eightPoured), 'Jug: 4 of 12 units left.');
assert.equal(describe.additivityLine(pourFresh), 'P(even) = 2/12 + 2/12 + 2/12 = 6/12 = 0.50.');

// Pour buttons know in advance which way is refused, so they can show it before being pressed.
const { pourBlocked } = await import('../src/components/react/eventSpace/state.ts');
assert.equal(pourBlocked(pourFresh, '3', 1), 'jug-empty');
assert.equal(pourBlocked(pourFresh, '3', -1), null);
assert.equal(pourBlocked(startedOver, '3', -1), 'cup-empty');
assert.equal(pourBlocked(startedOver, '3', 1), null);
assert.equal(describe.cupName(pourFresh, die.outcomes[2]), 'Cup 3: 2 of 12 units.');
// A pour naming a cup the die doesn't have changes nothing.
assert.equal(reducer(startedOver, { type: 'pour', id: '7', direction: 1 }), startedOver);
// The pour announcement agrees in number ("1 unit", "2 units").
const onePoured = run('die-pour', { type: 'pour', id: '1', direction: -1 });
assert.equal(describe.announcementFor(onePoured, { type: 'pour', id: '1', direction: -1 }), 'Cup 1: 1 of 12 units. 1 unit left in the jug.');
assert.equal(describe.announcementFor(reducer(onePoured, { type: 'pour', id: '2', direction: -1 }), { type: 'pour', id: '2', direction: -1 }), 'Cup 2: 1 of 12 units. 2 units left in the jug.');
// With water left in the jug the cups aren't a probability yet, so the sum isn't written as P(...).
assert.equal(describe.additivityLine(eightPoured), 'Even holds 1/12 + 1/12 + 2/12 = 4/12 of the jug.');
// A one-cup event writes its single term once, not "2/12 = 2/12".
const sixPreset = { type: 'preset', event: 'A', preset: 'six' };
assert.equal(describe.additivityLine(run('die-pour', sixPreset)), 'P(six) = 2/12 ≈ 0.17.');
assert.equal(describe.additivityLine(run('die-pour', sixPreset, { type: 'weight-preset', name: 'Loaded toward six' })), 'P(six) = 7/12 ≈ 0.58.');
assert.equal(describe.additivityLine(run('die-pour', sixPreset, { type: 'pour', id: '1', direction: -1 })), 'Six holds 2/12 of the jug.');
assert.equal(describe.additivityLine(run('die-pour', { type: 'preset', event: 'A', preset: 'at-most-2' })), 'P(at most 2) = 2/12 + 2/12 = 4/12 ≈ 0.33.');

// ---- Tosses and the wrong three-outcome model (v1.1) ----
const model = await import('../src/components/react/eventSpace/model.ts');
const cycling = () => { let index = 0; const values = [0, 0.25, 0.5, 0.75]; return () => values[index++ % values.length]; };
const batch = model.simulate(coins.outcomes, 100, cycling());
assert.deepEqual(batch, { HH: 25, HT: 25, TH: 25, TT: 25 });
assert.deepEqual(model.poolTiles(batch, coins.wrongModel.tiles), [
	{ label: 'HH', count: 25 },
	{ label: 'one of each', count: 50 },
	{ label: 'TT', count: 25 },
]);
assert.equal(coins.wrongModel.caption, 'If these 3 were equally likely, at least one head would be 2/3.');

// Tosses and the wrong model stay locked until Check passes, so they can't give the answer away.
assert.equal(reducer(fresh, { type: 'toss', results: batch }), fresh);
assert.equal(reducer(fresh, { type: 'wrong-model', on: true }), fresh);
const tossedTwice = [{ type: 'toss', results: batch }, { type: 'toss', results: batch }].reduce(reducer, passed);
assert.equal(tossedTwice.tossCount, 200);
assert.deepEqual(tossedTwice.tallies, { HH: 50, HT: 50, TH: 50, TT: 50 });
assert.equal(describe.tossLine(tossedTwice), 'Tossed 200 times: at least one head 150 times (0.75). Your count says 0.75.');
const uneven = reducer(passed, { type: 'toss', results: { HH: 49, HT: 52, TH: 50, TT: 49 } });
assert.equal(describe.tossLine(uneven), 'Tossed 200 times: at least one head 151 times (≈ 0.76). Your count says 0.75.');
assert.equal(describe.announcementFor(uneven, { type: 'toss', results: {} }), 'Tossed 200 times in all. At least one head 151 times, ≈ 0.76.');
assert.equal(describe.cellName(tossedTwice, coinsOutcome('HT')), 'HT. First coin heads, second coin tails. In A. Tossed 50 times.');
assert.equal(describe.tossLine(passed), null);
assert.equal(reducer(passed, { type: 'wrong-model', on: true }).wrongModel, true);
assert.equal(reducer(initialState('dice-count'), { type: 'wrong-model', on: true }).wrongModel, false);
// Reset clears tosses too.
assert.equal(reducer(tossedTwice, { type: 'reset' }).tossCount, 0);

// ---- Stages: pictures, letters, sets (v1.1) ----
const setsView = reducer(passed, { type: 'stage', stage: 'sets' });
assert.equal(describe.setsLine(setsView), 'Ω = {HH, HT, TH, TT}. A = {HH, HT, TH}. P(A) = |A| / |Ω| = 3/4');
assert.equal(describe.setsLine(passed), null); // only in the Sets view
assert.equal(describe.announcementFor(setsView, { type: 'stage', stage: 'sets' }), 'omega = {HH, HT, TH, TT}. A = {HH, HT, TH}. P of A = the size of A over the size of omega = 3 over 4');
const lockedSets = reducer(fresh, { type: 'stage', stage: 'sets' });
assert.equal(lockedSets.stage, 'sets'); // the view can be chosen before Check…
assert.equal(describe.setsLine(lockedSets), null); // …but the symbolic line waits for Check
assert.equal(reducer(fresh, { type: 'stage', stage: 'picture' }).stage, 'picture');
const diceFresh = initialState('dice-count');
assert.equal(reducer(diceFresh, { type: 'stage', stage: 'picture' }), diceFresh); // no stages on dice-count
const { stageAllowed } = await import('../src/components/react/eventSpace/state.ts');
assert.equal(stageAllowed(diceFresh, 'picture'), false);
assert.equal(stageAllowed(fresh, 'picture'), true); // the 4 coin outcomes are few enough to draw
// The view change is announced by the name on its button.
assert.equal(describe.announcementFor(reducer(fresh, { type: 'stage', stage: 'picture' }), { type: 'stage', stage: 'picture' }), 'Showing pictures.');

// ---- Final review fixes ----
// Critical: after Check passes, changing A clears the "Yes" so the board never approves a wrong event.
assert.equal(describe.feedbackLine(reducer(passed, { type: 'toggle', id: 'TH' })), null);
assert.equal(describe.feedbackLine(reducer(passed, { type: 'preset', event: 'A', preset: 'both-same' })), null);
// A second wrong Check says the answer can now be shown, so it isn't a silent repeat.
const twoFails = run('coins-build', ...toggles('TT'), { type: 'check' }, { type: 'check' });
assert.equal(describe.announcementFor(twoFails, { type: 'check' }), "You have 0 of the squares A needs, and 1 that doesn't belong. You can now show the answer.");
assert.equal(describe.announcementFor(oneFail, { type: 'check' }), "You have 0 of the squares A needs, and 1 that doesn't belong.");
// Weight presets fail loudly when they can't be a jug of 12.
const { validateSetup } = await import('../src/components/react/eventSpace/setups.ts');
const pourSetup = getSetup('die-pour');
assert.throws(() => validateSetup({ ...pourSetup, initialWeights: 'Fair dice' }), /initialWeights "Fair dice"/);
assert.throws(() => validateSetup({ ...pourSetup, weightPresets: { Short: [2, 2, 2] } }), /"Short" has 3 cups/);
assert.throws(() => validateSetup({ ...pourSetup, weightPresets: { Over: [3, 3, 3, 3, 3, 3] } }), /"Over" pours 18 units/);
assert.throws(() => validateSetup({ ...pourSetup, weightPresets: { Bad: [2, 2, 2, 2, 2.5, -0.5] } }), /"Bad" needs whole numbers of units/);

// ---- Conditioning: shrink the world to B (v1.2) ----
const kids = SCENARIOS.kids;
assert.equal(kids.outcomes.length, 12);
assert.equal(ids(kids, 'hat').size, 5);
assert.equal(ids(kids, 'scarf').size, 4);
assert.equal(intersect(ids(kids, 'hat'), ids(kids, 'scarf')).size, 2);
assert.deepEqual(model.conditionalProbability(ids(kids, 'scarf'), ids(kids, 'hat')), fraction(2, 5));
assert.deepEqual(model.conditionalProbability(ids(dice, 'sum-at-least-10'), ids(dice, 'double')), fraction(1, 3));
assert.equal(model.conditionalProbability(ids(dice, 'sum-7'), new Set()), null); // undefined, not 0

// The page asks for a prediction first, so the "A and B" line is held until the world is shrunk: 2 of 36 beside
// 6 of 36 would answer it.
const conditionFresh = initialState('dice-condition');
assert.equal(getSetup('dice-condition').holdOverlap, true);
assert.equal(describe.statusLine(conditionFresh), '36 equally likely outcomes. Editing A.');
assert.deepEqual(describe.readoutLines(conditionFresh), [
	'A = sum is at least 10: 6 of 36 = 1/6 (≈ 0.17)',
	'B = doubles: 6 of 36 = 1/6 (≈ 0.17)',
]);
const shrunk = reducer(conditionFresh, { type: 'shrink', on: true });
const shrunkLine = 'Inside B: 6 outcomes, 2 of them also in A, {(5,5), (6,6)}. P(A | B) = 2/6 = 1/3 ≈ 0.33, while P(A) = 6/36 = 1/6 ≈ 0.17.';
assert.deepEqual(describe.readoutLines(shrunk), [shrunkLine]);
assert.equal(describe.statusLine(shrunk), '36 equally likely outcomes. Editing A. Shrunk to B: 6 outcomes left.');
// Speech matches the screen while shrunk: a change to A or B is announced as the new P(A | B).
const shrunkToggle = reducer(shrunk, { type: 'toggle', id: '4-4' });
assert.equal(describe.announcementFor(shrunkToggle, { type: 'toggle', id: '4-4' }), 'Inside B: 6 outcomes, 3 of them also in A, {(4,4), (5,5), (6,6)}. P of A given B = 3 over 6 = 1 over 2 = 0.50, while P of A = 7 over 36 ≈ 0.19.');
const shrunkPreset = reducer(shrunk, { type: 'preset', event: 'A', preset: 'clear' });
assert.equal(describe.announcementFor(shrunkPreset, { type: 'preset', event: 'A', preset: 'clear' }), 'Inside B: 6 outcomes, none of them also in A. P of A given B = 0 over 6 = 0, while P of A = 0 over 36 = 0.');
// A setup that would need unbuilt conditioning features fails loudly.
const conditionSetup = getSetup('dice-condition');
assert.throws(() => validateSetup({ ...conditionSetup, events: { A: conditionSetup.events.A } }), /needs an event B/);
assert.throws(() => validateSetup({ ...conditionSetup, toss: true }), /can't toss yet/);
assert.throws(() => validateSetup({ ...conditionSetup, lookAt: true }), /can't use "Look at"/);
// A goal setup keeps its "missed" outline free: no "Look at" strike or shrinking drawn over it.
const goalSetup = getSetup('coins-build');
assert.throws(() => validateSetup({ ...goalSetup, lookAt: true }), /goal setup "coins-build" can't use "Look at" or conditioning/);
assert.throws(() => validateSetup({ ...conditionSetup, goal: 'double' }), /goal setup "dice-condition"/);
assert.equal(describe.cellName(shrunk, dice.outcomes[1]), '1,2. First die 1, second die 2. Ruled out.');
assert.equal(describe.cellName(shrunk, dice.outcomes[0]), '1,1. First die 1, second die 1. In B.');
assert.equal(describe.announcementFor(reducer(shrunk, { type: 'shrink', on: false }), { type: 'shrink', on: false }), 'Back to all outcomes.');

// Conditioning on an empty B is refused, before and after shrinking, and says why.
const noB = run('dice-condition', { type: 'preset', event: 'B', preset: 'clear' });
const refusedShrink = reducer(noB, { type: 'shrink', on: true });
assert.equal(refusedShrink.shrink, false);
assert.equal(describe.announcementFor(refusedShrink, { type: 'shrink', on: true }), "Undefined: B can't happen (probability 0).");
const emptiedWhileShrunk = reducer(shrunk, { type: 'preset', event: 'B', preset: 'clear' });
assert.equal(emptiedWhileShrunk.shrink, false);
assert.equal(emptiedWhileShrunk.shrinkRefusal, 'b-empty');
assert.equal(describe.announcementFor(emptiedWhileShrunk, { type: 'preset', event: 'B', preset: 'clear' }), "Undefined: B can't happen (probability 0).");
// Shrinking only exists where a setup offers the switch, and Reset un-shrinks.
assert.equal(reducer(operations, { type: 'shrink', on: true }), operations);
assert.equal(reducer(shrunk, { type: 'reset' }).shrink, false);

// The class of children is fixed data: named in the status line, not editable.
// The reader counts the tags in B before shrinking, so the "A and B" line is held too.
const kidsFresh = initialState('kids-condition');
assert.equal(getSetup('kids-condition').holdOverlap, true);
assert.equal(describe.statusLine(kidsFresh), '12 equally likely outcomes. A: wears a scarf. B: wears a hat.');
assert.deepEqual(describe.readoutLines(kidsFresh), ['A = wears a scarf: 4 of 12 = 1/3 (≈ 0.33)', 'B = wears a hat: 5 of 12 = 5/12 (≈ 0.42)']);
assert.deepEqual(describe.readoutLines(reducer(reducer(kidsFresh, { type: 'shrink', on: true }), { type: 'shrink', on: false })), describe.readoutLines(kidsFresh));
assert.equal(reducer(kidsFresh, { type: 'toggle', id: 'child-1' }), kidsFresh);
assert.deepEqual(describe.readoutLines(reducer(kidsFresh, { type: 'shrink', on: true })), [
	'Inside B: 5 outcomes, 2 of them also in A, {2, 7}. P(A | B) = 2/5 = 0.40, while P(A) = 4/12 = 1/3 ≈ 0.33.',
]);
assert.equal(describe.cellName(kidsFresh, kids.outcomes[1]), '2. Hat and scarf. In A and B.');

// ---- Monty Hall: six equally likely games, shrunk to the door the host opens ----
const monty = SCENARIOS['monty-hall'];
const montyIds = (event) => ids(monty, event);
// Rows are the car's door, columns the host's coin; each cell names the door he opens.
assert.equal(monty.outcomes.length, 6);
assert.deepEqual(monty.outcomes.map((outcome) => outcome.label), ['opens 2', 'opens 3', 'opens 3', 'opens 3', 'opens 2', 'opens 2']);
assert.deepEqual(monty.rowValues, ['door 1', 'door 2', 'door 3']);
// Only worded row headers get the no-wrap rule; every other scenario keeps its single-symbol header column.
assert.deepEqual(Object.values(SCENARIOS).filter(hasWordedRowHeaders).map((scenario) => scenario.id), ['monty-hall']);
assert.deepEqual(monty.colValues, ['heads', 'tails']);
assert.equal(monty.outcomes[2].spoken, 'car behind door 2, coin heads, host opens door 3');
assert.equal(monty.mirrorOf('1-H'), undefined);
// Every cell is one game of 1/3 × 1/2 = 1/6: the coin turns the host's 50/50 tie-break into equal cells.
assert.deepEqual(multiplyFractions(fraction(1, 3), fraction(1, 2)), probability(new Set(['1-H']), monty.outcomes));
for (const outcome of monty.outcomes) assert.deepEqual(probability(new Set([outcome.id]), monty.outcomes), fraction(1, 6));
assert.deepEqual([...montyIds('opens-3')], ['1-T', '2-H', '2-T']);
assert.deepEqual([...montyIds('opens-2')], ['1-H', '3-H', '3-T']);
for (const car of ['car-1', 'car-2', 'car-3']) assert.deepEqual(probability(montyIds(car), monty.outcomes), fraction(1, 3));
assert.deepEqual(probability(montyIds('opens-3'), monty.outcomes), fraction(1, 2));
// The rows read as likelihoods: P(opens 3 | car behind door 1, 2, 3) = 1/2, 1, 0.
assert.deepEqual(['car-1', 'car-2', 'car-3'].map((car) => model.conditionalProbability(montyIds('opens-3'), montyIds(car))), [fraction(1, 2), fraction(1, 1), fraction(0, 1)]);
// The posteriors the page quotes.
const montyGiven = (car, opened) => model.conditionalProbability(montyIds(car), montyIds(opened));
assert.deepEqual(['car-1', 'car-2', 'car-3'].map((car) => montyGiven(car, 'opens-3')), [fraction(1, 3), fraction(2, 3), fraction(0, 1)]);
assert.deepEqual(['car-1', 'car-2', 'car-3'].map((car) => montyGiven(car, 'opens-2')), [fraction(1, 3), fraction(0, 1), fraction(2, 3)]);
assert.deepEqual([intersect(montyIds('car-1'), montyIds('opens-3')).size, intersect(montyIds('car-2'), montyIds('opens-3')).size, intersect(montyIds('car-3'), montyIds('opens-3')).size], [1, 2, 0]);

// Fixed data, opening on A = car behind door 1 and B = host opens door 3, not yet shrunk. The "A and B" line is held,
// because 1 of 6 beside 3 of 6 would answer the page's question before the reader shrinks.
const montySetup = getSetup('monty-condition');
assert.equal(montySetup.mode, 'condition');
assert.equal(montySetup.holdOverlap, true);
assert.deepEqual(montySetup.chalkNote, { long: "the coin column is the host's tie-break", short: 'coin = tie-break' });
const montyFresh = initialState('monty-condition');
const montyRun = (...actions) => actions.reduce(reducer, montyFresh);
const shrinkOn = { type: 'shrink', on: true };
const montyA = (preset) => ({ type: 'preset', event: 'A', preset });
const montyB = (preset) => ({ type: 'preset', event: 'B', preset });
assert.equal(montyFresh.shrink, false);
assert.equal(describe.statusLine(montyFresh), '6 equally likely outcomes. A: car behind door 1. B: host opens door 3.');
assert.deepEqual(describe.readoutLines(montyFresh), ['A = car behind door 1: 2 of 6 = 1/3 (≈ 0.33)', 'B = host opens door 3: 3 of 6 = 1/2 (0.50)']);
assert.deepEqual(describe.readoutLines(montyRun(montyA('car-2'))), ['A = car behind door 2: 2 of 6 = 1/3 (≈ 0.33)', 'B = host opens door 3: 3 of 6 = 1/2 (0.50)']);
assert.equal(describe.announcementFor(montyRun(montyA('car-2')), montyA('car-2')), 'A set to car behind door 2: 2 of 6 outcomes.');
assert.equal(reducer(montyFresh, { type: 'toggle', id: '1-H' }), montyFresh);
assert.deepEqual(['car-1', 'car-2', 'car-3'].map((preset) => describe.presetLabel(monty, preset)), ['Car behind door 1', 'Car behind door 2', 'Car behind door 3']);
assert.deepEqual(['opens-3', 'opens-2'].map((preset) => describe.presetLabel(monty, preset)), ['Host opens door 3', 'Host opens door 2']);
// Shrunk to "host opens door 3": the share of B that is A, read from the board.
const montyShrunk = montyRun(shrinkOn);
assert.equal(describe.statusLine(montyShrunk), '6 equally likely outcomes. A: car behind door 1. B: host opens door 3. Shrunk to B: 3 outcomes left.');
assert.deepEqual(describe.readoutLines(montyShrunk), ['Inside B: 3 outcomes, 1 of them also in A, {(car 1, tails)}. P(A | B) = 1/3 ≈ 0.33, while P(A) = 2/6 = 1/3 ≈ 0.33.']);
assert.deepEqual(describe.readoutLines(montyRun(shrinkOn, montyA('car-2'))), ['Inside B: 3 outcomes, 2 of them also in A, {(car 2, heads), (car 2, tails)}. P(A | B) = 2/3 ≈ 0.67, while P(A) = 2/6 = 1/3 ≈ 0.33.']);
assert.deepEqual(describe.readoutLines(montyRun(shrinkOn, montyA('car-3'))), ['Inside B: 3 outcomes, none of them also in A. P(A | B) = 0/3 = 0, while P(A) = 2/6 = 1/3 ≈ 0.33.']);
assert.equal(describe.announcementFor(montyRun(shrinkOn, montyA('car-2')), montyA('car-2')), 'Inside B: 3 outcomes, 2 of them also in A, {(car 2, heads), (car 2, tails)}. P of A given B = 2 over 3 ≈ 0.67, while P of A = 2 over 6 = 1 over 3 ≈ 0.33.');
// The second preset for B: the host opens door 2.
assert.deepEqual(describe.readoutLines(montyRun(montyB('opens-2'), shrinkOn)), ['Inside B: 3 outcomes, 1 of them also in A, {(car 1, heads)}. P(A | B) = 1/3 ≈ 0.33, while P(A) = 2/6 = 1/3 ≈ 0.33.']);
assert.deepEqual(describe.readoutLines(montyRun(montyB('opens-2'), shrinkOn, montyA('car-3'))), ['Inside B: 3 outcomes, 2 of them also in A, {(car 3, heads), (car 3, tails)}. P(A | B) = 2/3 ≈ 0.67, while P(A) = 2/6 = 1/3 ≈ 0.33.']);
// The page's order: shrink first, press Car behind door 2, then Host opens door 2. Changing B keeps the board shrunk.
const montyPageOrder = montyRun(shrinkOn, montyA('car-2'), montyB('opens-2'));
assert.equal(montyPageOrder.shrink, true);
assert.deepEqual(describe.readoutLines(montyPageOrder), ['Inside B: 3 outcomes, none of them also in A. P(A | B) = 0/3 = 0, while P(A) = 2/6 = 1/3 ≈ 0.33.']);
assert.deepEqual(describe.readoutLines(reducer(montyPageOrder, montyA('car-1'))), describe.readoutLines(montyRun(montyB('opens-2'), shrinkOn)));
assert.deepEqual(describe.readoutLines(reducer(montyPageOrder, montyA('car-3'))), describe.readoutLines(montyRun(montyB('opens-2'), shrinkOn, montyA('car-3'))));
assert.equal(reducer(montyPageOrder, montyA('car-3')).shrink, true);
// Cells start with the visible label "opens 3" (label in name), then say the game with its subject, then membership.
assert.equal(describe.cellName(montyShrunk, monty.outcomes[1]), 'opens 3. Car behind door 1, coin tails, host opens door 3. In A and B.');
assert.equal(describe.cellName(montyShrunk, monty.outcomes[0]), 'opens 2. Car behind door 1, coin heads, host opens door 2. In A. Ruled out.');
assert.equal(describe.cellName(montyShrunk, monty.outcomes[4]), 'opens 2. Car behind door 3, coin heads, host opens door 2. Ruled out.');
// Un-shrinking holds the line again, and Reset returns to the opening.
assert.deepEqual(describe.readoutLines(reducer(montyShrunk, { type: 'shrink', on: false })), describe.readoutLines(montyFresh));
assert.deepEqual(reducer(montyRun(shrinkOn, montyA('car-2')), { type: 'reset' }), montyFresh);
// Only condition setups can hold the line, and a chalk note never carries a number.
assert.throws(() => validateSetup({ ...getSetup('dice-operations'), holdOverlap: true }), /count setup "dice-operations" can't hold the "A and B" line/);
assert.throws(() => validateSetup({ ...montySetup, chalkNote: { long: 'switch wins 2/3', short: 'switch' } }), /setup "monty-condition" has a number in its chalk note/);

// ---- Compare mode: independence and mutual exclusivity (v1.3) ----
const setupsModule = await import('../src/components/react/eventSpace/setups.ts');
const stateModule = await import('../src/components/react/eventSpace/state.ts');
const coinDie = SCENARIOS['coin-die'];
const weather = SCENARIOS['weather-days'];
const loadedFill = { 1: 1, 2: 1, 3: 1, 4: 1, 5: 1, 6: 7 };

// The new spaces: a coin beside a die, 12 fixed days of weather, and one die drawn as a list.
assert.deepEqual(coinDie.outcomes.map((outcome) => outcome.label), ['H1', 'H2', 'H3', 'H4', 'H5', 'H6', 'T1', 'T2', 'T3', 'T4', 'T5', 'T6']);
assert.equal(coinDie.outcomes[3].spoken, 'coin heads, die 4');
assert.equal(coinDie.mirrorOf('H4'), undefined);
assert.equal(die.layout, 'list');
assert.equal(die.outcomes[2].spoken, 'face 3');
assert.deepEqual([...ids(weather, 'rain-all-day')], ['day-2', 'day-6', 'day-10']);
assert.deepEqual([...ids(weather, 'sun-all-day')], ['day-3', 'day-5', 'day-8', 'day-11']);
assert.equal(ids(weather, 'some-rain').size, 8);
assert.equal(ids(weather, 'some-sun').size, 9);
assert.equal(weather.outcomes[0].spoken, 'sun and showers');
assert.equal(weather.outcomes[1].spoken, 'rain all day');

// P(A | B) with weights: the share of B's units that also lie in A; undefined when B can't happen.
assert.deepEqual(model.weightedConditional(ids(die, 'even'), ids(die, 'at-most-2'), die.outcomes, loadedFill), fraction(1, 2));
assert.equal(model.weightedConditional(ids(die, 'even'), new Set(), die.outcomes, loadedFill), null);
assert.deepEqual(model.weightedConditional(ids(dice, 'sum-at-least-10'), ids(dice, 'double'), dice.outcomes), fraction(1, 3));

// Independence is the product form, compared exactly. Grinstead & Snell Example 4.8: first coin heads and
// both the same are independent, 1/4 = 1/2 × 1/2. Example 4.9: first coin heads and two heads are not, 1/4 against 1/8.
const compareCoins = (a, b) => model.compareEvents(ids(coins, a), ids(coins, b), coins.outcomes);
assert.deepEqual(compareCoins('first-head', 'both-same'), {
	pA: fraction(1, 2),
	pB: fraction(1, 2),
	pBoth: fraction(1, 4),
	product: fraction(1, 4),
	given: fraction(1, 2),
	independent: true,
	exclusive: false,
});
const example49 = compareCoins('first-head', 'two-heads');
assert.deepEqual([example49.pBoth, example49.product, example49.independent], [fraction(1, 4), fraction(1, 8), false]);
// An event that can't happen is independent of everything, while P(A | B) is undefined; exclusivity comes from the sets.
const againstEmpty = model.compareEvents(ids(dice, 'sum-7'), new Set(), dice.outcomes);
assert.deepEqual([againstEmpty.independent, againstEmpty.exclusive, againstEmpty.given], [true, true, null]);
// Complements of independent events are independent: sum 7 and "first die not 6" give 5/36 = 1/6 × 5/6.
const withComplement = model.compareEvents(ids(dice, 'sum-7'), complement(ids(dice, 'first-6'), dice.outcomes), dice.outcomes);
assert.deepEqual([withComplement.pBoth, withComplement.independent], [fraction(5, 36), true]);
// The same sets, different probabilities: even and at most 2 are independent on a fair die, not on a loaded one.
assert.equal(model.compareEvents(ids(die, 'even'), ids(die, 'at-most-2'), die.outcomes, fairDie).independent, true);
const loadedPair = model.compareEvents(ids(die, 'even'), ids(die, 'at-most-2'), die.outcomes, loadedFill);
assert.deepEqual([loadedPair.pA, loadedPair.pB, loadedPair.pBoth, loadedPair.product, loadedPair.independent, loadedPair.exclusive], [fraction(3, 4), fraction(1, 6), fraction(1, 12), fraction(1, 8), false, false]);

// The setups, and one source for the die fills so the axioms page and the comparison page agree on "loaded".
for (const id of ['coin-die-independence', 'dice-independence', 'weather-exclusive', 'die-compare']) assert.equal(getSetup(id).mode, 'compare');
assert.deepEqual(setupsModule.DIE_WEIGHT_PRESETS, { 'Fair die': [2, 2, 2, 2, 2, 2], 'Loaded toward six': [1, 1, 1, 1, 1, 7] });
assert.deepEqual(getSetup('die-pour').weightPresets['Loaded toward six'], getSetup('die-compare').weightPresets['Loaded toward six']);
assert.equal(setupsModule.canShrink(getSetup('coin-die-independence')), true);
assert.equal(setupsModule.canShrink(getSetup('dice-condition')), true);
assert.equal(setupsModule.canShrink(getSetup('die-compare')), false);
assert.equal(setupsModule.canShrink(getSetup('dice-operations')), false);

// Compare setups refuse what they can't support, naming the setup.
const diceCompareSetup = getSetup('dice-independence');
const dieCompareSetup = getSetup('die-compare');
assert.throws(() => validateSetup({ ...diceCompareSetup, events: { A: diceCompareSetup.events.A } }), /compare setup "dice-independence" needs an event B/);
assert.throws(() => validateSetup({ ...diceCompareSetup, toss: true }), /compare setup "dice-independence" can't toss yet/);
assert.throws(() => validateSetup({ ...diceCompareSetup, lookAt: true }), /compare setup "dice-independence" can't use "Look at"/);
assert.throws(() => validateSetup({ ...diceCompareSetup, goal: 'double' }), /goal setup "dice-independence" can't use "Look at" or conditioning/);
assert.throws(() => validateSetup({ ...diceCompareSetup, wrongModel: true }), /compare setup "dice-independence" can't show a wrong model/);
assert.throws(() => validateSetup({ ...diceCompareSetup, stages: true }), /compare setup "dice-independence" can't offer stages/);
assert.throws(() => validateSetup({ ...diceCompareSetup, shrinkSwitch: false, weightPresets: { Even: Array(36).fill(1) }, initialWeights: 'Even' }), /compare setup "dice-independence" can weigh only the one-die space/);
assert.throws(() => validateSetup({ ...dieCompareSetup, weightPresets: { Short: [2, 2, 2, 2, 2, 1] }, initialWeights: 'Short' }), /"Short" pours 11 units; a compare setup needs exactly 12/);
assert.throws(() => validateSetup({ ...dieCompareSetup, weightPresets: { Gap: [0, 2, 2, 2, 2, 4] }, initialWeights: 'Gap' }), /"Gap" leaves a face with no units/);
assert.throws(() => validateSetup({ ...dieCompareSetup, initialWeights: undefined }), /compare setup "die-compare" has weight presets but no initialWeights/);
assert.throws(() => validateSetup({ ...dieCompareSetup, shrinkSwitch: true }), /setup "die-compare" can't combine weights with shrinking/);
assert.throws(() => validateSetup({ ...getSetup('dice-operations'), shrinkSwitch: true }), /count setup "dice-operations" can't shrink/);
assert.throws(() => validateSetup({ ...conditionSetup, shrinkSwitch: false }), /condition setup "dice-condition" needs the shrink switch/);

// Compare exists only in compare mode.
assert.equal(reducer(conditionFresh, { type: 'compare', on: true }), conditionFresh);
assert.equal(reducer(operations, { type: 'compare', on: true }), operations);

// coin-die-independence before Compare: P(A) and P(B) only. The A ∩ B line and Shrink are held, so nothing answers
// the page's prediction before the reader acts.
const coinDieFresh = initialState('coin-die-independence');
assert.equal(describe.statusLine(coinDieFresh), '12 equally likely outcomes. Editing A.');
assert.deepEqual(describe.readoutLines(coinDieFresh), ['A = die is 6: 2 of 12 = 1/6 (≈ 0.17)', 'B = coin is heads: 6 of 12 = 1/2 (0.50)']);
assert.equal(describe.compareLines(coinDieFresh), null);
assert.equal(describe.COMPARE_LABEL, 'Compare A and B');
assert.equal(describe.COMPARE_COVERED_NOTE, 'Turn on Compare A and B to see whether A and B are independent and whether they are mutually exclusive.');
assert.equal(stateModule.shrinkBlocked(coinDieFresh), 'compare-off');
const earlyShrink = reducer(coinDieFresh, { type: 'shrink', on: true });
assert.equal(earlyShrink.shrink, false);
assert.equal(describe.announcementFor(earlyShrink, { type: 'shrink', on: true }), 'Turn on Compare A and B first: shrinking to B would answer the question for you.');
assert.equal(describe.shrinkRefusalText('compare-off'), 'Turn on Compare A and B first: shrinking to B would answer the question for you.');
assert.equal(describe.shrinkRefusalText('b-empty'), "Undefined: B can't happen (probability 0).");

// Compare on: the A ∩ B line, then the verdict, exclusivity, the product and the conditional, in that order.
const coinDieCompared = reducer(coinDieFresh, { type: 'compare', on: true });
assert.deepEqual(describe.readoutLines(coinDieCompared), ['A = die is 6: 2 of 12 = 1/6 (≈ 0.17)', 'B = coin is heads: 6 of 12 = 1/2 (0.50)', 'A and B = {H6}: 1 of 12']);
const coinDieVerdict = [
	'Independent: yes.',
	'Mutually exclusive: no, A and B share 1 outcome, {H6}.',
	'P(A and B) = 1/12, and P(A) × P(B) = 1/6 × 1/2 = 1/12: equal.',
];
assert.deepEqual(describe.compareLines(coinDieCompared), [...coinDieVerdict, 'P(A | B) = 1/6 and P(A) = 1/6: learning that B happened leaves the chance of A unchanged.']);
// Spoken, the symbols become words: "P of A and B", not "P left paren A and B".
assert.equal(
	describe.announcementFor(coinDieCompared, { type: 'compare', on: true }),
	'Independent: yes. Mutually exclusive: no, A and B share 1 outcome, {H6}. P of A and B = 1 over 12, and P of A times P of B = 1 over 6 times 1 over 2 = 1 over 12: equal.',
);

// Shrink, once Compare is on: "Inside B" replaces the readouts, and the conditional line is left out as repeated.
const coinDieShrunk = reducer(coinDieCompared, { type: 'shrink', on: true });
assert.equal(coinDieShrunk.shrink, true);
assert.deepEqual(describe.readoutLines(coinDieShrunk), ['Inside B: 6 outcomes, 1 of them also in A, {H6}. P(A | B) = 1/6 ≈ 0.17, while P(A) = 2/12 = 1/6 ≈ 0.17.']);
assert.deepEqual(describe.compareLines(coinDieShrunk), coinDieVerdict);
assert.equal(describe.announcementFor(coinDieShrunk, { type: 'shrink', on: true }), 'Inside B: 6 outcomes, 1 of them also in A, {H6}. P of A given B = 1 over 6 ≈ 0.17, while P of A = 2 over 12 = 1 over 6 ≈ 0.17.');

// Precedence with Compare and Shrink both on: the new P(A | B), then the verdict in short.
const evenShrunk = reducer(coinDieShrunk, { type: 'preset', event: 'A', preset: 'die-even' });
assert.equal(
	describe.announcementFor(evenShrunk, { type: 'preset', event: 'A', preset: 'die-even' }),
	'Inside B: 6 outcomes, 3 of them also in A, {H2, H4, H6}. P of A given B = 3 over 6 = 1 over 2 = 0.50, while P of A = 6 over 12 = 1 over 2 = 0.50. Independent: yes. Mutually exclusive: no.',
);
const toggledShrunk = reducer(coinDieShrunk, { type: 'toggle', id: 'H1' });
assert.equal(
	describe.announcementFor(toggledShrunk, { type: 'toggle', id: 'H1' }),
	'Inside B: 6 outcomes, 2 of them also in A, {H1, H6}. P of A given B = 2 over 6 = 1 over 3 ≈ 0.33, while P of A = 3 over 12 = 1 over 4 = 0.25. Independent: no. Mutually exclusive: no.',
);
// Emptying B while shrunk un-shrinks, says why, and still gives the verdict.
const emptiedB = reducer(coinDieShrunk, { type: 'preset', event: 'B', preset: 'clear' });
assert.deepEqual([emptiedB.shrink, emptiedB.shrinkRefusal], [false, 'b-empty']);
assert.equal(
	describe.announcementFor(emptiedB, { type: 'preset', event: 'B', preset: 'clear' }),
	"Undefined: B can't happen (probability 0). Independent: yes, but only because B can't happen. Mutually exclusive: yes.",
);
// Compare on, not shrunk: the count, then the verdict in short.
const toggledCompared = reducer(coinDieCompared, { type: 'toggle', id: 'H1' });
assert.equal(describe.announcementFor(toggledCompared, { type: 'toggle', id: 'H1' }), 'A: 3 of 12 outcomes, P of A = 1 over 4. Independent: no. Mutually exclusive: no.');
// Turning Compare off hides the verdict and the A ∩ B line again, and un-shrinks, so the held lines stay held.
const comparedOff = reducer(coinDieShrunk, { type: 'compare', on: false });
assert.deepEqual([comparedOff.compare, comparedOff.shrink], [false, false]);
assert.equal(describe.announcementFor(comparedOff, { type: 'compare', on: false }), 'Comparison hidden.');
assert.deepEqual(describe.readoutLines(comparedOff), ['A = die is 6: 2 of 12 = 1/6 (≈ 0.17)', 'B = coin is heads: 6 of 12 = 1/2 (0.50)']);
// Reset clears both.
const coinDieReset = reducer(coinDieShrunk, { type: 'reset' });
assert.deepEqual([coinDieReset.compare, coinDieReset.shrink], [false, false]);

// The other coin-die presets: an event built from the coin depends on the coin.
const coinDieWith = (...actions) => describe.compareLines(run('coin-die-independence', { type: 'compare', on: true }, ...actions));
assert.deepEqual(coinDieWith({ type: 'preset', event: 'A', preset: 'heads-and-six' }), [
	'Independent: no.',
	'Mutually exclusive: no, A and B share 1 outcome, {H6}.',
	'P(A and B) = 1/12 (≈ 0.08), but P(A) × P(B) = 1/12 × 1/2 = 1/24 (≈ 0.04): not equal.',
	'P(A | B) = 1/6 (≈ 0.17), while P(A) = 1/12 (≈ 0.08): learning that B happened changes the chance of A.',
]);
assert.deepEqual(coinDieWith({ type: 'preset', event: 'A', preset: 'die-even' }, { type: 'preset', event: 'B', preset: 'tails' }).slice(1, 3), [
	'Mutually exclusive: no, A and B share 3 outcomes, {T2, T4, T6}.',
	'P(A and B) = 1/4, and P(A) × P(B) = 1/2 × 1/2 = 1/4: equal.',
]);
assert.equal(
	describe.announcementFor(run('coin-die-independence', { type: 'compare', on: true }, { type: 'preset', event: 'A', preset: 'heads-and-six' }), { type: 'preset', event: 'A', preset: 'heads-and-six' }),
	'A set to heads and a six: 1 of 12 outcomes. Independent: no. Mutually exclusive: no.',
);

// dice-independence: every pair the two pages quote, reached with presets alone.
const diceFreshCompare = initialState('dice-independence');
assert.deepEqual(describe.readoutLines(diceFreshCompare), ['A = sum is 7: 6 of 36 = 1/6 (≈ 0.17)', 'B = first die is 6: 6 of 36 = 1/6 (≈ 0.17)']);
const diceWith = (...actions) => describe.compareLines(run('dice-independence', { type: 'compare', on: true }, ...actions));
const presetA = (preset) => ({ type: 'preset', event: 'A', preset });
const presetB = (preset) => ({ type: 'preset', event: 'B', preset });
assert.deepEqual(diceWith(), [
	'Independent: yes.',
	'Mutually exclusive: no, A and B share 1 outcome, {(6,1)}.',
	'P(A and B) = 1/36, and P(A) × P(B) = 1/6 × 1/6 = 1/36: equal.',
	'P(A | B) = 1/6 and P(A) = 1/6: learning that B happened leaves the chance of A unchanged.',
]);
assert.deepEqual(diceWith(presetA('sum-8')), [
	'Independent: no.',
	'Mutually exclusive: no, A and B share 1 outcome, {(6,2)}.',
	'P(A and B) = 1/36 (≈ 0.03), but P(A) × P(B) = 5/36 × 1/6 = 5/216 (≈ 0.02): not equal.',
	'P(A | B) = 1/6 (≈ 0.17), while P(A) = 5/36 (≈ 0.14): learning that B happened changes the chance of A.',
]);
assert.equal(diceWith(presetA('double'))[2], 'P(A and B) = 1/36, and P(A) × P(B) = 1/6 × 1/6 = 1/36: equal.');
assert.equal(diceWith(presetB('second-6'))[0], 'Independent: yes.');
assert.deepEqual(diceWith(presetB('double')).slice(0, 3), [
	'Independent: no.',
	'Mutually exclusive: yes, A and B share no outcome.',
	'P(A and B) = 0, but P(A) × P(B) = 1/6 × 1/6 = 1/36 (≈ 0.03): not equal.',
]);
assert.equal(diceWith(presetA('double'), presetB('double'))[2], 'P(A and B) = 1/6 (≈ 0.17), but P(A) × P(B) = 1/6 × 1/6 = 1/36 (≈ 0.03): not equal.');
assert.deepEqual(diceWith(presetA('sum-at-least-10'), presetB('double')).slice(2), [
	'P(A and B) = 1/18 (≈ 0.06), but P(A) × P(B) = 1/6 × 1/6 = 1/36 (≈ 0.03): not equal.',
	'P(A | B) = 1/3 (≈ 0.33), while P(A) = 1/6 (≈ 0.17): learning that B happened changes the chance of A.',
]);
assert.deepEqual(diceWith(presetA('sum-at-least-10')).slice(1, 3), [
	'Mutually exclusive: no, A and B share 3 outcomes, {(6,4), (6,5), (6,6)}.',
	'P(A and B) = 1/12 (≈ 0.08), but P(A) × P(B) = 1/6 × 1/6 = 1/36 (≈ 0.03): not equal.',
]);
assert.deepEqual(diceWith(presetB('clear')), [
	"Independent: yes, but only because B can't happen.",
	'Mutually exclusive: yes, A and B share no outcome.',
	'P(A and B) = 0, and P(A) × P(B) = 1/6 × 0 = 0: equal.',
	"P(A | B) is undefined, because B can't happen.",
]);
assert.equal(
	describe.announcementFor(run('dice-independence', { type: 'compare', on: true }, presetB('clear')), presetB('clear')),
	"B cleared. Independent: yes, but only because B can't happen. Mutually exclusive: yes.",
);
const noBCompared = run('dice-independence', { type: 'compare', on: true }, presetB('clear'));
assert.equal(stateModule.shrinkBlocked(noBCompared), 'b-empty');
assert.equal(describe.announcementFor(reducer(noBCompared, { type: 'shrink', on: true }), { type: 'shrink', on: true }), "Undefined: B can't happen (probability 0).");
// A burst of toggles while Compare is on ends in one announcement with the verdict.
const sum8Toggled = run('dice-independence', { type: 'compare', on: true }, presetA('sum-8'), ...toggles('1-1', '1-1'));
assert.equal(describe.announcementFor(sum8Toggled, { type: 'toggle', id: '1-1' }), 'A: 5 of 36 outcomes, P of A = 5 over 36. Independent: no. Mutually exclusive: no.');
// The comparison page quotes its pairs the other way round (A = first die 6, B = sum 7, and so on). Swapping A and B
// changes no number and no verdict the board shows, and each swapped pair loads from presets. Its fourth pair, first
// die 6 with second die 6, is left out on purpose: neither event is an A preset and A is at the four-preset cap
// (its presets serve the independence page), so that page makes the same point with sum 7 and first die 6.
// The preset lists are pinned so that any change to them is a deliberate one.
assert.deepEqual(diceCompareSetup.events.A.presets, ['sum-7', 'sum-8', 'double', 'sum-at-least-10']);
assert.deepEqual(diceCompareSetup.events.B.presets, ['first-6', 'second-6', 'double', 'clear']);
for (const [a, b] of [['sum-7', 'first-6'], ['sum-7', 'double'], ['sum-at-least-10', 'first-6']]) {
	assert.ok(diceCompareSetup.events.A.presets.includes(a) && diceCompareSetup.events.B.presets.includes(b), `${a} with ${b} loads from presets`);
	assert.deepEqual(model.compareEvents(ids(dice, a), ids(dice, b), dice.outcomes), model.compareEvents(ids(dice, b), ids(dice, a), dice.outcomes));
}

// weather-exclusive: fixed days, with presets that show exclusivity is not the only way to be dependent.
const weatherFresh = initialState('weather-exclusive');
assert.equal(describe.statusLine(weatherFresh), '12 equally likely outcomes. A: rain all day. B: sun all day.');
assert.deepEqual(describe.readoutLines(weatherFresh), ['A = rain all day: 3 of 12 = 1/4 (0.25)', 'B = sun all day: 4 of 12 = 1/3 (≈ 0.33)']);
assert.equal(reducer(weatherFresh, { type: 'toggle', id: 'day-1' }), weatherFresh);
assert.equal(describe.cellName(weatherFresh, weather.outcomes[1]), '2. Rain all day. In A.');
const weatherCompared = reducer(weatherFresh, { type: 'compare', on: true });
assert.equal(describe.readoutLines(weatherCompared)[2], 'A and B: no shared outcome, 0 of 12');
assert.deepEqual(describe.compareLines(weatherCompared), [
	'Independent: no.',
	'Mutually exclusive: yes, A and B share no outcome.',
	'P(A and B) = 0, but P(A) × P(B) = 1/4 × 1/3 = 1/12 (≈ 0.08): not equal.',
	'P(A | B) = 0, while P(A) = 1/4 (0.25): learning that B happened changes the chance of A.',
]);
assert.deepEqual(describe.readoutLines(reducer(weatherCompared, { type: 'shrink', on: true })), ['Inside B: 4 outcomes, none of them also in A. P(A | B) = 0/4 = 0, while P(A) = 3/12 = 1/4 = 0.25.']);
const someOfEach = run('weather-exclusive', { type: 'compare', on: true }, presetA('some-rain'), presetB('some-sun'));
assert.equal(describe.statusLine(someOfEach), '12 equally likely outcomes. A: some rain. B: some sun.');
assert.deepEqual(describe.compareLines(someOfEach).slice(0, 3), [
	'Independent: no.',
	'Mutually exclusive: no, A and B share 5 outcomes, {1, 4, 7, 9, 12}.',
	'P(A and B) = 5/12 (≈ 0.42), but P(A) × P(B) = 2/3 × 3/4 = 1/2 (0.50): not equal.',
]);
assert.equal(describe.compareLines(run('weather-exclusive', { type: 'compare', on: true }, presetB('some-sun')))[2], 'P(A and B) = 0, but P(A) × P(B) = 1/4 × 3/4 = 3/16 (≈ 0.19): not equal.');

// die-compare: fixed sets chosen with presets, and two fixed fills of 12 units. Exclusivity is about the sets,
// independence about the probabilities.
const dieFresh = initialState('die-compare');
assert.equal(describe.statusLine(dieFresh), '6 outcomes, one for each face. Fair die: every face carries 2 of 12 units, so the outcomes are equally likely. A: at most 2. B: 5 or 6.');
assert.deepEqual(describe.readoutLines(dieFresh), ['A = at most 2: 4 of 12 units = 1/3 (≈ 0.33)', 'B = 5 or 6: 4 of 12 units = 1/3 (≈ 0.33)']);
assert.equal(stateModule.activeWeightPreset(dieFresh), 'Fair die');
assert.deepEqual(stateModule.weightsOf(dieFresh), fairDie);
assert.equal(stateModule.weightsOf(coinDieFresh), undefined);
assert.equal(reducer(dieFresh, { type: 'toggle', id: '1' }), dieFresh);
assert.equal(reducer(dieFresh, { type: 'shrink', on: true }), dieFresh);
assert.equal(describe.cellName(dieFresh, die.outcomes[1]), '2. Face 2. In A. 2 of 12 units.');
assert.equal(describe.unitsNote(dieFresh, die.outcomes[1]), '2/12');
const dieCompared = reducer(dieFresh, { type: 'compare', on: true });
assert.equal(describe.readoutLines(dieCompared)[2], 'A and B: no shared outcome, 0 of 12 units');
assert.deepEqual(describe.compareLines(dieCompared), [
	'Independent: no.',
	'Mutually exclusive: yes, A and B share no outcome.',
	'P(A and B) = 0, but P(A) × P(B) = 1/3 × 1/3 = 1/9 (≈ 0.11): not equal.',
	'P(A | B) = 0, while P(A) = 1/3 (≈ 0.33): learning that B happened changes the chance of A.',
]);
assert.equal(
	describe.announcementFor(dieCompared, { type: 'compare', on: true }),
	'Independent: no. Mutually exclusive: yes, A and B share no outcome. P of A and B = 0, but P of A times P of B = 1 over 3 times 1 over 3 = 1 over 9 (≈ 0.11): not equal.',
);
const dieWith = (...actions) => describe.compareLines(run('die-compare', { type: 'compare', on: true }, ...actions));
const loaded = { type: 'weight-preset', name: 'Loaded toward six' };
assert.deepEqual(dieWith(presetB('even')).slice(0, 3), [
	'Independent: yes.',
	'Mutually exclusive: no, A and B share 1 outcome, {2}.',
	'P(A and B) = 1/6, and P(A) × P(B) = 1/3 × 1/2 = 1/6: equal.',
]);
assert.equal(describe.readoutLines(run('die-compare', { type: 'compare', on: true }, presetB('even')))[2], 'A and B = {2}: 2 of 12 units');
assert.deepEqual(dieWith(presetA('even'), presetB('at-least-4')).slice(2), [
	'P(A and B) = 1/3 (≈ 0.33), but P(A) × P(B) = 1/2 × 1/2 = 1/4 (0.25): not equal.',
	'P(A | B) = 2/3 (≈ 0.67), while P(A) = 1/2 (0.50): learning that B happened changes the chance of A.',
]);
assert.deepEqual(dieWith(presetA('clear')), [
	"Independent: yes, but only because A can't happen.",
	'Mutually exclusive: yes, A and B share no outcome.',
	'P(A and B) = 0, and P(A) × P(B) = 0 × 1/3 = 0: equal.',
	'P(A | B) = 0 and P(A) = 0: learning that B happened leaves the chance of A unchanged.',
]);
assert.equal(dieWith(presetA('clear'), presetB('at-most-2'))[0], "Independent: yes, but only because A can't happen.");
// Loaded toward six: the same sets, a different verdict.
const loadedEven = run('die-compare', presetB('even'), loaded);
assert.equal(stateModule.activeWeightPreset(loadedEven), 'Loaded toward six');
assert.equal(describe.statusLine(loadedEven), '6 outcomes, one for each face. Loaded toward six: the faces carry 1, 1, 1, 1, 1 and 7 of 12 units. A: at most 2. B: even.');
assert.equal(describe.announcementFor(loadedEven, loaded), 'Loaded toward six: the faces carry 1, 1, 1, 1, 1 and 7 of 12 units.');
assert.equal(describe.announcementFor(run('die-compare', loaded, { type: 'weight-preset', name: 'Fair die' }), { type: 'weight-preset', name: 'Fair die' }), 'Fair die: every face carries 2 of 12 units, so the outcomes are equally likely.');
assert.equal(describe.cellName(loadedEven, die.outcomes[5]), '6. Face 6. In B. 7 of 12 units.');
assert.equal(describe.unitsNote(loadedEven, die.outcomes[5]), '7/12');
assert.deepEqual(dieWith(presetB('even'), loaded), [
	'Independent: no.',
	'Mutually exclusive: no, A and B share 1 outcome, {2}.',
	'P(A and B) = 1/12 (≈ 0.08), but P(A) × P(B) = 1/6 × 3/4 = 1/8 (≈ 0.13): not equal.',
	'P(A | B) = 1/9 (≈ 0.11), while P(A) = 1/6 (≈ 0.17): learning that B happened changes the chance of A.',
]);
assert.equal(describe.announcementFor(run('die-compare', { type: 'compare', on: true }, presetB('even'), loaded), loaded), 'Loaded toward six. Independent: no. Mutually exclusive: no.');
assert.equal(dieWith(loaded)[2], 'P(A and B) = 0, but P(A) × P(B) = 1/6 × 2/3 = 1/9 (≈ 0.11): not equal.');
// The comparison page's own pair: P(even | at most 2) stays 1/2 while P(even) moves from 1/2 to 3/4.
assert.equal(dieWith(presetA('even'), presetB('at-most-2'))[3], 'P(A | B) = 1/2 and P(A) = 1/2: learning that B happened leaves the chance of A unchanged.');
assert.equal(dieWith(presetA('even'), presetB('at-most-2'), loaded)[3], 'P(A | B) = 1/2 (0.50), while P(A) = 3/4 (0.75): learning that B happened changes the chance of A.');
assert.equal(describe.announcementFor(run('die-compare', presetB('even')), presetB('even')), 'B set to even: 6 of 12 units.');
// Reset brings back the fair die with Compare off.
const dieReset = reducer(run('die-compare', { type: 'compare', on: true }, loaded), { type: 'reset' });
assert.deepEqual([stateModule.activeWeightPreset(dieReset), dieReset.compare], ['Fair die', false]);

// Neither event can happen: still independent by the product form, and P(A | B) has no value.
const bothCleared = run('coin-die-independence', { type: 'compare', on: true }, presetA('clear'), presetB('clear'));
assert.deepEqual(describe.compareLines(bothCleared), [
	'Independent: yes, but only because neither A nor B can happen.',
	'Mutually exclusive: yes, A and B share no outcome.',
	'P(A and B) = 0, and P(A) × P(B) = 0 × 0 = 0: equal.',
	"P(A | B) is undefined, because B can't happen.",
]);
assert.equal(describe.announcementFor(bothCleared, presetB('clear')), 'B cleared. Independent: yes, but only because neither A nor B can happen. Mutually exclusive: yes.');

// The boards' accessible names, the grids' names and every new preset button, word for word.
assert.deepEqual(
	['coin-die-independence', 'dice-independence', 'weather-exclusive', 'die-compare'].map((id) => getSetup(id).label),
	[
		'The 12 outcomes of flipping a coin and rolling a die, with events A and B to compare.',
		'The 36 outcomes of rolling two dice, with events A and B to compare.',
		'12 days from one spring, one picked at random, with events A and B to compare.',
		'One roll of a die, fair or loaded, with events A and B to compare.',
	],
);
assert.equal(coinDie.describeSpace, 'a coin flip and a die roll');
assert.equal(weather.describeSpace, '12 days from one spring, one day picked at random');
const presetLabelsOf = (id) => {
	const setup = getSetup(id);
	return ['A', 'B'].map((key) => setup.events[key].presets.map((preset) => describe.presetLabel(SCENARIOS[setup.scenario], preset)));
};
assert.deepEqual(presetLabelsOf('coin-die-independence'), [['Die is 6', 'Die is even', 'Heads and a six', 'Clear'], ['Coin is heads', 'Coin is tails', 'Clear']]);
assert.deepEqual(presetLabelsOf('dice-independence'), [['Sum is 7', 'Sum is 8', 'Doubles', 'Sum is at least 10'], ['First die is 6', 'Second die is 6', 'Doubles', 'Clear']]);
assert.deepEqual(presetLabelsOf('weather-exclusive'), [['Rain all day', 'Some rain'], ['Sun all day', 'Some sun']]);
assert.deepEqual(presetLabelsOf('die-compare'), [['At most 2', 'Even', 'Clear'], ['5 or 6', 'Even', 'At least 4', 'At most 2']]);

// ---- BayesTheorem scenarios (week 2 presets) ----
const bayes = await import('../src/components/react/bayesTheorem/scenarios.ts');
const { formatNumber } = await import('../src/components/react/plotColors.ts');
const posteriorOf = (id) => bayes.computePosterior(bayes.BAYES_SCENARIOS[id].values);
const near = (actual, expected) => assert.ok(Math.abs(actual - expected) < 1e-12, `${actual} is not ${expected}`);
// Medical test: 1 in 100 has the condition, the test is right 9 times in 10. A positive means only 1/12 ≈ 0.083.
near(posteriorOf('medical-test').evidence, 0.108);
near(posteriorOf('medical-test').posterior, 1 / 12);
// Wet lawn: P(rain) = 0.2, P(wet | rain) = 0.9, P(wet | no rain) = 0.3 gives 0.18 / 0.42 = 3/7 ≈ 0.429.
near(posteriorOf('wet-lawn').evidence, 0.42);
near(posteriorOf('wet-lawn').posterior, 3 / 7);
near(posteriorOf('any-events').posterior, 0.24 / 0.31);
// Labels: a thin column's labels sit beside it, and its "B and …" label never lands on the other event's fill.
const bayesLabels = await import('../src/components/react/bayesTheorem/labels.ts');
// The published Bayes page's opening on Medical test keeps its labels where they were: beside A, level with its block.
assert.deepEqual(bayesLabels.labelPositions(bayes.BAYES_SCENARIOS['medical-test'].values).aName, { x: 0.02, y: bayesLabels.NAME_Y, attach: 'e' });
assert.deepEqual(bayesLabels.labelPositions(bayes.BAYES_SCENARIOS['medical-test'].values).bAndA, { x: 0.02, y: 0.45, attach: 'e' });
// The Bayes page drags Wet lawn's P(A) to 0.99: the not-A column is a sliver and B and A fills 0.9 of A's column,
// so "B and not A" goes under the square instead of onto the B-and-A block.
assert.deepEqual(bayesLabels.labelPositions({ ...bayes.BAYES_SCENARIOS['wet-lawn'].values, prior: 0.99 }).bAndNotA, { x: 0.98, y: bayesLabels.BELOW_SQUARE_Y, attach: 'w' });
const labelGrid = [0.01, 0.05, 0.1, 0.14, 0.15, 0.3, 0.5, 0.85, 0.86, 0.9, 0.92, 0.95, 0.99];
const labelCases = [
	...Object.values(bayes.BAYES_SCENARIOS).map((scenario) => scenario.values),
	...labelGrid.flatMap((prior) => labelGrid.flatMap((likelihood) => labelGrid.map((falsePositive) => ({ prior, likelihood, falsePositive })))),
];
for (const values of labelCases) {
	const { bAndA, bAndNotA } = bayesLabels.labelPositions(values);
	const cases = [
		{ label: bAndA, otherFill: values.falsePositive, name: 'B and A' },
		{ label: bAndNotA, otherFill: values.likelihood, name: 'B and not A' },
	];
	for (const { label, otherFill, name } of cases) {
		if (label.attach === undefined) continue;
		const clearOfFill = label.y < 0 || label.y - bayesLabels.LABEL_MARGIN >= otherFill - 1e-9;
		assert.ok(clearOfFill, `"${name}" sits on the other event's fill at ${JSON.stringify(values)}: y = ${label.y}`);
		assert.ok(label.y <= bayesLabels.NAME_Y - 2 * bayesLabels.LABEL_MARGIN + 1e-9, `"${name}" crowds the column name at ${JSON.stringify(values)}`);
	}
}
assert.equal(bayes.BAYES_SCENARIOS[bayes.DEFAULT_SCENARIO].id, 'any-events');
// Every scenario sits on the sliders' 0.01 grid inside their range, so loading one never clamps a value.
for (const scenario of Object.values(bayes.BAYES_SCENARIOS)) {
	for (const value of Object.values(scenario.values)) {
		assert.ok(value >= 0.01 && value <= 0.99 && Math.abs(value * 100 - Math.round(value * 100)) < 1e-9, `${scenario.id}: ${value} is off the slider grid`);
	}
}
// The readouts the week-one pages quote, formatted as the board formats them (three decimals).
const readoutOf = (id) => {
	const { evidence, posterior } = posteriorOf(id);
	return [formatNumber(posterior, 3), formatNumber(evidence, 3)];
};
assert.deepEqual(readoutOf('late-bus'), ['0.500', '0.150']);
assert.deepEqual(readoutOf('same-chance'), ['0.250', '0.400']);
assert.deepEqual(readoutOf('fraud-flag'), ['0.526', '0.061']);
assert.deepEqual(readoutOf('screening-test'), ['0.162', '0.117']);
assert.deepEqual(readoutOf('screening-clinic'), ['0.803', '0.355']);
// Same chance either way: P(B) is 0.4 wherever P(A) sits, because both cases give B the same chance.
for (const prior of [0.01, 0.25, 0.99]) near(bayes.computePosterior({ prior, likelihood: 0.4, falsePositive: 0.4 }).evidence, 0.4);
// Pages pick their presets; with no props the published Bayes page keeps its three, in the order its prose names them.
assert.deepEqual(bayes.resolveScenarios(), { scenarios: ['any-events', 'medical-test', 'wet-lawn'], initial: 'any-events' });
assert.deepEqual(bayes.resolveScenarios(['any-events', 'late-bus', 'same-chance', 'fraud-flag']).initial, 'any-events');
assert.deepEqual(bayes.resolveScenarios(['wet-lawn', 'any-events'], 'any-events'), { scenarios: ['wet-lawn', 'any-events'], initial: 'any-events' });
assert.throws(() => bayes.resolveScenarios(['any-events', 'late-buss']), /no example scenario "late-buss"/);
assert.throws(() => bayes.resolveScenarios(['any-events', 'toString']), /no example scenario "toString"/);
assert.throws(() => bayes.resolveScenarios(['any-events', 'wet-lawn'], 'rainy'), /initialScenario has no example scenario "rainy"/);
assert.throws(() => bayes.resolveScenarios(['any-events', 'wet-lawn'], 'late-bus'), /must be one of the scenarios/);
assert.throws(() => bayes.resolveScenarios(['wet-lawn']), /2 to 4 presets, got 1/);
assert.throws(() => bayes.resolveScenarios([]), /2 to 4 presets, got 0/);
assert.throws(() => bayes.resolveScenarios(['any-events', 'medical-test', 'wet-lawn', 'late-bus', 'fraud-flag']), /2 to 4 presets, got 5/);
assert.throws(() => bayes.resolveScenarios(['wet-lawn', 'any-events', 'wet-lawn']), /lists "wet-lawn" twice/);
// Every scenario names what its table counts.
for (const scenario of Object.values(bayes.BAYES_SCENARIOS)) assert.ok(scenario.countNoun.length > 0, `${scenario.id}: no countNoun`);
// "Table view": the four areas as whole counts, out of the smallest of 100, 1,000 or 10,000 that keeps them whole.
// The medical test and screening tables match the ones the pages print; fraud flag is the page's "608 of 10,000".
const bayesTable = await import('../src/components/react/bayesTheorem/table.ts');
const countsOf = (id) => bayesTable.countTable(bayes.BAYES_SCENARIOS[id].values);
assert.deepEqual(countsOf('medical-test'), { population: 1000, bAndA: 9, notBAndA: 1, bAndNotA: 99, notBAndNotA: 891 });
assert.deepEqual(countsOf('screening-test'), { population: 1000, bAndA: 19, notBAndA: 1, bAndNotA: 98, notBAndNotA: 882 });
assert.deepEqual(countsOf('screening-clinic'), { population: 1000, bAndA: 285, notBAndA: 15, bAndNotA: 70, notBAndNotA: 630 });
assert.deepEqual(countsOf('late-bus'), { population: 1000, bAndA: 75, notBAndA: 175, bAndNotA: 75, notBAndNotA: 675 });
assert.deepEqual(countsOf('same-chance'), { population: 100, bAndA: 10, notBAndA: 15, bAndNotA: 30, notBAndNotA: 45 });
assert.deepEqual(countsOf('fraud-flag'), { population: 10000, bAndA: 320, notBAndA: 80, bAndNotA: 288, notBAndNotA: 9312 });
assert.deepEqual(countsOf('wet-lawn'), { population: 100, bAndA: 18, notBAndA: 2, bAndNotA: 24, notBAndNotA: 56 });
// Counts group through boardText's shared formatter, which refuses a non-integer instead of rounding it.
assert.ok(!('formatCount' in bayesTable), 'the Bayes table uses groupThousands, not a private formatter');
{
	const fraud = bayes.BAYES_SCENARIOS['fraud-flag'];
	assert.equal(bayesTable.tableSummary(fraud.values, fraud), `Out of 10,000 ${fraud.countNoun}, 608 are in B and 320 of those are in A.`);
}
assert.deepEqual(countsOf('any-events'), { population: 100, bAndA: 24, notBAndA: 6, bAndNotA: 7, notBAndNotA: 63 });
// Every slider position gives whole counts that add up to the population, from the smallest population that can.
for (let a = 1; a <= 99; a += 1) {
	for (let b = 1; b <= 99; b += 1) {
		for (let c = 1; c <= 99; c += 1) {
			const counts = bayesTable.countTable({ prior: a / 100, likelihood: b / 100, falsePositive: c / 100 });
			const cells = [counts.bAndA, counts.notBAndA, counts.bAndNotA, counts.notBAndNotA];
			assert.ok(cells.every(Number.isInteger), `${a}, ${b}, ${c}: a count is not whole`);
			assert.equal(cells.reduce((total, count) => total + count, 0), counts.population);
			if (counts.population > 100) {
				const smaller = counts.population / 10;
				assert.ok(!cells.every((count) => Number.isInteger((count * smaller) / counts.population)), `${a}, ${b}, ${c}: ${smaller} would do`);
			}
		}
	}
}
// The slider's float steps (0.29000000000000004) still count; a value off the grid fails loudly.
assert.deepEqual(bayesTable.countTable({ prior: 0.1 + 0.19, likelihood: 0.5, falsePositive: 0.5 }), { population: 1000, bAndA: 145, notBAndA: 145, bAndNotA: 355, notBAndNotA: 355 });
assert.throws(() => bayesTable.countTable({ prior: 3 / 7, likelihood: 0.9, falsePositive: 0.3 }), /prior must be a probability on the 0.01 grid/);
assert.throws(() => bayesTable.countTable({ prior: 1.2, likelihood: 0.9, falsePositive: 0.3 }), /prior must be a probability/);
// The table's text, with commas from 1,000, and its two lines read exactly as the readout rounds them.
const medicalCopy = bayesTable.tableCopy(bayes.BAYES_SCENARIOS['medical-test'].values, bayes.BAYES_SCENARIOS['medical-test']);
assert.equal(medicalCopy.caption, 'The square as counts, out of 1,000 people');
assert.deepEqual(medicalCopy.columns, ['B', 'not B', 'Total']);
assert.deepEqual(medicalCopy.rows.map((row) => [row.header, ...row.cells.map((cell) => cell.text)]), [
	['A', '9', '1', '10'],
	['not A', '99', '891', '990'],
	['Total', '108', '892', '1,000'],
]);
assert.deepEqual(medicalCopy.rows.flatMap((row) => row.cells.filter((cell) => cell.divides).map((cell) => cell.text)), ['9', '108']);
assert.deepEqual(medicalCopy.lines.map((line) => line.text), ['P(A | B): 9 of the 108 people in B, 0.083', 'P(B): 108 of 1,000 people, 0.108']);
assert.deepEqual(medicalCopy.lines.map((line) => line.spoken), ['P of A given B: 9 of the 108 people in B, 0.083', 'P of B: 108 of 1,000 people, 0.108']);
const fraudCopy = bayesTable.tableCopy(bayes.BAYES_SCENARIOS['fraud-flag'].values, bayes.BAYES_SCENARIOS['fraud-flag']);
assert.deepEqual(fraudCopy.rows[2].cells.map((cell) => cell.text), ['608', '9,392', '10,000']);
assert.deepEqual(fraudCopy.lines.map((line) => line.text), ['P(A | B): 320 of the 608 transactions in B, 0.526', 'P(B): 608 of 10,000 transactions, 0.061']);
assert.equal(bayesTable.tableSummary(bayes.BAYES_SCENARIOS['late-bus'].values, bayes.BAYES_SCENARIOS['late-bus']), 'Out of 1,000 days, 150 are in B and 75 of those are in A.');
// P(B) = 0 has no posterior, and impossible inputs fail loudly.
assert.equal(bayes.computePosterior({ prior: 0.5, likelihood: 0, falsePositive: 0 }).posterior, null);
assert.throws(() => bayes.computePosterior({ prior: 1.2, likelihood: 0.5, falsePositive: 0.5 }), /prior must be a probability/);

// ---- DistributionBoard model ----

const weighted = (outcomes) => outcomes.map(({ id, label, spoken }) => ({ id, label, spoken, weight: 1 }));
const oneDie = weighted(SCENARIOS['one-die'].outcomes);
const twoCoins = weighted(SCENARIOS['two-coins'].outcomes);
const dieDistribution = (values) => distributionOf(oneDie, Object.fromEntries(values.map((value, index) => [String(index + 1), value])));
const coinDistribution = (values) => distributionOf(twoCoins, Object.fromEntries(values.map((value, index) => [twoCoins[index].id, value])));

// Every preset's mean and variance, exact (the table in the design).
const presets = [
	['Game card', dieDistribution([0, 0, 0, 1, 1, 5]), fraction(7, 6), fraction(113, 36)],
	['Plain die', dieDistribution([1, 2, 3, 4, 5, 6]), fraction(7, 2), fraction(35, 12)],
	['One big prize', dieDistribution([0, 0, 0, 0, 0, 6]), fraction(1, 1), fraction(5, 1)],
	['Lopsided', dieDistribution([0, 0, 0, 1, 1, 4]), fraction(1, 1), fraction(2, 1)],
	['All win 1', dieDistribution([1, 1, 1, 1, 1, 1]), fraction(1, 1), fraction(0, 1)],
	['Steady', dieDistribution([2, 2, 2, 2, 2, 2]), fraction(2, 1), fraction(0, 1)],
	['Many amounts', dieDistribution([1, 1, 2, 2, 3, 3]), fraction(2, 1), fraction(2, 3)],
	['All or nothing', dieDistribution([0, 0, 0, 4, 4, 4]), fraction(2, 1), fraction(4, 1)],
	['Number of heads', coinDistribution([2, 1, 1, 0]), fraction(1, 1), fraction(1, 2)],
	['Coins match', coinDistribution([1, 0, 0, 1]), fraction(1, 2), fraction(1, 4)],
];
for (const [name, distribution, expectedMean, expectedVariance] of presets) {
	assert.deepEqual(mean(distribution), expectedMean, `${name}: mean`);
	assert.deepEqual(variance(distribution), expectedVariance, `${name}: variance`);
}
assert.equal(standardDeviation(dieDistribution([0, 0, 0, 0, 0, 6])), Math.sqrt(5));
assert.equal(standardDeviation(dieDistribution([2, 2, 2, 2, 2, 2])), 0);

// The merge: faces that share a value become one bar, bars sorted by value, members in outcome order.
const gameCard = dieDistribution([0, 0, 0, 1, 1, 5]);
assert.deepEqual(gameCard.bars.map((bar) => bar.value), [0, 1, 5]);
assert.deepEqual(gameCard.bars.map((bar) => bar.members), [['1', '2', '3'], ['4', '5'], ['6']]);
assert.deepEqual(gameCard.bars.map((bar) => bar.probability), [fraction(1, 2), fraction(1, 3), fraction(1, 6)]);
assert.equal(gameCard.totalWeight, 6);
assert.deepEqual(dieDistribution([5, 0, 5, 0, 1, 0]).bars.map((bar) => bar.value), [0, 1, 5]);
assert.throws(() => distributionOf(oneDie, { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 }), /no value for outcome "6"/);

// Weights: a loaded die moves the mean and the variance.
const weightedDie = oneDie.map((outcome) => ({ ...outcome, weight: outcome.id === '6' ? 7 : 1 }));
const loadedDie = distributionOf(weightedDie, { 1: 1, 2: 2, 3: 3, 4: 4, 5: 5, 6: 6 });
assert.deepEqual(mean(loadedDie), fraction(19, 4));
assert.deepEqual(variance(loadedDie), fraction(145, 48));

// A distribution entered directly (week 5), with no outcomes behind it.
const entered = distributionFromPmf([{ value: 0, weight: 1 }, { value: 1, weight: 2 }, { value: 2, weight: 1 }]);
assert.deepEqual(mean(entered), fraction(1, 1));
assert.deepEqual(variance(entered), fraction(1, 2));
assert.deepEqual(entered.bars.map((bar) => bar.members), [[], [], []]);
assert.throws(() => distributionFromPmf([]), /no weight/);
// Zero weights get no bar (decision 0018, hardening): the first and last bars are values that can happen, so the
// midrange is 3/2 here, not 1.
{
	const skipped = distributionFromPmf([{ value: 0, weight: 0 }, { value: 1, weight: 1 }, { value: 2, weight: 3 }]);
	assert.deepEqual(skipped.bars.map((bar) => bar.value), [1, 2]);
	assert.equal(skipped.totalWeight, 4);
	assert.equal(classifyGuess(skipped, 3, 2), 'midrange');
	assert.equal(classifyGuess(skipped, 2, 2), 'other');
	assert.throws(() => distributionFromPmf([{ value: 0, weight: -1 }, { value: 1, weight: 2 }]), /a weight must be a whole number of at least 0, got -1/);
	assert.throws(() => distributionFromPmf([{ value: 0, weight: 0 }, { value: 1, weight: 0 }]), /no weight/);
	const distSources = await import('../src/components/react/distributionBoard/sources.ts');
	assert.throws(
		() => distSources.assertPossible('test', [{ id: 'H', label: 'H', spoken: 'heads', weight: 0 }]),
		/source "test" gives outcome "H" weight 0; every weight must be a whole number of at least 1/,
	);
	for (const source of ['one-die', 'two-coins']) assert.ok(distSources.outcomesOf(source).every((outcome) => outcome.weight >= 1), source);
}

// Torque: positive when the balance point is right of the pencil, so the plank tips down on the right.
const oneBigPrize = dieDistribution([0, 0, 0, 0, 0, 6]);
assert.equal(torqueSign(oneBigPrize, 0, 6), 1);
assert.equal(torqueSign(oneBigPrize, 18, 6), -1);
assert.equal(torqueSign(oneBigPrize, 6, 6), 0);
assert.equal(torqueSign(oneBigPrize, -3, 6), 1);

// Guess classification on One big prize (mean 1, midpoint 3, tallest bar at 0).
assert.equal(classifyGuess(oneBigPrize, 0, 6), 'tallest-bar');
assert.equal(classifyGuess(oneBigPrize, 18, 6), 'midrange');
assert.equal(classifyGuess(oneBigPrize, 6, 6), 'balanced');
assert.equal(classifyGuess(oneBigPrize, 3, 6), 'other');
assert.equal(classifyGuess(oneBigPrize, -3, 6), 'other');
assert.equal(torqueSign(oneBigPrize, -3, 6), 1);
assert.equal(classifyGuess(oneBigPrize, 36, 6), 'other');
assert.equal(torqueSign(oneBigPrize, 36, 6), -1);

// Plain die is symmetric: the midpoint is the mean, so the midrange note never applies.
const plainDie = dieDistribution([1, 2, 3, 4, 5, 6]);
assert.equal(classifyGuess(plainDie, 21, 6), 'balanced');
for (let k = -3; k <= 36; k += 1) assert.notEqual(classifyGuess(plainDie, k, 6), 'midrange', `plain die k=${k}`);

// A tie for the tallest bar means no tallest-bar note.
const tiedBars = dieDistribution([0, 0, 6, 6, 1, 1]);
for (let k = -3; k <= 36; k += 1) assert.notEqual(classifyGuess(tiedBars, k, 6), 'tallest-bar', `tied bars k=${k}`);

// The tallest bar at the mean is just balance, and a bad pencil fails loudly.
assert.equal(classifyGuess(dieDistribution([2, 2, 2, 2, 0, 4]), 12, 6), 'balanced');
assert.throws(() => torqueSign(plainDie, 1.5, 6), /integer/);
assert.throws(() => torqueSign(plainDie, 1, 0), /positive/);

// ---- DistributionBoard setups and state ----
const distSetups = await import('../src/components/react/distributionBoard/setups.ts');
const dist = await import('../src/components/react/distributionBoard/state.ts');
const distRun = (setupId, ...actions) => actions.reduce(dist.reducer, dist.initialState(setupId));
const faceValues = (values) => Object.fromEntries(values.map((value, index) => [String(index + 1), value]));
/** Steps each die face from 0 up to its target value. */
const stepsTo = (values) => values.flatMap((value, index) => Array.from({ length: value }, () => ({ type: 'step', id: String(index + 1), direction: 1 })));

// Setup validation names the setup and the cause.
assert.throws(() => distSetups.getSetup('candy-bild'), /unknown setup "candy-bild"/);
assert.throws(() => distSetups.getSetup('toString'), /unknown setup "toString"/);
const candyBuild = distSetups.getSetup('candy-build');
const candyBalance = distSetups.getSetup('candy-balance');
assert.throws(
	() => distSetups.validateSetup({ ...candyBalance, presets: ['Plain die', 'One big prize', 'Lopsided', 'All win 1', 'Game card'] }),
	/"candy-balance".*5 presets/,
);
assert.throws(
	() => distSetups.validateSetup({ ...candyBalance, presets: ['Too high'] }, { ...distSetups.PRESETS, 'Too high': [0, 0, 0, 0, 0, 7] }),
	/"candy-balance".*"Too high".*7.*0\.\.6/,
);
assert.throws(
	() => distSetups.validateSetup({ ...candyBalance, presets: ['Short'] }, { ...distSetups.PRESETS, Short: [1, 2, 3, 4, 5] }),
	/"candy-balance".*"Short".*5 values.*6 outcomes/,
);
assert.throws(() => distSetups.validateSetup({ ...candyBalance, opening: [1, 2, 3, 4, 5] }), /"candy-balance".*opening.*5 values.*6 outcomes/);
assert.throws(
	() => distSetups.validateSetup({ ...candyBalance, stepDenominator: 4, presets: ['Plain die', 'Game card'] }),
	/"candy-balance".*"Game card".*7\/6.*4/,
);
// Every built-in setup passes, and "All zero" fits both the die and the coins.
for (const id of ['candy-build', 'coins-heads', 'candy-balance', 'candy-spread']) assert.equal(distSetups.getSetup(id).id, id);
assert.deepEqual(distSetups.presetValues(distSetups.getSetup('coins-heads'), 'All zero'), [0, 0, 0, 0]);
assert.deepEqual(distSetups.presetValues(candyBuild, 'All zero'), [0, 0, 0, 0, 0, 0]);
assert.throws(() => distSetups.validateSetup({ ...candyBuild, card: undefined }), /"candy-build".*card/);
assert.throws(() => distSetups.validateSetup({ ...candyBuild, card: [0, 0, 0, 1, 1, 9] }), /"candy-build".*card.*9.*0\.\.6/);
assert.throws(() => distSetups.validateSetup({ ...candyBuild, range: [0, 7] }), /"candy-build".*8 tile columns/);
assert.throws(
	() => distSetups.validateSetup({ ...distSetups.getSetup('candy-spread'), presets: ['One big prize'] }),
	/"candy-spread".*"One big prize".*off the axis/,
);
assert.throws(() => distSetups.validateSetup({ ...candyBalance, stepDenominator: 3, presets: ['One big prize'], opening: [0, 0, 0, 0, 0, 6] }), /"candy-balance".*even/);
assert.equal(candyBuild.wording.valueText(1), '1 candy');
assert.equal(candyBuild.wording.valueText(0), '0 candies');
assert.equal(candyBuild.wording.raiseName('4'), 'More candies for face 4');
assert.equal(candyBuild.wording.lowerName('4'), 'Fewer candies for face 4');
assert.equal(distSetups.getSetup('coins-heads').wording.valueText(1), 'X = 1');
assert.equal(distSetups.getSetup('coins-heads').wording.raiseName('HT'), 'Raise X for HT');

// The covered chart: Check uncovers it only when the values match the card.
const buildFresh = dist.initialState('candy-build');
assert.equal(dist.isCovered(buildFresh), true);
assert.deepEqual(buildFresh.values, faceValues([0, 0, 0, 0, 0, 0]));
const cardMatched = distRun('candy-build', ...stepsTo([0, 0, 0, 1, 1, 5]), { type: 'check' });
assert.equal(dist.isCovered(cardMatched), false);
assert.equal(cardMatched.feedback.kind, 'match');
assert.equal(cardMatched.goal, 'open');
assert.deepEqual(dist.distributionNow(cardMatched).bars.map((bar) => bar.members), [['1', '2', '3'], ['4', '5'], ['6']]);
const oneWrong = distRun('candy-build', ...stepsTo([0, 0, 0, 1, 1, 4]), { type: 'check' });
assert.deepEqual(oneWrong.feedback, { kind: 'one-wrong', id: '6', set: 4, card: 5 });
assert.equal(dist.isCovered(oneWrong), true);
const threeWrong = distRun('candy-build', { type: 'check' });
assert.deepEqual(threeWrong.feedback, { kind: 'several-wrong', ids: ['4', '5', '6'] });
// A value change clears stale feedback.
assert.equal(dist.reducer(threeWrong, { type: 'step', id: '1', direction: 1 }).feedback, null);

// "Show the answer" needs two failed Checks.
const oneFailed = distRun('candy-build', { type: 'check' });
assert.equal(dist.reducer(oneFailed, { type: 'show-answer' }), oneFailed);
const answerShown = distRun('candy-build', { type: 'check' }, { type: 'check' }, { type: 'show-answer' });
assert.deepEqual(answerShown.values, faceValues([0, 0, 0, 1, 1, 5]));
assert.equal(answerShown.feedback.kind, 'shown');
assert.equal(dist.isCovered(answerShown), false);

// A refused step leaves the values and says why.
const belowRange = dist.reducer(buildFresh, { type: 'step', id: '1', direction: -1 });
assert.deepEqual(belowRange.values, buildFresh.values);
assert.deepEqual(belowRange.refusal, { kind: 'below-range', id: '1' });
const atTop = distRun('candy-build', ...stepsTo([6, 0, 0, 0, 0, 0]));
const aboveRange = dist.reducer(atTop, { type: 'step', id: '1', direction: 1 });
assert.deepEqual(aboveRange.values, atTop.values);
assert.equal(aboveRange.refusal.kind, 'above-range');
assert.equal(dist.stepBlocked(atTop, '1', 1), 'above-range');
assert.equal(dist.reducer(aboveRange, { type: 'step', id: '1', direction: -1 }).refusal, null);

// Presets wait for the match on goal setups; Symbols too.
assert.equal(dist.reducer(buildFresh, { type: 'preset', name: 'Game card' }).refusal.kind, 'locked');
assert.deepEqual(dist.reducer(buildFresh, { type: 'preset', name: 'Game card' }).values, buildFresh.values);
assert.equal(dist.reducer(buildFresh, { type: 'stage', stage: 'symbols' }), buildFresh);
assert.equal(dist.stageAllowed(buildFresh, 'symbols'), false);
assert.equal(dist.stageAllowed(buildFresh, 'pictures'), true);
assert.equal(dist.reducer(cardMatched, { type: 'stage', stage: 'symbols' }).stage, 'symbols');
assert.equal(dist.reducer(cardMatched, { type: 'preset', name: 'All zero' }).activePreset, 'All zero');

// The follow-up goal on candy-build: exactly 3 faces at 1, retryable forever. coins-heads has none.
const goalFrom = (values) => dist.reducer({ ...cardMatched, values: faceValues(values) }, { type: 'check-goal' });
assert.equal(goalFrom([1, 0, 1, 0, 1, 5]).goal, 'passed');
const goalMissed = goalFrom([0, 0, 0, 1, 1, 5]);
assert.equal(goalMissed.goal, 'not-yet');
const goalRetried = [{ type: 'step', id: '1', direction: 1 }, { type: 'check-goal' }].reduce(dist.reducer, goalMissed);
assert.equal(goalRetried.goal, 'passed');
assert.equal(dist.reducer(goalRetried, { type: 'step', id: '2', direction: 1 }).goal, 'open');
assert.equal(dist.reducer(buildFresh, { type: 'check-goal' }), buildFresh);
const coinsMatched = distRun('coins-heads', { type: 'step', id: 'HH', direction: 1 }, { type: 'step', id: 'HH', direction: 1 }, { type: 'step', id: 'HT', direction: 1 }, { type: 'step', id: 'TH', direction: 1 }, { type: 'check' });
assert.equal(coinsMatched.feedback.kind, 'match');
assert.equal(coinsMatched.goal, null);
assert.equal(dist.initialState('coins-heads').pencil, -2);

// The pencil on candy-balance: Balance it is refused while parked, and steps wait for the reveal.
const balanceFresh = dist.initialState('candy-balance');
assert.equal(balanceFresh.pencil, -3);
assert.equal(dist.PARKED, -0.5);
assert.equal(balanceFresh.activePreset, 'Plain die');
assert.equal(balanceFresh.revealed, false);
const parkedBalance = dist.reducer(balanceFresh, { type: 'balance' });
assert.equal(parkedBalance.refusal.kind, 'parked');
assert.equal(parkedBalance.revealed, false);
assert.equal(dist.reducer(balanceFresh, { type: 'step', id: '1', direction: 1 }).refusal.kind, 'locked');
assert.deepEqual(dist.reducer(balanceFresh, { type: 'step', id: '1', direction: 1 }).values, balanceFresh.values);
const pencilMoved = dist.reducer(balanceFresh, { type: 'pencil', k: 21 });
assert.deepEqual({ ...pencilMoved, pencil: balanceFresh.pencil }, balanceFresh);
const balanced = dist.reducer(pencilMoved, { type: 'balance' });
assert.equal(balanced.revealed, true);
assert.equal(balanced.refusal, null);
assert.equal(balanceFresh.guess, null);
assert.equal(balanced.guess, 21, 'Balance it keeps the guess');
assert.equal(dist.reducer(balanced, { type: 'pencil', k: 9 }).guess, 21, 'a pencil move after the reveal leaves the guess');
const editedAfterReveal = dist.reducer(balanced, { type: 'step', id: '1', direction: 1 });
assert.equal(editedAfterReveal.values['1'], 2);
assert.equal(editedAfterReveal.refusal, null);
assert.equal(editedAfterReveal.activePreset, null);
// The pencil clamps to its track, from −W/2 to 6W.
assert.equal(dist.reducer(balanceFresh, { type: 'pencil', k: -10 }).pencil, -3);
assert.equal(dist.reducer(balanceFresh, { type: 'pencil', k: 99 }).pencil, 36);
assert.equal(dist.reducer(buildFresh, { type: 'pencil', k: 6 }), buildFresh);
assert.equal(dist.reducer(buildFresh, { type: 'balance' }), buildFresh);
// A preset re-parks the pencil and re-hides μ.
const newGame = dist.reducer(balanced, { type: 'preset', name: 'One big prize' });
assert.equal(newGame.revealed, false);
assert.equal(newGame.guess, null, 'a preset clears the guess');
assert.equal(newGame.pencil, -3);
assert.equal(newGame.activePreset, 'One big prize');
assert.deepEqual(newGame.values, faceValues([0, 0, 0, 0, 0, 6]));

// candy-spread: the ghost keeps the previous preset's σ, never the same preset's.
const spreadOn = dist.reducer(dist.initialState('candy-spread'), { type: 'spread', on: true });
assert.equal(spreadOn.revealed, true);
assert.equal(spreadOn.activePreset, 'Many amounts');
assert.equal(distRun('candy-spread', { type: 'spread', on: true }, { type: 'preset', name: 'Many amounts' }, { type: 'preset', name: 'Many amounts' }).ghost, null);
const ghosted = [{ type: 'preset', name: 'Many amounts' }, { type: 'preset', name: 'All or nothing' }].reduce(dist.reducer, spreadOn);
assert.equal(ghosted.ghost.preset, 'Many amounts');
assert.ok(Math.abs(ghosted.ghost.sigma - 0.8165) < 1e-4, `ghost sigma ${ghosted.ghost.sigma}`);
assert.equal(dist.reducer(dist.initialState('candy-spread'), { type: 'preset', name: 'All or nothing' }).ghost, null);
assert.equal(dist.reducer(ghosted, { type: 'spread', on: false }).ghost, null);
for (const id of ['1', '2', '3', '4', '5', '6']) {
	for (const direction of [1, -1]) {
		const refused = dist.reducer(spreadOn, { type: 'step', id, direction });
		assert.equal(refused.refusal.kind, 'not-editable', `step ${direction} on face ${id}`);
		assert.deepEqual(refused.values, spreadOn.values);
	}
}
assert.equal(dist.reducer(spreadOn, { type: 'stage', stage: 'symbols' }), spreadOn);
assert.equal(dist.reducer(spreadOn, { type: 'check' }), spreadOn);

// Reset returns the opening state exactly.
assert.deepEqual(dist.reducer(cardMatched, { type: 'reset' }), dist.initialState('candy-build'));
assert.deepEqual(dist.reducer(balanced, { type: 'reset' }), dist.initialState('candy-balance'));
assert.deepEqual(dist.reducer(ghosted, { type: 'reset' }), dist.initialState('candy-spread'));

// ---- DistributionBoard copy (describe.ts) ----
const distSay = await import('../src/components/react/distributionBoard/describe.ts');
const coinValues = (values) => Object.fromEntries(['HH', 'HT', 'TH', 'TT'].map((id, index) => [id, values[index]]));
/** A state with the given values and fields, for sentences that depend on more than a few steps. */
const distAt = (setupId, values, fields = {}) => ({
	...dist.initialState(setupId),
	values: setupId === 'coins-heads' ? coinValues(values) : faceValues(values),
	activePreset: null,
	...fields,
});
const coinSteps = (values) => ['HH', 'HT', 'TH', 'TT'].flatMap((id, index) => Array.from({ length: values[index] }, () => ({ type: 'step', id, direction: 1 })));

// candy-build while covered: the card is the problem statement; nothing computed from the reader's values shows.
assert.equal(
	distSay.statusLine(buildFresh),
	'6 equally likely faces. Game card: faces 1, 2 and 3 win nothing, faces 4 and 5 win 1 candy, face 6 wins 5 candies. Set each face to match, then press Check.',
);
assert.equal(distSay.coveredText(candyBuild), 'The chart appears when your values match the card.');
assert.equal(distSay.feedbackLine(buildFresh), null);
assert.equal(distSay.feedbackLine(oneWrong), 'Not yet. Face 6 wins 4 candies; the card says 5.');
assert.equal(distSay.feedbackLine(threeWrong), "Not yet. Faces 4, 5 and 6 don't match the card.");
assert.deepEqual(distSay.readoutLines(buildFresh), []);
assert.deepEqual(distSay.tableRows(oneWrong), []);

// candy-build after the match: the merge is spelled out.
assert.equal(
	distSay.feedbackLine(cardMatched),
	'Yes, that matches the card. Three amounts are possible, 0, 1 and 5 candies, so the chart has 3 bars, not 6. They are not equally likely: 3 faces win 0, so P(X = 0) = 3/6 = 1/2, not 1/3.',
);
assert.equal(distSay.statusLine(cardMatched), '6 equally likely faces. X = candies won.');
const answerLine = distSay.feedbackLine(answerShown);
assert.equal(
	answerLine,
	'The answer: faces 1, 2 and 3 win 0, faces 4 and 5 win 1, face 6 wins 5. P(X = 0) = 3/6 = 1/2, P(X = 1) = 2/6 = 1/3, P(X = 5) = 1/6 ≈ 0.17.',
);
assert.ok(!/^Yes/.test(answerLine), 'a shown answer is not praised');
assert.deepEqual(distSay.readoutLines(cardMatched), [
	'0 candies: faces 1, 2 and 3. 3 of 6 faces, so P(X = 0) = 3/6 = 1/2 = 0.50.',
	'1 candy: faces 4 and 5. 2 of 6 faces, so P(X = 1) = 2/6 = 1/3 ≈ 0.33.',
	'5 candies: face 6. 1 of 6 faces, so P(X = 5) = 1/6 ≈ 0.17.',
	'The bars add up to 6/6 = 1.',
]);
assert.deepEqual(distSay.tableRows(cardMatched), [
	{ value: '0', members: '1, 2 and 3', probability: '3/6 = 1/2 = 0.50' },
	{ value: '1', members: '4 and 5', probability: '2/6 = 1/3 ≈ 0.33' },
	{ value: '5', members: '6', probability: '1/6 ≈ 0.17' },
]);
assert.deepEqual(distSay.tableHeaders(candyBuild), { caption: 'The bars as a table.', value: 'Value', members: 'Faces', probability: 'P(X = x)' });

// The follow-up goal, checked exactly; the faces named are the reader's own.
assert.equal(distSay.goalLine(buildFresh), null);
assert.equal(distSay.goalLine(cardMatched), 'New goal: make P(X = 1) = 1/2.');
assert.equal(distSay.goalLine(goalFrom([1, 0, 1, 0, 1, 5])), 'Yes: faces 1, 3 and 5 win 1 candy, 3 of 6 faces, so P(X = 1) = 3/6 = 1/2.');
assert.equal(distSay.goalLine(goalMissed), 'Not yet: 2 faces win 1 candy, so P(X = 1) = 2/6 = 1/3. You need 3 of the 6.');
assert.equal(distSay.goalLine(goalFrom([1, 0, 0, 0, 0, 5])), 'Not yet: 1 face wins 1 candy, so P(X = 1) = 1/6 ≈ 0.17. You need 3 of the 6.');
assert.equal(distSay.goalLine(goalFrom([1, 1, 1, 1, 0, 5])), 'Not yet: 4 faces win 1 candy, so P(X = 1) = 4/6 = 2/3. You need 3 of the 6.');

// The Symbols view, only after the match.
assert.deepEqual(distSay.symbolLines(cardMatched), []);
const symbolsView = dist.reducer(cardMatched, { type: 'stage', stage: 'symbols' });
assert.deepEqual(distSay.symbolLines(symbolsView), [
	'X(1) = 0, X(2) = 0, X(3) = 0, X(4) = 1, X(5) = 1, X(6) = 5.',
	'The event X = 0 is the set {1, 2, 3}, so P(X = 0) = P({1, 2, 3}) = 3/6.',
]);
assert.deepEqual(distSay.STAGE_LABELS, { pictures: 'Pictures', numbers: 'Numbers', symbols: 'Symbols' });
assert.deepEqual(distSay.CONTROL_LABELS, {
	check: 'Check', showAnswer: 'Show the answer', showAs: 'Show as', pencil: 'Pencil position',
	balance: 'Balance it', spread: 'Show the spread', presets: 'Presets', checkGoal: 'Check goal',
});

// coins-heads: the same pattern in the "X = k" form.
const coinsFresh = dist.initialState('coins-heads');
const coinsSetup = distSetups.getSetup('coins-heads');
assert.equal(distSay.statusLine(coinsFresh), '4 equally likely outcomes. Let X count the heads. Set X for each outcome, then press Check.');
assert.equal(distSay.statusLine(coinsMatched), '4 equally likely outcomes. X = number of heads.');
assert.equal(distSay.coveredText(coinsSetup), 'The chart appears when every outcome has its number of heads.');
const coinsOneWrong = distRun('coins-heads', ...coinSteps([2, 0, 1, 0]), { type: 'check' });
assert.equal(distSay.feedbackLine(coinsOneWrong), 'Not yet. HT has 1 head; you set X = 0.');
const coinsHhWrong = distRun('coins-heads', ...coinSteps([1, 1, 1, 0]), { type: 'check' });
assert.equal(distSay.feedbackLine(coinsHhWrong), 'Not yet. HH has 2 heads; you set X = 1.');
const coinsTwoWrong = distRun('coins-heads', ...coinSteps([2, 0, 0, 0]), { type: 'check' });
assert.equal(distSay.feedbackLine(coinsTwoWrong), "Not yet. HT and TH don't match.");
assert.equal(distSay.feedbackLine(coinsMatched), 'Yes. X = 1 for HT and TH: 2 of 4 outcomes, so P(X = 1) = 2/4 = 1/2, not 1/3.');
const coinsShown = distRun('coins-heads', { type: 'check' }, { type: 'check' }, { type: 'show-answer' });
assert.equal(
	distSay.feedbackLine(coinsShown),
	'The answer: X = 0 for TT, X = 1 for HT and TH, X = 2 for HH. P(X = 0) = 1/4 = 0.25, P(X = 1) = 2/4 = 1/2, P(X = 2) = 1/4 = 0.25.',
);
const coinsReadouts = distSay.readoutLines(coinsMatched);
assert.equal(coinsReadouts[0], 'X = 0: TT. 1 of 4 outcomes, so P(X = 0) = 1/4 = 0.25.');
assert.equal(coinsReadouts[1], 'X = 1: HT and TH. 2 of 4 outcomes, so P(X = 1) = 2/4 = 1/2 = 0.50.');
assert.equal(coinsReadouts[2], 'X = 2: HH. 1 of 4 outcomes, so P(X = 2) = 1/4 = 0.25.');
assert.equal(coinsReadouts[3], 'The bars add up to 4/4 = 1.');
const coinsMatchPreset = dist.reducer(coinsMatched, { type: 'preset', name: 'Coins match' });
assert.equal(distSay.readoutLines(coinsMatchPreset)[1], 'X = 1: HH and TT. 2 of 4 outcomes, so P(X = 1) = 2/4 = 1/2 = 0.50.');
assert.equal(distSay.goalLine(coinsMatched), null);
assert.deepEqual(distSay.symbolLines(dist.reducer(coinsMatched, { type: 'stage', stage: 'symbols' })), [
	'X(HH) = 2, X(HT) = 1, X(TH) = 1, X(TT) = 0.',
	'The event X = 1 is the set {HT, TH}, so P(X = 1) = P({HT, TH}) = 2/4.',
]);
assert.equal(distSay.tableHeaders(coinsSetup).members, 'Outcomes');

// Rows and stepper names.
assert.equal(distSay.rowText(cardMatched, '4'), 'Face 4: 1 candy.');
assert.equal(distSay.rowText(cardMatched, '1'), 'Face 1: 0 candies.');
assert.equal(distSay.rowText(coinsMatched, 'HT'), 'HT: X = 1.');
assert.equal(distSay.stepperName(buildFresh, '4', 1), 'More candies for face 4');
assert.equal(distSay.stepperName(buildFresh, '4', -1), 'Fewer candies for face 4');
assert.equal(distSay.stepperName(coinsFresh, 'HT', 1), 'Raise X for HT');
assert.equal(distSay.stepperName(coinsFresh, 'HT', -1), 'Lower X for HT');
assert.equal(distSay.boardLabel(candyBuild), candyBuild.label);

// Refusal reasons. 'locked' means a different thing on a goal setup (presets wait for Check) and on candy-balance.
assert.equal(distSay.refusalText(candyBuild, { kind: 'below-range', id: '1' }), "A face can't win fewer than 0 candies.");
assert.equal(distSay.refusalText(candyBuild, { kind: 'above-range', id: '1' }), '6 candies is the most this board shows.');
assert.equal(distSay.refusalText(coinsSetup, { kind: 'below-range', id: 'HT' }), "An outcome can't have fewer than 0 heads.");
assert.equal(distSay.refusalText(coinsSetup, { kind: 'above-range', id: 'HT' }), 'X = 2 is the most this board shows.');
assert.equal(distSay.refusalText(candyBalance, { kind: 'locked', id: '1' }), 'Press Balance it first, then change the values.');
assert.equal(distSay.refusalText(candyBalance, { kind: 'parked' }), 'Move the pencil under the bars first.');
assert.equal(distSay.refusalText(candyBuild, { kind: 'locked' }), 'The presets open once Check passes.');
assert.equal(distSay.refusalText(distSetups.getSetup('candy-spread'), { kind: 'not-editable', id: '1' }), 'These values are fixed. Switch presets to compare.');

// Announcements: a step says the face's new value; once uncovered it adds the bar it joined.
const stepAction = { type: 'step', id: '4', direction: 1 };
assert.equal(distSay.announcementFor(dist.reducer(buildFresh, stepAction), stepAction), 'Face 4 wins 1 candy.');
const uncoveredStep = dist.reducer({ ...cardMatched, values: faceValues([0, 0, 0, 0, 1, 5]) }, stepAction);
assert.equal(distSay.announcementFor(uncoveredStep, stepAction), 'Face 4 wins 1 candy. The 1-candy bar now holds faces 4 and 5. The chance that X is 1 = 2 over 6 = 1 over 3.');
const coinStep = { type: 'step', id: 'HT', direction: 1 };
assert.equal(distSay.announcementFor(dist.reducer(coinsFresh, coinStep), coinStep), 'X = 1 for HT.');
// A refused action says only why.
assert.equal(distSay.announcementFor(belowRange, { type: 'step', id: '1', direction: -1 }), "A face can't win fewer than 0 candies.");
assert.equal(distSay.announcementFor(aboveRange, { type: 'step', id: '1', direction: 1 }), '6 candies is the most this board shows.');
const lockedStep = dist.reducer(balanceFresh, { type: 'step', id: '1', direction: 1 });
assert.equal(distSay.announcementFor(lockedStep, { type: 'step', id: '1', direction: 1 }), 'Press Balance it first, then change the values.');
assert.equal(distSay.announcementFor(dist.reducer(buildFresh, { type: 'preset', name: 'Game card' }), { type: 'preset', name: 'Game card' }), 'The presets open once Check passes.');
// The second wrong Check says the answer can now be shown; a match also states the new goal.
const twoWrong = distRun('candy-build', { type: 'check' }, { type: 'check' });
assert.equal(distSay.announcementFor(twoWrong, { type: 'check' }), "Not yet. Faces 4, 5 and 6 don't match the card. You can now show the answer.");
// A match moves focus to the verdict, which is read there; only the new goal, a paragraph of its own, is announced.
assert.equal(distSay.announcementFor(cardMatched, { type: 'check' }), 'New goal: make the chance that X is 1 = 1 over 2.');
assert.equal(distSay.announcementFor(goalMissed, { type: 'check-goal' }), spokenMath(distSay.goalLine(goalMissed)));
assert.equal(distSay.announcementFor(symbolsView, { type: 'stage', stage: 'symbols' }), spokenMath(distSay.symbolLines(symbolsView).join(' ')));
assert.equal(distSay.announcementFor(dist.reducer(cardMatched, { type: 'stage', stage: 'pictures' }), { type: 'stage', stage: 'pictures' }), 'Showing pictures.');
assert.equal(distSay.announcementFor(buildFresh, { type: 'reset' }), 'Board reset.');

// candy-balance: the status, the new game, and the pencil.
assert.equal(
	distSay.statusLine(balanceFresh),
	'6 equally likely faces. X = candies won. Slide the pencil to where you think the bars balance, then press Balance it.',
);
assert.equal(distSay.announcementFor(newGame, { type: 'preset', name: 'One big prize' }), 'New game. Slide the pencil and press Balance it.');
assert.equal(distSay.announcementFor(parkedBalance, { type: 'balance' }), 'Move the pencil under the bars first.');
assert.equal(distSay.formatPencil(candyBalance, 7), '1.17');
assert.equal(distSay.formatPencil(candyBalance, -3), '−0.50');
assert.equal(distSay.describePencil(candyBalance, 7), 'pencil at 1.17 candies');
assert.equal(distSay.balanceLine(balanceFresh), null);
assert.equal(distSay.balanceLine(pencilMoved), null, 'no verdict before Balance it');
assert.deepEqual(distSay.meanLines(pencilMoved), []);
assert.equal(distSay.pencilLine(pencilMoved), null);
assert.equal(distSay.announcementFor(pencilMoved, { type: 'pencil', k: 21 }), 'Pencil at 3.50 candies.');

/** candy-balance after Balance it, with the given preset's values and the pencil at k. */
const balancedAt = (preset, k) => distAt('candy-balance', distSetups.PRESETS[preset], { activePreset: preset, pencil: k, guess: k, revealed: true });
assert.equal(distSay.balanceLine(balancedAt('Plain die', 21)), 'Balanced: your pencil at 3.50 is right under the mean, μ = 7/2 = 3.5 candies.');
assert.equal(distSay.statusLine(balancedAt('Plain die', 21)), '6 equally likely faces. X = candies won. The mean is μ = 7/2 = 3.5 candies.');
assert.equal(
	distSay.balanceLine(balancedAt('One big prize', 0)),
	'The plank tips down on the right. You put the pencil under the tallest bar, at 0, but the bar out at 6 sits far from the pencil and pulls harder. The balance point is μ = 1 candy.',
);
assert.equal(
	distSay.balanceLine(balancedAt('One big prize', 18)),
	'The plank tips down on the left. You put the pencil halfway between the smallest and largest amounts, at 3, but 5 of the 6 faces sit at 0. The balance point is μ = 1 candy.',
);
assert.equal(
	distSay.balanceLine(balancedAt('One big prize', 3)),
	'The plank tips down on the right, so the balance point is farther right. The mean is μ = 1 candy; your pencil was at 0.50.',
);
// Written from the templates (owner review in Task 7).
assert.equal(
	distSay.balanceLine(balancedAt('Lopsided', 0)),
	'The plank tips down on the right. You put the pencil under the tallest bar, at 0, but the bars farther out pull harder. The balance point is μ = 1 candy.',
);
assert.equal(
	distSay.balanceLine(balancedAt('Lopsided', 12)),
	'The plank tips down on the left. You put the pencil halfway between the smallest and largest amounts, at 2, but 5 of the 6 faces sit at or below 1. The balance point is μ = 1 candy.',
);
assert.equal(
	distSay.balanceLine(balancedAt('Lopsided', 30)),
	'The plank tips down on the left, so the balance point is farther left. The mean is μ = 1 candy; your pencil was at 5.00.',
);
assert.equal(
	distSay.balanceLine(balancedAt('Plain die', 3)),
	'The plank tips down on the right, so the balance point is farther right. The mean is μ = 7/2 = 3.5 candies; your pencil was at 0.50.',
);
assert.equal(distSay.balanceLine(balancedAt('All win 1', 6)), 'Balanced: your pencil at 1.00 is right under the mean, μ = 1 candy.');
assert.equal(
	distSay.balanceLine(balancedAt('All win 1', 0)),
	'The plank tips down on the right, so the balance point is farther right. The mean is μ = 1 candy; your pencil was at 0.00.',
);

// The verdict stays on the reader's guess when the pencil moves after the reveal; the live readout follows the pencil.
const guessedAtZero = [{ type: 'preset', name: 'One big prize' }, { type: 'pencil', k: 0 }, { type: 'balance' }, { type: 'pencil', k: 9 }].reduce(dist.reducer, balanced);
assert.equal(guessedAtZero.guess, 0);
assert.equal(guessedAtZero.pencil, 9);
assert.equal(
	distSay.balanceLine(guessedAtZero),
	'The plank tips down on the right. You put the pencil under the tallest bar, at 0, but the bar out at 6 sits far from the pencil and pulls harder. The balance point is μ = 1 candy.',
);
assert.equal(distSay.pencilLine(guessedAtZero), 'Pencil at 1.50: the bars pull 1 − 1.50 = −0.50 candies from it, so the plank tips left.');
assert.equal(
	distSay.balanceLine({ ...balancedAt('One big prize', 3), pencil: 30 }),
	'The plank tips down on the right, so the balance point is farther right. The mean is μ = 1 candy; your pencil was at 0.50.',
);

// Changing the values after the reveal drops the verdict: the old guess was about a different problem.
const editedAfterGuess = [1, 2, 3, 4, 5, 6].map(() => ({ type: 'step', id: '6', direction: -1 })).reduce(dist.reducer, guessedAtZero);
assert.equal(editedAfterGuess.guess, null);
assert.equal(editedAfterGuess.revealed, true);
assert.equal(distSay.balanceLine(editedAfterGuess), null);
assert.deepEqual(distSay.meanLines(editedAfterGuess), [
	'Average over the faces: (0 + 0 + 0 + 0 + 0 + 0) / 6 = 0 candies.',
	'The same from the bars: 0 × 1 = 0.',
]);
assert.equal(distSay.announcementFor(dist.reducer(editedAfterGuess, { type: 'balance' }), { type: 'balance' }), '');
// A second Balance it after the reveal changes nothing, so it can't replace the guess.
assert.equal(dist.reducer(guessedAtZero, { type: 'balance' }), guessedAtZero);

// The mean, two ways, once revealed.
assert.deepEqual(distSay.meanLines(balancedAt('One big prize', 0)), [
	'Average over the faces: (0 + 0 + 0 + 0 + 0 + 6) / 6 = 1 candy.',
	'The same from the bars: 0 × 5/6 + 6 × 1/6 = 1.',
]);
assert.deepEqual(distSay.meanLines(balancedAt('Plain die', 21)), [
	'Average over the faces: (1 + 2 + 3 + 4 + 5 + 6) / 6 = 21/6 = 7/2 = 3.5 candies.',
	'The same from the bars: 1 × 1/6 + 2 × 1/6 + 3 × 1/6 + 4 × 1/6 + 5 × 1/6 + 6 × 1/6 = 7/2 = 3.5.',
]);
assert.deepEqual(distSay.meanLines(distAt('candy-balance', [0, 0, 0, 1, 1, 5], { pencil: 7, revealed: true })), [
	'Average over the faces: (0 + 0 + 0 + 1 + 1 + 5) / 6 = 7/6 ≈ 1.17 candies.',
	'The same from the bars: 0 × 1/2 + 1 × 1/3 + 5 × 1/6 = 7/6 ≈ 1.17.',
]);

// The live pencil readout ties the tilt to μ − c.
assert.equal(distSay.pencilLine(balancedAt('One big prize', 9)), 'Pencil at 1.50: the bars pull 1 − 1.50 = −0.50 candies from it, so the plank tips left.');
assert.equal(distSay.pencilLine(balancedAt('One big prize', 6)), 'Level: the pencil is at the mean, 1.');
assert.equal(distSay.pencilLine(balancedAt('One big prize', 3)), 'Pencil at 0.50: the bars pull 1 − 0.50 = 0.50 candies from it, so the plank tips right.');
assert.equal(distSay.pencilLine(balancedAt('One big prize', -3)), 'Pencil at −0.50: the bars pull 1 − (−0.50) = 1.50 candies from it, so the plank tips right.');
assert.equal(
	distSay.pencilLine(distAt('candy-balance', [0, 0, 0, 1, 1, 5], { pencil: 9, revealed: true })),
	'Pencil at 1.50: the bars pull 7/6 − 1.50 ≈ −0.33 candies from it, so the plank tips left.',
);
assert.equal(distSay.announcementFor(balancedAt('One big prize', 9), { type: 'pencil', k: 9 }), distSay.pencilLine(balancedAt('One big prize', 9)));
// Balance it moves focus to the balance sentence, which is read there.
assert.equal(distSay.announcementFor(balancedAt('One big prize', 9), { type: 'balance' }), '');

// candy-spread: μ from the start, the spread on request, and the ghost of the previous σ.
const spreadFresh = dist.initialState('candy-spread');
assert.equal(distSay.statusLine(spreadFresh), '6 equally likely faces. X = candies won. The mean is μ = 2 candies.');
assert.deepEqual(distSay.spreadLines(spreadFresh), []);
assert.deepEqual(distSay.spreadLines(spreadOn), [
	'Distances from the mean: 1 and 3 are 1 candy away; 2 is 0 away.',
	'Variance: (1 + 1 + 0 + 0 + 1 + 1) / 6 = 4/6 = 2/3 ≈ 0.67.',
	'Standard deviation: σ = √(2/3) ≈ 0.82 candies.',
]);
assert.deepEqual(distSay.spreadLines(ghosted), [
	'Distances from the mean: 0 and 4 are each 2 candies away.',
	'Variance: the average squared distance. (4 + 4 + 4 + 4 + 4 + 4) / 6 = 4.',
	'Standard deviation: σ = √4 = 2 candies.',
]);
const steadyOn = dist.reducer(spreadOn, { type: 'preset', name: 'Steady' });
assert.deepEqual(distSay.spreadLines(steadyOn), ['Every face wins 2 candies: nothing spreads, so the variance is 0 and σ = 0.']);
assert.equal(distSay.ghostLine(spreadOn), null);
assert.equal(distSay.ghostLine(ghosted), 'Before: σ ≈ 0.82 (Many amounts). Now: σ = 2 (All or nothing).');
assert.equal(distSay.ghostLine(dist.reducer(ghosted, { type: 'preset', name: 'Steady' })), 'Before: σ = 2 (All or nothing). Now: σ = 0 (Steady).');
assert.equal(distSay.announcementFor(ghosted, { type: 'preset', name: 'All or nothing' }), spokenMath(distSay.ghostLine(ghosted)));
assert.equal(distSay.announcementFor(spreadOn, { type: 'spread', on: true }), spokenMath(distSay.spreadLines(spreadOn).join(' ')));
assert.equal(distSay.announcementFor(spreadFresh, { type: 'spread', on: false }), 'Spread hidden.');
const notEditable = dist.reducer(spreadOn, { type: 'step', id: '1', direction: 1 });
assert.equal(distSay.announcementFor(notEditable, { type: 'step', id: '1', direction: 1 }), 'These values are fixed. Switch presets to compare.');

// Chart and stepper labels: the words drawn on the (hidden) chart and above the steppers.
assert.equal(distSetups.TILT_DEGREES, 6);
assert.deepEqual(distSay.stepperHeaders(candyBuild, 'numbers'), { outcome: 'Face', value: 'Candies', group: 'Candies for each face' });
assert.deepEqual(distSay.stepperHeaders(candyBuild, 'symbols'), { outcome: 'ω', value: 'X(ω)', group: 'Candies for each face' });
assert.deepEqual(distSay.stepperHeaders(distSetups.getSetup('coins-heads'), 'pictures'), { outcome: 'Outcome', value: 'X', group: 'X for each outcome' });
assert.deepEqual(distSay.chartLabels(buildFresh), { axis: 'candies', shares: [], pencil: null, mu: null, sigma: null, ghost: null, arms: [] });
assert.deepEqual(distSay.chartLabels(cardMatched), {
	axis: 'candies',
	shares: [{ value: 0, text: '3/6' }, { value: 1, text: '2/6' }, { value: 5, text: '1/6' }],
	pencil: null, mu: null, sigma: null, ghost: null, arms: [],
});
assert.equal(distSay.chartLabels(balanceFresh).pencil, 'your pencil');
assert.equal(distSay.chartLabels(balanceFresh).mu, null);
assert.equal(distSay.chartLabels(balancedAt('One big prize', 9)).mu, 'μ = 1');
assert.equal(distSay.chartLabels(balancedAt('Plain die', 21)).mu, 'μ = 3.5');
assert.equal(distSay.chartLabels(distAt('candy-balance', [0, 0, 0, 1, 1, 5], { pencil: 7, revealed: true })).mu, 'μ = 7/6');
assert.equal(distSay.chartLabels(spreadFresh).mu, 'μ = 2');
assert.equal(distSay.chartLabels(spreadFresh).sigma, null);
assert.deepEqual(distSay.chartLabels(spreadOn).arms, [{ value: 1, text: '1 away' }, { value: 3, text: '1 away' }]);
assert.equal(distSay.chartLabels(spreadOn).sigma, 'σ ≈ 0.82');
assert.equal(distSay.chartLabels(ghosted).sigma, 'σ = 2');
assert.equal(distSay.chartLabels(ghosted).ghost, 'Before: σ ≈ 0.82');
assert.deepEqual(distSay.chartLabels(ghosted).arms, [{ value: 0, text: '2 away' }, { value: 4, text: '2 away' }]);
assert.equal(distSay.chartLabels(steadyOn).sigma, 'σ = 0');
assert.deepEqual(distSay.chartLabels(steadyOn).arms, []);

// Covered strings reveal nothing computed from the reader's values: no chance, fraction, bar or membership.
const revealing = /P\(|\/| bar|holds/;
for (const setupId of ['candy-build', 'coins-heads']) {
	const opening = dist.initialState(setupId);
	assert.ok(dist.isCovered(opening), `${setupId} opens covered`);
	assert.deepEqual(distSay.readoutLines(opening), [], `${setupId}: no readouts at the opening`);
	assert.deepEqual(distSay.symbolLines(opening), [], `${setupId}: no symbols at the opening`);
	assert.deepEqual(distSay.tableRows(opening), [], `${setupId}: no table at the opening`);
	assert.deepEqual(distSay.chartLabels(opening).shares, [], `${setupId}: no bar shares at the opening`);
}
for (const [setupId, steps] of [
	['candy-build', stepsTo([0, 0, 0, 1, 1, 4])],
	['candy-build', stepsTo([1, 2, 3, 4, 5, 6])],
	['coins-heads', coinSteps([1, 1, 1, 1])],
	['coins-heads', coinSteps([2, 0, 1, 0])],
]) {
	let state = dist.initialState(setupId);
	let coveredStates = 0;
	const trailing = [{ type: 'check' }, { type: 'preset', name: 'All zero' }, { type: 'stage', stage: 'symbols' }, { type: 'step', id: setupId === 'coins-heads' ? 'HH' : '1', direction: -1 }];
	for (const action of [...steps, ...trailing]) {
		state = dist.reducer(state, action);
		assert.ok(dist.isCovered(state), `${setupId} stays covered without a match`);
		coveredStates += 1;
		// Check feedback may quote the card, so only the other announcements are held to the rule.
		const spoken = action.type === 'check' ? [] : [distSay.announcementFor(state, action)];
		for (const text of [...spoken, ...distSay.readoutLines(state), ...distSay.symbolLines(state)]) {
			assert.ok(!revealing.test(text), `${setupId} covered string reveals the grouping: ${text}`);
		}
		assert.deepEqual(distSay.tableRows(state), [], `${setupId}: no table while covered`);
		assert.deepEqual(distSay.chartLabels(state).shares, [], `${setupId}: no bar shares while covered`);
	}
	assert.ok(coveredStates > trailing.length);
}

// No sentence on any setup, preset or state uses the banned words. Built from parts so the pattern stays out of commit scans.
const bannedWords = new RegExp(['pro', 'mpt|swe', 'et'].join(''), 'i');
const outcomeIdsOf = (setup) => (setup.source === 'two-coins' ? ['HH', 'HT', 'TH', 'TT'] : ['1', '2', '3', '4', '5', '6']);
const everyAction = (setup) => [
	...outcomeIdsOf(setup).flatMap((id) => [{ type: 'step', id, direction: 1 }, { type: 'step', id, direction: -1 }]),
	...setup.presets.map((name) => ({ type: 'preset', name })),
	{ type: 'check' }, { type: 'show-answer' }, { type: 'check-goal' },
	...['pictures', 'numbers', 'symbols'].map((stage) => ({ type: 'stage', stage })),
	{ type: 'pencil', k: -3 }, { type: 'pencil', k: 6 }, { type: 'pencil', k: 18 }, { type: 'balance' },
	{ type: 'spread', on: true }, { type: 'spread', on: false }, { type: 'reset' },
];
const chartStrings = (labels) => [labels.axis, labels.pencil, labels.mu, labels.sigma, labels.ghost, ...labels.shares.map((share) => share.text), ...labels.arms.map((arm) => arm.text)];
const everyString = (state) => {
	const setup = dist.setupOf(state);
	return [
		distSay.statusLine(state), distSay.feedbackLine(state), distSay.goalLine(state), distSay.balanceLine(state),
		distSay.pencilLine(state), distSay.ghostLine(state), distSay.boardLabel(setup), distSay.coveredText(setup),
		distSay.formatPencil(setup, state.pencil), distSay.describePencil(setup, state.pencil),
		...distSay.readoutLines(state), ...distSay.symbolLines(state), ...distSay.meanLines(state), ...distSay.spreadLines(state),
		...distSay.tableRows(state).flatMap((row) => Object.values(row)), ...Object.values(distSay.tableHeaders(setup)),
		...outcomeIdsOf(setup).flatMap((id) => [distSay.rowText(state, id), distSay.stepperName(state, id, 1), distSay.stepperName(state, id, -1)]),
		...['below-range', 'above-range', 'locked', 'parked', 'not-editable'].map((kind) => distSay.refusalText(setup, { kind })),
		...Object.values(distSay.STAGE_LABELS), ...Object.values(distSay.CONTROL_LABELS),
		...['pictures', 'numbers', 'symbols'].flatMap((stage) => Object.values(distSay.stepperHeaders(setup, stage))),
		...chartStrings(distSay.chartLabels(state)),
	].filter((text) => text !== null);
};
let sweptStrings = 0;
for (const setupId of ['candy-build', 'coins-heads', 'candy-balance', 'candy-spread']) {
	const setup = distSetups.getSetup(setupId);
	const presetStates = setup.presets.map((name) =>
		distAt(setupId, distSetups.presetValues(setup, name), { activePreset: name, checked: true, revealed: true, spreadShown: true, pencil: 6, guess: setup.kind === 'balance' ? 6 : null, goal: setup.goalAfterCard ? 'open' : null }),
	);
	const starts = [dist.initialState(setupId), ...presetStates];
	if (setup.card) starts.push(distRun(setupId, { type: 'check' }, { type: 'check' }, { type: 'show-answer' }));
	for (const start of starts) {
		for (const action of everyAction(setup)) {
			const next = dist.reducer(start, action);
			for (const state of [next, dist.reducer(next, action)]) {
				if (setup.kind === 'goal') {
					const labels = distSay.chartLabels(state);
					assert.ok(labels.mu === null && labels.sigma === null, `${setupId}: no μ or σ before they are taught`);
				}
				for (const text of [...everyString(state), distSay.announcementFor(state, action)]) {
					assert.equal(typeof text, 'string');
					assert.ok(!bannedWords.test(text), `${setupId} after ${action.type}: ${text}`);
					sweptStrings += 1;
				}
			}
		}
	}
}
assert.ok(sweptStrings > 1000, `swept ${sweptStrings} strings`);

// ---- Shared guided pieces (guided/guided.ts and guided/announcer.ts, decision 0013) ----
const guided = await import('../src/components/react/guided/guided.ts');
const { createAnnouncer, REANNOUNCE_GAP_MS } = await import('../src/components/react/guided/announcer.ts');

// Check: a retry Check counts misses until it passes; a one-shot Check reveals on any answer.
const notChecked = { checked: false, failedChecks: 0 };
assert.equal(guided.CHECKS_BEFORE_ANSWER, 2);
assert.deepEqual(guided.recordCheck(notChecked, true, 'retry'), { checked: true, failedChecks: 0 });
assert.deepEqual(guided.recordCheck(notChecked, false, 'retry'), { checked: false, failedChecks: 1 });
assert.deepEqual(guided.recordCheck({ checked: false, failedChecks: 1 }, true, 'retry'), { checked: true, failedChecks: 1 });
assert.deepEqual(guided.recordCheck(notChecked, false, 'once'), { checked: true, failedChecks: 1 });
assert.deepEqual(guided.recordCheck(notChecked, true, 'once'), { checked: true, failedChecks: 0 });
// Checking again after a pass is a reducer bug, so it fails loudly instead of counting.
assert.throws(() => guided.recordCheck({ checked: true, failedChecks: 0 }, false, 'retry'), /already passed/);

// "Show the answer" is offered after two wrong Checks, and never once the answer is in.
assert.equal(guided.canShowAnswer({ checked: false, failedChecks: 1 }), false);
assert.equal(guided.canShowAnswer({ checked: false, failedChecks: 2 }), true);
assert.equal(guided.canShowAnswer({ checked: false, failedChecks: 3 }), true);
assert.equal(guided.canShowAnswer({ checked: true, failedChecks: 2 }), false);

// Stages: none without stages; a stage that would give the answer away waits while the answer is covered.
const symbolsWait = { stages: true, waitsForCheck: ['symbols'], covered: true };
assert.equal(guided.stageAllowed('numbers', symbolsWait), true);
assert.equal(guided.stageAllowed('symbols', symbolsWait), false);
assert.equal(guided.stageAllowed('symbols', { ...symbolsWait, covered: false }), true);
assert.equal(guided.stageAllowed('numbers', { ...symbolsWait, stages: false, covered: false }), false);

// The announcer empties the live region, then refills it a moment later, so a repeated message is spoken again.
const fakeClock = () => {
	let now = 0;
	let nextId = 1;
	const timers = new Map();
	return {
		setTimeout: (run, ms) => {
			timers.set(nextId, { run, at: now + ms });
			return nextId++;
		},
		clearTimeout: (id) => timers.delete(id),
		advance(ms) {
			const end = now + ms;
			for (;;) {
				const due = [...timers.entries()].filter(([, timer]) => timer.at <= end).sort((a, b) => a[1].at - b[1].at)[0];
				if (!due) break;
				timers.delete(due[0]);
				now = due[1].at;
				due[1].run();
			}
			now = end;
		},
		pending: () => timers.size,
	};
};
const announcerRun = () => {
	const clock = fakeClock();
	const shown = [];
	return { clock, shown, announcer: createAnnouncer((text) => shown.push(text), clock) };
};
{
	const { clock, shown, announcer } = announcerRun();
	announcer.announce('P(A) = 3/4.');
	clock.advance(0);
	assert.deepEqual(shown, ['']);
	clock.advance(REANNOUNCE_GAP_MS);
	assert.deepEqual(shown, ['', 'P(A) = 3/4.']);
	announcer.announce('P(A) = 3/4.');
	clock.advance(REANNOUNCE_GAP_MS);
	assert.deepEqual(shown, ['', 'P(A) = 3/4.', '', 'P(A) = 3/4.']);
}
{
	// A burst waits for its pause, and a newer message replaces one still waiting: only the last is spoken.
	const { clock, shown, announcer } = announcerRun();
	announcer.announce('Marked 1.', 600);
	clock.advance(300);
	announcer.announce('Marked 2.', 600);
	clock.advance(599);
	assert.deepEqual(shown, []);
	clock.advance(1 + REANNOUNCE_GAP_MS);
	assert.deepEqual(shown, ['', 'Marked 2.']);
}
{
	// A button pressed between emptying and refilling wins; the older text never appears.
	const { clock, shown, announcer } = announcerRun();
	announcer.announce('Old.');
	clock.advance(REANNOUNCE_GAP_MS / 2);
	announcer.announce('New.');
	clock.advance(REANNOUNCE_GAP_MS * 2);
	assert.deepEqual(shown, ['', '', 'New.']);
}
{
	// Unmounting cancels whatever is still waiting.
	const { clock, shown, announcer } = announcerRun();
	announcer.announce('Never said.', 600);
	announcer.cancel();
	assert.equal(clock.pending(), 0);
	clock.advance(1000);
	assert.deepEqual(shown, []);
}

// ---- Shared guided piece: the slider guard (guided/sliderGuard.ts, decision 0018) ----
// A slider's late commit speaks only if that slider was the last thing moved and the board still holds its value.
{
	const { createSliderGuard } = await import('../src/components/react/guided/sliderGuard.ts');
	const guard = createSliderGuard();
	assert.equal(guard.take('n', true), false, 'nothing moved yet');
	guard.moved('n');
	assert.equal(guard.take('n', false), false, 'the value has moved on since');
	assert.equal(guard.take('n', true), true, 'the last move, still held');
	assert.equal(guard.take('n', true), false, 'a commit speaks once');
	guard.moved('n');
	guard.moved('p');
	assert.equal(guard.take('n', true), false, 'another slider moved since');
	assert.equal(guard.take('p', true), true);
	guard.moved('p');
	guard.interrupt();
	assert.equal(guard.take('p', true), false, 'a button was pressed since');
	// The outcome board's pencil goes through the guard, not a hand-written flag.
	const outcomeBoard = readText('src/components/react/distributionBoard/OutcomeBoard.tsx');
	assert.ok(outcomeBoard.includes('useCommittedSlider') && !outcomeBoard.includes('pencilMoving'));
}

// ---- Shared guided piece: the "Table view" fold (guided/tableFold.ts and TableFold.tsx, decision 0017) ----
// One switch, named and worded the same on every board; each board writes only the body of its opening sentence.
const tableFold = await import('../src/components/react/guided/tableFold.ts');
assert.equal(tableFold.TABLE_FOLD_LABEL, 'Table view');
assert.equal(tableFold.TABLE_FOLD_SHOWN, 'Table shown under the switch.');
assert.equal(tableFold.TABLE_FOLD_HIDDEN, 'Table hidden.');
assert.equal(
	tableFold.tableFoldAnnouncement(true, 'It lists 3 bars, each with its faces and its chance.'),
	'Table shown under the switch. It lists 3 bars, each with its faces and its chance.',
);
assert.equal(tableFold.tableFoldAnnouncement(false, 'It lists 3 bars, each with its faces and its chance.'), 'Table hidden.');
// A bad body fails loudly, open or closed, and the message names it.
for (const open of [true, false]) {
	assert.throws(() => tableFold.tableFoldAnnouncement(open, ''), (error) => error.message === 'tableFoldAnnouncement: the body "" is empty.');
	assert.throws(() => tableFold.tableFoldAnnouncement(open, '   '), /the body " {3}" is empty/);
	assert.throws(() => tableFold.tableFoldAnnouncement(open, 'It lists 3 bars'), (error) => error.message === 'tableFoldAnnouncement: the body "It lists 3 bars" does not end with a period.');
	assert.throws(() => tableFold.tableFoldAnnouncement(open, 'Table shown under the switch. It lists 3 bars.'), /starts with "Table shown", which the fold already says/);
	assert.throws(() => tableFold.tableFoldAnnouncement(open, 'Table hidden.'), /starts with "Table hidden", which the fold already says/);
}
// Every board's switch, from any state it can reach: never a throw from a click, the open sentence starts with the
// shared opening, and closing says only "Table hidden.".
const assertTableFoldSays = (where, announce) => {
	const opened = announce(true);
	assert.ok(opened.startsWith(`${tableFold.TABLE_FOLD_SHOWN} `), `${where}: "${opened}"`);
	assert.equal(announce(false), tableFold.TABLE_FOLD_HIDDEN, where);
};
// Bayes: the body is tableSummary, unchanged.
{
	const bayesScenarios = await import('../src/components/react/bayesTheorem/scenarios.ts');
	const bayesTableText = await import('../src/components/react/bayesTheorem/table.ts');
	const medical = bayesScenarios.BAYES_SCENARIOS['medical-test'];
	assert.equal(
		tableFold.tableFoldAnnouncement(true, bayesTableText.tableSummary(medical.values, medical)),
		'Table shown under the switch. Out of 1,000 people, 108 are in B and 9 of those are in A.',
	);
	assert.ok(!('TABLE_LABELS' in bayesTableText), 'the Bayes board has its own switch words again');
	// Every scenario's body is a valid one, so no preset can throw from a click.
	for (const scenario of Object.values(bayesScenarios.BAYES_SCENARIOS)) {
		assert.ok(tableFold.tableFoldAnnouncement(true, bayesTableText.tableSummary(scenario.values, scenario)).startsWith(tableFold.TABLE_FOLD_SHOWN));
	}
}
// Text scans, like the color scans: the old name is gone, print wins the cascade, and no fold holds a control.
{
	const { readdirSync } = await import('node:fs');
	const path = await import('node:path');
	const filesUnder = (dir) => readdirSync(dir, { recursive: true, withFileTypes: true }).filter((entry) => entry.isFile()).map((entry) => path.join(entry.parentPath, entry.name).split(path.sep).join('/'));
	const oldName = ['Show as', 'table'].join(' ');
	for (const file of [...filesUnder('src/components/react'), ...filesUnder('src/content/docs')]) {
		assert.ok(!readText(file).includes(oldName), `${file} still names the switch "${oldName}"; it is "Table view" (decision 0017)`);
	}
	const css = readText('src/styles/components.css');
	const screenRule = css.search(/\.ms-board-table-fold\.is-folded\s*\{\s*display:\s*none;\s*\}/);
	const printRule = css.search(/@media print\s*\{\s*\.ms-board-table-fold\.is-folded\s*\{\s*display:\s*block;\s*\}/);
	assert.ok(screenRule >= 0, 'components.css folds .ms-board-table-fold.is-folded with display: none');
	assert.ok(printRule > screenRule, 'a later @media print block shows .ms-board-table-fold.is-folded, so print wins');
	// Every component a board wraps in <TableFold>, as a path under src/components/react/. A file joins in the commit
	// that wraps it, and must stay read-only: folding a control would hide a keyboard path.
	const TABLE_FOLD_CHILDREN = ['bayesTheorem/CountTable.tsx', 'descriptiveStats/StatsTables.tsx', 'distributionBoard/DistributionTable.tsx', 'distributionBoard/ValueTable.tsx', 'functionCurve/CurveTables.tsx', 'normalDistribution/ZTable.tsx', 'vectorBoard/CoordinateTable.tsx', 'vectorBoard/NormTable.tsx'];
	const CONTROL_TOKENS = ['<button', '<input', '<select', '<textarea', 'tabIndex', 'onFocus', 'onKeyDown', 'onClick'];
	const wrapped = new Set();
	for (const file of filesUnder('src/components/react').filter((name) => name.endsWith('.tsx'))) {
		const source = readText(file);
		// The opening tag may hold arrow functions (onToggle={(open) => ...}), so "=>" does not end it.
		for (const [, inner] of source.matchAll(/<TableFold\b(?:=>|[^>])*>([\s\S]*?)<\/TableFold>/g)) {
			// Nothing but one self-closing element between the tags; a prop holding JSX would leave "}>" here instead.
			const body = inner.trim();
			assert.match(body, /^<[A-Z]\w*\b[\s\S]*\/>$/, `${file}: a <TableFold> holds one self-closing table component and nothing else, found "${body}"`);
			const children = [...body.matchAll(/<([A-Z]\w*)\b/g)].map((match) => match[1]);
			assert.equal(children.length, 1, `${file}: a <TableFold> wraps exactly one table component, found ${children.join(', ')}`);
			const importLine = source.match(new RegExp(String.raw`import ${children[0]} from "(\.[^"]+)"`));
			assert.ok(importLine, `${file}: <TableFold> child ${children[0]} is not a default import from a relative path`);
			const resolved = path.posix.relative('src/components/react', path.posix.join(path.posix.dirname(file), importLine[1]));
			assert.ok(TABLE_FOLD_CHILDREN.includes(resolved), `${file}: <TableFold> child ${children[0]} (${resolved}) is not in TABLE_FOLD_CHILDREN`);
			wrapped.add(resolved);
		}
	}
	assert.deepEqual([...wrapped].sort(), [...TABLE_FOLD_CHILDREN].sort(), 'every listed table is folded by some board');
	for (const child of TABLE_FOLD_CHILDREN) {
		const source = readText(`src/components/react/${child}`);
		for (const token of CONTROL_TOKENS) assert.ok(!source.includes(token), `${child} is folded behind Table view but contains ${token}`);
	}
	// The shared piece is the only place the switch's name is written: TableFold.tsx shows TABLE_FOLD_LABEL, and no
	// board code outside guided/ spells the name as a string or JSX text (comments may still mention it).
	assert.ok(readText('src/components/react/guided/TableFold.tsx').includes('{TABLE_FOLD_LABEL}'));
	const withoutComments = (source) => source.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');
	const spelledName = new RegExp(String.raw`(['"\x60])${tableFold.TABLE_FOLD_LABEL}\1|>\s*${tableFold.TABLE_FOLD_LABEL}\s*<`);
	for (const file of filesUnder('src/components/react').filter((name) => /\.tsx?$/.test(name) && !name.startsWith('src/components/react/guided/'))) {
		assert.ok(!spelledName.test(withoutComments(readText(file))), `${file} writes "${tableFold.TABLE_FOLD_LABEL}" itself; use the shared TableFold`);
	}
}

// ---- DistributionBoard: Table view (decision 0017) ----
// The switch arrives with the chart: no table and no switch while a goal setup is covered, and a covered board never
// holds the switch on. Reset closes it; every other control leaves it alone.
{
	const DIST_SETUP_IDS = ['candy-build', 'coins-heads', 'candy-balance', 'candy-spread'];
	// A new outcome setup fails here until it joins the sweeps below.
	assert.deepEqual(DIST_SETUP_IDS, [...distSetups.OUTCOME_SETUP_IDS]);
	const revealed = (id) => distRun(id, { type: 'check' }, { type: 'check' }, { type: 'show-answer' });
	for (const id of ['candy-build', 'coins-heads']) {
		const covered = dist.initialState(id);
		assert.ok(dist.isCovered(covered), id);
		assert.deepEqual(distSay.tableRows(covered), [], `${id}: no table, so no fold, while covered`);
		assert.equal(dist.reducer(covered, { type: 'table', open: true }), covered, `${id}: the switch is ignored while covered`);
		assert.ok(distSay.tableRows(revealed(id)).length > 0, `${id}: the fold comes with the chart after Check`);
	}
	for (const id of DIST_SETUP_IDS) {
		const start = dist.isCovered(dist.initialState(id)) ? revealed(id) : dist.initialState(id);
		assert.equal(dist.initialState(id).tableOpen, false, id);
		const opened = dist.reducer(start, { type: 'table', open: true });
		assert.equal(opened.tableOpen, true, id);
		assert.equal(dist.reducer(opened, { type: 'table', open: false }).tableOpen, false, id);
		assert.equal(dist.reducer(opened, { type: 'reset' }).tableOpen, false, id);
		const keepers = [
			...distSetups.getSetup(id).presets.map((name) => ({ type: 'preset', name })),
			...['pictures', 'numbers', 'symbols'].map((stage) => ({ type: 'stage', stage })),
			{ type: 'check' }, { type: 'check-goal' }, { type: 'balance' }, { type: 'spread', on: true },
		];
		for (const action of keepers) assert.equal(dist.reducer(opened, action).tableOpen, true, `${id}: ${action.type} closed the table`);
	}
	// The bodies, word for word: "each" only in the plural.
	const body = (state) => distSay.tableFoldSentence(state);
	assert.equal(body(revealed('candy-build')), 'It lists 3 bars, each with its faces and its chance.');
	assert.equal(body(dist.reducer(revealed('candy-build'), { type: 'preset', name: 'All zero' })), 'It lists 1 bar, with its faces and its chance.');
	assert.equal(body(revealed('coins-heads')), 'It lists 3 bars, each with its outcomes and its chance.');
	assert.equal(body(dist.initialState('candy-balance')), 'It lists 6 bars, each with its faces and its chance.');
	assert.equal(body(distRun('candy-balance', { type: 'preset', name: 'One big prize' })), 'It lists 2 bars, each with its faces and its chance.');
	assert.equal(body(distRun('candy-balance', { type: 'preset', name: 'All win 1' })), 'It lists 1 bar, with its faces and its chance.');
	assert.equal(body(dist.initialState('candy-spread')), 'It lists 3 bars, each with its faces and its chance.');
	assert.equal(body(distRun('candy-spread', { type: 'preset', name: 'Steady' })), 'It lists 1 bar, with its faces and its chance.');
	assert.equal(
		distSay.announcementFor(dist.reducer(revealed('candy-build'), { type: 'table', open: true }), { type: 'table', open: true }),
		'Table shown under the switch. It lists 3 bars, each with its faces and its chance.',
	);
	assert.equal(distSay.announcementFor(revealed('candy-build'), { type: 'table', open: false }), 'Table hidden.');
	// No reachable state throws from the switch. Covered states are skipped because the reducer ignores the switch there
	// (asserted above), and the skip is counted so it can't swallow every state.
	let skipped = 0;
	let said = 0;
	for (const id of DIST_SETUP_IDS) {
		const setup = distSetups.getSetup(id);
		const bases = [dist.initialState(id), revealed(id), distRun(id, { type: 'check' })];
		const reached = bases.flatMap((base) => [
			base,
			...setup.presets.map((name) => dist.reducer(base, { type: 'preset', name })),
			...['pictures', 'numbers', 'symbols'].map((stage) => dist.reducer(base, { type: 'stage', stage })),
			dist.reducer(dist.reducer(base, { type: 'pencil', k: 1 }), { type: 'balance' }),
			dist.reducer(base, { type: 'spread', on: true }),
		]);
		for (const state of reached) {
			if (dist.isCovered(state)) {
				assert.equal(dist.reducer(state, { type: 'table', open: true }), state);
				skipped += 1;
				continue;
			}
			assertTableFoldSays(`DistributionBoard ${id}`, (open) => distSay.announcementFor(state, { type: 'table', open }));
			said += 1;
		}
	}
	assert.ok(skipped > 0 && said > skipped, `swept ${said} states, skipped ${skipped} covered ones`);
}

// ---- DistributionBoard family mode (decision 0018) ----
// Coin sequences for n ≤ 3 come from EventSpace's coin faces, in its order, and speak like its two-coin outcomes.
{
	const distSources = await import('../src/components/react/distributionBoard/sources.ts');
	assert.deepEqual(distSources.coinSequences(1).map((o) => [o.label, o.spoken, o.heads]), [['H', 'heads', 1], ['T', 'tails', 0]]);
	assert.deepEqual(
		distSources.coinSequences(2).map(({ id, label, spoken }) => ({ id, label, spoken })),
		SCENARIOS['two-coins'].outcomes.map(({ id, label, spoken }) => ({ id, label, spoken })),
	);
	const three = distSources.coinSequences(3);
	assert.deepEqual(three.map((o) => o.label), ['HHH', 'HHT', 'HTH', 'HTT', 'THH', 'THT', 'TTH', 'TTT']);
	assert.deepEqual(three.map((o) => o.heads), [3, 2, 2, 1, 2, 1, 1, 0]);
	assert.equal(three[1].spoken, 'first coin heads, second coin heads, third coin tails');
	assert.ok(three.every((o) => o.weight === 1));
	for (const bad of [0, 4, 1.5]) assert.throws(() => distSources.coinSequences(bad), /n must be a whole number from 1 to 3/);
}

// Family math: exact binomial weights, checked against weights this test builds itself in BigInt.
const fam = await import('../src/components/react/distributionBoard/families.ts');
const famSetups = await import('../src/components/react/distributionBoard/familySetups.ts');
const famState = await import('../src/components/react/distributionBoard/familyState.ts');
const famSay = await import('../src/components/react/distributionBoard/familyDescribe.ts');
const numberFormat = await import('../src/components/react/distributionBoard/numberFormat.ts');
const columnAxis = await import('../src/components/react/distributionBoard/columnAxis.ts');
const famRun = (setupId, ...actions) => actions.reduce(famState.familyReducer, famState.initialFamilyState(setupId));
// A slider burst (a drag, or key presses inside the keyboard commit delay) commits once, against the state before it.
const famBurst = (previous, ...trials) => {
	const state = trials.reduce((current, n) => famState.familyReducer(current, { type: 'n', n }), previous);
	return famSay.familyAnnouncement(previous, state, { type: 'n', n: trials.at(-1) });
};
const bigChoose = (n, k) => {
	let result = 1n;
	for (let step = 1n; step <= BigInt(k); step += 1n) result = (result * (BigInt(n - k) + step)) / step;
	return result;
};
{
	assert.equal(fam.chooseCount(10, 6), 210);
	assert.equal(fam.chooseCount(16, 8), 12870);
	assert.equal(fam.chooseCount(4, 0), 1);
	for (const [n, k] of [[3, 4], [3, -1], [17, 2], [2.5, 1]]) assert.throws(() => fam.chooseCount(n, k), /chooseCount: need whole numbers/);
	assert.throws(() => fam.binomial(0, 10), /n must be a whole number from 1 to 16/);
	assert.throws(() => fam.binomial(3, 20), /j must be a whole number from 1 to 19/);
	let states = 0;
	let roundedVariances = 0;
	let exactSigmas = 0;
	let lowest = Infinity;
	let highest = -Infinity;
	for (let n = 1; n <= 10; n += 1) {
		for (let j = 1; j <= 19; j += 1) {
			states += 1;
			const N = BigInt(n);
			const J = BigInt(j);
			const total = 20n ** N;
			const weights = Array.from({ length: n + 1 }, (_, k) => bigChoose(n, k) * J ** BigInt(k) * (20n - J) ** BigInt(n - k));
			const where = `n = ${n}, j = ${j}`;
			assert.equal(weights.reduce((a, b) => a + b), total, where);
			assert.equal(weights.reduce((sum, w, k) => sum + BigInt(k) * w, 0n), N * J * 20n ** (N - 1n), where);
			assert.equal(weights.reduce((sum, w, k) => sum + (20n * BigInt(k) - N * J) ** 2n * w, 0n), total * N * J * (20n - J), where);
			const d = fam.binomial(n, j);
			assert.equal(d.bars.length, n + 1, where);
			for (const bar of d.bars) {
				// p = w/20ⁿ, compared by cross-multiplying in BigInt.
				assert.equal(BigInt(bar.probability.numerator) * total, weights[bar.value] * BigInt(bar.probability.denominator), `${where}, k = ${bar.value}`);
				assert.ok(bar.probability.numerator <= bar.probability.denominator, `${where}: a column above 1`);
			}
			const largest = weights.reduce((a, b) => (b > a ? b : a));
			assert.deepEqual([...fam.tallestValues(n, j)], weights.flatMap((w, k) => (w === largest ? [k] : [])), `tallest at ${where}`);
			const { mean: mu, variance: v } = fam.binomialMoments(n, j);
			assert.deepEqual(mu, fraction(n * j, 20), where);
			assert.deepEqual(v, fraction(n * j * (20 - j), 400), where);
			const sigma = Math.sqrt(toNumber(v));
			lowest = Math.min(lowest, toNumber(mu) - sigma);
			highest = Math.max(highest, toNumber(mu) + sigma);
			assert.ok(famSetups.spreadFits(n, j, [0, 10]), `μ ± σ leaves the chart at ${where}`);
			if (!terminatesWithin(v, 3)) roundedVariances += 1;
			if (squareRoot(v).exact) exactSigmas += 1;
			// The generic summaries agree wherever they are safe: every n at p = 1/2, every p for n ≤ 3.
			if (j === 10 || n <= 3) {
				assert.deepEqual(mean(d), mu, where);
				assert.deepEqual(variance(d), v, where);
			}
			if (j === 10) {
				assert.deepEqual(d.bars.map((bar) => bar.weight), Array.from({ length: n + 1 }, (_, k) => fam.chooseCount(n, k)), where);
				assert.equal(d.totalWeight, 2 ** n, where);
				assert.ok(d.bars.every((bar) => compareFractions(bar.probability, fraction(1, 2)) <= 0), `${where}: a fair column above 1/2`);
			}
		}
	}
	assert.equal(states, 190);
	assert.equal(roundedVariances, 50, 'variances that take the "≈" form');
	assert.equal(exactSigmas, 19, 'states with an exact σ');
	assert.equal(lowest.toFixed(4), '-0.2373');
	assert.equal(highest.toFixed(4), '10.1892');
	assert.throws(() => variance(fam.binomial(10, 6)), /overflowed safe integers/, 'the generic variance overflows at n = 10, p = 0.3');
	assert.deepEqual(fam.binomial(10, 10).bars.slice(0, 6).map((bar) => formatFraction(bar.probability)), ['1/1024', '5/512', '45/1024', '15/128', '105/512', '63/256']);
	assert.deepEqual([...fam.tallestValues(9, 10)], [4, 5]);
	assert.deepEqual(
		[1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((n) => formatFraction(fam.binomial(n, 10).bars[fam.tallestValues(n, 10)[0]].probability)),
		['1/2', '1/2', '3/8', '3/8', '5/16', '5/16', '35/128', '35/128', '63/256', '63/256'],
	);
	assert.deepEqual(fam.binomial(1, 19).bars.map((bar) => formatFraction(bar.probability)), ['1/20', '19/20'], 'the tallest reachable column is 19/20');
	// Amounts through the shared amountText.
	const amounts = [[fraction(5, 1), '5'], [fraction(1, 2), '0.5'], [fraction(91, 40), '2.275'], [fraction(19, 400), '19/400 ≈ 0.05'], [fraction(9, 16), '9/16 ≈ 0.56'], [fraction(5, 3), '5/3 ≈ 1.67'], [fraction(13, 18), '13/18 ≈ 0.72'], [fraction(4, 3), '4/3 ≈ 1.33']];
	for (const [value, text] of amounts) assert.equal(amountText(value), text);
	// The verdicts' two claims: less than half of 1 in 2, and about 10 times 1 in 50.
	assert.equal(compareFractions(fraction(105, 512), fraction(1, 4)), -1);
	assert.deepEqual(divideFractions(fraction(105, 512), fraction(1, 50)), fraction(2625, 256));
}
// "under 0.01" and "under 0.0001": every nonzero chance below 1/200 (or 1/20,000), never "0.00".
{
	assert.equal(numberFormat.underThreshold(1, 200, 2), false);
	assert.equal(numberFormat.underThreshold(1, 201, 2), true);
	assert.equal(numberFormat.underThreshold(0, 201, 2), false);
	assert.equal(numberFormat.underThreshold(1, 20000, 4), false);
	assert.equal(numberFormat.underThreshold(1, 20001, 4), true);
	// 20¹⁰ × 20,000 passes 2⁵³; BigInt keeps the comparison exact.
	assert.equal(numberFormat.underThreshold(1, 20 ** 10, 4), true);
	assert.equal(numberFormat.underThreshold(512 * 10 ** 6, 20 ** 10, 4), false, 'exactly 1/20,000 is not under');
	assert.equal(numberFormat.underThreshold(512 * 10 ** 6 - 1, 20 ** 10, 4), true);
	assert.throws(() => numberFormat.underThreshold(-1, 4, 2), /underThreshold: need whole numbers/);
	assert.equal(numberFormat.chanceChain(1, 1024), '1/1024, under 0.01');
	assert.equal(numberFormat.chanceChain(210, 1024), '210/1024 = 105/512 ≈ 0.21');
	assert.equal(numberFormat.chanceChain(2, 4), '2/4 = 1/2 = 0.50');
	assert.equal(numberFormat.chanceChain(2, 1024), '2/1024 = 1/512, under 0.01');
	const chances = [[fraction(3, 4), '3/4 = 0.75'], [fraction(3, 8), '3/8 ≈ 0.38'], [fraction(1, 1), '1'], [fraction(1, 192), '1/192 ≈ 0.01'], [fraction(1, 1000), '1/1000, under 0.01']];
	for (const [value, text] of chances) assert.equal(numberFormat.fractionChance(value), text);
	assert.deepEqual(numberFormat.powerText('0.9', 9), { visible: '0.9⁹', spoken: '0.9 to the power 9' });
	assert.deepEqual(numberFormat.powerText('2', 10), { visible: '2¹⁰', spoken: '2 to the power 10' });
	assert.throws(() => numberFormat.powerText('2', 11), /exponent must be a whole number from 0 to 10/);
	// The outcome mode's chances are all at least 1/6, so the new rule can't change a shipped string.
	for (const id of ['candy-build', 'coins-heads', 'candy-balance', 'candy-spread']) {
		const state = distSetups.getSetup(id).card ? distRun(id, { type: 'check' }, { type: 'check' }, { type: 'show-answer' }) : dist.initialState(id);
		const d = dist.distributionNow(state);
		for (const bar of d.bars) assert.equal(numberFormat.chanceChain(bar.weight, d.totalWeight), numberFormat.fullChance(bar.weight, d.totalWeight), id);
	}
	// Every chance of every reachable spread state, in the table and in the read bar: never "0.00" or "0.0000".
	for (const { n, j } of famSetups.reachableStates(famSetups.getFamilySetup('binomial-spread'))) {
		const state = { ...famState.initialFamilyState('binomial-spread'), n, j, read: 0 };
		for (const row of famSay.tableOf(state).rows) assert.ok(row[1] !== '0.0000', `n = ${n}, j = ${j}`);
		for (let k = 0; k <= n; k += 1) assert.ok(!famSay.readLine({ ...state, read: k }).visible.endsWith(' 0.00.'), `n = ${n}, j = ${j}, k = ${k}`);
	}
}
// The spacing rule and the setups' validation.
{
	assert.equal(columnAxis.across(0, 0, 10), 100 / 22);
	assert.equal(columnAxis.across(10, 0, 10), 100 - 100 / 22);
	assert.equal(columnAxis.columnHeight(0.25, 0.5), 50);
	assert.throws(() => columnAxis.columnHeight(0.75, 0.5), /outside the scale/);
	columnAxis.fitsAt320(16, 'sixteen');
	// 16 columns (0.25 cm bins on a 4 cm ruler) is the most this week's setups need; one past the measured width throws.
	const tooMany = Math.floor(columnAxis.NARROWEST_CHART_PX / columnAxis.MIN_COLUMN_PX) + 1;
	assert.ok(tooMany > 16);
	assert.throws(() => columnAxis.fitsAt320(tooMany, 'too-many'), new RegExp(`setup "too-many" has ${tooMany} columns, more than fit at 320 px`));
	assert.equal(columnAxis.tickEvery(11), 2);
	assert.equal(columnAxis.tickEvery(4), 1);
	// components.css copies two of these numbers by hand; tie them to columnAxis so neither side drifts alone.
	// The CSS writes them in rem (decision 0025); 1rem is 16px at the base size, where columnAxis measures.
	const columnCss = readText('src/styles/components.css');
	const basePx = (match) => match && [match[0], Number(match[1]) * 16];
	const stub = basePx(columnCss.match(/--ms-cols-stub:\s*(\d+(?:\.\d+)?)rem;/));
	assert.ok(stub, 'components.css no longer sets --ms-cols-stub in rem');
	assert.equal(stub[1], columnAxis.MIN_VISIBLE_PX, 'the CSS column stub matches MIN_VISIBLE_PX');
	const gutter = basePx(columnCss.match(/--ms-cols-gutter:\s*(\d+(?:\.\d+)?)rem;/));
	const thinning = basePx(columnCss.match(/@container ms-cols \(max-width:\s*(\d+(?:\.\d+)?)rem\)/));
	assert.ok(gutter && thinning, 'components.css no longer sets --ms-cols-gutter or the tick-thinning container query in rem');
	// The query is sized for the family charts' axis: below it, their columns are narrower than MIN_LABELED_COLUMN_PX.
	const familyColumns = new Set(Object.values(famSetups.FAMILY_SETUPS).map(({ axis: [first, last] }) => last - first + 1));
	assert.equal(familyColumns.size, 1, 'the family setups share one axis width');
	const [columns] = familyColumns;
	assert.equal(thinning[1], gutter[1] + columns * columnAxis.MIN_LABELED_COLUMN_PX, 'the tick-thinning query is the gutter plus every family column at MIN_LABELED_COLUMN_PX');
	const base = famSetups.FAMILY_SETUPS['binomial-spread'];
	for (const id of ['coins-binomial', 'binomial-spread']) assert.equal(famSetups.getFamilySetup(id).id, id);
	const bad = [
		[{ ...base, nOpening: 11 }, /opens at n = 11/],
		[{ ...base, yMax: fraction(1, 2) }, /draws a column above its scale at n = 1, j = 1/],
		[{ ...base, axis: [1, 10] }, /draws μ ± σ off the chart at n = 1, j = 1/],
		[{ ...base, axis: [0, 17] }, /has 18 columns, more than fit at 320 px/],
		[{ ...base, presets: [...base.presets, { name: 'Five', n: 5, j: 10 }] }, /5 presets, more than 4/],
		[{ ...base, presets: [base.presets[0], { ...base.presets[0], name: 'Again' }] }, /two presets with the same n and p/],
		[{ ...base, presets: [{ name: 'Off', n: 11, j: 10 }] }, /preset "Off" outside its ranges/],
	];
	for (const [setup, message] of bad) assert.throws(() => famSetups.validateFamilySetup(setup), message);
	assert.equal(famSetups.spreadFits(5, 1, [0, 10]), true);
	assert.equal(famSetups.spreadFits(5, 1, [1, 10]), false);
}
// coins-binomial: every pinned sentence, word for word.
{
	const open = famState.initialFamilyState('coins-binomial');
	const at = (n, read, extra = {}) => ({ ...open, n, read, checked: true, guess: 'one-in-five', ...extra });
	const visible = (state) => famSay.readLine(state).visible;
	assert.deepEqual(famSay.statusLine(at(1, 0)), { visible: '1 fair coin. 2 equally likely sequences; X counts the heads.', spoken: '1 fair coin. 2 equally likely sequences; X counts the heads.' });
	assert.equal(famSay.statusLine(at(2, 0)).visible, '2 fair coins. 2² = 4 equally likely sequences; X counts the heads.');
	assert.equal(famSay.statusLine(open).visible, '3 fair coins. 2³ = 8 equally likely sequences; X counts the heads.');
	assert.deepEqual(famSay.statusLine(at(10, 6)), {
		visible: '10 fair coins. 2¹⁰ = 1,024 equally likely sequences; X counts the heads.',
		spoken: '10 fair coins. 2 to the power 10 = 1,024 equally likely sequences; X counts the heads.',
	});
	const items = famSay.sequenceItems(open);
	assert.equal(items.length, 8);
	assert.deepEqual(items[1], { visible: 'HHT: 2 heads', spoken: 'first coin heads, second coin heads, third coin tails: 2 heads' });
	assert.equal(items[3].visible, 'HTT: 1 head');
	assert.equal(items[7].visible, 'TTT: 0 heads');
	assert.deepEqual(famSay.sequenceItems(at(4, 2)), []);
	assert.deepEqual(famSay.readLine(open), {
		visible: '2 heads: HHT, HTH and THH. 3 of 8 sequences, so P(X = 2) = 3/8 ≈ 0.38.',
		spoken:
			'2 heads: first coin heads, second coin heads, third coin tails; first coin heads, second coin tails, third coin heads; and first coin tails, second coin heads, third coin heads. 3 of 8 sequences, so P(X = 2) = 3/8 ≈ 0.38.',
	});
	assert.equal(visible(at(3, 0)), '0 heads: TTT. 1 of 8 sequences, so P(X = 0) = 1/8 ≈ 0.13.');
	assert.equal(visible(at(2, 1)), '1 head: HT and TH. 2 of 4 sequences, so P(X = 1) = 2/4 = 1/2 = 0.50.');
	assert.equal(visible(at(1, 1)), '1 head: H. 1 of 2 sequences, so P(X = 1) = 1/2 = 0.50.');
	assert.equal(visible(at(4, 2)), '2 heads: C(4, 2) = 6 of 16 sequences, so P(X = 2) = 6/16 = 3/8 ≈ 0.38.');
	assert.equal(visible(at(10, 6)), '6 heads: C(10, 6) = 210 of 1,024 sequences, so P(X = 6) = 210/1024 = 105/512 ≈ 0.21.');
	assert.equal(visible(at(10, 5)), '5 heads: C(10, 5) = 252 of 1,024 sequences, so P(X = 5) = 252/1024 = 63/256 ≈ 0.25.');
	assert.equal(visible(at(10, 1)), '1 head: C(10, 1) = 10 of 1,024 sequences, so P(X = 1) = 10/1024 = 5/512 ≈ 0.01.');
	assert.equal(visible(at(10, 0)), '0 heads: C(10, 0) = 1 of 1,024 sequences, so P(X = 0) = 1/1024, under 0.01.');
	assert.equal(famSay.tallestLine(at(10, 6)), 'Tallest bar: 5 heads, P(X = 5) = 252/1024 = 63/256 ≈ 0.25.');
	assert.equal(famSay.tallestLine(at(9, 6)), 'Tallest bars: 4 and 5 heads, each P = 126/512 = 63/256 ≈ 0.25.');
	assert.equal(famSay.tallestLine(open), null, 'no tallest bar before Check, even uncovered at 3 coins');
	assert.equal(famSay.tallestLine({ ...open, guess: 'one-in-two' }), null, 'a pick is not a Check');
	assert.equal(famSay.tallestLine(at(3, 2)), 'Tallest bars: 1 and 2 heads, each P = 3/8 ≈ 0.38.');
	assert.equal(famSay.tallestLine(at(2, 1)), 'Tallest bar: 1 head, P(X = 1) = 2/4 = 1/2 = 0.50.');
	assert.equal(famSay.tallestLine(at(1, 1)), 'Tallest bars: 0 and 1 heads, each P = 1/2 = 0.50.');
	assert.equal(famSay.totalLine(open), 'The bars add up to 8/8 = 1.');
	assert.equal(famSay.totalLine(at(10, 6)), 'The bars add up to 1024/1024 = 1.');
	assert.equal(famSay.totalLine(at(1, 1)), 'The bars add up to 2/2 = 1.');
	assert.equal(famSay.readOutput(open), 'Reading the bar for 2 heads.');
	assert.equal(famSay.readOutput(at(1, 1)), 'Reading the bar for 1 head.');
	assert.equal(famSay.FAMILY_LABELS.covered, 'The chart for 4 or more coins appears once you lock in your guess.');
	assert.equal(famSay.FAMILY_BOARD_LABELS.guess, 'Fair coins and the number of heads. Set how many coins and read the bar for any number of heads. From 4 coins on, lock in your guess first.');
	assert.deepEqual(Object.values(famSay.GUESS_LABELS), ['About 1 time in 2', 'About 1 time in 5', 'About 1 time in 50']);
	assert.equal(famSay.FAMILY_LABELS.guess, 'Your guess for 6 heads in 10 flips');
	assert.equal(famSay.formatCoins(3), '3 coins');
	assert.equal(famSay.formatCoins(1), '1 coin');
	assert.equal(famSay.readButtonName(open, -1), 'Fewer heads to read');
	assert.equal(famSay.readButtonName(open, 1), 'More heads to read');
	// Refusals.
	assert.equal(famSay.refusalText(open, 'no-guess'), 'Pick a guess first.');
	assert.equal(famSay.refusalText(open, 'locked'), 'Lock in your guess first.');
	assert.equal(famSay.refusalText(open, 'read-below'), "Can't read fewer than 0 heads.");
	assert.equal(famSay.refusalText(at(10, 10), 'read-above'), "10 coins can't show more than 10 heads.");
	assert.equal(famSay.refusalText(at(1, 1), 'read-above'), "1 coin can't show more than 1 head.");
	// Check: the three verdicts, each setting n = 10 and read = 6, with "Yes" only for the right pick.
	const tail = 'C(10, 6) = 210 of the 1,024 equally likely sequences have exactly 6 heads, so P(X = 6) = 210/1024 = 105/512 ≈ 0.21.';
	const verdicts = {
		'one-in-five': `Yes, about 1 time in 5. ${tail}`,
		'one-in-two': `Not quite: it is less than half as often as that. ${tail}`,
		'one-in-fifty': `Not quite: it is about 10 times as often as that. ${tail}`,
	};
	for (const [guess, verdict] of Object.entries(verdicts)) {
		const before = famRun('coins-binomial', { type: 'guess', guess });
		const after = famState.familyReducer(before, { type: 'check' });
		assert.equal(famSay.verdictLine(after), verdict);
		assert.equal(famSay.familyAnnouncement(before, after, { type: 'check' }), '', 'the verdict takes focus and is read there, not twice');
		assert.ok(after.checked && after.n === 10 && after.read === 6 && !famState.isCovered(after), guess);
		assert.equal(verdict.startsWith('Yes'), guess === 'one-in-five');
		assert.equal(after.failedChecks, guess === 'one-in-five' ? 0 : 1);
	}
	assert.equal(famSay.guessLine(famRun('coins-binomial', { type: 'guess', guess: 'one-in-five' }, { type: 'check' })), 'Your guess: about 1 time in 5.');
	assert.equal(famSay.guessLine(famRun('coins-binomial', { type: 'guess', guess: 'one-in-five' })), null);
	// Announcements.
	const checked = famRun('coins-binomial', { type: 'guess', guess: 'one-in-five' }, { type: 'check' });
	const say = (previous, action) => famSay.familyAnnouncement(previous, famState.familyReducer(previous, action), action);
	assert.equal(say({ ...checked, read: 5 }, { type: 'n', n: 10 }), '10 coins. Reading the bar for 5 heads: the chance that X is 5 = 63 over 256, about 0.25.');
	assert.equal(say(checked, { type: 'n', n: 10 }), '10 coins. Reading the bar for 6 heads: the chance that X is 6 = 105 over 512, about 0.21.');
	assert.equal(say(checked, { type: 'n', n: 2 }), '2 coins. Reading the bar for 2 heads, the most 2 coins can show: the chance that X is 2 = 1 over 4 = 0.25.');
	// A read bar clamped inside a burst still says it moved, without claiming the most the final n can show.
	assert.equal(famBurst(checked, 3, 10), '10 coins. Now reading the bar for 3 heads: the chance that X is 3 = 15 over 128, about 0.12.');
	assert.equal(famBurst(checked, 2, 3), '3 coins. Now reading the bar for 2 heads: the chance that X is 2 = 3 over 8, about 0.38.');
	assert.equal(famBurst(checked, 3, 2), '2 coins. Reading the bar for 2 heads, the most 2 coins can show: the chance that X is 2 = 1 over 4 = 0.25.');
	assert.equal(say({ ...checked, read: 1 }, { type: 'n', n: 1 }), '1 coin. Reading the bar for 1 head: the chance that X is 1 = 1 over 2 = 0.50.');
	assert.equal(say({ ...checked, read: 0 }, { type: 'n', n: 10 }), '10 coins. Reading the bar for 0 heads: the chance that X is 0 = 1 over 1024, under 0.01.');
	assert.equal(say(open, { type: 'n', n: 4 }), '4 coins. The chart is covered until you lock in your guess.');
	assert.equal(say(checked, { type: 'preset', name: '1 coin' }), '1 coin. Reading the bar for 1 head, the most 1 coin can show: the chance that X is 1 = 1 over 2 = 0.50.');
	assert.equal(say(checked, { type: 'preset', name: '10 coins' }), '10 coins is already showing.');
	assert.equal(say(open, { type: 'preset', name: '3 coins' }), 'Lock in your guess first.', 'refused before Check, even the preset showing');
	assert.equal(say(open, { type: 'preset', name: '10 coins' }), 'Lock in your guess first.');
	assert.equal(say(open, { type: 'check' }), 'Pick a guess first.');
	assert.equal(say(open, { type: 'guess', guess: 'one-in-two' }), '', 'a radio pick says nothing beyond the native radio');
	assert.equal(say(open, { type: 'read', direction: 1 }), spokenMath(famSay.readLine({ ...open, read: 3 }).spoken));
	assert.equal(say({ ...open, read: 0 }, { type: 'read', direction: -1 }), "Can't read fewer than 0 heads.");
	assert.equal(say({ ...checked, read: 10 }, { type: 'read', direction: 1 }), "10 coins can't show more than 10 heads.");
	assert.equal(say(famRun('coins-binomial', { type: 'n', n: 5 }), { type: 'read', direction: 1 }), 'Lock in your guess first.');
	assert.equal(say(checked, { type: 'table', open: true }), 'Table shown under the switch. It lists the 11 numbers of heads 10 coins can show, each with its sequences and its chance.');
	assert.equal(say({ ...checked, n: 1, read: 1 }, { type: 'table', open: true }), 'Table shown under the switch. It lists the 2 numbers of heads 1 coin can show, each with its sequences and its chance.');
	assert.equal(say(checked, { type: 'table', open: false }), 'Table hidden.');
	assert.equal(say(checked, { type: 'reset' }), 'Board reset.');
	// The table.
	const openTable = famSay.tableOf(open);
	assert.equal(openTable.caption, 'Every bar as a table.');
	assert.deepEqual(openTable.headers, ['Heads', 'Sequences', 'P(X = k)']);
	assert.deepEqual(openTable.rows[2], ['2', 'HHT, HTH, THH', '3/8 ≈ 0.38']);
	const tenTable = famSay.tableOf(checked);
	assert.equal(tenTable.rows.length, 11);
	assert.deepEqual(tenTable.rows[6], ['6', '210 of 1,024', '210/1024 = 105/512 ≈ 0.21']);
	assert.deepEqual(tenTable.rows[0], ['0', '1 of 1,024', '1/1024, under 0.01']);
	assert.deepEqual(famSay.tableOf(famRun('coins-binomial', { type: 'n', n: 4 })).rows, [], 'no table while covered');
	assert.deepEqual(famSay.chartLabels(open), { axis: 'Number of heads', gridlines: [{ value: 0.25, label: '0.25', solid: false }, { value: 0.5, label: '0.5', solid: false }], mu: null, sigma: null, ghost: null });
}
// coins-binomial reducer rules.
{
	const open = famState.initialFamilyState('coins-binomial');
	assert.deepEqual(
		{ n: open.n, j: open.j, read: open.read, guess: open.guess, checked: open.checked, tableOpen: open.tableOpen },
		{ n: 3, j: 10, read: 2, guess: null, checked: false, tableOpen: false },
	);
	assert.equal(famState.activePreset(open).name, '3 coins', 'the opening shows "3 coins" as pressed');
	assert.equal(famRun('coins-binomial', { type: 'n', n: 1 }).read, 1, 'read clamps when n drops');
	const tabled = famRun('coins-binomial', { type: 'table', open: true });
	assert.equal(tabled.tableOpen, true);
	const covered = famState.familyReducer(tabled, { type: 'n', n: 6 });
	assert.ok(famState.isCovered(covered) && covered.tableOpen === false, 'n into the cover closes the table');
	assert.equal(famState.familyReducer(covered, { type: 'table', open: true }), covered, 'a covered board ignores the switch');
	assert.equal(famState.familyReducer(covered, { type: 'preset', name: '1 coin' }).refusal, 'locked');
	assert.equal(famState.familyReducer(covered, { type: 'read', direction: -1 }).refusal, 'locked');
	assert.equal(famState.familyReducer(covered, { type: 'read', direction: -1 }).read, 2);
	assert.equal(famState.familyReducer(open, { type: 'check' }).refusal, 'no-guess');
	assert.equal(famState.familyReducer(open, { type: 'check' }).checked, false);
	const checked = famRun('coins-binomial', { type: 'guess', guess: 'one-in-two' }, { type: 'table', open: true }, { type: 'check' });
	assert.ok(checked.checked && checked.tableOpen, 'Check keeps the table');
	assert.equal(famState.familyReducer(checked, { type: 'check' }), checked, 'Check runs once');
	assert.equal(famState.familyReducer(checked, { type: 'guess', guess: 'one-in-five' }), checked, 'the guess is locked in');
	const reset = famState.familyReducer(famState.familyReducer(checked, { type: 'preset', name: '1 coin' }), { type: 'reset' });
	assert.deepEqual(reset, open, 'Reset restores the opening, checked: false and the table folded');
	assert.throws(() => famState.familyReducer(open, { type: 'p', j: 5 }), /"p" belongs to spread setups/);
	assert.throws(() => famState.familyReducer(open, { type: 'spread', on: true }), /"spread" belongs to spread setups/);
	const spread = famState.initialFamilyState('binomial-spread');
	assert.throws(() => famState.familyReducer(spread, { type: 'guess', guess: 'one-in-two' }), /"guess" belongs to guess setups/);
	assert.throws(() => famState.familyReducer(spread, { type: 'check' }), /"check" belongs to guess setups/);
}
// coins-binomial no-spoiler walks. Control and preset labels are exempt: pressing them is the reader's choice.
{
	const keyOf = (state) => JSON.stringify(state);
	const outputs = (state) => {
		const table = famSay.tableOf(state);
		const chart = famSay.chartLabels(state);
		return [
			famSay.statusLine(state).visible,
			famSay.statusLine(state).spoken,
			...famSay.sequenceItems(state).flatMap((line) => [line.visible, line.spoken]),
			...famSay.readoutLines(state).flatMap((line) => [line.visible, line.spoken]),
			...table.rows.flat(),
			...(table.rows.length > 0 ? [table.caption, famSay.tableFoldSentence(state)] : []),
			chart.axis,
			...chart.gridlines.map((line) => line.label),
			famSay.guessLine(state) ?? '',
			famSay.verdictLine(state) ?? '',
		];
	};
	const setup = famSetups.getFamilySetup('coins-binomial');
	const actionsFor = (state, counts) => [
		...counts.map((n) => ({ type: 'n', n })),
		{ type: 'read', direction: 1 },
		{ type: 'read', direction: -1 },
		...setup.guess.options.map((guess) => ({ type: 'guess', guess })),
		{ type: 'table', open: true },
		{ type: 'table', open: false },
		...setup.presets.map(({ name }) => ({ type: 'preset', name })),
		...(state.guess === null ? [{ type: 'check' }] : []),
		{ type: 'reset' },
	];
	const walk = (starts, counts, keep) => {
		const seen = new Map(starts.map((state) => [keyOf(state), state]));
		const queue = [...seen.values()];
		const texts = [];
		while (queue.length > 0) {
			const state = queue.shift();
			texts.push(...outputs(state));
			for (const action of actionsFor(state, counts)) {
				const next = famState.familyReducer(state, action);
				assert.ok(!next.checked, 'no walk passes Check');
				if (!keep(next)) continue;
				texts.push(famSay.familyAnnouncement(state, next, action));
				if (!seen.has(keyOf(next))) {
					seen.set(keyOf(next), next);
					queue.push(next);
				}
			}
		}
		return { states: [...seen.values()], texts };
	};
	const opening = walk([famState.initialFamilyState('coins-binomial')], [1, 2, 3], () => true);
	for (const text of opening.texts) {
		for (const token of ['1,024', '1024', '210', '105/512', '63/256', '10 fair coins', 'Tallest']) assert.ok(!text.includes(token), `opening: "${text}" holds ${token}`);
	}
	const coveredStarts = opening.states.flatMap((state) => [4, 5, 6, 7, 8, 9, 10].map((n) => famState.familyReducer(state, { type: 'n', n })));
	const covered = walk(coveredStarts, [4, 5, 6, 7, 8, 9, 10], famState.isCovered);
	assert.ok(covered.states.every(famState.isCovered));
	for (const text of covered.texts) {
		for (const token of ['210', '105/512', '0.21', '252', '63/256', 'C(10, 6)', 'Tallest']) assert.ok(!text.includes(token), `covered: "${text}" holds ${token}`);
	}
	// A walk that stops early fails here. Opening: n 1..3 with read 0..n, guess null or one of 3, the table open or
	// not, and whichever refusal the last press could leave.
	assert.equal(opening.states.length, 210, 'the opening walk');
	// Covered: 7 values of n × read 0..3 (the pair is refused there) × 9 guess-and-refusal pairs (no guess: none,
	// locked or no-guess; a guess: none or locked), the table closed.
	assert.equal(covered.states.length, 7 * 4 * 9, 'the covered walk');
}
// binomial-spread: every pinned sentence.
{
	const open = famState.initialFamilyState('binomial-spread');
	const at = (n, j, extra = {}) => ({ ...open, n, j, read: Math.min(open.read, n), spreadShown: true, ...extra });
	const preset = (name) => famSetups.getFamilySetup('binomial-spread').presets.find((candidate) => candidate.name === name);
	const named = (name, extra = {}) => at(preset(name).n, preset(name).j, extra);
	assert.equal(famSay.FAMILY_BOARD_LABELS.spread, 'Trials with a chance of success you set, with the mean marked. Turn on the spread and switch presets to compare how far the number of successes spreads.');
	assert.deepEqual(
		{ n: open.n, j: open.j, read: open.read, spreadShown: open.spreadShown, tableOpen: open.tableOpen },
		{ n: 10, j: 10, read: 5, spreadShown: false, tableOpen: false },
	);
	assert.equal(famSay.statusLine(open).visible, '10 trials, each a success with chance 0.5.');
	assert.equal(famSay.statusLine(named('One flip')).visible, '1 trial, a success with chance 0.5.');
	assert.equal(famSay.meanLine(open), 'Mean: μ = np = 10 × 0.5 = 5 successes.');
	assert.equal(famSay.meanLine(named('Rare: 1 in 10')), 'Mean: μ = np = 10 × 0.1 = 1 success.');
	assert.equal(famSay.meanLine(named('One flip')), 'Mean: μ = np = 1 × 0.5 = 0.5 successes.');
	assert.equal(famSay.meanLine(at(10, 7)), 'Mean: μ = np = 10 × 0.35 = 3.5 successes.');
	assert.equal(famSay.spreadLine(open), null, 'σ waits for the switch');
	const spread = {
		'Fair coin': 'Variance: np(1 − p) = 10 × 0.5 × 0.5 = 2.5. Standard deviation: σ = √2.5 ≈ 1.58 successes.',
		'Right 9 in 10': 'Variance: np(1 − p) = 10 × 0.9 × 0.1 = 0.9. Standard deviation: σ = √0.9 ≈ 0.95 successes.',
		'Rare: 1 in 10': 'Variance: np(1 − p) = 10 × 0.1 × 0.9 = 0.9. Standard deviation: σ = √0.9 ≈ 0.95 successes.',
		'One flip': 'Variance: np(1 − p) = 1 × 0.5 × 0.5 = 0.25. Standard deviation: σ = √0.25 = 0.5 successes.',
	};
	for (const [name, line] of Object.entries(spread)) assert.equal(famSay.spreadLine(named(name)), line);
	assert.equal(famSay.spreadLine(at(4, 10)), 'Variance: np(1 − p) = 4 × 0.5 × 0.5 = 1. Standard deviation: σ = √1 = 1 success.');
	assert.equal(famSay.spreadLine(at(10, 7)), 'Variance: np(1 − p) = 10 × 0.35 × 0.65 = 2.275. Standard deviation: σ = √2.275 ≈ 1.51 successes.');
	assert.equal(famSay.spreadLine(at(1, 1)), 'Variance: np(1 − p) = 1 × 0.05 × 0.95 = 19/400 ≈ 0.05. Standard deviation: σ = √(19/400) ≈ 0.22 successes.');
	assert.equal(famSay.spreadLine(at(3, 5)), 'Variance: np(1 − p) = 3 × 0.25 × 0.75 = 9/16 ≈ 0.56. Standard deviation: σ = √(9/16) = 0.75 successes.');
	// Every spread sentence over the 190 states: "=" exactly when σ is exact.
	for (const { n, j } of famSetups.reachableStates(famSetups.getFamilySetup('binomial-spread'))) {
		const line = famSay.spreadLine(at(n, j));
		assert.equal(/σ = √\S+ = /.test(line), squareRoot(fam.binomialMoments(n, j).variance).exact, line);
	}
	// The ghost: Fair coin, then Right 9 in 10, then p slid to 0.85, then One flip.
	const fair = famRun('binomial-spread', { type: 'spread', on: true });
	const right = famState.familyReducer(fair, { type: 'preset', name: 'Right 9 in 10' });
	assert.equal(famSay.ghostLine(right), 'Before: σ ≈ 1.58 (Fair coin). Now: σ ≈ 0.95 (Right 9 in 10).');
	const slid = famState.familyReducer(right, { type: 'p', j: 17 });
	assert.equal(famSay.ghostLine(slid), 'Before: σ ≈ 1.58 (Fair coin). Now: σ ≈ 1.13 (n = 10, p = 0.85).');
	assert.equal(famSay.ghostLine(famState.familyReducer(slid, { type: 'preset', name: 'One flip' })), 'Before: σ ≈ 1.58 (Fair coin). Now: σ = 0.5 (One flip).', 'a preset from an unnamed state keeps the old ghost');
	assert.equal(famSay.ghostLine(famState.familyReducer(right, { type: 'p', j: 10 })), null, 'no ghost while it matches the preset showing');
	assert.equal(famState.familyReducer(famState.familyReducer(fair, { type: 'p', j: 12 }), { type: 'preset', name: 'Right 9 in 10' }).ghost, null, 'a slider move never makes a ghost');
	assert.equal(famState.familyReducer(famRun('binomial-spread'), { type: 'preset', name: 'Right 9 in 10' }).ghost, null, 'no ghost while the spread is hidden');
	assert.equal(famState.familyReducer(right, { type: 'spread', on: false }).ghost, null, 'turning the spread off clears it');
	assert.deepEqual(famSay.chartLabels(right), {
		axis: 'Number of successes',
		gridlines: [{ value: 0.25, label: '0.25', solid: false }, { value: 0.5, label: '0.5', solid: false }, { value: 0.75, label: '0.75', solid: false }],
		mu: 'μ = 9',
		sigma: 'σ ≈ 0.95',
		ghost: 'Before: σ ≈ 1.58',
	});
	assert.equal(famSay.chartLabels(open).mu, 'μ = 5');
	assert.equal(famSay.chartLabels(open).sigma, null);
	assert.equal(famSay.chartLabels(named('One flip')).sigma, 'σ = 0.5');
	// Tallest and read bar.
	assert.equal(famSay.tallestLine(open), 'Tallest bar: 5 successes, P(X = 5) ≈ 0.25.');
	assert.equal(famSay.tallestLine(named('Right 9 in 10')), 'Tallest bar: 9 successes, P(X = 9) ≈ 0.39.');
	assert.equal(famSay.tallestLine(named('Rare: 1 in 10')), 'Tallest bar: 1 success, P(X = 1) ≈ 0.39.');
	assert.equal(famSay.tallestLine(named('One flip')), 'Tallest bars: 0 and 1 successes, each P = 0.50.');
	assert.equal(famSay.tallestLine(at(9, 10)), 'Tallest bars: 4 and 5 successes, each P ≈ 0.25.');
	const read = (state, k) => famSay.readLine({ ...state, read: k });
	assert.equal(read(open, 5).visible, '5 successes: C(10, 5) × 0.5⁵ × 0.5⁵ ≈ 0.25.');
	assert.equal(read(open, 6).visible, '6 successes: C(10, 6) × 0.5⁶ × 0.5⁴ ≈ 0.21.');
	assert.deepEqual(read(named('Right 9 in 10'), 9), {
		visible: '9 successes: C(10, 9) × 0.9⁹ × 0.1¹ ≈ 0.39.',
		spoken: '9 successes: C(10, 9) × 0.9 to the power 9 × 0.1 to the power 1 ≈ 0.39.',
	});
	assert.equal(read(named('Right 9 in 10'), 0).visible, '0 successes: C(10, 0) × 0.9⁰ × 0.1¹⁰, under 0.01.');
	assert.equal(read(named('Right 9 in 10'), 5).visible, '5 successes: C(10, 5) × 0.9⁵ × 0.1⁵, under 0.01.');
	assert.equal(read(named('One flip'), 1).visible, '1 success: C(1, 1) × 0.5¹ × 0.5⁰ = 0.50.');
	assert.equal(famSay.readOutput(open), 'Reading the bar for 5 successes.');
	assert.equal(famSay.readButtonName(open, -1), 'Fewer successes to read');
	assert.equal(famSay.refusalText(open, 'read-below'), "Can't read fewer than 0 successes.");
	assert.equal(famSay.refusalText(open, 'read-above'), "10 trials can't show more than 10 successes.");
	assert.equal(famSay.refusalText(named('One flip'), 'read-above'), "1 trial can't show more than 1 success.");
	assert.equal(famSay.formatTrials(10), '10');
	assert.equal(famSay.describeTrials(1), '1 trial');
	assert.equal(famSay.formatChance(10), '0.50');
	assert.equal(famSay.describeChance(10), 'chance of success 0.50');
	// Announcements.
	const say = (previous, action) => famSay.familyAnnouncement(previous, famState.familyReducer(previous, action), action);
	assert.equal(say(open, { type: 'p', j: 7 }), '10 trials, each a success with chance 0.35. Mean: mu = n p = 10 times 0.35 = 3.5 successes.');
	assert.equal(
		say(fair, { type: 'n', n: 1 }),
		'1 trial, a success with chance 0.5. Mean: mu = n p = 1 times 0.5 = 0.5 successes. Variance: n p times 1 minus p = 1 times 0.5 times 0.5 = 0.25. Standard deviation: sigma = the square root of 0.25 = 0.5 successes. Now reading the bar for 1 success, the most 1 trial can show.',
	);
	assert.equal(famBurst(open, 3, 10), '10 trials, each a success with chance 0.5. Mean: mu = n p = 10 times 0.5 = 5 successes. Now reading the bar for 3 successes.');
	assert.equal(famBurst(open, 2, 3), '3 trials, each a success with chance 0.5. Mean: mu = n p = 3 times 0.5 = 1.5 successes. Now reading the bar for 2 successes.');
	assert.equal(famBurst(open, 3, 2), '2 trials, each a success with chance 0.5. Mean: mu = n p = 2 times 0.5 = 1 success. Now reading the bar for 2 successes, the most 2 trials can show.');
	assert.equal(say(fair, { type: 'preset', name: 'Right 9 in 10' }), 'Right 9 in 10. Mean: mu = n p = 10 times 0.9 = 9 successes. Before: sigma ≈ 1.58 (Fair coin). Now: sigma ≈ 0.95 (Right 9 in 10).');
	assert.equal(say(open, { type: 'preset', name: 'Right 9 in 10' }), 'Right 9 in 10. Mean: mu = n p = 10 times 0.9 = 9 successes.');
	assert.equal(
		say(famState.familyReducer(fair, { type: 'p', j: 12 }), { type: 'preset', name: 'Fair coin' }),
		'Fair coin. Mean: mu = n p = 10 times 0.5 = 5 successes. Variance: n p times 1 minus p = 10 times 0.5 times 0.5 = 2.5. Standard deviation: sigma = the square root of 2.5 ≈ 1.58 successes.',
	);
	assert.equal(say(open, { type: 'preset', name: 'Fair coin' }), 'Fair coin is already showing.');
	assert.equal(say(open, { type: 'spread', on: true }), spokenMath(spread['Fair coin']));
	assert.equal(say(fair, { type: 'spread', on: false }), 'Spread hidden.');
	assert.equal(say(open, { type: 'read', direction: 1 }), spokenMath(read(open, 6).spoken));
	assert.equal(say(open, { type: 'table', open: true }), 'Table shown under the switch. It lists the 11 numbers of successes 10 trials can show, each with its chance.');
	assert.equal(say(named('One flip', { read: 1 }), { type: 'table', open: true }), 'Table shown under the switch. It lists the 2 numbers of successes 1 trial can show, each with its chance.');
	assert.equal(say(open, { type: 'reset' }), 'Board reset.');
	// The table, four places.
	const table = famSay.tableOf(open);
	assert.equal(table.caption, 'Every bar for n = 10 and p = 0.5, chances to 4 decimal places.');
	assert.deepEqual(table.headers, ['Successes', 'P(X = k)']);
	assert.deepEqual(famSay.tableOf(at(10, 6)).rows.map((row) => row[1]), ['0.0282', '0.1211', '0.2335', '0.2668', '0.2001', '0.1029', '0.0368', '0.0090', '0.0014', '0.0001', 'under 0.0001']);
	assert.deepEqual(famSay.tableOf(named('Right 9 in 10')).rows.map((row) => row[1]), ['under 0.0001', 'under 0.0001', 'under 0.0001', 'under 0.0001', '0.0001', '0.0015', '0.0112', '0.0574', '0.1937', '0.3874', '0.3487']);
	assert.deepEqual(famSay.tableOf(named('One flip')).rows, [['0', '0.5000'], ['1', '0.5000']]);
	// No spread before the switch: the opening and states reached without it say nothing of σ.
	const quiet = [open, famState.familyReducer(open, { type: 'p', j: 3 }), famState.familyReducer(open, { type: 'n', n: 4 }), famState.familyReducer(open, { type: 'preset', name: 'One flip' }), famState.familyReducer(open, { type: 'table', open: true })];
	for (const state of quiet) {
		const chart = famSay.chartLabels(state);
		const texts = [famSay.statusLine(state).visible, ...famSay.readoutLines(state).flatMap((line) => [line.visible, line.spoken]), chart.sigma ?? '', chart.ghost ?? ''];
		for (const text of texts) for (const token of ['σ', 'Variance', '√']) assert.ok(!text.includes(token), `before the switch: "${text}"`);
	}
	for (const text of [...famSay.readoutLines(open).map((line) => line.visible), famSay.statusLine(open).visible]) assert.ok(!text.includes('2.5'), text);
}
// One island, one mode per setup: every id belongs to exactly one registry.
{
	const boardSetups = await import('../src/components/react/distributionBoard/boardSetups.ts');
	assert.equal(boardSetups.boardModeOf('candy-spread'), 'outcomes');
	assert.equal(boardSetups.boardModeOf('coins-binomial'), 'family');
	assert.equal(boardSetups.boardModeOf('binomial-spread'), 'family');
	assert.equal(boardSetups.boardModeOf('sand-pour'), 'density');
	assert.equal(boardSetups.boardModeOf('sand-interval'), 'density');
	assert.throws(() => boardSetups.boardModeOf('toString'), /unknown setup "toString". Known setups: candy-build, .*coins-binomial, binomial-spread/);
	assert.equal(new Set(boardSetups.allBoardSetupIds()).size, boardSetups.allBoardSetupIds().length);
}
// The family chart: 11 value columns on 0..10, the read column the one ochre column, every second tick thin.
{
	const { familyChart } = await import('../src/components/react/distributionBoard/familyChart.ts');
	const opening = familyChart(famState.initialFamilyState('coins-binomial'));
	assert.equal(opening.columns.length, 11);
	assert.deepEqual(opening.columns.filter((column) => column.look).map((column) => column.key), ['2']);
	assert.deepEqual(opening.columns.filter((column) => column.nonzero).map((column) => column.key), ['0', '1', '2', '3'], 'values above n draw nothing');
	assert.equal(opening.columns[1].height, 75, '3/8 on a 0..1/2 scale');
	assert.equal(opening.columns[0].left, 0);
	assert.equal(opening.columns[10].left + opening.columns[10].width, 100);
	assert.deepEqual(opening.ticks.filter((tick) => !tick.thin).map((tick) => tick.label), ['0', '2', '4', '6', '8', '10']);
	assert.deepEqual(opening.gridlines, [{ y: 50, label: '0.25', solid: false }, { y: 100, label: '0.5', solid: false }]);
	assert.deepEqual(opening.marks, { mu: null, sigma: null, ghost: null }, 'no pink or blue on the coin board');
	assert.equal(opening.unit, 'Number of heads');
	const right = familyChart(famRun('binomial-spread', { type: 'spread', on: true }, { type: 'preset', name: 'Right 9 in 10' }));
	assert.equal(right.marks.mu.x, columnAxis.across(9, 0, 10));
	assert.equal(right.marks.mu.label, 'μ = 9');
	assert.ok(right.marks.sigma.from > 0 && right.marks.sigma.to < 100 && right.marks.ghost.label === 'Before: σ ≈ 1.58');
	// A tiny chance still draws: nonzero with a height the CSS lifts to the 2 px stub.
	const tiny = right.columns.find((column) => column.key === '0');
	assert.ok(tiny.nonzero && tiny.height > 0 && tiny.height < 0.01);
}
// Shared scans over every family string: no banned word, no British form, no old switch name, short table tokens.
{
	const british = /centre|colour|metre|normalis/i;
	const oldName = ['Show as', 'table'].join(' ');
	const states = [
		...[1, 2, 3, 4, 10].map((n) => ({ ...famState.initialFamilyState('coins-binomial'), n, read: Math.min(2, n), checked: true, guess: 'one-in-two' })),
		...famSetups.reachableStates(famSetups.getFamilySetup('binomial-spread')).map(({ n, j }) => ({ ...famState.initialFamilyState('binomial-spread'), n, j, read: Math.min(5, n), spreadShown: true })),
	];
	const labels = [...Object.values(famSay.FAMILY_LABELS), ...Object.values(famSay.GUESS_LABELS), ...Object.values(famSay.FAMILY_BOARD_LABELS)];
	for (const state of states) {
		const table = famSay.tableOf(state);
		const texts = [
			famSay.statusLine(state).visible,
			...famSay.readoutLines(state).flatMap((line) => [line.visible, line.spoken]),
			...famSay.sequenceItems(state).map((line) => line.spoken),
			table.caption,
			famSay.tableFoldSentence(state),
			famSay.verdictLine(state) ?? '',
			...labels,
		];
		for (const text of texts) assert.ok(!bannedWords.test(text) && !british.test(text) && !text.includes(oldName) && !text.includes('—'), text);
		for (const cell of table.rows.flat()) for (const token of cell.split(' ')) assert.ok(token.length <= 14, `table token "${token}"`);
	}
}

// ---- DistributionBoard density mode (decision 0018) ----
// Numbers land with the module: areas, bins, means and variances are exact Fractions, asserted here. The sentences
// the probability density page quotes are pinned word for word; the rest are checked for their numbers and their
// no-spoiler words.
const dens = await import('../src/components/react/distributionBoard/density.ts');
const densSetups = await import('../src/components/react/distributionBoard/densitySetups.ts');
const densState = await import('../src/components/react/distributionBoard/densityState.ts');
const densSay = await import('../src/components/react/distributionBoard/densityDescribe.ts');
const { densityChart } = await import('../src/components/react/distributionBoard/densityChart.ts');
const densRun = (setupId, ...actions) => actions.reduce(densState.densityReducer, densState.initialDensityState(setupId));
const fractions = (values) => values.map((value) => formatFraction(value));
{
	const shapes = densSetups.SHAPES;
	const q = (quarters) => fraction(quarters, 4);
	const shares = (id, width) => fractions(dens.bins(shapes[id].shape, width).map((bin) => bin.share));
	// Every shape: area 1, its bins at 1, 0.5 and 0.25 cm, μ and σ².
	const expected = {
		even: { mean: '2', variance: '4/3', 1: Array(4).fill('1/4'), 2: Array(8).fill('1/8'), 4: Array(16).fill('1/16') },
		heap: {
			mean: '2',
			variance: '2/3',
			1: ['1/8', '3/8', '3/8', '1/8'],
			2: ['1/32', '3/32', '5/32', '7/32', '7/32', '5/32', '3/32', '1/32'],
			4: [1, 3, 5, 7, 9, 11, 13, 15, 15, 13, 11, 9, 7, 5, 3, 1].map((k) => `${k}/128`),
		},
		narrow: { mean: '1/4', variance: '1/48', 1: ['1', '0', '0', '0'], 2: ['1', ...Array(7).fill('0')], 4: ['1/2', '1/2', ...Array(14).fill('0')] },
		lopsided: {
			mean: '5/3',
			variance: '13/18',
			1: ['1/4', '5/12', '1/4', '1/12'],
			2: ['1/16', '3/16', '11/48', '3/16', '7/48', '5/48', '1/16', '1/48'],
			4: ['1/64', '3/64', '5/64', '7/64', '23/192', '7/64', '19/192', '17/192', '5/64', '13/192', '11/192', '3/64', '7/192', '5/192', '1/64', '1/192'],
		},
	};
	for (const [id, want] of Object.entries(expected)) {
		const { shape } = shapes[id];
		assert.deepEqual(dens.cdf(shape, fraction(4, 1)), fraction(1, 1), `${id}: area 1`);
		assert.equal(formatFraction(dens.meanOf(shape)), want.mean, `${id}: μ`);
		assert.equal(formatFraction(dens.varianceOf(shape)), want.variance, `${id}: σ²`);
		for (const perCm of [1, 2, 4]) {
			assert.deepEqual(shares(id, fraction(1, perCm)), want[perCm], `${id} at ${perCm} bars per cm`);
			for (const bin of dens.bins(shape, fraction(1, perCm))) assert.deepEqual(bin.height, divideFractions(bin.share, fraction(1, perCm)), 'height = share ÷ width');
		}
		const continuous = dens.asContinuousShape(shape);
		assert.deepEqual(continuous.mean(), { exact: true, value: dens.meanOf(shape) });
		assert.deepEqual(continuous.variance(), { exact: true, value: dens.varianceOf(shape) });
	}
	// The heap's tallest bar, 1/2 − width/8, closing in on the curve's 1/2 per cm at 2 cm; its running total.
	assert.deepEqual([2, 1, fraction(1, 2), fraction(1, 4)].map((width) => {
		const w = typeof width === 'number' ? fraction(width, 1) : width;
		return formatFraction(dens.bins(shapes.heap.shape, w).reduce((top, bin) => (compareFractions(bin.height, top.height) > 0 ? bin : top)).height);
	}), ['1/4', '3/8', '7/16', '15/32']);
	assert.deepEqual(fractions([1, 2, 3, 4].map((x) => dens.cdf(shapes.heap.shape, fraction(x, 1)))), ['1/8', '1/2', '7/8', '1']);
	// Every pinned stretch.
	const stretch = (id, a, b) => formatFraction(dens.areaBetween(shapes[id].shape, q(a), q(b)));
	assert.equal(stretch('even', 4, 8), '1/4');
	assert.equal(stretch('lopsided', 0, 4), '1/4');
	assert.equal(stretch('lopsided', 4, 16), '3/4');
	assert.equal(stretch('lopsided', 4, 8), '5/12');
	assert.equal(stretch('heap', 4, 12), '3/4');
	assert.equal(stretch('heap', 8, 12), '3/8');
	assert.equal(stretch('heap', 7, 8), '15/128');
	assert.equal(stretch('heap', 0, 16), '1');
	assert.throws(() => dens.areaBetween(shapes.heap.shape, q(8), q(4)), /runs backward/);
	// The smallest nonzero quarter-centimeter stretch is 1/192, so "under 0.01" can't arise on these shapes.
	let smallest = fraction(1, 1);
	for (const id of ['even', 'heap', 'lopsided']) {
		for (let a = 0; a < 16; a += 1) {
			const share = dens.areaBetween(shapes[id].shape, q(a), q(a + 1));
			if (share.numerator > 0 && compareFractions(share, smallest) < 0) smallest = share;
		}
	}
	assert.equal(formatFraction(smallest), '1/192');
	assert.equal(numberFormat.underThreshold(1, 192, 2), false);
	// Heights at the jumps and the points the page reads, always exact.
	const height = (id, x) => formatFraction(dens.heightAt(shapes[id].shape, x));
	assert.equal(height('even', fraction(0, 1)), '1/4');
	assert.equal(height('even', fraction(4, 1)), '1/4', "Even sand's closed end at 4 cm");
	assert.equal(height('narrow', fraction(0, 1)), '2');
	assert.equal(height('narrow', fraction(1, 2)), '2');
	assert.equal(height('narrow', fraction(3, 4)), '0');
	assert.equal(height('heap', fraction(0, 1)), '0');
	for (const [id, x, want] of [['lopsided', 1, '1/2'], ['heap', 2, '1/2'], ['even', 3, '1/4'], ['even', 4, '1/4']]) {
		assert.deepEqual(dens.asContinuousShape(shapes[id].shape).heightAt(fraction(x, 1)), { exact: true, value: dens.heightAt(shapes[id].shape, fraction(x, 1)) });
		assert.equal(height(id, fraction(x, 1)), want);
	}
	// validateShape refuses a shape that holds 3/4, dips below 0 or leaves the grid.
	const knot = (x, h) => ({ x, height: h });
	assert.throws(() => dens.validateShape('short', { ends: 'closed-block', knots: [knot(fraction(0, 1), fraction(1, 4)), knot(fraction(3, 1), fraction(1, 4))] }), /holds area 3\/4, not 1/);
	assert.throws(() => dens.validateShape('dip', { ends: 'zero', knots: [knot(fraction(0, 1), fraction(0, 1)), knot(fraction(1, 1), fraction(-1, 2)), knot(fraction(4, 1), fraction(0, 1))] }), /negative height/);
	assert.throws(() => dens.validateShape('off', { ends: 'zero', knots: [knot(fraction(0, 1), fraction(0, 1)), knot(fraction(1, 3), fraction(1, 2)), knot(fraction(4, 1), fraction(0, 1))] }), /off the quarter-centimeter grid/);
	for (const { name, shape } of Object.values(shapes)) assert.equal(dens.validateShape(name, shape), shape);
	// The drawn outline: a block drops to 0 at its ends and the baseline runs out to 4 cm; a heap keeps its knots.
	const outline = (id) => dens.curvePoints(shapes[id].shape).map((point) => [formatFraction(point.x), formatFraction(point.height)]);
	assert.deepEqual(outline('narrow'), [['0', '0'], ['0', '2'], ['1/2', '2'], ['1/2', '0'], ['4', '0']]);
	assert.deepEqual(outline('heap'), [['0', '0'], ['2', '1/2'], ['4', '0']]);
	assert.deepEqual(outline('even'), [['0', '0'], ['0', '1/4'], ['4', '1/4'], ['4', '0']]);
	// One x mapping for the whole mode.
	assert.equal(dens.rulerPercent(q(7)), 43.75);
	assert.equal(dens.rulerPercent(q(8)), 50);
	const bars = densityChart(densRun('sand-pour', { type: 'preset', name: 'Sand heap' }, { type: 'bin-width', binsPerCm: 4 }));
	const bin = bars.columns.find((column) => column.key === '1.75');
	assert.deepEqual([bin.left, bin.left + bin.width], [43.75, 50]);
	assert.equal(bars.columns.length, 16);
	assert.equal(bars.curve, null);
	const lop = densRun('sand-interval', { type: 'preset', name: 'Lopsided heap' }, { type: 'spread', on: true });
	const lopChart = densityChart(lop);
	assert.equal(lopChart.marks.mu.x, dens.rulerPercent(fraction(5, 3)), 'μ = 5/3 sits at the same percent as the bins use');
	assert.ok(lopChart.marks.sigma.from > 0 && lopChart.marks.sigma.to < 100, 'μ ± σ stays on the ruler');
	assert.deepEqual([lopChart.shaded.from, lopChart.shaded.to], [25, 50]);
	assert.deepEqual(lopChart.shaded.outline.map((point) => point.x), [25, 25, 50, 50]);
	assert.equal(lopChart.curve.length, 3);
	assert.deepEqual(densityChart(densRun('sand-pour')).ticks.filter((tick) => tick.label).map((tick) => tick.label), ['0', '1', '2', '3', '4']);
	assert.equal(densityChart(densRun('sand-pour')).ticks.length, 17, 'quarter ticks, unlabeled');
	// Bare gridline labels: the unit sits once in "Height (per cm)" above the plot, since "1/4 per cm" doesn't fit the
	// 28 px gutter at 320 px.
	assert.deepEqual(densityChart(densRun('sand-pour')).gridlines.map((line) => line.label), ['1']);
	assert.deepEqual(densityChart(densRun('sand-interval')).gridlines.map((line) => line.label), ['1/4', '1/2']);
	assert.equal(densityChart(densRun('sand-interval')).heightUnit, 'Height (per cm)');
	// The setups' validation.
	const pour = densSetups.DENSITY_SETUPS['sand-pour'];
	for (const id of ['sand-pour', 'sand-interval']) assert.equal(densSetups.getDensitySetup(id).id, id);
	// The ids DistributionBoard picks a mode by match the lazy registries, in order.
	const setupIds = await import('../src/components/react/distributionBoard/setupIds.ts');
	assert.deepEqual(Object.keys(famSetups.FAMILY_SETUPS), [...setupIds.FAMILY_SETUP_IDS]);
	assert.deepEqual(Object.keys(densSetups.DENSITY_SETUPS), [...setupIds.DENSITY_SETUP_IDS]);
	assert.throws(() => densSetups.validateDensitySetup({ ...pour, shapes: ['even', 'lopsided'] }), /lists "lopsided", which a later board asks about/);
	assert.throws(() => densSetups.validateDensitySetup({ ...pour, shapes: ['even', 'heap', 'narrow', 'lopsided', 'even'] }), /5 presets, more than 4/);
	assert.throws(() => densSetups.validateDensitySetup({ ...pour, yMax: fraction(1, 1) }), /"Narrow sand" above its scale/);
	assert.throws(() => densSetups.validateDensitySetup({ ...pour, openingInterval: [2.5, 8] }), /interval off the quarter grid/);
	assert.throws(() => densSetups.validateDensitySetup({ ...pour, binWidths: [8] }), /32 columns, more than fit at 320 px/);
}
// The push rule: From and To keep their 0..4 cm range, and one pushes the other along.
{
	const open = densState.initialDensityState('sand-interval');
	assert.deepEqual([open.from, open.to, open.shape, open.stage, open.spreadShown, open.tableOpen], [4, 8, 'even', 'curve', false, false]);
	const pushed = densState.densityReducer(open, { type: 'from', quarters: 12 });
	assert.deepEqual([pushed.from, pushed.to], [12, 12]);
	assert.equal(densSay.densityAnnouncement(open, pushed, { type: 'from', quarters: 12 }).startsWith('To moved along to 3 cm. '), true);
	const back = densState.densityReducer(open, { type: 'to', quarters: 2 });
	assert.deepEqual([back.from, back.to], [2, 2]);
	assert.equal(densSay.densityAnnouncement(open, back, { type: 'to', quarters: 2 }).startsWith('From moved back to 0.5 cm. '), true);
	const plain = densState.densityReducer(open, { type: 'to', quarters: 16 });
	assert.deepEqual([plain.from, plain.to], [4, 16]);
	assert.ok(!densSay.densityAnnouncement(open, plain, { type: 'to', quarters: 16 }).includes('moved'));
	assert.deepEqual([densState.densityReducer(open, { type: 'to', quarters: 20 }).to, densState.densityReducer(open, { type: 'from', quarters: -3 }).from], [16, 0]);
	// A preset keeps the stretch, view, bar width and table.
	const kept = densRun('sand-interval', { type: 'table', open: true }, { type: 'to', quarters: 12 }, { type: 'preset', name: 'Sand heap' });
	assert.deepEqual([kept.shape, kept.from, kept.to, kept.tableOpen], ['heap', 4, 12, true]);
	const pourKept = densRun('sand-pour', { type: 'stage', stage: 'curve' }, { type: 'bin-width', binsPerCm: 4 }, { type: 'preset', name: 'Narrow sand' });
	assert.deepEqual([pourKept.stage, pourKept.binsPerCm], ['curve', 4]);
	assert.deepEqual(densRun('sand-interval', { type: 'spread', on: true }, { type: 'table', open: true }, { type: 'reset' }), open);
	assert.throws(() => densState.densityReducer(densState.initialDensityState('sand-pour'), { type: 'from', quarters: 1 }), /needs a setup with an interval/);
	assert.throws(() => densState.densityReducer(densState.initialDensityState('sand-pour'), { type: 'spread', on: true }), /needs a setup with the switch/);
}
// The sentences carry the right numbers; the ones the probability density page quotes are pinned word for word.
{
	const pour = (name, perCm) => densRun('sand-pour', { type: 'preset', name }, { type: 'bin-width', binsPerCm: perCm });
	const tallest = (name, perCm) => densSay.tallestLine(pour(name, perCm));
	assert.ok(tallest('Even sand', 1).includes('1/4 ÷ 1 = 1/4 per cm'));
	assert.ok(tallest('Sand heap', 4).includes('15/128') && tallest('Sand heap', 4).includes('15/32 per cm'));
	assert.ok(!tallest('Narrow sand', 1).includes('taller'));
	const interval = (...actions) => densSay.intervalLine(densRun('sand-interval', ...actions));
	const lopsided = { type: 'preset', name: 'Lopsided heap' };
	assert.ok(interval(lopsided).visible.includes('= 5/12 ≈ 0.42') && interval(lopsided).spoken.includes('5/12, or about 0.42'));
	const spreadOf = (name) => densSay.spreadLines(densRun('sand-interval', { type: 'preset', name }, { type: 'spread', on: true }));
	// Every board sentence the page quotes, so the page and the board can't drift apart.
	const quoted = [
		[tallest('Narrow sand', 2), 'The tallest bar, 0 to 0.5 cm, holds all the sand. Height = 1 ÷ 0.5 = 2 per cm, taller than 1.'],
		[tallest('Narrow sand', 4), 'The tallest bars, 0 to 0.25 cm and 0.25 to 0.5 cm, hold 1/2 of the sand each. Height = 1/2 ÷ 0.25 = 2 per cm, taller than 1.'],
		[densSay.curveLine(densRun('sand-pour', { type: 'preset', name: 'Sand heap' }, { type: 'stage', stage: 'curve' })), "The curve is the pile's height at each point: it rises from 0 at 0 cm to 1/2 per cm at 2 cm and falls back to 0 at 4 cm."],
		[interval().visible, 'From 1 to 2 cm: the shaded area is 1/4 of the sand, so P(1 ≤ X ≤ 2) = 1/4 = 0.25.'],
		[interval(lopsided, { type: 'from', quarters: 0 }, { type: 'to', quarters: 4 }).visible, 'From 0 to 1 cm: the shaded area is 1/4 of the sand, so P(0 ≤ X ≤ 1) = 1/4 = 0.25.'],
		[interval(lopsided, { type: 'to', quarters: 16 }).visible, 'From 1 to 4 cm: the shaded area is 3/4 of the sand, so P(1 ≤ X ≤ 4) = 3/4 = 0.75.'],
		[interval(lopsided, { type: 'to', quarters: 4 }).visible, 'From 1 to 1 cm: no width, so no area. P(X = 1) = 0, although the curve is 1/2 per cm tall there.'],
		[spreadOf('Even sand')[1], 'Variance: 4/3 ≈ 1.33 cm². Standard deviation: σ = √(4/3) ≈ 1.15 cm.'],
		[spreadOf('Lopsided heap')[0], 'The mean is μ = 5/3 ≈ 1.67 cm: the pile balances there.'],
	];
	const densityPage = readText('src/content/docs/probability/probability-density-functions.mdx');
	for (const [said, pinned] of quoted) {
		assert.equal(said, pinned);
		assert.ok(densityPage.includes(`"${pinned}"`), `the density page no longer quotes "${pinned}"`);
	}
	assert.ok(spreadOf('Sand heap')[1].startsWith('Variance: 2/3 ≈ 0.67 cm². ') && densityPage.includes('"Variance: 2/3 ≈ 0.67 cm²"'));
	assert.ok(interval({ type: 'preset', name: 'Sand heap' }, { type: 'from', quarters: 0 }, { type: 'to', quarters: 0 }).visible.includes('the curve is 0 there too'));
	assert.ok(interval({ type: 'to', quarters: 16 }, { type: 'from', quarters: 0 }).visible.includes('all the sand') && interval({ type: 'to', quarters: 16 }, { type: 'from', quarters: 0 }).visible.endsWith('= 1.'));
	const spread = (name) => densSay.spreadLines(densRun('sand-interval', { type: 'preset', name }, { type: 'spread', on: true })).join(' ');
	assert.ok(spread('Lopsided heap').includes('μ = 5/3 ≈ 1.67 cm') && spread('Lopsided heap').includes('13/18 ≈ 0.72 cm²') && spread('Lopsided heap').includes('√(13/18) ≈ 0.85 cm'));
	assert.ok(spread('Sand heap').includes('μ = 2 cm') && spread('Sand heap').includes('√(2/3) ≈ 0.82 cm'));
	assert.ok(spread('Even sand').includes('4/3 ≈ 1.33 cm²') && spread('Even sand').includes('√(4/3) ≈ 1.15 cm'));
	// "about" and the μ label's "≈" follow the exact value, not the formatted text.
	assert.ok(interval().spoken.includes('is 1/4, or 0.25.'), interval().spoken);
	const muLabel = (name) => densSay.chartLabels(densRun('sand-interval', { type: 'preset', name }, { type: 'spread', on: true })).mu;
	assert.equal(muLabel('Lopsided heap'), 'μ ≈ 1.67');
	assert.equal(muLabel('Sand heap'), 'μ = 2');
	const table = densSay.tableOf(densRun('sand-interval', { type: 'preset', name: 'Sand heap' }, { type: 'to', quarters: 12 }));
	assert.deepEqual(table.footer, { label: 'Shaded, from 1 to 3 cm', value: '3/4 of the sand' });
	assert.deepEqual(table.rows[7], ['1.75 (shaded)', '2', '15/128', '15/32']);
	assert.deepEqual(densSay.tableOf(pour('Sand heap', 1)).rows[0], ['0', '1', '1/8', '1/8']);
	assert.deepEqual(densSay.tableOf(pour('Narrow sand', 2)).rows[1], ['0.5', '1', '0', '0']);
	assert.equal(densSay.tableOf(densRun('sand-interval', { type: 'to', quarters: 4 })).footer.value, 'none of the sand');
	assert.equal(densSay.tableOf(densRun('sand-interval', { type: 'from', quarters: 0 }, { type: 'to', quarters: 16 })).footer.value, 'all the sand');
	for (const state of [densRun('sand-interval'), pour('Sand heap', 4), densRun('sand-pour', { type: 'stage', stage: 'curve' })]) {
		const said = densSay.densityAnnouncement(state, state, { type: 'table', open: true });
		assert.ok(said.startsWith('Table shown under the switch. It lists '), said);
		assert.equal(densSay.densityAnnouncement(state, state, { type: 'table', open: false }), 'Table hidden.');
		for (const cell of densSay.tableOf(state).rows.flat()) for (const token of cell.split(' ')) assert.ok(token.length <= 14, token);
	}
}
// No-spoiler scans. Preset and control labels are exempt: pressing them is the reader's choice.
{
	const texts = (state) => {
		const table = densSay.tableOf(state);
		const chart = densityChart(state);
		return [
			densSay.statusLine(state),
			...densSay.readoutLines(state).flatMap((line) => [line.visible, line.spoken]),
			table.caption,
			...table.rows.flat(),
			...(table.footer ? [table.footer.label, table.footer.value] : []),
			densSay.tableFoldSentence(state),
			chart.unit,
			chart.heightUnit,
			...chart.gridlines.map((line) => line.label),
			...chart.ticks.map((tick) => tick.label),
			chart.marks.mu?.label ?? '',
			chart.marks.sigma?.label ?? '',
		];
	};
	const walk = (setupId, actions, limit) => {
		const keyOf = (state) => JSON.stringify(state);
		const start = densState.initialDensityState(setupId);
		const seen = new Map([[keyOf(start), start]]);
		const queue = [start];
		const said = [...texts(start)];
		while (queue.length > 0 && seen.size < limit) {
			const state = queue.shift();
			for (const action of actions) {
				const next = densState.densityReducer(state, action);
				said.push(densSay.densityAnnouncement(state, next, action), ...texts(next));
				if (!seen.has(keyOf(next))) {
					seen.set(keyOf(next), next);
					queue.push(next);
				}
			}
		}
		return { size: seen.size, said };
	};
	const viewActions = [
		...['bars', 'curve'].map((stage) => ({ type: 'stage', stage })),
		...[1, 2, 4].map((binsPerCm) => ({ type: 'bin-width', binsPerCm })),
		{ type: 'table', open: true },
		{ type: 'table', open: false },
		{ type: 'reset' },
	];
	// sand-pour without a preset: 2 views × 3 widths × table open or not.
	const pourOpening = walk('sand-pour', viewActions, Infinity);
	assert.equal(pourOpening.size, 12);
	for (const text of pourOpening.said) for (const word of ['taller than 1', '2 per cm', 'Narrow']) assert.ok(!text.includes(word), `sand-pour opening: "${text}"`);
	// Every sand-pour state, presets included: the Lopsided heap is board 2's question and never appears here.
	const pourAll = walk('sand-pour', [...viewActions, ...['Even sand', 'Sand heap', 'Narrow sand'].map((name) => ({ type: 'preset', name }))], Infinity);
	assert.equal(pourAll.size, 36);
	for (const text of pourAll.said) assert.ok(!text.includes('Lopsided'), text);
	// sand-interval: the opening says nothing of the answer. The full word list applies to the opening only: "P(X =",
	// "3/4", "μ" and "Variance" are what the reader's own From, To and spread moves are there to show.
	for (const text of texts(densState.initialDensityState('sand-interval'))) {
		for (const word of ['3/4', 'Lopsided', 'P(X =', 'μ', 'Variance']) assert.ok(!text.includes(word), `sand-interval opening: "${text}"`);
	}
	// Without a preset, no From, To, switch or table move reaches the Lopsided heap.
	const quarterStops = Array.from({ length: densState.LAST_QUARTER + 1 }, (_, quarters) => quarters);
	const quarterMoves = quarterStops.flatMap((quarters) => [{ type: 'from', quarters }, { type: 'to', quarters }]);
	const intervalOpening = walk('sand-interval', [...quarterMoves, { type: 'spread', on: true }, { type: 'spread', on: false }, { type: 'table', open: true }, { type: 'table', open: false }, { type: 'reset' }], Infinity);
	// From and To push each other along, so every From ≤ To pair on the quarter stops is reachable.
	const stretches = (quarterStops.length * (quarterStops.length + 1)) / 2;
	assert.equal(intervalOpening.size, stretches * 2 * 2, 'every stretch on the quarter stops, the switch and the table');
	for (const text of intervalOpening.said) assert.ok(!text.includes('Lopsided'), text);
	// Shared scans.
	const british = /centre|colour|metre|normalis/i;
	const oldName = ['Show as', 'table'].join(' ');
	const labels = [...Object.values(densSay.DENSITY_LABELS), ...Object.values(densSay.STAGE_LABELS), ...Object.values(densSay.DENSITY_BOARD_LABELS)];
	for (const text of [...pourAll.said, ...intervalOpening.said, ...labels]) {
		assert.ok(!bannedWords.test(text) && !british.test(text) && !text.includes(oldName) && !text.includes('—'), text);
	}
}

// ---- DescriptiveStats model and datasets (decision 0015) ----
// Exact statistics on short whole-number lists. Quantiles are NumPy's default "linear" method, variance divides by n
// (σ) or by n − 1 (s), Tukey fences sit 1.5 × IQR past the quartiles with a strict test.
{
	const dm = await import('../src/components/react/descriptiveStats/model.ts');
	const dd = await import('../src/components/react/descriptiveStats/datasets.ts');
	const f = fraction;
	const rootText = (root) => (root.exact ? formatFraction(root.value) : `≈ ${root.value.toFixed(2)}`);
	const zText = (root) => (root.exact ? formatFraction(root.value) : root.value.toFixed(2));
	const klass = dd.CLASS_HEIGHTS;

	// Our class: 9 children, numbered in the order they arrived.
	assert.deepEqual(klass, [133, 122, 140, 128, 148, 125, 137, 131, 142]);
	assert.deepEqual(dm.sortedValues(klass), [122, 125, 128, 131, 133, 137, 140, 142, 148]);
	assert.deepEqual(klass, [133, 122, 140, 128, 148, 125, 137, 131, 142], 'sortedValues leaves its input alone');
	assert.equal(dm.sum(klass), 1206);
	assert.deepEqual(dm.mean(klass), f(134, 1));
	assert.deepEqual(dm.median(klass), f(133, 1));
	assert.deepEqual(dm.modes(klass), []);
	assert.equal(dm.range(klass), 26);
	assert.deepEqual(dm.midrange(klass), f(135, 1));
	assert.deepEqual(dm.quartiles(klass), { q1: f(128, 1), median: f(133, 1), q3: f(140, 1) });
	assert.deepEqual(dm.iqr(klass), f(12, 1));
	assert.deepEqual(dm.fences(klass), { lower: f(110, 1), upper: f(158, 1) });
	assert.deepEqual(dm.populationVariance(klass), f(64, 1));
	assert.deepEqual(dm.sampleVariance(klass), f(72, 1));
	assert.deepEqual(dm.populationSD(klass), { exact: true, value: f(8, 1) });
	assert.equal(rootText(dm.sampleSD(klass)), '≈ 8.49');
	assert.deepEqual(dm.rankOf(klass, 4), { shorter: 8, taller: 0, same: 0 });
	assert.deepEqual(dm.rankOf(klass, 6), { shorter: 5, taller: 3, same: 0 });
	assert.deepEqual(dm.rankOf(klass, 0), { shorter: 4, taller: 4, same: 0 });
	assert.deepEqual(dm.iqrFlags(klass), klass.map(() => false));
	assert.deepEqual(dm.middleIndices(klass), [0], 'child 1 is the one middle child');
	assert.equal(dm.middleCount(klass), 1);

	// Line-up presets. Ten children: our class and a tenth child of 136 cm, so the median falls between two children.
	const ten = dd.CLASS_OF_TEN;
	assert.deepEqual(ten, [133, 122, 140, 128, 148, 125, 137, 131, 142, 136]);
	assert.equal(dm.sum(ten), 1342);
	assert.deepEqual(dm.mean(ten), f(671, 5), 'mean 134.2');
	assert.deepEqual(dm.median(ten), f(269, 2), 'median 134.5, a height nobody has');
	assert.ok(!ten.includes(134.5));
	assert.deepEqual(dm.middleIndices(ten), [0, 9], 'child 1 (133 cm) and child 10 (136 cm)');
	assert.equal(dm.middleCount(ten), 2);
	assert.deepEqual(dm.rankOf(ten, 0), { shorter: 4, taller: 5, same: 0 });
	assert.deepEqual(dm.rankOf(ten, 9), { shorter: 5, taller: 4, same: 0 });
	assert.deepEqual(dm.modes(ten), []);
	assert.equal(dm.range(ten), 26);
	// Shared heights: two heights held by 2 children each, kept away from the middle child.
	const shared = dd.SHARED_HEIGHTS;
	assert.deepEqual(dm.sortedValues(shared), [123, 127, 127, 130, 132, 136, 141, 141, 149]);
	assert.equal(dm.sum(shared), 1206);
	assert.deepEqual(dm.mean(shared), f(134, 1));
	assert.deepEqual(dm.median(shared), f(132, 1));
	assert.deepEqual(dm.modes(shared), [127, 141]);
	assert.equal(dm.topCount(shared), 2);
	assert.equal(dm.range(shared), 26);
	assert.deepEqual(dm.middleIndices(shared), [6], 'child 7 (132 cm)');
	assert.deepEqual(dm.rankOf(shared, 1), { shorter: 1, taller: 6, same: 1 });
	// A tie in the middle leaves no single middle child, or only one of an even pair.
	assert.deepEqual(dm.middleIndices([131, 133, 133, 137, 140]), []);
	assert.deepEqual(dm.middleIndices([122, 133, 133, 140]), []);
	assert.deepEqual(dm.middleIndices([122, 130, 133, 133, 140, 145]), [], 'a tie at one of the two middle places');

	// The tight class has the same mean and median, two modes and a quarter of the variance.
	const tight = dd.TIGHT_CLASS;
	assert.deepEqual(dm.mean(tight), f(134, 1));
	assert.deepEqual(dm.median(tight), f(134, 1));
	assert.deepEqual(dm.modes(tight), [130, 138]);
	assert.deepEqual(dm.populationVariance(tight), f(16, 1));
	assert.deepEqual(dm.populationSD(tight), { exact: true, value: f(4, 1) });
	assert.deepEqual(dm.sampleVariance(tight), f(18, 1));
	assert.equal(rootText(dm.sampleSD(tight)), '≈ 4.24');
	assert.deepEqual(dm.populationSD(dd.EVERYONE_134), { exact: true, value: f(0, 1) });
	// A list whose values are all the same has that value as its mode (decision 0015, amended 2026-11-25).
	assert.deepEqual(dm.modes(dd.EVERYONE_134), [134]);
	assert.deepEqual(dm.modes([7]), [7]);
	assert.deepEqual(dm.modes([5, 5, 7, 7]), [], 'two different values, equally often: no mode');
	assert.deepEqual(dm.modes([3, 1, 2]), []);
	assert.throws(() => dm.modes([]), /empty/);

	// One very tall child: 148 becomes 162, and the quartiles and fences stay put.
	assert.deepEqual(dd.CLASS_TALL, [133, 122, 140, 128, 162, 125, 137, 131, 142]);
	assert.deepEqual(dm.quartiles(dd.CLASS_TALL), { q1: f(128, 1), median: f(133, 1), q3: f(140, 1) });
	assert.deepEqual(dm.fences(dd.CLASS_TALL), { lower: f(110, 1), upper: f(158, 1) });
	assert.deepEqual(dm.iqrFlags(dd.CLASS_TALL), [false, false, false, false, true, false, false, false, false]);

	// The cafe: a millionaire moves the mean far more than the median, and the mode not at all.
	const cafe = dd.CAFE_SAVINGS;
	assert.deepEqual(cafe, [1, 2, 3, 4, 4, 5, 5, 5, 7]);
	assert.deepEqual(dm.mean(cafe), f(4, 1));
	assert.deepEqual(dm.median(cafe), f(4, 1));
	assert.deepEqual(dm.modes(cafe), [5]);
	assert.equal(dm.topCount(cafe), 3);
	const millionaire = [...cafe, 1000];
	assert.deepEqual(dm.mean(millionaire), f(518, 5));
	assert.deepEqual(dm.median(millionaire), f(9, 2));
	assert.deepEqual(dm.quartiles(millionaire).q1, f(13, 4));
	assert.deepEqual(dm.modes(millionaire), [5]);
	assert.deepEqual(dm.mean([...cafe, 6]), f(21, 5));
	assert.deepEqual(dm.median([...cafe, 6]), f(9, 2));
	assert.deepEqual(dm.modes([...cafe, 4]), [4, 5]);

	// Quantiles: NumPy's linear method, h = (n − 1) p, exact.
	assert.deepEqual(dm.quantile([1, 2, 3, 4], f(1, 4)), f(7, 4));
	assert.deepEqual(dm.quantile([1, 2, 3, 4], f(1, 2)), f(5, 2));
	assert.deepEqual(dm.quantile([5], f(3, 4)), f(5, 1));
	assert.deepEqual(dm.quantile(klass, f(0, 1)), f(122, 1));
	assert.deepEqual(dm.quantile(klass, f(1, 1)), f(148, 1));
	assert.throws(() => dm.quantile(klass, f(5, 4)), /quantile.*5\/4/);
	assert.throws(() => dm.mean([]), /empty/);
	assert.throws(() => dm.mean([1, 2.5]), /whole numbers.*2\.5/);
	assert.throws(() => dm.sampleVariance([5]), /two values/);
	assert.throws(() => dm.sum([2 ** 52, 2 ** 52]), /safe integers/);

	// Scaling two tests: min–max and z disagree about where Ana did better.
	const testA = dd.TEST_A.values;
	const testB = dd.TEST_B.values;
	assert.equal(testA[dd.TEST_A.ana], 36);
	assert.equal(testB[dd.TEST_B.ana], 58);
	assert.deepEqual(dm.mean(testA), f(30, 1));
	assert.deepEqual(dm.populationSD(testA), { exact: true, value: f(6, 1) });
	assert.deepEqual(dm.mean(testB), f(50, 1));
	assert.deepEqual(dm.populationSD(testB), { exact: true, value: f(8, 1) });
	assert.deepEqual(dm.minMax(36, testA), f(15, 18));
	assert.deepEqual(dm.minMax(58, testB), f(20, 26));
	assert.deepEqual(dm.zScore(36, testA), { exact: true, value: f(1, 1) });
	assert.deepEqual(dm.zScore(58, testB), { exact: true, value: f(1, 1) });
	const lowB = dd.TEST_B_LOW;
	assert.deepEqual(lowB, [10, 41, 44, 47, 49, 53, 56, 58, 64]);
	assert.deepEqual(dm.minMax(58, lowB), f(8, 9));
	assert.equal(zText(dm.zScore(58, lowB)), '0.76');
	assert.throws(() => dm.minMax(3, [3, 3, 3]), /every value is the same/);

	// The pumpkins: the second giant replaces a 7 kg pumpkin, so there are always 9.
	assert.deepEqual(dd.pumpkins(8, 1), [4, 5, 5, 6, 6, 6, 7, 7, 8]);
	assert.deepEqual(dd.pumpkins(30, 2), [4, 5, 5, 6, 6, 6, 7, 30, 30]);
	assert.throws(() => dd.pumpkins(30, 3), /1 or 2 giants/);
	const oneGiant = dd.pumpkins(30, 1);
	assert.deepEqual(dm.quartiles(oneGiant), { q1: f(5, 1), median: f(6, 1), q3: f(7, 1) });
	assert.deepEqual(dm.fences(oneGiant), { lower: f(2, 1), upper: f(10, 1) });
	assert.equal(rootText(dm.populationSD(oneGiant)), '≈ 7.68');
	assert.equal(toNumber(dm.mean(oneGiant)).toFixed(2), '8.44');
	assert.equal(zText(dm.zScore(30, oneGiant)), '2.81');
	assert.deepEqual(dm.zFlags(oneGiant, 2), [false, false, false, false, false, false, false, false, true]);
	assert.deepEqual(dm.zFlags(oneGiant, 3), oneGiant.map(() => false));
	// On the fence is not past it: at 10 kg the IQR rule stays quiet while |z| > 2 flags; at 11 kg both flag.
	assert.equal(dm.iqrFlags(dd.pumpkins(10, 1))[8], false);
	assert.equal(zText(dm.zScore(10, dd.pumpkins(10, 1))), '2.34');
	assert.equal(dm.zFlags(dd.pumpkins(10, 1), 2)[8], true);
	assert.equal(dm.iqrFlags(dd.pumpkins(11, 1))[8], true);
	// Masking: with σ dividing by n, no |z| among n values can reach √(n − 1) = √8 ≈ 2.83, so |z| > 3 never flags.
	for (let giant = 8; giant <= 60; giant += 1) {
		const z = dm.zScore(giant, dd.pumpkins(giant, 1));
		const value = z.exact ? toNumber(z.value) : z.value;
		assert.ok(value < Math.sqrt(8) && value <= 3, `giant ${giant} kg: z = ${value}`);
	}
	assert.equal(dm.zScore(15, dd.pumpkins(15, 1)).value.toFixed(2), '2.70', 'above 8/3, the bound for the sample s, not σ');
	// Two giants hide each other: mean 11, σ ≈ 10.19, each z ≈ 1.87, yet both are past the IQR fence.
	const twoGiants = dd.pumpkins(30, 2);
	assert.deepEqual(dm.mean(twoGiants), f(11, 1));
	assert.equal(rootText(dm.populationSD(twoGiants)), '≈ 10.19');
	assert.equal(zText(dm.zScore(30, twoGiants)), '1.87');
	assert.deepEqual(dm.zFlags(twoGiants, 2), twoGiants.map(() => false));
	assert.deepEqual(dm.iqrFlags(twoGiants), [false, false, false, false, false, false, false, true, true]);
	// Two equal giants among n share the stretch: each z stays below √((n − 2)/2) = √3.5 ≈ 1.871, however heavy.
	for (let giant = 8; giant <= 60; giant += 1) {
		const z = dm.zScore(giant, dd.pumpkins(giant, 2));
		const value = z.exact ? toNumber(z.value) : z.value;
		assert.ok(value < Math.sqrt(3.5), `two giants of ${giant} kg: z = ${value}`);
	}
	// No giant: nothing is flagged, and the largest |z| is ≈ 1.73.
	const noGiant = dd.pumpkins(8, 1);
	assert.deepEqual(dm.iqrFlags(noGiant), noGiant.map(() => false));
	assert.equal(Math.max(...noGiant.map((value) => Math.abs(dm.zScore(value, noGiant).value))).toFixed(2), '1.73');
	assert.throws(() => dm.zScore(134, dd.EVERYONE_134), /σ is 0/);
}

// ---- DescriptiveStats setups, layout and state ----
{
	const dl = await import('../src/components/react/descriptiveStats/layout.ts');
	const ds = await import('../src/components/react/descriptiveStats/setups.ts');
	const dst = await import('../src/components/react/descriptiveStats/state.ts');
	const dd = await import('../src/components/react/descriptiveStats/datasets.ts');
	const guidedModule = await import('../src/components/react/guided/guided.ts');
	const run = (setupId, ...actions) => actions.reduce(dst.reducer, dst.initialState(setupId));

	// Layout: ties stack, near neighbors at 320px step up, and the layout never depends on the screen.
	const cafeAxis = ds.getSetup('cafe-millionaire').axis;
	assert.deepEqual(dl.stackRows([5, 4, 5, 5, 7], cafeAxis), [0, 0, 1, 2, 0]);
	assert.equal(dl.stackHeight(dd.CAFE_SAVINGS, cafeAxis), 3, 'the mode is the tallest stack');
	assert.equal(dl.stackHeight(dd.CLASS_HEIGHTS, ds.getSetup('class-lineup').axis), 1, 'no class heights touch');
	assert.equal(dl.stackHeight(dd.pumpkins(8, 1), ds.getSetup('pumpkin-outliers').axis), 5, '1 kg apart is under a dot width at 320px');
	assert.equal(dl.across({ min: 110, max: 160, tickStep: 5, narrowTickStep: 10 }, 135), 50);
	assert.deepEqual(dl.ticks({ min: 110, max: 130, tickStep: 5, narrowTickStep: 10 }).map((tick) => `${tick.value}${tick.narrow ? '*' : ''}`), ['110*', '115', '120*', '125', '130*']);

	// Setup validation names the setup and the cause.
	assert.throws(() => ds.getSetup('class-line-up'), /unknown setup "class-line-up"/);
	assert.throws(() => ds.getSetup('toString'), /unknown setup "toString"/);
	for (const id of ds.SETUP_IDS) assert.equal(ds.getSetup(id).id, id);
	assert.deepEqual(ds.SETUP_IDS, ['class-lineup', 'cafe-millionaire', 'class-spread', 'class-box', 'marks-scaling', 'pumpkin-outliers']);
	const box = ds.getSetup('class-box');
	assert.throws(() => ds.validateSetup({ ...box, presets: [{ id: 'ten', label: 'Ten children', values: [...dd.CLASS_HEIGHTS, 130] }] }), /"class-box".*"Ten children".*4k \+ 1.*10/);
	const spread = ds.getSetup('class-spread');
	// The slider must stay on the chart unless the setup declares an off-chart lane.
	assert.throws(() => ds.validateSetup({ ...spread, slider: { ...spread.slider, max: 170 } }), /"class-spread".*170 is past the axis.*no off-chart lane/);
	assert.throws(() => ds.validateSetup({ ...spread, slider: { ...spread.slider, min: 100 } }), /"class-spread".*100 is below the axis/);
	assert.throws(() => ds.validateSetup({ ...spread, presets: [{ id: 'x', label: 'Too tall', values: dd.CLASS_TALL }] }), /"class-spread".*"Too tall".*162 is past the axis/);
	assert.throws(() => ds.validateSetup({ ...spread, slider: { ...spread.slider, max: 145 } }), /"class-spread" preset "Our class": 148 is outside the slider's 110 to 145/);
	assert.throws(() => ds.validateSetup({ ...spread, opening: dd.TIGHT_CLASS.map((h) => h + 1) }), /"class-spread".*mean 135.*134/);
	const pumpkinSetup = ds.getSetup('pumpkin-outliers');
	assert.ok(pumpkinSetup.lane && pumpkinSetup.slider.max > pumpkinSetup.axis.max, 'the giant can pass 30 kg only because the setup has a lane');
	assert.throws(() => ds.validateSetup({ ...pumpkinSetup, lane: false }), /"pumpkin-outliers".*60 is past the axis, which ends at 30/);
	// 320px spacing: on a 0–60 kg axis the ordinary pumpkins, 1 kg apart, could not be told apart.
	assert.throws(() => ds.validateSetup({ ...pumpkinSetup, axis: { min: 0, max: 60, tickStep: 10, narrowTickStep: 20 } }), /"pumpkin-outliers" the opening: 4 and 5 sit 4\.2px apart at 320px/);
	// A line-up class may be even in number or repeat heights, but no two children may tie in the middle.
	const lineupSetup = ds.getSetup('class-lineup');
	assert.deepEqual(lineupSetup.presets.map((preset) => preset.id), ['our-class', 'ten-children', 'shared-heights']);
	assert.ok(ds.validateSetup({ ...lineupSetup, opening: dd.CLASS_OF_TEN }));
	assert.throws(() => ds.validateSetup({ ...lineupSetup, opening: dd.CLASS_HEIGHTS.map((h) => (h === 131 ? 133 : h)) }), /"class-lineup" the opening: the middle height must belong to one child/);
	assert.throws(
		() => ds.validateSetup({ ...lineupSetup, presets: [{ id: 'tie', label: 'Tied pair', values: dd.CLASS_OF_TEN.map((h) => (h === 136 ? 133 : h)) }] }),
		/"class-lineup" preset "Tied pair": the two middle heights must each belong to one child/,
	);
	assert.throws(() => ds.validateSetup({ ...lineupSetup, presets: [{ id: 'nobody', label: 'Nobody', newcomer: null }] }), /"class-lineup" has a preset without a class/);
	assert.throws(() => ds.validateSetup({ ...ds.getSetup('class-lineup'), waitsForCheck: ['box'] }), /"class-lineup".*stage "box"/);
	assert.throws(() => ds.validateSetup({ ...spread, waitsForCheck: ['symbols'] }), /"class-spread".*only line-up setups have a Check/);
	assert.throws(() => ds.validateSetup({ ...spread, presets: [...spread.presets, ...box.presets.map((p) => ({ ...p, id: `${p.id}-2` }))] }), /"class-spread".*5 presets/);
	assert.throws(() => ds.validateSetup({ ...ds.getSetup('cafe-millionaire'), presets: [{ id: 'rich', label: 'Richer', newcomer: 2000 }] }), /"cafe-millionaire".*"Richer".*2000 is outside the slider's 0 to 1000/);
	assert.throws(() => ds.validateSetup({ ...ds.getSetup('marks-scaling'), anaB: 12 }), /"marks-scaling".*Ana's mark on test B is missing/);
	assert.throws(() => ds.validateSetup({ ...box, axis: { min: 110, max: 170, tickStep: 7, narrowTickStep: 10 } }), /"class-box".*ticks don't fit/);

	// class-lineup: the summary is covered until Check finds the middle child.
	const lineupOpen = dst.initialState('class-lineup');
	assert.equal(lineupOpen.stage, 'pictures');
	assert.equal(dst.isCovered(lineupOpen), true);
	assert.equal(dst.stageAllowed(lineupOpen, 'symbols'), false, 'Symbols waits for Check');
	assert.equal(dst.stageAllowed(lineupOpen, 'numbers'), true);
	assert.equal(dst.reducer(lineupOpen, { type: 'stage', stage: 'symbols' }).stage, 'pictures', 'a held-back stage is ignored');
	assert.deepEqual(dst.middleChildren(dd.CLASS_HEIGHTS), [0]);
	assert.deepEqual(dst.middleChildren(dd.CLASS_OF_TEN), [0, 9], 'shortest first');
	assert.deepEqual(dst.middleChildren(dd.SHARED_HEIGHTS), [6]);
	assert.throws(() => dst.middleChildren([131, 133, 133, 137, 140]), /tie in the middle/);
	assert.equal(lineupOpen.activePreset, 'our-class', 'the opening class is the first preset');
	assert.deepEqual(run('class-lineup', { type: 'check' }).refusal, { kind: 'no-pick' });
	assert.equal(run('class-lineup', { type: 'check' }).failedChecks, 0, 'a refused Check is not a miss');
	const wrongFive = run('class-lineup', { type: 'pick', child: 4 }, { type: 'check' });
	assert.deepEqual(wrongFive.feedback, { kind: 'wrong', child: 4 });
	assert.equal(wrongFive.failedChecks, 1);
	assert.equal(dst.isCovered(wrongFive), true);
	assert.equal(dst.reducer(wrongFive, { type: 'pick', child: 6 }).feedback, null, 'a new pick clears the old verdict');
	const twoWrong = dst.reducer(dst.reducer(wrongFive, { type: 'pick', child: 6 }), { type: 'check' });
	assert.equal(guidedModule.canShowAnswer(twoWrong), true);
	const shown = dst.reducer(twoWrong, { type: 'show-answer' });
	assert.deepEqual(shown.feedback, { kind: 'shown', child: 0 });
	assert.equal(shown.checked, true);
	assert.equal(shown.pick, 0);
	assert.equal(dst.reducer(wrongFive, { type: 'show-answer' }), wrongFive, 'no answer after one miss');
	const right = run('class-lineup', { type: 'line-up', on: true }, { type: 'pick', child: 0 }, { type: 'check' });
	assert.deepEqual(right.feedback, { kind: 'right', child: 0 });
	assert.equal(dst.isCovered(right), false);
	assert.equal(dst.stageAllowed(right, 'symbols'), true);
	assert.equal(dst.reducer(right, { type: 'check' }), right, 'Check is ignored once it has passed');
	assert.equal(dst.reducer(right, { type: 'pick', child: 3 }), right, 'the pick is locked after Check');

	// A line-up preset is a new class: it arrives unsorted and covered, and its hunt starts from scratch.
	const solvedOnSymbols = dst.reducer(right, { type: 'stage', stage: 'symbols' });
	assert.equal(solvedOnSymbols.stage, 'symbols');
	const tenLoaded = dst.reducer(solvedOnSymbols, { type: 'preset', id: 'ten-children' });
	assert.deepEqual(tenLoaded.values, dd.CLASS_OF_TEN);
	assert.equal(tenLoaded.activePreset, 'ten-children');
	assert.equal(dst.isCovered(tenLoaded), true, 'the new class is covered again');
	assert.equal(tenLoaded.linedUp, false, 'the new class arrives unsorted');
	assert.equal(tenLoaded.pick, null);
	assert.equal(tenLoaded.feedback, null);
	assert.equal(tenLoaded.failedChecks, 0);
	assert.equal(tenLoaded.stage, 'pictures', 'Symbols waits for Check again, so the board goes back to the opening stage');
	assert.equal(dst.reducer(dst.reducer(right, { type: 'stage', stage: 'numbers' }), { type: 'preset', id: 'shared-heights' }).stage, 'numbers', 'an allowed stage stays');
	const twoMissesThenPreset = run('class-lineup', { type: 'pick', child: 4 }, { type: 'check' }, { type: 'check' }, { type: 'preset', id: 'shared-heights' });
	assert.equal(guidedModule.canShowAnswer(twoMissesThenPreset), false, 'misses on one class do not offer the answer on the next');
	assert.equal(dst.reducer(tenLoaded, { type: 'preset', id: 'ten-children' }), tenLoaded, 'pressing the class in view changes nothing');
	assert.equal(dst.reducer(right, { type: 'preset', id: 'our-class' }), right, 'nor does pressing it after Check');
	// Ten children: either middle child is right; "Show the answer" names the shorter one and the verdict both.
	assert.equal(dst.reducer(dst.reducer(tenLoaded, { type: 'pick', child: 0 }), { type: 'check' }).checked, true);
	assert.equal(dst.reducer(dst.reducer(tenLoaded, { type: 'pick', child: 9 }), { type: 'check' }).checked, true);
	assert.equal(dst.reducer(dst.reducer(tenLoaded, { type: 'pick', child: 4 }), { type: 'check' }).checked, false);
	const tenShown = [{ type: 'pick', child: 4 }, { type: 'check' }, { type: 'check' }, { type: 'show-answer' }].reduce(dst.reducer, tenLoaded);
	assert.deepEqual(tenShown.feedback, { kind: 'shown', child: 0 });
	assert.equal(dst.reducer(tenLoaded, { type: 'pick', child: 9 }).pick, 9, 'child 10 can be picked');
	assert.equal(dst.reducer(tenLoaded, { type: 'pick', child: 10 }).pick, null, 'no child 11');
	// Shared heights: the middle child is child 7, and the twins of height are not.
	const sharedLoaded = run('class-lineup', { type: 'preset', id: 'shared-heights' });
	assert.equal(dst.reducer(dst.reducer(sharedLoaded, { type: 'pick', child: 6 }), { type: 'check' }).checked, true);
	assert.equal(dst.reducer(dst.reducer(sharedLoaded, { type: 'pick', child: 1 }), { type: 'check' }).checked, false);
	assert.deepEqual(dst.reducer(sharedLoaded, { type: 'reset' }), dst.initialState('class-lineup'), 'Reset returns to our class');

	// class-spread: presets keep the previous σ as a ghost; moving a child steps away from every preset.
	const spreadOpen = dst.initialState('class-spread');
	assert.equal(spreadOpen.activePreset, 'our-class');
	const tight = dst.reducer(spreadOpen, { type: 'preset', id: 'tight-class' });
	assert.deepEqual(tight.values, dd.TIGHT_CLASS);
	assert.deepEqual(tight.ghost, { sigma: { exact: true, value: fraction(8, 1) }, preset: 'Our class' });
	const moved = run('class-spread', { type: 'select', child: 3 }, { type: 'set-value', value: 131 });
	assert.deepEqual(moved.values, [133, 122, 140, 131, 148, 125, 137, 131, 142]);
	assert.equal(moved.activePreset, null);
	assert.equal(dst.reducer(moved, { type: 'preset', id: 'tight-class' }).ghost, null, 'no ghost for values that were not a preset');
	// A slider edit between two presets drops the old ghost, so it never names the preset that is now showing.
	const backToOurs = run('class-spread', { type: 'preset', id: 'tight-class' }, { type: 'set-value', value: 150 }, { type: 'preset', id: 'our-class' });
	assert.equal(backToOurs.activePreset, 'our-class');
	assert.equal(backToOurs.ghost, null, 'no ghost after a slider edit, even one that kept an older ghost');
	// Pressing the preset that is already showing changes nothing, so the ghost stays.
	assert.deepEqual(dst.reducer(tight, { type: 'preset', id: 'tight-class' }).ghost, tight.ghost);
	assert.equal(run('class-spread', { type: 'set-value', value: 400 }).values[0], 160, 'the slider clamps');
	assert.throws(() => run('class-spread', { type: 'set-value', value: 131.5 }), /whole number/);
	assert.equal(run('class-spread', { type: 'select', child: 9 }).selected, 0, 'no child 10');
	assert.equal(run('class-spread', { type: 'sample', on: true }).sample, true);
	assert.equal(dst.reducer(spreadOpen, { type: 'check' }), spreadOpen, 'spread setups have no Check');

	// The drag strip clamps the way the reducer does, so the value it commits is the value the board holds.
	const spreadSetup = ds.getSetup('class-spread');
	assert.equal(dst.clampToSlider(spreadSetup, spreadSetup.slider.max + 20), spreadSetup.slider.max);
	assert.equal(dst.clampToSlider(spreadSetup, spreadSetup.slider.min - 20), spreadSetup.slider.min);
	assert.equal(dst.reducer(dst.initialState('class-spread'), { type: 'set-value', value: spreadSetup.slider.max + 20 }).values[0], dst.clampToSlider(spreadSetup, spreadSetup.slider.max + 20));
	assert.throws(() => dst.clampToSlider(ds.getSetup('class-lineup'), 130), /has no slider/);

	// cafe-millionaire: the switch and the presets agree on who is in the cafe.
	const cafeOpen = dst.initialState('cafe-millionaire');
	assert.equal(cafeOpen.activePreset, 'nobody');
	assert.deepEqual(dst.valuesNow(cafeOpen), dd.CAFE_SAVINGS);
	const walksIn = dst.reducer(cafeOpen, { type: 'newcomer', on: true });
	assert.deepEqual(dst.valuesNow(walksIn), [...dd.CAFE_SAVINGS, 1000]);
	assert.equal(walksIn.activePreset, 'millionaire');
	const neighbor = dst.reducer(walksIn, { type: 'preset', id: 'neighbor' });
	assert.equal(neighbor.newcomer, 6);
	assert.equal(neighbor.activePreset, 'neighbor');
	assert.equal(dst.reducer(neighbor, { type: 'set-value', value: 7 }).activePreset, null);
	assert.equal(dst.reducer(dst.reducer(neighbor, { type: 'newcomer', on: false }), { type: 'set-value', value: 20 }).newcomer, null, 'the slider waits while nobody new is in');
	assert.equal(dst.reducer(neighbor, { type: 'preset', id: 'nobody' }).newcomer, null);
	// The switch is named for the millionaire, so it always brings 1,000, not the neighbor seen last.
	const backIn = [{ type: 'preset', id: 'nobody' }, { type: 'newcomer', on: true }].reduce(dst.reducer, neighbor);
	assert.equal(backIn.newcomer, 1000);
	assert.equal(backIn.activePreset, 'millionaire');

	// pumpkin-outliers: with two giants the slider moves both, and n stays 9.
	const twoGiants = run('pumpkin-outliers', { type: 'preset', id: 'two-giants' }, { type: 'set-value', value: 45 });
	assert.deepEqual(twoGiants.values, [4, 5, 5, 6, 6, 6, 7, 45, 45]);
	assert.equal(twoGiants.activePreset, null);
	assert.equal(run('pumpkin-outliers', { type: 'set-value', value: 30 }).activePreset, 'one-giant');
	assert.equal(run('pumpkin-outliers', { type: 'cutoff', cutoff: 3 }).cutoff, 3);
	assert.equal(run('pumpkin-outliers', { type: 'cutoff', cutoff: 4 }).cutoff, 2);
	assert.equal(dst.initialState('pumpkin-outliers').activePreset, 'no-giant');

	// marks-scaling and class-box.
	assert.deepEqual(run('marks-scaling', { type: 'preset', id: 'low-mark' }).values, dd.TEST_B_LOW);
	assert.equal(run('marks-scaling', { type: 'scale', scale: 'z' }).scale, 'z');
	assert.equal(run('class-box', { type: 'stage', stage: 'box' }).stage, 'box');
	assert.equal(run('class-box', { type: 'stage', stage: 'symbols' }).stage, 'line-up');
	assert.deepEqual(run('class-box', { type: 'stage', stage: 'box' }, { type: 'reset' }), dst.initialState('class-box'));
}

// ---- DescriptiveStats copy (describe.ts) ----
// Every readout pinned word for word, the line-up cover, and the banned words on every reachable state.
{
	const dsay = await import('../src/components/react/descriptiveStats/describe.ts');
	const ds = await import('../src/components/react/descriptiveStats/setups.ts');
	const dst = await import('../src/components/react/descriptiveStats/state.ts');
	const run = (setupId, ...actions) => actions.reduce(dst.reducer, dst.initialState(setupId));
	const lines = (state) => dsay.readoutLines(state).join(' ');

	// Number format.
	assert.equal(dsay.groupThousands(1206), '1,206');
	assert.equal(dsay.groupThousands(-1000), '−1,000');
	assert.equal(dsay.groupThousands(48), '48');
	// One thousands formatter for every board: DescriptiveStats re-exports boardText's, which refuses a non-integer.
	const sharedText = await import('../src/components/react/boardText.ts');
	assert.equal(dsay.groupThousands, sharedText.groupThousands);
	assert.equal(sharedText.groupThousands(1024), '1,024');
	assert.throws(() => sharedText.groupThousands(1.5), /boardText.groupThousands: takes whole numbers, got 1.5/);
	assert.equal(dsay.amount(fraction(518, 5)), '103.6');
	assert.equal(dsay.amount(fraction(76, 9)), '≈ 8.44');
	assert.equal(dsay.equalsAmount(fraction(134, 1)), '= 134');
	assert.equal(dsay.ordinal(1), '1st');
	assert.equal(dsay.ordinal(3), '3rd');
	assert.equal(dsay.ordinal(12), '12th');
	assert.equal(dsay.ordinal(22), '22nd');

	// class-lineup: the hunt for the middle child.
	const open = dst.initialState('class-lineup');
	assert.equal(dsay.statusLine(open), '9 children, in the order they arrived. Heights from 122 cm to 148 cm.');
	assert.equal(dsay.statusLine(run('class-lineup', { type: 'line-up', on: true })), '9 children, lined up from shortest to tallest. Heights from 122 cm to 148 cm.');
	// All the same height: never "heights from 134 cm to 134 cm".
	assert.equal(dsay.statusLine(run('class-spread', { type: 'preset', id: 'everyone-134' })), '9 children, all 134 cm. Pick a child under Child to move, then change their height.');
	assert.equal(dsay.coveredText(), 'The summary appears when you find the middle of the class.');
	assert.equal(dsay.checkRefusal(open), 'Pick a child under Your pick for the middle first.');
	assert.equal(dsay.announcementFor(run('class-lineup', { type: 'pick', child: 4 }), { type: 'pick', child: 4 }), 'Your pick for the middle: child 5, 148 cm.');
	assert.equal(
		dsay.feedbackLine(run('class-lineup', { type: 'pick', child: 4 }, { type: 'check' })),
		'Child 5 stands in the middle of the arrival line, but 8 children are shorter and none is taller. Line them up first.',
	);
	assert.equal(
		dsay.feedbackLine(run('class-lineup', { type: 'line-up', on: true }, { type: 'pick', child: 4 }, { type: 'check' })),
		'Child 5 stands in the middle of the arrival line, but 8 children are shorter and none is taller. Try a shorter child.',
	);
	// The verdict reads the line-up switch live, so "Line them up first." goes once they are lined up.
	assert.equal(
		dsay.feedbackLine(run('class-lineup', { type: 'pick', child: 4 }, { type: 'check' }, { type: 'line-up', on: true })),
		'Child 5 stands in the middle of the arrival line, but 8 children are shorter and none is taller. Try a shorter child.',
	);
	assert.equal(dsay.feedbackLine(run('class-lineup', { type: 'pick', child: 6 }, { type: 'check' })), 'Child 7 (137 cm) has 5 children shorter and 3 taller. Try a shorter child.');
	assert.equal(dsay.feedbackLine(run('class-lineup', { type: 'pick', child: 1 }, { type: 'check' })), 'Child 2 (122 cm) has 0 children shorter and 8 taller. Try a taller child.');
	// The second wrong Check says that "Show the answer" has appeared; the first doesn't.
	const missOnce = run('class-lineup', { type: 'line-up', on: true }, { type: 'pick', child: 8 }, { type: 'check' });
	assert.equal(dsay.announcementFor(missOnce, { type: 'check' }), dsay.feedbackLine(missOnce));
	const missTwice = dst.reducer(missOnce, { type: 'check' });
	assert.equal(dsay.announcementFor(missTwice, { type: 'check' }), `${dsay.feedbackLine(missTwice)} You can now show the answer.`);
	const found = run('class-lineup', { type: 'pick', child: 0 }, { type: 'check' });
	assert.equal(dsay.feedbackLine(found), 'Yes. Child 1 (133 cm) has 4 children shorter and 4 taller, so the median height is 133 cm.');
	// A passed Check and a shown answer move focus to the verdict, which is read there, not twice (decision 0019).
	assert.equal(dsay.announcementFor(found, { type: 'check' }), '');
	assert.equal(dsay.announcementFor(dst.reducer(missTwice, { type: 'show-answer' }), { type: 'show-answer' }), '');
	assert.deepEqual(dsay.readoutLines(found), [
		'Mean: (122 + 125 + 128 + 131 + 133 + 137 + 140 + 142 + 148) / 9 = 1,206 / 9 = 134 cm. The tallest children stand further above the median than the shortest stand below it, so the mean sits 1 cm higher.',
		'No height repeats, so this class has no mode.',
		'Range: 148 − 122 = 26 cm.',
	]);
	const given = run('class-lineup', { type: 'pick', child: 4 }, { type: 'check' }, { type: 'check' }, { type: 'show-answer' });
	assert.equal(dsay.feedbackLine(given), 'The middle child is child 1 (133 cm): 4 children are shorter and 4 taller, so the median height is 133 cm.');
	const symbols = dst.reducer(found, { type: 'stage', stage: 'symbols' });
	assert.deepEqual(dsay.symbolLines(symbols).map((line) => line.text), ['x₍₁₎ ≤ x₍₂₎ ≤ … ≤ x₍₉₎', 'median = x₍₅₎ = 133 cm', 'μ = (1/n) Σ xᵢ = 1,206 / 9 = 134 cm']);
	for (const line of dsay.symbolLines(symbols)) assert.ok(!/[₍₎ᵢΣ≤]/.test(line.spoken), `spoken form has symbols: ${line.spoken}`);
	assert.deepEqual(dsay.dataTable(open).headers, ['Child', 'Height (cm)'], 'no Place in line before Check');
	assert.deepEqual(dsay.dataTable(found).headers, ['Child', 'Height (cm)', 'Place in line']);
	assert.deepEqual(dsay.dataTable(found).rows[0], { header: 'Child 1', cells: ['133', '5th'] });
	assert.deepEqual(dsay.summaryTable(open).rows, []);
	assert.equal(dsay.dataTable(open).caption, 'The children, in the order they arrived.');
	assert.equal(dsay.boardLabel(ds.getSetup('class-lineup')), 'A class of children as bars drawn to their height. Find the middle of the class.');

	// Ten children: no child stands at the median, which is halfway between the two middle children.
	const ten = run('class-lineup', { type: 'preset', id: 'ten-children' });
	assert.equal(dsay.statusLine(ten), '10 children, in the order they arrived. Heights from 122 cm to 148 cm.');
	assert.equal(dsay.announcementFor(ten, { type: 'preset', id: 'ten-children' }), 'Ten children. 10 children, in the order they arrived. Heights from 122 cm to 148 cm.');
	// Pressing the class in view changes nothing, so the board speaks a line of its own, naming the preset.
	assert.equal(dsay.alreadyShowingLine(open, 'our-class'), 'Already showing Our class.');
	assert.equal(dsay.alreadyShowingLine(ten, 'ten-children'), 'Already showing Ten children.');
	assert.equal(dsay.alreadyShowingLine(ten, 'our-class'), null, 'a different class loads as usual');
	assert.equal(dsay.alreadyShowingLine(run('cafe-millionaire', { type: 'newcomer', on: true }), 'nobody'), null, 'the newcomer switch steps away from Nobody new');
	assert.throws(() => dsay.alreadyShowingLine({ ...ten, activePreset: 'no-such-class' }, 'no-such-class'), /"class-lineup" has no preset "no-such-class"/);
	assert.equal(
		dsay.feedbackLine(dst.reducer(dst.reducer(ten, { type: 'pick', child: 4 }), { type: 'check' })),
		'Child 5 is one of the two in the middle of the arrival line, but 9 children are shorter and none is taller. Line them up first.',
	);
	assert.equal(
		dsay.feedbackLine(dst.reducer(dst.reducer(ten, { type: 'pick', child: 5 }), { type: 'check' })),
		'Child 6 is one of the two in the middle of the arrival line, but 1 child is shorter and 8 are taller. Line them up first.',
	);
	assert.equal(dsay.feedbackLine(dst.reducer(dst.reducer(ten, { type: 'pick', child: 6 }), { type: 'check' })), 'Child 7 (137 cm) has 6 children shorter and 3 taller. Try a shorter child.');
	const tenFound = dst.reducer(dst.reducer(ten, { type: 'pick', child: 9 }), { type: 'check' });
	assert.equal(
		dsay.feedbackLine(tenFound),
		'Yes. Child 10 (136 cm) is one of the two middle children, with 5 children shorter and 4 taller. The other is child 1 (133 cm), so the median height is halfway between them: (133 + 136) / 2 = 134.5 cm.',
	);
	assert.equal(
		dsay.feedbackLine(dst.reducer(dst.reducer(ten, { type: 'pick', child: 0 }), { type: 'check' })),
		'Yes. Child 1 (133 cm) is one of the two middle children, with 4 children shorter and 5 taller. The other is child 10 (136 cm), so the median height is halfway between them: (133 + 136) / 2 = 134.5 cm.',
	);
	const tenGiven = [{ type: 'pick', child: 4 }, { type: 'check' }, { type: 'check' }, { type: 'show-answer' }].reduce(dst.reducer, ten);
	assert.equal(
		dsay.feedbackLine(tenGiven),
		'The two middle children are child 1 (133 cm) and child 10 (136 cm): 4 children are shorter than both and 4 taller than both, so the median height is halfway between them: (133 + 136) / 2 = 134.5 cm.',
	);
	assert.deepEqual(dsay.readoutLines(tenFound), [
		'Mean: (122 + 125 + 128 + 131 + 133 + 136 + 137 + 140 + 142 + 148) / 10 = 1,342 / 10 = 134.2 cm. The shortest children stand further below the median than the tallest stand above it, so the mean sits 0.3 cm lower.',
		'No height repeats, so this class has no mode.',
		'Range: 148 − 122 = 26 cm.',
	]);
	assert.deepEqual(dsay.summaryTable(tenFound).rows.find((entry) => entry.header === 'Median'), { header: 'Median', cells: ['134.5 cm', 'The average of the 5th and 6th in order'] });
	const tenSymbols = dsay.symbolLines(dst.reducer(tenFound, { type: 'stage', stage: 'symbols' }));
	assert.deepEqual(tenSymbols.map((line) => line.text), ['x₍₁₎ ≤ x₍₂₎ ≤ … ≤ x₍₁₀₎', 'median = (x₍₅₎ + x₍₆₎) / 2 = 134.5 cm', 'μ = (1/n) Σ xᵢ = 1,342 / 10 = 134.2 cm']);
	assert.equal(tenSymbols[1].spoken, 'The median is halfway between x 5 and x 6 in brackets, the 5th and 6th heights in order: 134.5 cm.');
	for (const line of tenSymbols) assert.ok(!/[₍₎ᵢΣ≤]/.test(line.spoken), `spoken form has symbols: ${line.spoken}`);
	assert.deepEqual(dsay.dataTable(tenFound).rows.map((entry) => entry.cells[1]), ['5th', '1st', '8th', '3rd', '10th', '2nd', '7th', '4th', '9th', '6th']);

	// Shared heights: equal heights stand side by side once lined up, and two of them tie for the mode.
	const shared = run('class-lineup', { type: 'preset', id: 'shared-heights' });
	assert.equal(dsay.statusLine(shared), '9 children, in the order they arrived. Heights from 123 cm to 149 cm.');
	assert.equal(dsay.feedbackLine(dst.reducer(dst.reducer(shared, { type: 'pick', child: 1 }), { type: 'check' })), 'Child 2 (127 cm) has 1 child shorter, 6 taller and 1 the same height. Try a taller child.');
	assert.equal(
		dsay.feedbackLine(dst.reducer(dst.reducer(shared, { type: 'pick', child: 4 }), { type: 'check' })),
		'Child 5 stands in the middle of the arrival line, but no child is shorter and 8 are taller. Line them up first.',
	);
	const sharedFound = dst.reducer(dst.reducer(shared, { type: 'pick', child: 6 }), { type: 'check' });
	assert.equal(dsay.feedbackLine(sharedFound), 'Yes. Child 7 (132 cm) has 4 children shorter and 4 taller, so the median height is 132 cm.');
	assert.deepEqual(dsay.readoutLines(sharedFound), [
		'Mean: (123 + 127 + 127 + 130 + 132 + 136 + 141 + 141 + 149) / 9 = 1,206 / 9 = 134 cm. The tallest children stand further above the median than the shortest stand below it, so the mean sits 2 cm higher.',
		'Mode: 127 cm and 141 cm, each held by 2 children.',
		'Range: 149 − 123 = 26 cm.',
	]);
	const modeRowOf = (state) => dsay.summaryTable(state).rows.find((entry) => entry.header === 'Mode');
	assert.deepEqual(modeRowOf(sharedFound), { header: 'Mode', cells: ['127 cm and 141 cm', 'The most common values, tied'] });
	assert.deepEqual(modeRowOf(found), { header: 'Mode', cells: ['None', 'Every value appears equally often'] });	assert.deepEqual(modeRowOf(dst.initialState('cafe-millionaire')), { header: 'Mode', cells: ['5', 'The most common value'] }, 'no unit on the cafe, as in its readout');
	assert.deepEqual(modeRowOf(run('cafe-millionaire', { type: 'newcomer', on: true }, { type: 'set-value', value: 4 })), { header: 'Mode', cells: ['4 and 5', 'The most common values, tied'] });
	// Equal heights share the first place they take.
	assert.deepEqual(dsay.dataTable(sharedFound).rows.map((entry) => entry.cells[1]), ['7th', '2nd', '6th', '9th', '1st', '4th', '5th', '2nd', '7th']);

	// The cover: before Check, nothing states the median, the mean, the mode, a place or a summary row ("133" may
	// appear, because it is child 1's height in the data table).
	const summaryWords = /median|mean|mode|134|place|5th|summary row|range/i;
	const coveredStates = [
		open,
		run('class-lineup', { type: 'line-up', on: true }),
		...Array.from({ length: 9 }, (_, child) => run('class-lineup', { type: 'pick', child })),
		...Array.from({ length: 9 }, (_, child) => run('class-lineup', { type: 'line-up', on: true }, { type: 'pick', child }, { type: 'check' })),
		run('class-lineup', { type: 'stage', stage: 'numbers' }),
		run('class-lineup', { type: 'check' }),
		// Every preset, loaded fresh or after the last class was solved, with each pick checked, sorted or not.
		...ds.getSetup('class-lineup').presets.flatMap((preset) => {
			const loaded = [dst.initialState('class-lineup'), found].map((from) => dst.reducer(from, { type: 'preset', id: preset.id }));
			const picks = preset.values.flatMap((_, child) => [false, true].map((on) => [{ type: 'line-up', on }, { type: 'pick', child }, { type: 'check' }].reduce(dst.reducer, loaded[0])));
			return [...loaded, ...picks];
		}),
	].filter((state) => dst.isCovered(state));
	assert.ok(coveredStates.length >= 70);
	for (const state of coveredStates) {
		const texts = [
			dsay.statusLine(state),
			...dsay.readoutLines(state),
			...dsay.symbolLines(state).flatMap((line) => [line.text, line.spoken]),
			dsay.dataTable(state).caption,
			...dsay.dataTable(state).headers,
			...dsay.dataTable(state).rows.flatMap((entry) => [entry.header, ...entry.cells]),
			...dsay.summaryTable(state).rows.flatMap((entry) => [entry.header, ...entry.cells]),
			dsay.checkRefusal(state) ?? '',
			dsay.announcementFor(state, { type: 'line-up', on: state.linedUp }),
			dsay.announcementFor(state, { type: 'reset' }),
			dsay.announcementFor(state, { type: 'stage', stage: state.stage }),
			...ds.getSetup('class-lineup').presets.map((preset) => dsay.announcementFor(state, { type: 'preset', id: preset.id })),
		];
		for (const text of texts) assert.ok(!summaryWords.test(text), `covered line-up says: ${text}`);
		// A wrong verdict is allowed "middle" (of the arrival line) but never the median.
		assert.ok(!/median|mean/.test(dsay.feedbackLine(state) ?? ''), dsay.feedbackLine(state));
	}

	// cafe-millionaire.
	const cafe = dst.initialState('cafe-millionaire');
	assert.equal(lines(cafe), '9 customers. Mean: 36 / 9 = 4. Median: 4, the 5th of 9. Mode: 5, held by 3 customers.');
	const rich = run('cafe-millionaire', { type: 'preset', id: 'millionaire' });
	assert.equal(lines(rich), '10 customers. Mean: 1,036 / 10 = 103.6. Median: (4 + 5) / 2 = 4.5, the average of the 5th and 6th. Mode: still 5.');
	assert.equal(dsay.newcomerChange(rich), 'The mean jumped from 4 to 103.6 thousand dollars; the median moved from 4 to 4.5; the mode stayed at 5.');
	assert.equal(dsay.announcementFor(rich, { type: 'newcomer', on: true }), 'The mean jumped from 4 to 103.6 thousand dollars; the median moved from 4 to 4.5; the mode stayed at 5.');
	const neighbor = run('cafe-millionaire', { type: 'preset', id: 'neighbor' });
	assert.equal(lines(neighbor), '10 customers. Mean: 42 / 10 = 4.2. Median: (4 + 5) / 2 = 4.5, the average of the 5th and 6th. Mode: still 5.');
	assert.equal(dsay.newcomerChange(neighbor), 'The mean moved from 4 to 4.2 thousand dollars; the median moved from 4 to 4.5; the mode stayed at 5.');
	// The sentences the mean-vs-median-vs-mode page quotes, so the page and the board can't drift apart.
	const splitMode = run('cafe-millionaire', { type: 'newcomer', on: true }, { type: 'set-value', value: 4 });
	assert.equal(lines(splitMode), '10 customers. Mean: 40 / 10 = 4. Median: (4 + 4) / 2 = 4, the average of the 5th and 6th. Mode: 4 and 5, each held by 3 customers.');
	const centersPage = readText('src/content/docs/statistics/mean-vs-median-vs-mode.mdx');
	for (const [said, pinned] of [
		[lines(splitMode).slice(lines(splitMode).indexOf('Mode: ')), 'Mode: 4 and 5, each held by 3 customers.'],
		[dsay.announcementFor(splitMode, { type: 'set-value', value: 4 }), 'The mean stayed at 4 thousand dollars; the median stayed at 4; the mode changed from 5 to 4 and 5.'],
		[dsay.announcementFor(neighbor, { type: 'preset', id: 'neighbor' }), 'A neighbor (6). The mean moved from 4 to 4.2 thousand dollars; the median moved from 4 to 4.5; the mode stayed at 5.'],
		[dsay.announcementFor(rich, { type: 'newcomer', on: true }), 'The mean jumped from 4 to 103.6 thousand dollars; the median moved from 4 to 4.5; the mode stayed at 5.'],
	]) {
		assert.equal(said, pinned);
		assert.ok(centersPage.includes(`"${pinned}"`), `the mean-vs-median-vs-mode page no longer quotes "${pinned}"`);
	}
	assert.equal(dsay.describeSavings(1000), 'newcomer has 1,000 thousand dollars, a million');
	assert.equal(dsay.describeSavings(6), 'newcomer has 6 thousand dollars');
	assert.equal(dsay.formatSavings(1000), '1,000');
	assert.equal(dsay.laneLabel(1000, ds.getSetup('cafe-millionaire')), '1,000 →');

	// class-spread.
	const spread = run('class-spread', { type: 'distances', on: true });
	assert.deepEqual(dsay.readoutLines(spread), [
		'Mean: 1,206 / 9 = 134 cm.',
		'Distances from the mean, 134 cm: −12, −9, −6, −3, −1, +3, +6, +8 and +14 cm. They add up to 0, so their plain average is always 0.',
		'Squared: 144 + 81 + 36 + 9 + 1 + 9 + 36 + 64 + 196 = 576 cm².',
		'Variance: 576 / 9 = 64 cm². Standard deviation: √64 = 8 cm.',
	]);
	// A mean that isn't whole: the "≈" marks already say the distances are rounded.
	assert.equal(
		dsay.readoutLines(dst.reducer(dst.reducer(spread, { type: 'select', child: 4 }), { type: 'set-value', value: 145 }))[1],
		'Distances from the mean, ≈ 133.67 cm: ≈ −11.67, ≈ −8.67, ≈ −5.67, ≈ −2.67, ≈ −0.67, ≈ +3.33, ≈ +6.33, ≈ +8.33 and ≈ +11.33 cm. They add up to 0, so their plain average is always 0.',
	);
	const tight = dst.reducer(spread, { type: 'preset', id: 'tight-class' });
	assert.equal(
		dsay.readoutLines(tight).slice(2).join(' '),
		'Squared: 36 + 16 + 16 + 4 + 0 + 4 + 16 + 16 + 36 = 144 cm². Variance: 144 / 9 = 16 cm². Standard deviation: √16 = 4 cm. Dashed: σ for Our class was 8 cm; now it is 4 cm.',
	);
	// The child-by-child table names the class that is loaded, never "Our class" for another preset's heights.
	assert.equal(dsay.dataTable(spread).caption, 'Heights, child by child: Our class.');
	assert.equal(dsay.dataTable(tight).caption, 'Heights, child by child: Tight class.');
	assert.equal(dsay.dataTable(run('class-spread', { type: 'preset', id: 'everyone-134' })).caption, 'Heights, child by child: Everyone 134 cm.');
	assert.equal(dsay.dataTable(dst.reducer(tight, { type: 'reset' })).caption, 'Heights, child by child: Our class.');
	assert.equal(dsay.dataTable(run('class-spread', { type: 'select', child: 3 }, { type: 'set-value', value: 131 })).caption, 'Heights, child by child.');
	assert.equal(dsay.dataTable(run('class-box', { type: 'preset', id: 'one-very-tall' })).caption, 'Heights, child by child: One very tall child.');
	assert.deepEqual(dsay.readoutLines(run('class-spread', { type: 'preset', id: 'everyone-134' })), [
		'Every child is 134 cm: every distance is 0, so the variance is 0 and σ = 0 cm.',
		'Dashed: σ for Our class was 8 cm; now it is 0 cm.',
	]);
	// Owner decision 6: the sample versions sit beside σ, never instead of it.
	const sample = run('class-spread', { type: 'sample', on: true });
	assert.deepEqual(dsay.readoutLines(sample).slice(-3), [
		'Variance: 576 / 9 = 64 cm². Standard deviation: √64 = 8 cm.',
		'As a sample of a bigger group, the same mean is written x̄ = 134 cm.',
		'Sample variance: 576 / 8 = 72 cm². s = √72 ≈ 8.49 cm.',
	]);
	assert.equal(
		dsay.announcementFor(sample, { type: 'sample', on: true }),
		'As a sample of a bigger group, the same mean is written x bar = 134 cm. Sample variance: 576 divided by 8 = 72 square centimeters. s = the square root of 72 ≈ 8.49 cm.',
	);
	assert.equal(dsay.announcementFor(dst.reducer(sample, { type: 'sample', on: false }), { type: 'sample', on: false }), 'Sample versions hidden.');
	// With σ = 0 the sample lines still appear, and their switch still speaks.
	const sameSample = run('class-spread', { type: 'preset', id: 'everyone-134' }, { type: 'sample', on: true });
	assert.deepEqual(dsay.sampleLines(sameSample), ['As a sample of a bigger group, the same mean is written x̄ = 134 cm.', 'Sample variance: 0 / 8 = 0 cm². s = √0 = 0 cm.']);
	assert.deepEqual(dsay.readoutLines(sameSample).slice(0, 3), ['Every child is 134 cm: every distance is 0, so the variance is 0 and σ = 0 cm.', ...dsay.sampleLines(sameSample)]);
	assert.equal(dsay.announcementFor(sameSample, { type: 'sample', on: true }), spokenMath(dsay.sampleLines(sameSample).join(' ')));
	assert.equal(dsay.readoutLines(run('class-spread', { type: 'sample', on: true }, { type: 'preset', id: 'tight-class' }))[3], 'Sample variance: 144 / 8 = 18 cm². s = √18 ≈ 4.24 cm.');
	assert.equal(
		dsay.symbolLines(run('class-spread', { type: 'stage', stage: 'symbols' })).at(-1).text,
		"÷ 9 counts every child once, as NumPy's np.std does by default. pandas' .std() divides by 8 and gives ≈ 8.49 cm.",
	);
	// "=" before an exact number, "≈" alone before a rounded one: never "= ≈" and never "gives =".
	assert.deepEqual(
		dsay.symbolLines(run('class-spread', { type: 'select', child: 4 }, { type: 'set-value', value: 145 }, { type: 'stage', stage: 'symbols' })).slice(2).map((line) => line.text),
		['σ = √σ² ≈ 7.45 cm', "÷ 9 counts every child once, as NumPy's np.std does by default. pandas' .std() divides by 8 and gives ≈ 7.91 cm."],
	);
	assert.deepEqual(
		dsay.symbolLines(run('class-spread', { type: 'preset', id: 'everyone-134' }, { type: 'stage', stage: 'symbols' })).slice(2).map((line) => line.text),
		['σ = √σ² = 0 cm', "÷ 9 counts every child once, as NumPy's np.std does by default. pandas' .std() divides by 8 and gives 0 cm."],
	);
	assert.equal(dsay.meanLabel(sample), 'μ = x̄ = 134');
	assert.equal(dsay.spreadLabel('s', { exact: false, value: Math.sqrt(72) }), 's ≈ 8.49');
	// The goal: the mean back at exactly 134 and σ under 8, met only after at least two moves.
	assert.equal(dsay.goalLine(spread), 'Goal: without changing the mean, make σ smaller than 8 cm.');
	assert.equal(dsay.goalStatus(spread), 'The mean is 134 cm, but σ = 8 cm is not smaller than 8 cm yet.');
	const oneMove = run('class-spread', { type: 'select', child: 4 }, { type: 'set-value', value: 145 });
	assert.equal(dsay.goalStatus(oneMove), 'The mean is now ≈ 133.67 cm. Move another child to bring it back to 134 cm.');
	const twoMoves = dst.reducer(dst.reducer(oneMove, { type: 'select', child: 1 }), { type: 'set-value', value: 125 });
	assert.equal(dsay.goalMet(twoMoves), true);
	assert.equal(dsay.goalStatus(twoMoves), 'Done: the mean is still 134 cm and σ ≈ 6.98 cm is smaller than 8 cm.');
	assert.equal(dsay.describeHeight(run('class-spread', { type: 'select', child: 3 }), 131), 'child 4, 131 cm');
	assert.equal(
		dsay.announcementFor(oneMove, { type: 'set-value', value: 145 }),
		'Child 5 is now 145 cm. Mean ≈ 133.67 cm, sigma ≈ 7.45 cm. The mean is now ≈ 133.67 cm. Move another child to bring it back to 134 cm.',
	);

	// class-box: the three steps.
	assert.equal(lines(dst.initialState('class-box')), '9 children make 8 steps from shortest to tallest.');
	assert.equal(lines(run('class-box', { type: 'stage', stage: 'quartiles' })), 'Each quarter is 2 steps: Q1 is the 3rd in line (128 cm), the median the 5th (133 cm), Q3 the 7th (140 cm).');
	assert.equal(
		lines(run('class-box', { type: 'stage', stage: 'box' })),
		'IQR = 140 − 128 = 12 cm. The fences sit 1.5 × 12 = 18 cm beyond the box, at 110 cm and 158 cm. Every child is inside them, so the whiskers reach the shortest (122 cm) and the tallest (148 cm).',
	);
	assert.equal(
		dsay.readoutLines(run('class-box', { type: 'stage', stage: 'box' }, { type: 'preset', id: 'one-very-tall' }))[1],
		'162 cm is above the upper fence (158 cm), so it is drawn as its own dot and the whisker stops at 142 cm.',
	);

	// marks-scaling.
	assert.equal(lines(dst.initialState('marks-scaling')), 'Ana scored 36 out of 50 on test A (72%) and 58 out of 80 on test B (72.5%).');
	assert.equal(
		lines(run('marks-scaling', { type: 'scale', scale: 'minmax' })),
		'Test A: (36 − 21) / (39 − 21) = 15/18 = 5/6 ≈ 0.83. Test B: (58 − 38) / (64 − 38) = 20/26 = 10/13 ≈ 0.77. Min–max says test A.',
	);
	assert.equal(lines(run('marks-scaling', { type: 'scale', scale: 'z' })), 'Test A: (36 − 30) / 6 = 1. Test B: (58 − 50) / 8 = 1. Ana is exactly one standard deviation above the mean on both.');
	const low = run('marks-scaling', { type: 'preset', id: 'low-mark' });
	// On Raw marks the low mark is announced as what shows (gate 2); with a scale picked, as the change in both scores.
	assert.equal(
		dsay.announcementFor(low, { type: 'preset', id: 'low-mark' }),
		'One very low mark on B. Ana scored 36 out of 50 on test A (72%) and 58 out of 80 on test B (72.5%).',
	);
	for (const scale of ['minmax', 'z']) {
		assert.equal(
			dsay.announcementFor(run('marks-scaling', { type: 'scale', scale }, { type: 'preset', id: 'low-mark' }), { type: 'preset', id: 'low-mark' }),
			"One mark of 10 moved both scores for test B: min–max rose from ≈ 0.77 to 48 over 54 = 8 over 9 ≈ 0.89, the z-score fell from 1 to ≈ 0.76. Ana's 58 did not change.",
		);
	}
	assert.equal(
		lines(dst.reducer(low, { type: 'scale', scale: 'minmax' })),
		'Test A: (36 − 21) / (39 − 21) = 15/18 = 5/6 ≈ 0.83. Test B: (58 − 10) / (64 − 10) = 48/54 = 8/9 ≈ 0.89. Min–max says test B.',
	);
	assert.equal(lines(dst.reducer(low, { type: 'scale', scale: 'z' })), 'Test A: (36 − 30) / 6 = 1. Test B: mean ≈ 46.89, σ ≈ 14.70, so z = (58 − 46.89) / 14.70 ≈ 0.76. z says test A.');

	// pumpkin-outliers.
	assert.equal(
		lines(run('pumpkin-outliers', { type: 'preset', id: 'one-giant' })),
		'Q1 = 5 kg, Q3 = 7 kg, IQR = 2 kg, so the upper fence is 7 + 3 = 10 kg. The 30 kg pumpkin is past it: the IQR rule flags it. Mean ≈ 8.44 kg, σ ≈ 7.68 kg, so its z-score is ≈ 2.81: flagged at |z| > 2, not at |z| > 3.',
	);
	assert.equal(
		dsay.readoutLines(run('pumpkin-outliers', { type: 'preset', id: 'one-giant' }, { type: 'cutoff', cutoff: 3 })).at(-1),
		'With 9 pumpkins no z-score can reach √8 ≈ 2.83, however heavy the giant, so |z| > 3 can never flag anything here.',
	);
	assert.equal(
		dsay.readoutLines(run('pumpkin-outliers', { type: 'preset', id: 'two-giants' }))[1],
		'Mean 11 kg, σ ≈ 10.19 kg, each z ≈ 1.87. Neither passes |z| > 2: the two giants hide each other. The IQR rule still flags both.',
	);
	// Masking needs something to hide: one 8 kg giant isn't flagged (z ≈ 1.73), so two of them don't "hide each other";
	// one 9 kg giant is (z ≈ 2.11), so two of them do.
	assert.equal(
		dsay.readoutLines(run('pumpkin-outliers', { type: 'preset', id: 'two-giants' }, { type: 'set-value', value: 8 }))[1],
		'Mean ≈ 6.11 kg, σ ≈ 1.29 kg, each z ≈ 1.47. Neither passes |z| > 2. The IQR rule flags neither.',
	);
	assert.match(dsay.readoutLines(run('pumpkin-outliers', { type: 'preset', id: 'two-giants' }, { type: 'set-value', value: 9 }))[1], /Neither passes \|z\| > 2: the two giants hide each other\./);
	// Before a giant is in, the ninth pumpkin is ordinary and isn't called a giant.
	assert.equal(dsay.statusLine(dst.initialState('pumpkin-outliers')), '9 pumpkins at the village fair. The ninth pumpkin weighs 8 kg.');
	assert.equal(dsay.statusLine(run('pumpkin-outliers', { type: 'preset', id: 'one-giant' })), '9 pumpkins at the village fair. The giant weighs 30 kg.');
	assert.equal(dsay.statusLine(run('pumpkin-outliers', { type: 'preset', id: 'two-giants' })), '9 pumpkins at the village fair. The two giants weigh 30 kg each.');
	assert.equal(dsay.readoutLines(dst.initialState('pumpkin-outliers'))[1], 'Every pumpkin is inside the fences (2 kg to 10 kg) and every |z| is at most ≈ 1.73: nothing is flagged.');
	assert.equal(dsay.readoutLines(run('pumpkin-outliers', { type: 'set-value', value: 10 }))[1], "On the fence is not past it: the IQR rule doesn't flag 10 kg, but z ≈ 2.34 passes |z| > 2.");
	assert.equal(dsay.describeGiant(run('pumpkin-outliers', { type: 'preset', id: 'two-giants' }), 30), 'both giant pumpkins, 30 kg');
	assert.equal(dsay.describeGiant(dst.initialState('pumpkin-outliers'), 30), 'giant pumpkin, 30 kg');
	assert.equal(dsay.laneLabel(45, ds.getSetup('pumpkin-outliers')), '45 kg →');

	// Answer gating (decision 0015, amended 2026-11-25): before the reader commits, no readout, announcement or table
	// row answers a prediction the page asks, folded or not.
	const summaryOf = (state) => dsay.summaryTable(state).rows.map((entry) => [entry.header, ...entry.cells].join(' | '));
	const headersOf = (state) => dsay.summaryTable(state).rows.map((entry) => entry.header);
	// Gate 1, class-box: the quartile rows wait for the Quartiles step, the IQR and fences for Box plot.
	assert.deepEqual(dsay.BOX_SUMMARY_ROWS, {
		'line-up': ['Smallest', 'Largest'],
		quartiles: ['Smallest', 'Q1', 'Median', 'Q3', 'Largest'],
		box: ['Smallest', 'Q1', 'Median', 'Q3', 'Largest', 'IQR', 'Fences'],
	});
	const boxOpen = dst.initialState('class-box');
	assert.deepEqual(summaryOf(boxOpen), ['Smallest | 122 cm | The 1st in order', 'Largest | 148 cm | The 9th in order']);
	assert.ok(!summaryOf(boxOpen).some((text) => /128|133|140|Q1/.test(text)), 'the Line-up step gives no quartile away');
	assert.deepEqual(summaryOf(run('class-box', { type: 'stage', stage: 'quartiles' })), [
		'Smallest | 122 cm | The 1st in order',
		"Q1 | 128 cm | A quarter of the way along the line (NumPy's linear method)",
		'Median | 133 cm | Halfway along the line',
		'Q3 | 140 cm | Three quarters of the way along the line',
		'Largest | 148 cm | The 9th in order',
	]);
	assert.deepEqual(summaryOf(run('class-box', { type: 'stage', stage: 'box' })), [
		'Smallest | 122 cm | The 1st in order',
		"Q1 | 128 cm | A quarter of the way along the line (NumPy's linear method)",
		'Median | 133 cm | Halfway along the line',
		'Q3 | 140 cm | Three quarters of the way along the line',
		'Largest | 148 cm | The 9th in order',
		'IQR | 12 cm | Q3 − Q1',
		'Fences | 110 cm and 158 cm | 1.5 × IQR below Q1 and above Q3',
	]);
	for (const stage of ['line-up', 'quartiles', 'box']) {
		const ours = run('class-box', { type: 'stage', stage });
		const tall = run('class-box', { type: 'preset', id: 'one-very-tall' }, { type: 'stage', stage });
		assert.deepEqual(headersOf(ours), dsay.BOX_SUMMARY_ROWS[stage]);
		assert.deepEqual(headersOf(tall), dsay.BOX_SUMMARY_ROWS[stage]);
		// One very tall child: only Largest moves.
		assert.deepEqual(summaryOf(tall), summaryOf(ours).map((text) => (text.startsWith('Largest') ? 'Largest | 162 cm | The 9th in order' : text)));
	}
	// Gate 1 filters only class-box: pumpkin-outliers keeps its quartile rows at the opening and with every giant preset.
	const pumpkinHeaders = ['Q1', 'Q3', 'IQR', 'Fences', 'Mean, μ', 'Standard deviation, σ', "Giant's z-score"];
	assert.deepEqual(headersOf(dst.initialState('pumpkin-outliers')), pumpkinHeaders);
	for (const preset of ds.getSetup('pumpkin-outliers').presets) assert.deepEqual(headersOf(run('pumpkin-outliers', { type: 'preset', id: preset.id })), pumpkinHeaders, preset.id);
	// Gate 2, marks-scaling: each scale shows only the numbers its own readout uses; Raw shows a note instead.
	assert.deepEqual(dsay.SCALING_SUMMARY_ROWS, { raw: [], minmax: ['ends'], z: ['mean', 'sd'] });
	const scaled = (scale, ...more) => run('marks-scaling', { type: 'scale', scale }, ...more);
	for (const preset of ['two-tests', 'low-mark']) assert.deepEqual(summaryOf(scaled('raw', { type: 'preset', id: preset })), [], preset);
	assert.equal(dsay.summaryNote(dst.initialState('marks-scaling')), "Each test's summary appears when you pick Min–max (0 to 1) or z-scores under Scale.");
	assert.deepEqual(summaryOf(scaled('minmax')), ['Test A lowest and highest | 21 and 39 | The ends min–max scaling uses', 'Test B lowest and highest | 38 and 64 | The ends min–max scaling uses']);
	assert.deepEqual(summaryOf(scaled('z')), [
		'Test A mean, μ | 30 | The sum, 270, divided by 9',
		'Test A standard deviation, σ | 6 | Dividing by n (np.std)',
		'Test B mean, μ | 50 | The sum, 450, divided by 9',
		'Test B standard deviation, σ | 8 | Dividing by n (np.std)',
	]);
	assert.deepEqual(summaryOf(scaled('minmax', { type: 'preset', id: 'low-mark' })), [
		'Test A lowest and highest | 21 and 39 | The ends min–max scaling uses',
		'Test B lowest and highest | 10 and 64 | The ends min–max scaling uses',
	]);
	assert.deepEqual(summaryOf(scaled('z', { type: 'preset', id: 'low-mark' })).slice(2), [
		'Test B mean, μ | ≈ 46.89 | The sum, 422, divided by 9',
		'Test B standard deviation, σ | ≈ 14.70 | Dividing by n (np.std)',
	]);
	for (const scale of ['minmax', 'z']) assert.equal(dsay.summaryNote(scaled(scale)), null, scale);
	for (const id of ds.SETUP_IDS.filter((setupId) => setupId !== 'marks-scaling')) assert.equal(dsay.summaryNote(dst.initialState(id)), null, id);
	// Gate 3, pumpkin-outliers: the |z| > 3 ceiling waits until a giant is in, so the opening doesn't answer it.
	const cutoff3 = { type: 'cutoff', cutoff: 3 };
	assert.deepEqual(dsay.readoutLines(run('pumpkin-outliers', cutoff3)), [
		'Q1 = 5 kg, Q3 = 7 kg, IQR = 2 kg, so the upper fence is 7 + 3 = 10 kg.',
		'Every pumpkin is inside the fences (2 kg to 10 kg) and every |z| is at most ≈ 1.73: nothing is flagged.',
	]);
	assert.equal(
		dsay.announcementFor(run('pumpkin-outliers', cutoff3), cutoff3),
		// The cutoff and the z verdict only: the fences and the IQR rule don't change with the cutoff.
		'Flagging when the size of z is above 3. Every pumpkin is inside the fences (2 kg to 10 kg) and every z, ignoring its sign, is at most ≈ 1.73: nothing is flagged.',
	);
	const ceiling = 'With 9 pumpkins no z-score can reach √8 ≈ 2.83, however heavy the giant, so |z| > 3 can never flag anything here.';
	const twoCeiling = "With 9 pumpkins and two equal giants, neither giant's z-score can reach √3.5 ≈ 1.87, however heavy they are, so |z| > 3 can never flag anything here.";
	const saysCeiling = (state) => dsay.readoutLines(state).some((line) => line.includes('can never'));
	assert.equal(dsay.readoutLines(run('pumpkin-outliers', { type: 'preset', id: 'one-giant' }, cutoff3)).at(-1), ceiling);
	assert.equal(dsay.readoutLines(run('pumpkin-outliers', { type: 'preset', id: 'two-giants' }, cutoff3)).at(-1), twoCeiling, 'two giants get their own, tighter ceiling');
	assert.equal(dsay.readoutLines(run('pumpkin-outliers', { type: 'preset', id: 'two-giants' }, cutoff3, { type: 'set-value', value: 60 })).at(-1), twoCeiling, 'the same at any weight');
	assert.equal(dsay.readoutLines(run('pumpkin-outliers', cutoff3, { type: 'set-value', value: 9 })).at(-1), ceiling, 'a 9 kg giant counts as tried');
	// No latch: moving back to 8 kg, or pressing No giant, is the opening view again, so the sentence goes with it.
	assert.ok(!saysCeiling(run('pumpkin-outliers', cutoff3, { type: 'set-value', value: 9 }, { type: 'set-value', value: 8 })));
	assert.ok(!saysCeiling(run('pumpkin-outliers', { type: 'preset', id: 'one-giant' }, cutoff3, { type: 'preset', id: 'no-giant' })));

	// "Table view" (decision 0017): the reducer owns the switch, Reset closes it, and every other control leaves it alone.
	for (const id of ds.SETUP_IDS) {
		assert.equal(dst.initialState(id).tableOpen, false, id);
		const opened = run(id, { type: 'table', open: true });
		assert.equal(opened.tableOpen, true, id);
		assert.equal(dst.reducer(opened, { type: 'table', open: false }).tableOpen, false, id);
		assert.equal(dst.reducer(opened, { type: 'reset' }).tableOpen, false, id);
		const setup = ds.getSetup(id);
		const keepers = [
			...setup.presets.map((preset) => ({ type: 'preset', id: preset.id })),
			...setup.stages.map((stage) => ({ type: 'stage', stage })),
			{ type: 'pick', child: 4 }, { type: 'check' }, { type: 'scale', scale: 'z' }, { type: 'cutoff', cutoff: 3 },
		];
		for (const action of keepers) assert.equal(dst.reducer(opened, action).tableOpen, true, `${id}: ${action.type} closed the table`);
	}
	// Each board's body, word for word, and the announcement on and off.
	const foldSays = (state) => dsay.tableFoldSentence(state);
	const lineupOpen = dst.initialState('class-lineup');
	const lineupFound = run('class-lineup', { type: 'pick', child: 0 }, { type: 'check' });
	assert.equal(lineupFound.checked, true, 'child 1 is the middle of Our class');
	assert.equal(foldSays(lineupOpen), 'It lists the 9 children in the order they arrived, with their heights. The summary appears when you find the middle of the class.');
	assert.ok(foldSays(lineupOpen).endsWith(dsay.coveredText()), 'the before-Check body ends with the covered line itself');
	for (const word of ['median', 'mean', 'mode', '133', '134', 'places in line']) assert.ok(!foldSays(lineupOpen).includes(word), `the covered fold says "${word}"`);
	assert.equal(foldSays(lineupFound), 'It lists the 9 children in the order they arrived, with their heights and places in line, and then the summary.');
	assert.equal(foldSays(run('class-lineup', { type: 'preset', id: 'ten-children' })), 'It lists the 10 children in the order they arrived, with their heights. The summary appears when you find the middle of the class.');
	assert.equal(
		foldSays(run('class-lineup', { type: 'preset', id: 'ten-children' }, { type: 'pick', child: 0 }, { type: 'check' }, { type: 'check' }, { type: 'show-answer' })),
		'It lists the 10 children in the order they arrived, with their heights and places in line, and then the summary.',
	);
	assert.equal(foldSays(dst.initialState('cafe-millionaire')), 'It lists the 9 customers, with their savings, and then the summary.');
	assert.equal(foldSays(run('cafe-millionaire', { type: 'newcomer', on: true })), 'It lists the 10 customers, with their savings, and then the summary.');
	for (const state of [dst.initialState('class-spread'), run('class-spread', { type: 'preset', id: 'tight-class' }), ...['line-up', 'quartiles', 'box'].map((stage) => run('class-box', { type: 'stage', stage }))]) {
		assert.equal(foldSays(state), 'It lists the 9 children, with their heights and places in line, and then the summary.');
	}
	const marksRaw = dst.initialState('marks-scaling');
	assert.equal(foldSays(marksRaw), "It lists the 9 marks on each test, lowest first. Each test's summary appears when you pick Min–max (0 to 1) or z-scores under Scale.");
	assert.ok(foldSays(marksRaw).endsWith(dsay.summaryNote(marksRaw)), 'the Raw body ends with the summary note itself');
	for (const scale of ['minmax', 'z']) assert.equal(foldSays(run('marks-scaling', { type: 'scale', scale })), 'It lists the 9 marks on each test, lowest first, and then the summary.');
	assert.equal(foldSays(dst.initialState('pumpkin-outliers')), 'It lists the 9 pumpkins, with their weights, and then the summary.');
	assert.equal(
		dsay.announcementFor(run('cafe-millionaire', { type: 'table', open: true }), { type: 'table', open: true }),
		'Table shown under the switch. It lists the 9 customers, with their savings, and then the summary.',
	);
	assert.equal(dsay.announcementFor(dst.initialState('cafe-millionaire'), { type: 'table', open: false }), 'Table hidden.');
	// The tables print and read the same: before Check there is no Summary table at all, and Raw shows only its note.
	assert.deepEqual(dsay.summaryTable(lineupOpen).rows, []);
	assert.equal(dsay.summaryNote(lineupOpen), null, 'before Check the reason is the covered line in the canvas, not a note in the fold');
	// Your pick for the middle keeps bare names: heights in the names grew the tray by 96px at 375px, past the 48px
	// allowed, so the table behind Table view is the screen-reader path to each height (decision 0017).
	const pickLabels = (state) => dsay.childOptions(state).map((option) => option.label);
	assert.deepEqual(pickLabels(lineupOpen), ['Child 1', 'Child 2', 'Child 3', 'Child 4', 'Child 5', 'Child 6', 'Child 7', 'Child 8', 'Child 9']);
	assert.equal(pickLabels(run('class-lineup', { type: 'preset', id: 'ten-children' })).at(-1), 'Child 10');
	assert.ok(!('pickOptions' in dsay), 'the pick radios have one source of names, childOptions');
	// No state may throw from the switch: every setup, opening, after Check, each preset, stage, scale and cutoff.
	for (const id of ds.SETUP_IDS) {
		const setup = ds.getSetup(id);
		const reached = [
			dst.initialState(id),
			run(id, { type: 'pick', child: 0 }, { type: 'check' }, { type: 'check' }, { type: 'show-answer' }),
			...setup.presets.map((preset) => run(id, { type: 'preset', id: preset.id })),
			...setup.stages.map((stage) => run(id, { type: 'stage', stage })),
			...['raw', 'minmax', 'z'].map((scale) => run(id, { type: 'scale', scale })),
			...[2, 3].map((cutoff) => run(id, { type: 'cutoff', cutoff })),
			...setup.presets.flatMap((preset) => ['raw', 'minmax', 'z'].map((scale) => run(id, { type: 'preset', id: preset.id }, { type: 'scale', scale }))),
			...setup.presets.map((preset) => run(id, { type: 'preset', id: preset.id }, { type: 'cutoff', cutoff: 3 })),
		];
		for (const state of reached) assertTableFoldSays(`DescriptiveStats ${id}`, (open) => dsay.announcementFor(state, { type: 'table', open }));
	}

	// Board labels match the notation registry's symbols for μ, σ and z (decision 0009).
	const { NOTATION } = await import('../src/data/notation.mjs');
	const notationSay = Object.fromEntries(NOTATION.map((entry) => [entry.key, entry.say]));
	assert.equal(notationSay.mu, '"mu"');
	assert.equal(notationSay.sigma, '"sigma"');
	assert.ok(dsay.symbolLines(run('class-spread', { type: 'stage', stage: 'symbols' }))[0].spoken.startsWith('mu,'));
	assert.ok(dsay.symbolLines(run('class-spread', { type: 'stage', stage: 'symbols' }))[2].spoken.startsWith('sigma,'));

	// Every reachable sentence: American spelling, no em dash, and never the banned word.
	const banned = new RegExp(['pro', 'mpt'].join(''), 'i');
	const british = /standardis|normalis|summaris|colour|centre|grey|metre\b/i;
	let swept = 0;
	for (const id of ds.SETUP_IDS) {
		const setup = ds.getSetup(id);
		const actions = [
			{ type: 'line-up', on: true }, { type: 'pick', child: 0 }, { type: 'pick', child: 4 }, { type: 'check' }, { type: 'show-answer' },
			{ type: 'select', child: 2 }, { type: 'distances', on: true }, { type: 'sample', on: true }, { type: 'newcomer', on: true }, { type: 'newcomer', on: false },
			...['raw', 'minmax', 'z'].map((scale) => ({ type: 'scale', scale })), { type: 'cutoff', cutoff: 3 }, { type: 'cutoff', cutoff: 2 },
			...setup.stages.map((stage) => ({ type: 'stage', stage })), ...setup.presets.map((preset) => ({ type: 'preset', id: preset.id })), { type: 'reset' },
			// Line-up presets: each class's wrong, shown and right verdicts and its stages after Check.
			...(setup.kind === 'lineup'
				? setup.presets.flatMap((preset) => {
						const load = [{ type: 'reset' }, { type: 'preset', id: preset.id }];
						const after = setup.stages.map((stage) => ({ type: 'stage', stage }));
						const shown = [{ type: 'pick', child: 4 }, { type: 'check' }, { type: 'check' }, { type: 'show-answer' }];
						const everyPick = preset.values.flatMap((_, child) => [{ type: 'pick', child }, { type: 'check' }]);
						return [...load, ...shown, ...after, ...load, ...everyPick, ...after];
					})
				: []),
			...(setup.slider ? [setup.slider.min, setup.slider.max].map((value) => ({ type: 'set-value', value })) : []),
		];
		let state = dst.initialState(id);
		for (const action of [...actions, ...actions]) {
			state = dst.reducer(state, action);
			const texts = [
				dsay.statusLine(state), dsay.feedbackLine(state) ?? '', dsay.goalLine(state) ?? '', dsay.goalStatus(state) ?? '', ...dsay.readoutLines(state),
				...dsay.symbolLines(state).flatMap((line) => [line.text, line.spoken]), dsay.announcementFor(state, action), dsay.boardLabel(setup),
				...[dsay.dataTable(state), dsay.summaryTable(state)].flatMap((table) => [table.caption, ...table.headers, ...table.rows.flatMap((entry) => [entry.header, ...entry.cells])]),
				...Object.values(dsay.CONTROL_LABELS), ...Object.values(dsay.STAGE_LABELS), ...Object.values(dsay.SCALE_LABELS), dsay.axisUnit(state),
			];
			for (const text of texts) {
				assert.equal(typeof text, 'string');
				assert.ok(!banned.test(text) && !british.test(text) && !text.includes('—'), `${id} after ${action.type}: ${text}`);
				assert.ok(!/undefined|NaN|null/.test(text), `${id} after ${action.type}: ${text}`);
				assert.ok(!/= ≈|gives =/.test(text), `${id} after ${action.type}: ${text}`);
				swept += 1;
			}
		}
	}
	assert.ok(swept > 2000, `swept ${swept} strings`);
}

// ---- DescriptiveStats chart (chart.ts) ----
// What the drawing shows: no mean or median before the middle child is found, no blue on the line-up page, values
// past the axis in the lane, and the box plot's whisker stopping at the last child inside the fences.
{
	const dc = await import('../src/components/react/descriptiveStats/chart.ts');
	const dst = await import('../src/components/react/descriptiveStats/state.ts');
	const { readdirSync } = await import('node:fs');
	const run = (setupId, ...actions) => actions.reduce(dst.reducer, dst.initialState(setupId));
	const numbersStage = { type: 'stage', stage: 'numbers' };

	const covered = dc.chartRows(run('class-lineup', numbersStage, { type: 'pick', child: 6 }))[0];
	assert.equal(covered.mean, null);
	assert.equal(covered.median, null);
	assert.deepEqual(covered.spans, []);
	assert.deepEqual(covered.dots.map((dot) => dot.look), [false, false, false, false, false, false, true, false, false], 'the pick is the one ochre dot');
	assert.ok(covered.dots.every((dot) => dot.text === null), 'no place numbers before Check');
	const found = dc.chartRows(run('class-lineup', numbersStage, { type: 'pick', child: 0 }, { type: 'check' }))[0];
	assert.equal(found.mean.label, 'mean 134');
	assert.equal(found.median.label, 'median 133');
	assert.deepEqual(found.spans, [], 'no blue on the line-up page');
	assert.equal(found.reserve, 2, 'room for the shared-heights preset, whose equal heights stack two high');
	assert.deepEqual(dc.lineUpBars(run('class-lineup', { type: 'line-up', on: true })).map((bar) => bar.slot), [4, 0, 6, 2, 8, 1, 5, 3, 7]);

	const rich = dc.chartRows(run('cafe-millionaire', { type: 'preset', id: 'millionaire' }))[0];
	assert.equal(rich.mean.lane, true);
	assert.equal(rich.mean.label, 'mean 103.6 →');
	assert.deepEqual(rich.dots.filter((dot) => dot.lane).map((dot) => dot.text), ['1,000 →']);
	assert.deepEqual(rich.modeTags, [{ x: 50, row: 3 }]);

	const sample = dc.chartRows(run('class-spread', { type: 'sample', on: true }, { type: 'preset', id: 'tight-class' }))[0];
	assert.deepEqual(sample.spans.map((span) => [span.kind, span.label]), [['sigma', 'σ = 4'], ['sample', 's ≈ 4.24'], ['ghost', 'Before: σ = 8']]);
	assert.equal(sample.mean.label, 'μ = x̄ = 134');

	const tall = dc.chartRows(run('class-box', { type: 'stage', stage: 'box' }, { type: 'preset', id: 'one-very-tall' }))[0];
	assert.equal(tall.box.high, ((142 - 110) / 60) * 100, 'the whisker stops at 142 cm');
	assert.deepEqual(tall.box.fences, [0, 80]);
	assert.equal(tall.dots[4].iqrFlag, true);
	assert.deepEqual(dc.chartRows(dst.initialState('class-box'))[0].dots.map((dot) => dot.text), ['5', '1', '7', '3', '9', '2', '6', '4', '8']);

	const giants = dc.chartRows(run('pumpkin-outliers', { type: 'preset', id: 'two-giants' }, { type: 'set-value', value: 45 }))[0];
	assert.deepEqual(giants.dots.filter((dot) => dot.lane).map((dot) => [dot.text, dot.iqrFlag, dot.zFlag]), [['45 kg →', true, false], ['45 kg →', true, false]]);
	assert.deepEqual(giants.dots.filter((dot) => dot.lane).map((dot) => dc.flagTagsShown(dot, giants.dots)), [{ iqr: true, z: false }, { iqr: true, z: false }], 'lane arrows sit side by side, so each keeps its tag');
	// Two 30 kg giants stack at one x: both keep their rings, and only the top one carries the "IQR" tag, so the
	// lower tag never sits under the upper ring.
	const stacked = dc.chartRows(run('pumpkin-outliers', { type: 'preset', id: 'two-giants' }))[0];
	const flagged = stacked.dots.filter((dot) => dot.iqrFlag);
	assert.equal(flagged.length, 2);
	assert.ok(flagged.every((dot) => !dot.lane && dot.x === flagged[0].x), 'the giants share an x');
	const top = Math.max(...flagged.map((dot) => dot.row));
	assert.deepEqual(flagged.map((dot) => [dot.row === top, dc.flagTagsShown(dot, stacked.dots).iqr]), flagged.map((dot) => [dot.row === top, dot.row === top]), 'one IQR tag, on the top giant');
	const oneGiant = dc.chartRows(run('pumpkin-outliers', { type: 'preset', id: 'one-giant' }))[0];
	assert.deepEqual(oneGiant.dots.filter((dot) => dot.iqrFlag).map((dot) => dc.flagTagsShown(dot, oneGiant.dots).iqr), [true], 'a lone flagged dot keeps its tag');
	const zAndIqr = { key: 'a', x: 90, row: 0, lane: false, text: null, look: false, iqrFlag: true, zFlag: true };
	const above = { ...zAndIqr, key: 'b', row: 1, zFlag: false };
	assert.deepEqual(dc.flagTagsShown(zAndIqr, [zAndIqr, above]), { iqr: false, z: true }, 'each flag is judged on its own: z stays when only IQR repeats above');
	const dotPlot = readText('src/components/react/descriptiveStats/DotPlot.tsx');
	assert.ok(dotPlot.includes('const tags = flagTagsShown(dot, stack);') && dotPlot.includes('<Dot key={dot.key} dot={dot} stack={onAxis} />'), 'DotPlot draws on-axis tags through flagTagsShown');
	const zRows = dc.chartRows(run('marks-scaling', { type: 'scale', scale: 'z' }));
	assert.deepEqual(zRows.map((row) => row.zTicks.map((tick) => tick.kind)), [['mean', 'sigma', 'sigma'], ['mean', 'sigma', 'sigma']]);
	assert.deepEqual(dc.chartRows(dst.initialState('marks-scaling')).map((row) => row.zTicks.length), [0, 0], 'pink and blue only on the z scale');

	// The board's files never render KaTeX (decision 0007).
	const files = ['src/components/react/DescriptiveStats.tsx', ...readdirSync('src/components/react/descriptiveStats').map((name) => `src/components/react/descriptiveStats/${name}`)];
	for (const file of files) assert.ok(!readText(file).includes('<LaTeX'), `${file} renders KaTeX`);
	const descBoard = readText('src/components/react/DescriptiveStats.tsx');
	assert.ok(descBoard.includes('useCommittedSlider') && /const send = useCallback\(\s*\(action: Action\) => \{\s*sliderGuard\.interrupt\(\);/.test(descBoard), 'every non-slider action interrupts the shared slider guard first');
}

// ---- Large screens: label layouts run at the plane's base size (decision 0025) ----
// Above 1920px the planes sit at their caps (440px and 400px at the base size) times the board scale. The boards place
// labels at layoutPlaneSize(drawn size, scale), so the layouts below must return exactly what they return at the base
// size: every reachable state at the 3840px scale, and the states the pages walk through at two more scales.
const { layoutPlaneSize } = await import('../src/components/react/boardScale.ts');
const LARGE_SCREEN_SCALE = 1.5;
const PAGE_WALK_SCALES = [1.25, 2];
assert.equal(layoutPlaneSize(660, 1.5), 440);
assert.equal(layoutPlaneSize(343, 1), 343);
assert.throws(() => layoutPlaneSize(400, 0), /scale must be positive/);
assert.throws(() => layoutPlaneSize(0, 1.5), /wider than 0px/);
// The planes call the layouts through layoutPlaneSize, so the asserts below test the boards' own call.
{
	const curvePlane = readText('src/components/react/functionCurve/CurvePlane.tsx');
	assert.ok(curvePlane.includes('const layoutSize = layoutPlaneSize(size, scale);'), 'CurvePlane lays labels out at the base size');
	assert.ok(curvePlane.includes('numberedValues(state, layoutSize, marks)') && curvePlane.includes('planeLabels(state, layoutSize)'), 'CurvePlane numbers the axes and places labels at the base size');
	assert.ok(!/(numberedValues|planeLabels)\(state, size\b/.test(curvePlane), 'CurvePlane never lays out at the drawn size');
	const strip = readText('src/components/react/functionCurve/SlopeStrip.tsx');
	assert.ok(strip.includes('scaleOf(x, y, layoutPlaneSize(width, boardScale), layoutPlaneSize(height, boardScale))'), 'SlopeStrip offsets its labels in base px');
	const vectorPlane = readText('src/components/react/vectorBoard/VectorPlane.tsx');
	assert.ok(vectorPlane.includes('placedLabels(state, layoutPlaneSize(size, boardScale))'), 'VectorPlane places labels at the base size');
	assert.ok(!/placedLabels\(state, size\b/.test(vectorPlane), 'VectorPlane never places labels at the drawn size');
	for (const [file, constant] of [['functionCurve/CurvePlane.tsx', 'LABEL_SIZE * scale'], ['functionCurve/SlopeStrip.tsx', 'LABEL_SIZE * boardScale'], ['vectorBoard/VectorPlane.tsx', 'LABEL_SIZE * boardScale']]) {
		assert.ok(readText(`src/components/react/${file}`).includes(`size={${constant}}`), `${file} draws its labels at their base size times the scale`);
	}
	const css = readText('src/styles/components.css');
	assert.ok(/\.ms-vec-plane \{[^}]*max-inline-size: 27\.5rem;/.test(css), "VectorBoard2D's plane cap is 440px at the base size, in rem");
	assert.ok(/\.ms-fncurve-plane \{[^}]*max-inline-size: 25rem;/.test(css) && /\.ms-fncurve-strip \{[^}]*max-inline-size: 25rem;/.test(css), "FunctionCurve's plane and strip caps are 400px at the base size, in rem");
}
// Every Mafs board scales its px: it imports useBoardScale, and every height, Text size and line weight it hands to a
// Mafs element (or the shared Segment) is scaled. A height may be a measured size, never a literal or a bare constant;
// a size or weight must mention the scale. Local helpers (Arrow, Ball) take base px and scale where they draw.
{
	const { readdirSync } = await import('node:fs');
	const MAFS_ELEMENTS = /^(Mafs|Text|Vector|Circle|Ellipse|Polygon|Polyline|Point|Segment|Plot\.\w+|Line\.\w+)$/;
	/** Each JSX element's name and its attributes' source text, braces balanced, so arrow functions inside props don't end it. */
	function* jsxElements(source) {
		const opening = /<([A-Z][\w.]*)/g;
		for (let match = opening.exec(source); match; match = opening.exec(source)) {
			let depth = 0;
			let index = opening.lastIndex;
			for (; index < source.length; index++) {
				const character = source[index];
				if (character === '{') depth++;
				else if (character === '}') depth--;
				else if (character === '>' && depth === 0) break;
			}
			yield { name: match[1], attributes: source.slice(opening.lastIndex, index) };
		}
	}
	/** The expression inside `name={...}` at the attributes' top level, or null. */
	function attributeExpression(attributes, name) {
		const start = new RegExp(`(?:^|\\s)${name}=\\{`).exec(attributes);
		if (!start) return null;
		let depth = 1;
		let index = start.index + start[0].length;
		const from = index;
		for (; index < attributes.length && depth > 0; index++) {
			if (attributes[index] === '{') depth++;
			else if (attributes[index] === '}') depth--;
		}
		return attributes.slice(from, index - 1).trim();
	}
	const files = readdirSync('src/components/react', { recursive: true }).filter((file) => file.endsWith('.tsx')).map((file) => `src/components/react/${file.replaceAll('\\', '/')}`);
	const mafsFiles = files.filter((file) => readText(file).includes('<Mafs'));
	assert.deepEqual(mafsFiles.map((file) => file.replace('src/components/react/', '')).sort(), [
		'BayesTheorem.tsx',
		'LinearRegression.tsx',
		'NormalDistribution.tsx',
		'functionCurve/CurvePlane.tsx',
		'functionCurve/SlopeStrip.tsx',
		'normalDistribution/ZBoard.tsx',
		'vectorBoard/VectorPlane.tsx',
	]);
	let checkedProps = 0;
	for (const file of mafsFiles) {
		const source = readText(file);
		assert.ok(/^import useBoardScale from "\.\.?\/(?:\.\.\/)?useBoardScale\.ts";$/m.test(source), `${file} renders Mafs but doesn't import useBoardScale`);
		for (const { name, attributes } of jsxElements(source)) {
			if (!MAFS_ELEMENTS.test(name)) continue;
			const props = [['weight', name], ...(name === 'Text' ? [['size', name]] : []), ...(name === 'Mafs' ? [['height', name]] : [])];
			for (const [prop] of props) {
				const expression = attributeExpression(attributes, prop);
				if (expression === null) continue;
				checkedProps++;
				assert.ok(!/^-?\d+(\.\d+)?$/.test(expression), `${file}: <${name} ${prop}={${expression}}> is a px literal; name it and multiply by useBoardScale()`);
				assert.ok(!/^[A-Z][A-Z0-9_]*$/.test(expression), `${file}: <${name} ${prop}={${expression}}> is unscaled; multiply it by useBoardScale()`);
				if (prop !== 'height') assert.ok(/scale/i.test(expression), `${file}: <${name} ${prop}={${expression}}> doesn't scale with the board`);
			}
		}
	}
	assert.ok(checkedProps > 60, `found ${checkedProps} Mafs heights, sizes and weights`);
	// The checker catches what it is meant to.
	const sample = '<Mafs height={360}><Plot.OfX y={(x) => x > 0 ? x : 0} weight={2.5} /><Text size={LABEL_SIZE * scale}>a</Text></Mafs>';
	const found = [...jsxElements(sample)].map(({ name, attributes }) => [name, attributeExpression(attributes, name === 'Mafs' ? 'height' : name === 'Text' ? 'size' : 'weight')]);
	assert.deepEqual(found, [['Mafs', '360'], ['Plot.OfX', '2.5'], ['Text', 'LABEL_SIZE * scale']]);
}

// ---- VectorBoard2D plane labels, shared by both VectorBoard2D sections ----
// Labels are checked at the narrowest plane (about 270px on a 320px phone) and the widest (440px), as fitLabel draws them.
const PLANE_SIZES = [270, 440];
const vectorModel = await import('../src/components/react/vectorBoard/model.ts');
/** The box a fitted label (`at` and `attach`, as fitLabel returns them) covers, in grid units. */
const fittedLabelBox = (fitted, text, size) => {
	const [left, right] = vectorModel.fittedLabelSpan(fitted, text, size);
	const [, halfHeight] = vectorModel.labelHalfSize(text, size);
	return { left, right, bottom: fitted.at[1] - halfHeight, top: fitted.at[1] + halfHeight };
};
/** The box a plane label covers once fitLabel has placed it, in grid units. */
const labelBox = (label, size) => fittedLabelBox(vectorModel.fitLabel(label.at, label.away, label.text, size), label.text, size);
const labelFits = (label, size) => {
	const box = labelBox(label, size);
	const reach = vectorModel.labelReach(size) + 1e-9;
	return box.left >= -reach && box.right <= reach && box.bottom >= -reach && box.top <= reach;
};
const labelsOverlap = (first, second, size) => {
	const [one, two] = [labelBox(first, size), labelBox(second, size)];
	return one.left < two.right && two.left < one.right && one.bottom < two.top && two.bottom < one.top;
};

// ---- VectorBoard2D (decision 0014) ----
// Whole-number vectors make every sum, scaling, dot product and exact angle an integer fact. These asserts pin the
// copy word for word and the rule that nothing gives an answer away before the reader commits.
{
	const vm = await import('../src/components/react/vectorBoard/model.ts');
	const vs = await import('../src/components/react/vectorBoard/setups.ts');
	const vst = await import('../src/components/react/vectorBoard/state.ts');
	const vd = await import('../src/components/react/vectorBoard/describe.ts');
	const { readdirSync } = await import('node:fs');
	const runVec = (setupId, ...actions) => actions.reduce(vst.reducer, vst.initialState(setupId));
	const step = (id, axis, direction) => ({ type: 'step', id, axis, direction });
	const steps = (id, axis, direction, count) => Array.from({ length: count }, () => step(id, axis, direction));
	const moveTo = (id, to) => ({ type: 'move', id, to });
	/** Every sentence a state can show or say (except announcements, which take an action). */
	const allText = (state) => [
		vd.boardLabel(state),
		vd.statusLine(state),
		...vd.readoutLines(state),
		vd.feedbackLine(state) ?? '',
		...vd.tableRows(state).flatMap((row) => [row.name, row.x, row.y, row.length, row.spoken]),
		...vd.handlesFor(state).map((handle) => handle.label),
		...vd.planeLabels(state).map((label) => label.text),
		...vd.refusalNotes(state).map((note) => note.text),
		vd.listsLine(state) ?? '',
		...vd.columnVectors(state).map((column) => column.spoken),
		vd.chalkNote(state)?.long ?? '',
		vd.chalkNote(state)?.short ?? '',
	];
	/** Text that doesn't come from the reader's own guess, so it must never hold the answer before Check. */
	const answerFreeText = (state) => [
		vd.boardLabel(state),
		vd.statusLine(state),
		...vd.readoutLines(state),
		...vd.tableRows(state).filter((row) => row.id !== 'guess').flatMap((row) => [row.name, row.x, row.y, row.length, row.spoken]),
		...vd.handlesFor(state).map((handle) => handle.label),
		...vd.planeLabels(state).filter((label) => label.id !== 'guess').map((label) => label.text),
		...vd.refusalNotes(state).map((note) => note.text),
		vd.listsLine(state) ?? '',
		...vd.columnVectors(state).map((column) => column.spoken),
		vd.chalkNote(state)?.long ?? '',
	];
	const assertNone = (texts, forbidden, where) => {
		for (const text of texts) {
			for (const word of forbidden) assert.ok(!text.includes(word), `${where}: "${text}" gives away "${word}"`);
		}
	};

	// Vector arithmetic on whole numbers.
	assert.deepEqual(vm.add([3, 2], [1, 3]), [4, 5]);
	assert.deepEqual(vm.subtract([3, 2], [1, 3]), [2, -1]);
	assert.deepEqual(vm.scale(-1, [2, 1]), [-2, -1]);
	assert.equal(vm.dot([4, 1], [-1, 3]), -1);
	assert.equal(vm.cross([4, 1], [-1, 3]), 13);
	assert.equal(vm.lengthSquared([3, 2]), 13);
	assert.ok(vm.isZero([0, 0]));
	assert.ok(vm.equals([1, 2], [1, 2]) && !vm.equals([1, 2], [2, 1]));
	// Snapping never yields −0, which would print as "−0".
	assert.ok(Object.is(vm.snapToGrid([-0.2, 2.6])[0], 0));
	assert.deepEqual(vm.snapToGrid([-0.2, 2.6]), [0, 3]);
	// Every constraint is round-then-clamp per component: a box, never a hole.
	const fiveBox = vm.symmetricBox(5);
	assert.deepEqual(vm.snapInto([7.4, -9], fiveBox), [5, -5]);
	assert.deepEqual(vm.intersectBoxes(fiveBox, vm.shiftBox(fiveBox, [-1, -3])), { min: [-5, -5], max: [4, 2] });

	// Exact angles come from integer tests; others from atan2, in degrees.
	assert.deepEqual(vm.angleOf([3, 1], [-1, 3]), { exact: 90 });
	assert.deepEqual(vm.angleOf([2, 1], [-4, -2]), { exact: 180 });
	assert.deepEqual(vm.angleOf([2, 1], [4, 2]), { exact: 0 });
	assert.deepEqual(vm.angleOf([3, 1], [1, 2]), { exact: 45 });
	assert.deepEqual(vm.angleOf([3, 1], [2, 4]), { exact: 45 });
	assert.deepEqual(vm.angleOf([1, 0], [-1, 1]), { exact: 135 });
	assert.ok(Math.abs(vm.angleOf([4, 1], [-1, 3]).approx - 94.4) < 0.05);
	assert.equal(vm.angleOf([0, 0], [1, 2]), null);
	assert.equal(vm.angleOf([1, 2], [0, 0]), null);
	assert.equal(vm.shadowLength([1, 0], [3, 4]), 3);
	assert.equal(vm.shadowLength([0, 0], [3, 4]), null);
	assert.deepEqual(vm.shadowTip([2, 1], [5, 5]), [6, 3]);

	// Lengths: exact when the square is a perfect square, otherwise "√n ≈ value". Square roots aren't simplified.
	assert.equal(vm.rootText(25), '5');
	assert.equal(vm.rootText(13), '√13 ≈ 3.61');
	assert.equal(vm.rootText(0), '0');
	assert.equal(vm.rootText(20), '√20 ≈ 4.47');
	assert.throws(() => vm.rootText(1.25), /whole number/);
	assert.equal(vm.lengthText([3, 4]), '5');
	assert.equal(vm.lengthText([1, 0.5]), '≈ 1.12');
	assert.equal(vm.numberText(-1.5), '−1.5');
	assert.equal(vm.numberText(4), '4');
	assert.equal(vm.numberText(0.5), '0.5');

	// The trip guess names the specific mistake, checked in order.
	const tripA = [3, 2];
	const tripB = [1, 3];
	const tripCases = [
		[[4, 5], 'match'],
		[[5, 4], 'swapped'],
		[[3, 2], 'first-trip'],
		[[1, 3], 'second-trip'],
		[[2, -1], 'difference'],
		[[-2, 1], 'difference'],
		[[3, 6], 'product'],
		[[0, 0], 'start'],
		[[1, 1], 'other'],
	];
	for (const [guess, kind] of tripCases) assert.equal(vm.classifyTripGuess(tripA, tripB, guess), kind, `guess ${guess}`);

	// The cart push: right length first, then the part along the track.
	const cartCases = [
		[[3, 4], 'match'],
		[[3, -4], 'match'],
		[[4, 4], 'wrong-length'],
		[[4, 3], 'too-much'],
		[[5, 0], 'too-much'],
		[[0, 5], 'too-little'],
		[[-3, 4], 'backward'],
	];
	for (const [push, kind] of cartCases) assert.equal(vm.classifyCartPush(push, [1, 0], 25, 3), kind, `push ${push}`);
	assert.equal(vm.classifyScale(-1, -1), 'match');
	assert.equal(vm.classifyScale(1, -1), 'unchanged');
	assert.equal(vm.classifyScale(0, -1), 'zero');
	assert.equal(vm.classifyScale(2, -1), 'same-direction');
	assert.equal(vm.classifyScale(0.5, -1), 'same-direction');
	assert.equal(vm.classifyScale(-2, -1), 'flipped-longer');
	assert.equal(vm.classifyScale(-0.5, -1), 'flipped-shorter');

	// Linear combinations and span (span-reach, span-shape; 0014 amendment). Exact values from fractions.Fraction.
	assert.deepEqual(vm.combine(1, [2, 1], 2, [1, 2]), [4, 5]);
	assert.deepEqual(vm.combine(0.5, [4, 2], 1, [2, 1]), [4, 2]);
	assert.equal(vm.spanKind([0, 0], [0, 0]), 'origin');
	assert.equal(vm.spanKind([2, 1], [-4, -2]), 'line');
	assert.equal(vm.spanKind([3, 1], [0, 0]), 'line');
	assert.equal(vm.spanKind([4, 2], [3, 2]), 'plane');
	{
		const spanCounts = { origin: 0, line: 0, plane: 0 };
		for (let ax = -5; ax <= 5; ax++) for (let ay = -5; ay <= 5; ay++) for (let bx = -5; bx <= 5; bx++) for (let by = -5; by <= 5; by++) spanCounts[vm.spanKind([ax, ay], [bx, by])]++;
		assert.deepEqual(spanCounts, { origin: 1, line: 832, plane: 13808 });
	}
	assert.deepEqual(vm.lineMultiple([2, 1], [-4, -2]), fraction(-2, 1));
	assert.deepEqual(vm.lineMultiple([3, 3], [1, 1]), fraction(1, 3));
	assert.deepEqual(vm.lineMultiple([3, 3], [4, 4]), fraction(4, 3));
	assert.deepEqual(vm.lineMultiple([3, 1], [0, 0]), fraction(0, 1));
	assert.deepEqual(vm.lineMultiple([0, -2], [0, 3]), fraction(-3, 2));
	assert.equal(vm.lineMultiple([0, 0], [1, 1]), null);
	assert.equal(vm.lineMultiple([2, 1], [1, 2]), null);
	assert.deepEqual(vm.flagWeights([4, 5], [2, 1], [1, 2]), [fraction(1, 1), fraction(2, 1)]);
	assert.deepEqual(vm.flagWeights([4, 5], [3, 1], [1, 3]), [fraction(7, 8), fraction(11, 8)]);
	assert.deepEqual(vm.flagWeights([4, 5], [4, 2], [3, 2]), [fraction(-7, 2), fraction(6, 1)]);
	assert.deepEqual(vm.flagWeights([4, 5], [1, 0], [0, 1]), [fraction(4, 1), fraction(5, 1)]);
	assert.deepEqual(vm.flagWeights([4, 5], [1, 2], [2, 1]), [fraction(2, 1), fraction(1, 1)], 'a negative determinant keeps the denominator positive');
	assert.equal(vm.flagWeights([4, 5], [2, 1], [4, 2]), null);
	assert.equal(vm.classifyCombine([2, 1], [1, 2], 1, 2, [4, 5]), 'match');
	assert.equal(vm.classifyCombine([2, 1], [1, 2], 2, 1, [4, 5]), 'swapped');
	assert.equal(vm.classifyCombine([2, 1], [1, 2], 1, 1, [4, 5]), 'other');
	{
		const near = (actual, expected) => actual.every((value, index) => Math.abs(value - expected[index]) < 1e-9);
		const clipCase = (from, to, expected) => {
			const clipped = vm.clipSegment(from, to);
			if (expected === null) return assert.equal(clipped, null, `clip ${from} → ${to}`);
			assert.ok(clipped && near(clipped.from, expected.from) && near(clipped.to, expected.to), `clip ${from} → ${to}: ${JSON.stringify(clipped)}`);
			assert.equal(clipped.tipShown, expected.tipShown, `clip ${from} → ${to} tip`);
		};
		clipCase([0, 0], [10, 5], { from: [0, 0], to: [5, 2.5], tipShown: false });
		clipCase([6, 3], [4, -1], { from: [5, 1], to: [4, -1], tipShown: true });
		clipCase([-6, 0], [0, 6], { from: [-5, 1], to: [-1, 5], tipShown: false });
		clipCase([10, 5], [15, 15], null);
		clipCase([10, 5], [5, -5], null);
		clipCase([5, -5], [5, 5], { from: [5, -5], to: [5, 5], tipShown: true });
		clipCase([-2, 1], [3, 4], { from: [-2, 1], to: [3, 4], tipShown: true });
		// Ends that land on an edge are exactly ±5, so a drawn arrow never stops a hair short of it.
		assert.deepEqual(vm.clipSegment([-6, 0], [0, 6]).from, [-5, 1]);
	}
	assert.deepEqual(vm.spanLineEnds([2, 1]), [[-5, -2.5], [5, 2.5]]);
	assert.deepEqual(vm.spanLineEnds([4, 2]), [[-5, -2.5], [5, 2.5]]);
	assert.ok(Math.abs(vm.spanLineEnds([3, 1])[1][1] - 5 / 3) < 1e-12 && vm.spanLineEnds([3, 1])[1][0] === 5);
	assert.throws(() => vm.spanLineEnds([0, 0]), /zero vector has no direction/);
	for (let x = -5; x <= 5; x++) {
		for (let y = -5; y <= 5; y++) {
			if (x === 0 && y === 0) continue;
			for (const end of vm.spanLineEnds([x, y])) {
				assert.equal(Math.max(Math.abs(end[0]), Math.abs(end[1])), 5, `span line end of (${x}, ${y})`);
				assert.ok(Math.abs(vm.cross([x, y], end)) < 1e-9, `span line end of (${x}, ${y}) off the line`);
			}
		}
	}
	// The slider reaches 41 of the 121 grid points with the opening a = (2, 1), b = (1, 2): exactly those with
	// 2x − y a multiple of 3, so (1, 0) is out of reach although the span is the whole plane.
	{
		const weights = Array.from({ length: 21 }, (_, index) => -5 + index * 0.5);
		const hits = new Set();
		for (const c of weights) for (const d of weights) {
			const point = vm.combine(c, [2, 1], d, [1, 2]);
			if (point.every(Number.isInteger) && vm.withinView(point)) hits.add(String(point));
		}
		const expected = new Set();
		for (let x = -5; x <= 5; x++) for (let y = -5; y <= 5; y++) if ((((2 * x - y) % 3) + 3) % 3 === 0) expected.add(String([x, y]));
		assert.equal(hits.size, 41);
		assert.ok(!hits.has('1,0'));
		assert.deepEqual([...hits].sort(), [...expected].sort());
	}

	// Labels sit off the arrow's middle, written by hand (never vec.lerp, which gives NaN for a zero arrow).
	const anchor = vm.labelAnchor([0, 0], [4, 0], 1);
	assert.ok(Math.abs(anchor[0] - 2) < 1e-12 && anchor[1] > 0);
	assert.ok(vm.labelAnchor([1, 1], [1, 1], 1).every(Number.isFinite));
	assert.ok(vm.labelAnchor([0, 0], [4, 0], -1)[1] < 0);

	// Setups: a typo fails loudly, and validateSetup refuses what the board can't draw or answer.
	assert.throws(() => vs.getSetup('trips-ad'), /unknown setup "trips-ad"/);
	assert.deepEqual(Object.keys(vs.SETUPS), ['trips-add', 'trips-scale', 'cart-push', 'align', 'span-reach', 'span-shape', 'city-walk']);
	const broken = (id, change) => ({ ...vs.getSetup(id), ...change });
	assert.throws(() => vs.validateSetup(broken('trips-add', { presets: [...vs.getSetup('trips-add').presets, { id: 'x', label: 'X', a: [1, 1], b: [1, 1] }] })), /presets; the most is 4/);
	assert.throws(() => vs.validateSetup(broken('trips-add', { presets: [{ id: 'far', label: 'Far', a: [4, 4], b: [3, 0] }, { id: 'ok', label: 'Ok', a: [1, 1], b: [1, 1] }] })), /a \+ b = \(7, 4\) leaves the board/);
	assert.throws(() => vs.validateSetup(broken('trips-add', { opening: { ...vs.getSetup('trips-add').opening, a: [6, 0] } })), /opening a = \(6, 0\) is outside/);
	assert.throws(() => vs.validateSetup(broken('trips-add', { opening: { ...vs.getSetup('trips-add').opening, a: [1.5, 0] } })), /whole numbers/);
	assert.throws(() => vs.validateSetup(broken('trips-scale', { limitA: 3 })), /c a can reach 6/);
	assert.throws(() => vs.validateSetup(broken('cart-push', { opening: { ...vs.getSetup('cart-push').opening, b: [0, 0] } })), /track is the zero vector/);
	assert.throws(() => vs.validateSetup(broken('cart-push', { goal: { targetLengthSquared: 25, targetForward: 2 } })), /no whole-number push/);
	assert.throws(() => vs.validateSetup(broken('cart-push', { presets: [...vs.getSetup('cart-push').presets.slice(0, 3), { id: 'odd', label: 'Odd', a: [1, 0], b: [1, 1] }] })), /track length must be a whole number/);
	assert.throws(() => vs.validateSetup(broken('align', { opening: { ...vs.getSetup('align').opening, b: [0, 0] } })), /opening has a zero vector/);
	assert.throws(() => vs.validateSetup(broken('align', { limitB: 5 })), /shadow of b can reach/);
	// The worst shadow the critique found: a = (2, 1), b = (5, 5) puts the tip at (6, 3), off the board. With b's
	// entries kept within ±4, no a and b on align can do that.
	assert.ok(!vm.withinView(vm.shadowTip([2, 1], [5, 5])));
	assert.equal(vs.getSetup('align').limitB, 4);
	let worstShadow = 0;
	for (let ax = -5; ax <= 5; ax++) for (let ay = -5; ay <= 5; ay++) for (let bx = -4; bx <= 4; bx++) for (let by = -4; by <= 4; by++) {
		const tip = vm.shadowTip([ax, ay], [bx, by]);
		if (tip) worstShadow = Math.max(worstShadow, Math.abs(tip[0]), Math.abs(tip[1]));
	}
	assert.ok(worstShadow <= 5, `align's worst shadow reaches ${worstShadow}`);

	// ---- trips-add ----
	const tripsOpen = vst.initialState('trips-add');
	assert.equal(tripsOpen.stage, 'trips');
	assert.equal(
		vd.statusLine(tripsOpen),
		'Trip a: 3 steps east, 2 steps north. Trip b: 1 step east, 3 steps north. Where do you end up? Move the ochre ring there, then press Check.',
	);
	assert.deepEqual(vd.handlesFor(tripsOpen).map((handle) => [handle.id, handle.label]), [['guess', 'Your guess for where the two trips end. It also moves with the buttons under the plane']]);
	assert.equal(vd.ochreElement(tripsOpen), 'guess');
	assert.deepEqual(vd.presetsFor(tripsOpen), []);
	assert.equal(vd.boardLabel(tripsOpen), 'Two trips on a grid. Move the ochre ring to where they end, then press Check; or use the step buttons under the plane.');
	// a and b are the question: their steppers are refused, and presses say why.
	assert.equal(vst.stepRefusal(tripsOpen, 'a', 'x', 1)?.kind, 'locked');
	const lockedPress = vst.reducer(tripsOpen, step('a', 'x', 1));
	assert.deepEqual(lockedPress.a, [3, 2]);
	assert.equal(vd.announcementFor(lockedPress, step('a', 'x', 1)), 'a and b are the question. Press Check first.');
	assert.deepEqual(vd.refusalNotes(tripsOpen).map((note) => note.text), ['a and b are the question. Press Check first.']);
	assert.equal(vst.reducer(tripsOpen, moveTo('a', [2, 2])), tripsOpen);
	assert.equal(vst.reducer(tripsOpen, { type: 'preset', id: 'there-and-back' }), tripsOpen);
	// Lists waits for Check; Trips and Arrows don't.
	assert.ok(vst.stageAllowed(tripsOpen, 'arrows') && !vst.stageAllowed(tripsOpen, 'lists'));
	assert.equal(vst.reducer(tripsOpen, { type: 'stage', stage: 'lists' }), tripsOpen);

	// Nothing names the sum before Check, in any stage, wherever the guess sits; the guess's own row and label echo it.
	for (const stage of ['trips', 'arrows']) {
		for (const guess of [[0, 0], [4, 5], [5, 4], [-5, 5]]) {
			const state = runVec('trips-add', { type: 'stage', stage }, moveTo('guess', guess));
			assertNone(answerFreeText(state), ['a + b', '(4, 5)', '4 steps east, 5 steps north', '√41', 'Both trips'], `trips-add ${stage} guess ${guess}`);
		}
	}
	const guessAt = (guess, stage = 'trips') => runVec('trips-add', { type: 'stage', stage }, moveTo('guess', guess));
	assert.equal(vd.announcementFor(guessAt([5, 4]), moveTo('guess', [5, 4])), 'Your guess: 5 steps east, 4 steps north. Your guess is at the right edge of the board.');
	assert.equal(vd.announcementFor(guessAt([4, 5]), moveTo('guess', [4, 5])), 'Your guess: 4 steps east, 5 steps north. Your guess is at the top edge of the board.');
	assert.equal(vd.announcementFor(guessAt([1, -2]), moveTo('guess', [1, -2])), 'Your guess: 1 step east, 2 steps south.');
	assert.equal(vd.announcementFor(guessAt([4, 5], 'arrows'), moveTo('guess', [4, 5])), 'Your guess: (4, 5). Your guess is at the top edge of the board.');
	assert.deepEqual(vd.tableRows(guessAt([4, 5])).find((row) => row.id === 'guess')?.spoken, 'Your guess: 4 steps east, 5 steps north.');
	// The guess's steppers move it one step at a time; at the edge they refuse with a visible reason.
	const guessEast = runVec('trips-add', ...steps('guess', 'x', 1, 7));
	assert.deepEqual(guessEast.guess, [5, 0]);
	assert.equal(guessEast.refusal?.kind, 'edge');
	assert.equal(vd.announcementFor(guessEast, step('guess', 'x', 1)), "Your guess can't go further east: the board ends at 5.");
	assert.equal(vd.stepperName(guessEast, 'guess', 'x', 1), 'Move your guess 1 east');
	assert.equal(vd.stepperName(guessEast, 'a', 'y', -1), 'Move a 1 south');
	assert.equal(vd.stepperGroupName(guessEast, 'a', 'x'), 'Move a east or west');
	assert.equal(vd.stepperGroupName(guessEast, 'guess', 'y'), 'Move your guess north or south');

	// Check verdicts, word for word.
	const checkTrip = (guess) => runVec('trips-add', moveTo('guess', guess), { type: 'check' });
	assert.equal(vd.feedbackLine(checkTrip([4, 5])), 'Yes. East: 3 + 1 = 4. North: 2 + 3 = 5. Both trips end where one trip of 4 east and 5 north would.');
	assert.equal(vd.feedbackLine(checkTrip([5, 4])), 'Not quite. Your guess swaps east and north. Add the east steps of both trips first.');
	assert.equal(vd.feedbackLine(checkTrip([3, 2])), "Not quite. That's where trip a ends. Trip b starts there, so keep walking.");
	assert.equal(vd.feedbackLine(checkTrip([1, 3])), "Not quite. That's where trip b ends on its own. Walk trip a first, then trip b from where a stops.");
	assert.equal(vd.feedbackLine(checkTrip([2, -1])), "Not quite. The second trip adds its steps; it doesn't take them away.");
	// The product guess (3, 6) lies off the board, so the reader can't reach it on the opening; its copy is pinned on a
	// built verdict, as EventSpace pins a plural no setup reaches.
	assert.equal(vd.feedbackLine({ ...tripsOpen, feedback: { kind: 'trip', result: 'product' } }), "Not quite. Steps add up; they don't multiply.");
	assert.deepEqual(checkTrip([3, 6]).guess, [3, 5]);
	assert.equal(vd.feedbackLine(checkTrip([0, 0])), 'Not quite. Your guess is still at the start. Move it to where you think the two trips end.');
	assert.equal(vd.feedbackLine(checkTrip([1, 1])), 'Not quite. Add the east steps of both trips, then the north steps.');
	// A second miss offers the answer; the shown answer is never praised.
	const twoMisses = runVec('trips-add', { type: 'check' }, { type: 'check' });
	assert.equal(vd.feedbackLine(twoMisses), 'Not quite. Your guess is still at the start. Move it to where you think the two trips end. You can now show the answer.');
	assert.equal(vst.reducer(runVec('trips-add', { type: 'check' }), { type: 'show-answer' }).checked, false);
	const shownTrip = vst.reducer(twoMisses, { type: 'show-answer' });
	assert.ok(shownTrip.checked);
	assert.ok(vd.feedbackLine(shownTrip).startsWith('Here it is.'));
	assert.ok(!vd.feedbackLine(shownTrip).includes('Yes'));
	// Focus moves to the verdict once checked, so neither a pass nor a shown answer is announced (decision 0019).
	assert.equal(vd.announcementFor(shownTrip, { type: 'show-answer' }), '');
	assert.equal(vd.announcementFor(twoMisses, { type: 'check' }), vd.feedbackLine(twoMisses));
	// Moving the guess clears a stale verdict.
	assert.equal(vd.feedbackLine(vst.reducer(checkTrip([5, 4]), moveTo('guess', [4, 4]))), null);

	// After Check: the guess goes, the sum is the ochre element, a and b's tips move.
	const tripsDone = checkTrip([4, 5]);
	assert.equal(vd.ochreElement(tripsDone), 'sum');
	assert.deepEqual(vd.handlesFor(tripsDone).map((handle) => [handle.id, handle.label, handle.point]), [
		['a', 'Tip of trip a. It also moves with the buttons under the plane', [3, 2]],
		['sum', 'End of trip b, where both trips end. It also moves with the buttons under the plane', [4, 5]],
	]);
	assert.deepEqual(vd.readoutLines(tripsDone), [
		'Trip a: 3 steps east, 2 steps north.',
		'Trip b: 1 step east, 3 steps north.',
		'Both trips: 4 steps east, 5 steps north, the same as one straight trip.',
	]);
	assert.deepEqual(vd.chalkNote(tripsDone), { long: "the trips add, the lengths don't", short: "trips add, lengths don't" });
	assert.equal(vd.chalkNote(tripsOpen), null);
	const tripsArrows = vst.reducer(tripsDone, { type: 'stage', stage: 'arrows' });
	assert.deepEqual(vd.readoutLines(tripsArrows), ['a = (3, 2), b = (1, 3), a + b = (4, 5).', 'Length of a + b: √41 ≈ 6.40. The two trips\' lengths add to √13 + √10 ≈ 6.77.']);
	const tripsLists = vst.reducer(tripsDone, { type: 'stage', stage: 'lists' });
	assert.equal(tripsLists.stage, 'lists');
	assert.equal(vd.listsLine(tripsLists), 'a + b = (3 + 1, 2 + 3) = (4, 5)');
	assert.deepEqual(vd.columnVectors(tripsLists).map((column) => column.spoken), ['a is the column 3, 2', 'b is the column 1, 3', 'a + b is the column 4, 5']);
	// Dragging a keeps b: the sum handle follows. Dragging the sum changes b.
	const aMoved = vst.reducer(tripsArrows, moveTo('a', [2, 2]));
	assert.deepEqual([aMoved.a, aMoved.b], [[2, 2], [1, 3]]);
	assert.equal(vd.announcementFor(aMoved, moveTo('a', [2, 2])), 'a = (2, 2). a + b = (3, 5). a + b is at the top edge of the board.');
	const sumMoved = vst.reducer(tripsArrows, moveTo('sum', [5, 5]));
	assert.deepEqual([sumMoved.a, sumMoved.b], [[3, 2], [2, 3]]);
	assert.equal(vd.announcementFor(sumMoved, moveTo('sum', [5, 5])), 'b = (2, 3). a + b = (5, 5). a + b is at the top-right corner of the board.');
	// A corner is one sentence, named for what reaches it: moving a can put a + b in the corner.
	assert.equal(vd.handleAnnouncement(vst.reducer(sumMoved, moveTo('a', [3, 2])), 'a'), 'a = (3, 2). a + b = (5, 5). a + b is at the top-right corner of the board.');
	assert.equal(vd.announcementFor(guessAt([-5, -5]), moveTo('guess', [-5, -5])), 'Your guess: 5 steps west, 5 steps south. Your guess is at the bottom-left corner of the board.');
	// a moves only where a + b stays on the board, and b (drawn from the origin in "b first") stays on it too.
	assert.deepEqual(vst.handleBox(tripsArrows, 'a'), { min: [-5, -5], max: [4, 2] });
	assert.deepEqual(vst.reducer(tripsArrows, moveTo('a', [5, 5])).a, [4, 2]);
	const farLeft = runVec('trips-add', moveTo('guess', [4, 5]), { type: 'check' }, moveTo('a', [-5, 0]));
	assert.deepEqual(vst.handleBox(farLeft, 'sum'), { min: [-5, -5], max: [0, 5] });
	assert.deepEqual(vst.reducer(farLeft, moveTo('sum', [5, 0])).b, [5, 0]);
	const aEdge = runVec('trips-add', moveTo('guess', [4, 5]), { type: 'check' }, { type: 'stage', stage: 'arrows' }, moveTo('a', [4, 2]));
	assert.equal(vst.stepRefusal(aEdge, 'a', 'x', 1)?.kind, 'sum-edge');
	assert.equal(vd.refusalText(aEdge, vst.stepRefusal(aEdge, 'a', 'x', 1)), "a can't go further east: a + b would leave the board.");
	const aWall = runVec('trips-add', moveTo('guess', [4, 5]), { type: 'check' }, { type: 'preset', id: 'there-and-back' }, ...steps('a', 'x', 1, 2));
	assert.deepEqual(aWall.a, [5, 2]);
	assert.equal(vd.refusalText(aWall, vst.stepRefusal(aWall, 'a', 'x', 1)), "a can't go further east: the board ends at 5.");
	assert.equal(vd.handleAnnouncement(aWall, 'a'), 'Trip a: 5 steps east, 2 steps north. Both trips: 2 steps east, 0 steps north. a is at the right edge of the board.');
	// "Show b first too" draws the other route; it exists only after Check.
	assert.equal(vst.reducer(tripsOpen, { type: 'other-order', on: true }).otherOrder, false);
	assert.ok(vst.reducer(tripsDone, { type: 'other-order', on: true }).otherOrder);
	assert.equal(vd.announcementFor(vst.reducer(tripsDone, { type: 'other-order', on: true }), { type: 'other-order', on: true }), 'Showing b first too: walking b, then a, ends at the same spot.');

	// Presets, after Check.
	assert.deepEqual(vd.presetsFor(tripsDone).map((preset) => preset.label), ['Two trips', 'There and back', 'Same direction', 'Square corner']);
	// The opening is the "Two trips" preset; moving the guess doesn't leave it, moving a does.
	assert.equal(tripsDone.activePreset, 'two-trips');
	assert.equal(vst.reducer(tripsArrows, moveTo('a', [2, 2])).activePreset, null);
	const tripPreset = (id) => vst.reducer(tripsArrows, { type: 'preset', id });
	assert.deepEqual(vd.readoutLines(tripPreset('there-and-back')), ['a = (3, 2), b = (−3, −2), a + b = (0, 0).', 'Both trips: you end where you started. a + b = (0, 0), the zero vector.']);
	// The chalk note agrees with the length readout: same direction, the lengths add; a zero sum gets no note.
	assert.deepEqual(vd.chalkNote(tripPreset('same-direction')), { long: 'same direction: the lengths add too', short: 'same way: lengths add' });
	assert.ok(!vd.chalkNote(tripPreset('same-direction')).long.includes("lengths don't"));
	assert.equal(vd.chalkNote(tripPreset('there-and-back')), null);
	assert.deepEqual(vd.chalkNote(tripPreset('square-corner')), { long: "the trips add, the lengths don't", short: "trips add, lengths don't" });
	assert.equal(vd.ochreElement(tripPreset('there-and-back')), null);
	assert.ok(vd.planeLabels(tripPreset('there-and-back')).some((label) => label.text === 'zero vector'));
	// Trips and cart notes sit in the lower-left quadrant, clear of the north label and the y-axis's top number; the
	// other kinds keep the top-left. No opening or preset puts an arrow tip or a label there. The note's box, at most
	// three 24px lines from 12px over the bottom of a 270px plane and kept left of the y-axis, is x < −0.8, y < −1.8.
	{
		const { getSetup: vectorSetup } = await import('../src/components/react/vectorBoard/setups.ts');
		const inNoteBox = ([x, y]) => x < -0.8 && y < -1.8;
		const checkedStates = {
			'trips-add': [tripsDone, tripsArrows].flatMap((state) => [state, ...vectorSetup('trips-add').presets.map((preset) => vst.reducer(state, { type: 'preset', id: preset.id }))]),
			'cart-push': (() => {
				const shown = runVec('cart-push', { type: 'check' }, { type: 'check' }, { type: 'show-answer' });
				assert.ok(shown.checked, 'the cart board is past Check');
				return [shown, ...vectorSetup('cart-push').presets.map((preset) => vst.reducer(shown, { type: 'preset', id: preset.id }))];
			})(),
		};
		for (const [id, states] of Object.entries(checkedStates)) {
			// "There and back" has no note (its sum is zero), so its b may run into the corner.
			const noted = states.filter((state) => vd.chalkNote(state) !== null);
			assert.ok(noted.length >= 4, `${id}: the note shows on most presets`);
			for (const state of noted) {
				assert.equal(vd.chalkNoteCorner(state), 'bottom-left', `${id} draws its note bottom-left`);
				for (const point of [state.a, state.b, [state.a[0] + state.b[0], state.a[1] + state.b[1]]]) {
					assert.ok(!inNoteBox(point), `${id}: (${point}) reaches the chalk note at a = (${state.a}), b = (${state.b})`);
				}
				for (const label of vd.planeLabels(state)) {
					for (const size of PLANE_SIZES) {
						const box = labelBox(label, size);
						assert.ok(!(box.left < -0.8 && box.bottom < -1.8), `${id}: "${label.text}" reaches the chalk note at a = (${state.a}), b = (${state.b}) on a ${size}px plane`);
					}
				}
			}
		}
		for (const id of ['trips-scale', 'align', 'span-reach', 'span-shape']) assert.equal(vd.chalkNoteCorner(vst.initialState(id)), 'top-left', `${id} keeps the top-left note`);
		assert.ok(readText('src/components/react/VectorBoard2D.tsx').includes('corner={chalkNoteCorner(state)}'), 'VectorBoard2D places its note through chalkNoteCorner');
	}
	// When b runs straight back along a, their labels sit on opposite sides of the shared line.
	const backLabels = vd.planeLabels(tripPreset('there-and-back'));
	const labelAt = (labels, id) => labels.find((label) => label.id === id).at;
	assert.ok(vm.cross([3, 2], labelAt(backLabels, 'a')) * vm.cross([3, 2], labelAt(backLabels, 'b')) < 0);
	assert.deepEqual(vd.readoutLines(tripPreset('same-direction')), ['a = (2, 1), b = (2, 1), a + b = (4, 2).', 'Both trips point the same way, so here the lengths do add: √5 + √5 = √20 ≈ 4.47.']);
	assert.deepEqual(vd.readoutLines(tripPreset('square-corner')), ['a = (3, 0), b = (0, 4), a + b = (3, 4).', "Length of a + b: 5. The two trips' lengths add to 3 + 4 = 7."]);
	assert.deepEqual(vd.readoutLines(vst.reducer(tripPreset('there-and-back'), { type: 'stage', stage: 'trips' })).at(-1), 'Both trips: you end where you started.');
	// Overlapping handles are named in the end-of-interaction sentence.
	const stacked = vst.reducer(tripsArrows, moveTo('sum', [3, 2]));
	assert.deepEqual(stacked.b, [0, 0]);
	assert.equal(vd.handleAnnouncement(stacked, 'sum'), 'b = (0, 0). a + b = (3, 2). Both handles are at (3, 2).');
	// The same handles keep the same array, so the plane's memoized move handlers survive a drag.
	assert.equal(vst.handleIds(aMoved), vst.handleIds(tripsArrows));
	// Reset covers the answer again.
	const tripsReset = vst.reducer(tripsDone, { type: 'reset' });
	assert.deepEqual(tripsReset, vst.initialState('trips-add'));

	// ---- trips-scale ----
	const scaleOpen = vst.initialState('trips-scale');
	assert.equal(scaleOpen.stage, 'arrows');
	assert.ok(vst.stageAllowed(scaleOpen, 'lists') && !vst.stageAllowed(scaleOpen, 'trips'));
	assert.equal(vd.statusLine(scaleOpen), 'Goal: find the c that turns a around without changing its length. Then press Check.');
	assert.deepEqual(vd.readoutLines(scaleOpen), ['c = 1. c a = (2, 1).']);
	assert.deepEqual(vd.presetsFor(scaleOpen), []);
	assert.equal(vd.ochreElement(scaleOpen), 'scaled');
	assert.equal(vd.scalarDescription(1.5), 'scale c, 1.5');
	assert.equal(vd.scalarFormat(-0.5), '−0.5');
	// Before Check the readout gives coordinates only, never the verdict words.
	for (const c of [-2, -1.5, -1, -0.5, 0, 0.5, 1, 1.5, 2]) {
		const state = runVec('trips-scale', { type: 'scalar', weight: 'c', value: c });
		assertNone(answerFreeText(state), ['opposite', 'same length', 'same direction', 'times as long', 'half as long', 'no direction'], `trips-scale c = ${c}`);
		assertNone([vd.announcementFor(state, { type: 'scalar', weight: 'c', value: c })], ['opposite', 'same length'], `trips-scale commit c = ${c}`);
	}
	assert.equal(vd.announcementFor(runVec('trips-scale', { type: 'scalar', weight: 'c', value: -1 }), { type: 'scalar', weight: 'c', value: -1 }), 'c = −1. c a = (−2, −1).');
	assert.throws(() => vst.reducer(scaleOpen, { type: 'scalar', weight: 'c', value: 0.3 }), (error) => error.message === "VectorBoard2D: c = 0.3 isn't a step of 0.5.");
	assert.throws(() => vst.reducer(scaleOpen, { type: 'scalar', weight: 'c', value: 9 }), (error) => error.message === 'VectorBoard2D: c = 9 is outside −2 to 2.');
	// trips-scale has one slider, so a weight d action changes nothing.
	assert.equal(vst.reducer(scaleOpen, { type: 'scalar', weight: 'd', value: 2 }), scaleOpen);
	// validateSetup checks every kind; an unknown one fails instead of passing unchecked.
	assert.throws(() => vs.validateSetup({ ...vs.getSetup('align'), kind: 'spin' }), /has kind "spin", which validateSetup doesn't check/);
	const scaleCheck = (c) => runVec('trips-scale', { type: 'scalar', weight: 'c', value: c }, { type: 'check' });
	assert.equal(vd.feedbackLine(scaleCheck(-1)), 'Yes. −1 × a = (−2, −1): the same length as a, pointing the opposite way.');
	assert.equal(vd.feedbackLine(scaleCheck(1)), 'Not quite. 1 × a is a itself. Find a c that turns it around.');
	assert.equal(vd.feedbackLine(scaleCheck(0)), 'Not quite. 0 × a is the zero vector: it has no direction and no length left.');
	assert.equal(vd.feedbackLine(scaleCheck(2)), 'Not quite. A positive c keeps the direction of a. Try a negative c.');
	assert.equal(vd.feedbackLine(scaleCheck(-2)), 'Not quite. A negative c turns a around, but c = −2 also makes it 2 times as long.');
	assert.equal(vd.feedbackLine(scaleCheck(-0.5)), 'Not quite. A negative c turns a around, but c = −0.5 also makes it half as long.');
	const scaleShown = runVec('trips-scale', { type: 'check' }, { type: 'check' }, { type: 'show-answer' });
	assert.equal(scaleShown.scalar, -1);
	assert.equal(vd.feedbackLine(scaleShown), 'Here it is. −1 × a = (−2, −1): the same length as a, pointing the opposite way.');
	// After Check: the qualitative readouts, and the presets.
	const scaleDone = scaleCheck(-1);
	assert.deepEqual(vd.presetsFor(scaleDone).map((preset) => preset.label), ['Double', 'Half', 'Turn around', 'Zero']);
	const scalePreset = (id) => vd.readoutLines(vst.reducer(scaleDone, { type: 'preset', id }));
	assert.deepEqual(scalePreset('double'), ['2 × a = (4, 2): same direction as a, 2 times as long. Length 2 × √5 ≈ 4.47.']);
	assert.deepEqual(scalePreset('half'), ['0.5 × a = (1, 0.5): same direction as a, half as long.']);
	assert.deepEqual(scalePreset('turn-around'), ['−1 × a = (−2, −1): opposite direction, same length.']);
	assert.deepEqual(scalePreset('zero'), ['0 × a = (0, 0): the zero vector. It has no direction.']);
	assert.equal(vd.ochreElement(vst.reducer(scaleDone, { type: 'preset', id: 'zero' })), null);
	assert.deepEqual(vd.readoutLines(runVec('trips-scale', { type: 'check' }, { type: 'check' }, { type: 'show-answer' }, { type: 'scalar', weight: 'c', value: 1 })), ['1 × a = (2, 1): the same as a.']);
	assert.deepEqual(vd.readoutLines(vst.reducer(scaleDone, { type: 'scalar', weight: 'c', value: -1.5 })), ['−1.5 × a = (−3, −1.5): opposite direction, 1.5 times as long. Length 1.5 × √5 ≈ 3.35.']);
	assert.deepEqual(vd.tableRows(vst.reducer(scaleDone, { type: 'preset', id: 'half' })).map((row) => [row.name, row.x, row.y, row.length]), [
		['a', '2', '1', '√5 ≈ 2.24'],
		['c a', '1', '0.5', '≈ 1.12'],
	]);
	// a stays within ±2, so c a never leaves the board.
	assert.deepEqual(runVec('trips-scale', ...steps('a', 'x', 1, 3)).a, [2, 1]);
	assert.equal(vd.refusalText(runVec('trips-scale'), { kind: 'limit', id: 'a', axis: 'x', direction: 1 }), "a can't go further east: its entries stay between −2 and 2.");
	assert.equal(vd.listsLine(vst.reducer(scaleOpen, { type: 'stage', stage: 'lists' })), 'c a = (1 × 2, 1 × 1) = (2, 1)');
	assert.equal(vd.listsLine(runVec('trips-scale', { type: 'stage', stage: 'lists' }, { type: 'scalar', weight: 'c', value: -1.5 })), 'c a = ((−1.5) × 2, (−1.5) × 1) = (−3, −1.5)');

	// ---- cart-push ----
	const cartOpen = vst.initialState('cart-push');
	assert.equal(vd.statusLine(cartOpen), 'Goal: keep your push at length 5, and tilt it so the cart gets only 3 of it. Then press Check.');
	assert.deepEqual(vd.readoutLines(cartOpen), ['Your push: (5, 0), length 5.']);
	assert.deepEqual(vd.handlesFor(cartOpen).map((handle) => handle.label), ['Tip of your push. It also moves with the buttons under the plane']);
	assert.equal(vd.ochreElement(cartOpen), null);
	assert.ok(vd.planeLabels(cartOpen).some((label) => label.text === 'û, length 1'));
	assert.ok(vd.planeLabels(cartOpen).some((label) => label.text === 'length 5'));
	for (const push of [[5, 0], [3, 4], [-3, 4], [0, 5], [4, 4]]) {
		const state = runVec('cart-push', moveTo('a', push));
		assertNone(answerFreeText(state), ['Along the track', 'Into the rails', 'moves the cart', 'into the rails', 'a · û'], `cart-push push ${push}`);
		assertNone([vd.announcementFor(state, moveTo('a', push))], ['Along the track', 'Into the rails', 'gets'], `cart-push announce ${push}`);
	}
	const cartCheck = (push) => runVec('cart-push', moveTo('a', push), { type: 'check' });
	assert.equal(vd.feedbackLine(cartCheck([3, 4])), 'Yes. (3, 4) has length 5, since 3 × 3 + 4 × 4 = 25, and 3 of it points along the track.');
	assert.equal(vd.feedbackLine(cartCheck([3, -4])), 'Yes. (3, −4) has length 5, since 3 × 3 + (−4) × (−4) = 25, and 3 of it points along the track.');
	assert.equal(vd.feedbackLine(cartCheck([4, 4])), 'Not quite. Your push (4, 4) has length √32 ≈ 5.66, not 5. Stay on the dotted circle.');
	assert.equal(vd.feedbackLine(cartCheck([4, 3])), 'Not quite. (4, 3) has length 5, but 4 of it points along the track. Tilt it further from the track.');
	assert.equal(vd.feedbackLine(cartCheck([0, 5])), 'Not quite. (0, 5) has length 5, but 0 of it points along the track. Tilt it back toward the track.');
	assert.equal(vd.feedbackLine(cartCheck([-3, 4])), 'Not quite. (−3, 4) has length 5, but its part along the track is −3: it rolls the cart backward. Point it forward.');
	const cartShown = runVec('cart-push', { type: 'check' }, { type: 'check' }, { type: 'show-answer' });
	assert.deepEqual(cartShown.a, [3, 4]);
	assert.equal(vd.feedbackLine(cartShown), 'Here it is. (3, 4) has length 5, since 3 × 3 + 4 × 4 = 25, and 3 of it points along the track.');
	const cartDone = cartCheck([3, 4]);
	assert.equal(vd.ochreElement(cartDone), 'shadow');
	assert.deepEqual(vd.readoutLines(cartDone), ['Along the track: a · û = 3 × 1 + 4 × 0 = 3. The cart gets 3 of your push.', "Into the rails: 4. That part doesn't move the cart."]);
	// "Into the rails" is unsigned: pushing down into the rails is still 4.
	assert.deepEqual(vd.readoutLines(cartCheck([3, -4])), ['Along the track: a · û = 3 × 1 + (−4) × 0 = 3. The cart gets 3 of your push.', "Into the rails: 4. That part doesn't move the cart."]);
	assert.ok(vd.planeLabels(cartDone).some((label) => label.text === 'moves the cart'));
	assert.ok(vd.planeLabels(cartDone).some((label) => label.text === 'into the rails'));
	assert.deepEqual(vd.chalkNote(cartDone), { long: 'only the part along the track moves it', short: 'only the track part counts' });
	assert.deepEqual(vd.presetsFor(cartDone).map((preset) => preset.label), ['Sideways', 'Backward', 'Longer track arrow', 'Tilted track']);
	const cartPreset = (id) => vd.readoutLines(vst.reducer(cartDone, { type: 'preset', id }));
	assert.deepEqual(cartPreset('sideways'), ["Along the track: a · û = 0 × 1 + 5 × 0 = 0. The cart doesn't move: your whole push goes into the rails.", "Into the rails: 5. That part doesn't move the cart."]);
	assert.deepEqual(cartPreset('backward'), ['Along the track: a · û = (−3) × 1 + 4 × 0 = −3. The cart rolls backward.', "Into the rails: 4. That part doesn't move the cart."]);
	assert.deepEqual(cartPreset('longer-track'), [
		'a · b = 3 × 2 + 4 × 0 = 6. That is twice the part along the track, 3, because b has length 2. Divide by the length of b: 6 ÷ 2 = 3.',
		"Into the rails: 4. That part doesn't move the cart.",
	]);
	assert.deepEqual(cartPreset('tilted-track'), [
		'a · b = 5 × 4 + 0 × 3 = 20. That is 5 times the part along the track, 4, because b has length 5. Divide by the length of b: 20 ÷ 5 = 4.',
		"Into the rails: 3. That part doesn't move the cart.",
	]);
	assert.ok(vd.planeLabels(vst.reducer(cartDone, { type: 'preset', id: 'longer-track' })).some((label) => label.text === 'b, length 2'));
	// On the tilted track the push's label goes below it, away from the track, and the shadow's label sits inside the
	// triangle the push makes with the track.
	const tiltedLabels = vd.planeLabels(vst.reducer(cartDone, { type: 'preset', id: 'tilted-track' }));
	assert.ok(labelAt(tiltedLabels, 'a')[1] < 0);
	assert.ok(vm.cross([4, 3], labelAt(tiltedLabels, 'shadow')) < 0);
	// On the tilted track a push near (5, 5) throws its shadow past the edge, and the readout says so.
	const offBoardState = runVec('cart-push', moveTo('a', [3, 4]), { type: 'check' }, { type: 'preset', id: 'tilted-track' }, moveTo('a', [5, 5]));
	const offBoard = vd.readoutLines(offBoardState)[0];
	assert.ok(offBoard.endsWith('The shadow runs past the edge of the board.'), offBoard);
	// The drawing matches: the shadow stops at the edge, and the line into the rails (past the edge too) and its label
	// are left out. The true tip is (5.6, 4.2).
	const near = (v, expected) => v.every((value, index) => Math.abs(value - expected[index]) < 1e-9);
	assert.ok(near(vm.clipToView([5.6, 4.2]), [5, 3.75]));
	assert.deepEqual(vm.clipToView([3, -4]), [3, -4]);
	const offBoardShadow = vd.cartShadow(offBoardState);
	assert.ok(near(offBoardShadow.tip, [5, 3.75]) && offBoardShadow.onBoard === false);
	assert.ok(!vd.planeLabels(offBoardState).some((label) => label.id === 'rails'));
	assert.ok(vd.planeLabels(offBoardState).every((label) => vm.withinView(label.at)));
	assert.deepEqual(vd.cartShadow(cartDone), { tip: [3, 0], onBoard: true });
	assert.equal(vd.cartShadow(cartOpen), null);
	assert.equal(vd.handleAnnouncement(cartDone, 'a'), 'Your push: (3, 4), length 5. The cart gets 3 of it.');
	assert.equal(vd.handleAnnouncement(vst.reducer(cartDone, moveTo('a', [-3, 4])), 'a'), 'Your push: (−3, 4), length 5. Its part along the track is −3: the cart rolls backward.');

	// ---- align ----
	const alignOpen = vst.initialState('align');
	assert.deepEqual(vd.readoutLines(alignOpen), ['a = (4, 1), b = (−1, 3).']);
	assert.deepEqual(vd.handlesFor(alignOpen), []);
	assert.equal(vd.ochreElement(alignOpen), null);
	assert.equal(alignOpen.signGuess, null);
	assertNone(answerFreeText(alignOpen), ['a · b =', '°', 'Shadow', 'shadow', 'θ', 'perpendicular'], 'align before Check');
	assertNone(answerFreeText(vst.reducer(alignOpen, { type: 'sign', sign: 'zero' })), ['a · b =', '°', 'Shadow'], 'align after a sign');
	// Check is refused, with a visible reason, until a sign is picked.
	const noSign = vst.reducer(alignOpen, { type: 'check' });
	assert.equal(noSign.checked, false);
	assert.equal(noSign.refusal?.kind, 'no-guess');
	assert.equal(vd.announcementFor(noSign, { type: 'check' }), 'Pick positive, zero or negative first.');
	assert.equal(vd.checkRefusal(alignOpen), 'Pick positive, zero or negative first.');
	assert.equal(vd.checkRefusal(vst.reducer(alignOpen, { type: 'sign', sign: 'zero' })), null);
	assert.equal(vst.stepRefusal(alignOpen, 'b', 'x', 1)?.kind, 'locked');
	assert.equal(vst.reducer(alignOpen, moveTo('a', [3, 1])), alignOpen);
	// One shot: any answer reveals.
	const signCheck = (sign) => runVec('align', { type: 'sign', sign }, { type: 'check' });
	assert.equal(vd.feedbackLine(signCheck('negative')), 'Yes. a · b = 4 × (−1) + 1 × 3 = −1, so it is negative. The angle is about 94.4°, just over a right angle.');
	assert.equal(vd.feedbackLine(signCheck('zero')), 'Not quite. It looks like a right angle, but a · b = 4 × (−1) + 1 × 3 = −1, not 0. The angle is about 94.4°.');
	assert.equal(vd.feedbackLine(signCheck('positive')), 'Not quite. a · b = 4 × (−1) + 1 × 3 = −1. It is negative because the angle, about 94.4°, is over 90°.');
	for (const sign of ['negative', 'zero', 'positive']) assert.ok(signCheck(sign).checked);
	assert.equal(vst.reducer(signCheck('zero'), { type: 'sign', sign: 'negative' }).signGuess, 'zero');
	const alignDone = signCheck('negative');
	assert.deepEqual(vd.handlesFor(alignDone).map((handle) => handle.label), ['Tip of vector a. It also moves with the buttons under the plane', 'Tip of vector b. It also moves with the buttons under the plane']);
	assert.equal(vd.ochreElement(alignDone), 'shadow');
	assert.deepEqual(vd.readoutLines(alignDone), ['a · b = 4 × (−1) + 1 × 3 = −1.', 'Angle: about 94.4°.', 'Shadow of b along a: a · b ÷ ‖a‖ = −1 ÷ √17 ≈ −0.24.']);
	assert.ok(vd.planeLabels(alignDone).some((label) => label.text === 'θ'));
	assert.deepEqual(vd.chalkNote(alignDone), { long: 'wider than a right angle: negative', short: 'past a right angle: negative' });
	// The note follows the current a and b, so a preset or a drag never leaves a stale "negative" next to the readouts.
	const alignNoteAfter = (id) => vd.chalkNote(vst.reducer(alignDone, { type: 'preset', id }));
	assert.ok(!alignNoteAfter('short-b').long.includes('negative') && !alignNoteAfter('short-b').short.includes('negative'));
	assert.deepEqual(alignNoteAfter('short-b'), { long: 'narrower than a right angle: positive', short: 'under a right angle: positive' });
	assert.deepEqual(alignNoteAfter('long-b'), { long: 'narrower than a right angle: positive', short: 'under a right angle: positive' });
	assert.deepEqual(alignNoteAfter('perpendicular'), { long: 'a right angle: zero', short: 'right angle: zero' });
	assert.deepEqual(alignNoteAfter('opposite'), { long: 'wider than a right angle: negative', short: 'past a right angle: negative' });
	assert.equal(vd.chalkNote(vst.initialState('align')), null);
	assert.deepEqual(vd.presetsFor(alignDone).map((preset) => preset.label), ['Perpendicular', 'Opposite', 'Short b', 'Long b']);
	const alignPreset = (...ids) => vd.readoutLines(ids.reduce((state, id) => vst.reducer(state, { type: 'preset', id }), alignDone));
	assert.deepEqual(alignPreset('perpendicular').slice(0, 2), ['a · b = 3 × (−1) + 1 × 3 = 0.', 'Exactly 90°: a and b are perpendicular.']);
	assert.ok(!vd.planeLabels(vst.reducer(alignDone, { type: 'preset', id: 'perpendicular' })).some((label) => label.text === 'θ'));
	assert.deepEqual(alignPreset('opposite').slice(0, 2), ['a · b = 2 × (−4) + 1 × (−2) = −10.', 'Exactly 180°: b points the opposite way.']);
	assert.deepEqual(alignPreset('short-b').slice(0, 2), ['a · b = 3 × 1 + 1 × 2 = 5.', 'Exactly 45°.']);
	assert.deepEqual(alignPreset('long-b').slice(0, 2), ['a · b = 3 × 2 + 1 × 4 = 10.', 'Exactly 45°.']);
	assert.equal(alignPreset('short-b', 'long-b').at(-1), 'Before: a · b = 5 at exactly 45°. Same angle, b twice as long, so a · b doubled.');
	assert.ok(!alignPreset('perpendicular', 'long-b').at(-1).includes('doubled'));
	// Announcements say the symbols the way the notation registry does, so a screen reader can't drop ‖ or ·; the
	// visible readouts keep the symbols.
	const spokenPreset = vd.announcementFor(vst.reducer(alignDone, { type: 'preset', id: 'short-b' }), { type: 'preset', id: 'short-b' });
	assert.ok(spokenPreset.includes('Shadow of b along a: a dot b divided by the length of a = 5 divided by √10 ≈ 1.58.'), spokenPreset);
	assert.ok(!/[‖·θû÷]/.test(spokenPreset));
	assert.equal(vd.announcementFor(alignOpen, { type: 'sign', sign: 'zero' }), 'Your guess: a dot b is zero.');
	assert.equal(vd.spoken('Along the track: a · û = 3. θ'), 'Along the track: a dot u hat = 3. theta');
	for (const id of Object.keys(vs.SETUPS)) {
		for (const action of [{ type: 'check' }, { type: 'reset' }, { type: 'stage', stage: 'arrows' }]) {
			assert.ok(!/[‖·θû]/.test(vd.announcementFor(runVec(id, action), action)), `${id} ${action.type}`);
		}
	}
	// A zero vector before a preset reads as a sentence, never "at with no angle".
	const fromZero = vst.reducer({ ...alignDone, activePreset: 'perpendicular', b: [0, 0] }, { type: 'preset', id: 'long-b' });
	assert.equal(vd.readoutLines(fromZero).at(-1), 'Before: a · b = 0, with no angle.');
	// The shadow readout uses ‖a‖ for a length and keeps exact roots exact.
	assert.equal(alignPreset('short-b')[2], 'Shadow of b along a: a · b ÷ ‖a‖ = 5 ÷ √10 ≈ 1.58.');
	// A zero vector: a · b is 0 and the angle is undefined, never 0° or 90°.
	const zeroB = runVec('align', { type: 'sign', sign: 'zero' }, { type: 'check' }, moveTo('b', [0, 0]));
	assert.deepEqual(vd.readoutLines(zeroB), ['a · b = 0 because b is the zero vector. The angle is undefined: b has no direction.']);
	assertNone(allText(zeroB), ['0°', '90°'], 'align with a zero b');
	assert.equal(vd.handleAnnouncement(zeroB, 'b'), 'a = (4, 1), b = (0, 0). a dot b = 0. The angle is undefined: b has no direction.');
	assert.equal(vd.ochreElement(zeroB), null);
	assert.equal(vd.chalkNote(zeroB), null);
	assert.equal(vd.handleAnnouncement(vst.reducer(alignDone, { type: 'preset', id: 'perpendicular' }), 'a'), 'a = (3, 1), b = (−1, 3). a dot b = 0. Exactly 90°: perpendicular.');
	assert.equal(vd.handleAnnouncement(vst.reducer(alignDone, moveTo('b', [4, 1])), 'b'), "a = (4, 1), b = (4, 1). a dot b = 17. Exactly 0°: same direction. b can't go further east: its entries stay between −4 and 4. Both handles are at (4, 1).");
	// b stays within ±4, so its shadow along a never leaves the board.
	assert.deepEqual(vst.reducer(alignDone, moveTo('b', [5, 5])).b, [4, 4]);
	assert.equal(vd.refusalText(alignDone, { kind: 'limit', id: 'b', axis: 'y', direction: 1 }), "b can't go further north: its entries stay between −4 and 4.");

	// Plane labels stay inside the plane at every position the handles can reach, on every PLANE_SIZES plane. fitLabel
	// moves a label that would cross the edge, never the arrow it names.
	const grid = (limit) => Array.from({ length: 2 * limit + 1 }, (_, index) => index - limit).flatMap((x) => Array.from({ length: 2 * limit + 1 }, (_, index) => [x, index - limit]));
	/** Every a, b, guess and c the setup's boxes allow, before and after Check, on every stage it offers. */
	function* reachableStates(id) {
		const setup = vs.getSetup(id);
		const open = vst.initialState(id);
		const stages = setup.stages.length > 0 ? setup.stages : [setup.openingStage];
		// span-reach: the 441 slider states on the opening pair (dragged pairs are sampled in its own section);
		// span-shape: every pair within ±5. Both before and after Check.
		if (setup.kind === 'combine' || setup.kind === 'span-choice') {
			const weights = setup.scaleRange ? Array.from({ length: 21 }, (_, index) => setup.scaleRange.min + index * setup.scaleRange.step) : [open.scalar];
			for (const stage of stages) {
				for (const checked of [false, true]) {
					const base = { ...open, stage, checked };
					if (setup.kind === 'combine') {
						for (const scalar of weights) for (const scalarD of weights) yield { ...base, scalar, scalarD };
						continue;
					}
					for (const a of grid(vm.VIEW_LIMIT)) for (const b of grid(vm.VIEW_LIMIT)) yield { ...base, a, b };
				}
			}
			return;
		}
		const tracks = setup.kind === 'cart' ? [...new Set([setup.opening.b, ...setup.presets.map((preset) => preset.b)].map(String))].map((text) => text.split(',').map(Number)) : null;
		const scalars = setup.scaleRange ? Array.from({ length: Math.round((setup.scaleRange.max - setup.scaleRange.min) / setup.scaleRange.step) + 1 }, (_, index) => setup.scaleRange.min + index * setup.scaleRange.step) : [open.scalar];
		for (const stage of stages) {
			for (const checked of [false, true]) {
				const base = { ...open, stage, checked, otherOrder: checked };
				for (const a of grid(setup.limitA)) {
					if (setup.kind === 'add' && !checked) {
						if (a[0] !== open.a[0] || a[1] !== open.a[1]) continue;
						for (const guess of grid(vm.VIEW_LIMIT)) yield { ...base, guess };
						continue;
					}
					const bs = tracks ?? grid(setup.limitB);
					for (const b of bs) {
						if (setup.kind === 'add' && !vm.withinView(vm.add(a, b))) continue;
						for (const scalar of scalars) yield { ...base, a, b, scalar };
					}
				}
			}
		}
	}
	// NVDA reads "7/8" as "7 slash 8" and ÷ as "divide by". Lines shown through SpokenText are heard as spoken() makes
	// them; the column vectors, table cells and handle names are heard as written.
	const unsaid = /÷|\d\/\d/;
	const assertFractionsSaid = (id, state) => {
		const said = [vd.boardLabel(state), vd.statusLine(state), vd.feedbackLine(state), vd.listsLine(state), ...vd.readoutLines(state), ...vd.tableRows(state).map((row) => row.name)];
		for (const line of said.filter(Boolean)) assert.ok(!unsaid.test(vd.spoken(line)), `${id}: "${vd.spoken(line)}" says a fraction or ÷ as a symbol`);
		const plain = [...vd.tableRows(state).flatMap((row) => [row.x, row.y, row.length, row.spoken]), ...vd.columnVectors(state).map((column) => column.spoken), ...vd.handlesFor(state).map((handle) => handle.label)];
		for (const text of plain) assert.ok(!unsaid.test(text), `${id}: "${text}" is read as written and has a fraction or ÷`);
	};
	const vectorLayout = await import('../src/components/react/vectorBoard/labelLayout.ts');
	for (const id of Object.keys(vs.SETUPS)) {
		let count = 0;
		// The span setups' crowded layouts are checked at scale where their overlaps are swept (below).
		const crowded = ['combine', 'span-choice'].includes(vs.getSetup(id).kind);
		const capSize = PLANE_SIZES.at(-1);
		for (const state of reachableStates(id)) {
			for (const label of vd.planeLabels(state)) {
				for (const size of PLANE_SIZES) assert.ok(labelFits(label, size), `${id}: "${label.text}" leaves a ${size}px plane at a = (${state.a}), b = (${state.b}), guess = (${state.guess}), c = ${state.scalar}`);
			}
			if (!crowded) {
				const scaledSize = layoutPlaneSize(capSize * LARGE_SCREEN_SCALE, LARGE_SCREEN_SCALE);
				assert.deepEqual(vectorLayout.placedLabels(state, scaledSize), vectorLayout.placedLabels(state, capSize), `${id}: labels land on the same grid spots at scale ${LARGE_SCREEN_SCALE}`);
			}
			assertFractionsSaid(id, state);
			count++;
		}
		assert.ok(count > 0, `${id}: no states swept`);
		// The opening and each preset, as the pages walk through them, at the page-walk scales on both plane sizes.
		if (crowded) continue;
		const opening = vst.initialState(id);
		const walked = [opening, ...(vs.getSetup(id).presets ?? []).map((preset) => vst.reducer({ ...opening, checked: true }, { type: 'preset', id: preset.id }))];
		for (const state of walked) {
			for (const size of PLANE_SIZES) {
				const base = vectorLayout.placedLabels(state, size);
				for (const scale of PAGE_WALK_SCALES) assert.deepEqual(vectorLayout.placedLabels(state, layoutPlaneSize(size * scale, scale)), base, `${id}: labels at scale ${scale} on a ${size}px plane`);
			}
		}
	}
	// labelAnchor is the arrow's middle plus labelAway's unit step.
	assert.deepEqual(vm.labelAway([0, 0], [4, 0], 1), [0, 1]);
	assert.deepEqual(vm.labelAway([0, 0], [0, 5], -1), [1, 0]);
	assert.deepEqual(vm.labelAway([2, 2], [2, 2], 1), [0, 1]);
	// A label that already fits stays centered where planeLabels put it.
	assert.deepEqual(vm.fitLabel([1, 1], [0, 1], 'a', 440), { at: [1, 1], attach: 'center' });
	// cart-push with push (5, 5): "into the rails" named the line at x = 5 from outside it, past the edge. It moves to the
	// inner side and ends before the line, so its text stays clear of it.
	const railsState = runVec('cart-push', moveTo('a', [3, 4]), { type: 'check' }, moveTo('a', [5, 5]));
	const rails = vd.planeLabels(railsState).find((label) => label.id === 'rails');
	for (const size of PLANE_SIZES) {
		const fitted = vm.fitLabel(rails.at, rails.away, rails.text, size);
		assert.equal(fitted.attach, 'w');
		assert.ok(vm.fittedLabelSpan(fitted, rails.text, size)[1] < 5, `rails label crosses its line at ${size}px`);
	}
	// trips-add after Check with a = (−5, −5), b = (1, 0): trip b's label sat below the bottom edge; it moves above b.
	const lowTrip = vd.planeLabels({ ...vst.initialState('trips-add'), checked: true, a: [-5, -5], b: [1, 0] }).find((label) => label.id === 'b');
	assert.ok(lowTrip.at[1] < -5);
	assert.ok(vm.fitLabel(lowTrip.at, lowTrip.away, lowTrip.text, 440).at[1] > -5);
	assert.throws(() => vm.fitLabel([0, 0], null, 'a', 0), /wider than 0px/);

	// ---- span-reach and span-shape (0014 amendment) ----
	const SLIDER_WEIGHTS = Array.from({ length: 21 }, (_, index) => -5 + index * 0.5);
	const weigh = (c, d) => [{ type: 'scalar', weight: 'c', value: c }, { type: 'scalar', weight: 'd', value: d }];
	const reachAt = (c, d, ...more) => runVec('span-reach', ...weigh(c, d), ...more);
	const isFinitePoint = (point) => point.every(Number.isFinite);

	// validateSetup refuses a flag the slider can't reach, a lined-up opening, a preset off the board, a flag on the
	// diagonal, and a span choice that opens on an independent pair or a short multiple.
	const reachSetup = vs.getSetup('span-reach');
	const shapeSetup = vs.getSetup('span-shape');
	assert.throws(() => vs.validateSetup({ ...reachSetup, target: [1, 0], targetWeights: [1, 0] }), /flag \(1, 0\) needs c = 2\/3 and d = −1\/3, which the slider can't set/);
	assert.throws(() => vs.validateSetup({ ...reachSetup, targetWeights: [2, 1] }), /flag weights c = 2, d = 1 give \(5, 4\), not the flag \(4, 5\)/);
	assert.throws(() => vs.validateSetup({ ...reachSetup, opening: { ...reachSetup.opening, b: [4, 2] } }), /line up, so the flag has no single answer/);
	assert.throws(() => vs.validateSetup({ ...reachSetup, presets: [{ id: 'far', label: 'Far', a: [2, 1], b: [1, 2], scalar: 3, scalarD: 1 }] }), /preset "far": c a = \(6, 3\) or c a \+ d b = \(7, 5\) leaves the board/);
	assert.throws(() => vs.validateSetup({ ...reachSetup, presets: [{ id: 'no-d', label: 'No d', a: [2, 1], b: [1, 2], scalar: 1 }] }), /preset "no-d" has no d/);
	assert.throws(() => vs.validateSetup({ ...reachSetup, target: [3, 3], targetWeights: [1, 1] }), /on the diagonal/);
	assert.throws(() => vs.validateSetup({ ...reachSetup, opening: { ...reachSetup.opening, scalarD: 2 } }), /opens on the flag/);
	assert.throws(() => vs.validateSetup({ ...reachSetup, opening: { ...reachSetup.opening, scalarD: undefined } }), /no slider range, flag, flag weights or opening d/);
	assert.throws(() => vs.validateSetup({ ...shapeSetup, opening: { ...shapeSetup.opening, b: [1, 2] } }), /must be a whole multiple of a = \(2, 1\)/);
	assert.throws(() => vs.validateSetup({ ...shapeSetup, opening: { ...shapeSetup.opening, b: [2, 1] } }), /at least 2 times as long/);
	assert.throws(() => vs.validateSetup({ ...shapeSetup, opening: { ...shapeSetup.opening, a: [4, 2], b: [2, 1] } }), /at least 2 times as long/);
	assert.throws(() => vs.validateSetup({ ...shapeSetup, stages: ['arrows'] }), /never shows/);

	// The tray: one slider on trips-scale, two on span-reach, none elsewhere; the c slider keeps "Scale c".
	assert.deepEqual(Object.fromEntries(Object.keys(vs.SETUPS).map((id) => [id, vst.sliderWeights(vs.getSetup(id))])), {
		'trips-add': [], 'trips-scale': ['c'], 'cart-push': [], align: [], 'span-reach': ['c', 'd'], 'span-shape': [], 'city-walk': [],
	});
	assert.deepEqual(vd.WEIGHT_LABELS, { c: 'Scale c', d: 'Scale d' });
	assert.equal(vd.weightDescription('c')(1), 'scale c, 1');
	assert.equal(vd.weightDescription('d')(1), 'scale d, 1');
	assert.equal(vd.weightDescription('d')(-0.5), 'scale d, −0.5');
	assert.equal(vd.scalarDescription(1), 'scale c, 1');
	assert.equal(vd.CONTROL_LABELS.spanLegend, 'Your guess: the span of a and b is');
	assert.deepEqual(vd.SPAN_OPTIONS.map((option) => [option.value, option.label]), [['origin', 'Only the origin'], ['line', 'A line'], ['plane', 'The whole plane']]);

	// ---- span-reach ----
	const reachOpen = vst.initialState('span-reach');
	assert.deepEqual([reachOpen.a, reachOpen.b, reachOpen.scalar, reachOpen.scalarD, reachOpen.stage], [[2, 1], [1, 2], 1, 1, 'arrows']);
	assert.equal(reachOpen.activePreset, null, 'the opening matches no preset');
	assert.equal(vd.boardLabel(reachOpen), 'Two vectors a and b, scaled by c and d and added tip to tail. Set c and d with the sliders so c a + d b lands on the flag, then press Check.');
	assert.equal(vd.statusLine(reachOpen), 'Goal: set c and d so that c a + d b lands on the flag. Then press Check.');
	assert.deepEqual(vd.readoutLines(reachOpen), ['c = 1, d = 1. c a + d b = (3, 3). The flag is at (4, 5).']);
	assert.equal(vd.ochreElement(reachOpen), 'flag');
	assert.deepEqual(vd.presetsFor(reachOpen), []);
	assert.equal(vd.chalkNote(reachOpen), null);
	assert.ok(vst.stageAllowed(reachOpen, 'lists') && !vst.stageAllowed(reachOpen, 'trips'));
	// The three edge sentences.
	assert.deepEqual(vd.readoutLines(reachAt(5, -5)), ['c = 5, d = −5. c a + d b = (5, −5). The flag is at (4, 5).', 'c a = (10, 5) is past the edge of the board, so the drawing stops at the edge.']);
	assert.deepEqual(vd.readoutLines(reachAt(2, 2)), ['c = 2, d = 2. c a + d b = (6, 6). The flag is at (4, 5).', 'c a + d b = (6, 6) is past the edge of the board, so the drawing stops at the edge.']);
	assert.deepEqual(vd.readoutLines(reachAt(5, 5)), [
		'c = 5, d = 5. c a + d b = (15, 15). The flag is at (4, 5).',
		'c a = (10, 5) and c a + d b = (15, 15) are past the edge of the board, so the drawing stops at the edge.',
	]);
	assert.equal(vd.edgeSentence(reachOpen), null);
	assert.equal(vd.edgeSentence(vst.initialState('trips-scale')), null);
	// Weight d sets d on combine only, and its errors name it.
	assert.equal(reachAt(1, 3).scalarD, 3);
	assert.equal(reachAt(1, 3).scalar, 1);
	assert.throws(() => vst.reducer(reachOpen, { type: 'scalar', weight: 'd', value: 5.5 }), (error) => error.message === 'VectorBoard2D: d = 5.5 is outside −5 to 5.');
	assert.throws(() => vst.reducer(reachOpen, { type: 'scalar', weight: 'd', value: 0.25 }), (error) => error.message === "VectorBoard2D: d = 0.25 isn't a step of 0.5.");
	assert.equal(vst.reducer(reachOpen, { type: 'scalar', weight: 'd', value: 1 }), reachOpen);
	// a and b are the question: no handles, every step refused with the visible reason.
	assert.deepEqual(vst.handleIds(reachOpen), []);
	assert.deepEqual(vd.handlesFor(reachOpen), []);
	for (const id of ['a', 'b']) for (const axis of ['x', 'y']) for (const direction of [-1, 1]) assert.equal(vst.stepRefusal(reachOpen, id, axis, direction)?.kind, 'locked');
	assert.equal(vd.announcementFor(vst.reducer(reachOpen, step('b', 'y', 1)), step('b', 'y', 1)), 'a and b are the question. Press Check first.');
	assert.equal(vst.reducer(reachOpen, moveTo('a', [3, 3])), reachOpen);
	assert.equal(vst.reducer(reachOpen, { type: 'preset', id: 'east-north' }), reachOpen);
	assert.equal(vd.checkRefusal(reachOpen), null);
	// Check: retry, with "Show the answer" after two misses; the verdicts word for word.
	const reachMiss = reachAt(1, 1, { type: 'check' });
	assert.equal(reachMiss.feedback.result, 'other');
	assert.equal(vd.feedbackLine(reachMiss), 'Not quite. 1 × a + 1 × b = (3, 3), and the flag is at (4, 5).');
	const reachTwoMisses = vst.reducer(reachMiss, { type: 'check' });
	assert.equal(vd.feedbackLine(reachTwoMisses), 'Not quite. 1 × a + 1 × b = (3, 3), and the flag is at (4, 5). You can now show the answer.');
	const reachShown = vst.reducer(reachTwoMisses, { type: 'show-answer' });
	assert.deepEqual([reachShown.scalar, reachShown.scalarD, reachShown.checked, reachShown.feedback.kind], [1, 2, true, 'shown']);
	assert.equal(vd.feedbackLine(reachShown), 'Here it is. 1 × a + 2 × b = (2, 1) + (2, 4) = (4, 5), the flag.');
	assert.equal(reachAt(2, 1, { type: 'check' }).feedback.result, 'swapped');
	assert.equal(vd.feedbackLine(reachAt(2, 1, { type: 'check' })), 'Not quite. 2 × a + 1 × b = (5, 4), the flag with east and north swapped. Look again at which weight scales a.');
	assert.equal(vd.feedbackLine(reachAt(1, -1, { type: 'check' })), 'Not quite. 1 × a + (−1) × b = (1, −1), and the flag is at (4, 5).');
	const reachDone = reachAt(1, 2, { type: 'check' });
	assert.equal(reachDone.feedback.result, 'match');
	assert.equal(vd.feedbackLine(reachDone), 'Yes. 1 × a + 2 × b = (2, 1) + (2, 4) = (4, 5), the flag.');
	// After Check: the span sentence, and the flag sentence only once the verdict has gone.
	assert.equal(vd.statusLine(reachDone), 'Change c or d, drag the tips of a and b, or try a preset.');
	assert.deepEqual(vd.readoutLines(reachDone), ['c = 1, d = 2. c a + d b = (4, 5). The flag is at (4, 5).', 'a and b point along different lines, so their span is the whole plane.']);
	const reachMoved = vst.reducer(reachDone, { type: 'scalar', weight: 'c', value: 1.5 });
	assert.equal(reachMoved.feedback, null);
	assert.deepEqual(vd.readoutLines(reachMoved), [
		'c = 1.5, d = 2. c a + d b = (5, 5.5). The flag is at (4, 5).',
		'c a + d b = (5, 5.5) is past the edge of the board, so the drawing stops at the edge.',
		'a and b point along different lines, so their span is the whole plane.',
		'The flag is 1 × a + 2 × b.',
	]);
	// A slider commit says only the reader's values and the edge: the span and flag don't change with c or d.
	assert.equal(vd.announcementFor(reachMoved, { type: 'scalar', weight: 'c', value: 1.5 }), 'c = 1.5, d = 2. c a + d b = (5, 5.5). The flag is at (4, 5). c a + d b = (5, 5.5) is past the edge of the board, so the drawing stops at the edge.');
	assert.equal(vd.announcementFor(reachAt(2, 2), { type: 'scalar', weight: 'd', value: 2 }), 'c = 2, d = 2. c a + d b = (6, 6). The flag is at (4, 5). c a + d b = (6, 6) is past the edge of the board, so the drawing stops at the edge.');
	assert.deepEqual(vd.handlesFor(reachDone).map((handle) => handle.label), ['Tip of vector a. It also moves with the buttons under the plane', 'Tip of vector b. It also moves with the buttons under the plane']);
	assert.equal(vd.handleAnnouncement(reachDone, 'a'), 'a = (2, 1), b = (1, 2). c a + d b = (4, 5). a and b point along different lines, so their span is the whole plane.');
	assert.equal(vd.handleAnnouncement(vst.reducer(reachOpen, { type: 'table', open: false }), 'a'), 'a = (2, 1), b = (1, 2). c a + d b = (3, 3).');
	// Steppers after Check run to ±5 and refuse at the edge with the shared sentence.
	const reachEast = vst.reducer(reachDone, step('a', 'x', 1));
	assert.deepEqual(reachEast.a, [3, 1]);
	const reachWall = [1, 2, 3].reduce((state) => vst.reducer(state, step('a', 'x', 1)), reachEast);
	assert.deepEqual(reachWall.a, [5, 1]);
	assert.equal(vd.refusalText(reachWall, reachWall.refusal), "a can't go further east: the board ends at 5.");
	// The flag sentence: the weights, or why the slider can't set them, or why nothing reaches the flag.
	const reachWith = (a, b) => vst.reducer(vst.reducer(reachMoved, moveTo('a', a)), moveTo('b', b));
	assert.equal(vd.flagSentence(reachWith([3, 1], [1, 3])), "The flag is 7/8 × a + 11/8 × b, which the slider can't set: it moves in steps of 0.5 from −5 to 5.");
	assert.equal(vd.flagSentence(reachWith([4, 2], [3, 2])), "The flag is −3.5 × a + 6 × b, which the slider can't set: it moves in steps of 0.5 from −5 to 5.");
	assert.equal(vd.flagSentence(reachWith([4, 5], [0, 0])), 'The flag is on that line, so some c and d reach it.');
	// "some c and d reach it" holds on the slider too: for every a and b on the ±5 grid whose span is a line through
	// the flag, some c and d on the slider's steps land exactly on it.
	{
		const { scaleRange, target } = (await import('../src/components/react/vectorBoard/setups.ts')).getSetup('span-reach');
		const weights = [];
		for (let w = scaleRange.min; w <= scaleRange.max + 1e-9; w += scaleRange.step) weights.push(w);
		const grid = [];
		for (let x = -5; x <= 5; x += 1) for (let y = -5; y <= 5; y += 1) grid.push([x, y]);
		let lineCases = 0;
		for (const a of grid) {
			for (const b of grid) {
				if (vd.flagSentence({ ...reachDone, a, b }) !== 'The flag is on that line, so some c and d reach it.') continue;
				lineCases += 1;
				const reached = weights.some((c) => weights.some((d) => c * a[0] + d * b[0] === target[0] && c * a[1] + d * b[1] === target[1]));
				assert.ok(reached, `span-reach: a = (${a}), b = (${b}) put the flag on their line, but no slider c and d reach it`);
			}
		}
		assert.ok(lineCases > 0, 'span-reach: some a and b put the flag on their line');
	}
	assert.equal(vd.flagSentence(reachWith([0, 0], [0, 0])), 'The flag is not at the origin, so no c and d reach it.');
	assert.equal(vd.flagSentence({ ...reachDone, a: [1, 2], b: [2, 1] }), 'The flag is 2 × a + 1 × b.');
	assert.equal(vd.flagSentence({ ...reachDone, a: [1, 0], b: [0, -1] }), 'The flag is 4 × a + (−5) × b.');
	// spanSentence, case by case, in its pinned order (a zero vector before any multiple).
	const spanCases = [
		[[2, 1], [1, 2], 'a and b point along different lines, so their span is the whole plane.'],
		[[2, 1], [-4, -2], 'b = −2 × a, so a and b lie on one line through the origin, and every c a + d b stays on it. The span is that line.'],
		[[2, 1], [2, 1], 'b = a, so a and b lie on one line through the origin, and every c a + d b stays on it. The span is that line.'],
		[[2, 1], [4, 2], 'b = 2 × a, so a and b lie on one line through the origin, and every c a + d b stays on it. The span is that line.'],
		[[2, 1], [-2, -1], 'b = −1 × a, so a and b lie on one line through the origin, and every c a + d b stays on it. The span is that line.'],
		[[2, 2], [3, 3], 'b = 1.5 × a, so a and b lie on one line through the origin, and every c a + d b stays on it. The span is that line.'],
		[[3, 3], [1, 1], 'a = 3 × b, so a and b lie on one line through the origin, and every c a + d b stays on it. The span is that line.'],
		[[3, 3], [4, 4], 'a and b lie on one line through the origin, so every c a + d b stays on it. The span is that line.'],
		[[3, 1], [0, 0], 'b is the zero vector, so it adds nothing: the span is the line through a.'],
		[[0, 0], [3, 1], 'a is the zero vector, so it adds nothing: the span is the line through b.'],
		[[0, 0], [0, 0], 'a and b are both the zero vector, so every c a + d b is (0, 0). The span is just the origin.'],
	];
	for (const [a, b, sentence] of spanCases) assert.equal(vd.spanSentence(a, b), sentence, `span of ${a} and ${b}`);
	assert.equal(vd.weightText(fraction(-7, 2)), '−3.5');
	assert.equal(vd.weightText(fraction(7, 8)), '7/8');
	assert.equal(vd.weightText(fraction(-4, 3)), '−4/3');
	// Presets, after Check: each sets a, b, c and d, and a slider move leaves it.
	assert.deepEqual(vd.presetsFor(reachDone).map((preset) => preset.label), ['East and north', 'Weights swapped', 'A step back', 'Same line']);
	const reachPreset = (id) => vst.reducer(reachDone, { type: 'preset', id });
	const presetValues = {
		'east-north': [[1, 0], [0, 1], 4, 5],
		'weights-swapped': [[2, 1], [1, 2], 2, 1],
		'step-back': [[2, 1], [1, 2], -1, 1],
		'same-line': [[2, 1], [4, 2], 1, 0.5],
	};
	for (const [id, values] of Object.entries(presetValues)) {
		const state = reachPreset(id);
		assert.deepEqual([state.a, state.b, state.scalar, state.scalarD], values, id);
		assert.equal(state.activePreset, id);
		assert.equal(vd.ochreElement(state), 'flag', id);
		assert.equal(vst.reducer(state, { type: 'scalar', weight: 'd', value: -2 }).activePreset, null, id);
	}
	assert.deepEqual(vd.readoutLines(reachPreset('east-north')), ['c = 4, d = 5. c a + d b = (4, 5). The flag is at (4, 5).', 'a and b point along different lines, so their span is the whole plane.', 'The flag is 4 × a + 5 × b.']);
	assert.equal(
		vd.announcementFor(reachPreset('same-line'), { type: 'preset', id: 'same-line' }),
		'c = 1, d = 0.5. c a + d b = (4, 2). The flag is at (4, 5). b = 2 × a, so a and b lie on one line through the origin, and every c a + d b stays on it. The span is that line. The flag is off that line, so no c and d reach it.',
	);
	assert.equal(vd.ochreElement(reachMiss), 'flag');
	assert.equal(vd.ochreElement(reachDone), 'flag');
	assert.equal(vd.chalkNote(reachDone), null);
	// Lists: a, b and c a + d b as columns, and the reader's own sum, before Check.
	const reachLists = runVec('span-reach', { type: 'stage', stage: 'lists' });
	assert.deepEqual(vd.columnVectors(reachLists).map((column) => column.spoken), ['a is the column 2, 1', 'b is the column 1, 2', 'c a + d b is the column 3, 3']);
	assert.equal(vd.listsLine(reachLists), 'c a + d b = (1 × 2 + 1 × 1, 1 × 1 + 1 × 2) = (3, 3)');
	assert.equal(vd.listsLine(vst.reducer(reachLists, { type: 'scalar', weight: 'c', value: -1 })), 'c a + d b = ((−1) × 2 + 1 × 1, (−1) × 1 + 1 × 2) = (−1, 1)');
	assert.equal(vd.listsLine(reachOpen), null);
	// The table: a, b, c a, d b and c a + d b; only a and b have steppers.
	assert.deepEqual(vd.tableRows(reachOpen).map((tableRow) => [tableRow.name, tableRow.x, tableRow.y, tableRow.length, tableRow.stepId]), [
		['a', '2', '1', '√5 ≈ 2.24', 'a'],
		['b', '1', '2', '√5 ≈ 2.24', 'b'],
		['c a', '2', '1', '√5 ≈ 2.24', null],
		['d b', '1', '2', '√5 ≈ 2.24', null],
		['c a + d b', '3', '3', '√18 ≈ 4.24', null],
	]);
	assert.equal(vd.tableFoldSentence(reachOpen), 'It has a row each for a, b, c a, d b and c a + d b, with x, y and length.');
	// The plane: no c a at c = 0 (not even a zero ring), one label for two zero vectors, and the flag's label clear of
	// its ring at every plane size.
	const labelTexts = (state) => vd.planeLabels(state).map((label) => label.text);
	assert.ok(!labelTexts(reachAt(0, 1)).includes('c a'));
	assert.ok(!labelTexts(reachAt(0, 1)).includes('zero vector'));
	assert.deepEqual(vd.combinePieces(reachAt(0, 1)).map((piece) => piece.id), ['scaledB']);
	assert.deepEqual(labelTexts(reachOpen), ['a', 'b', 'c a', 'd b', 'flag']);
	assert.deepEqual(labelTexts({ ...reachDone, a: [0, 0], b: [0, 0] }).filter((text) => text.includes('zero')), ['a and b: zero vectors']);
	assert.ok(labelTexts(reachPreset('same-line')).includes('span'));
	// The span label takes the half of the line away from the handles: on Same line b's tip sits at 0.8 of the positive
	// end, (4, 2), so the label goes to the negative half.
	assert.ok(labelAt(vd.planeLabels(reachPreset('same-line')), 'span')[0] < 0);
	assert.ok(!labelTexts(reachDone).includes('span'));
	assert.deepEqual(vd.spanLine(reachPreset('same-line')), [[-5, -2.5], [5, 2.5]]);
	assert.equal(vd.spanLine(reachOpen), null);
	// Labels on span-reach and span-shape (labelLayout.ts, 0014 amendment of 2026-11-26) clear each other, every arrow,
	// arrowhead, ring, dot and handle, and the axis numbers' row and column, on PLANE_SIZES and the 325px plane of a
	// 375px phone, where "c a" sat on b's dashed arrow, "b" on the y-axis 1 and "a" among the x-axis numbers. Each
	// label also stays beside what it names.
	{
		const layout = await import('../src/components/react/vectorBoard/labelLayout.ts');
		const SPAN_PLANE_SIZES = [270, 325, 440];
		const VECTOR_PLANE_CAP = 440;
		// The presets the span pages walk through, at the page-walk scales on every plane size.
		for (const id of ['span-reach', 'span-shape']) {
			const opening = vst.initialState(id);
			const walked = [opening, { ...opening, checked: true }, ...vs.getSetup(id).presets.map((preset) => vst.reducer({ ...opening, checked: true }, { type: 'preset', id: preset.id }))];
			for (const state of walked) {
				for (const size of SPAN_PLANE_SIZES) {
					const base = layout.placedLabels(state, size);
					for (const scale of PAGE_WALK_SCALES) assert.deepEqual(layout.placedLabels(state, layoutPlaneSize(size * scale, scale)), base, `${id}: labels at scale ${scale} on a ${size}px plane`);
				}
			}
		}
		assert.equal(layout.segmentToBox([0, 0], [4, 0], { left: 1, right: 2, bottom: 1, top: 2 }), 1);
		assert.equal(layout.segmentToBox([0, 0], [4, 4], { left: 1, right: 2, bottom: 1, top: 2 }), 0);
		assert.equal(layout.segmentToBox([4, 5], [4, 5], { left: 1, right: 2, bottom: 1, top: 5 }), 2);
		assert.ok(PLANE_SIZES.every((size) => SPAN_PLANE_SIZES.includes(size)));
		/** The segment (or point) a label names. */
		const named = (state, id) => {
			switch (id) {
				case 'a':
				case 'b':
					return [[0, 0], state[id]];
				case 'zero':
					return [[0, 0], [0, 0]];
				case 'flag':
					return [vs.getSetup('span-reach').target, vs.getSetup('span-reach').target];
				case 'span':
					return vd.spanLine(state);
				default: {
					const piece = vd.combinePieces(state).find((candidate) => candidate.id === id);
					return [piece.from, piece.to];
				}
			}
		};
		/** Everything a placed label covers or strays from, as "text ~ what" strings; empty when the layout is clear. */
		const crowding = (state, size) => {
			const labels = layout.placedLabels(state, size);
			if (size === VECTOR_PLANE_CAP) {
				assert.deepEqual(layout.placedLabels(state, layoutPlaneSize(size * LARGE_SCREEN_SCALE, LARGE_SCREEN_SCALE)), labels, `labels land on the same grid spots at scale ${LARGE_SCREEN_SCALE}: ${JSON.stringify(state)}`);
			}
			const boxes = labels.map((label) => fittedLabelBox(label, label.text, size));
			const obstacles = layout.planeObstacles(state, size);
			const rows = layout.axisNumberRows(size);
			return labels.flatMap((label, index) => {
				const box = boxes[index];
				const found = [
					...obstacles.filter((obstacle) => layout.obstacleHitsBox(obstacle, box)).map((obstacle) => `${label.text} ~ ${obstacle.id}`),
					...rows.filter((row) => layout.boxesOverlap(row, box)).map(() => `${label.text} ~ axis numbers`),
					...labels.flatMap((other, otherIndex) => (otherIndex > index && layout.boxesOverlap(boxes[otherIndex], box) ? [`${label.text} ~ ${other.text}`] : [])),
				];
				const [from, to] = named(state, label.id);
				const reach = layout.segmentToBox(from, to, box);
				if (reach > layout.NAMING_REACH) found.push(`${label.text} strays from what it names`);
				const arrows = layout.arrowSegments(state);
				if (arrows.some((arrow) => arrow.id === label.id) && arrows.some((arrow) => arrow.id !== label.id && layout.segmentToBox(arrow.from, arrow.to, box) + layout.NEARNESS_MARGIN < reach)) found.push(NEARER);
				return found;
			});
		};
		// A label clearly nearer another arrow than its own is avoided whenever a clear layout allows it, but on crowded
		// planes the only clear spots can be near both; those states are tallied apart from the overlaps (0014).
		const NEARER = 'nearer another arrow';
		const nearerTally = { presets: 0, shape: 0, dragged: 0 };
		/** The overlaps and strays in a layout, with a state that has a label nearer another arrow tallied under `key`. */
		const overlapsIn = (state, size, key) => {
			const all = crowding(state, size);
			const found = all.filter((text) => text !== NEARER);
			if (found.length !== all.length) nearerTally[key]++;
			return found;
		};
		const pairOf = (preset) => ({ a: preset.a, b: preset.b });
		// span-reach: the opening pair and every preset pair, at all 441 slider states, before and after Check. On East and
		// north, a = (1, 0) lies under c a on the x-axis; when c a and d b fence it in against the y-axis numbers, a's label
		// has no clear spot on the narrow planes (0014) and covers only axis numbers, never an arrow or another label.
		const reachExceptions = [];
		for (const pair of [reachSetup.opening, ...reachSetup.presets].map(pairOf)) {
			for (const checked of [false, true]) {
				for (const scalar of SLIDER_WEIGHTS) {
					for (const scalarD of SLIDER_WEIGHTS) {
						const state = { ...reachOpen, ...pair, scalar, scalarD, checked };
						for (const size of SPAN_PLANE_SIZES) {
							const found = overlapsIn(state, size, 'presets');
							if (found.length > 0) reachExceptions.push(`(${pair.a}) (${pair.b}) c = ${scalar}, d = ${scalarD}${checked ? ', checked' : ''}, ${size}px: ${found.join(', ')}`);
						}
					}
				}
			}
		}
		assert.deepEqual(reachExceptions, [
			'(1,0) (0,1) c = 1.5, d = 1.5, 270px: a ~ axis numbers',
			'(1,0) (0,1) c = 1.5, d = 1.5, 325px: a ~ axis numbers',
			'(1,0) (0,1) c = 2, d = 1, 270px: a ~ axis numbers',
			'(1,0) (0,1) c = 2, d = 1.5, 270px: a ~ axis numbers',
			'(1,0) (0,1) c = 2, d = 2, 270px: a ~ axis numbers',
			'(1,0) (0,1) c = 1.5, d = 1.5, checked, 270px: a ~ axis numbers',
			'(1,0) (0,1) c = 1.5, d = 1.5, checked, 325px: a ~ axis numbers',
			'(1,0) (0,1) c = 2, d = 1, checked, 270px: a ~ axis numbers',
			'(1,0) (0,1) c = 2, d = 1.5, checked, 270px: a ~ axis numbers',
			'(1,0) (0,1) c = 2, d = 2, checked, 270px: a ~ axis numbers',
		]);
		// span-shape: the opening and the presets before Check, and every pair within ±5 after it. On the narrow planes a
		// few states have no clear spot (0014): two zero vectors, whose 21-character label is wider than the plane left of
		// the y-axis numbers, and a short arrow on the x-axis, or one step below it, under a vector a little above it,
		// which fences the arrow in against the axis numbers. Each covers only axis numbers.
		const shapeExceptions = [];
		for (const pair of [shapeSetup.opening, ...shapeSetup.presets].map(pairOf)) {
			for (const size of SPAN_PLANE_SIZES) {
				const found = overlapsIn({ ...vst.initialState('span-shape'), ...pair }, size, 'shape');
				if (found.length > 0) shapeExceptions.push(`before Check (${pair.a}) (${pair.b}) ${size}px: ${found.join(', ')}`);
			}
		}
		const gridWithinView = Array.from({ length: 11 }, (_, index) => index - 5).flatMap((x) => Array.from({ length: 11 }, (_, index) => [x, index - 5]));
		for (const a of gridWithinView) {
			for (const b of gridWithinView) {
				for (const size of SPAN_PLANE_SIZES) {
					const found = overlapsIn({ ...vst.initialState('span-shape'), a, b, checked: true }, size, 'shape');
					if (found.length > 0) shapeExceptions.push(`(${a}) (${b}) ${size}px: ${found.join(', ')}`);
				}
			}
		}
		assert.deepEqual(shapeExceptions, [
			'before Check (0,0) (0,0) 270px: a and b: zero vectors ~ axis numbers',
			'before Check (0,0) (0,0) 325px: a and b: zero vectors ~ axis numbers',
			'(0,0) (0,0) 270px: a and b: zero vectors ~ axis numbers',
			'(0,0) (0,0) 325px: a and b: zero vectors ~ axis numbers',
			'(1,-1) (1,-1) 270px: b ~ axis numbers',
			'(1,0) (2,1) 270px: a ~ axis numbers',
			'(1,0) (2,1) 325px: a ~ axis numbers',
			'(1,0) (4,2) 270px: a ~ axis numbers',
			'(1,0) (4,2) 325px: a ~ axis numbers',
			'(1,0) (5,2) 270px: a ~ axis numbers',
			'(1,0) (5,3) 270px: a ~ axis numbers',
			'(2,0) (5,2) 270px: a ~ axis numbers',
			'(2,1) (1,0) 270px: b ~ axis numbers',
			'(2,1) (1,0) 325px: b ~ axis numbers',
			'(4,2) (1,0) 270px: b ~ axis numbers',
			'(4,2) (1,0) 325px: b ~ axis numbers',
			'(5,2) (1,0) 270px: b ~ axis numbers',
			'(5,2) (2,0) 270px: b ~ axis numbers',
			'(5,3) (1,0) 270px: b ~ axis numbers',
		]);
		// span-reach after Check with a and b dragged anywhere within ±5, at the opening weights c = d = 1. Some dragged
		// pairs crowd so many arrows near the axes or the flag that no clear spot exists, and the label then takes its
		// least crowded spot. No label strays, and the tally is pinned so a change to the layout shows here (0014).
		const draggedTally = Object.fromEntries(SPAN_PLANE_SIZES.map((size) => [size, 0]));
		for (const a of gridWithinView) {
			for (const b of gridWithinView) {
				for (const size of SPAN_PLANE_SIZES) {
					const found = overlapsIn({ ...reachOpen, a, b, checked: true }, size, 'dragged');
					assert.ok(!found.some((text) => text.includes('strays')), `span-reach: a label strays at a = (${a}), b = (${b}), ${size}px: ${found.join(', ')}`);
					if (found.length > 0) draggedTally[size]++;
				}
			}
		}
		assert.deepEqual(draggedTally, { 270: 533, 325: 132, 440: 2 });
		assert.deepEqual(nearerTally, { presets: 197, shape: 68, dragged: 637 });
	}
	{
		const flag = vd.planeLabels(reachOpen).find((label) => label.id === 'flag');
		for (const size of PLANE_SIZES) {
			const [left, right] = vm.fittedLabelSpan(vm.fitLabel(flag.at, flag.away, flag.text, size), flag.text, size);
			assert.ok(right <= 4 - 0.32 || left >= 4 + 0.32, `the flag label covers its ring on a ${size}px plane`);
		}
	}
	// The 441 slider states on the opening pair, before and after Check: nothing NaN, the edge sentence exactly when c a
	// or the sum is off the board, and the sum dot exactly when the sum is on it.
	{
		const tally = { scaledOnly: 0, sumOnly: 0, both: 0, none: 0 };
		const unmarked = [];
		for (const c of SLIDER_WEIGHTS) {
			for (const d of SLIDER_WEIGHTS) {
				const scaled = vm.scale(c, [2, 1]);
				const sum = vm.combine(c, [2, 1], d, [1, 2]);
				const scaledOff = !vm.withinView(scaled);
				const sumOff = !vm.withinView(sum);
				tally[scaledOff && sumOff ? 'both' : scaledOff ? 'scaledOnly' : sumOff ? 'sumOnly' : 'none']++;
				if (d !== 0 && !sumOff && vm.clipSegment(scaled, sum) === null) unmarked.push([c, d]);
				for (const checked of [false, true]) {
					const state = { ...reachOpen, scalar: c, scalarD: d, checked };
					assert.equal(vd.edgeSentence(state) !== null, scaledOff || sumOff, `edge sentence at c = ${c}, d = ${d}`);
					assert.equal(vd.readoutLines(state).some((line) => line.includes('past the edge')), scaledOff || sumOff);
					const dot = vd.sumDot(state);
					assert.equal(dot !== null, !sumOff, `sum dot at c = ${c}, d = ${d}`);
					for (const piece of vd.combinePieces(state)) {
						assert.ok(isFinitePoint(piece.from) && isFinitePoint(piece.to) && vm.withinView(piece.from) && vm.withinView(piece.to), `piece ${piece.id} at c = ${c}, d = ${d}`);
						if (piece.head) assert.ok(vm.withinView(piece.id === 'scaled' ? scaled : sum));
					}
					for (const label of vd.planeLabels(state)) assert.ok(isFinitePoint(label.at), `label "${label.text}" at c = ${c}, d = ${d}`);
				}
			}
		}
		assert.deepEqual(tally, { scaledOnly: 38, sumOnly: 122, both: 172, none: 109 });
		// Where d b only touches the board's edge, the plane would leave the sum unmarked without the dot.
		assert.deepEqual(unmarked, [[-5, 5], [-4.5, 4], [-4, 3], [-3.5, 2], [-3, 1], [3, -1], [3.5, -2], [4, -3], [4.5, -4], [5, -5]]);
		for (const [c, d] of unmarked) {
			const state = reachAt(c, d);
			assert.ok(!vd.combinePieces(state).some((piece) => piece.id === 'scaledB'));
			assert.deepEqual(vd.sumDot(state), vm.combine(c, [2, 1], d, [1, 2]));
		}
		assert.deepEqual(vd.sumDot(reachAt(3, -1)), [5, 1]);
	}
	// Dragged a and b after Check (a seeded sample): heads only on tips that are on the board and pieces long enough to
	// carry one, and every label inside the plane.
	{
		let seed = 20261125;
		const next = () => {
			seed = (seed * 1103515245 + 12345) % 2147483648;
			return seed / 2147483648;
		};
		const pick = (list) => list[Math.floor(next() * list.length)];
		const whole = Array.from({ length: 11 }, (_, index) => index - 5);
		for (let sample = 0; sample < 3000; sample++) {
			const state = { ...reachDone, feedback: null, a: [pick(whole), pick(whole)], b: [pick(whole), pick(whole)], scalar: pick(SLIDER_WEIGHTS), scalarD: pick(SLIDER_WEIGHTS) };
			for (const piece of vd.combinePieces(state)) {
				const length = Math.hypot(piece.to[0] - piece.from[0], piece.to[1] - piece.from[1]);
				assert.ok(length > 0, `empty piece at ${JSON.stringify(state)}`);
				if (piece.head) assert.ok(length >= 0.6, `short headed piece at a = ${state.a}, b = ${state.b}, c = ${state.scalar}, d = ${state.scalarD}`);
			}
			for (const label of vd.planeLabels(state)) {
				for (const size of PLANE_SIZES) assert.ok(labelFits(label, size), `span-reach: "${label.text}" leaves a ${size}px plane at a = ${state.a}, b = ${state.b}, c = ${state.scalar}, d = ${state.scalarD}`);
			}
			assert.ok(!/[·‖û]/.test([...vd.readoutLines(state), vd.handleAnnouncement(state, 'a')].join(' ')));
		}
	}
	// No spoilers before Check: every slider state, after one and two misses, in the visible text, the verdict and
	// every announcement a pre-Check action makes.
	{
		// A miss echoes the reader's own weights ("−1 × a + 2 × b"), so the answer counts only as a whole term.
		const reachForbidden = ['c = 1 and d = 2', 'every point', 'span', 'one line', 'The flag is 1'];
		const reachAnswer = /(?<![−\d.(])1 × a \+ 2 × b/;
		const assertReachFree = (texts, where) => {
			assertNone(texts, reachForbidden, where);
			for (const text of texts) assert.ok(!reachAnswer.test(text), `${where}: "${text}" gives away 1 × a + 2 × b`);
		};
		assert.ok(reachAnswer.test('Yes. 1 × a + 2 × b = (4, 5)') && !reachAnswer.test('−1 × a + 2 × b') && !reachAnswer.test('11 × a + 2 × b'));
		for (const c of SLIDER_WEIGHTS) {
			for (const d of SLIDER_WEIGHTS) {
				let state = reachAt(c, d);
				for (let presses = 0; presses <= 2 && !state.checked; presses++) {
					const where = `span-reach c = ${c}, d = ${d}, ${presses} Check presses`;
					assertReachFree([...answerFreeText(state), vd.feedbackLine(state) ?? ''], where);
					assertReachFree(['c', 'd'].map((weight) => vd.announcementFor(state, { type: 'scalar', weight, value: weight === 'c' ? c : d })), where);
					if (presses > 0) assertReachFree([vd.announcementFor(state, { type: 'check' })], where);
					state = vst.reducer(state, { type: 'check' });
				}
			}
		}
		for (const id of ['a', 'b']) {
			const refused = vst.reducer(reachOpen, step(id, 'x', 1));
			assert.equal(refused.refusal?.kind, 'locked');
			assertReachFree([vd.announcementFor(refused, step(id, 'x', 1))], `span-reach refused step on ${id}`);
		}
	}

	// ---- span-shape ----
	const shapeOpen = vst.initialState('span-shape');
	assert.equal(vd.boardLabel(shapeOpen), 'Two vectors a and b. Pick whether their span is only the origin, a line or the whole plane, then press Check.');
	assert.equal(vd.statusLine(shapeOpen), 'What can c a + d b reach: only the origin, a line or the whole plane? Pick your guess, then press Check.');
	assert.deepEqual(vd.readoutLines(shapeOpen), ['a = (2, 1), b = (−4, −2).']);
	assert.deepEqual(vd.handlesFor(shapeOpen), []);
	assert.equal(vd.ochreElement(shapeOpen), null);
	assert.equal(vd.chalkNote(shapeOpen), null);
	assert.equal(vd.spanLine(shapeOpen), null);
	assert.equal(shapeOpen.activePreset, null);
	assert.deepEqual(vd.columnVectors(shapeOpen), []);
	assert.equal(vd.listsLine(shapeOpen), null);
	for (const id of ['a', 'b']) assert.equal(vst.stepRefusal(shapeOpen, id, 'y', -1)?.kind, 'locked');
	// Picking announces the guess; Check without one is refused with a visible reason (align keeps its own text).
	const guessWords = { origin: 'Your guess: the span is only the origin.', line: 'Your guess: the span is a line.', plane: 'Your guess: the span is the whole plane.' };
	for (const [guess, words] of Object.entries(guessWords)) assert.equal(vd.announcementFor(vst.reducer(shapeOpen, { type: 'span-guess', guess }), { type: 'span-guess', guess }), words);
	const shapeRefused = vst.reducer(shapeOpen, { type: 'check' });
	assert.deepEqual([shapeRefused.checked, shapeRefused.refusal?.kind, shapeRefused.failedChecks], [false, 'no-guess', 0]);
	assert.equal(vd.announcementFor(shapeRefused, { type: 'check' }), 'Pick only the origin, a line or the whole plane first.');
	assert.equal(vd.checkRefusal(shapeOpen), 'Pick only the origin, a line or the whole plane first.');
	assert.equal(vd.checkRefusal(vst.reducer(shapeOpen, { type: 'span-guess', guess: 'line' })), null);
	assert.equal(vd.checkRefusal(vst.initialState('align')), 'Pick positive, zero or negative first.');
	const alignStart = vst.initialState('align');
	assert.equal(vst.reducer(alignStart, { type: 'span-guess', guess: 'line' }), alignStart);
	assert.equal(vst.reducer(shapeOpen, { type: 'sign', sign: 'zero' }), shapeOpen);
	// One shot: every guess reveals, and only "A line" is right.
	const shapeCheck = (guess) => runVec('span-shape', { type: 'span-guess', guess }, { type: 'check' });
	const shapeVerdicts = {
		line: [true, 'Yes. b = −2 × a, so a and b lie on one line through the origin, and every c a + d b stays on it. The span is that line.'],
		plane: [false, 'Not quite. b = −2 × a points exactly opposite a, so every c a + d b = (c − 2d) × a stays on the line through a. The span is that line.'],
		origin: [false, 'Not quite. c a alone already reaches every point of the line through a, such as 1 × a = (2, 1) and −1 × a = (−2, −1). The span is that line.'],
	};
	for (const [guess, [correct, verdict]] of Object.entries(shapeVerdicts)) {
		const state = shapeCheck(guess);
		assert.deepEqual([state.checked, state.feedback.kind, state.feedback.correct], [true, 'span', correct], guess);
		assert.equal(vd.feedbackLine(state), verdict, guess);
		assert.equal(vst.reducer(state, { type: 'show-answer' }), state, `${guess}: show-answer`);
		assert.equal(vst.reducer(state, { type: 'span-guess', guess: 'origin' }).spanGuess, guess, `${guess}: guess after Check`);
	}
	// The k > 0 template, on a built state (validateSetup keeps the page's opening at k = −2).
	assert.equal(
		vd.feedbackLine({ ...shapeCheck('plane'), b: [6, 3] }),
		'Not quite. b = 3 × a points the same way as a, so every c a + d b = (c + 3d) × a stays on the line through a. The span is that line.',
	);
	const shapeDone = shapeCheck('plane');
	assert.equal(vd.statusLine(shapeDone), 'Drag the tips of a and b, or try a preset.');
	assert.equal(vd.statusLine(shapeDone), vd.statusLine(shapeCheck('line')));
	assert.deepEqual(vd.readoutLines(shapeDone), ['a = (2, 1), b = (−4, −2).'], 'the verdict already says the span');
	assert.deepEqual(vd.handlesFor(shapeDone).map((handle) => handle.id), ['a', 'b']);
	assert.equal(vd.ochreElement(shapeDone), 'span');
	assert.deepEqual(vd.spanLine(shapeDone), [[-5, -2.5], [5, 2.5]]);
	assert.deepEqual(vd.chalkNote(shapeDone), { long: 'one direction: a line', short: 'just a line' });
	assert.deepEqual(vd.planeLabels(shapeDone).map((label) => label.text), ['a', 'b', 'span']);
	assert.ok(labelAt(vd.planeLabels(shapeDone), 'span')[0] > 0, 'b = (−4, −2) holds the negative half, so the span label takes the positive one');
	// b runs back along a, so their labels sit on the same physical side's opposite: never on top of each other.
	const shapeLabels = vd.planeLabels(shapeDone);
	assert.ok(vm.cross([2, 1], labelAt(shapeLabels, 'a')) * vm.cross([2, 1], labelAt(shapeLabels, 'b')) < 0);
	assert.equal(vd.tableFoldSentence(shapeDone), 'It has a row each for a and b, with x, y and length.');
	assert.equal(vd.handleAnnouncement(vst.reducer(shapeDone, moveTo('b', [1, 2])), 'b'), 'a = (2, 1), b = (1, 2). a and b point along different lines, so their span is the whole plane.');
	// Presets, after Check: the same plane sentence for nearly lined up is the lesson.
	assert.deepEqual(vd.presetsFor(shapeDone).map((preset) => preset.label), ['Different lines', 'Nearly lined up', 'One zero vector', 'Both zero']);
	const shapePreset = (id) => vst.reducer(shapeDone, { type: 'preset', id });
	const shapePresetCases = {
		'different-lines': [[2, 1], [1, 2], 'a and b point along different lines, so their span is the whole plane.', null, { long: 'two directions: every point', short: 'every point' }],
		'nearly-lined-up': [[4, 2], [3, 2], 'a and b point along different lines, so their span is the whole plane.', null, { long: 'two directions: every point', short: 'every point' }],
		'one-zero': [[3, 1], [0, 0], 'b is the zero vector, so it adds nothing: the span is the line through a.', 'span', { long: 'one direction: a line', short: 'just a line' }],
		'both-zero': [[0, 0], [0, 0], 'a and b are both the zero vector, so every c a + d b is (0, 0). The span is just the origin.', 'span', { long: 'no direction: just the origin', short: 'just the origin' }],
	};
	for (const [id, [a, b, sentence, ochre, note]] of Object.entries(shapePresetCases)) {
		const state = shapePreset(id);
		assert.deepEqual([state.a, state.b, state.activePreset], [a, b, id]);
		assert.deepEqual(vd.readoutLines(state), [`a = ${vd.pairText(a)}, b = ${vd.pairText(b)}.`, sentence], id);
		assert.equal(vd.ochreElement(state), ochre, id);
		assert.deepEqual(vd.chalkNote(state), note, id);
	}
	assert.deepEqual(vd.planeLabels(shapePreset('both-zero')).map((label) => label.text), ['a and b: zero vectors']);
	assert.equal(vd.spanLine(shapePreset('both-zero')), null);
	assert.deepEqual(vd.spanLine(shapePreset('one-zero')), [[-5, -5 / 3], [5, 5 / 3]]);
	// Steppers after Check run to ±5 and refuse at the edge with the shared sentence.
	const shapeWall = [1, 2, 3, 4].reduce((state) => vst.reducer(state, step('a', 'x', 1)), shapeDone);
	assert.deepEqual(shapeWall.a, [5, 1]);
	assert.equal(vd.announcementFor(shapeWall, step('a', 'x', 1)), "a can't go further east: the board ends at 5.");
	// Every pair within ±5 after Check: the sentence, the ochre and the note follow spanKind, and nothing says "·".
	{
		const kindWords = { origin: 'just the origin', line: 'The span is that line.', plane: 'whole plane' };
		for (const a of grid(5)) {
			for (const b of grid(5)) {
				const state = { ...shapeDone, a, b, feedback: null };
				const kind = vm.spanKind(a, b);
				const sentence = vd.spanSentence(a, b);
				const matches = kind === 'line' ? sentence.endsWith('line through a.') || sentence.endsWith('line through b.') || sentence.endsWith(kindWords.line) : sentence.includes(kindWords[kind]);
				assert.ok(matches, `span of ${a} and ${b}: "${sentence}"`);
				assert.equal(vd.ochreElement(state), kind === 'plane' ? null : 'span');
				assert.equal(vd.spanLine(state) !== null, kind === 'line');
				assert.ok(!/= 0 ×/.test(sentence), sentence);
				assert.ok(![...vd.readoutLines(state), vd.handleAnnouncement(state, 'a'), vd.chalkNote(state).long].some((text) => /[·‖û]/.test(text)), `${a}, ${b}`);
			}
		}
	}
	// No spoilers before Check: the opening, after each pick, after a refused Check.
	{
		const shapeForbidden = ['b = −2 × a', 'lie on one line', 'span is that line', 'stays on it', 'The span is', 'just the origin'];
		const shapeStates = [shapeOpen, shapeRefused, ...Object.keys(guessWords).map((guess) => vst.reducer(shapeOpen, { type: 'span-guess', guess }))];
		for (const state of shapeStates) {
			assertNone([...answerFreeText(state), vd.feedbackLine(state) ?? '', vd.checkRefusal(state) ?? ''], shapeForbidden, `span-shape ${state.spanGuess}`);
			for (const guess of Object.keys(guessWords)) assertNone([vd.announcementFor(vst.reducer(state, { type: 'span-guess', guess }), { type: 'span-guess', guess })], shapeForbidden, `span-shape pick ${guess}`);
		}
		assertNone([vd.announcementFor(shapeRefused, { type: 'check' })], shapeForbidden, 'span-shape refused Check');
		for (const id of ['a', 'b']) assertNone([vd.announcementFor(vst.reducer(shapeOpen, step(id, 'y', 1)), step(id, 'y', 1))], shapeForbidden, `span-shape refused step on ${id}`);
	}

	// ---- Table view and the step strip (decision 0017) ----
	// The − / + buttons live in an always-visible strip; only the read-only coordinate table folds.
	const revealVec = (id) => runVec(id, { type: 'sign', sign: 'negative' }, { type: 'span-guess', guess: 'plane' }, { type: 'shape-guess', guess: 'circle' }, { type: 'check' }, { type: 'check' }, { type: 'show-answer' });
	for (const id of Object.keys(vs.SETUPS)) {
		const setup = vs.getSetup(id);
		assert.equal(vst.initialState(id).tableOpen, false, id);
		assert.equal(revealVec(id).checked, true, id);
		const opened = runVec(id, { type: 'table', open: true });
		assert.equal(opened.tableOpen, true, id);
		assert.equal(vst.reducer(opened, { type: 'table', open: false }).tableOpen, false, id);
		assert.equal(vst.reducer(opened, { type: 'reset' }).tableOpen, false, id);
		const openedAfter = vst.reducer(revealVec(id), { type: 'table', open: true });
		const keepers = [
			{ type: 'check' }, { type: 'sign', sign: 'positive' }, { type: 'span-guess', guess: 'line' }, { type: 'scalar', weight: 'c', value: 0.5 },
			...setup.presets.map((preset) => ({ type: 'preset', id: preset.id })),
			...['trips', 'arrows', 'lists'].map((stage) => ({ type: 'stage', stage })),
		];
		for (const action of keepers) {
			assert.equal(vst.reducer(opened, action).tableOpen, true, `${id}: ${action.type} closed the table`);
			assert.equal(vst.reducer(openedAfter, action).tableOpen, true, `${id} after Check: ${action.type} closed the table`);
		}
		// The strip's rows are exactly the table's rows that have buttons, in order, before and after Check.
		const reached = [
			vst.initialState(id),
			revealVec(id),
			...setup.presets.map((preset) => vst.reducer(revealVec(id), { type: 'preset', id: preset.id })),
			...['trips', 'arrows', 'lists'].map((stage) => vst.reducer(revealVec(id), { type: 'stage', stage })),
			...['trips', 'arrows', 'lists'].map((stage) => runVec(id, { type: 'stage', stage })),
		];
		for (const state of reached) {
			assert.deepEqual(vd.stepperRows(state), vd.tableRows(state).filter((tableRow) => tableRow.stepId !== null), id);
			// city-walk folds NormTable, not the coordinate table, so asking for its headers fails loudly.
			if (setup.kind === 'norms') assert.throws(() => vd.tableHeaders(state), /no coordinate table/, id);
			else assert.deepEqual(vd.stepperHeaders(state), { x: vd.tableHeaders(state).x, y: vd.tableHeaders(state).y }, id);
			// No reachable state throws from the switch.
			assertTableFoldSays(`VectorBoard2D ${id}`, (open) => vd.announcementFor(state, { type: 'table', open }));
		}
	}
	// The bodies, word for word, in spoken form.
	const vecBody = (state) => vd.tableFoldSentence(state);
	assert.equal(vecBody(vst.initialState('trips-add')), 'It has a row each for your guess, trip a and trip b, with steps east, steps north and length.');
	assert.equal(vecBody(revealVec('trips-add')), 'It has a row each for trip a, trip b and both trips, with steps east, steps north and length.');
	assert.equal(vecBody(vst.reducer(revealVec('trips-add'), { type: 'stage', stage: 'arrows' })), 'It has a row each for a, b and a + b, with x, y and length.');
	assert.equal(vecBody(vst.initialState('trips-scale')), 'It has a row each for a and c a, with x, y and length.');
	assert.equal(vecBody(vst.initialState('cart-push')), 'It has a row each for a and u hat, with x, y and length.');
	assert.equal(vecBody(vst.reducer(revealVec('cart-push'), { type: 'preset', id: 'longer-track' })), 'It has a row each for a and b, with x, y and length.');
	assert.equal(vecBody(vst.initialState('align')), 'It has a row each for a and b, with x, y and length.');
	assert.equal(
		vd.announcementFor(runVec('cart-push', { type: 'table', open: true }), { type: 'table', open: true }),
		'Table shown under the switch. It has a row each for a and u hat, with x, y and length.',
	);
	assert.equal(vd.announcementFor(vst.initialState('cart-push'), { type: 'table', open: false }), 'Table hidden.');
	// trips-add before Check: three strip rows, the guess live and the trips refused with their visible reason.
	const stripOpen = vst.initialState('trips-add');
	assert.deepEqual(vd.stepperRows(stripOpen).map((tableRow) => tableRow.name), ['Your guess', 'Trip a', 'Trip b']);
	assert.deepEqual(vd.stepperHeaders(stripOpen), { x: 'Steps east', y: 'Steps north' });
	assert.equal(vst.stepRefusal(stripOpen, 'guess', 'x', 1), null);
	assert.equal(vst.stepRefusal(stripOpen, 'b', 'y', -1)?.kind, 'locked');
	assert.deepEqual(vd.stepperRows(revealVec('trips-add')).map((tableRow) => tableRow.name), ['Trip a', 'Trip b']);
	assert.deepEqual(vd.stepperRows(vst.initialState('cart-push')).map((tableRow) => tableRow.name), ['a']);
	assert.equal(vd.stepperName(vst.initialState('cart-push'), 'a', 'x', 1), 'Move your push 1 east');
	// The labels point at the strip, never at the folded table.
	assert.equal(vd.boardLabel(vst.initialState('trips-scale')), 'A vector a and the scaled vector c a. Set c with the slider, then press Check; move a by its tip or with the step buttons under the plane.');
	assert.equal(vd.boardLabel(vst.initialState('cart-push')), 'A cart on a track and your push. Drag the tip of your push, or use the step buttons under the plane, then press Check.');
	assert.equal(vd.boardLabel(vst.initialState('align')), 'Two vectors a and b. Pick whether a · b is positive, zero or negative, then press Check.');
	for (const id of Object.keys(vs.SETUPS)) {
		for (const state of [vst.initialState(id), revealVec(id)]) {
			for (const text of [...allText(state), vd.tableFoldSentence(state)]) assert.ok(!text.includes('in the table'), `${id}: "${text}" points into the folded table`);
		}
	}

	// ---- Every setup ----
	const bannedWord = new RegExp(['pro', 'mpt'].join(''), 'i');
	// The ochre element each setup opens with (null: nothing ochre yet). Every setup is listed, so a new one can't skip it.
	const OPENING_OCHRE = { 'trips-add': 'guess', 'trips-scale': 'scaled', 'cart-push': null, align: null, 'span-reach': 'flag', 'span-shape': null, 'city-walk': 'route' };
	assert.deepEqual(Object.keys(OPENING_OCHRE), Object.keys(vs.SETUPS));
	for (const id of Object.keys(vs.SETUPS)) {
		const open = vst.initialState(id);
		assert.equal(vd.ochreElement(open), OPENING_OCHRE[id], id);
		// Handles and steppers agree: every handle's point is in the table, and every label ends without a period.
		for (const handle of vd.handlesFor(open)) assert.ok(!handle.label.endsWith('.'), handle.label);
		// No em dash, and never the word the site's style bans for a question put to the reader (spelled in parts
		// so this file doesn't contain it).
		const states = [open, runVec(id, { type: 'check' }), runVec(id, { type: 'sign', sign: 'negative' }, { type: 'span-guess', guess: 'plane' }, { type: 'shape-guess', guess: 'circle' }, { type: 'check' }, { type: 'check' }, { type: 'show-answer' })];
		for (const state of states) {
			for (const text of allText(state)) {
				assert.ok(!text.includes('—'), `${id}: em dash in "${text}"`);
				assert.ok(!bannedWord.test(text), `${id}: "${text}"`);
				// ‖a‖ is a length; |…| is kept for a number's absolute value, and · only for the dot product.
				assert.ok(!/\|[ab]\||\|a \+ b\|/.test(text), `${id}: single bars around a vector in "${text}"`);
				assert.ok(!/(?:\d|c)\s?·\s?a/.test(text), `${id}: a scalar multiple written with · in "${text}"`);
			}
		}
	}
	// The board's files never use the μ or σ colors, and never render KaTeX.
	const vectorFiles = ['src/components/react/VectorBoard2D.tsx', ...readdirSync('src/components/react/vectorBoard').map((name) => `src/components/react/vectorBoard/${name}`)];
	for (const file of vectorFiles) {
		const source = readText(file);
		assert.ok(!/\bmu\b|sigma|--ms-mu|--ms-sigma/.test(source), `${file} uses a μ or σ color`);
		assert.ok(!source.includes('<LaTeX'), `${file} renders KaTeX`);
	}
	// Dotted lines come from the one shared helper, so every plane draws them the same way.
	const planeSource = readText('src/components/react/vectorBoard/VectorPlane.tsx');
	assert.ok(/import \{[^}]*[\s,]Segment[\s,][^}]*\} from "\.\.\/planeLines"/.test(planeSource), 'VectorPlane imports the shared Segment');
	assert.ok(!/function Segment[\s({<]|const DOTTED\s|strokeDasharray/.test(planeSource), 'VectorPlane defines its own dotted line');
	// Headless lines (span-reach's cut arrows, the span line) come only from planeLines' Segment as well.
	assert.ok(!/Line\.Segment|<Polyline[^>]*points=\{\[\s*\[(?:from|piece|line)/.test(planeSource), 'VectorPlane draws a headless line without the shared Segment');
	// The tray draws one slider per weight from sliderWeights, so a combine setup never gets a third slider.
	const boardSource = readText('src/components/react/VectorBoard2D.tsx');
	assert.ok(/sliderWeights\(setup\)\.map/.test(boardSource) && !/CONTROL_LABELS\.scale\b/.test(boardSource), 'VectorBoard2D renders its sliders outside sliderWeights');
}

// ---- VectorBoard2D: city-walk (decision 0021) ----
// One pin measured three ways. Every sentence is pinned; before Check nothing names a shape, the bird or the king.
{
	const vs = await import('../src/components/react/vectorBoard/setups.ts');
	const vst = await import('../src/components/react/vectorBoard/state.ts');
	const vd = await import('../src/components/react/vectorBoard/describe.ts');
	const nd = await import('../src/components/react/vectorBoard/normsDescribe.ts');
	const walk = (...actions) => actions.reduce(vst.reducer, vst.initialState('city-walk'));
	const checked = (...actions) => walk({ type: 'shape-guess', guess: 'diamond' }, { type: 'check' }, ...actions);
	const numbers = { type: 'stage', stage: 'arrows' };
	const pinAt = (to) => ({ type: 'move', id: 'a', to });

	// Opening: the pin at (3, 4), Blocks, nothing picked, the walk only.
	const open = walk();
	assert.equal(vs.getSetup('city-walk').kind, 'norms');
	assert.deepEqual([open.a, open.stage, open.measure, open.radius, open.shapeGuess, open.activePreset], [[3, 4], 'trips', 'l1', 4, null, null]);
	assert.equal(vd.statusLine(open), 'Your pin: 3 blocks east, 4 blocks north. Walking the streets: 3 + 4 = 7 blocks. Which corners are 4 blocks from home by the shortest walk? Pick a shape, then press Check.');
	assert.deepEqual(vd.readoutLines(open), []);
	assert.equal(vd.boardLabel(open), 'A street grid with your pin. Move the pin, pick the shape the 4-block corners make, then press Check; or use the buttons under the plane.');
	assert.deepEqual(vd.handlesFor(open).map((handle) => handle.label), ['Your pin. It also moves with the buttons under the plane']);
	assert.deepEqual(nd.SHAPE_OPTIONS.map((option) => option.label), ['Circle', 'Diamond: tips on the streets', 'Square: sides along the streets']);
	assert.equal(nd.NORMS_LABELS.shapeLegend, "Corners 4 blocks' walk from home make a");
	assert.deepEqual([nd.NORMS_LABELS.measureLegend, nd.NORMS_LABELS.radius], ['Shape for', 'Length r']);
	assert.deepEqual(nd.NORM_TABLE_HEADERS, { caption: 'Your pin measured three ways', measure: 'Measure', how: 'How', length: 'Length' });
	assert.equal(vd.checkRefusal(open), 'Pick a shape first.');
	assert.equal(vd.ochreElement(open), 'route');
	assert.equal(vd.ochreElement(walk(pinAt([0, 0]))), null);
	assert.deepEqual(vd.stepperRows(open).map((row) => [row.name, row.x, row.y, row.spoken]), [['Your pin', '3', '4', 'Your pin: 3 blocks east, 4 blocks north.']]);
	assert.deepEqual(vd.stepperHeaders(open), { x: 'Blocks east', y: 'Blocks north' });
	assert.deepEqual(vd.stepperHeaders(checked(numbers)), { x: 'x (east)', y: 'y (north)' });
	assert.equal(vd.stepperName(open, 'a', 'x', 1), 'Move your pin 1 east');
	assert.equal(vd.stepperGroupName(open, 'a', 'y'), 'Move your pin north or south');
	assert.deepEqual(nd.normRows(open), [{ measure: 'l1', name: 'Walk (L1)', how: '|3| + |4|', length: '7' }]);
	assert.equal(vd.tableFoldSentence(open), 'It has one row, the walk, with how it is counted and its length.');
	assert.equal(vd.announcementFor(walk({ type: 'table', open: true }), { type: 'table', open: true }), 'Table shown under the switch. It has one row, the walk, with how it is counted and its length.');
	assert.deepEqual(nd.drawnMeasures(open), []);
	assert.deepEqual(nd.cornerDots(open), []);
	assert.equal(vd.chalkNote(open), null);
	// The Numbers stage, the shape, its length and the presets all wait for Check.
	assert.equal(vst.stageAllowed(open, 'arrows'), false);
	assert.deepEqual(vd.stageOptions(vs.getSetup('city-walk')), [{ value: 'trips', label: 'Blocks' }, { value: 'arrows', label: 'Numbers' }]);
	for (const action of [numbers, { type: 'measure', measure: 'l2' }, { type: 'radius', value: 2 }, { type: 'preset', id: 'diagonal' }]) assert.equal(vst.reducer(open, action), open, action.type);
	assert.deepEqual(vd.presetsFor(open), []);
	// Check needs a shape.
	const refused = walk({ type: 'check' });
	assert.deepEqual([refused.checked, refused.refusal], [false, { kind: 'no-guess' }]);
	assert.equal(vd.announcementFor(refused, { type: 'check' }), 'Pick a shape first.');
	assert.equal(vd.announcementFor(walk({ type: 'shape-guess', guess: 'square' }), { type: 'shape-guess', guess: 'square' }), 'Your guess: a square.');

	// Pin announcements before Check: the walk only.
	assert.equal(vd.announcementFor(walk(pinAt([2, 2])), pinAt([2, 2])), 'Your pin: 2 blocks east, 2 blocks north. Walking: 2 + 2 = 4 blocks.');
	assert.equal(vd.announcementFor(walk(pinAt([-1, -3])), pinAt([-1, -3])), 'Your pin: 1 block west, 3 blocks south. Walking: 1 + 3 = 4 blocks.');
	assert.equal(vd.announcementFor(walk(pinAt([0, 0])), pinAt([0, 0])), 'Your pin is at home. Walking: 0 blocks.');
	assert.equal(vd.announcementFor(walk(pinAt([4, 0])), pinAt([4, 0])), 'Your pin: 4 blocks east. Walking: 4 + 0 = 4 blocks.');
	assert.equal(vd.announcementFor(walk(pinAt([0, 1])), pinAt([0, 1])), 'Your pin: 1 block north. Walking: 0 + 1 = 1 block.');
	const atEdge = walk(...Array.from({ length: 2 }, () => ({ type: 'step', id: 'a', axis: 'x', direction: 1 })));
	assert.equal(vd.announcementFor(atEdge, { type: 'step', id: 'a', axis: 'x', direction: 1 }), 'Your pin: 5 blocks east, 4 blocks north. Walking: 5 + 4 = 9 blocks. Your pin is at the right edge of the board.');
	const pastEdge = vst.reducer(atEdge, { type: 'step', id: 'a', axis: 'x', direction: 1 });
	assert.equal(vd.announcementFor(pastEdge, { type: 'step', id: 'a', axis: 'x', direction: 1 }), "Your pin can't go further east: the board ends at 5.");

	// Nothing names the answer before Check, at every pin, with any shape picked (case-insensitive). The three option
	// labels and the reader's own guess echo are the only places the shapes are named.
	const FORBIDDEN = ['diamond', 'circle', 'square', 'bird', 'flying', 'king', '√', '‖'];
	// Whole words, any case ("walking" holds "king"); the two symbols anywhere.
	const forbiddenPattern = (word) => (/^\w+$/.test(word) ? new RegExp(String.raw`\b${word}\b`, 'i') : new RegExp(word));
	for (let x = -5; x <= 5; x += 1) {
		for (let y = -5; y <= 5; y += 1) {
			for (const guess of [null, 'diamond', 'circle', 'square']) {
				const state = walk(pinAt([x, y]), ...(guess ? [{ type: 'shape-guess', guess }] : []));
				const texts = [
					vd.boardLabel(state),
					vd.statusLine(state),
					...vd.readoutLines(state),
					...vd.tableRows(state).flatMap((row) => [row.name, row.x, row.y, row.length, row.spoken]),
					...vd.handlesFor(state).map((handle) => handle.label),
					...vd.planeLabels(state).map((label) => label.text),
					...vd.refusalNotes(state).map((note) => note.text),
					...nd.normRows(state).flatMap((row) => [row.name, row.how, row.length]),
					vd.tableFoldSentence(state),
					vd.checkRefusal(state) ?? '',
					vd.announcementFor(state, pinAt([x, y])),
					nd.NORMS_LABELS.shapeLegend,
				];
				for (const text of texts) for (const word of FORBIDDEN) assert.ok(!forbiddenPattern(word).test(text), `city-walk before Check at (${x}, ${y}): "${text}" says "${word}"`);
			}
		}
	}

	// Verdicts, one-shot: every pick reveals.
	const verdicts = Object.fromEntries(['diamond', 'circle', 'square'].map((guess) => [guess, walk({ type: 'shape-guess', guess }, { type: 'check' })]));
	assert.equal(vd.feedbackLine(verdicts.diamond), 'Yes. The 16 corners 4 blocks from home by the shortest walk make a diamond, with its tips on the four streets through home, 4 blocks out. The corner 2 east and 2 north is a 2 + 2 = 4 block walk, the same as 4 east.');
	assert.equal(vd.feedbackLine(verdicts.circle), 'Not quite. A circle is what the bird gets. The corner 2 east and 2 north is a 2 + 2 = 4 block walk, the same as 4 east, yet it sits closer in. The walking corners make a diamond.');
	assert.equal(
		vd.feedbackLine(verdicts.square),
		'Not quite. The corner 4 east and 4 north is a 4 + 4 = 8 block walk, not 4. A diamond is a square turned on its corner. The walking corners make that one, with its tips on the streets, not the one with its sides along them.',
	);
	for (const state of Object.values(verdicts)) assert.deepEqual([state.checked, vst.reducer(state, { type: 'show-answer' }) === state], [true, true]);

	// After Check: Blocks.
	const after = checked();
	assert.equal(vd.statusLine(after), 'Move your pin, change the shape or the length r, or try a preset.');
	assert.equal(vd.boardLabel(after), 'A street grid with your pin and the shape of every point one length from home. Move the pin, change the shape or the length r, or use the buttons under the plane.');
	assert.deepEqual(vd.readoutLines(after), [
		'Walking the streets: 3 + 4 = 7 blocks.',
		'Flying straight: 5 blocks.',
		'A chess king: 4 moves, the bigger of 3 and 4.',
		'The ochre diamond: every corner 4 blocks from home by the shortest walk. Your pin is outside it.',
	]);
	assert.equal(vd.ochreElement(after), 'ball');
	assert.deepEqual(vd.chalkNote(after), { long: 'same length, three shapes', short: 'three rulers' });
	assert.equal(nd.cornerDots(after).length, 16);
	assert.deepEqual(nd.drawnMeasures(after), ['l1']);
	assert.deepEqual(vd.planeLabels(after).map((label) => label.text), ['east', 'north', 'home', 'v', 'walk']);
	assert.deepEqual(nd.measureOptions(after).map((option) => option.label), ['Walk', 'Bird', 'King', 'All three']);
	assert.deepEqual(nd.normRows(after), [
		{ measure: 'l1', name: 'Walk (L1)', how: '|3| + |4|', length: '7' },
		{ measure: 'l2', name: 'Bird (L2)', how: '√(3² + 4²)', length: '5' },
		{ measure: 'linf', name: 'King (L∞)', how: 'max(|3|, |4|)', length: '4' },
	]);
	assert.equal(vd.tableFoldSentence(after), 'It has a row each for the walk, the bird and the king, with how each is counted and its length.');
	assert.deepEqual(vd.readoutLines(checked({ type: 'measure', measure: 'l2' })).slice(-1), ['The ochre circle: every point exactly 4 blocks from home, flying straight. Your pin is outside it.']);
	assert.deepEqual(vd.readoutLines(checked({ type: 'measure', measure: 'linf' })).slice(-1), ['The ochre square: every corner 4 king moves from home at the fewest. Your pin is on it.']);
	assert.deepEqual(vd.readoutLines(checked(pinAt([1, 1]))).slice(-1), ['The ochre diamond: every corner 4 blocks from home by the shortest walk. Your pin is inside it.']);
	assert.deepEqual(vd.readoutLines(checked(pinAt([2, 2]))).slice(1, 3), ['Flying straight: about 2.83 blocks.', 'A chess king: 2 moves, all diagonal.']);
	assert.deepEqual(vd.readoutLines(checked(pinAt([0, 0]))).slice(0, 3), ['Walking the streets: 0 blocks.', 'Flying straight: 0 blocks.', 'A chess king: 0 moves.']);
	assert.deepEqual(vd.readoutLines(checked(pinAt([0, 1]))).slice(0, 3), ['Walking the streets: 0 + 1 = 1 block.', 'Flying straight: 1 block.', 'A chess king: 1 move, the bigger of 0 and 1.']);
	// After Check: Numbers.
	const afterNumbers = checked(numbers);
	assert.deepEqual(vd.readoutLines(afterNumbers), [
		'‖v‖₁ = |3| + |4| = 7.',
		'‖v‖₂ = √(3² + 4²) = √25 = 5.',
		'‖v‖∞ = max(|3|, |4|) = 4.',
		'The ochre diamond: every point with ‖v‖₁ = 4. Your pin has ‖v‖₁ = 7, so it is outside.',
	]);
	assert.deepEqual(nd.measureOptions(afterNumbers).map((option) => option.label), ['L1', 'L2', 'L∞', 'All three']);
	assert.deepEqual(vd.readoutLines(checked(numbers, pinAt([-1, 3]))).slice(0, 2), ['‖v‖₁ = |−1| + |3| = 4.', '‖v‖₂ = √((−1)² + 3²) = √10 ≈ 3.16.']);
	assert.deepEqual(vd.readoutLines(checked(numbers, pinAt([2, 2]), { type: 'measure', measure: 'l2' })).slice(1), [
		'‖v‖₂ = √(2² + 2²) = √8 ≈ 2.83.',
		'‖v‖∞ = max(|2|, |2|) = 2.',
		'The ochre circle: every point with ‖v‖₂ = 4. Your pin has ‖v‖₂ = √8 ≈ 2.83, so it is inside.',
	]);
	assert.deepEqual(vd.planeLabels(afterNumbers).map((label) => label.text), ['v', 'L1']);
	assert.equal(vd.announcementFor(afterNumbers, numbers), 'Showing numbers.');
	assert.equal(vd.announcementFor(checked(numbers, pinAt([2, 2])), pinAt([2, 2])), 'Your pin: (2, 2). The L1 norm of v = 4, the L2 norm of v = √8 ≈ 2.83, the L-infinity norm of v = 2. Your pin is on the diamond.');
	assert.equal(vd.announcementFor(checked(pinAt([2, 2])), pinAt([2, 2])), 'Your pin: 2 blocks east, 2 blocks north. Walking 4 blocks, flying about 2.83, king 2 moves. Your pin is on the diamond.');
	// The length and the shape.
	assert.equal(vd.announcementFor(checked({ type: 'radius', value: 3 }), { type: 'radius', value: 3 }), 'Length r = 3. Your pin is outside the diamond.');
	assert.throws(() => checked({ type: 'radius', value: 2.5 }), /isn't on the slider/);
	assert.throws(() => checked({ type: 'radius', value: 6 }), /isn't on the slider/);
	assert.equal(nd.radiusDescription(4), 'length r, 4');
	assert.equal(vd.announcementFor(checked({ type: 'measure', measure: 'l2' }), { type: 'measure', measure: 'l2' }), 'Showing the circle: every point exactly 4 blocks from home, flying straight.');
	assert.equal(vd.announcementFor(checked(numbers, { type: 'measure', measure: 'l2' }), { type: 'measure', measure: 'l2' }), 'Showing the circle: every point with the L2 norm of v = 4.');
	assert.equal(vd.announcementFor(checked({ type: 'measure', measure: 'all' }), { type: 'measure', measure: 'all' }), 'Showing all three shapes at length 4.');
	// Changing the shape clears the verdict, as every value change does.
	assert.equal(vd.feedbackLine(checked({ type: 'measure', measure: 'l2' })), null);
	// All three: ink outlines, no ochre, no corner dots, the pin's side for each shape.
	const all = checked({ type: 'measure', measure: 'all' });
	assert.deepEqual([vd.ochreElement(all), nd.drawnMeasures(all), nd.cornerDots(all)], [null, ['l1', 'l2', 'linf'], []]);
	assert.deepEqual(vd.planeLabels(all).map((label) => label.text), ['east', 'north', 'home', 'v', 'walk', 'bird', 'king']);
	assert.equal(
		vd.readoutLines(all)[3],
		'The three shapes at length 4: the diamond for the walk (solid), the circle for the bird (dashed) and the square for the king (dotted). Your pin is outside the diamond and the circle but on the square.',
	);
	assert.equal(vd.readoutLines(checked({ type: 'measure', measure: 'all' }, { type: 'radius', value: 5 }))[3].split('. ').at(-1), 'Your pin is outside the diamond, on the circle and inside the square.');
	assert.equal(vd.readoutLines(checked({ type: 'measure', measure: 'all' }, pinAt([1, 1])))[3].split('. ').at(-1), 'Your pin is inside all three.');
	// The plane labels, at every stage, shape and length r on the narrowest and widest planes: each inside the plane,
	// and no two of the fixed ones (east, north, home and the shapes) meeting. v follows the pin, which the reader can
	// drag onto any label, so it is held apart only at the opening pin and the presets' pins.
	{
		const presetPins = vs.getSetup('city-walk').presets.map((preset) => preset.a);
		let swept = 0;
		for (const stage of [[], [numbers]]) {
			for (const measure of ['l1', 'l2', 'linf', 'all']) {
				for (let radius = 1; radius <= 5; radius += 1) {
					for (const pin of [[3, 4], ...presetPins, [0, 0], [-5, -5], [-5, 5], [5, -5]]) {
						const state = checked(...stage, pinAt(pin), { type: 'measure', measure }, { type: 'radius', value: radius });
						const labels = vd.planeLabels(state);
						const held = presetPins.some((preset) => preset[0] === pin[0] && preset[1] === pin[1]) || (pin[0] === 3 && pin[1] === 4) ? labels : labels.filter((label) => label.id !== 'a');
						const where = `city-walk ${state.stage} ${measure} r = ${radius} pin (${pin})`;
						for (const size of PLANE_SIZES) {
							for (const label of labels) assert.ok(labelFits(label, size), `${where}: "${label.text}" leaves a ${size}px plane`);
							for (const [index, first] of held.entries()) {
								for (const second of held.slice(index + 1)) assert.ok(!labelsOverlap(first, second, size), `${where}: "${first.text}" meets "${second.text}" on a ${size}px plane`);
							}
						}
						swept++;
					}
				}
			}
		}
		assert.equal(swept, 2 * 4 * 5 * 9);
	}

	// Presets: each sets the pin, the shape and the length. The readouts add the preset's lesson; a press says the
	// preset's whole sentence.
	assert.deepEqual(vd.presetsFor(after).map((preset) => preset.label), ["Friend's house", 'Straight street', 'Diagonal', 'Nested shapes']);
	const presetCases = [
		['friends-house', 'Walking 7 blocks, flying 5, king 4 moves. Your pin is on the circle.', '‖v‖₁ = 7, ‖v‖₂ = 5, ‖v‖∞ = 4. Your pin is on the circle.', null],
		['straight-street', 'On a straight street all three agree: 4. The three shapes touch here.', 'On a straight street all three norms agree: 4. The three shapes touch here.', 'On a straight street all three agree: 4. The three shapes touch here.'],
		[
			'diagonal',
			'Walking 2 + 2 = 4 blocks, flying about 2.83 blocks, king 2 moves. On the diagonal the three measures differ most. Your pin is on the diamond.',
			'‖v‖₁ = 4, ‖v‖₂ = √8 ≈ 2.83, ‖v‖∞ = 2. On the diagonal the three norms differ most. Your pin is on the diamond.',
			'On the diagonal the three measures differ most.',
		],
		[
			'nested-shapes',
			"At length 4 the diamond sits inside the circle, and the circle inside the square. Your pin is outside the diamond and the circle but inside the square. King 3, bird about 4.24, walk 6: the king's count is never more than the bird's, and the bird's never more than the walk.",
			'At length 4 the diamond sits inside the circle, and the circle inside the square. Your pin is outside the diamond and the circle but inside the square: ‖v‖∞ = 3 ≤ ‖v‖₂ = √18 ≈ 4.24 ≤ ‖v‖₁ = 6.',
			"At length 4 the diamond sits inside the circle, and the circle inside the square: the king's count is never more than the bird's, and the bird's never more than the walk.",
		],
	];
	for (const [id, blocksSentence, numbersSentence, lesson] of presetCases) {
		const preset = { type: 'preset', id };
		const blocksState = checked(preset);
		assert.equal(blocksState.activePreset, id);
		assert.equal(vd.announcementFor(blocksState, preset), blocksSentence);
		assert.equal(vd.announcementFor(checked(numbers, preset), preset), vd.spoken(numbersSentence));
		assert.equal(vd.readoutLines(blocksState).length, lesson ? 5 : 4, id);
		if (lesson) assert.equal(vd.readoutLines(blocksState)[4], lesson);
		// Moving the pin, or changing the shape or its length, leaves the preset and its lesson.
		for (const action of [pinAt([0, 0]), { type: 'measure', measure: blocksState.measure === 'l1' ? 'l2' : 'l1' }, { type: 'radius', value: blocksState.radius === 1 ? 2 : 1 }]) {
			const moved = vst.reducer(blocksState, action);
			assert.equal(moved.activePreset, null, `${id} after ${action.type}`);
			assert.equal(vd.readoutLines(moved).length, 4, `${id} after ${action.type}`);
		}
	}
	assert.deepEqual(
		[checked({ type: 'preset', id: 'friends-house' })].map((state) => [state.a, state.measure, state.radius]),
		[[[3, 4], 'l2', 5]],
	);
	// The nesting preset's Numbers lesson.
	assert.equal(vd.readoutLines(checked(numbers, { type: 'preset', id: 'nested-shapes' }))[4], 'At length 4 the diamond sits inside the circle, and the circle inside the square: ‖v‖∞ = 3 ≤ ‖v‖₂ = √18 ≈ 4.24 ≤ ‖v‖₁ = 6.');
	// Spoken names for the norms, before the generic "the length of".
	assert.equal(vd.spoken('‖v‖₁ = 4, ‖v‖₂ = √8, ‖v‖∞ = 2, ‖a‖'), 'The L1 norm of v = 4, the L2 norm of v = √8, the L-infinity norm of v = 2, the length of a');
	// A sentence that starts with a spoken name is capitalized; vector names keep their lowercase.
	assert.equal(vd.spoken('a = (1, 2), b = (3, 4). a · b = 11. ‖a‖ = √5.'), 'a = (1, 2), b = (3, 4). a dot b = 11. The length of a = √5.');
	// Reset folds the table and covers the answer again.
	assert.deepEqual(vst.reducer(checked({ type: 'table', open: true }, { type: 'preset', id: 'diagonal' }), { type: 'reset' }), open);
	// Every reachable sentence: no em dash, never the banned word, American spelling.
	const banned = new RegExp(['pro', 'mpt'].join(''), 'i');
	const british = /centre|colour|metre|neighbour|favour/i;
	for (const stage of [[], [numbers]]) {
		for (const measure of ['l1', 'l2', 'linf', 'all']) {
			for (let radius = 1; radius <= 5; radius += 1) {
				for (const pin of [[3, 4], [0, 0], [-2, 5], [5, -5], [1, 0]]) {
					const state = checked(...stage, pinAt(pin), { type: 'measure', measure }, { type: 'radius', value: radius });
					const texts = [...vd.readoutLines(state), vd.statusLine(state), vd.announcementFor(state, pinAt(pin)), vd.announcementFor(state, { type: 'measure', measure }), vd.announcementFor(state, { type: 'radius', value: radius })];
					for (const text of texts) assert.ok(!text.includes('—') && !banned.test(text) && !british.test(text) && !text.includes('undefined'), text);
				}
			}
		}
	}
}

// ---- vectorBoard: norms (decision 0021) ----
// The shared norm geometry for city-walk and NormBall: exact lengths, ball sides against brute force, lattice counts
// and the nesting ‖v‖∞ ≤ ‖v‖₂ ≤ ‖v‖₁, all compared without a square root.
{
	const norms = await import('../src/components/react/vectorBoard/norms.ts');
	const whole = (n) => fraction(n, 1);
	assert.deepEqual(norms.normParts(norms.exactPoint([3, 4])), { l1: whole(7), l2Squared: whole(25), linf: whole(4) });
	assert.deepEqual(norms.normParts(norms.exactPoint([-1, -3])), { l1: whole(4), l2Squared: whole(10), linf: whole(3) });
	assert.deepEqual(norms.normParts([fraction(1, 1), fraction(2, 5)]), { l1: fraction(7, 5), l2Squared: fraction(29, 25), linf: whole(1) });
	assert.throws(() => norms.exactPoint([0.5, 1]), /not a whole-number point/);
	// Every grid point in ±5 and every whole r from 1 to 5, against the plain integer tests.
	const brute = (x, y, measure, r) => {
		const value = measure === 'l1' ? Math.abs(x) + Math.abs(y) : measure === 'l2' ? x * x + y * y : Math.max(Math.abs(x), Math.abs(y));
		const bound = measure === 'l2' ? r * r : r;
		return value < bound ? 'inside' : value === bound ? 'on' : 'outside';
	};
	for (let r = 1; r <= 5; r += 1) {
		for (let x = -5; x <= 5; x += 1) {
			for (let y = -5; y <= 5; y += 1) {
				for (const measure of norms.MEASURES) assert.equal(norms.ballSide(norms.exactPoint([x, y]), measure, whole(r)), brute(x, y, measure, r), `${measure} r = ${r} at (${x}, ${y})`);
			}
		}
	}
	assert.equal(norms.ballSide([fraction(1, 1), fraction(2, 5)], 'l2', fraction(1, 1)), 'outside');
	assert.throws(() => norms.ballSide(norms.exactPoint([0, 0]), 'l1', fraction(-1, 1)), /at least 0/);
	assert.equal(norms.latticeOnBall('l1', 4, 5).length, 16);
	assert.equal(norms.latticeOnBall('l2', 5, 5).length, 12);
	assert.equal(norms.latticeOnBall('linf', 4, 5).length, 32);
	assert.deepEqual(norms.latticeOnBall('l2', 4, 5), [[0, 4], [-4, 0], [4, 0], [0, -4]]);
	assert.deepEqual(norms.ballOutline('l1', 4), { kind: 'polygon', points: [[4, 0], [0, 4], [-4, 0], [0, -4]] });
	assert.deepEqual(norms.ballOutline('linf', 2), { kind: 'polygon', points: [[2, 2], [-2, 2], [-2, -2], [2, -2]] });
	assert.deepEqual(norms.ballOutline('l2', 3), { kind: 'circle', radius: 3 });
	// The nesting, squared so it stays exact: ‖v‖∞² ≤ ‖v‖₂² ≤ ‖v‖₁² on every grid point.
	for (let x = -5; x <= 5; x += 1) {
		for (let y = -5; y <= 5; y += 1) {
			const parts = norms.normParts(norms.exactPoint([x, y]));
			assert.ok(compareFractions(multiplyFractions(parts.linf, parts.linf), parts.l2Squared) <= 0, `‖v‖∞ ≤ ‖v‖₂ at (${x}, ${y})`);
			assert.ok(compareFractions(parts.l2Squared, multiplyFractions(parts.l1, parts.l1)) <= 0, `‖v‖₂ ≤ ‖v‖₁ at (${x}, ${y})`);
		}
	}
}

// ---- NormBall: the pure model (decision 0021) ----
// Every number the week-9 setups will show, exact. The UI follows once those page specs exist.
{
	const nb = await import('../src/components/react/normBall/model.ts');
	const { readdirSync } = await import('node:fs');
	const f = (numerator, denominator = 1) => fraction(numerator, denominator);
	const w = (a, b) => [a, b];
	const { FENCE_LOSS, TOUCH_LOSS } = nb;
	assert.deepEqual(nb.lossAt(FENCE_LOSS, FENCE_LOSS.center), f(0));
	// The fence presets, lasso and ridge, with their losses and fence sizes.
	assert.deepEqual(nb.lasso(FENCE_LOSS, f(0)), w(f(4), f(1)));
	assert.deepEqual(nb.ridge(FENCE_LOSS, f(0)), w(f(4), f(1)));
	assert.deepEqual(nb.lasso(FENCE_LOSS, f(1)), w(f(3), f(1, 2)));
	assert.deepEqual(nb.lossAt(FENCE_LOSS, nb.lasso(FENCE_LOSS, f(1))), f(3, 4));
	assert.deepEqual(nb.fenceSize(nb.lasso(FENCE_LOSS, f(1)), 'l1'), { measure: 'l1', size: f(7, 2) });
	assert.deepEqual(nb.ridge(FENCE_LOSS, f(1)), w(f(2), f(2, 3)));
	assert.deepEqual(nb.lossAt(FENCE_LOSS, nb.ridge(FENCE_LOSS, f(1))), f(19, 9));
	assert.deepEqual(nb.lasso(FENCE_LOSS, f(3)), w(f(1), f(0)));
	assert.deepEqual(nb.lossAt(FENCE_LOSS, nb.lasso(FENCE_LOSS, f(3))), f(11, 2));
	assert.deepEqual(nb.fenceSize(nb.lasso(FENCE_LOSS, f(3)), 'l1'), { measure: 'l1', size: f(1) });
	assert.deepEqual(nb.ridge(FENCE_LOSS, f(3)), w(f(1), f(2, 5)));
	assert.deepEqual(nb.lossAt(FENCE_LOSS, nb.ridge(FENCE_LOSS, f(3))), f(243, 50));
	const ridgeThree = nb.fenceSize(nb.ridge(FENCE_LOSS, f(3)), 'l2');
	assert.deepEqual([ridgeThree.squared, ridgeThree.root.exact, ridgeThree.root.value.toFixed(2)], [f(29, 25), false, '1.08']);
	assert.deepEqual(nb.lasso(FENCE_LOSS, f(7, 2)), w(f(1, 2), f(0)));
	assert.deepEqual(nb.lasso(FENCE_LOSS, f(4)), w(f(0), f(0)));
	assert.deepEqual(nb.lossAt(FENCE_LOSS, nb.lasso(FENCE_LOSS, f(4))), f(9));
	assert.deepEqual(nb.ridge(FENCE_LOSS, f(4)), w(f(4, 5), f(1, 3)));
	assert.deepEqual(nb.lossAt(FENCE_LOSS, nb.ridge(FENCE_LOSS, f(4))), f(1252, 225));
	assert.deepEqual(nb.fenceSize(nb.ridge(FENCE_LOSS, f(4)), 'l2'), { measure: 'l2', squared: f(169, 225), root: { exact: true, value: f(13, 15) } });
	// Every α on the grid, 0 to 6 in steps of 0.5, against the closed forms for w* = (4, 1), h = (1, 2).
	assert.equal(nb.alphaGrid().length, 13);
	for (const alpha of nb.alphaGrid()) {
		const a = toNumber(alpha);
		assert.ok(nb.isOnAlphaGrid(alpha));
		assert.deepEqual(nb.lasso(FENCE_LOSS, alpha), w(f(Math.max(4 * 2 - 2 * a, 0), 2), f(Math.max(4 - 2 * a, 0), 4)), `lasso at α = ${a}`);
		assert.deepEqual(nb.ridge(FENCE_LOSS, alpha), w(divideFractions(f(4), addFractions(f(1), alpha)), divideFractions(f(2), addFractions(f(2), alpha))), `ridge at α = ${a}`);
	}
	assert.equal(nb.isOnAlphaGrid(f(1, 4)), false);
	assert.equal(nb.isOnAlphaGrid(f(13, 2)), false);
	assert.throws(() => nb.ridge(FENCE_LOSS, f(-1)), /at least 0/);
	// The decay shares: α = 2 keeps 1/3 and 1/2 (4 → 4/3, 1 → 0.5); α = 1 keeps 1/2 and 2/3; α = 6 keeps 1/7 and 1/4.
	assert.deepEqual(nb.keepShare(FENCE_LOSS, f(2)), w(f(1, 3), f(1, 2)));
	assert.deepEqual(nb.ridge(FENCE_LOSS, f(2)), w(f(4, 3), f(1, 2)));
	assert.deepEqual(nb.keepShare(FENCE_LOSS, f(1)), w(f(1, 2), f(2, 3)));
	assert.deepEqual(nb.keepShare(FENCE_LOSS, f(6)), w(f(1, 7), f(1, 4)));
	assert.deepEqual(nb.ridge(FENCE_LOSS, f(6)), w(f(4, 7), f(1, 4)));
	assert.deepEqual(nb.keepShare(FENCE_LOSS, f(0)), w(f(1), f(1)));
	// Lasso keeps the sign of a negative weight and stops at 0.
	const negative = { center: w(f(-3), f(1, 2)), curvature: w(f(1), f(1)) };
	assert.deepEqual(nb.lasso(negative, f(1)), w(f(-2), f(0)));
	assert.deepEqual(nb.ridge(negative, f(1)), w(f(-3, 2), f(1, 4)));
	// At the lasso corner (1, 0), α = 3, the downhill arrow (3, 2) lies in the corner's normal cone (a ≥ |b|): KKT holds.
	const corner = nb.downhillAt(FENCE_LOSS, nb.lasso(FENCE_LOSS, f(3)));
	assert.deepEqual(corner, w(f(3), f(2)));
	assert.ok(compareFractions(corner[0], absoluteFraction(corner[1])) >= 0);
	// Contour radii are the only floats: √(2 level ÷ hᵢ).
	assert.deepEqual(nb.contourRadii(FENCE_LOSS, f(4)).map((radius) => radius.toFixed(4)), ['2.8284', '2.0000']);
	// The rings: none is a solution's level, and none on touch shows the answer.
	assert.deepEqual(nb.FENCE_RINGS, [f(1), f(2), f(4)]);
	for (const level of nb.FENCE_RINGS) {
		for (const solution of [f(11, 2), f(243, 50)]) assert.notDeepEqual(level, solution);
	}
	assert.deepEqual(nb.TOUCH_RINGS, [f(1), f(2), f(8)]);
	assert.deepEqual(nb.lowestOnPath(TOUCH_LOSS), { at: w(f(2), f(1)), loss: f(3) });
	assert.deepEqual([1, 2, 3, 4, 9 / 2, 5, 8].map((level) => nb.ringGivesAway(TOUCH_LOSS, fraction(level * 2, 2))), [false, false, true, true, true, false, false]);

	// The touch path: 13 points from (0, 3) to (3, 0), stored as step indexes.
	assert.deepEqual([nb.PATH_SUM, nb.PATH_STEPS_PER_UNIT, nb.PATH_LAST_INDEX], [3, 4, 12]);
	assert.deepEqual(nb.pathPoint(0), w(f(0), f(3)));
	assert.deepEqual(nb.pathPoint(7), w(f(7, 4), f(5, 4)));
	assert.deepEqual(nb.pathPoint(12), w(f(3), f(0)));
	assert.throws(() => nb.pathPoint(3.5), /whole number from 0 to 12/);
	assert.throws(() => nb.pathPoint(13), /whole number from 0 to 12/);
	assert.deepEqual(
		nb.pathPoints().map((point) => nb.lossAt(TOUCH_LOSS, point)),
		[f(9), f(243, 32), f(51, 8), f(171, 32), f(9, 2), f(123, 32), f(27, 8), f(99, 32), f(3), f(99, 32), f(27, 8), f(123, 32), f(9, 2)],
	);
	// Along the path the loss is 3 + 1.5 (w₁ − 2)², with its single minimum 3 at (2, 1).
	nb.pathPoints().forEach((point) => {
		const gap = subtractFractions(point[0], f(2));
		assert.deepEqual(nb.lossAt(TOUCH_LOSS, point), addFractions(f(3), multiplyFractions(f(3, 2), multiplyFractions(gap, gap))));
	});
	assert.deepEqual(
		nb.pathPoints().map((_, index) => nb.slideHint(TOUCH_LOSS, index)),
		[...Array(8).fill('toward-east-corner'), 'flat', ...Array(4).fill('toward-north-corner')],
	);
	assert.deepEqual(nb.pathPoints().map((_, index) => nb.lagrangeMultiplier(TOUCH_LOSS, index)), [...Array(8).fill(null), f(2), ...Array(4).fill(null)]);
	assert.deepEqual(nb.pathPoints().map((point) => nb.isParallel(nb.downhillAt(TOUCH_LOSS, point), nb.PATH_NORMAL)), [...Array(8).fill(false), true, ...Array(4).fill(false)]);
	// The four presets' downhill arrows.
	assert.deepEqual(nb.downhillAt(TOUCH_LOSS, nb.pathPoint(12)), w(f(1), f(4)));
	assert.deepEqual(nb.downhillAt(TOUCH_LOSS, nb.pathPoint(7)), w(f(9, 4), f(3, 2)));
	assert.deepEqual(nb.downhillAt(TOUCH_LOSS, nb.pathPoint(8)), w(f(2), f(2)));
	assert.deepEqual(nb.downhillAt(TOUCH_LOSS, nb.pathPoint(0)), w(f(4), f(-2)));
	// The other side of the full diamond would have a second tangency at (−2, −1), loss 27: why touch uses one side.
	const southWest = w(f(-2), f(-1));
	assert.deepEqual([nb.gradientAt(TOUCH_LOSS, southWest), nb.lossAt(TOUCH_LOSS, southWest)], [w(f(-6), f(-6)), f(27)]);
	assert.ok(nb.isParallel(nb.gradientAt(TOUCH_LOSS, southWest), nb.PATH_NORMAL));
	// Steps and drags along the path.
	assert.deepEqual([nb.nextOnPath(0, -1), nb.nextOnPath(0, 1), nb.nextOnPath(12, 1), nb.nextOnPath(12, -1)], [null, 1, null, 11]);
	assert.deepEqual([[2.1, 0.9], [-1, 5], [5, -5], [1.75, 1.25], [0.3, 2.9]].map(nb.nearestPathIndex), [8, 0, 12, 7, 1]);
	// The checks at import throw on a broken model.
	assert.doesNotThrow(() => nb.validateModel());
	assert.deepEqual(nb.NORM_BALL_MODEL, { fenceLoss: FENCE_LOSS, touchLoss: TOUCH_LOSS, touchRings: nb.TOUCH_RINGS });
	const broken = (change) => ({ ...nb.NORM_BALL_MODEL, ...change });
	const { VIEW_LIMIT } = await import('../src/components/react/vectorBoard/model.ts');
	// The 4.5 ring lies between the lowest path loss 3 and the lower corner loss 9/2.
	assert.throws(() => nb.validateModel(broken({ touchRings: [f(1), f(2), f(9, 2)] })), /touch ring at loss 4\.5 .* shows the answer/);
	assert.throws(() => nb.validateModel(broken({ fenceLoss: { ...FENCE_LOSS, center: w(f(VIEW_LIMIT + 1), f(1)) } })), /the fence loss's center .* is off the board/);
	assert.throws(() => nb.validateModel(broken({ touchLoss: { ...TOUCH_LOSS, curvature: w(f(0), f(2)) } })), /the touch loss needs a positive curvature/);
	// The fence loss on the touch path is parallel to the normal only at w₁ = 8/3, between the 0.25 steps.
	assert.throws(() => nb.validateModel(broken({ touchLoss: FENCE_LOSS })), /exactly one point .* found 0/);
	// Curvature (2, 2): one parallel point at w₁ = 2.5, but the downhill arrow from (0, 3) ends at (8, 1).
	assert.throws(() => nb.validateModel(broken({ touchLoss: { ...TOUCH_LOSS, curvature: w(f(2), f(2)) } })), /arrow from path point 0 ends at \(8\/1, 1\/1\), off the board/);
	// No μ or σ colors and no KaTeX in NormBall's files.
	for (const name of readdirSync('src/components/react/normBall')) {
		const source = readText(`src/components/react/normBall/${name}`);
		assert.ok(!/\bmu\b|sigma|--ms-mu|--ms-sigma|<LaTeX/.test(source), `normBall/${name} uses a μ or σ color or KaTeX`);
	}
}

// ---- Regression board: the pure model and data sets (decision 0022) ----
// Every number the regression pages will show, exact, plus a sweep that no reachable data set overflows. The UI
// follows once the week-3 and week-4 page specs exist.
{
	const rm = await import('../src/components/react/linearRegression/model.ts');
	const rd = await import('../src/components/react/linearRegression/datasets.ts');
	const { CLASS_HEIGHTS } = await import('../src/components/react/descriptiveStats/datasets.ts');
	const f = (numerator, denominator = 1) => fraction(numerator, denominator);
	const lineOf = (points) => {
		const fit = rm.leastSquares(points);
		assert.equal(fit.kind, 'line');
		return fit.line;
	};
	const readerLine = (left, right) => rm.lineThrough([f(125), f(left)], [f(145), f(right)]);
	const rounded = (correlation, places = 2) => {
		assert.equal(correlation.kind, 'rounded');
		return correlation.value.toFixed(places);
	};

	// Our class: the heights are DescriptiveStats' nine, in arrival order; the arm spans are added.
	assert.equal(rd.OUR_CLASS.map((point) => point[0].numerator).join(), CLASS_HEIGHTS.join());
	assert.deepEqual(rm.summarize(rd.OUR_CLASS), { n: 9, meanX: f(134), meanY: f(132), sxx: f(576), syy: f(900), sxy: f(576) });
	assert.deepEqual(lineOf(rd.OUR_CLASS), { slope: f(1), intercept: f(-2) });
	assert.deepEqual(rm.residuals(rd.OUR_CLASS, lineOf(rd.OUR_CLASS)), [-8, 4, 1, 6, 3, -7, -9, 8, 2].map((value) => f(value)));
	assert.deepEqual(rm.leastSquaresError(rd.OUR_CLASS), f(324));
	assert.deepEqual(rm.correlation(rd.OUR_CLASS), { kind: 'exact', value: f(4, 5) });
	assert.deepEqual(rm.rSquared(rd.OUR_CLASS), f(16, 25));
	assert.deepEqual(rm.spearman(rd.OUR_CLASS), { kind: 'exact', value: f(47, 60) });
	// The presets of the correlation page.
	assert.deepEqual(rm.correlation(rd.PERFECT_LINE), { kind: 'exact', value: f(1) });
	assert.deepEqual(rm.summarize(rd.SHUFFLED_ARMS).sxy, f(0));
	assert.deepEqual(rm.correlation(rd.SHUFFLED_ARMS), { kind: 'exact', value: f(0) });
	assert.deepEqual(rm.summarize(rd.ONE_TYPO), { n: 9, meanX: f(134), meanY: f(136), sxx: f(576), syy: f(1476), sxy: f(144) });
	assert.deepEqual(rm.correlationSquared(rd.ONE_TYPO), f(1, 41));
	assert.equal(rounded(rm.correlation(rd.ONE_TYPO)), '0.16');
	assert.deepEqual(lineOf(rd.ONE_TYPO), { slope: f(1, 4), intercept: f(205, 2) });
	assert.deepEqual(rm.leastSquaresError(rd.ONE_TYPO), f(1440));
	assert.deepEqual(rm.rSquared(rd.ONE_TYPO), f(1, 41));
	// Child 4's arm span moved to 135: mean 397/3, sums 576, 908 and 558, r² = 8,649/14,528, r ≈ 0.77.
	const childFour = rm.wholePoints(CLASS_HEIGHTS, rd.CLASS_ARM_SPANS.map((span, i) => (i === 3 ? 135 : span)));
	assert.deepEqual(rm.summarize(childFour), { n: 9, meanX: f(134), meanY: f(397, 3), sxx: f(576), syy: f(908), sxy: f(558) });
	assert.deepEqual(rm.correlationSquared(childFour), f(8649, 14528));
	assert.equal(rounded(rm.correlation(childFour)), '0.77');

	// The reader's line through its handles at 125 cm and 145 cm, and its total squared miss.
	for (const [left, right, miss] of [[132, 132, f(900)], [125, 145, f(360)], [124, 144, f(333)], [122, 142, f(333)], [126, 141, f(5841, 16)], [123, 143, f(324)]]) {
		assert.deepEqual(rm.squaredMissOfLine(rd.OUR_CLASS, readerLine(left, right)), miss, `your line (${left}, ${right})`);
	}
	assert.deepEqual(readerLine(126, 141).slope, f(3, 4));
	assert.deepEqual(readerLine(123, 143), lineOf(rd.OUR_CLASS));
	assert.deepEqual(rm.squaredMissOfLine(rd.ONE_TYPO, readerLine(123, 143)), f(1908));
	assert.throws(() => rm.lineThrough([f(125), f(1)], [f(125), f(2)]), /two different x values/);
	// One typo: child 2 misses the old line by 40 cm, which counts 1,600 times a 1 cm miss when squared and 40 times
	// unsquared; the refit squared-miss line misses it by 27 cm.
	assert.deepEqual(rm.residuals(rd.ONE_TYPO, lineOf(rd.OUR_CLASS))[rd.TYPO_CHILD - 1], f(40));
	assert.deepEqual(multiplyFractions(f(40), f(40)), f(1600));
	assert.deepEqual(rm.residuals(rd.ONE_TYPO, lineOf(rd.ONE_TYPO))[rd.TYPO_CHILD - 1], f(27));

	// Least absolute misses (outlier-pull): unique best lines, and the squared line's total absolute miss.
	assert.deepEqual(rm.leastAbsolute(rd.OUR_CLASS), { kind: 'line', line: { slope: f(9, 10), intercept: f(71, 5) }, sumAbs: f(217, 5), tied: false });
	assert.deepEqual(rm.sumOfAbsolutes(rm.residuals(rd.OUR_CLASS, lineOf(rd.OUR_CLASS))), f(48));
	const typoAbsolute = rm.leastAbsolute(rd.ONE_TYPO);
	assert.deepEqual([typoAbsolute.line, typoAbsolute.tied], [{ slope: f(5, 7), intercept: f(284, 7) }, false]);
	// A constructed tie: (0, 0), (1, 1), (2, 1), (3, 0) has several best lines, each missing by 2 in all (y = 0, y = 1,
	// y = x ÷ 2). Collinear points give one line, not a tie.
	const tiedAbsolute = rm.leastAbsolute(rm.wholePoints([0, 1, 2, 3], [0, 1, 1, 0]));
	assert.deepEqual([tiedAbsolute.sumAbs, tiedAbsolute.tied], [f(2), true]);
	assert.equal(rm.leastAbsolute(rm.wholePoints([0, 1, 2, 3], [0, 1, 2, 3])).tied, false);
	assert.deepEqual(rm.leastAbsolute(rm.wholePoints([4, 4, 4], [1, 2, 3])), { kind: 'undefined', reason: 'same-x' });

	// Runners: ρ on average ranks, the 6Σd² shortcut only without ties.
	assert.deepEqual(rm.correlationSquared(rd.RUNNERS_CURVE), f(7776, 9305));
	assert.equal(rounded(rm.correlation(rd.RUNNERS_CURVE)), '-0.91');
	assert.deepEqual(rm.spearman(rd.RUNNERS_CURVE), { kind: 'exact', value: f(-1) });
	assert.deepEqual(rm.spearmanShortcut(rd.RUNNERS_CURVE), { sumSquaredDifferences: f(240), rho: f(-1) });
	assert.deepEqual(rm.correlationSquared(rd.RUNNERS_SLOW_START), f(55296, 122405));
	assert.equal(rounded(rm.correlation(rd.RUNNERS_SLOW_START)), '-0.67');
	assert.deepEqual(rm.spearman(rd.RUNNERS_SLOW_START), { kind: 'exact', value: f(-1) });
	assert.deepEqual([rm.summarize(rd.RUNNERS_STRAIGHT).sxx, rm.summarize(rd.RUNNERS_STRAIGHT).syy, rm.summarize(rd.RUNNERS_STRAIGHT).sxy], [f(60), f(240), f(-120)]);
	assert.deepEqual([rm.correlation(rd.RUNNERS_STRAIGHT), rm.spearman(rd.RUNNERS_STRAIGHT)], [{ kind: 'exact', value: f(-1) }, { kind: 'exact', value: f(-1) }]);
	assert.equal(rounded(rm.correlation(rd.RUNNERS_FALL)), '-0.07');
	assert.deepEqual(rm.spearmanShortcut(rd.RUNNERS_FALL), { sumSquaredDifferences: f(168), rho: f(-2, 5) });
	assert.deepEqual(rm.spearman(rd.RUNNERS_FALL), { kind: 'exact', value: f(-2, 5) });
	// Curve's lap gains shrink to 1 s a week: 8, 5, 3, 2, 1, 1, 1, 1.
	assert.deepEqual(rd.CURVE_TIMES.slice(1).map((time, i) => rd.CURVE_TIMES[i] - time), [8, 5, 3, 2, 1, 1, 1, 1]);
	// The shortcut and r on ranks agree on every runners preset without ties.
	for (const points of [rd.RUNNERS_CURVE, rd.RUNNERS_SLOW_START, rd.RUNNERS_STRAIGHT, rd.RUNNERS_FALL, rd.OUR_CLASS]) {
		assert.deepEqual(rm.spearman(points), { kind: 'exact', value: rm.spearmanShortcut(points).rho });
	}
	// A tie: runners 5 and 6 at 42 s share rank 4.5; ρ² = 119/120, ρ ≈ −0.996, and the shortcut refuses.
	const tie = rm.wholePoints(rd.RUNNER_WEEKS, rd.CURVE_TIMES.map((time, i) => (i === 5 ? 42 : time)));
	assert.deepEqual(rm.averageRanks(tie.map((point) => point[1])).slice(4, 6), [f(9, 2), f(9, 2)]);
	assert.equal(rm.hasTies(tie.map((point) => point[1])), true);
	assert.equal(rounded(rm.spearman(tie), 3), '-0.996');
	const tieRanks = tie.map((point, i) => [rm.averageRanks(tie.map((p) => p[0]))[i], rm.averageRanks(tie.map((p) => p[1]))[i]]);
	assert.deepEqual(rm.correlationSquared(tieRanks), f(119, 120));
	assert.throws(() => rm.spearmanShortcut(tie), /wrong with ties/);
	assert.deepEqual(rm.averageRanks([f(5), f(5), f(5)]), [f(2), f(2), f(2)]);

	// Grouped setups: the pooled line and the flat (or rising) line within each group.
	assert.deepEqual(lineOf(rd.SHOE_READING), { slope: f(3, 5), intercept: f(-23, 3) });
	assert.deepEqual(rm.correlationSquared(rd.SHOE_READING), f(54, 65));
	assert.equal(rounded(rm.correlation(rd.SHOE_READING)), '0.91');
	assert.deepEqual([...rm.groupFits(rd.SHOE_READING, rd.SHOE_AGES)], [
		['6', { kind: 'line', line: { slope: f(0), intercept: f(7, 3) } }],
		['8', { kind: 'line', line: { slope: f(0), intercept: f(13, 3) } }],
		['10', { kind: 'line', line: { slope: f(0), intercept: f(19, 3) } }],
	]);
	assert.deepEqual([lineOf(rd.SAME_FEET).slope, rm.correlation(rd.SAME_FEET)], [f(0), { kind: 'exact', value: f(0) }]);
	assert.deepEqual(lineOf(rd.TEAM_PRACTICE), { slope: f(-4, 5), intercept: f(10) });
	assert.deepEqual([rm.summarize(rd.TEAM_PRACTICE).sxx, rm.summarize(rd.TEAM_PRACTICE).syy, rm.summarize(rd.TEAM_PRACTICE).sxy], [f(60), f(60), f(-48)]);
	assert.deepEqual(rm.correlation(rd.TEAM_PRACTICE), { kind: 'exact', value: f(-4, 5) });
	assert.deepEqual([...rm.groupFits(rd.TEAM_PRACTICE, rd.TEAMS)].map(([team, fit]) => [team, fit.line.slope, fit.line.intercept]), [
		['Seniors', f(1), f(7)],
		['Middles', f(1), f(1)],
		['Juniors', f(1), f(-5)],
	]);
	assert.deepEqual([lineOf(rd.PRACTICE_ALIKE).slope, rm.correlationSquared(rd.PRACTICE_ALIKE)], [f(1), f(1, 10)]);
	assert.equal(rounded(rm.correlation(rd.PRACTICE_ALIKE)), '0.32');
	assert.throws(() => rm.groupFits(rd.TEAM_PRACTICE, ['Seniors']), /group labels/);

	// Anscombe: four sets whose summaries differ as fractions but agree to two decimals; r to three decimals is
	// 0.816, 0.816, 0.816 and 0.817, so the board never claims three-decimal agreement.
	const meansY = [f(8251, 1100), f(8251, 1100), f(15, 2), f(8251, 1100)];
	const slopes = [f(5501, 11000), f(1, 2), f(5497, 11000), f(5499, 11000)];
	rd.ANSCOMBE.forEach((set, i) => {
		const summary = rm.summarize(set);
		const line = lineOf(set);
		assert.equal(set.length, 11);
		assert.deepEqual([summary.meanX, summary.meanY, line.slope], [f(9), meansY[i], slopes[i]], `Anscombe set ${i + 1}`);
		assert.deepEqual(
			[toNumber(summary.meanY).toFixed(2), toNumber(line.intercept).toFixed(2), toNumber(line.slope).toFixed(2), rounded(rm.correlation(set)), toNumber(rm.rSquared(set)).toFixed(2)],
			['7.50', '3.00', '0.50', '0.82', '0.67'],
			`Anscombe set ${i + 1} to two decimals`,
		);
		assert.equal(rounded(rm.correlation(set), 3), ['0.816', '0.816', '0.816', '0.817'][i]);
	});
	// Set IV's lone point at x = 19 sets the slope alone: its residual is 0.
	assert.deepEqual(rm.residuals(rd.ANSCOMBE[3], lineOf(rd.ANSCOMBE[3]))[7], f(0));
	// Set III's outlier at x = 13 has the largest residual, about 3.24.
	rd.ANSCOMBE.forEach((set, i) => {
		assert.ok(rm.residuals(set, lineOf(set)).every((residual) => Math.abs(toNumber(residual)) <= 4), `Anscombe set ${i + 1} residuals fit a ±4 axis`);
	});

	// Undefined cases never become "R² = 1".
	const flat = rm.wholePoints(CLASS_HEIGHTS, CLASS_HEIGHTS.map(() => 140));
	assert.deepEqual([rm.correlation(flat), rm.rSquared(flat)], [{ kind: 'undefined', reason: 'same-y' }, { kind: 'undefined', reason: 'same-y' }]);
	assert.deepEqual([lineOf(flat), rm.leastSquaresError(flat)], [{ slope: f(0), intercept: f(140) }, f(0)]);
	const sameHeight = rm.wholePoints(CLASS_HEIGHTS.map(() => 130), rd.CLASS_ARM_SPANS);
	assert.deepEqual([rm.leastSquares(sameHeight), rm.correlation(sameHeight), rm.rSquared(sameHeight), rm.leastSquaresError(sameHeight)], [
		{ kind: 'undefined', reason: 'same-x' },
		{ kind: 'undefined', reason: 'same-x' },
		{ kind: 'undefined', reason: 'same-x' },
		{ kind: 'undefined', reason: 'same-x' },
	]);
	const onePoint = rm.wholePoints(CLASS_HEIGHTS.map(() => 130), CLASS_HEIGHTS.map(() => 130));
	assert.deepEqual([rm.correlation(onePoint), rm.rSquared(onePoint), rm.leastSquaresError(onePoint)], [{ kind: 'undefined', reason: 'both' }, { kind: 'undefined', reason: 'both' }, { kind: 'undefined', reason: 'both' }]);
	assert.deepEqual(rm.spearman(rm.wholePoints(rd.RUNNER_WEEKS, rd.RUNNER_WEEKS.map(() => 40))), { kind: 'undefined', reason: 'same-y' });
	assert.throws(() => rm.wholePoints([1, 2], [3]), /2 x values but 1 y values/);
	assert.throws(() => rm.wholePoints([1.5], [3]), /is not whole/);

	// Sweep: extreme and 3,000 seeded random grid states on every movable setup. Nothing may throw, and every
	// least-squares fit keeps the identities: residuals add to 0, Σ residual × (x − x̄) = 0, the closed-form SSE equals
	// the residual-by-residual sum, and r² = R².
	const nextRandom = (() => {
		let seed = 20261126;
		return () => {
			seed = (seed + 0x6d2b79f5) | 0;
			let t = Math.imul(seed ^ (seed >>> 15), seed | 1);
			t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
			return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
		};
	})();
	const between = (low, high) => low + Math.floor(nextRandom() * (high - low + 1));
	const checkIdentities = (points, where) => {
		const summary = rm.summarize(points);
		rm.correlation(points);
		rm.spearman(points);
		const squared = rm.correlationSquared(points);
		const fitted = rm.rSquared(points);
		const fit = rm.leastSquares(points);
		if (fit.kind !== 'line') {
			assert.equal(fitted.kind, 'undefined', where);
			return;
		}
		const misses = rm.residuals(points, fit.line);
		assert.deepEqual(misses.reduce(addFractions, f(0)), f(0), `${where}: residuals add to 0`);
		const weighted = misses.map((miss, i) => multiplyFractions(miss, subtractFractions(points[i][0], summary.meanX))).reduce(addFractions, f(0));
		assert.deepEqual(weighted, f(0), `${where}: Σ residual × (x − x̄) = 0`);
		assert.deepEqual(rm.sumOfSquares(misses), rm.leastSquaresError(points), `${where}: SSE`);
		if (squared.kind === undefined) assert.deepEqual(fitted, squared, `${where}: r² = R²`);
		else assert.equal(fitted.kind, 'undefined', where);
	};
	const classStates = [
		[CLASS_HEIGHTS.map(() => 110), CLASS_HEIGHTS.map(() => 165)],
		[CLASS_HEIGHTS.map((_, i) => (i % 2 ? 110 : 165)), CLASS_HEIGHTS.map((_, i) => (i % 3 ? 165 : 110))],
		[CLASS_HEIGHTS.map((_, i) => (i === 0 ? 165 : 110)), CLASS_HEIGHTS.map((_, i) => (i === 8 ? 110 : 165))],
		[CLASS_HEIGHTS, rd.CLASS_ARM_SPANS],
	];
	for (let drag = 0; drag < 3000; drag += 1) classStates.push([CLASS_HEIGHTS.map(() => between(110, 165)), CLASS_HEIGHTS.map(() => between(110, 165))]);
	classStates.forEach(([heights, spans], i) => checkIdentities(rm.wholePoints(heights, spans), `class state ${i}`));
	const lapStates = [rd.RUNNER_WEEKS.map(() => 30), rd.RUNNER_WEEKS.map(() => 130), rd.RUNNER_WEEKS.map((_, i) => (i % 2 ? 30 : 130))];
	for (let drag = 0; drag < 1000; drag += 1) lapStates.push(rd.RUNNER_WEEKS.map(() => between(30, 130)));
	lapStates.forEach((times, i) => checkIdentities(rm.wholePoints(rd.RUNNER_WEEKS, times), `runners state ${i}`));
	for (let span = 110; span <= 165; span += 1) {
		const points = rm.wholePoints(CLASS_HEIGHTS, rd.CLASS_ARM_SPANS.map((value, i) => (i === rd.TYPO_CHILD - 1 ? span : value)));
		checkIdentities(points, `child 2 at ${span}`);
		assert.equal(rm.leastAbsolute(points).kind, 'line');
	}
	rd.ANSCOMBE.forEach((set, i) => checkIdentities(set, `Anscombe set ${i + 1}`));
	// Every preset keeps the identities, r² = R² included. The list is explicit; the guard below fails when a new
	// data set is exported from datasets.ts without joining it.
	const presets = {
		OUR_CLASS: rd.OUR_CLASS,
		PERFECT_LINE: rd.PERFECT_LINE,
		SHUFFLED_ARMS: rd.SHUFFLED_ARMS,
		ONE_TYPO: rd.ONE_TYPO,
		RUNNERS_CURVE: rd.RUNNERS_CURVE,
		RUNNERS_SLOW_START: rd.RUNNERS_SLOW_START,
		RUNNERS_STRAIGHT: rd.RUNNERS_STRAIGHT,
		RUNNERS_FALL: rd.RUNNERS_FALL,
		SHOE_READING: rd.SHOE_READING,
		SAME_FEET: rd.SAME_FEET,
		TEAM_PRACTICE: rd.TEAM_PRACTICE,
		PRACTICE_ALIKE: rd.PRACTICE_ALIKE,
	};
	Object.entries(presets).forEach(([name, points]) => checkIdentities(points, name));
	const isFraction = (value) => typeof value === 'object' && value !== null && 'numerator' in value && 'denominator' in value;
	const isDataSet = (value) => Array.isArray(value) && value.length > 0 && value.every((point) => Array.isArray(point) && point.length === 2 && point.every(isFraction));
	const exportedDataSets = Object.keys(rd).filter((name) => isDataSet(rd[name])).sort();
	assert.deepEqual(exportedDataSets, Object.keys(presets).sort(), 'every data set in datasets.ts is in the identity sweep');
	// The model file has no μ or σ colors and no KaTeX.
	for (const name of ['model.ts', 'datasets.ts']) {
		const source = readText(`src/components/react/linearRegression/${name}`);
		assert.ok(!/\bmu\b|sigma|--ms-mu|--ms-sigma|<LaTeX/.test(source), `linearRegression/${name} uses a μ or σ color or KaTeX`);
	}
}

// ---- NormalDistribution: bell untouched, z mode (decision 0019) ----
// The published bell is pinned first, so moving its code into a mode can't change its words or numbers.
{
	const bell = await import('../src/components/react/normalDistribution/bell.ts');
	assert.equal(bell.describeState(0, 1), 'Mean 0.00, standard deviation 1.00, peak height 0.40.');
	assert.equal(bell.describeState(-1.5, 2), 'Mean −1.50, standard deviation 2.00, peak height 0.20.');
	assert.equal(bell.describeState(3, 0.4), 'Mean 3.00, standard deviation 0.40, peak height 1.00.');
	assert.deepEqual(
		{ ...bell, gaussian: undefined, describeState: undefined },
		{
			INITIAL_MU: 0,
			INITIAL_SIGMA: 1,
			MU_RANGE: [-3, 3],
			SIGMA_RANGE: [0.4, 2.5],
			MU_STEP: 0.1,
			SIGMA_STEP: 0.05,
			VIEW_X: [-5, 5],
			VIEW_Y: [-0.12, 1.1],
			BOARD_HEIGHT: 360,
			CURVE_WEIGHT: 2.5,
			MU_GUIDE_WEIGHT: 1,
			SIGMA_SPAN_WEIGHT: 2,
			GLYPH_SIZE: 16,
			LABEL_OFFSET: 0.07,
			gaussian: undefined,
			describeState: undefined,
		},
	);
	assert.equal(bell.gaussian(0, 0, 1), 1 / Math.sqrt(2 * Math.PI));
}
// The prop guard: no props is the bell; a z mode needs a known setup; anything else fails the build loudly.
const zSetups = await import('../src/components/react/normalDistribution/setups.ts');
const zModel = await import('../src/components/react/normalDistribution/model.ts');
{
	const { resolveNormalProps } = await import('../src/components/react/normalDistribution/props.ts');
	for (const props of [{}, { mode: 'bell' }, { children: undefined }, { mode: undefined, setup: undefined }, { children: { type: 'astro-slot' } }, { children: 'text' }]) {
		assert.deepEqual(resolveNormalProps(props), { mode: 'bell' }, JSON.stringify(props));
	}
	assert.deepEqual(resolveNormalProps({ mode: 'z', setup: 'taller-for-age' }), { mode: 'z', setup: 'taller-for-age' });
	assert.deepEqual(resolveNormalProps({ mode: 'z', setup: 'taller-for-age', children: 'x' }), { mode: 'z', setup: 'taller-for-age' });
	assert.throws(() => resolveNormalProps({ mode: 'z' }), /mode="z" needs a setup: taller-for-age/);
	assert.throws(() => resolveNormalProps({ setup: 'taller-for-age' }), /a setup needs mode="z"/);
	assert.throws(() => resolveNormalProps({ mode: 'z', setup: 'nope' }), /unknown setup "nope"; the setups are taller-for-age/);
	assert.throws(() => resolveNormalProps({ mode: 'x' }), /mode must be "bell" or "z", got "x"/);
	assert.throws(() => resolveNormalProps({ mode: 'z', setup: 'taller-for-age', presets: [] }), /unknown prop "presets"/);
	assert.throws(() => resolveNormalProps({ initialPreset: 'nine-140' }), /unknown prop "initialPreset"/);
}

// Setups: the real one validates; each broken copy fails with its own reason.
{
	const { validateSetup, answerFor, Z_PRESETS, Z_SETUPS } = zSetups;
	const setup = Z_SETUPS['taller-for-age'];
	validateSetup(setup);
	assert.equal(answerFor(setup), 'first');
	const withPreset = (id, change) => ({ ...Z_PRESETS, [id]: { ...Z_PRESETS[id], ...change } });
	const broken = (why, changedSetup, presets = Z_PRESETS) => assert.throws(() => validateSetup({ ...setup, ...changedSetup }, presets), why);
	broken(/nine-140 needs a whole sd above 0, got 0/, {}, withPreset('nine-140', { sd: 0 }));
	broken(/nine-140 needs a whole sd above 0, got -1/, {}, withPreset('nine-140', { sd: -1 }));
	broken(/nine-140 needs a whole mean/, {}, withPreset('nine-140', { mean: 134.5 }));
	broken(/opens at index 6.5/, {}, withPreset('nine-140', { openingIndex: 6.5 }));
	broken(/opens at index 25, outside the whole numbers from −24 to 24/, {}, withPreset('nine-140', { openingIndex: 25 }));
	broken(/nine-140 has a step that doesn't divide its sd 8/, {}, withPreset('nine-140', { step: { numerator: 3, denominator: 1 } }));
	broken(/nine-140 is measured, so its step must be whole/, {}, withPreset('nine-140', { step: { numerator: 1, denominator: 2 } }));
	broken(/needs 2 to 4 presets, got 1/, { presets: ['nine-140'], waitsForCommit: [] });
	broken(/needs 2 to 4 presets, got 5/, { presets: ['nine-140', 'eleven-150', 'standard-075', 'nine-140', 'eleven-150'] });
	broken(/lists a preset twice/, { presets: ['nine-140', 'eleven-150', 'nine-140'] });
	broken(/opens on standard-075, which waits for Check/, { opening: 'standard-075' });
	broken(/opens on eleven-150, which isn't in its presets/, { presets: ['nine-140', 'standard-075'], opening: 'eleven-150', waitsForCommit: ['standard-075'] });
	broken(/opens on standard-075, which isn't one of the two children asked about/, { opening: 'standard-075', waitsForCommit: ['eleven-150'] });
	broken(/names an unknown preset "ten-130"/, { presets: ['nine-140', 'ten-130'] });
	broken(/names an unknown preset "ten-130"/, { waitsForCommit: ['ten-130'] });
	broken(/asks about standard-075, which isn't a measured preset in its list/, { question: { ...setup.question, children: ['nine-140', 'standard-075'] } });
	broken(/don't stand the same distance above their means/, {}, withPreset('eleven-150', { openingIndex: 7 }));
	broken(/same z-score, so the question has no answer/, {}, withPreset('eleven-150', { sd: 8 }));
	broken(/a first child who is taller for their age and a second who is taller in units/, { question: { ...setup.question, children: ['eleven-150', 'nine-140'] } });
}

// Model: exact z from an integer step index; Φ from the erf series, against Python's math.erf.
{
	const { Z_PRESETS } = zSetups;
	const nine = Z_PRESETS['nine-140'];
	const eleven = Z_PRESETS['eleven-150'];
	const standard = Z_PRESETS['standard-075'];
	assert.deepEqual(zModel.zAt(nine, 6), fraction(3, 4));
	assert.deepEqual(zModel.zAt(eleven, 6), fraction(1, 2));
	assert.deepEqual(zModel.zAt(standard, 15), fraction(3, 4));
	assert.deepEqual([nine, eleven, standard].map(zModel.maxIndex), [24, 36, 60]);
	const ends = (preset) => [-1, 1].map((sign) => zModel.valueAt(preset, sign * zModel.maxIndex(preset)));
	assert.deepEqual(ends(nine), [fraction(110, 1), fraction(158, 1)]);
	assert.deepEqual(ends(eleven), [fraction(108, 1), fraction(180, 1)]);
	assert.deepEqual(ends(standard), [fraction(-3, 1), fraction(3, 1)]);
	assert.deepEqual(zModel.valueAt(standard, 15), fraction(3, 4));
	assert.deepEqual(zModel.distanceAt(nine, -12), fraction(-12, 1));
	assert.throws(() => zModel.zAt(nine, 25), /index 25 is not a whole number from −24 to 24 on nine-140/);
	assert.throws(() => zModel.valueAt(nine, 1.5), /index 1.5 is not a whole number/);
	assert.equal(zModel.indexFromSlider(nine, 140.4), 6);
	assert.equal(zModel.indexFromSlider(standard, 0.7500000001), 15);
	assert.equal(zModel.indexFromSlider(nine, 999), 24);
	assert.ok(Object.is(zModel.indexFromSlider(nine, 133.8), 0), 'a rounded −0 is the plain index 0');
	assert.equal(zModel.indexFromDragX(nine, 0.76), 6);
	assert.equal(zModel.indexFromDragX(eleven, 0.54), 6);
	assert.equal(zModel.indexFromDragX(standard, 0.774), 15);
	assert.equal(zModel.indexFromDragX(nine, -9), -24);
	assert.throws(() => zModel.indexFromDragX(nine, Number.NaN), /NaN is not a finite position/);
	const units = (preset) => zModel.rulerTicks(preset).map((tick) => tick.unitLabel);
	assert.deepEqual(units(nine), ['110', '118', '126', '134', '142', '150', '158']);
	assert.deepEqual(units(eleven), ['108', '120', '132', '144', '156', '168', '180']);
	assert.deepEqual(units(standard), [null, null, null, null, null, null, null]);
	assert.deepEqual(zModel.rulerTicks(nine).map((tick) => tick.zLabel), ['−3', '−2', '−1', '0', '1', '2', '3']);
	assert.deepEqual(zModel.rulerTicks(nine).map((tick) => tick.z), [-3, -2, -1, 0, 1, 2, 3]);
	const PYTHON_PHI = [
		[0.75, 0.7733726476231317],
		[0.5, 0.691462461274013],
		[-1.5, 0.06680720126885809],
		[1, 0.8413447460685428],
		[-3, 0.0013498980316301035],
		[3, 0.9986501019683699],
		[7 / 12, 0.7201655364002942],
		[-1 / 8, 0.4502617751698871],
	];
	for (const [z, phi] of PYTHON_PHI) assert.ok(Math.abs(zModel.standardNormalCdf(z) - phi) < 1e-12, `Φ(${z})`);
	assert.equal(zModel.standardNormalCdf(0), 0.5);
	for (const bad of [6.5, -7, Number.NaN, Infinity]) assert.throws(() => zModel.standardNormalCdf(bad), /z must be finite and within ±6/);
	// The drawing: pinned constants, and the pixel offsets they give on the 240 px canvas.
	assert.deepEqual([zModel.Z_VIEW_X, zModel.Z_VIEW_Y, zModel.Z_BOARD_HEIGHT], [[-4, 4], [-0.125, 0.47], 240]);
	assert.deepEqual([zModel.UNIT_ROW_Y, zModel.Z_ROW_Y, zModel.ROW_CAPTION_X, zModel.RULER_LABEL_SIZE], [-0.045, -0.095, -3.75, 14]);
	assert.deepEqual([zModel.MU_LABEL_AT, zModel.SIGMA_LABEL_AT, zModel.LABEL_HALF_SIZE], [[0, 0.43], [1.2, 0.27], [0.15, 0.02]]);
	const pxPerUnit = zModel.Z_BOARD_HEIGHT / (zModel.Z_VIEW_Y[1] - zModel.Z_VIEW_Y[0]);
	assert.equal(Math.round(pxPerUnit), 403);
	assert.equal(Math.round(-zModel.Z_VIEW_Y[0] * pxPerUnit), 50, 'the axis sits 50 px above the bottom');
	assert.equal(Math.round((zModel.Z_VIEW_Y[1] - zModel.standardNormalDensity(0)) * pxPerUnit), 29, 'the peak sits 29 px below the top');
	assert.equal(Math.round(-zModel.UNIT_ROW_Y * pxPerUnit), 18, 'the cm row sits 18 px under the axis');
	assert.equal(Math.round(-zModel.Z_ROW_Y * pxPerUnit), 38, 'the z row sits 38 px under the axis');
	// The shaded area runs along the curve, left to right, and ends on the marker.
	const shade = zModel.shadePolygon(0.75);
	assert.deepEqual(shade[0], [-4, 0]);
	assert.deepEqual(shade.slice(-2), [[0.75, zModel.standardNormalDensity(0.75)], [0.75, 0]]);
	assert.ok(shade.every((point, index) => index === 0 || point[0] >= shade[index - 1][0]), 'x never goes back');
	assert.ok(zModel.shadePolygon(-3).length >= 3);
	assert.throws(() => zModel.shadePolygon(-5), /z must be in/);
}

// Sweep: all 243 reachable states (49 + 73 + 121). Φ never sits near a rounding boundary of the readouts, and no
// marker crosses the μ or σ label.
{
	const { Z_PRESETS } = zSetups;
	let states = 0;
	let tightest = Infinity;
	const [halfWidth, halfHeight] = zModel.LABEL_HALF_SIZE;
	const crosses = (z, [x, y]) => Math.abs(z - x) <= halfWidth && zModel.standardNormalDensity(z) >= y - halfHeight;
	for (const preset of Object.values(Z_PRESETS)) {
		const limit = zModel.maxIndex(preset);
		for (let index = -limit; index <= limit; index += 1) {
			states += 1;
			const z = toNumber(zModel.zAt(preset, index));
			assert.ok(!crosses(z, zModel.MU_LABEL_AT) && !crosses(z, zModel.SIGMA_LABEL_AT), `${preset.id} at ${index}: the marker runs through a label`);
			if (index === 0) continue;
			const phi = zModel.standardNormalCdf(z);
			for (const places of [3, 4]) {
				const scaled = phi * 10 ** places;
				const margin = Math.abs(scaled - Math.floor(scaled) - 0.5) / 10 ** places;
				tightest = Math.min(tightest, margin);
				assert.ok(margin >= 1e-8, `${preset.id} at ${index}: Φ = ${phi} is within 1e−8 of a ${places}-decimal rounding boundary`);
			}
		}
	}
	assert.equal(states, 243);
	assert.ok(tightest > 1.0e-7 && tightest < 1.03e-7, `the tightest rounding margin is about 1.02e−7, got ${tightest}`);
}

// State and copy: every reader-facing string, commit before reveal, and the late slider commit.
{
	const zState = await import('../src/components/react/normalDistribution/state.ts');
	const zSay = await import('../src/components/react/normalDistribution/describe.ts');
	const { createSliderGuard } = await import('../src/components/react/guided/sliderGuard.ts');
	const { Z_PRESETS } = zSetups;
	const SETUP = 'taller-for-age';
	const step = (state, action) => zState.zReducer(state, action);
	const run = (...actions) => actions.reduce(step, zState.initialState(SETUP));
	const checkedOn = (guess, ...actions) => run({ type: 'guess', guess }, { type: 'check' }, ...actions);
	const at = (state, index) => step(state, { type: 'value', index });
	const pair = (line) => [line.visible, line.spoken];

	// The exact decimal helpers the readouts rely on (shared, boardText.ts).
	assert.equal(decimalText(fraction(7, 8), 3), '0.875');
	assert.equal(decimalText(fraction(-3, 2), 3), '−1.5');
	assert.equal(decimalText(fraction(1, 2), 3), '0.5');
	assert.equal(decimalText(fraction(0, 1), 3), '0');
	assert.equal(terminatesWithin(fraction(7, 12), 3), false);
	assert.equal(terminatesWithin(fraction(1, 8), 3), true);
	assert.equal(zSay.zResultText(fraction(1, 8)), '= 0.125', 'not equalsDecimal, which writes 1/8 as ≈ 0.13');
	assert.equal(zSay.zResultText(fraction(-7, 12)), '≈ −0.58');
	assert.equal(zSay.zArgumentText(fraction(7, 12)), '7/12');
	assert.equal(zSay.zArgumentText(fraction(-7, 12)), '−7/12');
	assert.equal(zSay.zArgumentText(fraction(3, 4)), '0.75');

	// State.
	const start = zState.initialState(SETUP);
	assert.deepEqual(start, { setupId: SETUP, presetId: 'nine-140', index: 6, guess: null, checked: false, failedChecks: 0, shading: false, tableOpen: false });
	assert.deepEqual(zState.allowedPresets(start), ['nine-140']);
	assert.throws(() => step(start, { type: 'preset', id: 'eleven-150' }), /preset eleven-150 isn't offered yet/);
	assert.throws(() => step(start, { type: 'preset', id: 'standard-075' }), /preset standard-075 isn't offered yet/);
	assert.throws(() => step(start, { type: 'shade', on: true }), /Shade waits for Check/);
	assert.equal(step(start, { type: 'check' }), start, 'Check with no guess changes nothing');
	assert.equal(step(start, { type: 'preset', id: 'nine-140' }), start, 'the same preset at its opening value is the same state');
	const guessed = run({ type: 'guess', guess: 'second' });
	const checked = step(guessed, { type: 'check' });
	assert.equal(checked.checked, true, 'a one-shot Check: any answer reveals');
	assert.equal(checked.failedChecks, 1);
	assert.equal(step(checked, { type: 'check' }), checked, 'Check after Check is a no-op');
	assert.equal(step(checked, { type: 'guess', guess: 'first' }), checked, 'a guess after Check is ignored');
	assert.equal(checkedOn('first').failedChecks, 0);
	assert.deepEqual(zState.allowedPresets(checked), ['nine-140', 'eleven-150', 'standard-075']);
	const openShaded = step(step(checked, { type: 'table', open: true }), { type: 'shade', on: true });
	const moved = step(openShaded, { type: 'preset', id: 'eleven-150' });
	assert.deepEqual([moved.presetId, moved.index, moved.tableOpen, moved.shading, moved.checked, moved.guess], ['eleven-150', 6, true, true, true, 'second']);
	assert.equal(zState.activePresetId(moved), 'eleven-150');
	const off = at(moved, 7);
	assert.equal(zState.activePresetId(off), null);
	assert.equal(zState.activePresetId(at(off, 6)), 'eleven-150');
	assert.notEqual(step(off, { type: 'preset', id: 'eleven-150' }), off, 'after a move, the same preset reloads its value');
	assert.equal(at(start, 999).index, 24, 'a value from outside is clamped');
	assert.equal(at(start, 5.6).index, 6);
	assert.equal(at(start, 6), start);
	assert.throws(() => at(start, Number.NaN), /normalDistribution.zReducer: NaN is not a finite position/);
	assert.deepEqual(step(openShaded, { type: 'reset' }), start);
	for (const state of [start, checked, moved, off]) assert.equal(zState.ochreElement(state), 'value-marker');
	assert.equal(zState.revealed(start), false);
	assert.equal(zState.revealed(checked), true);

	// The three z = 0 states take the exact branch, decided from the fraction.
	assert.deepEqual(zSay.shareParts(fraction(0, 1)), { exact: true, phi: '0.5', percent: '50' });
	assert.deepEqual(zSay.shareParts(fraction(3, 4)), { exact: false, phi: '0.7734', percent: '77.3' });

	// Readouts before Check: no z anywhere.
	assert.deepEqual(zSay.readoutLines(start).map(pair), [
		['Nine-year-olds: mean μ = 134 cm, standard deviation σ = 8 cm.', 'Nine-year-olds: mean 134 cm, standard deviation 8 cm.'],
		['140 cm is 6 cm above the mean.', '140 cm is 6 cm above the mean.'],
	]);
	assert.deepEqual(pair(zSay.valueLine(at(start, -12))), ['122 cm is 12 cm below the mean.', '122 cm is 12 cm below the mean.']);
	assert.deepEqual(pair(zSay.valueLine(at(start, 0))), ['134 cm is the mean.', '134 cm is the mean.']);

	// After Check.
	const nine = checkedOn('first');
	const eleven = step(nine, { type: 'preset', id: 'eleven-150' });
	const standard = step(nine, { type: 'preset', id: 'standard-075' });
	assert.deepEqual(pair(zSay.groupLine(Z_PRESETS['eleven-150'])), ['Eleven-year-olds: mean μ = 144 cm, standard deviation σ = 12 cm.', 'Eleven-year-olds: mean 144 cm, standard deviation 12 cm.']);
	assert.deepEqual(pair(zSay.groupLine(Z_PRESETS['standard-075'])), ['Standard normal: mean μ = 0, standard deviation σ = 1.', 'Standard normal: mean 0, standard deviation 1.']);
	const VALUE_LINES = [
		[nine, '140 cm is 6 cm above the mean: z = 6 / 8 = 0.75.', '140 cm is 6 cm above the mean: z is 6 divided by 8, which is 0.75.'],
		[eleven, '150 cm is 6 cm above the mean: z = 6 / 12 = 0.5.', '150 cm is 6 cm above the mean: z is 6 divided by 12, which is 0.5.'],
		[at(nine, -12), '122 cm is 12 cm below the mean: z = −12 / 8 = −1.5.', '122 cm is 12 cm below the mean: z is minus 12 divided by 8, which is minus 1.5.'],
		[at(nine, 0), '134 cm is the mean: z = 0.', '134 cm is the mean: z is 0.'],
		[at(nine, 7), '141 cm is 7 cm above the mean: z = 7 / 8 = 0.875.', '141 cm is 7 cm above the mean: z is 7 divided by 8, which is 0.875.'],
		[at(eleven, 7), '151 cm is 7 cm above the mean: z = 7 / 12 ≈ 0.58.', '151 cm is 7 cm above the mean: z is 7 divided by 12, about 0.58.'],
		[at(eleven, -7), '137 cm is 7 cm below the mean: z = −7 / 12 ≈ −0.58.', '137 cm is 7 cm below the mean: z is minus 7 divided by 12, about minus 0.58.'],
		[standard, 'On the standard normal the value is its own z-score: z = 0.75.', 'On the standard normal the value is its own z-score: z is 0.75.'],
		[at(standard, -25), 'On the standard normal the value is its own z-score: z = −1.25.', 'On the standard normal the value is its own z-score: z is minus 1.25.'],
	];
	for (const [state, visible, spoken] of VALUE_LINES) assert.deepEqual(pair(zSay.valueLine(state)), [visible, spoken]);

	const shaded = (state) => step(state, { type: 'shade', on: true });
	assert.equal(zSay.shareLine(nine), null, 'no share while Shade is off');
	const SHARE_LINES = [
		[nine, 'If heights in this group follow a normal curve, about 77.3% are below 140 cm: Φ(0.75) ≈ 0.7734.', 'If heights in this group follow a normal curve, about 77.3% are below 140 cm: Phi of 0.75 is about 0.7734.'],
		[eleven, 'If heights in this group follow a normal curve, about 69.1% are below 150 cm: Φ(0.5) ≈ 0.6915.', 'If heights in this group follow a normal curve, about 69.1% are below 150 cm: Phi of 0.5 is about 0.6915.'],
		[at(nine, 0), 'If heights in this group follow a normal curve, exactly 50% are below 134 cm: Φ(0) = 0.5.', 'If heights in this group follow a normal curve, exactly 50% are below 134 cm: Phi of 0 is 0.5.'],
		[at(eleven, 0), 'If heights in this group follow a normal curve, exactly 50% are below 144 cm: Φ(0) = 0.5.', 'If heights in this group follow a normal curve, exactly 50% are below 144 cm: Phi of 0 is 0.5.'],
		[at(eleven, 7), 'If heights in this group follow a normal curve, about 72.0% are below 151 cm: Φ(7/12) ≈ 0.7202.', 'If heights in this group follow a normal curve, about 72.0% are below 151 cm: Phi of 7 over 12 is about 0.7202.'],
		[at(eleven, -7), 'If heights in this group follow a normal curve, about 28.0% are below 137 cm: Φ(−7/12) ≈ 0.2798.', 'If heights in this group follow a normal curve, about 28.0% are below 137 cm: Phi of minus 7 over 12 is about 0.2798.'],
		[at(nine, -24), 'If heights in this group follow a normal curve, about 0.1% are below 110 cm: Φ(−3) ≈ 0.0013.', 'If heights in this group follow a normal curve, about 0.1% are below 110 cm: Phi of minus 3 is about 0.0013.'],
		[at(nine, 24), 'If heights in this group follow a normal curve, about 99.9% are below 158 cm: Φ(3) ≈ 0.9987.', 'If heights in this group follow a normal curve, about 99.9% are below 158 cm: Phi of 3 is about 0.9987.'],
		[standard, 'About 77.3% of a standard normal is below 0.75: Φ(0.75) ≈ 0.7734.', 'About 77.3% of a standard normal is below 0.75: Phi of 0.75 is about 0.7734.'],
		[at(standard, 0), 'Exactly 50% of a standard normal is below 0: Φ(0) = 0.5.', 'Exactly 50% of a standard normal is below 0: Phi of 0 is 0.5.'],
		[at(standard, -25), 'About 10.6% of a standard normal is below −1.25: Φ(−1.25) ≈ 0.1056.', 'About 10.6% of a standard normal is below minus 1.25: Phi of minus 1.25 is about 0.1056.'],
	];
	for (const [state, visible, spoken] of SHARE_LINES) assert.deepEqual(pair(zSay.shareLine(shaded(state))), [visible, spoken]);

	// Question, Check and the verdicts.
	const { question } = zSetups.Z_SETUPS[SETUP];
	assert.equal(question.legend, 'Who is taller for their age: the 140 cm nine-year-old or the 150 cm eleven-year-old?');
	assert.deepEqual(question.options, [
		{ value: 'first', label: 'The nine-year-old' },
		{ value: 'second', label: 'The eleven-year-old' },
		{ value: 'same', label: 'Both the same' },
	]);
	assert.equal(zSay.checkRefusal(start), 'Pick who is taller for their age first.');
	assert.equal(zSay.checkRefusal(guessed), null);
	assert.equal(zSay.verdictLine(guessed), null);
	const NUMBERS = 'z = 6 / 8 = 0.75 for the nine-year-old and only z = 6 / 12 = 0.5 for the eleven-year-old. The nine-year-old is taller for their age.';
	const NUMBERS_SPOKEN = 'z is 0.75 for the nine-year-old, 6 divided by 8, and only 0.5 for the eleven-year-old, 6 divided by 12. The nine-year-old is taller for their age.';
	const VERDICTS = {
		first: "Yes. Both stand 6 cm above their class's mean, but the nine-year-olds are less spread out:",
		second: "Not quite. The eleven-year-old is taller in centimeters, but both stand 6 cm above their class's mean:",
		same: "Not quite. Both stand 6 cm above their class's mean, but the eleven-year-olds are more spread out:",
	};
	for (const [guess, lead] of Object.entries(VERDICTS)) {
		assert.deepEqual(pair(zSay.verdictLine(checkedOn(guess))), [`${lead} ${NUMBERS}`, `${lead} ${NUMBERS_SPOKEN}`], guess);
		// The verdict names the comparison, so it stays the same on every preset and value after Check.
		assert.deepEqual(zSay.verdictLine(at(step(checkedOn(guess), { type: 'preset', id: 'standard-075' }), 3)), zSay.verdictLine(checkedOn(guess)));
	}

	// Controls.
	assert.equal(zSay.BOARD_LABEL, "A normal curve over a ruler in the group's units. Say who is taller for their age and press Check to add a z-score ruler under it. Move the value with the slider below or by dragging the ochre point.");
	assert.deepEqual(zSay.CONTROL_LABELS, { presets: 'Presets', presetsCaption: 'Preset', sliderMeasured: 'Height', sliderStandard: 'Value z', check: 'Check', showAnswer: 'Show the answer', shade: 'Shade the share below' });
	const nineP = Z_PRESETS['nine-140'];
	const standardP = Z_PRESETS['standard-075'];
	assert.deepEqual([zSay.sliderLabel(nineP), zSay.sliderFormat(nineP, 140), zSay.sliderDescribe(nineP, 140)], ['Height', '140 cm', 'height 140 cm']);
	assert.deepEqual([zSay.sliderLabel(standardP), zSay.sliderFormat(standardP, 0.5), zSay.sliderDescribe(standardP, 0.5)], ['Value z', '0.5', 'z 0.5']);
	assert.deepEqual([zSay.sliderFormat(standardP, -1.25), zSay.sliderDescribe(standardP, -1.25)], ['−1.25', 'z minus 1.25']);
	assert.equal(zSay.sliderFormat(standardP, 0.7500000001), '0.75');
	assert.equal(zSay.chalkNote(nine), null);
	assert.deepEqual(zSay.chalkNote(standard), { long: 'same shape, new ruler', short: 'same shape, new ruler' });

	// The table, every cell.
	const tableOf = (state) => Object.fromEntries(zSay.tableRows(state));
	assert.equal(zSay.tableCaption(nine), 'The height on the board, step by step');
	assert.equal(zSay.tableCaption(standard), 'The value on the board, step by step');
	assert.deepEqual(zSay.tableRows(start), [
		['Mean μ', '134 cm'],
		['Standard deviation σ', '8 cm'],
		['Height x', '140 cm'],
		['Distance from the mean, x − μ', '6 cm'],
	]);
	assert.deepEqual(tableOf(shaded(nine)), {
		'Mean μ': '134 cm',
		'Standard deviation σ': '8 cm',
		'Height x': '140 cm',
		'Distance from the mean, x − μ': '6 cm',
		'z-score, (x − μ) / σ': '6 / 8 = 0.75',
		'Share below, Φ(z)': '≈ 0.7734, about 77.3%',
	});
	assert.deepEqual(tableOf(shaded(at(nine, -12))), {
		'Mean μ': '134 cm',
		'Standard deviation σ': '8 cm',
		'Height x': '122 cm',
		'Distance from the mean, x − μ': '−12 cm',
		'z-score, (x − μ) / σ': '−12 / 8 = −1.5',
		'Share below, Φ(z)': '≈ 0.0668, about 6.7%',
	});
	assert.deepEqual(tableOf(shaded(at(nine, 0))), {
		'Mean μ': '134 cm',
		'Standard deviation σ': '8 cm',
		'Height x': '134 cm',
		'Distance from the mean, x − μ': '0 cm',
		'z-score, (x − μ) / σ': '0 / 8 = 0',
		'Share below, Φ(z)': '= 0.5, exactly 50%',
	});
	assert.deepEqual(tableOf(shaded(standard)), {
		'Mean μ': '0',
		'Standard deviation σ': '1',
		'Value x': '0.75',
		'Distance from the mean, x − μ': '0.75',
		'z-score, (x − μ) / σ': '0.75 / 1 = 0.75',
		'Share below, Φ(z)': '≈ 0.7734, about 77.3%',
	});
	assert.equal(tableOf(shaded(at(eleven, 7)))['z-score, (x − μ) / σ'], '7 / 12 ≈ 0.58');
	assert.equal(tableOf(shaded(at(eleven, 7)))['Share below, Φ(z)'], '≈ 0.7202, about 72.0%');
	assert.equal(tableOf(nine)['Share below, Φ(z)'], 'Turn on Shade the share below.');

	// Announcements.
	const says = (state, action) => zSay.announcementFor(state, step(state, action), action);
	assert.equal(says(nine, { type: 'preset', id: 'eleven-150' }), 'Eleven-year-olds: mean 144 cm, standard deviation 12 cm. 150 cm is 6 cm above the mean: z is 6 divided by 12, which is 0.5.');
	assert.equal(
		says(shaded(nine), { type: 'preset', id: 'standard-075' }),
		'Standard normal: mean 0, standard deviation 1. On the standard normal the value is its own z-score: z is 0.75. About 77.3% of a standard normal is below 0.75: Phi of 0.75 is about 0.7734.',
	);
	assert.equal(says(nine, { type: 'preset', id: 'nine-140' }), 'Already showing Nine-year-old, 140 cm.');
	assert.equal(says(eleven, { type: 'preset', id: 'eleven-150' }), 'Already showing Eleven-year-old, 150 cm.');
	assert.equal(says(standard, { type: 'preset', id: 'standard-075' }), 'Already showing Standard normal, z = 0.75.');
	assert.equal(says(start, { type: 'value', index: 7 }), '141 cm is 7 cm above the mean.');
	assert.equal(says(shaded(nine), { type: 'value', index: 0 }), '134 cm is the mean: z is 0. If heights in this group follow a normal curve, exactly 50% are below 134 cm: Phi of 0 is 0.5.');
	assert.equal(says(nine, { type: 'shade', on: true }), 'If heights in this group follow a normal curve, about 77.3% are below 140 cm: Phi of 0.75 is about 0.7734.');
	assert.equal(says(shaded(nine), { type: 'shade', on: false }), 'Shading off.');
	assert.equal(says(start, { type: 'guess', guess: 'first' }), null, 'the radio speaks for itself');
	assert.equal(says(start, { type: 'check' }), 'Pick who is taller for their age first.');
	assert.equal(says(guessed, { type: 'check' }), null, 'the verdict takes focus and is read there, not twice');
	assert.equal(says(start, { type: 'table', open: true }), 'Table shown under the switch. It lists the mean, the standard deviation, the height and its distance from the mean.');
	assert.equal(says(nine, { type: 'table', open: true }), 'Table shown under the switch. It lists the mean, the standard deviation, the height, its distance from the mean, its z-score and the share below.');
	assert.equal(says(standard, { type: 'table', open: true }), 'Table shown under the switch. It lists the mean, the standard deviation, the value, its distance from the mean, its z-score and the share below.');
	assert.equal(says(standard, { type: 'table', open: false }), 'Table hidden.');
	assert.equal(says(shaded(standard), { type: 'reset' }), 'Back to the start. Nine-year-olds: mean 134 cm, standard deviation 8 cm. 140 cm is 6 cm above the mean.');

	// Commit before reveal: every pre-Check state (49 values × 4 guesses × table open or not) and every surface it
	// shows or speaks holds no z, no share and no other group. The board label promises a ruler without giving one.
	const FORBIDDEN = ['z =', 'z is', 'Φ', 'Phi', '%', '0.75', '0.5', 'Eleven-year-olds', 'standard normal'];
	let preCommitStates = 0;
	for (let index = -24; index <= 24; index += 1) {
		for (const guess of [null, 'first', 'second', 'same']) {
			for (const tableOpen of [true, false]) {
				const state = { ...at(start, index), guess, tableOpen };
				preCommitStates += 1;
				assert.equal(zState.revealed(state), false);
				assert.deepEqual(zState.allowedPresets(state), ['nine-140']);
				const surfaces = [
					...zSay.readoutLines(state).flatMap(pair),
					zSay.checkRefusal(state) ?? '',
					zSay.tableFoldBody(state),
					zSay.tableCaption(state),
					...zSay.tableRows(state).flat(),
					zSay.sliderFormat(Z_PRESETS['nine-140'], 134 + index),
					zSay.sliderDescribe(Z_PRESETS['nine-140'], 134 + index),
					question.legend,
					...question.options.map((option) => option.label),
				];
				const actions = [
					{ type: 'value', index: index === 24 ? 23 : index + 1 },
					{ type: 'guess', guess: 'same' },
					{ type: 'table', open: !tableOpen },
					{ type: 'table', open: tableOpen },
					{ type: 'reset' },
					...(guess === null ? [{ type: 'check' }] : []),
				];
				for (const action of actions) surfaces.push(zSay.announcementFor(state, step(state, action), action) ?? '');
				assert.equal(zSay.verdictLine(state), null);
				assert.equal(zSay.shareLine(state), null);
				assert.equal(zSay.chalkNote(state), null);
				for (const text of surfaces) {
					for (const word of FORBIDDEN) assert.ok(!text.toLowerCase().includes(word.toLowerCase()), `before Check at index ${index}: "${text}" says "${word}"`);
				}
				for (const id of ['eleven-150', 'standard-075']) assert.throws(() => step(state, { type: 'preset', id }), /isn't offered yet/);
			}
		}
	}
	assert.equal(preCommitStates, 49 * 4 * 2);

	// Every reachable state: no ASCII hyphen before a digit, and every readout and verdict ends with a period.
	for (const guess of ['first', 'second', 'same']) {
		for (const presetId of ['nine-140', 'eleven-150', 'standard-075']) {
			const onPreset = step(checkedOn(guess), { type: 'preset', id: presetId });
			const limit = zModel.maxIndex(Z_PRESETS[presetId]);
			for (let index = -limit; index <= limit; index += 1) {
				const state = shaded(at(onPreset, index));
				const lines = [...zSay.readoutLines(state), zSay.verdictLine(state)];
				assert.equal(lines.length, 4);
				for (const text of [...lines.flatMap(pair), ...zSay.tableRows(state).flat(), zSay.sliderFormat(Z_PRESETS[presetId], toNumber(zModel.valueAt(Z_PRESETS[presetId], index)))]) {
					assert.ok(!/-\d/.test(text), `"${text}" has an ASCII hyphen before a digit`);
				}
				for (const text of lines.flatMap(pair)) assert.ok(text.endsWith('.'), `"${text}" ends without a period`);
			}
		}
	}

	// The late slider commit goes through the shared guard: a preset pressed since the key press keeps it silent, and a
	// fresh key press after the preset speaks again. ZBoard calls moved on a slider change, interrupt on every other action.
	{
		const guard = createSliderGuard();
		guard.moved('value');
		assert.equal(guard.take('value', true), true, 'commit with no preset since: announces');
		guard.moved('value');
		guard.interrupt();
		assert.equal(guard.take('value', true), false, 'preset pressed between key press and commit: silent');
		guard.moved('value');
		guard.interrupt();
		guard.moved('value');
		assert.equal(guard.take('value', true), true, 'preset, then a new key press, then commit: announces');
	}
}

// File scans: color budget, the one gate, the shared slider guard, the hook-less dispatcher and forced colors.
{
	const dir = 'src/components/react/normalDistribution';
	const zBoard = readText(`${dir}/ZBoard.tsx`);
	const count = (source, token) => source.split(token).length - 1;
	for (const color of ['mu', 'sigma', 'attention']) assert.equal(count(zBoard, `plotColors.${color}`), 2, `ZBoard.tsx uses plotColors.${color} twice`);
	assert.ok(!/#[0-9a-fA-F]{3,8}\b/.test(zBoard) && !zBoard.includes('Theme.'), 'ZBoard.tsx has no hex colors and no Mafs Theme');
	assert.ok(zBoard.includes('aria-hidden="true"') && !zBoard.includes('handleLabels'), 'the chart is aria-hidden and its handle stays out of the tab order');
	assert.ok(zBoard.includes('useCommittedSlider') && /const send = useCallback\(\s*\(action: ZAction\) => \{\s*sliderGuard\.interrupt\(\);/.test(zBoard), 'every non-slider action interrupts the shared slider guard first');
	for (const file of ['ZBoard.tsx', 'ZTable.tsx', 'describe.ts']) {
		assert.ok(!readText(`${dir}/${file}`).includes('.checked'), `${file} reads revealed(state), never .checked`);
	}
	const dispatcher = readText('src/components/react/NormalDistribution.tsx').split('export default function NormalDistribution')[1];
	assert.ok(dispatcher && !/\buse[A-Z]\w*\(/.test(dispatcher), 'the default export holds no hooks');
	const css = readText('src/styles/components.css');
	const forcedStart = css.indexOf('@media (forced-colors: active) {');
	assert.ok(forcedStart >= 0, 'components.css has a forced-colors block');
	const forcedEnd = css.indexOf('\n}\n', forcedStart);
	assert.ok(forcedEnd > forcedStart, 'the first forced-colors block closes with a column-0 brace');
	const forced = css.slice(forcedStart, forcedEnd);
	const block = forced.match(/\.ms-normal-z\s*\{([^}]*)\}/);
	assert.ok(block, 'components.css maps .ms-normal-z in forced colors');
	const declarations = ['--ms-board-ink: CanvasText', '--ms-board-ink-muted: GrayText', '--ms-attention: Highlight', '--ms-board: Canvas', '--ms-board-grid: GrayText', '--ms-board-axis: CanvasText', '--ms-mu: CanvasText', '--ms-sigma: CanvasText'];
	for (const declaration of declarations) assert.ok(block[1].includes(`${declaration};`), `the .ms-normal-z forced-colors block sets ${declaration}`);
}

// The bell's tray sliders go through the shared guard too: a commit still pending when Reset or a handle drag comes
// stays silent, so the live region never ends on a mean or spread the board no longer shows.
{
	const { createSliderGuard } = await import('../src/components/react/guided/sliderGuard.ts');
	const guard = createSliderGuard();
	guard.moved('mu');
	guard.interrupt();
	assert.equal(guard.take('mu', true), false, 'End on Mean, then Reset before the commit: the commit is silent');
	guard.moved('mu');
	guard.moved('sigma');
	assert.equal(guard.take('mu', true), false, 'Mean then Spread: the Mean commit is silent');
	assert.equal(guard.take('sigma', true), true, 'Mean then Spread: the Spread commit speaks');
	guard.moved('mu');
	assert.equal(guard.take('mu', false), false, 'a commit for a value the board no longer holds is silent');
	const bellBoard = readText('src/components/react/NormalDistribution.tsx').split('function BellBoard')[1].split('export default function')[0];
	assert.ok(bellBoard.includes('useCommittedSlider<BellSlider>()'), 'the bell holds one shared slider guard');
	assert.ok(/const handleReset = useCallback\(\(\) => \{\s*sliderGuard\.interrupt\(\);/.test(bellBoard), 'Reset interrupts the guard first');
	for (const handler of ['handleMuMove', 'handleSigmaMove']) {
		assert.ok(new RegExp(`const ${handler} = useCallback\\(\\s*\\(\\[x\\]: vec\\.Vector2\\) => \\{\\s*sliderGuard\\.interrupt\\(\\);`).test(bellBoard), `${handler} interrupts the guard first`);
	}
	assert.ok(!/onValueCommitted=\{\(value\) => announce\(/.test(bellBoard), 'no tray slider announces without the guard');
	assert.equal((bellBoard.match(/onValueCommitted=\{\(value\) => commitSlide\("(mu|sigma)", value\)\}/g) ?? []).length, 2, 'both tray sliders commit through commitSlide');
}

// ---- FunctionCurve: exact catalog, rulers and the hill model (decision 0020) ----
{
	const fcFunctions = await import('../src/components/react/functionCurve/functions.ts');
	const fcModel = await import('../src/components/react/functionCurve/model.ts');
	const fcHill = await import('../src/components/react/functionCurve/hill.ts');
	const F = fraction;
	const { CATALOG } = fcFunctions;
	const fcText = fcModel.numberText;

	// Every number is written in full: decimalText with 9 places, digits from integer long division, a real minus sign,
	// whole numbers without a point, and a loud failure on a value that never terminates.
	assert.equal(fcModel.CURVE_DECIMAL_PLACES, 9);
	assert.equal(fcText(F(9, 16)), '0.5625');
	assert.equal(fcText(F(2001, 1000)), '2.001');
	assert.equal(fcText(F(2001, 1000000)), '0.002001');
	assert.equal(fcText(F(-6754501, 1000000000)), '−0.006754501');
	assert.equal(fcText(F(3, 1)), '3');
	assert.equal(fcText(F(-1, 1)), '−1');
	assert.equal(fcText(F(0, 1)), '0');
	assert.equal(fcText(F(3381754501, 1000000000)), '3.381754501');
	assert.throws(() => fcText(F(1, 3)), (error) => error.message === 'boardText.decimalText: 1/3 has no exact decimal within 9 places');
	assert.deepEqual(fcModel.spokenNumber(F(-3, 4)), { visible: '−0.75', spoken: 'minus 0.75' });
	assert.deepEqual(fcModel.spokenNumber(F(5, 2)), { visible: '2.5', spoken: '2.5' });

	// The catalog: names, corners exactly at ReLU's and |x|'s 0, and loud failures for a broken curve.
	assert.deepEqual(
		Object.values(CATALOG).map((f) => [f.id, f.variable, f.name.visible, f.name.spoken]),
		[
			['square', 'x', 'y = x²', 'y equals x squared'],
			['cube', 'x', 'y = x³', 'y equals x cubed'],
			['loss', 'w', 'L(w) = (w − 3)²', 'L of w equals w minus 3, squared'],
			['relu', 'x', 'ReLU', 'relu'],
			['abs', 'x', '|x|', 'the absolute value of x'],
		],
	);
	assert.deepEqual(fcFunctions.slopeAt(CATALOG.relu, F(0, 1)), { kind: 'corner', left: F(0, 1), right: F(1, 1) });
	assert.deepEqual(fcFunctions.slopeAt(CATALOG.abs, F(0, 1)), { kind: 'corner', left: F(-1, 1), right: F(1, 1) });
	assert.deepEqual(fcFunctions.evaluate(CATALOG.loss, F(0, 1)), F(9, 1));
	{
		const piece = (from, to, ...coefficients) => ({ from, to, coefficients: coefficients.map((value) => F(value, 1)) });
		const broken = (pieces) => ({ id: 'relu', name: { visible: 'b', spoken: 'b' }, variable: 'x', pieces });
		assert.throws(() => fcFunctions.validateFunction(broken([piece(null, F(0, 1), 0), piece(F(0, 1), null, 1, 1)]), [F(0, 1)]), /functions: relu jumps at 0/);
		assert.throws(() => fcFunctions.validateFunction(broken([piece(null, F(0, 1), 0), piece(F(1, 1), null, 0, 1)]), [F(0, 1)]), /functions: relu has a gap after piece 0/);
		assert.throws(() => fcFunctions.validateFunction(broken([piece(null, F(0, 1), 0), piece(F(0, 1), null, 0, 1)]), []), /relu has corners at \[0\], expected \[\]/);
		assert.throws(() => fcFunctions.validateFunction(broken([piece(F(0, 1), null, 0, 1)]), []), /must have open ends on both sides/);
		// Two pieces that meet smoothly are no corner: x² written as two halves.
		fcFunctions.validateFunction(broken([piece(null, F(0, 1), 0, 0, 1), piece(F(0, 1), null, 0, 0, 1)]), []);
	}

	// The grids: x in half steps over each curve's range, h on the 12-value ladder (never 0).
	const fcGrid = { square: [-4, 4], cube: [-3, 3], loss: [0, 12], relu: [-4, 4], abs: [-4, 4] };
	const fcLadder = [[-1, 1], [-1, 2], [-1, 4], [-1, 10], [-1, 100], [-1, 1000], [1, 1000], [1, 100], [1, 10], [1, 4], [1, 2], [1, 1]].map(([n, d]) => F(n, d));
	const fcPoints = (curve) => {
		const [low, high] = fcGrid[curve];
		return Array.from({ length: high - low + 1 }, (_, index) => low + index);
	};
	assert.throws(() => fcModel.ruler(CATALOG.square, F(1, 1), F(0, 1)), (error) => error.message === 'model.ruler: h = 0 on square at x = 1 has no slope');

	// Every other grid point is exact: the only corners on the grids are ReLU's and |x|'s at 0.
	for (const curve of Object.keys(fcGrid)) {
		for (const xIndex of fcPoints(curve)) {
			const kind = fcFunctions.slopeAt(CATALOG[curve], F(xIndex, 2)).kind;
			assert.equal(kind, (curve === 'relu' || curve === 'abs') && xIndex === 0 ? 'corner' : 'exact', `${curve} at ${xIndex / 2}`);
		}
	}

	// The sweep: every curve, every x on its grid, every h. Nothing throws (add, subtract, multiply, divide, compare), and
	// the end, rise and slope print exactly as an independent BigInt reference in units of 10⁻⁹ writes them.
	{
		const SCALE = 10n ** 9n;
		const referenceValue = (coefficients, thousandths) => coefficients.reduce((sum, coefficient, power) => sum + (BigInt(coefficient) * BigInt(thousandths) ** BigInt(power) * SCALE) / 1000n ** BigInt(power), 0n);
		const integerCoefficients = { square: [0, 0, 1], cube: [0, 0, 0, 1], loss: [9, -6, 1], relu: null, abs: null };
		const referenceAt = (curve, thousandths) => {
			if (curve === 'relu') return thousandths <= 0 ? 0n : (BigInt(thousandths) * SCALE) / 1000n;
			if (curve === 'abs') return (BigInt(Math.abs(thousandths)) * SCALE) / 1000n;
			return referenceValue(integerCoefficients[curve], thousandths);
		};
		const scaledText = (scaled) => {
			const sign = scaled < 0n ? '−' : '';
			const magnitude = scaled < 0n ? -scaled : scaled;
			const digits = (magnitude % SCALE).toString().padStart(9, '0').replace(/0+$/, '');
			return `${sign}${magnitude / SCALE}${digits ? `.${digits}` : ''}`;
		};
		const hThousandths = [-1000, -500, -250, -100, -10, -1, 1, 10, 100, 250, 500, 1000];
		let rulers = 0;
		const matches = { square: 0, cube: 0, loss: 0, relu: 0, abs: 0 };
		for (const curve of Object.keys(fcGrid)) {
			const f = CATALOG[curve];
			for (const xIndex of fcPoints(curve)) {
				const a = F(xIndex, 2);
				fcLadder.forEach((h, hIndex) => {
					const r = fcModel.ruler(f, a, h);
					const start = xIndex * 500;
					const end = start + hThousandths[hIndex];
					const rise = referenceAt(curve, end) - referenceAt(curve, start);
					assert.equal((rise * 1000n) % BigInt(hThousandths[hIndex]), 0n, `${curve} slope at ${xIndex / 2}, h ${hThousandths[hIndex] / 1000} terminates within 9 places`);
					const where = `${curve} at ${xIndex / 2}, h = ${fcText(h)}`;
					assert.equal(fcText(r.end.x), scaledText(BigInt(end) * 10n ** 6n), where);
					assert.equal(fcText(r.end.y), scaledText(referenceAt(curve, end)), where);
					assert.equal(fcText(r.rise), scaledText(rise), where);
					assert.equal(fcText(r.slope), scaledText((rise * 1000n) / BigInt(hThousandths[hIndex])), where);
					const result = fcModel.miss(f, a, h);
					if (result?.kind === 'matches') matches[curve] += 1;
					rulers += 1;
				});
			}
		}
		assert.equal(rulers, 12 * (9 + 7 + 13 + 9 + 9));
		// Every ruler that stays on one straight piece matches the tangent: 94 on ReLU and 94 on |x|, none on a smooth curve.
		assert.deepEqual(matches, { square: 0, cube: 0, loss: 0, relu: 94, abs: 94 });
	}
	// The widest cells: S-curve at x = −1.5, h = −0.001.
	{
		const widest = fcModel.ruler(CATALOG.cube, F(-3, 2), F(-1, 1000));
		assert.equal(fcText(widest.rise), '−0.006754501');
		assert.equal(fcText(widest.slope), '6.754501');
		assert.equal(fcText(widest.end.y), '−3.381754501');
		assert.equal(fcText(fcModel.ruler(CATALOG.square, F(1, 1), F(1, 1000)).rise), '0.002001');
	}

	// Identities over the whole ladder: on x² the slope is 2a + h and the miss is |h|, above for h > 0; on Loss the slope
	// is 2(a − 3) + h; on x³ it is 3a² + 3ah + h².
	for (const h of fcLadder) {
		for (const xIndex of fcPoints('square')) {
			const a = F(xIndex, 2);
			assert.deepEqual(fcModel.ruler(CATALOG.square, a, h).slope, addFractions(multiplyFractions(F(2, 1), a), h));
			const result = fcModel.miss(CATALOG.square, a, h);
			assert.deepEqual(result, { kind: h.numerator > 0 ? 'above' : 'below', size: absoluteFraction(h) });
		}
		for (const xIndex of fcPoints('loss')) {
			const a = F(xIndex, 2);
			assert.deepEqual(fcModel.ruler(CATALOG.loss, a, h).slope, addFractions(multiplyFractions(F(2, 1), subtractFractions(a, F(3, 1))), h));
		}
		for (const xIndex of fcPoints('cube')) {
			const a = F(xIndex, 2);
			const expected = addFractions(addFractions(multiplyFractions(F(3, 1), multiplyFractions(a, a)), multiplyFractions(F(3, 1), multiplyFractions(a, h))), multiplyFractions(h, h));
			assert.deepEqual(fcModel.ruler(CATALOG.cube, a, h).slope, expected);
		}
	}
	// No tangent at a corner, so no miss there.
	assert.equal(fcModel.miss(CATALOG.relu, F(0, 1), F(1, 2)), null);
	assert.equal(fcModel.miss(CATALOG.abs, F(0, 1), F(-1, 4)), null);

	// Lines through the corner: all 14 (preset, s) pairs.
	{
		const verdicts = (curve, slopes) => slopes.map(([n, d]) => fcModel.cornerLine(CATALOG[curve], F(n, d)));
		assert.deepEqual(verdicts('relu', [[-1, 2], [0, 1], [1, 4], [1, 2], [3, 4], [1, 1], [3, 2]]), ['above-left', 'under', 'under', 'under', 'under', 'under', 'above-right']);
		assert.deepEqual(verdicts('abs', [[-3, 2], [-1, 1], [-1, 2], [0, 1], [1, 2], [1, 1], [3, 2]]), ['above-left', 'under', 'under', 'under', 'under', 'under', 'above-right']);
		assert.throws(() => fcModel.cornerLine(CATALOG.square, F(1, 2)), /square is not two straight pieces meeting at a corner/);
	}

	// offBoard is strict: a point on the edge is on the board.
	{
		const view = { x: [F(-5, 2), F(5, 2)], y: [F(-1, 2), F(9, 2)] };
		assert.equal(fcModel.offBoard(view, { x: F(-5, 2), y: F(0, 1) }), false);
		assert.equal(fcModel.offBoard(view, { x: F(5, 2), y: F(5, 2) }), false);
		assert.equal(fcModel.offBoard(view, { x: F(-5, 2), y: F(25, 4) }), true);
		assert.equal(fcModel.offBoard(view, { x: F(-3, 1), y: F(0, 1) }), true);
	}

	// Slice mode's model: the hill 8 − x² − 2y², its slices, partial slopes and contours.
	{
		const point = (x, y) => ({ x: F(x[0], x[1]), y: F(y[0], y[1]) });
		const pinned = [
			[point([1, 1], [1, 1]), F(5, 1), [F(-2, 1), F(-4, 1)]],
			[point([0, 1], [0, 1]), F(8, 1), [F(0, 1), F(0, 1)]],
			[point([2, 1], [0, 1]), F(4, 1), [F(-4, 1), F(0, 1)]],
			[point([-1, 1], [1, 2]), F(13, 2), [F(2, 1), F(-2, 1)]],
		];
		for (const [where, height, [east, north]] of pinned) {
			assert.deepEqual(fcHill.hillHeight(where), height);
			assert.deepEqual(fcHill.partials(where), { east, north });
			// A slice through the point has the same height there, and its slope is the partial.
			assert.deepEqual(fcFunctions.evaluate(fcHill.sliceOf(where, 'east'), where.x), height);
			assert.deepEqual(fcFunctions.evaluate(fcHill.sliceOf(where, 'north'), where.y), height);
			assert.deepEqual(fcFunctions.slopeAt(fcHill.sliceOf(where, 'east'), where.x), { kind: 'exact', value: east });
			assert.deepEqual(fcFunctions.slopeAt(fcHill.sliceOf(where, 'north'), where.y), { kind: 'exact', value: north });
		}
		const one = point([1, 1], [1, 1]);
		assert.equal(fcText(fcModel.ruler(fcHill.sliceOf(one, 'east'), one.x, F(1, 10)).slope), '−2.1');
		assert.equal(fcText(fcModel.ruler(fcHill.sliceOf(one, 'north'), one.y, F(1, 10)).slope), '−4.2');
		const contours = fcHill.contourLevels([7, 5, 3, 1].map((c) => F(c, 1)));
		contours.forEach((contour, index) => {
			const room = [1, 3, 5, 7][index];
			assert.ok(contour.semiAxisX > 0 && contour.semiAxisY > 0, `contour ${index} has positive semi-axes`);
			assert.ok(Math.abs(contour.semiAxisX ** 2 - room) < 1e-12 && Math.abs(2 * contour.semiAxisY ** 2 - room) < 1e-12, `contour ${index} is x² + 2y² = ${room}`);
		});
		assert.equal(contours[0].semiAxisX, 1);
		assert.throws(() => fcHill.contourLevels([F(8, 1)]), /height 8 is at or above the peak 8/);
	}
}

// ---- FunctionCurve: setups, state and every sentence (decision 0020) ----
{
	const F = fraction;
	const fcModel = await import('../src/components/react/functionCurve/model.ts');
	const { CATALOG } = await import('../src/components/react/functionCurve/functions.ts');
	const fcSetups = await import('../src/components/react/functionCurve/setups.ts');
	const fcState = await import('../src/components/react/functionCurve/state.ts');
	const fcSay = await import('../src/components/react/functionCurve/describe.ts');
	const fcMarks = await import('../src/components/react/functionCurve/marks.ts');
	const fcLayout = await import('../src/components/react/functionCurve/labelLayout.ts');
	const { reducer: fcReduce, initialState: fcInitial } = fcState;
	const fcText = fcModel.numberText;
	const R2T = 'ruler-to-tangent';
	const fcRun = (setupId, ...actions) => actions.reduce(fcReduce, fcInitial(setupId));
	/** A state after Check, with the given fields; every combination used here is one the reducer can reach. */
	const fcAfter = (setupId, patch) => ({ ...fcInitial(setupId), checked: true, ...patch });
	const hAt = (n, d) => fcSetups.H_LADDER.findIndex((h) => compareFractions(h, F(n, d)) === 0);
	const visible = (lines) => lines.map((entry) => entry.visible);
	const PASS_R2T = [{ type: 'guess', index: 8 }, { type: 'check' }];

	// The grids, pinned.
	assert.deepEqual(fcSetups.H_LADDER.map(fcText), ['−1', '−0.5', '−0.25', '−0.1', '−0.01', '−0.001', '0.001', '0.01', '0.1', '0.25', '0.5', '1']);
	assert.deepEqual(fcSetups.PRE_CHECK_H_INDICES.map((index) => fcText(fcSetups.H_LADDER[index])), ['−1', '−0.5', '−0.25', '0.25', '0.5', '1']);
	assert.equal(fcText(fcSetups.H_LADDER[fcSetups.OPENING_H_INDEX]), '1');
	// The guess is index × GUESS_STEP, a quarter: 0 to 4 over indices 0 to 16, and the answer index 8 is 2.
	assert.deepEqual(fcSetups.GUESS_STEP, F(1, 4));
	assert.deepEqual(Array.from({ length: 17 }, (_, index) => fcText(fcSetups.guessValue(index))), ['0', '0.25', '0.5', '0.75', '1', '1.25', '1.5', '1.75', '2', '2.25', '2.5', '2.75', '3', '3.25', '3.5', '3.75', '4']);
	assert.deepEqual(fcSetups.guessValue(fcSetups.SETUPS[R2T].guess.answerIndex), F(2, 1));
	assert.deepEqual(fcSetups.LINE_SLOPES.hinge.map(fcText), ['−0.5', '0', '0.25', '0.5', '0.75', '1', '1.5']);
	assert.deepEqual(fcSetups.LINE_SLOPES.v.map(fcText), ['−1.5', '−1', '−0.5', '0', '0.5', '1', '1.5']);
	assert.deepEqual(
		Object.values(fcSetups.PRESETS).map((preset) => [preset.id, preset.label.visible, preset.curve, preset.xIndex]),
		[
			['bowl', 'Bowl: x² at 1', 'square', 2],
			['s-curve', 'S-curve: x³ at 1', 'cube', 2],
			['loss', 'Loss: (w − 3)² at 0', 'loss', 0],
			['hinge', 'Hinge: ReLU at 0', 'relu', 0],
			['v', 'V: |x| at 0', 'abs', 0],
			['smooth', 'Smooth: x² at 0', 'square', 0],
		],
	);
	assert.deepEqual(fcSetups.SETUPS[R2T].presets, ['bowl', 's-curve', 'loss']);
	assert.deepEqual(fcSetups.SETUPS.corner.presets, ['hinge', 'v', 'smooth']);
	assert.deepEqual(
		Object.entries(fcSetups.CURVE_VIEWS).map(([id, view]) => [id, view.equalScale, view.xIndexRange, view.strip.y]),
		[
			['square', true, [-4, 4], [-5, 5]],
			['relu', true, [-4, 4], [-1.5, 1.5]],
			['abs', true, [-4, 4], [-1.5, 1.5]],
			['cube', false, [-3, 3], [-1, 13]],
			['loss', false, [0, 12], [-7.5, 7.5]],
		],
	);

	// validateSetup throws, naming the setup, for each broken rule.
	{
		const setup = fcSetups.SETUPS[R2T];
		const views = fcSetups.CURVE_VIEWS;
		const fails = (patch, grids, pattern) => assert.throws(() => fcSetups.validateSetup({ ...setup, ...patch }, grids), pattern);
		fails({}, { ladder: [...fcSetups.H_LADDER, F(0, 1)] }, /setup "ruler-to-tangent": the h ladder holds 0/);
		fails({}, { ladder: [...fcSetups.H_LADDER, F(1, 3)] }, /the h ladder holds 0\.333\d*, which has no exact decimal/);
		fails({}, { preCheck: [0, 3] }, /the pre-Check ladder holds -0\.1, shorter than 0\.25/);
		fails({}, { views: { ...views, square: { ...views.square, view: { x: views.square.view.x, y: [F(-1, 2), F(5, 1)] } } } }, /preset "bowl" has an equal-scale view that isn't square/);
		fails({}, { views: { ...views, cube: { ...views.cube, xIndexRange: [-1, 1] } } }, /preset "s-curve" puts the point outside its range/);
		fails({}, { views: { ...views, cube: { ...views.cube, view: { x: views.cube.view.x, y: [F(-1, 1), F(1, 1)] } } } }, /preset "s-curve" can put the point off the board, at -1\.5/);
		fails({ guess: { ...setup.guess, openingIndex: 8 } }, {}, /the opening guess is the answer/);
		fails({ presets: ['bowl', 's-curve', 'loss', 'hinge', 'v'] }, {}, /has 5 presets, more than 4/);
		fails({ openingPreset: 'hinge' }, {}, /opens on preset "hinge", which it doesn't offer/);
		assert.throws(() => fcSetups.getSetup('slice'), (error) => error.message === 'FunctionCurve: unknown setup "slice"');
	}

	// Registry: the h note agrees with notation.mjs's run, and the curve names share the registry's words.
	{
		const { NOTATION } = await import('../src/data/notation.mjs');
		const entry = (key) => NOTATION.find((item) => item.key === key);
		assert.equal(entry('run').tex, 'h');
		assert.match(entry('run').meaning, /never 0/);
		assert.ok(fcSay.hNote(fcInitial(R2T)).visible.startsWith('h = 0 is left out'));
		assert.match(entry('absolute-value').say, /absolute value/);
		assert.equal(entry('absolute-value').tex, '|c|');
		assert.ok(CATALOG.abs.name.visible.startsWith('|') && CATALOG.abs.name.visible.endsWith('|') && CATALOG.abs.name.spoken.includes('absolute value'));
		assert.match(entry('relu').say, /relu/);
		assert.equal(CATALOG.relu.name.spoken, 'relu');
	}

	// ---- ruler-to-tangent: the opening and everything before Check ----
	const opening = fcInitial(R2T);
	assert.deepEqual(fcSay.statusLine(opening), {
		visible: 'Find the slope exactly at x = 1: try rulers on both sides, set your guess, then press Check.',
		spoken: 'Find the slope exactly at x equals 1: try rulers on both sides, set your guess, then press Check.',
	});
	assert.deepEqual(fcSay.boardLabel(opening), {
		visible: 'The curve y = x² with a ruler from x = 1. Choose the ruler with the Ruler length h slider, set Your slope at x = 1, then press Check.',
		spoken: 'The curve y equals x squared with a ruler from x equals 1. Choose the ruler with the Ruler length h slider, set Your slope at x equals 1, then press Check.',
	});
	assert.deepEqual(fcSay.hNote(opening), {
		visible: 'h = 0 is left out: rise 0 over run 0 has no value. Shorter rulers appear after Check.',
		spoken: 'h equals 0 is left out: rise 0 over run 0 has no value. Shorter rulers appear after Check.',
	});
	assert.equal(fcSay.hNote(fcRun(R2T, ...PASS_R2T)).visible, 'h = 0 is left out: rise 0 over run 0 has no value.');
	assert.deepEqual(visible(fcSay.readoutLines(opening)), ['You sit 1 square across, 1 square up.', 'A pencil to 2 across climbs 3 squares in 1: 3 up for every 1 across.']);
	assert.equal(fcSay.guessLabel(opening), 'Your slope at x = 1');
	assert.equal(fcSay.pointLabel(opening), 'Point x');
	assert.equal(fcSay.pointLabel(fcAfter(R2T, { preset: 'loss', xIndex: 0, stage: 'ruler' })), 'Point w');
	assert.deepEqual(fcSay.CONTROL_LABELS, {
		h: 'Ruler length h',
		lineSlope: 'Line slope s',
		showAs: 'Show as',
		check: 'Check',
		showAnswer: 'Show the answer',
		lines: 'Lines under the corner',
		presets: 'Curve presets',
		presetsCaption: 'Curves',
	});
	assert.deepEqual(fcSay.STAGE_LABELS, { slide: 'Slide', ruler: 'Ruler', tangent: 'Tangent', 'slope-curve': 'Slope curve' });
	assert.equal(fcSay.chalkNote(opening), null);
	assert.deepEqual(fcSay.presetsFor(opening), []);
	const allowedStages = (state) => ['slide', 'ruler', 'tangent', 'slope-curve'].filter((stage) => fcState.stageAllowed(state, stage));
	assert.deepEqual(allowedStages(opening), ['slide', 'ruler']);
	assert.deepEqual(allowedStages(fcInitial('corner')), ['ruler']);
	assert.deepEqual(allowedStages(fcRun(R2T, ...PASS_R2T)), ['slide', 'ruler', 'tangent', 'slope-curve']);
	assert.deepEqual(allowedStages(fcAfter(R2T, { preset: 's-curve', stage: 'ruler' })), ['ruler', 'tangent', 'slope-curve']);
	assert.deepEqual(allowedStages(fcAfter(R2T, { xIndex: 1, stage: 'ruler' })), ['ruler', 'tangent', 'slope-curve']);
	assert.deepEqual(allowedStages(fcAfter(R2T, { xIndex: 5, stage: 'ruler' })), ['ruler', 'tangent', 'slope-curve']);
	assert.deepEqual(allowedStages(fcAfter(R2T, { xIndex: 4, stage: 'ruler' })), ['slide', 'ruler', 'tangent', 'slope-curve']);

	// The six rulers before Check, at x = 1, in the Ruler stage (line B), pinned word for word.
	{
		const pinned = [
			[[1, 1], 'Ruler to x = 2: rise 3 over run 1, slope 3.'],
			[[1, 2], 'Ruler to x = 1.5: rise 1.25 over run 0.5, slope 2.5.'],
			[[1, 4], 'Ruler to x = 1.25: rise 0.5625 over run 0.25, slope 2.25.'],
			[[-1, 4], 'Ruler to x = 0.75: rise −0.4375 over run −0.25, slope 1.75.'],
			[[-1, 2], 'Ruler to x = 0.5: rise −0.75 over run −0.5, slope 1.5.'],
			[[-1, 1], 'Ruler to x = 0: rise −1 over run −1, slope 1.'],
		];
		for (const [[n, d], text] of pinned) {
			const state = { ...opening, stage: 'ruler', hIndex: hAt(n, d) };
			assert.deepEqual(visible(fcSay.readoutLines(state)), ['Point: x = 1, y = 1.', text]);
		}
		assert.deepEqual(fcSay.rulerLine({ ...opening, stage: 'ruler', hIndex: hAt(-1, 2) }), {
			visible: 'Ruler to x = 0.5: rise −0.75 over run −0.5, slope 1.5.',
			spoken: 'Ruler to x equals 0.5: rise minus 0.75 over run minus 0.5, slope 1.5.',
		});
		const shorter = [
			[[1, 10], 'Ruler to x = 1.1: rise 0.21 over run 0.1, slope 2.1.'],
			[[1, 100], 'Ruler to x = 1.01: rise 0.0201 over run 0.01, slope 2.01.'],
			[[1, 1000], 'Ruler to x = 1.001: rise 0.002001 over run 0.001, slope 2.001.'],
			[[-1, 10], 'Ruler to x = 0.9: rise −0.19 over run −0.1, slope 1.9.'],
			[[-1, 100], 'Ruler to x = 0.99: rise −0.0199 over run −0.01, slope 1.99.'],
			[[-1, 1000], 'Ruler to x = 0.999: rise −0.001999 over run −0.001, slope 1.999.'],
		];
		for (const [[n, d], text] of shorter) assert.equal(fcSay.rulerLine(fcAfter(R2T, { stage: 'ruler', hIndex: hAt(n, d) })).visible, text);
	}
	// The Slide stage at x = 1.
	{
		const slide = (n, d) => fcSay.rulerLine({ ...opening, hIndex: hAt(n, d) }).visible;
		assert.equal(slide(1, 2), 'A pencil to 1.5 across climbs 1.25 squares in 0.5: 2.5 up for every 1 across.');
		assert.equal(slide(-1, 2), 'A pencil back to 0.5 across drops 0.75 squares in 0.5: 1.5 up for every 1 across.');
		assert.equal(slide(-1, 1), 'A pencil back to 0 across drops 1 square in 1: 1 up for every 1 across.');
		assert.equal(fcSay.pointLine(fcAfter(R2T, { xIndex: 3 })).visible, 'You sit 1.5 squares across, 2.25 squares up.');
	}
	// The Slide template over its whole value set: x from 1 to 2, every ruler. Every pencil there slopes up, and a
	// unit is singular only when the value is exactly 1.
	{
		const unit = (value) => (value.numerator === value.denominator ? 'square' : 'squares');
		for (let xIndex = 2; xIndex <= 4; xIndex += 1) {
			fcSetups.H_LADDER.forEach((h, hIndex) => {
				const state = fcAfter(R2T, { xIndex, hIndex, stage: 'slide' });
				const r = fcModel.ruler(CATALOG.square, F(xIndex, 2), h);
				assert.equal(r.slope.numerator > 0, true, `the pencil at ${xIndex / 2}, h ${fcText(h)} slopes up`);
				const a = F(xIndex, 2);
				const y = r.start.y;
				const lineA = `You sit ${fcText(a)} ${unit(a)} across, ${fcText(y)} ${unit(y)} up.`;
				const rise = absoluteFraction(r.rise);
				const lineB = h.numerator > 0
					? `A pencil to ${fcText(r.end.x)} across climbs ${fcText(rise)} ${unit(rise)} in ${fcText(h)}: ${fcText(r.slope)} up for every 1 across.`
					: `A pencil back to ${fcText(r.end.x)} across drops ${fcText(rise)} ${unit(rise)} in ${fcText(absoluteFraction(h))}: ${fcText(r.slope)} up for every 1 across.`;
				const lines = fcSay.readoutLines(state);
				assert.equal(lines[0].visible, lineA);
				assert.equal(lines[1].visible, lineB);
				for (const entry of lines) assert.equal(entry.visible, entry.spoken, 'Slide lines hold no symbol to speak differently');
			});
		}
	}

	// Line B over every (curve, x, h), visible and spoken.
	const fcPresetsByCurve = [[R2T, 'bowl'], [R2T, 's-curve'], [R2T, 'loss'], ['corner', 'hinge'], ['corner', 'v']];
	const xRange = (preset) => {
		const [low, high] = fcSetups.viewOf(preset).xIndexRange;
		return Array.from({ length: high - low + 1 }, (_, index) => low + index);
	};
	const speak = (value) => fcText(value).replace('−', 'minus ');
	for (const [setupId, preset] of fcPresetsByCurve) {
		const f = fcSetups.curveOf(preset);
		const v = f.variable;
		for (const xIndex of xRange(preset)) {
			fcSetups.H_LADDER.forEach((h, hIndex) => {
				const r = fcModel.ruler(f, F(xIndex, 2), h);
				assert.deepEqual(fcSay.rulerLine(fcAfter(setupId, { preset, xIndex, hIndex, stage: 'ruler' })), {
					visible: `Ruler to ${v} = ${fcText(r.end.x)}: rise ${fcText(r.rise)} over run ${fcText(h)}, slope ${fcText(r.slope)}.`,
					spoken: `Ruler to ${v} equals ${speak(r.end.x)}: rise ${speak(r.rise)} over run ${speak(h)}, slope ${speak(r.slope)}.`,
				});
			});
		}
	}

	// Edge sentences: exactly these ruler ends leave the board (strict: an end on the edge stays on it).
	{
		const expected = {
			bowl: ['-2,-1', '-2,-0.5', '-2,-0.25', '-1.5,-1', '1.5,1', '2,0.25', '2,0.5', '2,1'],
			's-curve': ['-1.5,-1', '-1.5,-0.5', '-1.5,-0.25', '-1.5,-0.1', '-1,-1', '1,1', '1.5,0.1', '1.5,0.25', '1.5,0.5', '1.5,1'],
			loss: ['0,-1', '0,-0.5', '0,-0.25', '0.5,-1', '5.5,1', '6,0.25', '6,0.5', '6,1'],
			hinge: ['-2,-1', '2,1'],
			v: ['-2,-1', '2,1'],
		};
		for (const [setupId, preset] of fcPresetsByCurve) {
			const found = [];
			for (const xIndex of xRange(preset)) {
				fcSetups.H_LADDER.forEach((h, hIndex) => {
					if (fcSay.edgeLine(fcAfter(setupId, { preset, xIndex, hIndex, stage: 'ruler' }))) found.push(`${xIndex / 2},${fcModel.numberText(h).replace('−', '-')}`);
				});
			}
			assert.deepEqual(found, expected[preset], preset);
		}
		// The 8 ends that land exactly on the view's edge have no edge sentence.
		for (const preset of ['hinge', 'v']) {
			for (const [xIndex, n, d] of [[-4, -1, 2], [-3, -1, 1], [3, 1, 1], [4, 1, 2]]) {
				assert.equal(fcSay.edgeLine(fcAfter('corner', { preset, xIndex, hIndex: hAt(n, d), stage: 'ruler' })), null, `${preset} at ${xIndex / 2}, h ${n}/${d}`);
			}
		}
		assert.deepEqual(fcSay.edgeLine(fcAfter(R2T, { xIndex: 4, hIndex: hAt(1, 1), stage: 'ruler' })), {
			visible: "The ruler's other end, (3, 9), is off the board.",
			spoken: "The ruler's other end, at x equals 3, y equals 9, is off the board.",
		});
		assert.deepEqual(fcSay.edgeLine(fcAfter(R2T, { preset: 'loss', xIndex: 0, hIndex: hAt(-1, 1), stage: 'tangent' })), {
			visible: "The ruler's other end, (−1, 16), is off the board.",
			spoken: "The ruler's other end, at w equals minus 1, loss 16, is off the board.",
		});
		assert.equal(fcSay.edgeLine(fcAfter(R2T, { xIndex: 3, hIndex: hAt(1, 1), stage: 'slide' })).visible, "The pencil's other end is off the paper.");
		// The edge sentence is the third line, after the point and the ruler.
		assert.equal(fcSay.readoutLines(fcAfter(R2T, { xIndex: 4, hIndex: hAt(1, 1), stage: 'tangent' }))[2].visible, "The ruler's other end, (3, 9), is off the board.");
	}

	// ---- Check, the verdicts and Show the answer ----
	{
		const evidence = 'Rulers to the right gave 3, 2.5 and 2.25; rulers to the left gave 1, 1.5 and 1.75. Both sides close in on 2.';
		const passed = fcRun(R2T, ...PASS_R2T);
		assert.deepEqual(fcSay.feedbackLine(passed), { visible: `Yes, 2. ${evidence}`, spoken: `Yes, 2. ${evidence}` });
		assert.equal(fcSay.statusLine(passed), null);
		assert.equal(fcSay.announcementFor(passed, { type: 'check' }), null, 'the verdict takes focus and is read there, not twice');
		// Pressing the preset in view changes nothing, so no effect speaks; the board says this line instead.
		const inView = fcState.activePresetOf(passed);
		assert.ok(inView !== null);
		assert.equal(fcState.reducer(passed, { type: 'preset', id: inView }), passed);
		assert.equal(fcSay.alreadyShowingLine('bowl'), 'Bowl: x squared at 1 is already showing.');
		// Every one of the 16 wrong guesses, its second miss, and the answer shown after two misses.
		for (let index = 0; index <= 16; index += 1) {
			if (index === 8) continue;
			const g = fcText(F(index, 4));
			const once = fcRun(R2T, { type: 'guess', index }, { type: 'check' });
			const text = `Not yet: ${g} is not where the rulers close in. Compare a ruler to the right with one to the left: the slope at x = 1 sits between them.`;
			assert.deepEqual(fcSay.feedbackLine(once), { visible: text, spoken: text.replace('x = 1', 'x equals 1') });
			const twice = fcReduce(once, { type: 'check' });
			assert.equal(fcSay.feedbackLine(twice).visible, `${text} You can now show the answer.`);
			// The miss is a hint, never the answer.
			for (const half of [fcSay.feedbackLine(twice).visible, fcSay.feedbackLine(twice).spoken]) {
				assert.ok(!/slope (at x = 1 )?(is )?2(?![.\d])/.test(half) && !/slope (at x equals 1 )?(is )?2(?![.\d])/.test(half) && !half.includes('close in on'), half);
			}
			const shown = fcReduce(twice, { type: 'show-answer' });
			assert.equal(shown.guessIndex, 8);
			assert.equal(shown.checked, true);
			assert.equal(fcSay.feedbackLine(shown).visible, `Here it is: 2. ${evidence}`);
		}
	}
	// corner: once mode, refused until a choice is made.
	{
		const openingCorner = fcInitial('corner');
		assert.deepEqual(fcSay.statusLine(openingCorner), {
			visible: 'Try rulers on both sides of x = 0, then choose One slope or Two different slopes and press Check.',
			spoken: 'Try rulers on both sides of x equals 0, then choose One slope or Two different slopes and press Check.',
		});
		assert.equal(
			fcSay.boardLabel(openingCorner).visible,
			'The ReLU curve with a ruler from x = 0. Try ruler lengths on both sides with the Ruler length h slider, choose One slope or Two different slopes, then press Check.',
		);
		assert.equal(fcSay.choiceLegend(openingCorner), 'Slope at x = 0');
		assert.deepEqual(fcSay.CHOICE_OPTIONS, [{ value: 'one', label: 'One slope' }, { value: 'two', label: 'Two different slopes' }]);
		assert.equal(fcSay.checkRefusal(openingCorner), 'Pick One slope or Two different slopes first.');
		assert.equal(fcSay.rulerLine({ ...openingCorner, hIndex: hAt(1, 4) }).visible, 'Ruler to x = 0.25: rise 0.25 over run 0.25, slope 1.');
		assert.equal(fcSay.rulerLine({ ...openingCorner, hIndex: hAt(-1, 4) }).visible, 'Ruler to x = −0.25: rise 0 over run −0.25, slope 0.');
		const refused = fcReduce(openingCorner, { type: 'check' });
		assert.equal(refused.refused, true);
		assert.equal(refused.checked, false);
		assert.equal(fcSay.announcementFor(refused, { type: 'check' }), 'Pick One slope or Two different slopes first.');
		// A repeat press changes nothing, so no effect speaks: FunctionCurve says the reason from the press itself, and only then.
		assert.equal(fcReduce(refused, { type: 'check' }), refused, 'a second refused Check returns the same state');
		const chosen = fcReduce(refused, { type: 'choice', choice: 'one' });
		assert.equal(chosen.refused, false);
		assert.equal(fcSay.checkRefusal(chosen), null);
		assert.equal(fcSay.announcementFor(chosen, { type: 'choice', choice: 'one' }), null);
		assert.deepEqual(fcSay.feedbackLine(fcReduce(chosen, { type: 'check' })), {
			visible: 'Not quite. Every ruler to the right gives 1 and every ruler to the left gives 0, however short, so there is no single slope at x = 0.',
			spoken: 'Not quite. Every ruler to the right gives 1 and every ruler to the left gives 0, however short, so there is no single slope at x equals 0.',
		});
		const yes = fcRun('corner', { type: 'choice', choice: 'two' }, { type: 'check' });
		assert.deepEqual(fcSay.feedbackLine(yes), {
			visible: 'Yes. Every ruler to the right gives 1 and every ruler to the left gives 0, however short. ReLU has no single slope at x = 0.',
			spoken: 'Yes. Every ruler to the right gives 1 and every ruler to the left gives 0, however short. Relu has no single slope at x equals 0.',
		});
		assert.equal(fcReduce(yes, { type: 'show-answer' }), yes, 'corner has no Show the answer');
		assert.equal(fcReduce(yes, { type: 'choice', choice: 'one' }), yes, 'the choice is gone after Check');
		// The verdict stays about ReLU after another preset.
		assert.equal(fcSay.feedbackLine(fcReduce(yes, { type: 'preset', id: 'v' })).visible, fcSay.feedbackLine(yes).visible);
	}

	// ---- After Check: line C, the slope curve and the presets ----
	const lineC = (setupId, preset, xIndex, hn, hd, stage = 'tangent') => fcSay.tangentLine(fcAfter(setupId, { preset, xIndex, hIndex: hAt(hn, hd), stage }));
	assert.deepEqual(lineC(R2T, 'bowl', 2, 1, 100), {
		visible: "Tangent at x = 1: slope 2. This ruler's slope, 2.01, is 0.01 above it.",
		spoken: "Tangent at x equals 1: slope 2. This ruler's slope, 2.01, is 0.01 above it.",
	});
	assert.equal(lineC(R2T, 'bowl', 2, -1, 100).visible, "Tangent at x = 1: slope 2. This ruler's slope, 1.99, is 0.01 below it.");
	assert.equal(lineC(R2T, 's-curve', 0, 1, 2).visible, "Tangent at x = 0: slope 0. This ruler's slope, 0.25, is 0.25 above it.");
	assert.equal(lineC(R2T, 's-curve', 0, -1, 2).visible, "Tangent at x = 0: slope 0. This ruler's slope, 0.25, is 0.25 above it.");
	assert.equal(lineC(R2T, 's-curve', 2, 1, 10).visible, "Tangent at x = 1: slope 3. This ruler's slope, 3.31, is 0.31 above it.");
	assert.equal(lineC(R2T, 's-curve', 2, 1, 100).visible, "Tangent at x = 1: slope 3. This ruler's slope, 3.0301, is 0.0301 above it.");
	assert.deepEqual(lineC(R2T, 'loss', 0, 1, 2), {
		visible: "Slope −6: a step to the right lowers the loss. This ruler's slope, −5.5, is 0.5 above it.",
		spoken: "Slope minus 6: a step to the right lowers the loss. This ruler's slope, minus 5.5, is 0.5 above it.",
	});
	assert.equal(lineC(R2T, 'loss', 8, 1, 2).visible, "Slope 2: a step to the right raises the loss. This ruler's slope, 2.5, is 0.5 above it.");
	assert.equal(lineC(R2T, 'loss', 6, -1, 4).visible, "Slope 0: the loss is flat here. This ruler's slope, −0.25, is 0.25 below it.");
	assert.deepEqual(visible(fcSay.readoutLines(fcAfter(R2T, { preset: 'loss', xIndex: 0, hIndex: hAt(1, 2), stage: 'ruler' }))), ['Loss at w = 0: 9.', 'Ruler to w = 0.5: rise −2.75 over run 0.5, slope −5.5.']);
	assert.deepEqual(
		fcSetups.H_LADDER.map((h) => fcText(fcModel.ruler(CATALOG.loss, F(0, 1), h).slope)),
		['−7', '−6.5', '−6.25', '−6.1', '−6.01', '−6.001', '−5.999', '−5.99', '−5.9', '−5.75', '−5.5', '−5'],
	);
	// The corner setup's line C in full.
	assert.equal(lineC('corner', 'hinge', 2, 1, 1).visible, "Tangent at x = 1: slope 1. This ruler's slope, 1, matches it.");
	assert.equal(lineC('corner', 'hinge', -2, 1, 1).visible, "Tangent at x = −1: slope 0. This ruler's slope, 0, matches it.");
	assert.deepEqual(lineC('corner', 'hinge', 0, 1, 1), {
		visible: 'No tangent at x = 0: rulers to the right give 1, rulers to the left give 0.',
		spoken: 'No tangent at x equals 0: rulers to the right give 1, rulers to the left give 0.',
	});
	assert.equal(lineC('corner', 'v', 0, -1, 2).visible, 'No tangent at x = 0: rulers to the right give 1, rulers to the left give −1.');
	assert.equal(lineC('corner', 'smooth', 0, 1, 4).visible, "Tangent at x = 0: slope 0. This ruler's slope, 0.25, is 0.25 above it.");
	assert.equal(lineC('corner', 'smooth', 0, -1, 4).visible, "Tangent at x = 0: slope 0. This ruler's slope, −0.25, is 0.25 below it.");
	// A ruler that crosses the corner reads its exact secant.
	assert.deepEqual(visible(fcSay.readoutLines(fcAfter('corner', { xIndex: 1, hIndex: hAt(-1, 1), stage: 'tangent' }))), [
		'Point: x = 0.5, y = 0.5.',
		'Ruler to x = −0.5: rise −0.5 over run −1, slope 0.5.',
		"Tangent at x = 0.5: slope 1. This ruler's slope, 0.5, is 0.5 below it.",
	]);
	// Line C over its full value set, on every (curve, x, h), against tangent slopes written out here from xIndex = 2a:
	// 2a on x², 3a² on x³, 2(a − 3) on Loss, the piece's slope on ReLU and |x|. The miss is |ruler slope − that slope|,
	// with the ruler's slope already checked against the BigInt reference above. 188 matches, all on ReLU and |x|.
	{
		const TANGENT_BY_PRESET = {
			bowl: (xIndex) => F(xIndex, 1),
			's-curve': (xIndex) => F(3 * xIndex * xIndex, 4),
			loss: (xIndex) => F(xIndex - 6, 1),
			hinge: (xIndex) => (xIndex === 0 ? null : F(xIndex > 0 ? 1 : 0, 1)),
			v: (xIndex) => (xIndex === 0 ? null : F(Math.sign(xIndex), 1)),
		};
		const CORNER_LEFT = { hinge: '0', v: '−1' };
		const matches = {};
		for (const [setupId, preset] of fcPresetsByCurve) {
			const f = fcSetups.curveOf(preset);
			for (const xIndex of xRange(preset)) {
				fcSetups.H_LADDER.forEach((h, hIndex) => {
					const a = F(xIndex, 2);
					const text = fcSay.tangentLine(fcAfter(setupId, { preset, xIndex, hIndex, stage: 'tangent' })).visible;
					const rulerSlope = fcModel.ruler(f, a, h).slope;
					const tangentSlope = TANGENT_BY_PRESET[preset](xIndex);
					const where = `${f.variable} = ${fcText(a)}`;
					const label = `${preset} at ${fcText(a)}, h ${fcText(h)}`;
					if (tangentSlope === null) {
						assert.equal(text, `No tangent at ${where}: rulers to the right give 1, rulers to the left give ${CORNER_LEFT[preset]}.`, label);
						return;
					}
					const gap = subtractFractions(rulerSlope, tangentSlope);
					const order = compareFractions(gap, F(0, 1));
					const comparison = order === 0 ? 'matches it.' : `is ${fcText(absoluteFraction(gap))} ${order > 0 ? 'above' : 'below'} it.`;
					if (order === 0) matches[preset] = (matches[preset] ?? 0) + 1;
					const sign = compareFractions(tangentSlope, F(0, 1));
					const lossOpening = sign === 0 ? 'Slope 0: the loss is flat here.' : `Slope ${fcText(tangentSlope)}: a step to the right ${sign < 0 ? 'lowers' : 'raises'} the loss.`;
					const opening = preset === 'loss' ? lossOpening : `Tangent at ${where}: slope ${fcText(tangentSlope)}.`;
					assert.equal(text, `${opening} This ruler's slope, ${fcText(rulerSlope)}, ${comparison}`, label);
				});
			}
		}
		assert.deepEqual(matches, { hinge: 94, v: 94 });
	}
	// Slope curve: every x² value from −2 to 2, the pinned −1.5, and the corners.
	assert.deepEqual(
		[-4, -3, -2, -1, 0, 1, 2, 3, 4].map((xIndex) => lineC(R2T, 'bowl', xIndex, 1, 1, 'slope-curve').visible.match(/is (−?[\d.]+)\.$/)[1]),
		['−4', '−3', '−2', '−1', '0', '1', '2', '3', '4'],
	);
	assert.deepEqual(lineC(R2T, 'bowl', -3, 1, 1, 'slope-curve'), {
		visible: 'Slope curve: at x = −1.5 the slope of y = x² is −3.',
		spoken: 'Slope curve: at x equals minus 1.5 the slope of y equals x squared is minus 3.',
	});
	assert.equal(lineC('corner', 'hinge', 0, 1, 1, 'slope-curve').visible, 'Slope curve: ReLU has no slope at x = 0. Rulers to the right give 1, rulers to the left give 0.');
	assert.equal(lineC('corner', 'v', 0, 1, 1, 'slope-curve').visible, 'Slope curve: |x| has no slope at x = 0. Rulers to the right give 1, rulers to the left give −1.');
	assert.equal(lineC(R2T, 'bowl', 2, 1, 1, 'ruler'), null, 'no line C in Ruler');
	assert.equal(lineC(R2T, 'bowl', 2, 1, 1, 'slide'), null, 'no line C in Slide');

	// After Check: the board label, the presets, the ChalkNote and the point's value text.
	{
		const passed = fcRun(R2T, ...PASS_R2T);
		assert.deepEqual(fcSay.boardLabel(passed), {
			visible: 'The curve y = x² with a ruler from x = 1. Move the point with the Point x slider and choose the ruler with Ruler length h.',
			spoken: 'The curve y equals x squared with a ruler from x equals 1. Move the point with the Point x slider and choose the ruler with Ruler length h.',
		});
		assert.equal(fcSay.boardLabel(fcAfter(R2T, { preset: 'loss', xIndex: 0, stage: 'ruler' })).visible, 'The curve L(w) = (w − 3)² with a ruler from w = 0. Move the point with the Point w slider and choose the ruler with Ruler length h.');
		assert.deepEqual(fcSay.presetsFor(passed), [
			{ id: 'bowl', label: { visible: 'Bowl: x² at 1', spoken: 'Bowl: x squared at 1' } },
			{ id: 's-curve', label: { visible: 'S-curve: x³ at 1', spoken: 'S-curve: x cubed at 1' } },
			{ id: 'loss', label: { visible: 'Loss: (w − 3)² at 0', spoken: 'Loss: w minus 3, squared, at 0' } },
		]);
		assert.deepEqual(fcSay.presetsFor(fcRun('corner', { type: 'choice', choice: 'two' }, { type: 'check' })), [
			{ id: 'hinge', label: { visible: 'Hinge: ReLU at 0', spoken: 'Hinge: ReLU at 0' } },
			{ id: 'v', label: { visible: 'V: |x| at 0', spoken: 'V: the absolute value of x at 0' } },
			{ id: 'smooth', label: { visible: 'Smooth: x² at 0', spoken: 'Smooth: x squared at 0' } },
		]);
		// A preset stays pressed only while the board shows its curve and point.
		assert.equal(fcState.activePresetOf(passed), 'bowl');
		const steppedAway = fcReduce(passed, { type: 'point', xIndex: -3 });
		assert.equal(steppedAway.preset, 'bowl', "the curve stays the preset's");
		assert.equal(fcState.activePresetOf(steppedAway), null, 'Bowl: x² at 1 is no longer pressed at x = −1.5');
		assert.equal(fcState.activePresetOf(fcReduce(steppedAway, { type: 'point', xIndex: 2 })), 'bowl', 'back at 1, Bowl is pressed again');
		assert.equal(fcState.activePresetOf(fcReduce(passed, { type: 'preset', id: 'loss' })), 'loss');
		const cornerPassed = fcRun('corner', { type: 'choice', choice: 'two' }, { type: 'check' });
		assert.equal(fcState.activePresetOf(cornerPassed), 'hinge');
		const onV = fcReduce(cornerPassed, { type: 'preset', id: 'v' });
		assert.equal(fcState.activePresetOf(onV), 'v');
		assert.equal(fcState.activePresetOf(fcReduce(onV, { type: 'point', xIndex: 1 })), null);
		assert.equal(fcState.activePresetOf(fcReduce(cornerPassed, { type: 'preset', id: 'smooth' })), 'smooth');
		assert.deepEqual(fcSay.chalkNote({ ...passed, stage: 'tangent' }), { long: "shorter ruler, closer to the curve's own tilt", short: 'shorter ruler, closer tilt' });
		for (const stage of ['slide', 'ruler', 'slope-curve']) assert.equal(fcSay.chalkNote({ ...passed, stage }), null);
		assert.equal(fcSay.chalkNote(fcAfter('corner', { stage: 'tangent' })), null);
		assert.equal(fcSay.pointDescription(passed)(3), 'x equals 1.5, y equals 2.25');
		assert.equal(fcSay.pointDescription(fcAfter(R2T, { preset: 'loss', xIndex: 0 }))(0), 'w equals 0, loss 9');
		assert.equal(fcSay.pointFormat(-3), '−1.5');
		assert.equal(fcSay.hDescription(opening)(2), 'h equals minus 0.25, ruler to x equals 0.75');
		assert.equal(fcSay.hFormat(opening)(2), '−0.25');
		assert.equal(fcSay.hFormat(passed)(5), '−0.001');
		assert.equal(fcSay.guessDescription(9), 'your slope 2.25');
		assert.equal(fcSay.guessFormat(9), '2.25');
	}

	// "Lines under the corner": all 14 (preset, s) readouts.
	{
		const readouts = (preset) =>
			fcSetups.LINE_SLOPES[preset].map((_, lineSlopeIndex) => fcSay.cornerLineReadout(fcAfter('corner', { preset, linesOn: true, lineSlopeIndex })).visible);
		const under = (s) => `A line of slope ${s} through the corner stays on or below the curve everywhere.`;
		assert.deepEqual(readouts('hinge'), [
			'Slope −0.5: the line rises above the curve to the left of 0.',
			under('0'),
			under('0.25'),
			under('0.5'),
			under('0.75'),
			under('1'),
			'Slope 1.5: the line rises above the curve to the right of 0.',
		]);
		assert.deepEqual(readouts('v'), [
			'Slope −1.5: the line rises above the curve to the left of 0.',
			under('−1'),
			under('−0.5'),
			under('0'),
			under('0.5'),
			under('1'),
			'Slope 1.5: the line rises above the curve to the right of 0.',
		]);
		assert.equal(fcSay.cornerLineReadout(fcAfter('corner', { preset: 'v', linesOn: true, lineSlopeIndex: 0 })).spoken, 'Slope minus 1.5: the line rises above the curve to the left of 0.');
		assert.equal(fcSay.cornerLineReadout(fcAfter('corner', {})), null);
		assert.equal(fcSay.lineSlopeDescription(fcAfter('corner', { preset: 'hinge' }))(0), 'line slope minus 0.5');
		assert.equal(fcSay.lineSlopeDescription(fcAfter('corner', { preset: 'hinge' }))(3), 'line slope 0.5');
		const on = fcRun('corner', { type: 'choice', choice: 'two' }, { type: 'check' }, { type: 'lines', on: true });
		assert.equal(fcSay.announcementFor(on, { type: 'lines', on: true }), 'A line of slope 0.5 through the corner stays on or below the curve everywhere.');
		assert.equal(fcSay.announcementFor(fcReduce(on, { type: 'line-slope', index: 6 }), { type: 'line-slope', index: 6 }), 'Slope 1.5: the line rises above the curve to the right of 0.');
	}

	// Slide gives way to Ruler, said once.
	{
		const passed = fcRun(R2T, ...PASS_R2T);
		const toCube = fcReduce(passed, { type: 'preset', id: 's-curve' });
		assert.equal(toCube.stage, 'ruler');
		assert.deepEqual(fcSay.noticeLine(toCube), { visible: 'Showing Ruler: the slide picture is only for y = x².', spoken: 'Showing Ruler: the slide picture is only for y equals x squared.' });
		assert.ok(fcSay.announcementFor(toCube, { type: 'preset', id: 's-curve' }).startsWith('Showing Ruler: the slide picture is only for y equals x squared. Point: x equals 1, y equals 1.'));
		assert.equal(fcReduce(toCube, { type: 'h', index: 10 }).notice, null, 'the notice is said once');
		const outside = fcReduce(passed, { type: 'point', xIndex: 1 });
		assert.equal(outside.stage, 'ruler');
		assert.deepEqual(fcSay.noticeLine(outside), {
			visible: 'Showing Ruler: the slide picture covers seats from x = 1 to x = 2.',
			spoken: 'Showing Ruler: the slide picture covers seats from x equals 1 to x equals 2.',
		});
		// The notice lasts through the rest of the slider burst or drag that raised it, so the commit says it once.
		const seatsNotice = 'Showing Ruler: the slide picture covers seats from x equals 1 to x equals 2. Point: x equals ';
		for (const next of [1, 0]) {
			const burst = fcReduce(outside, { type: 'point', xIndex: next, continues: true });
			assert.equal(burst.notice, 'slide-range', `point 1 then point ${next} in one burst keeps the notice`);
			assert.ok(fcSay.announcementFor(burst, { type: 'point', xIndex: next }).startsWith(`${seatsNotice}${fcText(fcSetups.pointValue(next))},`), `the commit after point 1 then point ${next} says the notice`);
		}
		assert.equal(fcReduce(outside, { type: 'point', xIndex: 1, continues: true }), outside, 'a repeated drag move at the same seat changes nothing');
		assert.equal(fcReduce(outside, { type: 'point', xIndex: 0 }).notice, null, 'a fresh point move after the commit: the notice was said once');
		assert.equal(fcReduce(outside, { type: 'point', xIndex: 1 }).notice, null, 'a fresh point move to the same seat clears it too');
		assert.equal(fcReduce(toCube, { type: 'point', xIndex: 0 }).notice, null, 'the preset press said its notice; the next point move clears it');
		assert.equal(fcReduce(outside, { type: 'h', index: 10 }).notice, null, 'any other action clears it');
		assert.equal(fcReduce(passed, { type: 'point', xIndex: 4 }).stage, 'slide');
		assert.equal(fcReduce(passed, { type: 'point', xIndex: 2 }).stage, 'slide');
		const rulerStage = fcReduce(passed, { type: 'stage', stage: 'ruler' });
		assert.equal(fcReduce(rulerStage, { type: 'preset', id: 'loss' }).notice, null, 'no notice when Slide was not showing');
		assert.equal(fcReduce(fcReduce(toCube, { type: 'preset', id: 'bowl' }), { type: 'stage', stage: 'slide' }).stage, 'slide', 'Bowl at 1 offers Slide again');
	}

	// ---- Table view ----
	{
		const headers = fcSay.tableHeaders(opening);
		assert.deepEqual(headers, { caption: { visible: 'Rulers of length h from x = 1 on y = x²', spoken: 'Rulers of length h from x equals 1 on y equals x squared' }, columns: ['h', 'Rise', 'Slope'] });
		assert.deepEqual(
			fcSay.tableRows(opening).map((row) => visible([row.header, ...row.cells])),
			[['−1', '−1', '1'], ['−0.5', '−0.75', '1.5'], ['−0.25', '−0.4375', '1.75'], ['0.25', '0.5625', '2.25'], ['0.5', '1.25', '2.5'], ['1 (shown)', '3', '3']],
		);
		assert.deepEqual(fcSay.tableFoldBody(opening), { visible: 'It lists the 6 rulers from x = 1, with their rise and slope.', spoken: 'It lists the 6 rulers from x equals 1, with their rise and slope.' });
		assert.equal(fcSay.announcementFor({ ...opening, tableOpen: true }, { type: 'table', open: true }), 'Table shown under the switch. It lists the 6 rulers from x equals 1, with their rise and slope.');
		const tangent = fcAfter(R2T, { stage: 'tangent', hIndex: hAt(1, 100) });
		assert.deepEqual(fcSay.tableHeaders(tangent).columns, ['h', 'Slope', 'Miss']);
		assert.deepEqual(
			fcSay.tableRows(tangent).map((row) => visible([row.header, ...row.cells])),
			[
				['−1', '1', '1 below'],
				['−0.5', '1.5', '0.5 below'],
				['−0.25', '1.75', '0.25 below'],
				['−0.1', '1.9', '0.1 below'],
				['−0.01', '1.99', '0.01 below'],
				['−0.001', '1.999', '0.001 below'],
				['0.001', '2.001', '0.001 above'],
				['0.01 (shown)', '2.01', '0.01 above'],
				['0.1', '2.1', '0.1 above'],
				['0.25', '2.25', '0.25 above'],
				['0.5', '2.5', '0.5 above'],
				['1', '3', '1 above'],
			],
		);
		assert.equal(fcSay.tableFoldBody(tangent).visible, "It lists the 12 rulers from x = 1, with their slope and how far each misses the tangent's slope.");
		assert.deepEqual(fcSay.tableRows(fcAfter('corner', { xIndex: 2, stage: 'tangent' })).map((row) => row.cells[1]), Array(12).fill({ visible: 'matches', spoken: 'matches' }));
		// At a corner there is no tangent, so the table keeps rise and slope.
		assert.deepEqual(fcSay.tableHeaders(fcAfter('corner', { stage: 'tangent' })).columns, ['h', 'Rise', 'Slope']);
		// The widest cells, in both views.
		const widest = fcAfter(R2T, { preset: 's-curve', xIndex: -3, hIndex: hAt(-1, 1000), stage: 'ruler' });
		assert.deepEqual(fcSay.tableRows(widest)[5].header, { visible: '−0.001 (shown)', spoken: 'minus 0.001 (shown)' });
		assert.deepEqual(fcSay.tableRows(widest)[5].cells, [
			{ visible: '−0.006754501', spoken: 'minus 0.006754501' },
			{ visible: '6.754501', spoken: '6.754501' },
		]);
		assert.deepEqual(visible(fcSay.tableRows({ ...widest, stage: 'tangent' })[5].cells), ['6.754501', '0.004501 above']);
		// Every cell and row header is a spoken pair: the visible half differs from the spoken one only by "−" read as "minus ".
		for (const state of [opening, tangent, widest, { ...widest, stage: 'tangent' }, fcAfter('corner', { xIndex: -2, stage: 'tangent' })]) {
			for (const pair of fcSay.tableRows(state).flatMap((row) => [row.header, ...row.cells])) {
				assert.equal(pair.spoken, pair.visible.replaceAll('−', 'minus '), `table pair "${pair.visible}"`);
			}
		}
		// No Miss column and no ruler shorter than 0.25 before Check, whatever the stage.
		for (const stage of ['slide', 'ruler']) {
			assert.deepEqual(fcSay.tableHeaders({ ...opening, stage }).columns, ['h', 'Rise', 'Slope']);
			assert.equal(fcSay.tableRows({ ...opening, stage }).length, 6);
		}
	}

	// ---- The reducer ----
	{
		const same = (state, action, why) => assert.equal(fcReduce(state, action), state, why);
		// While covered: no point, preset, corner lines, short ruler or answer stage.
		same(opening, { type: 'point', xIndex: 3 }, 'covered ignores the point');
		same(opening, { type: 'preset', id: 'loss' }, 'covered ignores presets');
		same(opening, { type: 'lines', on: true }, 'covered ignores the corner lines');
		same(opening, { type: 'line-slope', index: 0 }, 'covered ignores the line slope');
		for (const index of [3, 4, 5, 6, 7, 8]) same(opening, { type: 'h', index }, `covered ignores h index ${index}`);
		same(opening, { type: 'stage', stage: 'tangent' }, 'Tangent waits for Check');
		same(opening, { type: 'stage', stage: 'slope-curve' }, 'Slope curve waits for Check');
		same(fcInitial('corner'), { type: 'stage', stage: 'slide' }, 'corner has no Slide');
		same(opening, { type: 'show-answer' }, 'no answer before two misses');
		same(fcRun(R2T, { type: 'guess', index: 1 }, { type: 'check' }), { type: 'show-answer' }, 'no answer after one miss');
		assert.throws(() => fcReduce(opening, { type: 'guess', index: 17 }), /guess index 17 is outside 0 to 16/);
		assert.throws(() => fcReduce(fcRun(R2T, ...PASS_R2T), { type: 'point', xIndex: 5 + 4 }), /point index 9 is outside -4 to 4/);
		// Every value change clears a stale miss; the misses still count toward Show the answer.
		const missed = fcRun(R2T, { type: 'guess', index: 1 }, { type: 'check' });
		assert.equal(missed.missShown, true);
		assert.equal(fcReduce(missed, { type: 'guess', index: 2 }).missShown, false);
		assert.equal(fcReduce(missed, { type: 'h', index: 10 }).missShown, false);
		assert.equal(fcReduce(missed, { type: 'h', index: 10 }).failedChecks, 1);
		assert.equal(fcReduce(missed, { type: 'table', open: true }).missShown, true, 'opening the table changes no value');
		// Check and Show the answer keep h, for each of the six pre-Check rulers.
		for (const index of fcSetups.PRE_CHECK_H_INDICES) {
			assert.equal(fcRun(R2T, { type: 'h', index }, ...PASS_R2T).hIndex, index);
			assert.equal(fcRun(R2T, { type: 'h', index }, { type: 'check' }, { type: 'check' }, { type: 'show-answer' }).hIndex, index);
			assert.equal(fcRun('corner', { type: 'h', index }, { type: 'choice', choice: 'one' }, { type: 'check' }).hIndex, index);
		}
		// Reset: the opening state, table folded, h = 1, guess 0, Slide.
		const busy = fcRun(R2T, { type: 'table', open: true }, { type: 'h', index: 2 }, ...PASS_R2T, { type: 'preset', id: 'loss' }, { type: 'h', index: 5 });
		assert.deepEqual(fcReduce(busy, { type: 'reset' }), opening);
		assert.equal(opening.tableOpen, false);
		assert.equal(opening.hIndex, 11);
		assert.equal(opening.guessIndex, 0);
		assert.equal(opening.stage, 'slide');
		assert.equal(fcSay.announcementFor(opening, { type: 'reset' }), fcSay.statusLine(opening).spoken);
		// A preset keeps h, loads its curve and point; Hinge and V reset s to 0.5, and the switch goes off on Smooth.
		const corner = fcRun('corner', { type: 'choice', choice: 'two' }, { type: 'check' }, { type: 'h', index: 7 }, { type: 'lines', on: true }, { type: 'line-slope', index: 6 });
		const toV = fcReduce(corner, { type: 'preset', id: 'v' });
		assert.equal(toV.hIndex, 7);
		assert.equal(toV.linesOn, true);
		assert.equal(fcText(fcState.lineSlopeOf(toV)), '0.5');
		const backToHinge = fcReduce(fcReduce(toV, { type: 'line-slope', index: 0 }), { type: 'preset', id: 'hinge' });
		assert.equal(fcText(fcState.lineSlopeOf(backToHinge)), '0.5');
		const smooth = fcReduce(toV, { type: 'preset', id: 'smooth' });
		assert.equal(smooth.linesOn, false);
		same(smooth, { type: 'lines', on: true }, 'no corner lines on Smooth');
		same(fcReduce(corner, { type: 'lines', on: false }), { type: 'line-slope', index: 2 }, 'the slope waits for the switch');
		// xIndex is 2x on every range, and the point slider reaches every grid point.
		for (const [setupId, preset] of fcPresetsByCurve) {
			for (const xIndex of xRange(preset)) {
				assert.deepEqual(multiplyFractions(fcSetups.pointValue(xIndex), F(2, 1)), F(xIndex, 1));
				const moved = fcReduce(fcAfter(setupId, { preset, stage: 'ruler' }), { type: 'point', xIndex });
				assert.equal(moved.xIndex, xIndex);
			}
		}
		assert.throws(() => fcReduce(fcRun(R2T, ...PASS_R2T), { type: 'preset', id: 'hinge' }), /setup "ruler-to-tangent" has no preset "hinge"/);
	}

	// ---- Cover tests: nothing before Check gives the answer away ----
	{
		const COVER_BANS = [/tangent/i, /derivative/i, /close in on/, /Miss/, /′/, /Slope curve/];
		const ANSWER_TEXT = /slope (at x = 1 )?(is )?2(?![.\d])/;
		const ANSWER_SPOKEN = /slope (at x equals 1 )?(is )?2(?![.\d])/;
		const CORNER_BANS = [/no single slope/, /No tangent/, /however short/, /subgradient/];
		/** Every string a covered board shows or speaks, except the guess slider's own value text and its commit, which echo the reader. */
		const coveredStrings = (state) => {
			const pairs = [fcSay.statusLine(state), fcSay.boardLabel(state), fcSay.hNote(state), ...fcSay.readoutLines(state), fcSay.feedbackLine(state), fcSay.noticeLine(state), fcSay.tableHeaders(state).caption, fcSay.tableFoldBody(state)].filter(Boolean);
			const texts = pairs.flatMap((pair) => [pair.visible, pair.spoken]);
			texts.push(...fcSay.tableHeaders(state).columns, ...fcSay.tableRows(state).flatMap((row) => [row.header, ...row.cells].flatMap((pair) => [pair.visible, pair.spoken])));
			texts.push(...Object.values(fcSay.CONTROL_LABELS).filter((label) => label !== fcSay.CONTROL_LABELS.lines), fcSay.guessLabel(state), fcSay.choiceLegend(state));
			texts.push(...['slide', 'ruler', 'tangent', 'slope-curve'].filter((stage) => fcState.stageAllowed(state, stage)).map((stage) => fcSay.STAGE_LABELS[stage]));
			texts.push(...fcState.allowedHIndices(state).map((_, position) => fcSay.hDescription(state)(position)));
			texts.push(...fcMarks.planeMarks(state).flatMap((mark) => (mark.label ? [mark.label.text] : [])));
			const note = fcSay.chalkNote(state);
			if (note) texts.push(note.long, note.short);
			for (const action of [{ type: 'h', index: state.hIndex }, { type: 'stage', stage: state.stage }, { type: 'table', open: true }, { type: 'table', open: false }, { type: 'check' }, { type: 'reset' }, { type: 'choice', choice: 'one' }]) {
				const said = fcSay.announcementFor(state, action);
				if (said) texts.push(said);
			}
			return texts;
		};
		let coveredStates = 0;
		for (const misses of [0, 1, 2]) {
			const missActions = Array.from({ length: misses }, () => [{ type: 'guess', index: 1 }, { type: 'check' }]).flat();
			for (const index of fcSetups.PRE_CHECK_H_INDICES) {
				for (let guessIndex = 0; guessIndex <= 16; guessIndex += 1) {
					for (const stage of ['slide', 'ruler']) {
						for (const open of [false, true]) {
							// Last, a Check on a wrong guess, so the miss verdict itself is scanned too.
							const tail = guessIndex === 8 ? [] : [{ type: 'check' }];
							const state = fcRun(R2T, ...missActions, { type: 'h', index }, { type: 'stage', stage }, { type: 'table', open }, { type: 'guess', index: guessIndex }, ...tail);
							assert.equal(state.checked, false);
							for (const text of coveredStrings(state)) {
								for (const ban of COVER_BANS) assert.ok(!ban.test(text), `ruler-to-tangent before Check says ${ban}: "${text}"`);
								assert.ok(!ANSWER_TEXT.test(text) && !ANSWER_SPOKEN.test(text), `ruler-to-tangent before Check gives the slope: "${text}"`);
							}
							coveredStates += 1;
						}
					}
				}
			}
		}
		assert.equal(coveredStates, 3 * 6 * 17 * 2 * 2);
		for (const index of fcSetups.PRE_CHECK_H_INDICES) {
			for (const choice of [null, 'one', 'two']) {
				for (const open of [false, true]) {
					const actions = [{ type: 'h', index }, { type: 'table', open }, ...(choice ? [{ type: 'choice', choice }] : []), ...(choice ? [] : [{ type: 'check' }])];
					const state = fcRun('corner', ...actions);
					assert.equal(state.checked, false);
					for (const text of coveredStrings(state)) {
						for (const ban of [...CORNER_BANS, ...COVER_BANS]) assert.ok(!ban.test(text), `corner before Check says ${ban}: "${text}"`);
					}
				}
			}
		}
		// The pre-Check ladder holds no ruler shorter than 0.25.
		for (const index of fcSetups.PRE_CHECK_H_INDICES) assert.ok(compareFractions(absoluteFraction(fcSetups.H_LADDER[index]), F(1, 4)) >= 0);
	}

	// ---- What the plane draws: one ochre mark in every reachable state, labels ink, line styles fixed ----
	{
		const STYLE_BY_KIND = {
			curve: ['solid', 2.5],
			ground: ['solid', 1.5],
			ruler: ['dashed', 2.5],
			'run-leg': ['dotted', 2],
			'rise-leg': ['dotted', 2],
			tangent: ['solid', 3],
			'corner-line': ['solid', 3],
			'open-dot': ['solid', 2],
		};
		const straightSolid = new Set(['tangent', 'corner-line', 'ground']);
		const reachable = [];
		for (const setupId of [R2T, 'corner']) {
			const setup = fcSetups.SETUPS[setupId];
			const start = fcInitial(setupId);
			for (const hIndex of fcSetups.PRE_CHECK_H_INDICES) {
				for (const stage of setup.stages) {
					const state = { ...start, hIndex, stage };
					if (fcState.stageAllowed(state, stage)) reachable.push(state);
				}
			}
			for (const preset of setup.presets) {
				const lines = fcState.hasCornerLines(preset) ? [false, true] : [false];
				for (const xIndex of xRange(preset)) {
					for (const hIndex of fcState.allowedHIndices({ ...start, checked: true })) {
						for (const stage of setup.stages) {
							for (const linesOn of lines) {
								const slopes = linesOn ? fcSetups.LINE_SLOPES[preset].map((_, index) => index) : [3];
								for (const lineSlopeIndex of slopes) {
									const state = fcAfter(setupId, { preset, xIndex, hIndex, stage, linesOn, lineSlopeIndex: linesOn ? lineSlopeIndex : start.lineSlopeIndex });
									if (fcState.stageAllowed(state, stage)) reachable.push(state);
								}
							}
						}
					}
				}
			}
		}
		assert.ok(reachable.length > 2000, `enumerated ${reachable.length} states`);
		// The planes a 320px phone, a 375px phone and a desktop draw (the cap is 400px).
		const FC_PLANE_SIZES = [270, 325, 400];
		const FC_PLANE_CAP = 400;
		let fittedLabels = 0;
		let drawnNumbers = 0;
		let lineLabelsNearRulerEnds = 0;
		for (const state of reachable) {
			const where = `${state.setupId} ${state.preset} x=${state.xIndex / 2} h#${state.hIndex} ${state.stage} lines=${state.linesOn}`;
			const marks = fcMarks.planeMarks(state);
			assert.equal(marks.filter((mark) => mark.color === 'ochre').length, 1, `exactly one ochre mark: ${where}`);
			assert.equal(marks.find((mark) => mark.color === 'ochre').kind, fcMarks.ochreElement(state), where);
			for (const mark of [...marks, ...fcMarks.stripMarks(state)]) {
				if (mark.label) assert.equal(mark.label.color, mark.kind === 'axis-number' ? 'axis' : 'ink', `${mark.kind}'s label is ink (a strip number takes the axes' color): ${where}`);
				const style = STYLE_BY_KIND[mark.kind];
				if (style) assert.deepEqual([mark.lineStyle, mark.weight], style, `${mark.kind}: ${where}`);
			}
			assert.equal(fcMarks.stripMarks(state).filter((mark) => mark.color === 'ochre').length, 0, `the strip is ink only: ${where}`);
			if (state.linesOn) assert.ok(!marks.some((mark) => mark.kind === 'tangent'), `no tangent while the corner lines are on: ${where}`);
			assert.ok(marks.filter((mark) => straightSolid.has(mark.kind)).length <= 1, `at most one solid straight line besides the curve: ${where}`);
			assert.equal(marks.at(-1).kind, 'point', 'the point is drawn last, on top');
			assert.equal(marks.find((mark) => mark.kind === 'point').color, 'ink', 'the point is ink');
			assert.equal(marks.find((mark) => mark.kind === 'point').movable, state.checked, 'the point moves only after Check');
			// Every plane label planeLabels keeps clears every edge, every drawn axis number, every dot, every drawn line, the
			// axis lines (but for the axis names, which sit on them) and every other label, on each plane size; it may leave
			// out a label that repeats a readout, never "you" or an axis name.
			const view = fcSetups.viewOf(state.preset).view;
			const { x, y } = fcModel.viewNumbers(view);
			const labeled = marks.filter((entry) => entry.label);
			for (const size of FC_PLANE_SIZES) {
				const placed = fcLayout.planeLabels(state, size);
				if (size === FC_PLANE_CAP) {
					const scaledSize = layoutPlaneSize(size * LARGE_SCREEN_SCALE, LARGE_SCREEN_SCALE);
					assert.deepEqual(fcLayout.planeLabels(state, scaledSize), placed, `labels land on the same grid spots at scale ${LARGE_SCREEN_SCALE}: ${where}`);
					assert.deepEqual(fcLayout.numberedValues(state, scaledSize), fcLayout.numberedValues(state, size), `the same axis numbers at scale ${LARGE_SCREEN_SCALE}: ${where}`);
				}
				const texts = labeled.map((mark) => mark.label.text);
				const placedTexts = placed.map((label) => label.text);
				assert.deepEqual(placedTexts, texts.filter((text) => placedTexts.includes(text)), `labels keep their marks' order: ${where}`);
				const required = labeled.filter((mark) => mark.kind === 'axis-name' || (mark.kind === 'point' && state.stage === 'slide'));
				for (const mark of required) assert.ok(placedTexts.includes(mark.label.text), `"${mark.label.text}" is never left out: ${where}`);
				for (const label of placed) {
					const { box } = label;
					const marginX = (fcModel.LABEL_EDGE_MARGIN * (x[1] - x[0])) / size - 1e-9;
					const marginY = (fcModel.LABEL_EDGE_MARGIN * (y[1] - y[0])) / size - 1e-9;
					const inside = box.left >= x[0] + marginX && box.right <= x[1] - marginX && box.bottom >= y[0] + marginY && box.top <= y[1] - marginY;
					assert.ok(inside, `"${label.text}" leaves a ${size}px plane: ${where}`);
					assert.deepEqual(label.collisions, [], `"${label.text}" is clear on a ${size}px plane: ${where}`);
					fittedLabels += 1;
				}
				// "tangent" and the corner line's label keep 16px past a ruler end's 6px radius, more than other labels' 3px,
				// so neither reads as that dot's name.
				const scaleHere = fcModel.planeScale(view, size);
				for (const label of placed.filter((entry) => entry.text === 'tangent' || /^slope .+ line$/.test(entry.text))) {
					for (const end of marks.filter((mark) => mark.kind === 'ruler-end')) {
						const dx = (Math.min(Math.max(end.at[0], label.box.left), label.box.right) - end.at[0]) / scaleHere.x;
						const dy = (Math.min(Math.max(end.at[1], label.box.bottom), label.box.top) - end.at[1]) / scaleHere.y;
						assert.ok(Math.hypot(dx, dy) >= 6 + 16, `"${label.text}" keeps clear of the ruler's end on a ${size}px plane: ${where}`);
						lineLabelsNearRulerEnds += 1;
					}
				}
				// No drawn axis number sits under a dot (the handle's 15px ring, else a 6px dot) or under the ochre straight
				// line (3px wide, so 1.5px reaches past its middle): Mafs draws the numbers below the marks.
				const scale = fcModel.planeScale(view, size);
				const drawn = fcLayout.axisNumberBoxes(fcSetups.viewOf(state.preset), size, fcLayout.numberedValues(state, size));
				for (const { name, box } of drawn) {
					for (const dot of marks.filter((mark) => mark.kind === 'point' || mark.kind === 'ruler-end')) {
						const radius = dot.kind === 'point' && dot.movable ? 15 : 6;
						const dx = (Math.min(Math.max(dot.at[0], box.left), box.right) - dot.at[0]) / scale.x;
						const dy = (Math.min(Math.max(dot.at[1], box.bottom), box.top) - dot.at[1]) / scale.y;
						assert.ok(Math.hypot(dx, dy) >= radius, `the ${dot.kind} covers the ${name} on a ${size}px plane: ${where}`);
					}
					for (const line of marks.filter((mark) => mark.kind === 'tangent' || mark.kind === 'corner-line')) {
						const through = line.kind === 'tangent' ? line.point : [0, 0];
						const heightAt = (at) => through[1] + line.slope * (at - through[0]);
						const reach = { x: 1.5 * scale.x, y: 1.5 * scale.y };
						const ends = [heightAt(box.left - reach.x), heightAt(box.right + reach.x)];
						const misses = Math.max(...ends) < box.bottom - reach.y || Math.min(...ends) > box.top + reach.y;
						assert.ok(misses, `the ${line.kind} strikes through the ${name} on a ${size}px plane: ${where}`);
					}
					drawnNumbers += 1;
				}
			}
		}
		assert.ok(fittedLabels > 10000, `fitted ${fittedLabels} labels`);
		assert.ok(drawnNumbers > 10000, `checked ${drawnNumbers} drawn axis numbers`);
		assert.ok(lineLabelsNearRulerEnds > 1000, `checked ${lineLabelsNearRulerEnds} line labels against the ruler's end`);
		// Every axis number Mafs can draw (x numbers hanging below the axis, y numbers right of it, ink and halo) fits
		// inside every view on every plane size, with the labels' edge margin to spare.
		for (const [curve, curveView] of Object.entries(fcSetups.CURVE_VIEWS)) {
			const { x, y } = fcModel.viewNumbers(curveView.view);
			for (const size of FC_PLANE_SIZES) {
				const marginX = (fcModel.LABEL_EDGE_MARGIN * (x[1] - x[0])) / size;
				const marginY = (fcModel.LABEL_EDGE_MARGIN * (y[1] - y[0])) / size;
				for (const { name, box } of fcLayout.axisNumberBoxes(curveView, size, fcLayout.gridNumbers(curveView))) {
					const inside = box.left >= x[0] + marginX && box.right <= x[1] - marginX && box.bottom >= y[0] + marginY && box.top <= y[1] - marginY;
					assert.ok(inside, `the ${name} fits the ${curve} view on a ${size}px plane`);
				}
			}
		}
		// labelBox puts a label's box 6px from its anchor on the attach side ('se' 6/√2 px each way), with the ink and halo
		// measured in Chromium: 8.5px each way of a centered line, 17px from the baseline's 4.5px below to 12.5px above, and
		// from a hanging line's 0.5px above to 16.5px below. The text is drawn at labelTextPoint with attachDistance 0,
		// because Mafs' own attachDistance moves 'n' text down and 's' text up onto the anchor. "10" is 2 × 9.5px wide,
		// times the 1.08 safety. On the 5 × 5 equal-scale view at 400px one pixel is 1/80 of a unit.
		{
			const view = fcSetups.CURVE_VIEWS.square.view;
			const width = 19 * 1.08;
			const box = (attach) => fcModel.labelBox(view, [0, 2], attach, '10', 400);
			const close = (actual, expected, what) => assert.ok(Math.abs(actual - expected) < 1e-12, `${what}: ${actual} vs ${expected}`);
			close(box('e').left, 6 / 80, "'e' left");
			close(box('e').right, (6 + width) / 80, "'e' right");
			close(box('e').top, 2 + 8.5 / 80, "'e' top");
			close(box('w').right, -6 / 80, "'w' right");
			close(box('n').bottom, 2 + 6 / 80, "'n' sits above its anchor");
			close(box('n').top, 2 + (6 + 17) / 80, "'n' top");
			close(box('s').top, 2 - 6 / 80, "'s' sits below its anchor");
			close(box('s').bottom, 2 - (6 + 17) / 80, "'s' bottom");
			close(box('se').left, (6 * Math.SQRT1_2) / 80, "'se' left");
			close(box('se').top, 2 - (6 * Math.SQRT1_2) / 80, "'se' top");
			const scale = fcModel.planeScale(view, 400);
			close(fcModel.labelTextPoint(scale, [0, 2], 'n')[1], 2 + (6 + 4.5) / 80, "'n' baseline");
			close(fcModel.labelTextPoint(scale, [0, 2], 's')[1], 2 - (6 + 0.5) / 80, "'s' hanging line");
			// A label that already fits stays where marks.ts put it; one past an edge moves inward along that axis only.
			const stays = fcModel.fitLabel(view, [0, 2], 'e', '10', 400);
			assert.deepEqual([stays.at, stays.attach, stays.textAt[1]], [[0, 2], 'e', 2]);
			close(stays.textAt[0], 6 / 80, "'e' text starts 6px right");
			const right = fcModel.fitLabel(view, [2.5, 2], 'e', '10', 400);
			close(right.at[0], 2.5 - (6 + width + 4) / 80, 'pushed in from the right edge');
			assert.equal(right.at[1], 2);
			const bottom = fcModel.fitLabel(view, [0, -0.5], 's', '10', 400);
			close(bottom.at[1], -0.5 + (6 + 17 + 4) / 80, 'pushed up from the bottom edge');
			assert.throws(() => fcModel.fitLabel(view, [0, 0], 'e', 'x'.repeat(60), 400), /the label "x{60}" doesn't fit a 400px plane/);
			assert.throws(() => fcModel.labelBox(view, [0, 0], 'e', 'a', 0), /wider than 0px/);
			// labelWidth errs a little wide of the widths measured in Chromium, never narrow.
			for (const [text, measured] of [['(1, 1)', 35.3], ['(−0.5, 0.5)', 69.6], ['slope 0.5 line', 90.4], ['tangent', 50.4], ['1 across', 56]]) {
				const estimate = fcModel.labelWidth(text);
				assert.ok(estimate >= measured && estimate <= measured * 1.15, `labelWidth("${text}") is ${estimate}, measured ${measured}`);
			}
		}
		// The states the page walks through keep every label on every plane size, each clear (planeLabels may leave a
		// label out only on a crowded plane). On phones the corner's "run 1" and "slope 0.5 line" give way: the run leg
		// lies along the x-axis between the handle's ring and the number 1, and the readouts state both values. Labels keep
		// clear of the axis lines too, so on a 320px phone the S-curve's point at x = −1.5 gives way: its coordinates are
		// too wide for the room left of the y-axis, the tangent runs up through the space above, and the plane's bottom
		// edge is too near to go below.
		{
			const kept = (state, sizes = FC_PLANE_SIZES) => {
				const texts = fcMarks.planeMarks(state).filter((mark) => mark.label).map((mark) => mark.label.text);
				for (const size of sizes) assert.deepEqual(fcLayout.planeLabels(state, size).map((label) => label.text), texts, `every label kept on a ${size}px plane: ${JSON.stringify(state)}`);
				// Scaled for a large screen, or a reader's larger default font, the labels and numbers land on the same spots.
				for (const size of FC_PLANE_SIZES) {
					const base = fcLayout.planeLabels(state, size);
					const numbers = fcLayout.numberedValues(state, size);
					for (const scale of PAGE_WALK_SCALES) {
						assert.deepEqual(fcLayout.planeLabels(state, layoutPlaneSize(size * scale, scale)), base, `labels at scale ${scale} on a ${size}px plane: ${JSON.stringify(state)}`);
						assert.deepEqual(fcLayout.numberedValues(state, layoutPlaneSize(size * scale, scale)), numbers, `axis numbers at scale ${scale} on a ${size}px plane: ${JSON.stringify(state)}`);
					}
				}
			};
			kept(opening);
			for (const h of [[1, 2], [-1, 2], [-1, 1], [1, 4]]) kept({ ...opening, hIndex: hAt(...h) });
			kept(fcAfter(R2T, { stage: 'ruler' }));
			kept(fcAfter(R2T, { stage: 'tangent', hIndex: hAt(1, 100) }));
			kept(fcAfter(R2T, { stage: 'tangent', preset: 's-curve', xIndex: 2, hIndex: hAt(1, 100) }));
			kept(fcAfter(R2T, { stage: 'tangent', preset: 'loss', xIndex: 0, hIndex: hAt(1, 100) }));
			// On Loss at w = 0 with h = 1, "tangent" moves off the ruler's end at (1, 4) but stays on every plane size.
			const lossLongRuler = fcAfter(R2T, { stage: 'tangent', preset: 'loss', xIndex: 0, hIndex: hAt(1, 1) });
			for (const size of FC_PLANE_SIZES) assert.ok(fcLayout.planeLabels(lossLongRuler, size).some((label) => label.text === 'tangent'), `"tangent" kept on a ${size}px plane`);
			const sCurveLeft = fcAfter(R2T, { stage: 'slope-curve', preset: 's-curve', xIndex: -3, hIndex: hAt(-1, 1000) });
			kept(sCurveLeft, [325, 400]);
			assert.deepEqual(fcLayout.planeLabels(sCurveLeft, 270).map((label) => label.text), ['tangent']);
			kept(fcInitial('corner'), [400]);
			kept(fcAfter('corner', { stage: 'tangent' }), [400]);
			kept(fcAfter('corner', { stage: 'tangent', linesOn: true }), [400]);
			const phone = fcLayout.planeLabels(fcAfter('corner', { stage: 'tangent', linesOn: true }), 270).map((label) => label.text);
			assert.deepEqual(phone, ['rise 1', '(0, 0)']);
			// Where a dot or the ochre line covers an axis number in those states, the number gives way, on these sizes
			// (270, 325, 400): the tangent at S-curve x = 1 crosses the y-axis at −2 and at x = −1.5 runs through −1 on the
			// x-axis; on Loss at w = 0 the tangent falls through 8 (and 6 on the smallest plane) and on a phone the handle's
			// ring at (0, 9) covers 8; on a 320px phone the corner line runs through −1.
			const givesWay = (state) =>
				FC_PLANE_SIZES.map((size) => {
					const grid = fcLayout.gridNumbers(fcSetups.viewOf(state.preset));
					const drawn = fcLayout.numberedValues(state, size);
					return [...grid.x.filter((value) => !drawn.x.includes(value)).map((value) => `x ${value}`), ...grid.y.filter((value) => !drawn.y.includes(value)).map((value) => `y ${value}`)];
				});
			for (const state of [fcAfter(R2T, { stage: 'ruler' }), fcAfter(R2T, { stage: 'tangent', hIndex: hAt(1, 100) }), fcInitial('corner'), fcAfter('corner', { stage: 'tangent' })]) {
				assert.deepEqual(givesWay(state), [[], [], []], `every axis number drawn: ${JSON.stringify(state)}`);
			}
			assert.deepEqual(givesWay(fcAfter(R2T, { stage: 'tangent', preset: 's-curve', xIndex: 2, hIndex: hAt(1, 100) })), [['y -2'], ['y -2'], ['y -2']]);
			assert.deepEqual(givesWay(fcAfter(R2T, { stage: 'slope-curve', preset: 's-curve', xIndex: -3, hIndex: hAt(-1, 1000) })), [['x -1'], ['x -1'], ['x -1']]);
			assert.deepEqual(givesWay(fcAfter(R2T, { stage: 'tangent', preset: 'loss', xIndex: 0, hIndex: hAt(1, 100) })), [['y 6', 'y 8'], ['y 8'], ['y 8']]);
			assert.deepEqual(givesWay(fcAfter(R2T, { stage: 'ruler', preset: 'loss', xIndex: 0 })), [['y 8'], [], []]);
			assert.deepEqual(givesWay(fcAfter('corner', { stage: 'tangent', linesOn: true })), [['x -1'], [], []]);
			assert.deepEqual(fcLayout.numberedValues(opening, 270), { x: [], y: [] }, 'the slide numbers nothing');
			// "you" and the axis names are never left out: planeLabels keeps them even when crowded, and the loop above
			// finds every kept label clear.
			assert.ok(fcLayout.planeLabels({ ...opening, hIndex: hAt(-1, 1) }, 270).some((label) => label.text === 'you'));
		}
		// The strip draws its own numbers, starting right of an open dot on the y-axis (radius 6 plus half its ring) and
		// of their own 1.5px halo.
		assert.ok(fcMarks.STRIP_NUMBER_OFFSET - 1.5 > 6 + fcMarks.WEIGHTS.openDot / 2, 'strip numbers clear an open dot on the axis');
		// The point's label: "you" on the slide, its coordinates elsewhere; leg labels only from |h| = 0.5.
		const labels = (state) => fcMarks.planeMarks(state).flatMap((mark) => (mark.label ? [mark.label.text] : []));
		assert.deepEqual(labels(opening), ['1 across', '3 up', 'you']);
		assert.deepEqual(labels({ ...opening, stage: 'ruler', hIndex: hAt(-1, 2) }), ['run −0.5', 'rise −0.75', '(1, 1)']);
		assert.deepEqual(labels({ ...opening, hIndex: hAt(-1, 2) }), ['0.5 across', '0.75 down', 'you']);
		assert.deepEqual(labels({ ...opening, stage: 'ruler', hIndex: hAt(1, 4) }), ['(1, 1)']);
		assert.deepEqual(labels(fcAfter(R2T, { stage: 'tangent', hIndex: hAt(1, 4) })), ['tangent', '(1, 1)']);
		assert.deepEqual(labels(fcAfter('corner', { linesOn: true, stage: 'tangent', xIndex: 2 })), ['run 1', 'rise 1', 'slope 0.5 line', '(1, 1)']);
		assert.deepEqual(labels(fcAfter(R2T, { preset: 'loss', xIndex: 0, hIndex: hAt(1, 4), stage: 'ruler' })), ['w', 'loss', '(0, 9)']);
		// A ReLU corner draws two pieces, so the corner stays sharp; the strip marks the jump with two open dots and no value.
		const hinge = fcAfter('corner', { stage: 'slope-curve' });
		assert.equal(fcMarks.planeMarks(hinge).filter((mark) => mark.kind === 'curve').length, 2);
		assert.deepEqual(fcMarks.stripMarks(hinge).filter((mark) => mark.kind === 'open-dot').map((mark) => mark.at), [[0, 0], [0, 1]]);
		assert.equal(fcMarks.stripMarks(hinge).filter((mark) => mark.kind === 'value-dot').length, 0);
		// The open dots' board fill and ring weight, and the strip's "slope" label hanging inside its top-left corner, are
		// decided in marks.ts, so SlopeStrip only maps them.
		assert.ok(fcMarks.stripMarks(hinge).filter((mark) => mark.kind === 'open-dot').every((mark) => mark.fill === 'board' && mark.weight === 2));
		assert.deepEqual(fcMarks.stripMarks(hinge).find((mark) => mark.kind === 'axis-name').label, { text: 'slope', at: [-2.5, 1.5], attach: 'se', color: 'ink', alsoAt: [] });
		// The strip numbers its y-axis itself, 10px from the axis, so an open dot on the axis never covers a number; on
		// Hinge and V the 1 sits left of the axis, where the slope curve isn't.
		const stripNumbers = (state) => fcMarks.stripMarks(state).filter((mark) => mark.kind === 'axis-number').map((mark) => [mark.label.text, mark.label.at, mark.label.attach]);
		assert.deepEqual(stripNumbers(hinge), [['−1', [0, -1], 'e'], ['1', [0, 1], 'w']]);
		assert.deepEqual(stripNumbers(fcAfter(R2T, { stage: 'slope-curve', preset: 'loss', xIndex: 0 })), [['−2', [0, -2], 'e']]);
		// Every strip number's ink (18px digits run 5.6px below their middle to 8.4px above) fits inside the strip on the
		// strips a 320px phone, a 375px phone and a desktop draw (a quarter of the plane's width).
		const fcCurves = await import('../src/components/react/functionCurve/functions.ts');
		const STRIP_ROOM = 2;
		/** True when some piece's slope curve passes through the box, sampled across it. */
		const slopeCurveHits = (curve, box) => {
			for (let step = 0; step <= 200; step += 1) {
				const at = box.left + ((box.right - box.left) * step) / 200;
				const pieces = CATALOG[curve].pieces.filter((piece) => (piece.from === null || toNumber(piece.from) <= at) && (piece.to === null || at <= toNumber(piece.to)));
				for (const piece of pieces) {
					const slope = fcCurves.pieceCurve(fcCurves.derivativeCoefficients(piece.coefficients))(at);
					if (slope >= box.bottom && slope <= box.top) return at;
				}
			}
			return null;
		};
		const boxesMeet = (one, two) => one.left < two.right && two.left < one.right && one.bottom < two.top && two.bottom < one.top;
		/** How far a dot's middle is from the box, in pixels (the strip's scales differ across and up). */
		const pixelsFromBox = (at, box, scale) => Math.hypot((Math.min(Math.max(at[0], box.left), box.right) - at[0]) / scale.x, (Math.min(Math.max(at[1], box.bottom), box.top) - at[1]) / scale.y);
		const presetOfCurve = (curve) => Object.values(fcSetups.PRESETS).find((preset) => preset.curve === curve).id;
		const setupOfPreset = (preset) => Object.values(fcSetups.SETUPS).find((setup) => setup.presets.includes(preset)).id;
		for (const [curve, curveView] of Object.entries(fcSetups.CURVE_VIEWS)) {
			const [low, high] = curveView.strip.y;
			const [left, right] = fcModel.viewNumbers(curveView.view).x;
			const preset = presetOfCurve(curve);
			const setupId = setupOfPreset(preset);
			const name = fcMarks.stripNameLabel(curveView);
			for (const size of FC_PLANE_SIZES) {
				const stripHeight = Math.round(size * 0.25);
				const pixelsPerUnit = stripHeight / (high - low);
				const unitsAcross = (right - left) / size;
				const scale = fcModel.scaleOf([left, right], [low, high], size, stripHeight);
				// The name's box: its ink and halo where SlopeStrip draws it, with 2px of room.
				const drawnName = fcModel.textBox(scale, fcModel.labelTextPoint(scale, name.at, name.attach, fcModel.LABEL_DISTANCE), name.attach, name.text);
				const nameBox = { left: drawnName.left - STRIP_ROOM * scale.x, right: drawnName.right + STRIP_ROOM * scale.x, bottom: drawnName.bottom - STRIP_ROOM * scale.y, top: drawnName.top + STRIP_ROOM * scale.y };
				assert.ok(nameBox.left >= left && nameBox.right <= right && nameBox.top <= high, `"slope" sits inside a ${size}px ${curve} strip`);
				if (left < 0 && 0 < right) assert.ok(nameBox.right < 0 || nameBox.left > 0, `"slope" misses the y-axis line on a ${size}px ${curve} strip`);
				const nameHit = slopeCurveHits(curve, { ...nameBox, bottom: nameBox.bottom - (fcMarks.WEIGHTS.curve / 2) * scale.y, top: nameBox.top + (fcMarks.WEIGHTS.curve / 2) * scale.y });
				assert.equal(nameHit, null, `"slope" misses the ${curve} slope curve on a ${size}px strip (x = ${nameHit})`);
				// The value dot (6px) at every x the point can reach, and the open dots (6px and half their 2px ring).
				for (let xIndex = curveView.xIndexRange[0]; xIndex <= curveView.xIndexRange[1]; xIndex += 1) {
					const state = fcAfter(setupId, { preset, xIndex, stage: 'slope-curve' });
					for (const dot of fcMarks.stripMarks(state).filter((mark) => mark.kind === 'value-dot' || mark.kind === 'open-dot')) {
						const radius = 6 + (dot.kind === 'open-dot' ? fcMarks.WEIGHTS.openDot / 2 : 0);
						assert.ok(pixelsFromBox(dot.at, drawnName, scale) >= radius + STRIP_ROOM, `"slope" misses the ${dot.kind} at (${dot.at}) on a ${size}px ${curve} strip`);
					}
				}
				for (const value of curveView.strip.labels.filter((entry) => entry !== 0)) {
					assert.ok((value - low) * pixelsPerUnit >= 5.6 && (high - value) * pixelsPerUnit >= 8.4, `the strip number ${value} fits a ${size}px ${curve} strip`);
					// Its box (11.5px a character, its ink and halo 7.1px below to 9.9px above, 2px of room) misses the slope
					// curve and the name "slope".
					const width = fcModel.axisNumber(value).length * 11.5;
					const fromAxis = fcMarks.STRIP_NUMBER_OFFSET - STRIP_ROOM;
					const onLeft = curveView.strip.leftNumbers.includes(value);
					const box = {
						left: (onLeft ? -(fromAxis + width + 2 * STRIP_ROOM) : fromAxis) * unitsAcross,
						right: (onLeft ? -fromAxis : fromAxis + width + 2 * STRIP_ROOM) * unitsAcross,
						bottom: value - (7.1 + STRIP_ROOM) / pixelsPerUnit,
						top: value + (9.9 + STRIP_ROOM) / pixelsPerUnit,
					};
					const hit = slopeCurveHits(curve, box);
					assert.equal(hit, null, `the strip number ${value} misses the ${curve} slope curve on a ${size}px strip (x = ${hit})`);
					assert.ok(!boxesMeet(box, nameBox), `the strip number ${value} misses "slope" on a ${size}px ${curve} strip`);
				}
			}
		}
		assert.deepEqual(fcMarks.stripMarks(fcAfter('corner', { stage: 'slope-curve', xIndex: 2 })).find((mark) => mark.kind === 'value-dot').at, [1, 1]);
		assert.deepEqual(fcMarks.stripMarks(fcAfter('corner', { stage: 'tangent' })), [], 'no strip outside Slope curve');
	}

	// Table view from every state: the shared opening, and "Table hidden." on closing.
	for (const state of [opening, fcInitial('corner'), fcRun(R2T, ...PASS_R2T), fcAfter(R2T, { preset: 'loss', xIndex: 6, stage: 'tangent' }), fcAfter('corner', { stage: 'tangent' })]) {
		assertTableFoldSays(`FunctionCurve ${state.setupId}`, (open) => fcSay.announcementFor({ ...state, tableOpen: open }, { type: 'table', open }));
	}
	assert.deepEqual(fcReduce(opening, { type: 'table', open: true }).tableOpen, true);
	assert.equal(fcSay.announcementFor(opening, { type: 'guess', index: 9 }), 'Your slope at x equals 1: 0.');
	assert.equal(fcSay.announcementFor(fcRun(R2T, { type: 'guess', index: 9 }), { type: 'guess', index: 9 }), 'Your slope at x equals 1: 2.25.');
	assert.equal(fcSay.announcementFor({ ...opening, stage: 'ruler', hIndex: hAt(-1, 2) }, { type: 'h', index: hAt(-1, 2) }), 'Ruler to x equals 0.5: rise minus 0.75 over run minus 0.5, slope 1.5.');
	assert.equal(
		fcSay.announcementFor(fcAfter(R2T, { stage: 'tangent', xIndex: 3 }), { type: 'point', xIndex: 3 }),
		"Point: x equals 1.5, y equals 2.25. Ruler to x equals 2.5: rise 4 over run 1, slope 4. The ruler's other end, at x equals 2.5, y equals 6.25, is off the board. Tangent at x equals 1.5: slope 3. This ruler's slope, 4, is 1 above it.",
	);
}

// FunctionCurve file scans: no pink or blue, no KaTeX, no tangent defined by "staying under", no em dash, every
// straight segment from the shared helper, and every color decision in marks.ts.
{
	const { readdirSync } = await import('node:fs');
	const dir = 'src/components/react/functionCurve';
	const files = [...readdirSync(dir).map((name) => `${dir}/${name}`), 'src/components/react/FunctionCurve.tsx'];
	const sources = Object.fromEntries(files.map((file) => [file, readText(file)]));
	const banned = new RegExp(['pro', 'mpt|swe', 'et'].join(''), 'i');
	for (const [file, source] of Object.entries(sources)) {
		for (const token of ['plotColors.mu', 'plotColors.sigma', '--ms-mu', '--ms-sigma', '<LaTeX', 'σ(', 'sigma(', 'stays under', 'under it on both sides', '—', 'Line.Segment', 'Theme.']) {
			assert.ok(!source.includes(token), `${file} contains "${token}"`);
		}
		assert.ok(!banned.test(source), `${file} uses a banned word`);
		assert.ok(!/#[0-9a-fA-F]{3,8}\b/.test(source), `${file} has a hex color`);
		if (file.endsWith('.tsx')) {
			assert.ok(!/function Segment[\s({<]|const DOTTED\s|strokeDasharray/.test(source), `${file} defines its own dotted or dashed line`);
			if (source.includes('<Segment')) assert.ok(source.includes('import { Segment } from "../planeLines";'), `${file} draws segments with the shared helper`);
		}
	}
	// Colors and fills appear only in CurvePlane's MARK_COLORS and MARK_FILLS maps; every other .tsx takes them from
	// there, and every label's attach side and every weight from its mark.
	for (const [file, source] of Object.entries(sources).filter(([name]) => name.endsWith('.tsx'))) {
		const uses = source.split('plotColors.').length - 1;
		const mapsMarks = file.endsWith('CurvePlane.tsx');
		assert.equal(uses, mapsMarks ? 4 : 0, `${file} picks plot colors itself`);
		assert.equal(source.split('var(--').length - 1, mapsMarks ? 1 : 0, `${file} picks a CSS color itself`);
		assert.ok(!/attach="|strokeWidth: \d|weight=\{\d/.test(source), `${file} fixes a label side or a weight itself`);
	}
	assert.ok(sources[`${dir}/CurvePlane.tsx`].includes('<Segment'), 'the legs and the ruler are drawn with Segment');
	const board = sources['src/components/react/FunctionCurve.tsx'];
	assert.ok(!board.includes('handleLabels'), "the point's handle stays out of the tab order: the Point slider is the keyboard path");
	assert.ok(/const send = useCallback\(\s*\(action: Action\) => \{\s*sliderGuard\.interrupt\(\);/.test(board), 'every non-slider action interrupts the shared slider guard first');
	assert.ok(board.includes('dispatch({ type: "point", xIndex, continues });'), 'a drag marks its later moves as continuing, so its notice lasts until the drag ends');
	assert.ok(board.includes('return { type: "point", xIndex: value, continues };'), 'a Point slider burst marks its later moves as continuing');
	assert.ok(board.includes('if (reason && current.refused) announce(reason);'), 'a refused Check speaks from the press only when the state will not change, so the reason is said once per press');
	const css = readText('src/styles/components.css');
	const forced = css.slice(css.lastIndexOf('@media (forced-colors: active)'));
	const block = forced.match(/\.ms-fncurve,\s*\.ms-fncurve-table-wrap\s*\{([^}]*)\}/);
	assert.ok(block, 'components.css maps .ms-fncurve in forced colors');
	for (const declaration of ['--ms-board-ink: CanvasText', '--ms-board-ink-muted: GrayText', '--ms-attention: Highlight', '--ms-board: Canvas']) {
		assert.ok(block[1].includes(`${declaration};`), `the .ms-fncurve forced-colors block sets ${declaration}`);
	}
}

// ---- Page components: the footer's citation and copy (decision 0023) ----
{
	const citation = await import('../src/seo/citation.mjs');
	const footer = await import('../src/components/overrides/footerCopy.mjs');
	const { AUTHOR_NAME, TEXT_LICENSE_URL } = await import('../src/seo/site.mjs');
	assert.equal(TEXT_LICENSE_URL, 'https://creativecommons.org/licenses/by/4.0/');
	assert.deepEqual(Object.keys(citation.AUTHORS), [AUTHOR_NAME], 'AUTHORS is keyed by the AUTHOR_NAME constant');
	assert.equal(citation.citationKey('probability/independence'), 'mathsignal-probability-independence');
	assert.equal(citation.citationKey('statistics/z-scores_Worked'), 'mathsignal-statistics-z-scores-worked');
	assert.throws(() => citation.citationKey(''), /needs a route id/);
	assert.equal(citation.escapeBibtex('50% & $x_1$ {a}'), '50\\% \\& \\$x\\_1\\$ \\{a\\}');
	assert.equal(citation.escapeBibtex('a\\b{'), 'a\\textbackslash{}b\\{', 'a backslash is escaped once, and its braces are not escaped again');
	assert.equal(citation.escapeBibtex('~#^'), '\\textasciitilde{}\\#\\textasciicircum{}');
	assert.throws(() => citation.authorName('Ada Lovelace'), (error) => error.message === 'citation: unknown author "Ada Lovelace"; add it to AUTHORS in src/seo/citation.mjs');
	assert.throws(() => citation.authorName('toString'), /unknown author "toString"/, 'only own entries count as authors');

	const independence = {
		routeId: 'probability/independence',
		author: AUTHOR_NAME,
		title: 'Independent events in probability',
		reviewedAt: new Date('2026-11-25T00:00:00Z'),
		url: 'https://mathsignal.dev/probability/independence/',
	};
	assert.equal(citation.plainCitation(independence), 'Hussain, M. H. (2026, November 25). Independent events in probability. MathSignal. https://mathsignal.dev/probability/independence/');
	assert.equal(
		citation.bibtexEntry(independence),
		[
			'@misc{mathsignal-probability-independence,',
			'  author       = {Hussain, Muhammad Huzaifa},',
			'  title        = {{Independent events in probability}},',
			'  howpublished = {MathSignal},',
			'  year         = {2026},',
			'  month        = nov,',
			'  url          = {https://mathsignal.dev/probability/independence/},',
			'  note         = {Last reviewed 2026-11-25}',
			'}',
		].join('\n'),
	);
	// The date is read in UTC, so the first and last minute of a day give that day wherever the build runs.
	for (const instant of ['2026-11-25T00:00:00Z', '2026-11-25T23:59:00Z']) {
		assert.equal(citation.reviewedDateText(new Date(instant)), 'November 25, 2026');
		assert.match(citation.plainCitation({ ...independence, reviewedAt: new Date(instant) }), /\(2026, November 25\)/);
	}
	assert.match(citation.bibtexEntry({ ...independence, reviewedAt: new Date('2027-01-05T00:00:00Z') }), /year {9}= \{2027\},\n {2}month {8}= jan,[\s\S]*note {9}= \{Last reviewed 2027-01-05\}/);
	assert.match(citation.bibtexEntry({ ...independence, title: 'Bayes & 50% {odds}' }), /title {8}= \{\{Bayes \\& 50\\% \\\{odds\\\}\}\},/);
	assert.throws(() => citation.plainCitation({ ...independence, author: 'Someone Else' }), /unknown author "Someone Else"/);
	assert.throws(() => citation.plainCitation({ ...independence, reviewedAt: new Date('not a date') }), /reviewedAt must be a valid date/);
	assert.throws(() => citation.plainCitation({ ...independence, reviewedAt: undefined }), /reviewedAt must be a valid date/);
	assert.throws(() => citation.plainCitation({ ...independence, title: '  ' }), /needs a title/);
	assert.throws(() => citation.bibtexEntry({ ...independence, url: 'https://mathsignal.dev/a_b%20/' }), /not a plain https site URL/);
	assert.throws(() => citation.bibtexEntry({ ...independence, url: 'http://mathsignal.dev/' }), /not a plain https site URL/);

	assert.equal(footer.HOW_MADE_LABEL, 'How this page was made');
	assert.equal(footer.HOW_MADE_PATH, '/about/#how-ai-tools-are-used');
	assert.equal(`${footer.HOW_MADE_LABEL}: ${footer.howMadeDetail(true)}`, 'How this page was made: drafted and reviewed with the help of AI tools, then checked by the author before publishing.');
	assert.equal(`${footer.HOW_MADE_LABEL}: ${footer.howMadeDetail(false)}`, 'How this page was made: written and checked by the author.');
	assert.throws(() => footer.howMadeDetail(undefined), /aiAssisted must be true or false/);
	assert.equal(footer.CITE_SUMMARY, 'Cite this page');
	assert.equal(footer.CITE_DATE_NOTE, 'The date is when the page was last reviewed, so the citation names the version you read.');
	assert.equal(footer.BIBTEX_LABEL, 'BibTeX');
	assert.equal(
		footer.citePrintLine(citation.plainCitation(independence)),
		'Cite as: Hussain, M. H. (2026, November 25). Independent events in probability. MathSignal. https://mathsignal.dev/probability/independence/',
	);
}

// ---- Page components: the distributions registry and PropertiesTable's rows (decision 0023) ----
{
	const { DISTRIBUTIONS, getDistribution } = await import('../src/data/distributions.mjs');
	const { splitMath, checkedProse, proseHtml, resolveRows } = await import('../src/components/properties/resolveRows.mjs');
	const { TOPICS } = await import('../src/data/topics.mjs');
	const topicIds = new Set(TOPICS.map((topic) => topic.id));

	// Registry: unique ids, an owner page that exists as a topic, and every cell parses and renders with the site's macros.
	assert.deepEqual(DISTRIBUTIONS.map((family) => family.id), ['binomial', 'normal', 'uniform']);
	for (const family of DISTRIBUTIONS) {
		assert.ok(topicIds.has(family.ownerTopic), `${family.id}: owner topic ${family.ownerTopic} is in topics.mjs`);
		const rowIds = family.rows.map((row) => row.id);
		assert.equal(new Set(rowIds).size, rowIds.length, `${family.id}: row ids are unique`);
		assert.ok(rowIds.length > 0, `${family.id}: has rows`);
		for (const text of [family.name, family.statementHeading, ...family.rows.flatMap((row) => [row.label, row.statement])]) {
			assert.ok(text.trim() !== '', `${family.id}: no empty text`);
			assert.doesNotThrow(() => proseHtml(text, family.id), `${family.id}: "${text}" renders`);
			assert.doesNotThrow(() => checkedProse(text, family.id), `${family.id}: "${text}" has no TeX outside $…$`);
		}
	}
	assert.equal(new Set(DISTRIBUTIONS.map((family) => family.id)).size, DISTRIBUTIONS.length);
	assert.throws(() => getDistribution('poisson'), (error) => error.message === 'PropertiesTable: unknown distribution family "poisson"; add it to src/data/distributions.mjs');

	// Every reader-facing string, pinned.
	const pinned = (familyId, options) => {
		const table = resolveRows(familyId, options);
		return [table.caption, table.propertyHeading, table.statementHeading, table.examplesHeading, ...table.rows.map((row) => `${row.label} | ${row.statement}${row.example === undefined ? '' : ` | ${row.example}`}`)];
	};
	assert.deepEqual(pinned('normal'), [
		'Properties of the normal distribution',
		'Property',
		'Value',
		undefined,
		'Mean, median, mode | $\\vmu$',
		'Variance | $\\vsigma^2$',
		'Skewness | 0',
		'Excess kurtosis | 0',
		'Entropy | $\\tfrac{1}{2}\\ln(2\\pi e \\vsigma^2)$',
		'Moment generating function | $\\exp(\\vmu t + \\vsigma^2 t^2 / 2)$',
	]);
	assert.deepEqual(pinned('binomial'), [
		'Properties of the binomial distribution',
		'Property',
		'Statement',
		undefined,
		'Bernoulli | With $n = 1$: values 0 and 1, mean $p$, variance $p(1 - p)$',
		'Formula | $P(X = k) = \\binom{n}{k} p^k (1 - p)^{n - k}$',
		'Adds up to 1 | By the binomial theorem, $\\sum_k P(X = k) = (p + 1 - p)^n = 1$',
		'Mean | $np$',
		'Variance | $np(1 - p)$, at most $n/4$',
		'Tallest bar | At $\\lfloor (n + 1)p \\rfloor$ for $0 < p < 1$, tied with the bar below when $(n + 1)p$ is whole',
		'Mirror | $n - X \\sim \\operatorname{Bin}(n, 1 - p)$',
		'Sums | $\\operatorname{Bin}(n, p) + \\operatorname{Bin}(m, p) = \\operatorname{Bin}(n + m, p)$ for independent counts',
		'Needs | A fixed $n$, independent trials, the same $p$',
	]);
	// The PDF page's third column compares the Sand heap with the uniform, so its heading names the heap.
	const sandHeap = { height: '$1/2$ at 2 cm', mean: '2 cm', variance: '$2/3$ cm²', point: '0' };
	assert.deepEqual(pinned('uniform', { examples: sandHeap, examplesHeading: 'Sand heap (triangle on 0 to 4 cm, top at 2 cm)' }), [
		'Properties of the uniform distribution',
		'Property',
		'Uniform $\\mathcal{U}(a, b)$',
		'Sand heap (triangle on 0 to 4 cm, top at 2 cm)',
		'Height | $1/(b - a)$ | $1/2$ at 2 cm',
		'Mean | $(a + b)/2$ | 2 cm',
		'Variance | $(b - a)^2/12$ | $2/3$ cm²',
		'$P(X = x)$ | 0 | 0',
	]);
	assert.ok(readText('src/content/docs/probability/probability-density-functions.mdx').includes('<PropertiesTable family="uniform" examplesHeading="Sand heap (triangle on 0 to 4 cm, top at 2 cm)" examples={{ height: "$1/2$ at 2 cm", mean: "2 cm", variance: "$2/3$ cm²", point: "0" }} />'), 'the PDF page shows the pinned Sand heap column (decision 0023)');

	// Prose and math: math is split out at unescaped $, so prose wraps and reads as text.
	assert.deepEqual(splitMath('Without replacement: $1/15$, not $0.09$', 'test'), [
		{ kind: 'text', value: 'Without replacement: ' },
		{ kind: 'math', value: '1/15' },
		{ kind: 'text', value: ', not ' },
		{ kind: 'math', value: '0.09' },
	]);
	assert.deepEqual(splitMath('Costs \\$5, or $x \\$ y$', 'test'), [
		{ kind: 'text', value: 'Costs $5, or ' },
		{ kind: 'math', value: 'x \\$ y' },
	]);
	assert.deepEqual(splitMath('$\\vmu$', 'test'), [{ kind: 'math', value: '\\vmu' }]);
	assert.throws(() => splitMath('Fair coin $\\vmu = 5', 'PropertiesTable (binomial), example for row "mean"'), (error) => error.message === 'PropertiesTable (binomial), example for row "mean": an odd number of "$" in "Fair coin $\\vmu = 5"');
	assert.throws(() => splitMath('a $ $ b', 'test'), /empty math/);
	assert.throws(() => splitMath('  ', 'test'), /the text is empty/);
	const mixed = proseHtml('Fair coin <b> & $\\vmu = 5$', 'test');
	assert.ok(mixed.startsWith('Fair coin &lt;b&gt; &amp; <span class="katex">'), 'text is HTML-escaped and math is KaTeX');
	assert.ok(mixed.includes('ms-mu'), '\\vmu keeps its meaning color class');

	// resolveRows: subsets, order, links, and every bad input fails loudly.
	assert.deepEqual(resolveRows('binomial', { rows: ['variance', 'mean'] }).rows.map((row) => row.id), ['variance', 'mean']);
	assert.equal(resolveRows('normal', { rowLinks: { center: '/statistics/mean-vs-median-vs-mode/' } }).rows[0].link, '/statistics/mean-vs-median-vs-mode/');
	const fails = (options, message) => assert.throws(() => resolveRows('binomial', options), (error) => error.message === message);
	assert.throws(() => resolveRows('gamma'), /unknown distribution family "gamma"/);
	fails({ rows: [] }, 'PropertiesTable (binomial): rows is empty; leave it out to show every row');
	fails({ rows: ['mean', 'median'] }, 'PropertiesTable (binomial): unknown row "median"');
	fails({ rows: ['mean', 'mean'] }, 'PropertiesTable (binomial): row "mean" is listed twice');
	fails({ rows: ['mean'], examples: { variance: '2.5' }, examplesHeading: 'On the boards' }, 'PropertiesTable (binomial): an example for row "variance", which the table doesn\'t show');
	fails({ rows: ['mean', 'variance'], examples: { mean: '5' }, examplesHeading: 'On the boards' }, 'PropertiesTable (binomial): examples are all or none, but rows "variance" have none');
	fails({ rows: ['mean'], examples: { mean: '' }, examplesHeading: 'On the boards' }, 'PropertiesTable (binomial), example for row "mean": the text is empty');
	fails({ rows: ['mean'], examples: { mean: 'Fair coin \\vmu = 5' }, examplesHeading: 'On the boards' }, 'PropertiesTable (binomial), example for row "mean": TeX outside $…$ in "Fair coin \\vmu = 5"');
	assert.deepEqual(checkedProse('Costs \\$5, mean $\\vmu$', 'test'), splitMath('Costs \\$5, mean $\\vmu$', 'test'), 'an escaped dollar and TeX inside $…$ pass');
	fails({ rows: ['mean'], examples: { mean: '5' } }, 'PropertiesTable (binomial): examples need an examplesHeading');
	fails({ examples: {} }, 'PropertiesTable (binomial): examples is empty; leave it out for a two-column table');
	fails({ examplesHeading: 'On the boards' }, 'PropertiesTable (binomial): examplesHeading is set but there are no examples');
	fails({ rows: ['mean'], rowLinks: { sums: '/probability/independence/' } }, 'PropertiesTable (binomial): a link for row "sums", which the table doesn\'t show');
	fails({ rowLinks: { mean: 'https://example.com/' } }, 'PropertiesTable (binomial): the link for row "mean" must be a site path starting with "/", got "https://example.com/"');

	// The math behind the binomial rows, exact, on DistributionBoard's own model (p = j/20).
	const { binomial, binomialMoments, tallestValues } = await import('../src/components/react/distributionBoard/families.ts');
	const { mean: barMean, variance: barVariance } = await import('../src/components/react/distributionBoard/model.ts');
	const probabilities = (n, j) => binomial(n, j).bars.map((bar) => bar.probability);
	const total = (list) => list.reduce((sum, value) => addFractions(sum, value), fraction(0, 1));
	const FAIR = 10;
	const RIGHT_NINE_IN_TEN = 18;
	const RARE = 2;
	// Fair coin, 10 flips: the bars total 1024/1024, P(X = 6) = 210/1024, μ = 5, σ² = 5/2 = n/4, the bound.
	const fair = binomial(10, FAIR);
	assert.equal(fair.totalWeight, 1024);
	assert.deepEqual(total(probabilities(10, FAIR)), fraction(1, 1));
	assert.equal(fair.bars[6].weight, 210);
	assert.deepEqual(fair.bars[6].probability, fraction(210, 1024));
	assert.deepEqual(barMean(fair), fraction(5, 1));
	assert.deepEqual(barVariance(fair), fraction(5, 2));
	assert.deepEqual(binomialMoments(10, FAIR), { mean: fraction(5, 1), variance: fraction(10, 4) });
	// Right 9 in 10: μ = 9, σ² = 9/10. Summed by hand around μ, since the generic variance passes 2⁵³ here.
	const varianceAbout = (n, j, center) => total(probabilities(n, j).map((probability, k) => multiplyFractions(probability, fraction((k - center) ** 2, 1))));
	assert.deepEqual(barMean(binomial(10, RIGHT_NINE_IN_TEN)), fraction(9, 1));
	assert.deepEqual(varianceAbout(10, RIGHT_NINE_IN_TEN, 9), fraction(9, 10));
	assert.deepEqual(binomialMoments(10, RIGHT_NINE_IN_TEN), { mean: fraction(9, 1), variance: fraction(9, 10) });
	// Rare, 1 in 10: also σ² = 9/10, and its bars are Right 9 in 10's read backward (the mirror row).
	assert.deepEqual(varianceAbout(10, RARE, 1), fraction(9, 10));
	const rare = probabilities(10, RARE);
	const right = probabilities(10, RIGHT_NINE_IN_TEN);
	for (let k = 0; k <= 10; k += 1) assert.deepEqual(rare[k], right[10 - k], `P(Rare = ${k}) = P(Right = ${10 - k})`);
	// Every n ≤ 10 and p: variance at most n/4, and the tallest bar where the row says (ties included).
	for (let n = 1; n <= 10; n += 1) {
		for (let j = 1; j < 20; j += 1) {
			assert.ok(compareFractions(binomialMoments(n, j).variance, fraction(n, 4)) <= 0, `Bin(${n}, ${j}/20) variance is at most n/4`);
			// The bars share one denominator, so their integer weights compare exactly where cross-multiplying would overflow.
			const weights = binomial(n, j).bars.map((bar) => bar.weight);
			const top = Math.max(...weights);
			const tallest = weights.flatMap((weight, k) => (weight === top ? [k] : []));
			const scaled = (n + 1) * j;
			const expected = scaled % 20 === 0 ? [scaled / 20 - 1, scaled / 20] : [Math.floor(scaled / 20)];
			assert.deepEqual(tallest, expected, `Bin(${n}, ${j}/20): tallest at ⌊(n + 1)p⌋, tied with the bar below when (n + 1)p is whole`);
			assert.deepEqual(tallestValues(n, j), expected);
		}
	}
	// 9 coins: (n + 1)p = 5 is whole, so 4 and 5 heads tie at 126/512.
	const nine = probabilities(9, FAIR);
	assert.deepEqual([nine[4], nine[5]], [fraction(126, 512), fraction(126, 512)]);
	// One flip is the Bernoulli row: values 0 and 1 at 1/2 each, μ = 1/2, σ² = 1/4, so σ = 1/2.
	const flip = binomial(1, FAIR);
	assert.deepEqual(flip.bars.map((bar) => [bar.value, bar.probability]), [[0, fraction(1, 2)], [1, fraction(1, 2)]]);
	assert.deepEqual([barMean(flip), barVariance(flip)], [fraction(1, 2), fraction(1, 4)]);
	assert.deepEqual(squareRoot(barVariance(flip)), { exact: true, value: fraction(1, 2) });
	// Sums: Bin(3, 1/2) and Bin(2, 1/2), independent, add bar for bar to Bin(5, 1/2).
	const three = probabilities(3, FAIR);
	const two = probabilities(2, FAIR);
	const summed = Array.from({ length: 6 }, (_, s) => total(three.flatMap((left, a) => (s - a >= 0 && s - a < two.length ? [multiplyFractions(left, two[s - a])] : []))));
	assert.deepEqual(summed, probabilities(5, FAIR));

	// The uniform rows, on the density board's exact shapes: height 1/(b − a), mean (a + b)/2, variance (b − a)²/12.
	const dens = await import('../src/components/react/distributionBoard/density.ts');
	const { SHAPES } = await import('../src/components/react/distributionBoard/densitySetups.ts');
	const block = (b, height) => ({ ends: 'closed-block', knots: [{ x: fraction(0, 1), height }, { x: b, height }] });
	const unit = block(fraction(1, 1), fraction(1, 1));
	assert.deepEqual([dens.meanOf(unit), dens.varianceOf(unit)], [fraction(1, 2), fraction(1, 12)], 'U(0, 1): mean 1/2, variance 1/12');
	for (const [shape, b] of [[SHAPES.even.shape, fraction(4, 1)], [SHAPES.narrow.shape, fraction(1, 2)]]) {
		assert.deepEqual(dens.heightAt(shape, divideFractions(b, fraction(2, 1))), divideFractions(fraction(1, 1), b), 'height 1/(b − a)');
		assert.deepEqual(dens.meanOf(shape), divideFractions(b, fraction(2, 1)), 'mean (a + b)/2');
		assert.deepEqual(dens.varianceOf(shape), divideFractions(multiplyFractions(b, b), fraction(12, 1)), 'variance (b − a)²/12');
		assert.deepEqual(dens.areaBetween(shape, fraction(1, 4), fraction(1, 4)), fraction(0, 1), 'P(X = x) = 0');
	}
	// The Sand heap column: height 1/2 at 2 cm, mean 2 cm, variance (16 + 4 − 8)/18 = 2/3 cm², and no chance at a point.
	const heap = SHAPES.heap.shape;
	assert.deepEqual(dens.heightAt(heap, fraction(2, 1)), fraction(1, 2));
	assert.deepEqual(dens.meanOf(heap), fraction(2, 1));
	assert.deepEqual(dens.varianceOf(heap), fraction(2, 3));
	assert.deepEqual(dens.areaBetween(heap, fraction(2, 1), fraction(2, 1)), fraction(0, 1));
}

// ---- Chart marks: a span's label stays on the board (chartMarkLayout.ts) ----
// The binomial walk-through goes Fair coin → Right 9 in 10: the ghost σ ≈ 1.58 around μ = 9 runs past 10, so its
// "Before: σ ≈ 1.58" lines up with the span's right end instead of hanging off the board at 320px.
{
	const { spanLabelAnchor, CENTERED_LABEL_MARGIN } = await import('../src/components/react/chartMarkLayout.ts');
	assert.equal(CENTERED_LABEL_MARGIN, 20);
	assert.equal(spanLabelAnchor(((9 - Math.sqrt(2.5)) / 10) * 100, ((9 + Math.sqrt(2.5)) / 10) * 100), 'end', 'ghost of a fair coin after Right 9 in 10');
	assert.equal(spanLabelAnchor(74, 100), 'end');
	assert.equal(spanLabelAnchor(-5, 26), 'start', 'mirror image at the left edge');
	assert.equal(spanLabelAnchor(0, 30), 'start');
	assert.equal(spanLabelAnchor(20, 80), 'center');
	assert.equal(spanLabelAnchor(0, 100), 'center', 'a span across the row keeps a centered label');
	assert.equal(spanLabelAnchor(-50, 150), 'center', 'ends past both edges clamp to the row first');
	assert.equal(spanLabelAnchor(60, 100), 'center', 'middle exactly 80%: centered is still safe');
	assert.equal(spanLabelAnchor(100, 100), 'end', 'a zero span at the right edge');
	const marks = readText('src/components/react/chartMarks.tsx');
	assert.ok(marks.includes('const anchor = spanLabelAnchor(from, to);'), 'SigmaSpan places every label through spanLabelAnchor');
	const css = readText('src/styles/components.css');
	assert.ok(/\.ms-span-label\.is-start\s*\{\s*left: 0;\s*transform: none;/.test(css) && /\.ms-span-label\.is-end\s*\{\s*left: auto;\s*right: 0;\s*transform: none;/.test(css), 'edge labels line up with the span end');
}

// ---- BayesTheorem: the readout breaks between its pairs, never inside one ----
// The pages quote "P(A | B) = 0.774   P(B) = 0.310" as one line; at 320px it may wrap, but "P(B) =" keeps its number.
{
	const board = readText('src/components/react/BayesTheorem.tsx');
	// Each pair shows its symbols and gives screen readers the words ("P of A given B is 0.774.").
	assert.ok(/<span className="ms-readout-pair">\s*<SpokenText line={{ visible: `P\(A \| B\) = \$\{posteriorText\(posterior\)\}`, spoken: `P of A given B is \$\{posteriorSpoken\(posterior\)\}\.` }} \/>\s*<\/span>\{" "\}\s*&nbsp;\{" "\}/.test(board), 'P(A | B) and its value stay together');
	assert.ok(/<span className="ms-readout-pair">\s*<SpokenText line={{ visible: `P\(B\) = \$\{formatNumber\(evidence, 3\)\}`, spoken: `P of B is \$\{formatNumber\(evidence, 3\)\}\.` }} \/>\s*<\/span>/.test(board), 'P(B) and its value stay together');
	// The sliders' names start with the visible label and add the words (WCAG 2.5.3).
	for (const [label, words] of [['P(A)', 'P of A'], ['P(B | A)', 'P of B given A'], ['P(B | not A)', 'P of B given not A']]) {
		assert.ok(board.includes(`probabilitySlider("${label}", "${words}",`), `${label} slider says "${words}"`);
	}
	assert.ok(/\.ms-readout-pair\s*\{\s*white-space: nowrap;/.test(readText('src/styles/components.css')), 'a readout pair never wraps');
}

// ---- EventSpace: the A and B tags, notes and units are drawn, not text (WCAG 2.5.3) ----
// A cell's visible text must be where its name starts ("opens 3. … In A and B."), so the corner letters, the
// missed note, the tallies and the units come from CSS (`content: attr(…)`) and the button holds only its label.
{
	const grid = readText('src/components/react/eventSpace/OutcomeGrid.tsx');
	for (const letter of ['a', 'b']) {
		const tag = `<span className="ms-event-tag ms-event-tag-${letter}" data-tag="${letter.toUpperCase()}" aria-hidden="true" />`;
		assert.ok(grid.includes(tag), `the ${letter.toUpperCase()} tag is an empty span with data-tag`);
	}
	assert.ok(!/ms-event-tag[^>]*>[AB]</.test(grid), 'no tag letter is a text node');
	assert.ok(grid.includes('<span className="ms-event-note" data-text="missed" aria-hidden="true" />'), 'the missed note is drawn');
	assert.ok(grid.includes('<span className="ms-event-note" data-text={String(state.tallies[outcome.id] ?? 0)} aria-hidden="true" />'), 'the tally is drawn');
	assert.ok(grid.includes('<span className="ms-event-units" data-text={units} aria-hidden="true" />'), 'the units are drawn');
	assert.ok(!/className="ms-event-(note|units)".*<\/span>/.test(grid), 'no note or units text node in a cell');
	assert.ok(/\.ms-event-note::before,\s*\.ms-event-units::before\s*\{\s*content: attr\(data-text\);/.test(readText('src/styles/components.css')), 'components.css draws notes and units');
	assert.ok(/\.ms-event-tag::before\s*\{\s*content: attr\(data-tag\);/.test(readText('src/styles/components.css')), 'components.css draws the tag letter');
}

// ---- EventSpace: every line a screen reader can browse says its symbols in words ----

{
	const esState = await import('../src/components/react/eventSpace/state.ts');
	const esSay = await import('../src/components/react/eventSpace/describe.ts');
	const ids = ['coins-build', 'dice-count', 'dice-operations', 'die-pour', 'dice-condition', 'kids-condition', 'coin-die-independence', 'dice-independence', 'weather-exclusive', 'die-compare', 'monty-condition'];
	// Fractions and ÷ too: NVDA reads "6/12" as "6 slash 12" and ÷ as "divide by".
	const symbols = /[|Ω∩∪÷]|P\(|\d\/\d/;
	const tail = [
		{ type: 'look', lookAt: 'A and B' },
		{ type: 'look', lookAt: 'A or B' },
		{ type: 'look', lookAt: 'not A' },
		{ type: 'pour', id: '1', direction: -1 },
		{ type: 'weight-preset', name: 'Loaded toward six' },
		{ type: 'compare', on: true },
		{ type: 'shrink', on: true },
		{ type: 'stage', stage: 'sets' },
		{ type: 'check' },
		{ type: 'check' },
		{ type: 'show-answer' },
	];
	for (const id of ids) {
		const setup = getSetup(id);
		let state = esState.initialState(id);
		const states = [state];
		for (const event of ['A', 'B']) {
			for (const preset of setup.events[event]?.presets ?? []) states.push((state = esState.reducer(state, { type: 'preset', event, preset })));
		}
		const scenario = SCENARIOS[setup.scenario];
		const toss = { type: 'toss', results: Object.fromEntries(scenario.outcomes.map((outcome, index) => [outcome.id, index + 1])) };
		for (const action of [...tail, toss, { type: 'wrong-model', on: true }]) {
			const previous = state;
			states.push((state = esState.reducer(state, action)));
			// An action the setup doesn't offer changes nothing and is never announced.
			if (state === previous) continue;
			const announced = esSay.announcementFor(state, action);
			assert.ok(!symbols.test(announced), `${id}: announcing ${action.type} says "${announced}", with a symbol a screen reader skips`);
		}
		if (scenario.wrongModel) assert.ok(!symbols.test(esSay.spokenLine(scenario.wrongModel.caption).spoken), `${id}: the wrong-model caption keeps a symbol`);
		for (const at of states) {
			// Read as they are, with no spoken form: the status line and the cells' and cups' names.
			const plain = [esSay.statusLine(at), ...scenario.outcomes.flatMap((outcome) => [esSay.cellName(at, outcome), esSay.cupName(at, outcome)])];
			for (const text of plain) assert.ok(!symbols.test(text), `${id}: "${text}" is read as written and has a symbol a screen reader skips`);
			const lines = [esSay.feedbackLine(at), esSay.markedLine(at), esSay.setsLine(at), esSay.tossLine(at), ...esSay.readoutLines(at), ...(esSay.compareLines(at) ?? [])];
			if (setup.mode === 'weights') lines.push(esSay.jugLine(at), esSay.totalLine(at), esSay.additivityLine(at));
			for (const line of lines.filter(Boolean)) {
				const { visible, spoken } = esSay.spokenLine(line);
				assert.equal(visible, line);
				assert.ok(!symbols.test(spoken), `${id}: "${spoken}" still has a symbol a screen reader skips`);
			}
		}
	}
	assert.deepEqual(esSay.spokenLine('Ω = {HH, HT, TH, TT}. A = {HH, HT, TH}. P(A) = |A| / |Ω| = 3/4'), {
		visible: 'Ω = {HH, HT, TH, TT}. A = {HH, HT, TH}. P(A) = |A| / |Ω| = 3/4',
		spoken: 'omega = {HH, HT, TH, TT}. A = {HH, HT, TH}. P of A = the size of A over the size of omega = 3 over 4',
	});
	assert.equal(esSay.spokenSymbols('P(even) = 6/12 = 0.50.'), 'P of even = 6 over 12 = 0.50.');
}

// ---- VectorBoard2D: lines a screen reader can browse say ‖ ‖, ·, û and θ in words ----

{
	const vecState = await import('../src/components/react/vectorBoard/state.ts');
	const vecSay = await import('../src/components/react/vectorBoard/describe.ts');
	const vecNorms = await import('../src/components/react/vectorBoard/normsDescribe.ts');
	const vecSetups = await import('../src/components/react/vectorBoard/setups.ts');
	// Fractions and ÷ too: NVDA reads "7/8" as "7 slash 8" and ÷ as "divide by".
	const skipped = /[‖·ûθ|÷]|max\(|\d\/\d/;
	for (const id of Object.keys(vecSetups.SETUPS)) {
		const setup = vecSetups.getSetup(id);
		let state = vecState.initialState(id);
		const states = [state];
		const actions = [{ type: 'check' }, { type: 'check' }, { type: 'show-answer' }, ...vecSay.stageOptions(setup).map((option) => ({ type: 'stage', stage: option.value })), ...setup.presets.map((preset) => ({ type: 'preset', id: preset.id }))];
		for (const action of actions) {
			states.push((state = vecState.reducer(state, action)));
			const announced = vecSay.announcementFor(state, action);
			assert.ok(!skipped.test(announced), `${id}: announcing ${action.type} says "${announced}", with a symbol a screen reader skips`);
		}
		for (const at of states) {
			const lines = [vecSay.statusLine(at), vecSay.feedbackLine(at), vecSay.listsLine(at), vecSay.boardLabel(at), ...vecSay.readoutLines(at)];
			if (setup.kind === 'norms') lines.push(vecNorms.NORM_TABLE_HEADERS.caption, ...vecNorms.normRows(at).flatMap((row) => [row.name, row.how]));
			else lines.push(vecSay.tableHeaders(at).caption, ...vecSay.tableRows(at).map((row) => row.name));
			for (const line of lines.filter(Boolean)) {
				const { visible, spoken } = vecSay.spokenLine(line);
				assert.equal(visible, line);
				assert.ok(!skipped.test(spoken), `${id}: "${spoken}" still has a symbol a screen reader skips`);
			}
		}
	}
	assert.deepEqual(vecSay.spokenLine('Shadow of b along a: a · b ÷ ‖a‖ = −1 ÷ √17 ≈ −0.24.'), {
		visible: 'Shadow of b along a: a · b ÷ ‖a‖ = −1 ÷ √17 ≈ −0.24.',
		spoken: 'Shadow of b along a: a dot b divided by the length of a = −1 divided by √17 ≈ −0.24.',
	});
	assert.equal(vecSay.spoken(vecSay.CONTROL_LABELS.signLegend), 'Your guess: a dot b is');
	assert.equal(vecSay.spoken('‖v‖₁ = |−3| + |4| = 7. ‖v‖∞ = max(|−3|, |4|) = 4.'), 'The L1 norm of v = the size of −3 + the size of 4 = 7. The L-infinity norm of v = the larger of the size of −3, the size of 4 = 4.');
}

// ---- DistributionBoard: every line a screen reader can reach says its notation in words ----

{
	const outState = await import('../src/components/react/distributionBoard/state.ts');
	const outSay = await import('../src/components/react/distributionBoard/describe.ts');
	const outSetups = await import('../src/components/react/distributionBoard/setups.ts');
	const famIds = await import('../src/components/react/distributionBoard/setupIds.ts');
	const famStateModule = await import('../src/components/react/distributionBoard/familyState.ts');
	const famDescribe = await import('../src/components/react/distributionBoard/familyDescribe.ts');
	const famSetupModule = await import('../src/components/react/distributionBoard/familySetups.ts');
	const denStateModule = await import('../src/components/react/distributionBoard/densityState.ts');
	const denDescribe = await import('../src/components/react/distributionBoard/densityDescribe.ts');
	const denSetupModule = await import('../src/components/react/distributionBoard/densitySetups.ts');
	const { spokenMathLine, spokenMathTwin } = await import('../src/components/react/spokenMath.ts');
	// ≈ is left: screen readers say it ("almost equal to") at their default level.
	const notation = /[|²³⁴⁵⁶⁷⁸⁹√σμ≤×{}÷]|P\(|C\(|X\(| \/ |\d\/\d|\bnp\b/;
	const spokenOf = (line) => (typeof line === 'string' ? spokenMathLine(line) : spokenMathTwin(line)).spoken;
	const assertWords = (where, line) => {
		if (!line) return;
		const spoken = spokenOf(line);
		assert.ok(!notation.test(spoken), `${where}: "${spoken}" still has notation a screen reader skips or misreads`);
	};
	for (const id of outSetups.OUTCOME_SETUP_IDS) {
		const setup = outSetups.getSetup(id);
		let state = outState.initialState(id);
		const firstId = Object.keys(state.values)[0];
		const actions = [
			{ type: 'stage', stage: 'symbols' },
			{ type: 'check' },
			{ type: 'check' },
			{ type: 'show-answer' },
			{ type: 'stage', stage: 'symbols' },
			{ type: 'check-goal' },
			{ type: 'step', id: firstId, direction: 1 },
			{ type: 'pencil', k: 3 },
			{ type: 'balance' },
			{ type: 'spread', on: true },
			...setup.presets.map((name) => ({ type: 'preset', name })),
		];
		const states = [state];
		for (const action of actions) {
			state = outState.reducer(state, action);
			states.push(state);
			assertWords(`${id} ${action.type} announcement`, outSay.announcementFor(state, action));
		}
		for (const at of states) {
			const lines = [outSay.statusLine(at), outSay.feedbackLine(at), outSay.goalLine(at), outSay.balanceLine(at), outSay.pencilLine(at), outSay.ghostLine(at), ...outSay.readoutLines(at), ...outSay.symbolLines(at), ...outSay.meanLines(at), ...outSay.spreadLines(at)];
			for (const line of lines) assertWords(id, line);
		}
	}
	for (const id of famIds.FAMILY_SETUP_IDS) {
		const setup = famSetupModule.FAMILY_SETUPS[id];
		let state = famStateModule.initialFamilyState(id);
		const actions = setup.kind === 'guess'
			? [{ type: 'n', n: 10 }, { type: 'read', direction: 1 }, { type: 'guess', guess: 'one-in-five' }, { type: 'check' }, { type: 'n', n: 3 }]
			: [{ type: 'p', j: 5 }, { type: 'n', n: 9 }, { type: 'read', direction: 1 }, { type: 'spread', on: true }, ...setup.presets.map((preset) => ({ type: 'preset', name: preset.name }))];
		const states = [state];
		for (const action of actions) {
			const previous = state;
			state = famStateModule.familyReducer(state, action);
			states.push(state);
			assertWords(`${id} ${action.type} announcement`, famDescribe.familyAnnouncement(previous, state, action));
		}
		for (const at of states) {
			for (const line of [famDescribe.statusLine(at), famDescribe.verdictLine(at), famDescribe.guessLine(at), ...famDescribe.readoutLines(at)]) assertWords(id, line);
		}
	}
	for (const id of famIds.DENSITY_SETUP_IDS) {
		const setup = denSetupModule.DENSITY_SETUPS[id];
		let state = denStateModule.initialDensityState(id);
		const presets = setup.shapes.map((shape) => ({ type: 'preset', name: denSetupModule.shapeOf(shape).name }));
		const actions = [...presets];
		if (setup.spreadSwitch) actions.push({ type: 'spread', on: true }, ...presets);
		if (setup.openingInterval) actions.push({ type: 'from', quarters: 4 }, { type: 'to', quarters: 9 });
		const states = [state];
		for (const action of actions) {
			const previous = state;
			state = denStateModule.densityReducer(state, action);
			states.push(state);
			assertWords(`${id} ${action.type} announcement`, denDescribe.densityAnnouncement(previous, state, action));
		}
		for (const at of states) for (const line of [denDescribe.statusLine(at), ...denDescribe.readoutLines(at)]) assertWords(id, line);
	}
	// The words themselves, for the forms the pages teach.
	assert.equal(spokenMath('6 heads: C(10, 6) = 210 of 1,024 sequences, so P(X = 6) = 210/1024.'), '6 heads: 10 choose 6 = 210 of 1,024 sequences, so the chance that X is 6 = 210 over 1024.');
	assert.equal(spokenMath('X(1) = 0, X(2) = 1.'), 'X of 1 = 0, X of 2 = 1.');
	assert.equal(spokenMath('The event X = 1 is the set {1, 4, 5}, so P(X = 1) = P({1, 4, 5}) = 3/6.'), 'The event X = 1 is the set 1, 4, 5, so the chance that X is 1 = the chance of the set 1, 4, 5 = 3 over 6.');
	assert.equal(spokenMath('Variance: 4/3 ≈ 1.33 cm². Standard deviation: σ = √(4/3) ≈ 1.15 cm.'), 'Variance: 4 over 3 ≈ 1.33 square centimeters. Standard deviation: sigma = the square root of 4 over 3 ≈ 1.15 cm.');
	assert.equal(spokenMath('Variance: np(1 − p) = 9 × 0.55 × 0.45 = 891/400.'), 'Variance: n p times 1 minus p = 9 times 0.55 times 0.45 = 891 over 400.');
	assert.equal(spokenMath('5 successes: C(10, 5) × 0.5⁵ × 0.5⁵ ≈ 0.25.'), '5 successes: 10 choose 5 times 0.5 to the power 5 times 0.5 to the power 5 ≈ 0.25.');
	assert.equal(spokenMath('Face 1 wins 1 candy. P(X = 1) = 3/6.'), 'Face 1 wins 1 candy. The chance that X is 1 = 3 over 6.');
	assert.equal(spokenMath('Plain words stay as they are.'), 'Plain words stay as they are.');
	// Fractions and ÷, which NVDA reads as "slash" and "divide by". The minus sign stays: screen readers say "minus".
	assert.equal(spokenMath('1/4'), '1 over 4');
	assert.equal(spokenMath('−3/8'), '−3 over 8');
	assert.equal(spokenMath('√(13/18)'), 'The square root of 13 over 18');
	assert.equal(spokenMath('1/4 ÷ 1'), '1 over 4 divided by 1');
	assert.equal(spokenMath('1,024/2,048 = 1/2.'), '1,024 over 2,048 = 1 over 2.');
	assert.equal(spokenMath('1,024 and 2.5 stay whole.'), '1,024 and 2.5 stay whole.');
	assert.equal(spokenMath('Every bar holds 1/4 of the sand. Height = sand ÷ width = 1/4 ÷ 1 = 1/4 per cm.'), 'Every bar holds 1 over 4 of the sand. Height = sand divided by width = 1 over 4 divided by 1 = 1 over 4 per cm.');
}

// ---- DescriptiveStats: every line a screen reader can reach says |z|, ², √, / and x̄ in words ----

{
	const descState = await import('../src/components/react/descriptiveStats/state.ts');
	const descSay = await import('../src/components/react/descriptiveStats/describe.ts');
	const descSetups = await import('../src/components/react/descriptiveStats/setups.ts');
	const { spokenMathLine } = await import('../src/components/react/spokenMath.ts');
	const notation = /[|²√σμ>÷]|̄| \/ |\d\/\d/;
	const assertWords = (where, text) => {
		if (!text) return;
		const { visible, spoken } = spokenMathLine(text);
		assert.equal(visible, text);
		assert.ok(!notation.test(spoken), `${where}: "${spoken}" still has notation a screen reader skips or misreads`);
	};
	for (const id of descSetups.SETUP_IDS) {
		const setup = descSetups.getSetup(id);
		let state = descState.initialState(id);
		const actions = [
			{ type: 'line-up', on: true }, { type: 'pick', child: 0 }, { type: 'check' },
			{ type: 'distances', on: true }, { type: 'sample', on: true }, { type: 'newcomer', on: true },
			{ type: 'scale', scale: 'minmax' }, { type: 'scale', scale: 'z' }, { type: 'cutoff', cutoff: 3 }, { type: 'cutoff', cutoff: 2 },
			{ type: 'select', child: 2 }, { type: 'set-value', value: setup.kind === 'outliers' ? 60 : 140 },
			...descSay.stageOptions(setup).map((option) => ({ type: 'stage', stage: option.value })),
			...setup.presets.map((preset) => ({ type: 'preset', id: preset.id })),
		];
		const states = [state];
		for (const action of actions) {
			const next = descState.reducer(state, action);
			if (next === state) continue;
			states.push((state = next));
			assertWords(`${id} ${action.type} announcement`, descSay.announcementFor(state, action));
		}
		for (const at of states) {
			for (const line of [descSay.statusLine(at), descSay.feedbackLine(at), descSay.goalLine(at), descSay.goalStatus(at), ...descSay.readoutLines(at)]) assertWords(id, line);
			for (const table of [descSay.dataTable(at), descSay.summaryTable(at)]) {
				for (const text of [table.caption, ...table.headers, ...table.rows.flatMap((row) => [row.header, ...row.cells])]) assertWords(`${id} table`, text);
			}
		}
	}
	// The cutoff legend keeps |z| on screen and says the absolute value.
	assert.deepEqual(spokenMathLine(descSay.CONTROL_LABELS.cutoff), { visible: 'Flag when |z| is above', spoken: 'Flag when the size of z is above' });
	assert.equal(spokenMath('Mean ≈ 11.78 kg, σ ≈ 17.07 kg, so its z-score is ≈ 2.82: flagged at |z| > 2, not at |z| > 3.'), 'Mean ≈ 11.78 kg, sigma ≈ 17.07 kg, so its z-score is ≈ 2.82: flagged at the size of z above 2, not at the size of z above 3.');
	assert.equal(spokenMath('Variance: 576 / 9 = 64 cm². Standard deviation: √64 = 8 cm.'), 'Variance: 576 divided by 9 = 64 square centimeters. Standard deviation: the square root of 64 = 8 cm.');
	assert.equal(spokenMath('As a sample of a bigger group, the same mean is written x̄ = 134 cm.'), 'As a sample of a bigger group, the same mean is written x bar = 134 cm.');
	assert.equal(spokenMath('Variance, σ²'), 'Variance, sigma squared');
	assert.equal(spokenMath('Sample variance, s²'), 'Sample variance, s squared');
	assert.equal(spokenMath('The square root of the variance (np.std)'), 'The square root of the variance (np.std)');
	// The z table's row headers (normalDistribution/ZTable.tsx).
	assert.equal(spokenMath('z-score, (x − μ) / σ'), 'z-score, (x − mu) divided by sigma');
	assert.equal(spokenMath('Share below, Φ(z)'), 'Share below, Phi of z');
}

// ---- DescriptiveStats: a preset or cutoff press says what changed, not the whole readout panel ----

{
	const descState = await import('../src/components/react/descriptiveStats/state.ts');
	const descSay = await import('../src/components/react/descriptiveStats/describe.ts');
	let spread = descState.initialState('class-spread');
	for (const action of [{ type: 'distances', on: true }, { type: 'sample', on: true }, { type: 'stage', stage: 'symbols' }]) spread = descState.reducer(spread, action);
	const tight = { type: 'preset', id: 'tight-class' };
	assert.equal(
		descSay.announcementFor(descState.reducer(spread, tight), tight),
		'Tight class. Mean 134 cm, sigma = 4 cm. Dashed: sigma for Our class was 8 cm; now it is 4 cm. Done: the mean is still 134 cm and sigma = 4 cm is smaller than 8 cm.',
	);
	const giant = descState.reducer(descState.reducer(descState.initialState('pumpkin-outliers'), { type: 'preset', id: 'one-giant' }), { type: 'cutoff', cutoff: 3 });
	const said = descSay.announcementFor(giant, { type: 'cutoff', cutoff: 3 });
	assert.ok(said.startsWith('Flagging when the size of z is above 3. '), said);
	assert.ok(!said.includes('Q1') && !said.includes('IQR rule flags it'), `the cutoff doesn't repeat the fences: ${said}`);
}

// ---- EventSpace: fixed-data cells say why a press does nothing ----

{
	const esSay = await import('../src/components/react/eventSpace/describe.ts');
	assert.equal(esSay.fixedCellsNote(getSetup('die-compare')), 'The events here are fixed. Use the presets to change them.');
	assert.equal(esSay.fixedCellsNote(getSetup('monty-condition')), 'The events here are fixed. Use the presets to change them.');
	assert.equal(esSay.fixedCellsNote(getSetup('kids-condition')), 'The events here are fixed: the outcomes can be read, not marked.');
	const grid = readText('src/components/react/eventSpace/OutcomeGrid.tsx');
	assert.ok(grid.includes('aria-describedby={editable ? undefined : fixedReasonId}'), 'a fixed cell points at the visible note');
	assert.ok(grid.includes('onClick={editable ? () => onToggle(outcome.id) : onFixedPress}'), 'a press on a fixed cell is answered');
}

// ---- Page components: names of wide tables and formulas (decision 0024) ----

{
	const { FORMULA_SCROLL_LABEL, TABLE_SCROLL_FALLBACK_LABEL, tableScrollLabel, tableScrollLabels } = await import('../src/components/scrollBoxes/labels.ts');
	assert.equal(FORMULA_SCROLL_LABEL, 'Formula, scrolls sideways');
	// No "Table": the screen reader says the role after the name.
	assert.equal(tableScrollLabel(['Property', 'Mean', 'Median', 'Mode']), 'Property, Mean, Median, Mode, scrolls sideways');
	// A markdown table's empty corner and stray whitespace never reach the name.
	assert.equal(tableScrollLabel(['', ' z-score\n rule ', 'IQR rule']), 'z-score rule, IQR rule, scrolls sideways');
	assert.equal(tableScrollLabel([]), TABLE_SCROLL_FALLBACK_LABEL);
	assert.equal(tableScrollLabel(['  ', '']), 'Scrolls sideways');
	assert.equal(tableScrollLabel(['Rule', 'Formula'], ' Rules for\n one event '), 'Rules for one event: Rule, Formula, scrolls sideways');
	// Repeated headers on one page are led by the heading above each table; unique headers are not.
	const rules = ['Rule', 'Formula', 'Needs', 'In the bag', 'Explained on'];
	const named = tableScrollLabels([
		{ headers: ['Symbol', 'Read as'], heading: 'Notation' },
		{ headers: rules, heading: 'Rules for one event' },
		{ headers: rules, heading: '“Or”: the addition rules' },
		{ headers: rules, heading: null },
	]);
	assert.deepEqual(named, [
		'Symbol, Read as, scrolls sideways',
		'Rules for one event: Rule, Formula, Needs, In the bag, Explained on, scrolls sideways',
		'“Or”: the addition rules: Rule, Formula, Needs, In the bag, Explained on, scrolls sideways',
		'Rule, Formula, Needs, In the bag, Explained on, scrolls sideways',
	]);
	assert.equal(new Set(named.slice(1, 3)).size, 2, 'tables with the same headers get different names');
}

// ---- Large screens: the root font-size curve (decision 0025) ----

{
	const css = readText('src/styles/global.css');
	const rule = /\nhtml \{\n\tfont-size: clamp\((\d+(?:\.\d+)?)%, calc\((\d+(?:\.\d+)?)% \+ \(100vw - (\d+(?:\.\d+)?)rem\) \/ (\d+(?:\.\d+)?)\), (\d+(?:\.\d+)?)%\);\n\}/.exec(css);
	assert.ok(rule, 'global.css sets html { font-size: clamp(min%, calc(base% + (100vw - threshold rem) / divisor), max%) }');
	const [minPercent, basePercent, thresholdRem, divisor, maxPercent] = rule.slice(1).map(Number);
	/** The root font size in CSS px for a viewport this many CSS px wide, as the browser evaluates the rule. */
	const rootPx = (viewportPx, defaultPx = 16) => {
		const preferred = (basePercent / 100) * defaultPx + (viewportPx - thresholdRem * defaultPx) / divisor;
		return Math.min(Math.max(preferred, (minPercent / 100) * defaultPx), (maxPercent / 100) * defaultPx);
	};
	for (const width of [320, 375, 768, 1280, 1440, 1920]) assert.equal(rootPx(width), 16, `the root is 16px (100%) at ${width}px`);
	assert.equal(rootPx(1921) > 16, true, 'scaling starts just above 1920px');
	assert.equal(rootPx(2560), 16 + 640 / 240, 'the root at 2560px');
	assert.equal(rootPx(3840), 24, 'the root is 24px (150%) at 3840px');
	for (const width of [4000, 5120, 7680]) assert.equal(rootPx(width), 24, `the root is capped at 150% at ${width}px`);
	for (let width = 200; width <= 8000; width += 40) {
		assert.ok(rootPx(width) >= 16 && rootPx(width) <= 24, `the root stays within 100% and 150% at ${width}px`);
		assert.ok(rootPx(width + 40) >= rootPx(width), `the root never shrinks as the screen widens (${width}px)`);
	}
	// Browser zoom z shrinks the viewport to 3840 / z CSS px and draws each CSS px z times larger: 8z + 16 px on screen.
	const visualAt3840 = (zoom) => zoom * rootPx(3840 / zoom);
	for (const zoom of [1, 1.5, 2]) assert.ok(Math.abs(visualAt3840(zoom) - (8 * zoom + 16)) < 1e-9, `text at 3840px and zoom ${zoom} is 8z + 16 px`);
	assert.ok(visualAt3840(1) < visualAt3840(1.5) && visualAt3840(1.5) < visualAt3840(2), 'zoom 1, 1.5 and 2 give 24, 28 and 32px, strictly rising');
	for (let zoom = 1; zoom < 4; zoom += 0.1) assert.ok(visualAt3840(zoom + 0.1) > visualAt3840(zoom), `zoom still enlarges text at ${zoom.toFixed(1)}`);
	// A reader's larger default font adds on, and is never shrunk.
	assert.equal(rootPx(1920, 20), 20);
	assert.equal(rootPx(3840, 20), 20 + (3840 - 2400) / 240);
}
// Board styles grow with the root, so components.css sizes in rem. Px stay only where a size must not grow: 1px
// hairline borders, radii, outlines and focus halos, the 44px tap-target floor, and Mafs' 5px axis-number gap, which
// the translate turns into 0.3125rem. MarimoEmbed's spinner is not a board.
{
	const css = readText('src/styles/components.css').replace(/\/\*[\s\S]*?\*\//g, '');
	const allowed = [
		/^border(-[a-z-]+)?: 1px (solid|dotted|dashed) /,
		/^border(-[a-z-]+)?-radius: /,
		/^outline(-offset)?: /,
		/^box-shadow: /,
		/^(min-height|min-block-size): 44px;$/,
		/^translate: (0 )?calc\(0\.3125rem - 5px\)( 0)?;$/,
	];
	const strays = css
		.split('\n')
		.map((line) => line.trim())
		.filter((line) => /\dpx\b/.test(line.replaceAll('max(44px, 2.75rem)', '')))
		.filter((line) => !allowed.some((pattern) => pattern.test(line)));
	assert.deepEqual(strays, ['border: 2px solid var(--ms-rule);'], 'components.css sizes in rem (decision 0025)');
}

// ---- FunctionCurve week 3: the published board is unchanged (decision 0026) ----
// The derivatives page's ruler-to-tangent and corner boards were frozen before FunctionCurve grew: every string, slider
// text, announcement, mark and label over the states the week-2 checks enumerate, compared record by record.
{
	const { gunzipSync } = await import('node:zlib');
	const { week2Snapshot, assertRecordSerializable, SNAPSHOT_PATH } = await import('./fixtures/make-function-curve-week2.mjs');
	const { STRIPPED_ATTRIBUTES } = await import('./fixtures/capture-derivatives-islands.mjs');
	const fixture = JSON.parse(gunzipSync(readFileSync(SNAPSHOT_PATH)).toString('utf8'));
	const actual = week2Snapshot();
	assert.deepEqual(actual.counts, fixture.counts, 'the week-2 state counts');
	for (const part of ['drawing', 'covered']) {
		assert.equal(actual[part].length, fixture[part].length, `${part} records`);
		for (let index = 0; index < actual[part].length; index += 1) {
			const where = `${part}[${index}] ${actual[part][index].key}`;
			// The JSON round trip below would turn a −0, NaN or Infinity into another value and hide it: refuse them first.
			assertRecordSerializable(actual[part][index], where);
			assert.deepEqual(JSON.parse(JSON.stringify(actual[part][index])), fixture[part][index], where);
		}
	}
	// The server markup fixture holds the two boards, without the attributes that name built chunks.
	const ssr = readText('scripts/fixtures/derivatives-islands-ssr.html');
	assert.equal(ssr.match(/<astro-island\b/g)?.length, 2, 'the server markup fixture holds two islands');
	for (const attribute of STRIPPED_ATTRIBUTES) assert.ok(!ssr.includes(`${attribute}=`), `the server markup fixture has no ${attribute}`);
}

// ---- FunctionCurve week 3: shared helpers for the new setups' blocks ----
// Every spoken line the week-3 sweeps render, as { setupId, line }, for the board-wide scans that follow them.
const week3SpokenLines = [];
// A label's words for the accessible-name check (R9): lowercased, with signs ("/" too: "4/3" is spoken "4 over 3"),
// punctuation and every superscript and subscript character dropped (digits, signs and letters: "2⁻ᵏ", "log₂", "log₁₀",
// "eˣ"), letters and digits split apart, then split on spaces.
const NAME_TOKEN_DROPPED = /[−+=×·÷≈(),:;\/\u00B2\u00B3\u00B9\u02B0-\u02B8\u02E0-\u02E4\u1D2C-\u1D6A\u1D9B-\u1DBF\u2070-\u209C]/gu;
function nameTokens(text) {
	return text
		.toLowerCase()
		.replace(NAME_TOKEN_DROPPED, ' ')
		.replace(/(\p{L})(\d)/gu, '$1 $2')
		.replace(/(\d)(\p{L})/gu, '$1 $2')
		.split(' ')
		.filter((token) => token !== '');
}

/**
 * The week-2 strip checks on a week-3 panel under a plane (decision 0026): a float preset's slope strip, or the
 * integrals page's area-so-far panel. The name sits inside the panel, misses the y-axis line, the panel's curve and
 * every dot the panel draws; every number fits and misses the curve and the name. `where` names the panel in messages;
 * `name` is its name label; `view` is { x, y } in numbers; `numbers` lists { value, onLeft }; `curveAt(x)` gives the
 * curve's values at x (both sides at a corner, none outside the domain); `markSets` lists the panel's marks in every
 * state it is checked in.
 */
async function checkWeek3Panel({ where, name, view, numbers, curveAt, markSets }) {
	const fcMarks = await import('../src/components/react/functionCurve/marks.ts');
	const fcModel = await import('../src/components/react/functionCurve/model.ts');
	const STRIP_ROOM = 2;
	const boxesMeet = (one, two) => one.left < two.right && two.left < one.right && one.bottom < two.top && two.bottom < one.top;
	const pixelsFromBox = (at, box, scale) => Math.hypot((Math.min(Math.max(at[0], box.left), box.right) - at[0]) / scale.x, (Math.min(Math.max(at[1], box.bottom), box.top) - at[1]) / scale.y);
	/** The x where the panel's curve passes through the box, sampled across it; else null. */
	const curveHits = (box) => {
		for (let step = 0; step <= 200; step += 1) {
			const at = box.left + ((box.right - box.left) * step) / 200;
			if (curveAt(at).some((value) => value >= box.bottom && value <= box.top)) return at;
		}
		return null;
	};
	const [low, high] = view.y;
	const [left, right] = view.x;
	for (const size of [270, 325, 400]) {
		const stripHeight = Math.round(size * 0.25);
		const pixelsPerUnit = stripHeight / (high - low);
		const unitsAcross = (right - left) / size;
		const scale = fcModel.scaleOf([left, right], [low, high], size, stripHeight);
		const drawnName = fcModel.textBox(scale, fcModel.labelTextPoint(scale, name.at, name.attach, fcModel.LABEL_DISTANCE), name.attach, name.text);
		const nameBox = { left: drawnName.left - STRIP_ROOM * scale.x, right: drawnName.right + STRIP_ROOM * scale.x, bottom: drawnName.bottom - STRIP_ROOM * scale.y, top: drawnName.top + STRIP_ROOM * scale.y };
		assert.ok(nameBox.left >= left && nameBox.right <= right && nameBox.top <= high, `"${name.text}" sits inside a ${size}px ${where} panel`);
		assert.ok(nameBox.right < 0 || nameBox.left > 0, `"${name.text}" misses the y-axis line on a ${size}px ${where} panel`);
		const nameHit = curveHits({ ...nameBox, bottom: nameBox.bottom - (fcMarks.WEIGHTS.curve / 2) * scale.y, top: nameBox.top + (fcMarks.WEIGHTS.curve / 2) * scale.y });
		assert.equal(nameHit, null, `"${name.text}" misses the ${where} curve on a ${size}px panel (x = ${nameHit})`);
		for (const marks of markSets) {
			assert.ok(marks.filter((mark) => mark.kind === 'value-dot').length <= 1);
			for (const dot of marks.filter((mark) => mark.kind === 'value-dot' || mark.kind === 'open-dot')) {
				const radius = 6 + (dot.kind === 'open-dot' ? fcMarks.WEIGHTS.openDot / 2 : 0);
				assert.ok(dot.at[1] >= low && dot.at[1] <= high, `the ${dot.kind} at x = ${dot.at[0]} is on the ${where} panel`);
				assert.ok(pixelsFromBox(dot.at, drawnName, scale) >= radius + STRIP_ROOM, `"${name.text}" misses the ${dot.kind} at (${dot.at}) on a ${size}px ${where} panel`);
			}
		}
		for (const { value, onLeft } of numbers) {
			assert.ok((value - low) * pixelsPerUnit >= 5.6 && (high - value) * pixelsPerUnit >= 8.4, `the panel number ${value} fits a ${size}px ${where} panel`);
			const width = fcModel.axisNumber(value).length * 11.5;
			const fromAxis = fcMarks.STRIP_NUMBER_OFFSET - STRIP_ROOM;
			const box = {
				left: (onLeft ? -(fromAxis + width + 2 * STRIP_ROOM) : fromAxis) * unitsAcross,
				right: (onLeft ? -fromAxis : fromAxis + width + 2 * STRIP_ROOM) * unitsAcross,
				bottom: value - (7.1 + STRIP_ROOM) / pixelsPerUnit,
				top: value + (9.9 + STRIP_ROOM) / pixelsPerUnit,
			};
			const hit = curveHits(box);
			assert.equal(hit, null, `the panel number ${value} misses the ${where} curve on a ${size}px panel (x = ${hit})`);
			assert.ok(!boxesMeet(box, nameBox), `the panel number ${value} misses "${name.text}" on a ${size}px ${where} panel`);
		}
	}
}

/** The checks above on a week-3 preset's slope strip: `stripAt(xIndex)` gives its marks with the point at that half-step index. */
async function checkWeek3SlopeStrip(preset, curveView, slopesAt, stripAt) {
	const fcMarks = await import('../src/components/react/functionCurve/marks.ts');
	const fcModel = await import('../src/components/react/functionCurve/model.ts');
	const markSets = [];
	for (let xIndex = curveView.xIndexRange[0]; xIndex <= curveView.xIndexRange[1]; xIndex += 1) markSets.push(stripAt(xIndex));
	await checkWeek3Panel({
		where: `${preset} slope`,
		name: fcMarks.stripNameLabel(curveView),
		view: { x: fcModel.viewNumbers(curveView.view).x, y: curveView.strip.y },
		numbers: curveView.strip.labels.filter((entry) => entry !== 0).map((value) => ({ value, onLeft: curveView.strip.leftNumbers.includes(value) })),
		curveAt: slopesAt,
		markSets,
	});
}

/**
 * Line B's templates on a ruler setup with its own copy (spec rule 2, 5): "≈" marks every rounded number (a float end,
 * or an exact value that needs "p/q ≈ d", as 3ˣ at x = −2), and a rise clause appears when |h| ≥ 0.25 or both ends
 * are exact.
 */
const week3Ruler = {
	model: await import('../src/components/react/functionCurve/model.ts'),
	say: await import('../src/components/react/functionCurve/describe.ts'),
	state: await import('../src/components/react/functionCurve/state.ts'),
};
function assertWeek3LineB(state, where) {
	const { model, say, state: fcState } = week3Ruler;
	const r = model.curveRuler(fcState.curveFor(state), fcState.pointOf(state), fcState.hOf(state));
	const lineB = say.rulerLine(state).visible;
	const floatEnd = r.start.y.kind === 'float' || r.end.y.kind === 'float';
	const long = compareFractions(absoluteFraction(r.run), fraction(1, 4)) >= 0;
	const roundedExact = [r.rise, r.slope].some((n) => n.kind === 'exact' && !terminatesWithin(n.value, 9));
	assert.equal(lineB.includes('≈'), floatEnd || roundedExact, `line B holds ≈ exactly when an end is a float or a value is rounded: ${where}: ${lineB}`);
	assert.equal(lineB.includes(': rise '), long || !floatEnd, `line B has a rise clause exactly when |h| ≥ 0.25 or both ends are exact: ${where}: ${lineB}`);
}

/** A float curve's slope at x as checkWeek3SlopeStrip takes it: none outside its domain. */
const floatSlopesAt = (curve) => (at) => (curve.domain !== null && !(at > curve.domain.above) ? [] : [curve.slope(at)]);

// Where a week-3 table cell may wrap (decision 0026 item 7): only before the "≈" of a "p/q ≈ d" value and before the
// "above" or "below" ending a Miss cell. The sweeps below send every table they build to checkWeek3TableCells, which
// holds each cell to that rule; the block after the setups checks that all seven sent theirs.
const { wrapPieces: week3WrapPieces } = await import('../src/components/react/functionCurve/curveTable.ts');
/** setupId → { cells, wrapping, pieceCounts }, filled by checkWeek3TableCells. */
const week3TableCells = new Map();
const ROUNDED_FRACTION_CELL = /\d\/[\d,]*\d ≈ /;
const MISS_SIDE_CELL = / (above|below)$/;
/** A wrap break is allowed before a piece that starts "≈ " after a fraction, or before a last piece "above"/"below". */
const allowedBreakBefore = (pieces, index) => (pieces[index].startsWith('≈ ') && /\d\/[\d,]*\d$/.test(pieces[index - 1])) || (index === pieces.length - 1 && /^(above|below)$/.test(pieces[index]));
function checkWeek3TableCells(setupId, table) {
	const tally = week3TableCells.get(setupId) ?? { cells: 0, wrapping: 0, pieceCounts: new Set() };
	week3TableCells.set(setupId, tally);
	for (const row of table.rows) {
		for (const cell of row.cells) {
			const { visible } = cell.line;
			const shouldWrap = ROUNDED_FRACTION_CELL.test(visible) || MISS_SIDE_CELL.test(visible);
			tally.cells += 1;
			assert.equal(cell.wraps === true, shouldWrap, `${setupId}: "${visible}" ${shouldWrap ? 'wraps' : 'keeps to one line'}`);
			assert.ok(!('wraps' in cell) || cell.wraps === true, `${setupId}: a cell that keeps to one line has no wraps key: "${visible}"`);
			if (!shouldWrap) continue;
			tally.wrapping += 1;
			const pieces = week3WrapPieces(visible);
			assert.equal(pieces.join(' '), visible, `${setupId}: the pieces of "${visible}" join back to it`);
			for (let index = 1; index < pieces.length; index += 1) assert.ok(allowedBreakBefore(pieces, index), `${setupId}: "${visible}" breaks before "${pieces[index]}"`);
			for (const piece of pieces) assert.ok(piece !== '' && piece === piece.trim(), `${setupId}: "${visible}" has an empty or padded piece`);
			tally.pieceCounts.add(pieces.length);
		}
	}
}

// ---- FunctionCurve week 3: the wrap splitter ----
// The pieces join back to the cell with single spaces; the break falls only before "≈" after a fraction or before a
// final "above"/"below"; a text with neither throws, so a marked cell always has a place to break.
{
	const cases = [
		['−2/27 ≈ −0.0741', ['−2/27', '≈ −0.0741']],
		['2/27 ≈ 0.0741', ['2/27', '≈ 0.0741']],
		['93/16384 ≈ 0.0057', ['93/16384', '≈ 0.0057']],
		['under 0.0001 above', ['under 0.0001', 'above']],
		['4.265625 below', ['4.265625', 'below']],
		['≈ 0.0123 above', ['≈ 0.0123', 'above']],
		['2/27 ≈ 0.0741 above', ['2/27', '≈ 0.0741', 'above']],
		['1/1,024 ≈ 0.001', ['1/1,024', '≈ 0.001']],
	];
	for (const [visible, pieces] of cases) {
		assert.deepEqual(week3WrapPieces(visible), pieces, visible);
		assert.equal(week3WrapPieces(visible).join(' '), visible);
	}
	for (const visible of ['≈ 0.0123', '≈ −0.0005', 'matches', 'none', 'not shown', '0.5', '−23.765625', '1/131072, under 0.0001', '4/3', 'aboveboard', 'above', '0.1 above it']) {
		assert.throws(() => week3WrapPieces(visible), { message: `curveTable.wrapPieces: "${visible}" has no place to break` }, visible);
	}
	const { tableCell, numberCell, exactCell } = await import('../src/components/react/functionCurve/curveTable.ts');
	const fcNumbers = await import('../src/components/react/functionCurve/numbers.ts');
	assert.deepEqual(tableCell({ visible: '0.5', spoken: '0.5' }, false), { line: { visible: '0.5', spoken: '0.5' } }, 'a one-line cell has no wraps key');
	assert.throws(() => tableCell({ visible: '0.5', spoken: '0.5' }, true), { message: 'curveTable.wrapPieces: "0.5" has no place to break' }, 'a cell marked to wrap must have a place to break');
	// numberCell marks exactly the exact values printed "p/q ≈ d": not floats, decimals or "p/q, under 0.0001".
	const F = (numerator, denominator) => ({ numerator, denominator });
	assert.equal(fcNumbers.isRoundedExact(fcNumbers.exactNumber(F(2, 27))), true);
	assert.equal(fcNumbers.isRoundedExact(fcNumbers.exactNumber(F(-2, 27))), true);
	assert.equal(fcNumbers.isRoundedExact(fcNumbers.exactNumber(F(1, 8))), false);
	assert.equal(fcNumbers.isRoundedExact(fcNumbers.exactNumber(F(1, 131072))), false);
	assert.equal(fcNumbers.isRoundedExact(fcNumbers.floatNumber(0.25)), false);
	assert.deepEqual(numberCell(fcNumbers.exactNumber(F(-2, 27))), { line: { visible: '−2/27 ≈ −0.0741', spoken: 'minus 2 over 27, about minus 0.0741' }, wraps: true });
	assert.deepEqual(numberCell(fcNumbers.floatNumber(-0.0005123)), { line: { visible: '≈ −0.0005', spoken: 'about minus 0.0005' } });
	assert.deepEqual(exactCell(F(1, 131072)), { line: { visible: '1/131072, under 0.0001', spoken: '1 over 131072, under 0.0001' } });
	assert.deepEqual(exactCell(F(17, 8)), { line: { visible: '2.125', spoken: '2.125' } });
	const rulerText = await import('../src/components/react/functionCurve/rulerText.ts');
	assert.deepEqual(rulerText.missCell({ kind: 'matches' }), { line: { visible: 'matches', spoken: 'matches' } });
	assert.deepEqual(rulerText.missCell({ kind: 'above', size: fcNumbers.floatNumber(0.00001) }), { line: { visible: 'under 0.0001 above', spoken: 'under 0.0001 above' }, wraps: true });
	assert.deepEqual(rulerText.missCell({ kind: 'below', size: fcNumbers.exactNumber(F(273, 64)) }), { line: { visible: '4.265625 below', spoken: '4.265625 below' }, wraps: true });
}

// ---- FunctionCurve week 3: the number formatter ----
// Exact values print exactly (a decimal up to 9 places, else "p/q ≈ d.dddd"), floats print "≈" and 4 places, and "≈"
// marks every rounded number and only those (decision 0026, spec "Number formatting" rules 1-11).
{
	assert.deepEqual(nameTokens('Gears: 2 · 3x at 0'), ['gears', '2', '3', 'x', 'at', '0']);
	assert.deepEqual(nameTokens('2⁻ᵏ, log₂ 1,000 and log₁₀ eˣ'), ['2', 'log', '1', '000', 'and', 'log', 'e']);
	const F = fraction;
	const { roundedDecimalText } = await import('../src/components/react/boardText.ts');
	const N = await import('../src/components/react/functionCurve/numbers.ts');
	const ex = (n, d) => N.exactNumber(F(n, d)), fl = N.floatNumber;
	const vis = (line) => line.visible;
	// Rule 1
	for (const [n, d, text] of [[0,1,'0'],[1,2,'0.5'],[-3,4,'−0.75'],[105,8,'13.125'],[1024,1,'1,024'],[1048576,1,'1,048,576'],[-6754501,1e9,'−0.006754501']]) assert.equal(vis(N.numberLine(ex(n, d))), text);
	// Rule 2
	for (const [n, d, text] of [[273,1024,'273/1024 ≈ 0.2666'],[8,3,'8/3 ≈ 2.6667'],[2,3,'2/3 ≈ 0.6667'],[1,9,'1/9 ≈ 0.1111'],[16,27,'16/27 ≈ 0.5926'],[8,9,'8/9 ≈ 0.8889'],[2559,8192,'2559/8192 ≈ 0.3124']]) assert.equal(vis(N.numberLine(ex(n, d))), text);
	assert.deepEqual(N.numberLine(ex(273, 1024)), { visible: '273/1024 ≈ 0.2666', spoken: '273 over 1024, about 0.2666' });
	assert.equal(vis(N.sizeLine(ex(1, 131072))), '1/131072, under 0.0001');
	assert.throws(() => N.numberLine(ex(1, 1000003)), /1\/1000003/);
	assert.equal(roundedDecimalText(F(12345, 100000), 4), '0.1235');   // exactly on the half: up
	assert.equal(roundedDecimalText(F(12344, 100000), 4), '0.1234');
	assert.equal(roundedDecimalText(F(-2, 3), 4), '−0.6667');
	assert.equal(roundedDecimalText(F(1, 2048), 4), '0.0005');
	// Rule 3
	assert.deepEqual(N.positionLine(F(4, 3)), { visible: '4/3', spoken: '4 over 3' });
	assert.equal(vis(N.positionLine(F(3, 2))), '1.5');
	assert.throws(() => N.positionLine(F(1, 13)), /1\/13/);
	// Rule 4
	assert.deepEqual(N.numberLine(fl(9.965784284662087)), { visible: '≈ 9.9658', spoken: 'about 9.9658' });
	assert.equal(vis(N.numberLine(fl(1096.6331584284585))), '≈ 1,096.6332');
	assert.deepEqual(N.numberLine(fl(-0.22119921692859512)), { visible: '≈ −0.2212', spoken: 'about minus 0.2212' });
	assert.equal(vis(N.numberLine(fl(0.25000002))), '≈ 0.2500');
	assert.equal(vis(N.sizeLine(fl(4e-5))), 'under 0.0001');
	assert.throws(() => N.numberLine(fl(4e-5)), /rounds to 0/);
	assert.throws(() => N.numberLine(fl(-4e-5)), /rounds to 0/);
	assert.throws(() => N.numberLine(fl(0.12345)), /rounding boundary/);   // R8: within 1e-12 of a 4-place half
	assert.throws(() => N.floatNumber(NaN), /NaN is not a finite number/);
	assert.throws(() => N.numberLine(fl(0)), /rounds to 0/);   // an exact zero is exact; a float 0 is a model bug
	// Rule 6 and 7
	assert.equal(vis(N.equalsLine(ex(3, 1))), '= 3');
	assert.equal(vis(N.equalsLine(ex(1, 9))), '= 1/9 ≈ 0.1111');
	assert.equal(vis(N.equalsLine(fl(9.965784284662087))), '≈ 9.9658');
	assert.deepEqual([ex(3, 1), ex(1, 9), fl(9.965784284662087)].map((n) => N.equalsLine(n).spoken), ['equals 3', 'equals 1 over 9, about 0.1111', 'about 9.9658']);
	assert.deepEqual(N.listLine([fl(1.718281828459045), fl(1.2974425414002564), fl(1.1361016667509656)]), { visible: 'about 1.7183, 1.2974 and 1.1361', spoken: 'about 1.7183, 1.2974 and 1.1361' });
	assert.equal(vis(N.listLine([ex(21, 10), ex(201, 100), ex(2001, 1000)])), '2.1, 2.01 and 2.001');
	assert.throws(() => N.listLine([ex(1, 1), fl(0.5)]), /mixed/);
	// No artifact can print
	for (const v of [0.1 + 0.2, -1e-9 + 1, 123.45678, 1e-3]) { const t = vis(N.numberLine(fl(v))); assert.ok(!/−0(?!\.)|e-|\d\.\d{5}/.test(t), t); }
	// A negative exact value that rounds to 0 throws, as a signed float does (rule 4).
	assert.throws(() => N.numberLine(ex(-1, 131072)), /-1\/131072 rounds to 0/);
	// Edge cases
	assert.equal(roundedDecimalText(F(-12345, 100000), 4), '−0.1235');   // half up on the magnitude
	assert.deepEqual([F(5, 2), F(7, 3), F(-5, 2), F(-1, 3)].map((v) => roundedDecimalText(v, 0)), ['3', '2', '−3', '0']);
	assert.throws(() => N.floatNumber(Infinity), /Infinity is not a finite number/);
	assert.throws(() => N.floatNumber(-Infinity), /-Infinity is not a finite number/);
	assert.throws(() => N.sizeLine(fl(-0.5)), /never negative/);
	assert.throws(() => N.sizeLine(ex(-1, 2)), /never negative/);
	assert.throws(() => N.listLine([]), /empty/);
	assert.deepEqual(N.fractionLine(F(1, 32768)), { visible: '1/32768', spoken: '1 over 32768' });
	assert.throws(() => N.fractionLine(F(1, 1000003)), /1\/1000003/);
	assert.deepEqual(N.numberLine(ex(-1024, 1)), { visible: '−1,024', spoken: 'minus 1,024' });
	assert.deepEqual(N.positionLine(F(-4, 3)), { visible: '−4/3', spoken: 'minus 4 over 3' });
	assert.deepEqual(N.listLine([fl(1.718281828459045)]), { visible: 'about 1.7183', spoken: 'about 1.7183' });
	assert.equal(vis(N.numberLine({ kind: 'exact', value: { numerator: 2, denominator: 6 } })), '1/3 ≈ 0.3333');   // a literal is reduced
}

// ---- FunctionCurve week 3: float curves and erf ----
// The ten float curves, each with its own slope and its declared exact points, and fdlibm's erf against CPython's
// math.erf (decision 0026, spec "Float catalog").
{
	const F = fraction;
	const { erf } = await import('../src/components/react/functionCurve/erf.ts');
	const table = JSON.parse(readText('scripts/fixtures/erf-table.json'));
	assert.equal(table.length, 1201);
	table.forEach((expected, i) => assert.ok(Math.abs(erf((i - 600) / 100) - expected) <= 1e-15, `erf(${(i - 600) / 100})`));
	assert.ok(readText('src/components/react/functionCurve/erf.ts').trimStart().startsWith('/*') && readText('src/components/react/functionCurve/erf.ts').includes('Permission to use, copy, modify, and distribute this'));
	const FC = await import('../src/components/react/functionCurve/floatCurves.ts');
	assert.deepEqual(Object.values(FC.FLOAT_CATALOG).map((f) => [f.id, f.name.visible, f.name.spoken]), [
		['pow2','y = 2ˣ','y equals 2 to the x'], ['pow10','y = 10ˣ','y equals 10 to the x'], ['exp','y = eˣ','y equals e to the x'], ['pow3','y = 3ˣ','y equals 3 to the x'],
		['log2','y = log₂ x','y equals log base 2 of x'], ['log10','y = log₁₀ x','y equals log base 10 of x'], ['log','y = log x','y equals log x'],
		['sigmoid','sigmoid(x)','sigmoid of x'], ['tanh','tanh(x)','tanch of x'], ['gelu','GELU(x)','gelu of x']]);
	const c = FC.FLOAT_CATALOG;
	assert.deepEqual(c.pow2.exactValue(F(-2, 1)), F(1, 4)); assert.deepEqual(c.pow3.exactValue(F(-2, 1)), F(1, 9)); assert.equal(c.pow2.exactValue(F(1, 2)), null);
	assert.deepEqual(c.log2.exactValue(F(1, 2)), F(-1, 1)); assert.deepEqual(c.log10.exactValue(F(1000, 1)), F(3, 1)); assert.equal(c.log10.exactValue(F(2, 1)), null);
	assert.deepEqual(c.log.exactSlope(F(3, 2)), F(2, 3)); assert.deepEqual(c.exp.exactSlope(F(0, 1)), F(1, 1)); assert.equal(c.exp.exactSlope(F(1, 1)), null);
	assert.deepEqual([c.sigmoid, c.tanh, c.gelu].map((f) => [f.exactValue(F(0, 1)), f.exactSlope(F(0, 1))]), [[F(1, 2), F(1, 4)], [F(0, 1), F(1, 1)], [F(0, 1), F(1, 2)]]);
	assert.equal(c.log.domain.above, 0); assert.equal(c.exp.domain, null);
	const broken = { ...c.pow2, exactValue: (x) => (compareFractions(x, F(3, 1)) === 0 ? F(9, 1) : c.pow2.exactValue(x)) };
	assert.throws(() => FC.validateFloatFunction(broken, [F(3, 1)]), /pow2 at x = 3/);
	assert.throws(() => FC.validateFloatFunction(c.log, [F(0, 1)]), /log has no value at x = 0/);
	// Spot values the pages quote
	assert.equal(c.gelu.value(1).toFixed(4), '0.8413'); assert.equal(c.gelu.value(-1).toFixed(4), '-0.1587'); assert.equal(c.gelu.slope(4).toFixed(4), '1.0005');
	// Every curve passes over a grid of halves (the logs over their domain), and the exact points are the declared ones.
	const grid = (from, to, step) => Array.from({ length: Math.round((to - from) / step) + 1 }, (_, index) => F(Math.round((from + index * step) * 4), 4));
	for (const f of Object.values(c)) FC.validateFloatFunction(f, f.domain ? grid(0.25, 4, 0.25) : grid(-3, 3, 0.5));
	assert.deepEqual([c.pow10, c.log2, c.log10].map((f) => f.exactValue(f.id === 'pow10' ? F(-3, 1) : F(1, 64))), [F(1, 1000), F(-6, 1), null]);
	assert.deepEqual([c.log2.exactValue(F(1, 1)), c.log.exactValue(F(1, 1)), c.log.exactValue(F(2, 1)), c.log2.exactValue(F(3, 2))], [F(0, 1), F(0, 1), null, null]);
	assert.throws(() => c.log.exactSlope(F(-1, 2)), /log has no value at x = -0.5/);
	assert.throws(() => FC.validateFloatFunction(c.log2, [F(-1, 1)]), /log2 has no value at x = -1/);
	const badSlope = { ...c.tanh, slope: (x) => 1 - Math.tanh(x) };
	assert.throws(() => FC.validateFloatFunction(badSlope, [F(1, 1)]), /tanh at x = 1: slope/);
	const badExactSlope = { ...c.sigmoid, exactSlope: () => F(1, 2) };
	assert.throws(() => FC.validateFloatFunction(badExactSlope, [F(0, 1)]), /sigmoid at x = 0: exactSlope/);
	assert.ok(Object.is(erf(0), 0) && Object.is(erf(-0), -0), 'erf keeps the sign of zero');
	assert.deepEqual([erf(Infinity), erf(-Infinity), erf(7), erf(-30)], [1, -1, 1, -1]);
	assert.ok(Number.isNaN(erf(NaN)));
}

// ---- FunctionCurve week 3: catalog and model ----
// The composed, area and layer curves join the exact catalog, and rulers, slopes and misses work on any curve, exact
// or float, beside the frozen exact-only ruler and miss (decision 0026, spec "Catalog and model").
{
	const fcFunctions = await import('../src/components/react/functionCurve/functions.ts');
	const fcModel = await import('../src/components/react/functionCurve/model.ts');
	const { CATALOG } = fcFunctions, F = fraction;
	const W = fcFunctions.WEEK3_CATALOG;
	const coeffs = (f) => f.pieces[0].coefficients;
	assert.deepEqual(coeffs(W['chain-whole']), [1, 0, 2, 0, 1].map((n) => F(n, 1)));
	assert.deepEqual(coeffs(W['gears-whole']), [0, 6].map((n) => F(n, 1)));
	assert.deepEqual(coeffs(W['loss-whole']), [9, -12, 4].map((n) => F(n, 1)));
	assert.deepEqual(fcFunctions.integralCoefficients([F(3,1), F(2,1), F(1,1)]), [F(0,1), F(3,1), F(1,1), F(1,3)]);
	assert.deepEqual(fcFunctions.derivativeCoefficients(fcFunctions.integralCoefficients([F(3,1), F(2,1), F(1,1)])), [F(3,1), F(2,1), F(1,1)]);
	const hill = W['beta-hill'];
	assert.deepEqual([[0,1],[0,2],[1,2]].map(([a,b]) => fcFunctions.areaBetween(hill, F(a,1), F(b,1))), [F(5,16), F(1,1), F(11,16)]);
	assert.deepEqual(fcFunctions.areaBetween(W['bowl-area'], F(0,1), F(2,1)), F(8,3));
	// G = (8x³ − 3x⁴)/16 has derivative coefficients equal to the hill's middle piece
	assert.deepEqual(fcFunctions.derivativeCoefficients([0, 0, 0, 8, -3].map((n) => F(n, 16))), hill.pieces[1].coefficients);
	assert.deepEqual(W['chain-whole'].name, { visible: 'y = (x² + 1)²', spoken: 'y equals x squared plus 1, all squared' });
	assert.deepEqual(hill.name, { visible: 'y = ¾x²(2 − x)', spoken: 'y equals three quarters x squared times 2 minus x' });
	for (const v of [-3, -2.5, -2, -1, -0.5, 0, 0.5, 1]) fcFunctions.layerCurve('relu', F(v * 2, 2)); // validates
	assert.throws(() => fcFunctions.compose(CATALOG.relu, CATALOG.square, 'chain-whole', { visible: 'y', spoken: 'y' }, 'x'), /chain-whole needs single-piece curves/);
	// Rulers on any curve
	const FL = (await import('../src/components/react/functionCurve/floatCurves.ts')).FLOAT_CATALOG;
	assert.throws(() => fcModel.curveRuler(FL.log, F(1, 2), F(-1, 2)), (e) => e.message === 'model.ruler: log has no value at x = 0');
	assert.throws(() => fcModel.curveValue(FL.log, F(0, 1)), /log has no value at x = 0/);
	const r = (f, a, h) => fcModel.curveRuler(f, F(...a), F(...h));
	assert.equal(r(FL.pow2, [0,1], [1,1]).slope.kind, 'exact'); assert.equal(r(FL.pow2, [0,1], [-1,1]).slope.kind, 'exact');
	assert.equal(r(FL.pow2, [0,1], [1,2]).slope.kind, 'float');
	assert.deepEqual([FL.sigmoid, FL.tanh, FL.gelu].map((f) => fcModel.curveSlope(f, F(0,1)).value), [F(1,4), F(1,1), F(1,2)].map((v) => ({ kind: 'exact', value: v })));
	assert.equal(fcModel.curveSlope(FL.log, F(7, 2)).value.kind, 'exact');
	// Exact curves give the same Fractions as the frozen ruler
	assert.deepEqual(fcModel.curveRuler(CATALOG.square, F(1,1), F(1,2)).slope, { kind: 'exact', value: fcModel.ruler(CATALOG.square, F(1,1), F(1,2)).slope });

	// Every week-3 entry's names, variables and pieces, as the spec's "Exact catalog additions" table lists them.
	const ints = (...ns) => ns.map((n) => F(n, 1));
	assert.deepEqual(Object.entries(W).map(([key, f]) => [key, f.id, f.variable, f.name.visible, f.name.spoken]), [
		['chain-inner', 'chain-inner', 'x', 'u = x² + 1', 'u equals x squared plus 1'],
		['chain-outer', 'chain-outer', 'u', 'y = u²', 'y equals u squared'],
		['chain-whole', 'chain-whole', 'x', 'y = (x² + 1)²', 'y equals x squared plus 1, all squared'],
		['gears-inner', 'gears-inner', 'x', 'u = 3x', 'u equals 3 x'],
		['gears-outer', 'gears-outer', 'u', 'y = 2u', 'y equals 2 u'],
		['gears-whole', 'gears-whole', 'x', 'y = 6x', 'y equals 6 x'],
		['loss-inner', 'loss-inner', 'w', 'u = 2w', 'u equals 2 w'],
		['loss-outer', 'loss-outer', 'u', 'L = (u − 3)²', 'L equals u minus 3, squared'],
		['loss-whole', 'loss-whole', 'w', 'L = (2w − 3)²', 'L equals 2 w minus 3, squared'],
		['beta-hill', 'beta-hill', 'x', 'y = ¾x²(2 − x)', 'y equals three quarters x squared times 2 minus x'],
		['bowl-area', 'bowl-area', 'x', 'y = x²', 'y equals x squared'],
	]);
	assert.deepEqual([coeffs(W['chain-inner']), coeffs(W['chain-outer']), coeffs(W['gears-inner']), coeffs(W['gears-outer']), coeffs(W['loss-inner']), coeffs(W['loss-outer']), coeffs(W['bowl-area'])],
		[ints(1, 0, 1), ints(0, 0, 1), ints(0, 3), ints(0, 2), ints(0, 2), ints(9, -6, 1), ints(0, 0, 1)]);
	assert.deepEqual(hill.pieces, [
		{ from: null, to: F(0, 1), coefficients: ints(0) },
		{ from: F(0, 1), to: F(2, 1), coefficients: [F(0, 1), F(0, 1), F(3, 2), F(-3, 4)] },
		{ from: F(2, 1), to: null, coefficients: ints(0) },
	]);
	assert.deepEqual(fcFunctions.slopeAt(hill, F(2, 1)), { kind: 'corner', left: F(-3, 1), right: F(0, 1) });
	assert.deepEqual(fcFunctions.slopeAt(hill, F(0, 1)), { kind: 'exact', value: F(0, 1) });
	assert.equal(CATALOG.square.name.visible, 'y = x²', 'CATALOG.square stays as it is');
	assert.ok(Object.values(W).every((f) => f.kind === undefined || f.kind === 'exact'), 'an exact curve is never marked float (R7)');
	// Composition and area edge cases
	const line = (id, variable, ...ns) => ({ id, name: { visible: id, spoken: id }, variable, pieces: [{ from: null, to: null, coefficients: ints(...ns) }] });
	assert.deepEqual(coeffs(fcFunctions.compose(line('chain-outer', 'u', 5), line('chain-inner', 'x', 0, 7), 'chain-whole', { visible: 'y', spoken: 'y' }, 'x')), ints(5), 'a constant outer stays constant');
	assert.deepEqual(coeffs(fcFunctions.compose(line('chain-outer', 'u', 1, 0, 0), line('chain-inner', 'x', 0, 1), 'chain-whole', { visible: 'y', spoken: 'y' }, 'x')), ints(1), 'trailing zero powers are dropped');
	assert.throws(() => fcFunctions.compose(CATALOG.square, CATALOG.abs, 'gears-whole', { visible: 'y', spoken: 'y' }, 'x'), (e) => e.message === 'functions.compose: gears-whole needs single-piece curves');
	assert.deepEqual(fcFunctions.integralCoefficients([]), [F(0, 1)]);
	assert.throws(() => fcFunctions.areaBetween(hill, F(1, 1), F(1, 1)), /beta-hill/);
	assert.throws(() => fcFunctions.areaBetween(hill, F(2, 1), F(1, 1)), /beta-hill/);
	assert.deepEqual([[-1, 0], [-1, 3], [2, 5], [0, 4, 3]].map(([a, b, d = 1]) => fcFunctions.areaBetween(hill, F(a, 1), F(b, d))), [F(0, 1), F(1, 1), F(0, 1), F(16, 27)]);
	assert.deepEqual(fcFunctions.areaBetween(CATALOG.abs, F(-1, 1), F(2, 1)), F(5, 2), 'area over a corner adds both pieces');
	assert.deepEqual(fcFunctions.areaBetween(CATALOG.loss, F(0, 1), F(3, 1)), F(9, 1));
	// The layer curves: values at 0, 1 and 2, corners, and names, over every v the slider reaches.
	const vs = Array.from({ length: 9 }, (_, index) => F(index - 6, 2));
	for (const v of vs) {
		const none = fcFunctions.layerCurve('none', v);
		const relu = fcFunctions.layerCurve('relu', v);
		assert.deepEqual([none.id, relu.id, none.variable, relu.variable], ['layer-none', 'layer-relu', 'x', 'x']);
		assert.deepEqual([0, 1, 2].map((x) => fcFunctions.evaluate(none, F(x, 1))), [F(-v.numerator, v.denominator), F(1, 1), addFractions(F(2, 1), v)], `none at v = ${toNumber(v)}`);
		assert.deepEqual([0, 1, 2].map((x) => fcFunctions.evaluate(relu, F(x, 1))), [F(0, 1), F(1, 1), addFractions(F(2, 1), v)], `relu at v = ${toNumber(v)}`);
		assert.deepEqual(fcFunctions.evaluate(relu, F(-2, 1)), F(0, 1));
		assert.equal(none.pieces.length, 1);
		assert.equal(fcFunctions.slopeAt(relu, F(1, 1)).kind, v.numerator === 0 ? 'exact' : 'corner');
		assert.equal(fcFunctions.slopeAt(relu, F(0, 1)).kind, 'corner');
	}
	const names = (activation) => [F(1, 1), F(0, 1), F(-1, 1), F(-2, 1), F(1, 2), F(-3, 1), F(-5, 2)].map((v) => fcFunctions.layerCurve(activation, v).name);
	assert.deepEqual(names('none'), [
		{ visible: 'y = 2x − 1', spoken: 'y equals 2 x minus 1' },
		{ visible: 'y = x', spoken: 'y equals x' },
		{ visible: 'y = 1', spoken: 'y equals 1' },
		{ visible: 'y = −x + 2', spoken: 'y equals minus x plus 2' },
		{ visible: 'y = 1.5x − 0.5', spoken: 'y equals 1.5 x minus 0.5' },
		{ visible: 'y = −2x + 3', spoken: 'y equals minus 2 x plus 3' },
		{ visible: 'y = −1.5x + 2.5', spoken: 'y equals minus 1.5 x plus 2.5' },
	]);
	assert.deepEqual(names('relu'), [
		{ visible: 'y = ReLU(x) + ReLU(x − 1)', spoken: 'y equals relu of x, plus relu of x minus 1' },
		{ visible: 'y = ReLU(x)', spoken: 'y equals relu of x' },
		{ visible: 'y = ReLU(x) − ReLU(x − 1)', spoken: 'y equals relu of x, minus relu of x minus 1' },
		{ visible: 'y = ReLU(x) − 2 ReLU(x − 1)', spoken: 'y equals relu of x, minus 2 relu of x minus 1' },
		{ visible: 'y = ReLU(x) + 0.5 ReLU(x − 1)', spoken: 'y equals relu of x, plus 0.5 relu of x minus 1' },
		{ visible: 'y = ReLU(x) − 3 ReLU(x − 1)', spoken: 'y equals relu of x, minus 3 relu of x minus 1' },
		{ visible: 'y = ReLU(x) − 2.5 ReLU(x − 1)', spoken: 'y equals relu of x, minus 2.5 relu of x minus 1' },
	]);
	// The model on any curve: domains, values, slopes, rulers and misses.
	assert.deepEqual([fcModel.inDomain(FL.log, F(0, 1)), fcModel.inDomain(FL.log, F(-1, 2)), fcModel.inDomain(FL.log, F(1, 64)), fcModel.inDomain(FL.exp, F(-9, 1)), fcModel.inDomain(CATALOG.cube, F(-9, 1))], [false, false, true, true, true]);
	assert.deepEqual(fcModel.curveValue(CATALOG.cube, F(1, 2)), { kind: 'exact', value: F(1, 8) });
	assert.deepEqual(fcModel.curveValue(FL.pow2, F(-2, 1)), { kind: 'exact', value: F(1, 4) });
	assert.deepEqual(fcModel.curveValue(FL.pow2, F(1, 2)), { kind: 'float', value: Math.SQRT2 });
	assert.throws(() => fcModel.curveValue(FL.log2, F(-1, 1)), (e) => e.message === 'model.curveValue: log2 has no value at x = -1');
	assert.throws(() => fcModel.curveSlope(FL.log, F(0, 1)), /log has no value at x = 0/);
	assert.deepEqual(fcModel.curveSlope(CATALOG.relu, F(0, 1)), { kind: 'corner', left: F(0, 1), right: F(1, 1) });
	assert.deepEqual(fcModel.curveSlope(CATALOG.loss, F(1, 1)), { kind: 'value', value: { kind: 'exact', value: F(-4, 1) } });
	assert.deepEqual(fcModel.curveSlope(FL.exp, F(1, 1)), { kind: 'value', value: { kind: 'float', value: Math.E } });
	assert.deepEqual(fcModel.curveSlope(FL.log, F(7, 2)).value.value, F(2, 7));
	assert.deepEqual(r(FL.pow2, [0, 1], [1, 1]), { start: { x: F(0, 1), y: { kind: 'exact', value: F(1, 1) } }, end: { x: F(1, 1), y: { kind: 'exact', value: F(2, 1) } }, rise: { kind: 'exact', value: F(1, 1) }, run: F(1, 1), slope: { kind: 'exact', value: F(1, 1) } });
	assert.deepEqual(r(FL.pow2, [0, 1], [-1, 1]).slope, { kind: 'exact', value: F(1, 2) });
	const halfStep = r(FL.pow2, [0, 1], [1, 2]);
	assert.deepEqual([halfStep.start.y, halfStep.end.y.kind, halfStep.rise.kind], [{ kind: 'exact', value: F(1, 1) }, 'float', 'float']);
	assert.equal(halfStep.rise.value, Math.SQRT2 - 1);
	assert.equal(halfStep.slope.value, (Math.SQRT2 - 1) / 0.5, 'a float slope is computed from the unrounded values');
	assert.equal(halfStep.slope.value.toFixed(4), '0.8284');
	assert.throws(() => fcModel.curveRuler(FL.sigmoid, F(1, 2), F(0, 1)), (e) => e.message === 'model.ruler: h = 0 on sigmoid at x = 1/2 has no slope');
	assert.throws(() => fcModel.curveRuler(CATALOG.loss, F(1, 1), F(0, 1)), (e) => e.message === 'model.ruler: h = 0 on loss at w = 1 has no slope');
	assert.throws(() => fcModel.curveRuler(FL.log, F(-1, 2), F(1, 1)), (e) => e.message === 'model.ruler: log has no value at x = -1/2');
	for (const [a, h] of [[[1, 1], [1, 2]], [[-1, 2], [-1, 4]], [[3, 1], [1, 1]], [[0, 1], [-1, 1]]]) {
		for (const f of [CATALOG.square, CATALOG.cube, CATALOG.loss, CATALOG.abs]) {
			const frozen = fcModel.ruler(f, F(...a), F(...h));
			const any = fcModel.curveRuler(f, F(...a), F(...h));
			assert.deepEqual(any, { start: { x: frozen.start.x, y: { kind: 'exact', value: frozen.start.y } }, end: { x: frozen.end.x, y: { kind: 'exact', value: frozen.end.y } }, rise: { kind: 'exact', value: frozen.rise }, run: frozen.run, slope: { kind: 'exact', value: frozen.slope } }, `${f.id} at ${a} with h ${h}`);
			const frozenMiss = fcModel.miss(f, F(...a), F(...h));
			const anyMiss = fcModel.curveMiss(f, F(...a), F(...h));
			assert.deepEqual(anyMiss, frozenMiss === null || frozenMiss.kind === 'matches' ? frozenMiss : { kind: frozenMiss.kind, size: { kind: 'exact', value: frozenMiss.size } }, `${f.id} miss at ${a} with h ${h}`);
		}
	}
	assert.equal(fcModel.curveMiss(CATALOG.relu, F(0, 1), F(1, 2)), null, 'no tangent at a corner');
	assert.deepEqual(fcModel.curveMiss(CATALOG.relu, F(1, 1), F(1, 2)), { kind: 'matches' });
	assert.deepEqual(fcModel.curveMiss(FL.pow2, F(0, 1), F(1, 1)).kind, 'above');
	const sigmoidMiss = fcModel.curveMiss(FL.sigmoid, F(0, 1), F(1, 1));
	assert.deepEqual([sigmoidMiss.kind, sigmoidMiss.size.kind], ['below', 'float']);
	assert.equal(sigmoidMiss.size.value, 0.25 - (FL.sigmoid.value(1) - 0.5));
	assert.deepEqual(fcModel.curveMiss(FL.log, F(1, 1), F(1, 1)).kind, 'below');
	assert.ok(fcFunctions.isFloatCurve(FL.gelu) && !fcFunctions.isFloatCurve(CATALOG.relu) && !fcFunctions.isFloatCurve(W['chain-whole']));
}

// ---- FunctionCurve week 3: marks and label layout (decision 0026) ----
// The new mark kinds, the generic label layout and the log scale, on synthetic drawings: labels clear strip outlines,
// reading lines, the area's top edge, target dots and each other on 270, 325 and 400px planes, at every board scale
// (Review Focus 5). The week-2 path stays on its own code (the snapshot block above).
{
	const F = fraction;
	const fcLayout = await import('../src/components/react/functionCurve/labelLayout.ts');
	const fcMarks = await import('../src/components/react/functionCurve/marks.ts');
	const SIZES = [270, 325, 400];
	const linear = { kind: 'linear' };
	const hillPlane = { view: { x: [F(-1, 4), F(9, 4)], y: [F(-3, 20), F(21, 20)] }, equalScale: false, xLines: 0.5, yLines: 0.25, axisNames: null, yScale: linear };
	const style = (color, lineStyle, weight) => ({ color, lineStyle, weight });
	const tag = (text, at, attach) => ({ text, at, attach, color: 'ink', alsoAt: [] });
	const drawing = (plane, marks) => ({ plane, marks, optionalLabel: () => false });
	const touches = (box, from, to) => {
		// A segment against a box, by sampling: fine enough for the axis-parallel and gentle lines used here.
		for (let step = 0; step <= 400; step += 1) {
			const x = from[0] + ((to[0] - from[0]) * step) / 400;
			const y = from[1] + ((to[1] - from[1]) * step) / 400;
			if (x >= box.left && x <= box.right && y >= box.bottom && y <= box.top) return true;
		}
		return false;
	};
	const overlap = (one, two) => one.left < two.right && two.left < one.right && one.bottom < two.top && two.bottom < one.top;

	// A strip outline is a line to clear: the label inside it leaves 'e', where it would cross the right edge.
	// The strip carries the label; the same label on an axis-number mark (no line, no dot) is the strip-free control.
	const stripTag = tag('f(0.5)', [0.5, 0.4], 'e');
	const strip = { kind: 'strip', from: [0, 0], to: [1, 0.75], ...style('ochre', 'dashed', fcMarks.WEIGHTS.strip), label: stripTag };
	const stripFree = { kind: 'axis-number', at: [0.5, 0.4], ...style('ink', 'solid', fcMarks.WEIGHTS.dot), label: stripTag };
	const stripEdges = [[[0, 0], [1, 0]], [[1, 0], [1, 0.75]], [[1, 0.75], [0, 0.75]], [[0, 0.75], [0, 0]]];
	let movedByStrip = 0;
	for (const size of SIZES) {
		const [alone] = fcLayout.layoutLabels(drawing(hillPlane, [stripFree]), size);
		assert.equal(alone.attach, 'e', `${size}px: with nothing near, the label keeps its own side`);
		const [placed] = fcLayout.layoutLabels(drawing(hillPlane, [strip]), size);
		assert.deepEqual(placed.collisions, [], `${size}px: the label clears the strip`);
		for (const [from, to] of stripEdges) assert.ok(!touches(placed.box, from, to), `${size}px: the label crosses the strip edge ${from} to ${to}`);
		// The label's own side, with the 2px every label keeps from a line, reaches the outline on the smallest plane.
		const clearance = { x: 2 * (2.5 / size), y: 2 * (1.2 / size) };
		const padded = { left: alone.box.left - clearance.x, right: alone.box.right + clearance.x, bottom: alone.box.bottom - clearance.y, top: alone.box.top + clearance.y };
		if (stripEdges.some(([from, to]) => touches(padded, from, to))) {
			assert.notEqual(placed.attach, 'e', `${size}px: the outline moved the label`);
			movedByStrip += 1;
		}
	}
	assert.ok(movedByStrip > 0, "the label's own side crosses the outline on some plane, so the outline is tested");

	// A log scale: Doubling plots log₂ y on [−1, 12.75], with the point at night 10 and its two reading lines.
	const fcPlane = await import('../src/components/react/functionCurve/planeModel.ts');
	assert.equal(fcPlane.logY(4096, 2), 12);
	assert.equal(fcPlane.logY(1024, 2), 10);
	assert.equal(fcPlane.logY(1000, 10), 3);
	assert.equal(fcPlane.logY(1, 10), 0);
	assert.equal(fcPlane.logY(Math.E ** 2, Math.E), 2);
	assert.throws(() => fcPlane.logY(0, 2), (error) => error.message === 'planeModel.logY: 0 has no logarithm');
	assert.throws(() => fcPlane.logY(-4, 2), /-4 has no logarithm/);
	assert.throws(() => fcPlane.logY(8, 1), /base 1/);
	const doublingScale = { kind: 'log', base: 2, gridlines: Array.from({ length: 13 }, (_, k) => 2 ** k), labeled: [1, 4, 16, 64, 256, 1024, 4096] };
	const doublingPlane = { view: { x: [F(-1, 2), F(25, 2)], y: [F(-1, 1), F(51, 4)] }, equalScale: false, xLines: 2, yLines: 1, axisNames: null, yScale: doublingScale };
	const night10 = [10, fcPlane.logY(1024, 2)];
	const readingLines = [
		{ kind: 'reading-line', from: night10, to: [10, 0], ...style('muted', 'dotted', fcMarks.WEIGHTS.readingLine) },
		{ kind: 'reading-line', from: night10, to: [0, night10[1]], ...style('muted', 'dotted', fcMarks.WEIGHTS.readingLine) },
	];
	const jarCurve = { kind: 'float-curve', curve: 'pow2', of: 'value', domain: [-0.5, 12.5], ...style('ink', 'solid', fcMarks.WEIGHTS.curve) };
	const jarPoint = { kind: 'point', at: night10, movable: true, ...style('ochre', 'solid', fcMarks.WEIGHTS.dot) };
	const gridlineLabels = fcPlane.gridlineLabelMarks(doublingPlane);
	assert.deepEqual(gridlineLabels.map((mark) => [mark.kind, mark.y, mark.color]), doublingScale.labeled.map((y) => ['gridline-label', y, 'axis']));
	// The brief's case: the point and its reading lines. The curve joins below, on the planes where "1" has room.
	const jar = drawing(doublingPlane, [...readingLines, jarPoint, ...gridlineLabels]);
	for (const size of SIZES) {
		const labels = fcLayout.layoutLabels(jar, size);
		assert.deepEqual(labels.map((label) => label.text), ['1', '4', '16', '64', '256', '1,024', '4,096'], `${size}px: every labeled gridline is placed, through numberLine`);
		assert.ok(labels.every((label) => label.color === 'axis'), `${size}px: gridline labels take the axes' color`);
		labels.forEach((label, index) => {
			assert.deepEqual(label.collisions, [], `${size}px: "${label.text}" collides with ${label.collisions.join(', ')}`);
			const value = doublingScale.labeled[index];
			assert.ok(label.box.bottom <= fcPlane.logY(value, 2) + 1 && label.box.top >= fcPlane.logY(value, 2) - 1, `${size}px: "${label.text}" sits by its gridline`);
			for (const line of readingLines) assert.ok(!touches(label.box, line.from, line.to), `${size}px: "${label.text}" crosses a reading line`);
			const scale = { x: 13 / size, y: 13.75 / size };
			const nearestX = Math.min(Math.max(night10[0], label.box.left), label.box.right);
			const nearestY = Math.min(Math.max(night10[1], label.box.bottom), label.box.top);
			assert.ok(Math.hypot((nearestX - night10[0]) / scale.x, (nearestY - night10[1]) / scale.y) > 15, `${size}px: "${label.text}" covers the point`);
			for (const other of labels.slice(index + 1)) assert.ok(!overlap(label.box, other.box), `${size}px: "${label.text}" and "${other.text}" overlap`);
		});
		// The horizontal reading line runs along 1,024's gridline, so it moved that label off its own side.
		const unread = fcLayout.layoutLabels(drawing(doublingPlane, [jarPoint, ...gridlineLabels]), size);
		assert.equal(unread[5].attach, 'e', `${size}px: without reading lines "1,024" sits right of the axis on its gridline`);
		assert.notEqual(labels[5].attach, 'e', `${size}px: the reading line moved "1,024"`);
		// Mafs numbers nothing on a log y axis; the nights stay numbered.
		assert.deepEqual(fcLayout.numberedValuesFor(jar, size), { x: [2, 4, 6, 8, 10, 12], y: [] });
	}
	// With 2ˣ drawn (log₂ 2ˣ = x, through the origin) the curve crosses every spot above the axis for "1", so the jar's
	// Doubling log view starts at −1.5, not −1, leaving "1" room below the axis on a 270px plane: every label is clear at
	// every size (the jar's own block checks every state).
	const { JAR_PRESETS } = await import('../src/components/react/functionCurveJar/jarSetups.ts');
	const jarLogPlane = JAR_PRESETS.doubling.logPlane;
	assert.deepEqual(jarLogPlane.yScale, doublingScale);
	const jarWithCurve = drawing(jarLogPlane, [jarCurve, ...readingLines, jarPoint, ...fcPlane.gridlineLabelMarks(jarLogPlane)]);
	for (const size of SIZES) assert.deepEqual(fcLayout.layoutLabels(jarWithCurve, size).flatMap((label) => label.collisions), [], `${size}px`);
	assert.throws(() => fcLayout.layoutLabels(drawing(hillPlane, gridlineLabels), 325), /gridline label 1 needs a log scale/);
	assert.throws(() => fcPlane.gridlineLabelMarks(hillPlane), /needs a log scale/);
	const tenfold = { ...doublingPlane, yScale: { kind: 'log', base: 10, gridlines: [1, 10, 100, 1000], labeled: [1, 10, 100, 1000] } };
	assert.deepEqual(fcLayout.layoutLabels(drawing(tenfold, fcPlane.gridlineLabelMarks(tenfold)), 270).map((label) => label.text), ['1', '10', '100', '1,000']);
	const halfGridline = { ...doublingPlane, yScale: { ...doublingScale, labeled: [1.5] } };
	assert.throws(() => fcLayout.layoutLabels(drawing(halfGridline, fcPlane.gridlineLabelMarks(halfGridline)), 270), /gridline label 1.5 is not a whole number/);

	// The area's top edge and a target dot are obstacles too; a target dot hides the axis number under it.
	const hillArea = { kind: 'area', pieces: [{ coefficients: [F(0, 1), F(0, 1), F(3, 2), F(-3, 4)], domain: [0, 2] }], ...style('ochre', 'solid', fcMarks.WEIGHTS.area) };
	const overHill = { kind: 'axis-number', at: [1, 0.8], ...style('ink', 'solid', fcMarks.WEIGHTS.dot), label: tag('top', [1, 0.8], 's') };
	assert.equal(fcLayout.layoutLabels(drawing(hillPlane, [overHill]), 325)[0].attach, 's');
	const [aboveArea] = fcLayout.layoutLabels(drawing(hillPlane, [hillArea, overHill]), 325);
	assert.deepEqual(aboveArea.collisions, []);
	assert.notEqual(aboveArea.attach, 's', "the area's top edge moved the label");
	const target = { kind: 'target-dot', at: [1.5, 0.5], ...style('ink', 'solid', fcMarks.WEIGHTS.targetDot) };
	const [aim] = fcLayout.layoutLabels(drawing(hillPlane, [{ ...target, label: tag('aim', [1.5, 0.5], 'e') }]), 325);
	assert.deepEqual(aim.collisions, []);
	assert.equal(aim.attach, 'e', "a target dot's own label keeps its side");
	assert.ok(Math.abs((aim.box.left - 1.5) * (325 / 2.5) - (6 + 3 + 2)) < 1e-9, 'a target dot is a dot of radius 6: its label starts past it');
	// Another mark's label that would sit on a target dot moves off it.
	const underTarget = { kind: 'top-tick', at: [1.5, 0], ...style('ink', 'solid', fcMarks.WEIGHTS.tick), label: tag('aim', [1.5, 0], 'n') };
	assert.equal(fcLayout.layoutLabels(drawing(hillPlane, [underTarget]), 325)[0].attach, 'n');
	const [offTarget] = fcLayout.layoutLabels(drawing(hillPlane, [{ ...target, at: [1.5, 0.07] }, underTarget]), 325);
	assert.deepEqual(offTarget.collisions, []);
	assert.notEqual(offTarget.attach, 'n', 'a target dot is an obstacle');
	assert.deepEqual(fcLayout.numberedValuesFor(drawing(hillPlane, []), 325), { x: [0.5, 1, 1.5, 2], y: [0.25, 0.5, 0.75, 1] });
	assert.deepEqual(fcLayout.numberedValuesFor(drawing(hillPlane, [{ ...target, at: [0.5, 0] }]), 325).x, [1, 1.5, 2], 'a target dot on the axis hides its number');
	// The plotted curve and a reading line never strike an axis number (ruling 25): the curve is the subject, and a
	// reading line points at its number on purpose. Here a reading line runs across the y number 0.5 and sigmoid passes
	// through the same number's box, and every number stays.
	const acrossHalf = { kind: 'reading-line', from: [1, 0.5], to: [0, 0.5], ...style('muted', 'dotted', fcMarks.WEIGHTS.readingLine) };
	const sigmoidCurve = { kind: 'float-curve', curve: 'sigmoid', of: 'value', domain: [-0.25, 2.25], ...style('ink', 'solid', fcMarks.WEIGHTS.curve) };
	assert.deepEqual(fcLayout.numberedValuesFor(drawing(hillPlane, [acrossHalf, sigmoidCurve]), 325), { x: [0.5, 1, 1.5, 2], y: [0.25, 0.5, 0.75, 1] }, 'a reading line and the curve leave the number they cross');
	// Axis numbers from 1,000 on are grouped, as every board number is; smaller ones read as before.
	const { axisNumber } = await import('../src/components/react/functionCurve/model.ts');
	assert.deepEqual([1000, 4000, 1200, -2000, 999, 12, -3, 0.25, -0.5, 1200.5, -1000.25].map(axisNumber), ['1,000', '4,000', '1,200', '−2,000', '999', '12', '−3', '0.25', '−0.5', '1,200.5', '−1,000.25']);
	assert.throws(() => axisNumber(1e21), /1e\+21 has no plain decimal form/);
	// A labeled tick on the x-axis: its label starts past the tick's end, and the tick is drawn from the layout's size.
	const tick = { kind: 'top-tick', at: [4 / 3, 0], ...style('ink', 'solid', fcMarks.WEIGHTS.tick), label: tag('To', [4 / 3, 0], 'n') };
	const [tickLabel] = fcLayout.layoutLabels(drawing(hillPlane, [tick]), 325);
	assert.deepEqual(tickLabel.collisions, []);
	const [tickLow, tickHigh] = fcPlane.tickEnds(tick, hillPlane.view, 325);
	assert.deepEqual([tickLow[0], tickHigh[0]], [4 / 3, 4 / 3]);
	assert.ok(Math.abs((tickHigh[1] - tickLow[1]) * (325 / 1.2) - 2 * fcPlane.TICK_HALF_LENGTH) < 1e-9, 'the tick is TICK_HALF_LENGTH base px each side of the axis');
	assert.ok(tickLabel.box.bottom > tickHigh[1], 'the tick label clears the tick');
	// The area is drawn from its top edge back along the axis, and a log curve starts below the view.
	const outline = fcPlane.areaOutline(hillArea);
	assert.deepEqual([outline[0], outline.at(-2), outline.at(-1)], [[0, 0], [2, 0], [0, 0]]);
	assert.ok(Math.abs(outline[1 + 48][1] - 0.75) < 1e-12, 'the top edge passes the hill at x = 1');
	const logView = { x: [F(-1, 2), F(9, 2)], y: [F(-5, 2), F(2, 1)] };
	const logCurve = { kind: 'float-curve', curve: 'log', of: 'value', domain: [-0.5, 4.5], ...style('ink', 'solid', fcMarks.WEIGHTS.curve) };
	const [logStart, logEnd] = fcPlane.drawnDomain(logCurve, logView);
	assert.ok(Math.abs(logStart - Math.exp(-3.5)) < 1e-15 && logEnd === 4.5, 'log x enters from b^(y_min − 1), below the view');
	assert.deepEqual(fcPlane.drawnDomain({ ...logCurve, curve: 'log2' }, logView), [2 ** -3.5, 4.5]);
	assert.deepEqual(fcPlane.drawnDomain({ ...logCurve, domain: [0.5, 4.5] }, logView), [0.5, 4.5], 'a domain that starts inside the view is kept');
	const slopeView = { x: [F(-1, 2), F(9, 2)], y: [F(-1, 2), F(5, 2)] };
	const [slopeStart] = fcPlane.drawnDomain({ ...logCurve, of: 'slope' }, slopeView);
	assert.ok(Math.abs(slopeStart - 1 / 3.5) < 1e-15, "log x's slope 1/x enters from above the view");
	assert.deepEqual(fcPlane.drawnDomain(jarCurve, doublingPlane.view), [-0.5, 12.5]);
	const sample = fcPlane.floatCurveY(jarCurve, doublingScale);
	assert.deepEqual([sample(0), sample(10), sample(12)], [0, 10, 12], 'on a log plane 2ˣ plots as a straight line');
	assert.equal(fcPlane.floatCurveY({ ...jarCurve, of: 'slope' }, linear)(0), Math.LN2);

	// Scale invariance (Review Focus 5): the boards lay out at layoutPlaneSize(drawn size, scale).
	const { layoutPlaneSize } = await import('../src/components/react/boardScale.ts');
	for (const d of [jar, jarWithCurve, drawing(hillPlane, [strip]), drawing(hillPlane, [hillArea, overHill, tick])]) {
		for (const s of [1, 1.25, 1.5]) {
			assert.deepEqual(fcLayout.layoutLabels(d, layoutPlaneSize(325 * s, s)), fcLayout.layoutLabels(d, 325), `scale ${s}`);
			assert.deepEqual(fcLayout.numberedValuesFor(d, layoutPlaneSize(325 * s, s)), fcLayout.numberedValuesFor(d, 325), `scale ${s}`);
		}
	}

	// An optional label with no clear spot is dropped; a required one is kept with what it touches.
	const crowded = [{ ...strip, label: tag('the strip height is 0.5625', [0.5, 0.4], 'e') }];
	assert.deepEqual(fcLayout.layoutLabels({ ...drawing(hillPlane, crowded), optionalLabel: () => true }, 270), []);
	assert.ok(fcLayout.layoutLabels(drawing(hillPlane, crowded), 270)[0].collisions.length > 0);

	// The new weights; the week-2 ones are unchanged.
	assert.deepEqual(fcMarks.WEIGHTS, { curve: 2.5, ruler: 2.5, tangent: 3, leg: 2, cornerLine: 3, ground: 1.5, dot: 0, openDot: 2, strip: 2, area: 0, targetDot: 2, readingLine: 1.5, tick: 2 });

	// The area's fill: --ms-attention at the CSS fill opacity over --ms-board, in both themes. The ink curve keeps 3:1
	// over the blend (WCAG 1.4.11); check:design checks tokens, not blends.
	const { palette } = await import('../src/design/palette.mjs');
	const { contrastRatio, parseHex } = await import('./lib/color.mjs');
	const css = readText('src/styles/components.css');
	const areaRule = css.match(/\n\.ms-fncurve-area \{([^}]*)\}/);
	assert.ok(areaRule, 'components.css styles .ms-fncurve-area');
	const opacity = Number(areaRule[1].match(/fill-opacity: ([\d.]+);/)[1]);
	assert.equal(opacity, 0.28);
	const toHex = (channels) => `#${channels.map((channel) => Math.round(channel * 255).toString(16).padStart(2, '0')).join('')}`;
	for (const theme of ['light', 'dark']) {
		const colors = palette[theme];
		const blend = toHex(parseHex(colors.attention).map((channel, index) => channel * opacity + parseHex(colors.board)[index] * (1 - opacity)));
		assert.ok(contrastRatio(colors.boardInk, blend) >= 3, `${theme}: the ink curve over the area is ${contrastRatio(colors.boardInk, blend).toFixed(2)}:1`);
	}
	// The hatch replaces the fill in forced colors, inside the last forced-colors block (the week-2 assert reads it).
	assert.ok(/\n\.ms-fncurve-area-hatch \{\s*display: none;\s*\}/.test(css), 'the hatch is hidden normally');
	assert.ok(/\ntd\.ms-fncurve-wrap \{\s*white-space: normal;\s*\}/.test(css), 'a wrapping cell wraps');
	assert.ok(css.indexOf('\ntd.ms-fncurve-wrap') > css.indexOf('\n.ms-fncurve-table td:last-child'), 'the wrap rule follows the nowrap cell rule');
	const forced = css.slice(css.lastIndexOf('@media (forced-colors: active)'));
	assert.ok(/\.ms-fncurve-area \{\s*display: none;\s*\}/.test(forced) && /\.ms-fncurve-area-hatch \{\s*display: inline;\s*\}/.test(forced), 'forced colors swap the fill for the hatch');
	assert.ok(/\.ms-fncurve-hatch-line \{\s*stroke: Highlight;\s*\}/.test(forced), "the hatch's lines are Highlight");

	// The drawing: DrawnPlane lays out at the base size, gives each area its own pattern id, and draws the area as two
	// paths; the table takes a CurveTable and holds no control.
	const curvePlane = readText('src/components/react/functionCurve/CurvePlane.tsx');
	assert.ok(curvePlane.includes('export function DrawnPlane('), 'CurvePlane.tsx exports DrawnPlane');
	assert.ok(curvePlane.includes('layoutLabels(drawing, layoutSize, numbered)') && curvePlane.includes('const numbered = numberedValuesFor(drawing, layoutSize);'), 'DrawnPlane lays out at the base size, working out the numbered values once');
	assert.ok(curvePlane.includes('useId()') && curvePlane.includes('className="ms-fncurve-area"') && curvePlane.includes('className="ms-fncurve-area-hatch"'), 'the area is a fill and a hatch, its pattern id from useId');
	assert.ok(readText('src/components/react/functionCurve/SlopeStrip.tsx').includes('export function DrawnStrip('), 'SlopeStrip.tsx exports DrawnStrip');
	const tables = readText('src/components/react/functionCurve/CurveTables.tsx');
	for (const token of ['<button', '<input', '<select', '<textarea', 'tabIndex', 'onFocus', 'onKeyDown', 'onClick']) assert.ok(!tables.includes(token), `CurveTables holds ${token}`);
	assert.ok(tables.includes('export default function CurveTables({ table }: { table: CurveTable })'));
	assert.ok(readText('src/components/react/FunctionCurve.tsx').includes('<CurveTables table={rulerTable(state)} />'));
	// rulerTable is the frozen headers and rows as a CurveTable.
	const fcState = await import('../src/components/react/functionCurve/state.ts');
	const fcSay = await import('../src/components/react/functionCurve/describe.ts');
	const opening = fcState.initialState('ruler-to-tangent');
	const table = fcSay.rulerTable(opening);
	const headers = fcSay.tableHeaders(opening);
	assert.deepEqual(table.caption, headers.caption);
	assert.deepEqual(table.columns, headers.columns.map((column) => ({ visible: column, spoken: column })));
	assert.deepEqual(table.rows, fcSay.tableRows(opening).map((row) => ({ key: String(row.hIndex), header: row.header, cells: row.cells.map((line) => ({ line })) })));
}

// ---- FunctionCurve week 3: the ruler family ----
// The published setups read their curve and view through one preset record, and every island checks that its setup
// belongs to its family. The new validation rules run only on setups that declare their own copy.
{
	const F = fraction;
	const { CATALOG } = await import('../src/components/react/functionCurve/functions.ts');
	const { FLOAT_CATALOG } = await import('../src/components/react/functionCurve/floatCurves.ts');
	const fcSetups = await import('../src/components/react/functionCurve/setups.ts');
	const fcState = await import('../src/components/react/functionCurve/state.ts');
	const fcSay = await import('../src/components/react/functionCurve/describe.ts');
	const fcInitial = fcState.initialState;
	const S = fcSetups;
	assert.equal(S.rulerPresetOf('bowl').view, S.CURVE_VIEWS.square); // the same object
	assert.equal(S.rulerPresetOf('hinge').curve, CATALOG.relu);
	assert.deepEqual(S.rulerPresetOf('loss').name, CATALOG.loss.name);
	assert.throws(() => S.assertSetupFamily('FunctionCurveArea', 'area', 'exp-slope'), (e) => e.message === 'FunctionCurveArea: setup "exp-slope" belongs to FunctionCurve');
	assert.throws(() => S.assertSetupFamily('FunctionCurve', 'rulers', 'slice'), (e) => e.message === 'FunctionCurve: unknown setup "slice"');
	S.assertSetupFamily('FunctionCurve', 'rulers', 'corner');
	assert.deepEqual(Object.keys(S.SETUP_FAMILIES).sort(), ['activation-slopes', 'area-so-far', 'chain-of-rulers', 'corner', 'doubling-jar', 'exp-slope', 'ruler-to-tangent', 'stack-layers', 'strips-to-area']);
	assert.equal(fcSay.guessSpokenLabel(fcInitial('ruler-to-tangent')), undefined);

	// Every week-2 preset's record: its own label and point, and the week-2 curve and view objects.
	for (const [id, preset] of Object.entries(S.PRESETS)) {
		const record = S.rulerPresetOf(id);
		assert.equal(record.label, preset.label, id);
		assert.equal(record.curve, CATALOG[preset.curve], id);
		assert.equal(record.view, S.CURVE_VIEWS[preset.curve], id);
		assert.equal(record.xIndex, preset.xIndex, id);
		assert.equal(record.name, CATALOG[preset.curve].name, id);
	}
	assert.deepEqual(Object.keys(S.WEEK3_RULER_PRESETS), ['base-e', 'base-2', 'base-3', 'log', 'sigmoid', 'tanh', 'gelu', 'relu-activation']);
	assert.deepEqual(S.ISLAND_OF, { rulers: 'FunctionCurve', chain: 'FunctionCurveChain', area: 'FunctionCurveArea', layers: 'FunctionCurveLayers', jar: 'FunctionCurveJar' });
	assert.throws(() => S.assertSetupFamily('FunctionCurve', 'rulers', 'doubling-jar'), (e) => e.message === 'FunctionCurve: setup "doubling-jar" belongs to FunctionCurveJar');

	// The controls the board draws, in tray order: the opening of both setups and states after Check.
	const R2T = 'ruler-to-tangent';
	const run = (setupId, ...actions) => actions.reduce(fcState.reducer, fcInitial(setupId));
	assert.deepEqual(fcSay.controlsFor(fcInitial(R2T)), ['guess', 'h', 'show-as', 'check', 'table']);
	assert.deepEqual(fcSay.controlsFor(fcInitial('corner')), ['h', 'choice', 'show-as', 'check', 'table']);
	assert.deepEqual(fcSay.controlsFor(run(R2T, { type: 'guess', index: 8 }, { type: 'check' })), ['point', 'h', 'show-as', 'check', 'presets', 'table']);
	const cornerChecked = run('corner', { type: 'choice', choice: 'two' }, { type: 'check' });
	assert.deepEqual(fcSay.controlsFor(cornerChecked), ['point', 'h', 'show-as', 'check', 'presets', 'lines', 'table']);
	assert.deepEqual(fcSay.controlsFor(fcState.reducer(cornerChecked, { type: 'lines', on: true })), ['point', 'h', 'show-as', 'check', 'presets', 'lines', 'line-slope', 'table']);
	assert.deepEqual(fcSay.controlsFor(fcState.reducer(cornerChecked, { type: 'preset', id: 'smooth' })), ['point', 'h', 'show-as', 'check', 'presets', 'table']);
	// Week-2 curves have no domain, so the ruler ladder is the frozen one, untrimmed.
	assert.equal(fcState.allowedHIndices(fcInitial(R2T)), S.PRE_CHECK_H_INDICES);
	assert.equal(fcState.allowedHIndices(cornerChecked), S.ALL_H_INDICES);

	// validateSetup's new rules, on a synthetic setup that declares its copy: log x on [−0.5, 4.5] × [−2.5, 2].
	{
		const log = FLOAT_CATALOG.log;
		const logView = {
			view: { x: [F(-1, 2), F(9, 2)], y: [F(-5, 2), F(2, 1)] },
			equalScale: false,
			xLines: 1,
			yLines: 1,
			axisNames: null,
			xIndexRange: [4, 8],
			strip: { y: [-2.5, 2.5], labels: [-2, 0, 2], leftNumbers: [], nameSpot: 'top-left' },
		};
		const logPreset = { id: 'log-test', label: 'Log', curve: log, xIndex: 4, view: logView, name: log.name };
		const setup = {
			...S.SETUPS[R2T],
			id: 'synthetic',
			presets: ['log-test'],
			openingPreset: 'log-test',
			guess: { maxIndex: 8, openingIndex: 0, answerIndex: 2 },
			guessStep: F(1, 4),
			stages: ['ruler', 'tangent', 'slope-curve'],
			openingStage: 'ruler',
			copy: 'exp-slope',
		};
		const withView = (patch) => ({ 'log-test': { ...logPreset, view: { ...logView, ...patch } } });
		const grids = { presets: { 'log-test': logPreset } };
		S.validateSetup(setup, grids);
		const fails = (patch, presets, message) =>
			assert.throws(() => S.validateSetup({ ...setup, ...patch }, { presets }), (error) => error.message === `FunctionCurve setup "synthetic": ${message}`);
		fails({ guess: { ...setup.guess, answerIndex: 10 } }, grids.presets, 'the answer 2.5 is not on the guess grid');
		fails({}, withView({ xIndexRange: [0, 8] }), 'preset "log-test" can put the point outside its curve\'s domain, at 0');
		// Rulers that reach x ≤ 0 are left out, so the rule fails where a point has no ruler left on one side: on a ladder of
		// ±1 only, x = 0.5 has none on the left. With the full ladder x = 0.5 keeps −0.25 to −0.001 and passes.
		const leaves = (grids2, message) => assert.throws(() => S.validateSetup(setup, grids2), (error) => error.message === `FunctionCurve setup "synthetic": ${message}`);
		leaves({ ladder: [F(-1, 1), F(1, 1)], preCheck: [0, 1], presets: withView({ xIndexRange: [1, 8] }) }, 'preset "log-test" leaves no ruler on the left at 0.5');
		S.validateSetup(setup, { presets: withView({ xIndexRange: [1, 8] }) });
		// Before Check only the long rulers are offered at the opening point: from x = 0.5 the pre-Check rulers −1, −0.5
		// and 1 leave none on the left, though the full ladder after Check would.
		leaves({ preCheck: [0, 1, 11], presets: { 'log-test': { ...logPreset, xIndex: 1, view: { ...logView, xIndexRange: [1, 8] } } } }, 'preset "log-test" leaves no ruler on the left at 0.5');
		leaves({ preCheck: [0, 1, 2, 10], presets: { 'log-test': { ...logPreset, xIndex: 1, view: { ...logView, xIndexRange: [1, 8] } } } }, "opens on a ruler it doesn't offer");
		fails({ guessStep: F(1, 13) }, grids.presets, 'a grid position 1/13 has no exact decimal and a denominator over 12');
		// The same setup without its own copy keeps to the week-2 rules.
		const { copy: _copy, ...withoutCopy } = setup;
		S.validateSetup({ ...withoutCopy, guessStep: F(1, 13) }, grids);
	}
}

// ---- FunctionCurve week 3: what a left-out ruler label still says (ruling 17) ----
const week3RulerMarks = await import('../src/components/react/functionCurve/marks.ts');
/**
 * True when what a left-out ruler label says is still on screen in words (ruling 17): the point's two coordinates as
 * line A writes them ("x = 1," then "y ≈ 2.7183." or "y = 2." at its end), the rise or run as line B writes it
 * ("rise ≈ 0.4055 over", "over run 1,"), or, for the tangent's name, a stage that draws the tangent with its slope
 * in line C (Tangent, or Slope curve, which draws it too).
 */
function floatStillSaid(state, mark) {
	const { say, state: fcState } = week3Ruler;
	const lineA = say.pointLine(state).visible;
	const lineB = say.rulerLine(state).visible;
	const { text } = mark.label;
	switch (mark.kind) {
		// The tangent's name says no number, so `mark` has nothing to match: what must be on screen is a stage that draws
		// the tangent and line C with its slope. Slope curve counts as well as Tangent, as ruling 17's "selected stage"
		// reads; if the owner limits it to Tangent (ruling 16), Slope curve's left-out names need a layout fix instead.
		case 'tangent':
			return state.checked && week3RulerMarks.drawsTangent(state) && say.tangentLine(state) !== null;
		case 'run-leg':
			return lineB.includes(` over ${text}, `);
		case 'rise-leg':
			return lineB.includes(`: ${text} over `);
		case 'point': {
			const [x, y] = text.slice(1, -1).split(', ');
			const variable = fcState.curveFor(state).variable;
			return lineA.includes(` ${variable} = ${x},`) && lineA.endsWith(y.startsWith('≈') ? ` y ${y}.` : ` y = ${y}.`);
		}
		default:
			return false;
	}
}

/**
 * Ruling 17 over every reachable state at every size and scale: a left-out label is optional and still said, and every
 * placed label stays on the plane. Returns the collisions found and the number of layouts run.
 */
function checkLeftOutLabels(reachable, { sizes, scales, labeledOf, viewOf, placedOf, optionalOf, stillSaid, describe, collisionKey }) {
	const { model } = week3Ruler;
	const collisions = new Set();
	let layouts = 0;
	for (const state of reachable) {
		const labeled = labeledOf(state);
		const { x, y } = model.viewNumbers(viewOf(state));
		for (const size of sizes) {
			for (const scale of scales) {
				const where = `${describe(state)} on a ${size}px plane at scale ${scale}`;
				const placed = placedOf(state, size, scale);
				// Texts are counted, not set: when two marks share a text and one is left out, the layout doesn't say which, so
				// both must be optional and still said.
				const placedCount = textCounts(placed.map((label) => label.text));
				const labeledCount = textCounts(labeled.map((mark) => mark.label.text));
				for (const mark of labeled.filter((entry) => (placedCount.get(entry.label.text) ?? 0) < labeledCount.get(entry.label.text))) {
					assert.ok(optionalOf(state, mark), `a required label gives way: "${mark.label.text}": ${where}`);
					assert.ok(stillSaid(state, mark), `"${mark.label.text}" gives way but isn't said in a readout: ${where}`);
				}
				const marginX = (model.LABEL_EDGE_MARGIN * (x[1] - x[0])) / size - 1e-9;
				const marginY = (model.LABEL_EDGE_MARGIN * (y[1] - y[0])) / size - 1e-9;
				for (const label of placed) {
					if (label.collisions.length > 0) collisions.add(`${collisionKey(state)} ${size}px "${label.text}" touches ${label.collisions.join(', ')}`);
					const { box } = label;
					assert.ok(box.left >= x[0] + marginX && box.right <= x[1] - marginX && box.bottom >= y[0] + marginY && box.top <= y[1] - marginY, `"${label.text}" stays on the plane: ${where}`);
				}
				layouts += 1;
			}
		}
	}
	return { collisions: [...collisions], layouts };
}

/** How many times each text occurs. */
function textCounts(texts) {
	const counts = new Map();
	for (const text of texts) counts.set(text, (counts.get(text) ?? 0) + 1);
	return counts;
}

/** A ruler setup's state in a collision key ("log x=2 h#9 slide"), and with Check's side in an assert message. */
const rulerStateKey = (state) => `${state.preset} x=${state.xIndex / 2} h#${state.hIndex} ${state.stage}`;
const rulerStateWhere = (state) => `${state.checked ? 'after' : 'before'} ${rulerStateKey(state)}`;

/** One call of `make` per state object: checkLeftOutLabels asks for a state's drawing many times. */
function oncePerState(make) {
	const made = new Map();
	return (state) => {
		if (!made.has(state)) made.set(state, make(state));
		return made.get(state);
	};
}

// ---- FunctionCurve week 3: exp-slope ----
// Logarithms board 2: rulers on eˣ, 2ˣ, 3ˣ and log x. Every pinned string, the templates over the whole grid, the Log
// preset's trimmed ladder (R10), the spoiler scan before Check (Review Focus 4), one ochre mark, and the labels of the
// page's pinned states (Review Focus 5).
{
	const F = fraction;
	const fcSetups = await import('../src/components/react/functionCurve/setups.ts');
	const fcState = await import('../src/components/react/functionCurve/state.ts');
	const fcSay = await import('../src/components/react/functionCurve/describe.ts');
	const fcMarks = await import('../src/components/react/functionCurve/marks.ts');
	const fcLayout = await import('../src/components/react/functionCurve/labelLayout.ts');
	const fcModel = await import('../src/components/react/functionCurve/model.ts');
	const floatCopy = await import('../src/components/react/functionCurve/floatRulerCopy.ts');
	const fcNumbers = await import('../src/components/react/functionCurve/numbers.ts');
	const { FLOAT_CATALOG } = await import('../src/components/react/functionCurve/floatCurves.ts');
	const EXP = 'exp-slope';
	const start = fcState.initialState(EXP);
	const run = (...actions) => actions.reduce(fcState.reducer, start);
	/** A state after Check, with the given fields; every combination used here is one the reducer can reach. */
	const after = (patch) => ({ ...start, checked: true, ...patch });
	const hAt = (n, d) => fcSetups.H_LADDER.findIndex((h) => compareFractions(h, F(n, d)) === 0);
	const pair = (visible, spoken = visible) => ({ visible, spoken });
	const text = (value) => fcModel.numberText(value);
	const PASS = [{ type: 'guess', index: 4 }, { type: 'check' }];
	const PRESET_IDS = ['base-e', 'base-2', 'base-3', 'log'];

	// The setup and its presets, as the brief gives them.
	const setup = fcSetups.SETUPS[EXP];
	assert.deepEqual(
		[setup.presets, setup.openingPreset, setup.checkMode, setup.guess, setup.guessStep, setup.stages, setup.waitsForCheck, setup.openingStage, setup.copy, setup.guessLabel],
		[PRESET_IDS, 'base-e', 'retry', { maxIndex: 8, openingIndex: 0, answerIndex: 4 }, F(1, 4), ['ruler', 'tangent', 'slope-curve'], ['tangent', 'slope-curve'], 'ruler', 'exp-slope', pair('Your slope at x = 0', 'Your slope at x equals 0')],
	);
	const presetRecord = (id) => {
		const preset = fcSetups.rulerPresetOf(id);
		const { view, xLines, yLines, xIndexRange } = preset.view;
		return [preset.label, preset.curve.id, preset.xIndex, fcModel.viewNumbers(view), xLines, yLines, xIndexRange, preset.name];
	};
	const powerView = { x: [-2.5, 2.5], y: [-1.25, 10.75] };
	assert.deepEqual(PRESET_IDS.map(presetRecord), [
		[pair('Base e: eˣ at 0', 'Base e: e to the x at 0'), 'exp', 0, powerView, 1, 2, [-4, 4], FLOAT_CATALOG.exp.name],
		[pair('Base 2: 2ˣ at 0', 'Base 2: 2 to the x at 0'), 'pow2', 0, powerView, 1, 2, [-4, 4], FLOAT_CATALOG.pow2.name],
		[pair('Base 3: 3ˣ at 0', 'Base 3: 3 to the x at 0'), 'pow3', 0, powerView, 1, 2, [-4, 4], FLOAT_CATALOG.pow3.name],
		[pair('Log: log x at 2'), 'log', 4, { x: [-0.5, 4.5], y: [-2.5, 2] }, 1, 1, [1, 8], FLOAT_CATALOG.log.name],
	]);
	for (const name of ['statusLine', 'boardLabel', 'guessLabel', 'feedbackLine', 'tangentLine', 'tableFoldBody', 'ladderNote']) assert.equal(typeof floatCopy[name], 'function', `floatRulerCopy.${name}`);
	fcSetups.assertSetupFamily('FunctionCurve', 'rulers', EXP);

	// ---- Before Check ----
	assert.deepEqual(fcSay.statusLine(start), pair('Find the slope exactly at x = 0: try rulers on both sides, set your guess, then press Check.', 'Find the slope exactly at x equals 0: try rulers on both sides, set your guess, then press Check.'));
	assert.deepEqual(
		fcSay.boardLabel(start),
		pair(
			'The curve y = eˣ with a ruler from x = 0. Choose the ruler with the Ruler length h slider, set Your slope at x = 0, then press Check.',
			'The curve y equals e to the x with a ruler from x equals 0. Choose the ruler with the Ruler length h slider, set Your slope at x equals 0, then press Check.',
		),
	);
	assert.deepEqual(
		fcSay.boardLabel(after({ xIndex: 2 })),
		pair('The curve y = eˣ with a ruler from x = 1. Move the point with the Point x slider and choose the ruler with Ruler length h.', 'The curve y equals e to the x with a ruler from x equals 1. Move the point with the Point x slider and choose the ruler with Ruler length h.'),
	);
	assert.deepEqual(fcSay.pointLine(start), pair('Point: x = 0, y = 1.', 'Point: x equals 0, y equals 1.'));
	const preCheckRulers = {
		'1': 'Ruler to x = 1: rise ≈ 1.7183 over run 1, slope ≈ 1.7183.',
		'0.5': 'Ruler to x = 0.5: rise ≈ 0.6487 over run 0.5, slope ≈ 1.2974.',
		'0.25': 'Ruler to x = 0.25: rise ≈ 0.2840 over run 0.25, slope ≈ 1.1361.',
		'−0.25': 'Ruler to x = −0.25: rise ≈ −0.2212 over run −0.25, slope ≈ 0.8848.',
		'−0.5': 'Ruler to x = −0.5: rise ≈ −0.3935 over run −0.5, slope ≈ 0.7869.',
		'−1': 'Ruler to x = −1: rise ≈ −0.6321 over run −1, slope ≈ 0.6321.',
	};
	assert.deepEqual(Object.fromEntries(fcSetups.PRE_CHECK_H_INDICES.map((hIndex) => [text(fcSetups.H_LADDER[hIndex]), fcSay.rulerLine({ ...start, hIndex }).visible])), preCheckRulers);
	assert.equal(fcSay.rulerLine({ ...start, hIndex: hAt(1, 2) }).spoken, 'Ruler to x equals 0.5: rise about 0.6487 over run 0.5, slope about 1.2974.');
	assert.deepEqual(fcSay.hNote(start), pair('h = 0 is left out: rise 0 over run 0 has no value. Shorter rulers appear after Check.', 'h equals 0 is left out: rise 0 over run 0 has no value. Shorter rulers appear after Check.'));
	// The guess slider: its label, its accessible name ("<label>, <spokenLabel>", TraySlider) and its own value only.
	assert.equal(fcSay.guessLabel(start), 'Your slope at x = 0');
	assert.equal(`${fcSay.guessLabel(start)}, ${fcSay.guessSpokenLabel(start)}`, 'Your slope at x = 0, Your slope at x equals 0');
	const guessTexts = Array.from({ length: 9 }, (_, index) => fcSay.guessFormatFor(start)(index));
	assert.deepEqual(guessTexts, ['0', '0.25', '0.5', '0.75', '1', '1.25', '1.5', '1.75', '2']);
	assert.deepEqual(Array.from({ length: 9 }, (_, index) => fcSay.guessDescriptionFor(start)(index)), guessTexts.map((value) => `your slope ${value}`));
	assert.equal(fcSay.guessDescriptionFor(start)(5), 'your slope 1.25');
	assert.equal(fcSay.announcementFor(run({ type: 'guess', index: 5 }), { type: 'guess', index: 5 }), 'Your slope at x equals 0: 1.25.');
	// The published setup keeps its frozen slider texts, the very same functions.
	assert.equal(fcSay.guessFormatFor(fcState.initialState('ruler-to-tangent')), fcSay.guessFormat);
	assert.equal(fcSay.guessDescriptionFor(fcState.initialState('ruler-to-tangent')), fcSay.guessDescription);
	assert.deepEqual(fcSay.controlsFor(start), ['guess', 'h', 'check', 'table'], 'no Point x, Show as or presets before Check');
	assert.deepEqual(fcSay.presetsFor(start), []);
	assert.deepEqual(['ruler', 'tangent', 'slope-curve'].filter((stage) => fcState.stageAllowed(start, stage)), ['ruler']);
	// The table before Check.
	assert.deepEqual(fcSay.tableHeaders(start).caption, pair('Rulers of length h from x = 0 on y = eˣ', 'Rulers of length h from x equals 0 on y equals e to the x'));
	assert.deepEqual(fcSay.tableHeaders(start).columns, ['h', 'Rise', 'Slope']);
	assert.deepEqual(
		fcSay.tableFoldBody(start),
		pair('It lists the 6 rulers from x = 0, with their rise and slope. Values with ≈ are rounded to 4 decimal places.', 'It lists the 6 rulers from x equals 0, with their rise and slope. Values said with about are rounded to 4 decimal places.'),
	);
	assert.deepEqual(
		fcSay.tableRows(start).map((row) => [row.header.visible, ...row.cells.map((cell) => cell.visible)]),
		[
			['−1', '≈ −0.6321', '≈ 0.6321'],
			['−0.5', '≈ −0.3935', '≈ 0.7869'],
			['−0.25', '≈ −0.2212', '≈ 0.8848'],
			['0.25', '≈ 0.2840', '≈ 1.1361'],
			['0.5', '≈ 0.6487', '≈ 1.2974'],
			['1 (shown)', '≈ 1.7183', '≈ 1.7183'],
		],
	);

	// ---- Check ----
	const evidence = 'Rulers to the right gave about 1.7183, 1.2974 and 1.1361; rulers to the left gave about 0.6321, 0.7869 and 0.8848. Both sides close in on 1, the curve\'s height at x';
	assert.deepEqual(fcSay.feedbackLine(run(...PASS)), pair(`Yes, 1. ${evidence} = 0.`, `Yes, 1. ${evidence} equals 0.`));
	const twoMisses = [{ type: 'guess', index: 5 }, { type: 'check' }, { type: 'guess', index: 6 }, { type: 'check' }];
	const shown = run(...twoMisses, { type: 'show-answer' });
	assert.equal(shown.guessIndex, 4);
	assert.deepEqual(fcSay.feedbackLine(shown), pair(`Here it is: 1. ${evidence} = 0.`, `Here it is: 1. ${evidence} equals 0.`));
	assert.deepEqual(
		fcSay.feedbackLine(run(...twoMisses.slice(0, 2))),
		pair('Not yet: 1.25 is not where the rulers close in. The slope at x = 0 sits between the left and right rulers.', 'Not yet: 1.25 is not where the rulers close in. The slope at x equals 0 sits between the left and right rulers.'),
	);
	assert.equal(fcSay.feedbackLine(run(...twoMisses)).visible, 'Not yet: 1.5 is not where the rulers close in. The slope at x = 0 sits between the left and right rulers. You can now show the answer.');
	assert.equal(fcSay.feedbackLine(run({ type: 'guess', index: 5 }, { type: 'check' }, { type: 'guess', index: 6 })), null, 'a change of guess clears the miss');

	// ---- After Check ----
	assert.deepEqual(fcSay.controlsFor(run(...PASS)), ['point', 'h', 'show-as', 'check', 'presets', 'table']);
	assert.deepEqual(fcSay.presetsFor(run(...PASS)).map((entry) => entry.label), PRESET_IDS.map((id) => fcSetups.rulerPresetOf(id).label));
	assert.equal(fcSay.hNote(run(...PASS)).visible, 'h = 0 is left out: rise 0 over run 0 has no value.');
	const ruler = (patch) => fcSay.rulerLine(after(patch)).visible;
	// Short float rulers state the slope only (rule 5).
	assert.deepEqual(
		[[1, 10], [1, 100], [1, 1000], [-1, 1000], [-1, 100], [-1, 10]].map((h) => ruler({ hIndex: hAt(...h) })),
		[
			'Ruler to x = 0.1: slope ≈ 1.0517.',
			'Ruler to x = 0.01: slope ≈ 1.0050.',
			'Ruler to x = 0.001: slope ≈ 1.0005.',
			'Ruler to x = −0.001: slope ≈ 0.9995.',
			'Ruler to x = −0.01: slope ≈ 0.9950.',
			'Ruler to x = −0.1: slope ≈ 0.9516.',
		],
	);
	assert.equal(fcSay.rulerLine(after({ hIndex: hAt(1, 100) })).spoken, 'Ruler to x equals 0.01: slope about 1.0050.');
	// Exact rulers on a float curve: both ends of 2ˣ exact at whole x.
	assert.deepEqual(
		[[1, 1], [-1, 1], [1, 2]].map((h) => ruler({ preset: 'base-2', hIndex: hAt(...h) })),
		['Ruler to x = 1: rise 1 over run 1, slope 1.', 'Ruler to x = −1: rise −0.5 over run −1, slope 0.5.', 'Ruler to x = 0.5: rise ≈ 0.4142 over run 0.5, slope ≈ 0.8284.'],
	);
	assert.deepEqual(fcSay.pointLine(after({ xIndex: 2 })), pair('Point: x = 1, y ≈ 2.7183.', 'Point: x equals 1, y about 2.7183.'));
	assert.deepEqual(fcSay.pointLine(after({ preset: 'base-3', xIndex: -4 })), pair('Point: x = −2, y = 1/9 ≈ 0.1111.', 'Point: x equals minus 2, y equals 1 over 9, about 0.1111.'));
	// Line C in Tangent: the slope beside the height, then 0020's comparison with the ruler.
	const tangent = (patch) => fcSay.tangentLine(after({ stage: 'tangent', hIndex: hAt(1, 1), ...patch }));
	assert.deepEqual(
		tangent({ xIndex: 2 }),
		pair(
			"Tangent at x = 1: slope ≈ 2.7183, the same as the height ≈ 2.7183. This ruler's slope, ≈ 4.6708, is ≈ 1.9525 above it.",
			"Tangent at x equals 1: slope about 2.7183, the same as the height about 2.7183. This ruler's slope, about 4.6708, is about 1.9525 above it.",
		),
	);
	const opens = (patch, expected) => {
		const said = tangent(patch).visible;
		assert.ok(said.startsWith(`${expected} This ruler's slope, `), `"${said}" starts "${expected}"`);
	};
	opens({ xIndex: 0 }, 'Tangent at x = 0: slope 1, the same as the height 1.');
	opens({ preset: 'base-2', xIndex: 2 }, 'Tangent at x = 1: slope ≈ 1.3863, which is ≈ 0.6931 times the height 2.');
	opens({ preset: 'base-2', xIndex: 0 }, 'Tangent at x = 0: slope ≈ 0.6931, which is ≈ 0.6931 times the height 1.');
	opens({ preset: 'base-2', xIndex: 1 }, 'Tangent at x = 0.5: slope ≈ 0.9803, which is ≈ 0.6931 times the height ≈ 1.4142.');
	opens({ preset: 'base-3', xIndex: 2 }, 'Tangent at x = 1: slope ≈ 3.2958, which is ≈ 1.0986 times the height 3.');
	opens({ preset: 'log', xIndex: 4 }, 'Tangent at x = 2: slope 0.5, which is 1 ÷ 2.');
	opens({ preset: 'log', xIndex: 3 }, 'Tangent at x = 1.5: slope 2/3 ≈ 0.6667, which is 1 ÷ 1.5.');
	assert.ok(tangent({ preset: 'log', xIndex: 3 }).spoken.startsWith('Tangent at x equals 1.5: slope 2 over 3, about 0.6667, which is 1 divided by 1.5.'));
	assert.ok(tangent({ preset: 'base-2', xIndex: 2 }).spoken.startsWith('Tangent at x equals 1: slope about 1.3863, which is about 0.6931 times the height 2.'));
	// A miss under 0.00005 reads "under 0.0001": log x at 4 with h = 0.001.
	assert.ok(tangent({ preset: 'log', xIndex: 8, hIndex: hAt(1, 1000) }).visible.endsWith(' is under 0.0001 below it.'));
	// Line C in Slope curve.
	const slopeCurve = (patch) => fcSay.tangentLine(after({ stage: 'slope-curve', ...patch }));
	assert.deepEqual(slopeCurve({ xIndex: 2 }), pair('Slope curve: at x = 1 the slope of y = eˣ is ≈ 2.7183, its own height.', 'Slope curve: at x equals 1 the slope of y equals e to the x is about 2.7183, its own height.'));
	assert.equal(slopeCurve({ xIndex: 0 }).visible, 'Slope curve: at x = 0 the slope of y = eˣ is 1, its own height.');
	assert.equal(slopeCurve({ preset: 'base-2', xIndex: 2 }).visible, 'Slope curve: at x = 1 the slope of y = 2ˣ is ≈ 1.3863.');
	assert.equal(slopeCurve({ preset: 'base-3', xIndex: 2 }).visible, 'Slope curve: at x = 1 the slope of y = 3ˣ is ≈ 3.2958.');
	assert.deepEqual(slopeCurve({ preset: 'log', xIndex: 8 }), pair('Slope curve: at x = 4 the slope of y = log x is 0.25, which is 1 ÷ 4.', 'Slope curve: at x equals 4 the slope of y equals log x is 0.25, which is 1 divided by 4.'));
	// Log's rulers at 2, right side long to short, then the left.
	assert.deepEqual(
		[[1, 1], [1, 2], [1, 4], [-1, 4], [-1, 2], [-1, 1]].map((h) => ruler({ preset: 'log', xIndex: 4, hIndex: hAt(...h) }).replace(/^.*slope /, '')),
		['≈ 0.4055.', '≈ 0.4463.', '≈ 0.4711.', '≈ 0.5341.', '≈ 0.5754.', '≈ 0.6931.'],
	);
	// The edge sentence for a float end.
	assert.deepEqual(
		fcSay.edgeLine(after({ xIndex: 4, hIndex: hAt(1, 1) })),
		pair("The ruler's other end, (3, ≈ 20.0855), is off the board.", "The ruler's other end, at x equals 3, y about 20.0855, is off the board."),
	);
	// Slider value texts after Check: 0020's, with float heights.
	assert.equal(fcSay.pointFormat(2), '1');
	assert.equal(fcSay.pointDescription(after({}))(2), 'x equals 1, y about 2.7183');
	{
		const state = after({ xIndex: 2 });
		const position = fcState.allowedHIndices(state).indexOf(hAt(1, 2));
		assert.equal(fcSay.hDescription(state)(position), 'h equals 0.5, ruler to x equals 1.5');
		assert.equal(fcSay.hFormat(state)(position), '0.5');
	}
	// The table after Check: short rows read "not shown" in the Rise cell, and the body says so.
	{
		const state = after({});
		const rows = fcSay.tableRows(state);
		assert.equal(rows.length, 12);
		for (const row of rows) {
			const short = compareFractions(absoluteFraction(fcSetups.H_LADDER[row.hIndex]), F(1, 4)) < 0;
			assert.equal(row.cells[0].visible === 'not shown', short, row.header.visible);
		}
		assert.deepEqual(
			fcSay.tableFoldBody(state),
			pair(
				'It lists the 12 rulers from x = 0, with their rise and slope; rises are shown for rulers of length 0.25 or more. Values with ≈ are rounded to 4 decimal places.',
				'It lists the 12 rulers from x equals 0, with their rise and slope; rises are shown for rulers of length 0.25 or more. Values said with about are rounded to 4 decimal places.',
			),
		);
		const withMiss = after({ stage: 'tangent' });
		assert.deepEqual(fcSay.tableHeaders(withMiss).columns, ['h', 'Slope', 'Miss']);
		assert.equal(fcSay.tableFoldBody(withMiss).visible, "It lists the 12 rulers from x = 0, with their slope and how far each misses the tangent's slope. Values with ≈ are rounded to 4 decimal places.");
		assert.equal(fcSay.tableFoldBody(after({ preset: 'log', xIndex: 1 })).visible.split(',')[0], 'It lists the 10 rulers from x = 0.5');
	}

	// ---- The Log preset's trimmed ladder (R10) ----
	const allowedTexts = (state) => fcState.allowedHIndices(state).map((index) => text(fcSetups.H_LADDER[index]));
	const atHalf = after({ preset: 'log', xIndex: 1, hIndex: hAt(-1, 4) });
	assert.deepEqual(allowedTexts(atHalf), ['−0.25', '−0.1', '−0.01', '−0.001', '0.001', '0.01', '0.1', '0.25', '0.5', '1']);
	assert.deepEqual(allowedTexts(atHalf).filter((value) => Math.abs(Number(value.replace('−', '-'))) >= 0.25), ['−0.25', '0.25', '0.5', '1']);
	assert.deepEqual(allowedTexts(after({ preset: 'log', xIndex: 2 })), fcSetups.H_LADDER.map(text).filter((value) => value !== '−1'));
	assert.deepEqual(
		fcSay.hNote(atHalf),
		pair(
			'h = 0 is left out: rise 0 over run 0 has no value. Rulers that reach x = 0 or below are left out: log has no value there.',
			'h equals 0 is left out: rise 0 over run 0 has no value. Rulers that reach x equals 0 or below are left out: log has no value there.',
		),
	);
	assert.equal(fcSay.hNote(after({ preset: 'log', xIndex: 4 })).visible, 'h = 0 is left out: rise 0 over run 0 has no value.');
	// No reachable point or ruler end lies at x ≤ 0.
	for (let xIndex = 1; xIndex <= 8; xIndex += 1) {
		const state = after({ preset: 'log', xIndex });
		assert.ok(toNumber(fcState.pointOf(state)) > 0);
		for (const hIndex of fcState.allowedHIndices(state)) assert.ok(toNumber(addFractions(fcState.pointOf(state), fcSetups.H_LADDER[hIndex])) > 0, `log at ${xIndex / 2}, h#${hIndex}`);
	}
	// A point move that leaves h out moves it to the longest allowed ruler on the same side, with a notice said once.
	{
		const onLog = run(...PASS, { type: 'preset', id: 'log' }, { type: 'point', xIndex: 3 }, { type: 'h', index: hAt(-1, 1) });
		assert.deepEqual([onLog.xIndex, onLog.hIndex, onLog.notice], [3, hAt(-1, 1), null]);
		const moved = fcState.reducer(onLog, { type: 'point', xIndex: 1 });
		assert.deepEqual([moved.xIndex, moved.hIndex, moved.notice], [1, hAt(-1, 4), 'log-ladder']);
		assert.equal(fcState.hPosition(moved), 0);
		const notice = pair('Showing h = −0.25: rulers that reach x = 0 or below are left out.', 'Showing h equals minus 0.25: rulers that reach x equals 0 or below are left out.');
		assert.deepEqual(fcSay.noticeLine(moved), notice);
		assert.ok(fcSay.announcementFor(moved, { type: 'point', xIndex: 1 }).startsWith(`${notice.spoken} Point: x equals 0.5`));
		// A move that continues the same burst keeps it; the next action clears it.
		assert.equal(fcState.reducer(moved, { type: 'point', xIndex: 2, continues: true }).notice, 'log-ladder');
		assert.equal(fcState.reducer(moved, { type: 'table', open: true }).notice, null);
		assert.equal(fcState.reducer(moved, { type: 'point', xIndex: 2 }).notice, null);
		// A move that keeps h allowed raises nothing; a right-side h is never trimmed.
		const right = fcState.reducer({ ...onLog, hIndex: hAt(1, 1) }, { type: 'point', xIndex: 1 });
		assert.deepEqual([right.hIndex, right.notice], [hAt(1, 1), null]);
		// The h slider's position is never −1 in any reachable state.
		for (let xIndex = 1; xIndex <= 8; xIndex += 1) {
			for (const hIndex of fcSetups.ALL_H_INDICES) {
				const landed = fcState.reducer({ ...onLog, hIndex: hIndex <= 5 ? hAt(-1, 4) : hIndex }, { type: 'point', xIndex });
				const back = fcState.reducer({ ...onLog, xIndex: 4, hIndex }, { type: 'point', xIndex });
				for (const state of [landed, back]) assert.ok(fcState.hPosition(state) >= 0, `h has a slider position at log x = ${xIndex / 2}, h#${hIndex}`);
			}
		}
	}

	// ---- Templates over the whole grid, every string rendered (R8, Review Focus 2) ----
	const spokenOf = [];
	const reachable = [];
	for (const hIndex of fcSetups.PRE_CHECK_H_INDICES) reachable.push({ ...start, hIndex });
	for (const preset of PRESET_IDS) {
		const [low, high] = fcSetups.rulerPresetOf(preset).view.xIndexRange;
		for (let xIndex = low; xIndex <= high; xIndex += 1) {
			for (const hIndex of fcState.allowedHIndices(after({ preset, xIndex }))) {
				for (const stage of setup.stages) reachable.push(after({ preset, xIndex, hIndex, stage }));
			}
		}
	}
	assert.ok(reachable.length > 900, `enumerated ${reachable.length} exp-slope states`);
	for (const state of reachable) {
		checkWeek3TableCells('exp-slope', fcSay.rulerTable(state));
		const where = `${state.preset} x=${state.xIndex / 2} h#${state.hIndex} ${state.stage} checked=${state.checked}`;
		assertWeek3LineB(state, where);
		const lines = [
			fcSay.statusLine(state),
			fcSay.boardLabel(state),
			fcSay.hNote(state),
			...fcSay.readoutLines(state),
			fcSay.feedbackLine(state),
			fcSay.noticeLine(state),
			fcSay.tableHeaders(state).caption,
			fcSay.tableFoldBody(state),
			...fcSay.tableRows(state).flatMap((row) => [row.header, ...row.cells]),
		].filter(Boolean);
		spokenOf.push(...lines.map((entry) => entry.spoken));
		spokenOf.push(...fcState.allowedHIndices(state).map((_, position) => fcSay.hDescription(state)(position)), fcSay.pointDescription(state)(state.xIndex));
		for (const action of [{ type: 'h', index: state.hIndex }, { type: 'point', xIndex: state.xIndex }, { type: 'stage', stage: state.stage }]) spokenOf.push(fcSay.announcementFor(state, action));
		fcMarks.planeMarks(state);
		fcMarks.stripMarks(state);
	}
	// Spoken lines say their symbols in words.
	for (const said of spokenOf) {
		assert.ok(!/[≈÷×·²ˣ₂₁₀¾]|\d\/\d/.test(said), `a spoken line holds a symbol: "${said}"`);
		assert.ok(!said.replaceAll(' (shown)', '').includes('('), `a spoken line holds a bracket: "${said}"`);
		week3SpokenLines.push({ setupId: EXP, line: said });
	}

	// ---- Spoilers before Check (Review Focus 4) ----
	{
		const BANS = [/tangent/i, /derivative/i, /close in/, /Slope curve/, /′/, /height/, /same as/, /log/i, /1\/x/, /Base 2/, /Base 3/, /Log:/];
		const MISS_BANS = BANS.filter((ban) => ban.source !== 'close in');
		const CONTROL_TEXT = { guess: (state) => [fcSay.guessLabel(state), fcSay.guessSpokenLabel(state)], h: () => [fcSay.CONTROL_LABELS.h], check: () => [fcSay.CONTROL_LABELS.check, fcSay.CONTROL_LABELS.showAnswer], table: () => ['Table view'] };
		/** Every string a covered board shows or speaks, but the guess slider's own value text and what follows a commit. */
		const coveredStrings = (state) => {
			const pairs = [fcSay.statusLine(state), fcSay.boardLabel(state), fcSay.hNote(state), ...fcSay.readoutLines(state), fcSay.noticeLine(state), fcSay.tableHeaders(state).caption, fcSay.tableFoldBody(state)].filter(Boolean);
			const texts = pairs.flatMap((entry) => [entry.visible, entry.spoken]);
			texts.push(...fcSay.tableHeaders(state).columns, ...fcSay.tableRows(state).flatMap((row) => [row.header, ...row.cells].flatMap((entry) => [entry.visible, entry.spoken])));
			texts.push(...fcSay.controlsFor(state).flatMap((control) => CONTROL_TEXT[control](state)));
			texts.push(...fcState.allowedHIndices(state).flatMap((_, position) => [fcSay.hFormat(state)(position), fcSay.hDescription(state)(position)]));
			texts.push(...[...fcMarks.planeMarks(state), ...fcMarks.stripMarks(state)].flatMap((mark) => (mark.label ? [mark.label.text] : [])));
			for (const action of [{ type: 'h', index: state.hIndex }, { type: 'table', open: true }, { type: 'table', open: false }, { type: 'reset' }]) {
				const said = fcSay.announcementFor(state, action);
				if (said) texts.push(said);
			}
			return texts;
		};
		let covered = 0;
		let missesShown = 0;
		for (const misses of [0, 1, 2]) {
			const missActions = Array.from({ length: misses }, () => [{ type: 'guess', index: 1 }, { type: 'check' }]).flat();
			for (const hIndex of fcSetups.PRE_CHECK_H_INDICES) {
				for (let guessIndex = 0; guessIndex <= 8; guessIndex += 1) {
					for (const open of [false, true]) {
						const state = run(...missActions, { type: 'h', index: hIndex }, { type: 'table', open }, { type: 'guess', index: guessIndex });
						assert.equal(state.checked, false);
						assert.deepEqual(fcSay.controlsFor(state), ['guess', 'h', 'check', 'table'], 'no presets, Point x or stages before Check');
						for (const said of coveredStrings(state)) for (const ban of BANS) assert.ok(!ban.test(said), `exp-slope before Check says ${ban}: "${said}"`);
						// No slope field equals 1: line B's slope and the table's Slope cells.
						const r = fcModel.curveRuler(fcState.curveFor(state), fcState.pointOf(state), fcState.hOf(state));
						assert.notEqual(fcNumbers.numberLine(r.slope).visible, '1');
						const slopeColumn = fcSay.tableHeaders(state).columns.indexOf('Slope') - 1;
						for (const row of fcSay.tableRows(state)) assert.notEqual(row.cells[slopeColumn].visible, '1');
						// The guess's own texts, then a miss after one more Check: its verdict and Check's announcement under the
						// bans that still apply after a commit (a miss may say "close in"), never the answer 1, and the board with
						// the miss showing under every ban.
						const where = `misses=${misses} h#${hIndex} guess#${guessIndex} table=${open}`;
						const guessOwn = [fcSay.guessFormatFor(state)(guessIndex), fcSay.guessDescriptionFor(state)(guessIndex), fcSay.announcementFor(state, { type: 'guess', index: guessIndex })];
						for (const said of guessOwn) for (const ban of BANS) assert.ok(!ban.test(said), `the guess says ${ban}: ${where}: "${said}"`);
						const checked = fcState.reducer(state, { type: 'check' });
						if (!checked.checked) {
							assert.equal(checked.missShown, true, where);
							const verdict = fcSay.feedbackLine(checked);
							for (const said of [verdict.visible, verdict.spoken, fcSay.announcementFor(checked, { type: 'check' })]) {
								for (const ban of MISS_BANS) assert.ok(!ban.test(said), `a miss says ${ban}: ${where}: "${said}"`);
								assert.ok(!/(?<![\d.])1(?![\d.])/.test(said), `a miss gives 1: ${where}: "${said}"`);
							}
							for (const said of coveredStrings(checked)) for (const ban of BANS) assert.ok(!ban.test(said), `exp-slope with a miss showing says ${ban}: ${where}: "${said}"`);
							missesShown += 1;
						}
						covered += 1;
					}
				}
			}
		}
		assert.equal(covered, 324);
		assert.equal(missesShown, 324 - 3 * 6 * 2, 'every guess but the answer misses');
	}

	// ---- One ochre mark in every reachable state; labels ink ----
	for (const state of reachable) {
		const where = `${state.preset} x=${state.xIndex / 2} h#${state.hIndex} ${state.stage}`;
		const marks = fcMarks.planeMarks(state);
		assert.equal(marks.filter((mark) => mark.color === 'ochre').length, 1, `exactly one ochre mark: ${where}`);
		assert.equal(marks.find((mark) => mark.color === 'ochre').kind, fcMarks.drawsTangent(state) ? 'tangent' : 'ruler', where);
		assert.deepEqual(marks.filter((mark) => mark.kind === 'float-curve').map((mark) => [mark.curve, mark.of, mark.color]), [[fcState.curveFor(state).id, 'value', 'ink']], where);
		for (const mark of [...marks, ...fcMarks.stripMarks(state)]) if (mark.label) assert.equal(mark.label.color, mark.kind === 'axis-number' ? 'axis' : 'ink', `${mark.kind}'s label: ${where}`);
		assert.equal(fcMarks.stripMarks(state).filter((mark) => mark.color === 'ochre').length, 0, `the strip is ink only: ${where}`);
		assert.deepEqual(fcMarks.rulerDrawing(state).marks, marks, `the drawing holds the plane's marks: ${where}`);
	}

	// ---- Labels of the page's pinned states (Review Focus 5), and every axis number fits its view ----
	{
		const SIZES = [270, 325, 400];
		const SCALES = [1, 1.25, 1.5];
		// Each pinned state, with the labels that give way on a 270px plane (none elsewhere). As on the derivatives board
		// (the S-curve's point at x = −1.5), a label that repeats a readout gives way on a phone when no spot is clear:
		// eˣ's point label "(1, ≈ 2.7183)" is 115px wide, and the y-axis, the tangent and the curve leave it no room near
		// the point; on log x at 2 with h = 1 the rise label meets "run 1". Both values stay in lines A and B.
		const pinned = [
			[{ ...start, hIndex: hAt(1, 4) }, []],
			[{ ...start, hIndex: hAt(-1, 4) }, []],
			// Tangent with a short ruler, as the derivatives page's pinned Tangent state (h = 0.01).
			[after({ preset: 'base-e', xIndex: 2, hIndex: hAt(1, 100), stage: 'tangent' }), ['(1, ≈ 2.7183)']],
			[after({ preset: 'base-2', xIndex: 2, hIndex: hAt(1, 100), stage: 'tangent' }), []],
			[after({ preset: 'base-3', xIndex: 2, hIndex: hAt(1, 100), stage: 'tangent' }), []],
			[after({ preset: 'log', xIndex: 4, hIndex: hAt(1, 1) }), ['rise ≈ 0.4055']],
			[after({ preset: 'log', xIndex: 1, hIndex: hAt(-1, 4) }), []],
		];
		const everySize = (x, y) => ({ 270: { x, y }, 325: { x, y }, 400: { x, y } });
		// In pinned order: the openings, eˣ, 2ˣ and 3ˣ at Tangent (2ˣ's tangent crosses the x number −1), Log at 2, and Log at
		// 0.5, whose point covers the y number −1 except on a 400px plane.
		const NUMBER_PINS = [{}, {}, {}, everySize([-1], []), {}, {}, { 270: { x: [], y: [-1] }, 325: { x: [], y: [-1] } }];
		// The axis numbers each pinned state leaves out where a dot or the ochre line covers them, at 270, 325 and 400px and
		// every scale (rulings 24-25: the curve itself strikes none).
		const leftOutOf = (state, planeSize) => {
			const grid = fcLayout.gridNumbers(fcState.curveViewFor(state));
			const numbered = fcState.curveFor(state).kind === 'float' ? fcLayout.numberedValuesFor(fcMarks.rulerDrawing(state), planeSize) : fcLayout.numberedValues(state, planeSize);
			return { x: grid.x.filter((value) => !numbered.x.includes(value)), y: grid.y.filter((value) => !numbered.y.includes(value)) };
		};
		const none = { x: [], y: [] };
		NUMBER_PINS.forEach((expected, index) => {
			const [state] = pinned[index];
			for (const size of SIZES) {
				for (const scale of SCALES) assert.deepEqual(leftOutOf(state, layoutPlaneSize(size * scale, scale)), expected[size] ?? none, `the numbers left out: ${JSON.stringify(state)} on a ${size}px plane at scale ${scale}`);
			}
		});
		// The check is exact: "1" is not found inside "1.5", nor "≈ 2.7183" inside "≈ 2.71830", nor "run 1" inside "run 1.5".
		{
			const point = (text) => ({ kind: 'point', label: { text } });
			const atOne = after({ xIndex: 2 });
			assert.ok(floatStillSaid(atOne, point('(1, ≈ 2.7183)')));
			assert.ok(!floatStillSaid(atOne, point('(1, ≈ 2.718)')) && !floatStillSaid(atOne, point('(1, 2.7183)')) && !floatStillSaid(after({ xIndex: 3 }), point('(1, ≈ 4.4817)')));
			assert.ok(floatStillSaid(after({ preset: 'base-3', xIndex: -4 }), point('(−2, 1/9 ≈ 0.1111)')));
			assert.ok(floatStillSaid(after({ preset: 'base-2', xIndex: 2 }), point('(1, 2)')) && !floatStillSaid(after({ preset: 'base-2', xIndex: 2 }), point('(1, ≈ 2)')));
			const logAtTwo = after({ preset: 'log', xIndex: 4, hIndex: hAt(1, 1) });
			assert.ok(floatStillSaid(logAtTwo, { kind: 'rise-leg', label: { text: 'rise ≈ 0.4055' } }) && floatStillSaid(logAtTwo, { kind: 'run-leg', label: { text: 'run 1' } }));
			assert.ok(!floatStillSaid(logAtTwo, { kind: 'rise-leg', label: { text: 'rise ≈ 0.405' } }) && !floatStillSaid(after({ preset: 'log', xIndex: 4, hIndex: hAt(1, 2) }), { kind: 'run-leg', label: { text: 'run 1' } }));
			assert.ok(!floatStillSaid({ ...start, hIndex: hAt(1, 1) }, { kind: 'tangent', label: { text: 'tangent' } }), 'no tangent name before Check');
			assert.ok(!floatStillSaid(after({ stage: 'ruler' }), { kind: 'tangent', label: { text: 'tangent' } }), 'no tangent name on Ruler');
			assert.ok(floatStillSaid(after({ stage: 'tangent' }), { kind: 'tangent', label: { text: 'tangent' } }));
		}
		for (const [state, phoneDrops] of pinned) {
			const drawing = fcMarks.rulerDrawing(state);
			for (const text of phoneDrops) {
				const mark = drawing.marks.find((entry) => entry.label?.text === text);
				assert.ok(mark && drawing.optionalLabel(mark), `only an optional label gives way: "${text}"`);
				assert.ok(floatStillSaid(state, mark), `"${text}" is still said in line A, B or C`);
			}
			const { x, y } = fcModel.viewNumbers(drawing.plane.view);
			const texts = drawing.marks.filter((mark) => mark.label).map((mark) => mark.label.text);
			for (const size of SIZES) {
				for (const scale of SCALES) {
					const placed = fcLayout.layoutLabels(drawing, layoutPlaneSize(size * scale, scale));
					const where = `${JSON.stringify(state)} on a ${size}px plane at scale ${scale}`;
					const kept = size === 270 ? texts.filter((entry) => !phoneDrops.includes(entry)) : texts;
					assert.deepEqual(placed.map((label) => label.text), kept, `every label kept: ${where}`);
					for (const label of placed) {
						assert.deepEqual(label.collisions, [], `"${label.text}" is clear: ${where}`);
						const marginX = (fcModel.LABEL_EDGE_MARGIN * (x[1] - x[0])) / size - 1e-9;
						const marginY = (fcModel.LABEL_EDGE_MARGIN * (y[1] - y[0])) / size - 1e-9;
						const { box } = label;
						assert.ok(box.left >= x[0] + marginX && box.right <= x[1] - marginX && box.bottom >= y[0] + marginY && box.top <= y[1] - marginY, `"${label.text}" stays on the plane: ${where}`);
					}
				}
			}
		}
		for (const preset of PRESET_IDS) {
			const curveView = fcSetups.rulerPresetOf(preset).view;
			const { x, y } = fcModel.viewNumbers(curveView.view);
			for (const size of SIZES) {
				const marginX = (fcModel.LABEL_EDGE_MARGIN * (x[1] - x[0])) / size;
				const marginY = (fcModel.LABEL_EDGE_MARGIN * (y[1] - y[0])) / size;
				for (const { name, box } of fcLayout.axisNumberBoxes(curveView, size, fcLayout.gridNumbers(curveView))) {
					assert.ok(box.left >= x[0] + marginX && box.right <= x[1] - marginX && box.bottom >= y[0] + marginY && box.top <= y[1] - marginY, `the ${name} fits the ${preset} view on a ${size}px plane`);
				}
			}
		}
		// Ruling 17: in every reachable state, at every size and scale, a label gives way only when it is optional and what
		// it says is still on screen; required labels never do. Every placed label stays on the plane and touches nothing.
		{
			const drawingOf = oncePerState(fcMarks.rulerDrawing);
			const { collisions, layouts } = checkLeftOutLabels(reachable, {
				sizes: SIZES,
				scales: SCALES,
				labeledOf: (state) => drawingOf(state).marks.filter((mark) => mark.label),
				viewOf: (state) => drawingOf(state).plane.view,
				placedOf: (state, size, scale) => fcLayout.layoutLabels(drawingOf(state), layoutPlaneSize(size * scale, scale)),
				optionalOf: (state, mark) => drawingOf(state).optionalLabel(mark),
				stillSaid: floatStillSaid,
				describe: rulerStateWhere,
				collisionKey: rulerStateKey,
			});
			assert.equal(layouts, reachable.length * 9);
			assert.deepEqual(collisions, []);
		}
		// The bases' view runs y from −1.25 to 10.75 (the spec's [−1, 10.5] doesn't fit its numbers at 270px); the same
		// ruler ends are off the board, so the same states have an edge sentence.
		const specView = { x: [F(-5, 2), F(5, 2)], y: [F(-1, 1), F(21, 2)] };
		let edges = 0;
		for (const state of reachable.filter((entry) => entry.preset !== 'log')) {
			const r = fcModel.curveRuler(fcState.curveFor(state), fcState.pointOf(state), fcState.hOf(state));
			assert.equal(fcSay.edgeLine(state) !== null, fcSetups.pointOffView(specView, r.end.x, r.end.y), `${state.preset} x=${state.xIndex / 2} h#${state.hIndex}`);
			if (fcSay.edgeLine(state)) edges += 1;
		}
		assert.ok(edges > 0);
	}

	// ---- The float presets' slope strips: the week-2 strip checks, on the float slope ----
	{
		for (const preset of PRESET_IDS) {
			const { curve, view: curveView } = fcSetups.rulerPresetOf(preset);
			await checkWeek3SlopeStrip(preset, curveView, floatSlopesAt(curve), (xIndex) => {
				const marks = fcMarks.stripMarks(after({ preset, xIndex, stage: 'slope-curve' }));
				assert.equal(marks.filter((mark) => mark.kind === 'value-dot').length, 1);
				return marks;
			});
		}
		const strip = fcMarks.stripMarks(after({ preset: 'log', xIndex: 4, stage: 'slope-curve' }));
		assert.deepEqual(strip.filter((mark) => mark.kind === 'float-curve').map((mark) => [mark.curve, mark.of, mark.color]), [['log', 'slope', 'ink']]);
		assert.deepEqual(strip.find((mark) => mark.kind === 'value-dot').at, [2, 0.5]);
		assert.deepEqual(fcMarks.stripMarks(after({ stage: 'tangent' })), [], 'no strip outside Slope curve');
	}
}

// ---- FunctionCurve week 3: activation-slopes (decision 0026) ----
// Activation functions board 2: rulers on sigmoid(x), then tanh(x), GELU(x) and ReLU(x). Every pinned string, the
// templates over the whole grid, the value table in Slope curve, no edge sentence anywhere, the spoiler scan before
// Check, accessible names (ruling 11), one ochre mark, the pinned label states, the axis numbers and the strips.
{
	const F = fraction;
	const fcSetups = await import('../src/components/react/functionCurve/setups.ts');
	const fcState = await import('../src/components/react/functionCurve/state.ts');
	const fcSay = await import('../src/components/react/functionCurve/describe.ts');
	const fcMarks = await import('../src/components/react/functionCurve/marks.ts');
	const fcLayout = await import('../src/components/react/functionCurve/labelLayout.ts');
	const fcModel = await import('../src/components/react/functionCurve/model.ts');
	const fcNumbers = await import('../src/components/react/functionCurve/numbers.ts');
	const fcCurves = await import('../src/components/react/functionCurve/functions.ts');
	const { FLOAT_CATALOG } = await import('../src/components/react/functionCurve/floatCurves.ts');
	const ACT = 'activation-slopes';
	const start = fcState.initialState(ACT);
	const run = (...actions) => actions.reduce(fcState.reducer, start);
	/** A state after Check, with the given fields; every combination used here is one the reducer can reach. */
	const after = (patch) => ({ ...start, checked: true, ...patch });
	const hAt = (n, d) => fcSetups.H_LADDER.findIndex((h) => compareFractions(h, F(n, d)) === 0);
	const pair = (visible, spoken = visible) => ({ visible, spoken });
	const vis = (entry) => entry.visible;
	const PASS = [{ type: 'guess', index: 5 }, { type: 'check' }];
	const PRESET_IDS = ['sigmoid', 'tanh', 'gelu', 'relu-activation'];
	const FLOAT_PRESETS = PRESET_IDS.slice(0, 3);

	// The setup and its presets, as the brief gives them.
	const setup = fcSetups.SETUPS[ACT];
	assert.deepEqual(
		[setup.presets, setup.openingPreset, setup.checkMode, setup.guess, setup.guessStep, setup.stages, setup.waitsForCheck, setup.openingStage, setup.copy, setup.guessLabel, setup.tableValueRows],
		[
			PRESET_IDS,
			'sigmoid',
			'retry',
			{ maxIndex: 20, openingIndex: 0, answerIndex: 5 },
			F(1, 20),
			['ruler', 'tangent', 'slope-curve'],
			['tangent', 'slope-curve'],
			'ruler',
			ACT,
			pair('Your slope for sigmoid at x = 0', 'Your slope for sigmoid at x equals 0'),
			[-8, -4, -2, 0, 2, 4, 8],
		],
	);
	fcSetups.assertSetupFamily('FunctionCurve', 'rulers', ACT);
	const presetRecord = (id) => {
		const preset = fcSetups.rulerPresetOf(id);
		const { view, xLines, yLines, xIndexRange, equalScale } = preset.view;
		return [preset.label, preset.curve.id, preset.xIndex, fcModel.viewNumbers(view), xLines, yLines, xIndexRange, equalScale, preset.name];
	};
	const X = [-5.25, 5.25];
	assert.deepEqual(PRESET_IDS.map(presetRecord), [
		['Sigmoid', 'sigmoid', 0, { x: X, y: [-0.25, 1.25] }, 2, 0.5, [-8, 8], false, FLOAT_CATALOG.sigmoid.name],
		['Tanh', 'tanh', 0, { x: X, y: [-1.25, 1.25] }, 2, 0.5, [-8, 8], false, FLOAT_CATALOG.tanh.name],
		[pair('GELU', 'gelu'), 'gelu', 0, { x: X, y: [-1, 5.5] }, 2, 1, [-8, 8], false, FLOAT_CATALOG.gelu.name],
		[pair('ReLU', 'relu'), 'relu', 0, { x: X, y: [-1, 5.5] }, 2, 1, [-8, 8], false, pair('ReLU(x)', 'relu of x')],
	]);
	// ReLU is the week-2 curve itself, not a second catalog entry; the derivatives board keeps the name "ReLU".
	assert.equal(fcSetups.rulerPresetOf('relu-activation').curve, fcCurves.CATALOG.relu);
	assert.deepEqual(fcSetups.rulerPresetOf('hinge').name, pair('ReLU', 'relu'));
	assert.deepEqual(fcSetups.rulerPresetOf('sigmoid').name, pair('sigmoid(x)', 'sigmoid of x'));
	assert.deepEqual(fcSetups.rulerPresetOf('tanh').name, pair('tanh(x)', 'tanch of x'));
	assert.deepEqual(fcSetups.rulerPresetOf('gelu').name, pair('GELU(x)', 'gelu of x'));

	// ---- Accessible names (ruling 11, WCAG 2.5.3) ----
	{
		// "Tanh" has no spoken override: "tanch" would be a name without the visible word.
		assert.equal(typeof fcSetups.rulerPresetOf('tanh').label, 'string');
		assert.equal(typeof fcSetups.rulerPresetOf('sigmoid').label, 'string');
		for (const id of PRESET_IDS) {
			const { label } = fcSetups.rulerPresetOf(id);
			const name = typeof label === 'string' ? label : label.spoken;
			const visible = typeof label === 'string' ? label : label.visible;
			const words = nameTokens(name);
			assert.ok(nameTokens(visible).every((token) => words.includes(token)), `the ${id} button's name "${name}" holds its label "${visible}"`);
		}
		// The guess slider is named "<label>, <spokenLabel>" (TraySlider), so its name starts with what it shows.
		const guessName = `${fcSay.guessLabel(start)}, ${fcSay.guessSpokenLabel(start)}`;
		assert.equal(guessName, 'Your slope for sigmoid at x = 0, Your slope for sigmoid at x equals 0');
		assert.ok(guessName.startsWith(fcSay.guessLabel(start)));
		assert.equal(fcSay.alreadyShowingLine('tanh'), 'Tanh is already showing.');
		assert.equal(fcSay.alreadyShowingLine('relu-activation'), 'relu is already showing.');
	}

	// ---- Before Check ----
	assert.deepEqual(fcSay.statusLine(start), pair('Find the slope exactly at x = 0: try rulers on both sides, set your guess, then press Check.', 'Find the slope exactly at x equals 0: try rulers on both sides, set your guess, then press Check.'));
	assert.deepEqual(
		fcSay.boardLabel(start),
		pair(
			'The curve sigmoid(x) with a ruler from x = 0. Choose the ruler with the Ruler length h slider, set Your slope for sigmoid at x = 0, then press Check.',
			'The curve sigmoid of x with a ruler from x equals 0. Choose the ruler with the Ruler length h slider, set Your slope for sigmoid at x equals 0, then press Check.',
		),
	);
	assert.deepEqual(
		fcSay.boardLabel(after({ preset: 'tanh', xIndex: 4 })),
		pair('The curve tanh(x) with a ruler from x = 2. Move the point with the Point x slider and choose the ruler with Ruler length h.', 'The curve tanch of x with a ruler from x equals 2. Move the point with the Point x slider and choose the ruler with Ruler length h.'),
	);
	assert.deepEqual(fcSay.pointLine(start), pair('Point: x = 0, y = 0.5.', 'Point: x equals 0, y equals 0.5.'));
	assert.deepEqual(
		fcSetups.PRE_CHECK_H_INDICES.map((hIndex) => fcSay.rulerLine({ ...start, hIndex }).visible),
		[
			'Ruler to x = −1: rise ≈ −0.2311 over run −1, slope ≈ 0.2311.',
			'Ruler to x = −0.5: rise ≈ −0.1225 over run −0.5, slope ≈ 0.2449.',
			'Ruler to x = −0.25: rise ≈ −0.0622 over run −0.25, slope ≈ 0.2487.',
			'Ruler to x = 0.25: rise ≈ 0.0622 over run 0.25, slope ≈ 0.2487.',
			'Ruler to x = 0.5: rise ≈ 0.1225 over run 0.5, slope ≈ 0.2449.',
			'Ruler to x = 1: rise ≈ 0.2311 over run 1, slope ≈ 0.2311.',
		],
	);
	assert.equal(fcSay.rulerLine(start).spoken, 'Ruler to x equals 1: rise about 0.2311 over run 1, slope about 0.2311.');
	assert.deepEqual(fcSay.hNote(start), pair('h = 0 is left out: rise 0 over run 0 has no value. Shorter rulers appear after Check.', 'h equals 0 is left out: rise 0 over run 0 has no value. Shorter rulers appear after Check.'));
	// The guess slider: 0 to 1 in steps of 0.05, its own value only ("your slope 0.25", 0020's form).
	const guessTexts = Array.from({ length: 21 }, (_, index) => fcSay.guessFormatFor(start)(index));
	assert.deepEqual(guessTexts, ['0', '0.05', '0.1', '0.15', '0.2', '0.25', '0.3', '0.35', '0.4', '0.45', '0.5', '0.55', '0.6', '0.65', '0.7', '0.75', '0.8', '0.85', '0.9', '0.95', '1']);
	assert.deepEqual(Array.from({ length: 21 }, (_, index) => fcSay.guessDescriptionFor(start)(index)), guessTexts.map((value) => `your slope ${value}`));
	assert.equal(fcSay.guessDescriptionFor(start)(5), 'your slope 0.25');
	assert.equal(fcSay.announcementFor(run({ type: 'guess', index: 4 }), { type: 'guess', index: 4 }), 'Your slope for sigmoid at x equals 0: 0.2.');
	assert.deepEqual(fcSay.controlsFor(start), ['guess', 'h', 'check', 'table'], 'no Point x, Show as or presets before Check');
	assert.deepEqual(fcSay.presetsFor(start), []);
	assert.deepEqual(['ruler', 'tangent', 'slope-curve'].filter((stage) => fcState.stageAllowed(start, stage)), ['ruler']);
	assert.deepEqual(fcSay.tableHeaders(start).caption, pair('Rulers of length h from x = 0 on sigmoid(x)', 'Rulers of length h from x equals 0 on sigmoid of x'));
	assert.deepEqual(fcSay.rulerTable(start).columns.map(vis), ['h', 'Rise', 'Slope']);
	assert.deepEqual(
		fcSay.tableFoldBody(start),
		pair('It lists the 6 rulers from x = 0, with their rise and slope. Values with ≈ are rounded to 4 decimal places.', 'It lists the 6 rulers from x equals 0, with their rise and slope. Values said with about are rounded to 4 decimal places.'),
	);
	assert.deepEqual(
		fcSay.rulerTable(start).rows.map((row) => [row.header.visible, ...row.cells.map((cell) => cell.line.visible)]),
		[
			['−1', '≈ −0.2311', '≈ 0.2311'],
			['−0.5', '≈ −0.1225', '≈ 0.2449'],
			['−0.25', '≈ −0.0622', '≈ 0.2487'],
			['0.25', '≈ 0.0622', '≈ 0.2487'],
			['0.5', '≈ 0.1225', '≈ 0.2449'],
			['1 (shown)', '≈ 0.2311', '≈ 0.2311'],
		],
	);

	// ---- Check (retry; the answer sets 0.25) ----
	const evidence = 'Rulers gave about 0.2311, 0.2449 and 0.2487, closing in on 0.25 from below on both sides.';
	assert.deepEqual(fcSay.feedbackLine(run(...PASS)), pair(`Yes, 0.25. ${evidence}`));
	const twoMisses = [{ type: 'guess', index: 4 }, { type: 'check' }, { type: 'guess', index: 6 }, { type: 'check' }];
	const shown = run(...twoMisses, { type: 'show-answer' });
	assert.equal(shown.guessIndex, 5);
	assert.deepEqual(fcSay.feedbackLine(shown), pair(`Here it is: 0.25. ${evidence}`));
	const missText = (g) => `Not yet: ${g} is not where the rulers close in. They give about 0.2311, 0.2449 and 0.2487 as they shorten.`;
	assert.deepEqual(fcSay.feedbackLine(run(...twoMisses.slice(0, 2))), pair(missText('0.2')));
	assert.equal(fcSay.feedbackLine(run(...twoMisses)).visible, `${missText('0.3')} You can now show the answer.`);
	// Every wrong guess's verdict, after one miss and after two.
	for (let guessIndex = 0; guessIndex <= 20; guessIndex += 1) {
		if (guessIndex === 5) continue;
		const g = fcSay.guessFormatFor(start)(guessIndex);
		assert.equal(fcSay.feedbackLine(run({ type: 'guess', index: guessIndex }, { type: 'check' })).visible, missText(g));
		assert.equal(fcSay.feedbackLine(run({ type: 'guess', index: guessIndex === 0 ? 1 : 0 }, { type: 'check' }, { type: 'guess', index: guessIndex }, { type: 'check' })).visible, `${missText(g)} You can now show the answer.`);
	}

	// ---- After Check ----
	assert.deepEqual(fcSay.controlsFor(run(...PASS)), ['point', 'h', 'show-as', 'check', 'presets', 'table']);
	assert.deepEqual(fcSay.presetsFor(run(...PASS)).map((entry) => entry.label), ['Sigmoid', 'Tanh', pair('GELU', 'gelu'), pair('ReLU', 'relu')]);
	assert.equal(fcSay.hNote(run(...PASS)).visible, 'h = 0 is left out: rise 0 over run 0 has no value.');
	const ruler = (patch) => fcSay.rulerLine(after(patch)).visible;
	// Short rulers state the slope only (rule 5, page change A3).
	assert.deepEqual([[1, 10], [1, 100], [1, 1000]].map((h) => ruler({ hIndex: hAt(...h) })), ['Ruler to x = 0.1: slope ≈ 0.2498.', 'Ruler to x = 0.01: slope ≈ 0.2500.', 'Ruler to x = 0.001: slope ≈ 0.2500.']);
	// Line A (page change A1: every float carries "≈", exact values stay bare).
	assert.deepEqual(fcSay.pointLine(after({ xIndex: 8 })), pair('Point: x = 4, y ≈ 0.9820.', 'Point: x equals 4, y about 0.9820.'));
	assert.equal(fcSay.pointLine(after({ preset: 'tanh', xIndex: 8 })).visible, 'Point: x = 4, y ≈ 0.9993.');
	assert.equal(fcSay.pointLine(after({ preset: 'gelu', xIndex: 2 })).visible, 'Point: x = 1, y ≈ 0.8413.');
	assert.deepEqual(fcSay.pointLine(after({ preset: 'gelu', xIndex: -2 })), pair('Point: x = −1, y ≈ −0.1587.', 'Point: x equals minus 1, y about minus 0.1587.'));
	assert.equal(fcSay.pointLine(after({ preset: 'relu-activation', xIndex: 4 })).visible, 'Point: x = 2, y = 2.');
	// Line C in Tangent: the slope, then 0020's comparison; ReLU's corner reuses 0020's sentence.
	const lineC = (patch) => fcSay.tangentLine(after({ stage: 'tangent', ...patch }));
	const opens = (patch, expected) => {
		const said = lineC(patch).visible;
		assert.ok(said.startsWith(`${expected} This ruler's slope, `), `"${said}" starts "${expected}"`);
	};
	opens({ xIndex: 0 }, 'Tangent at x = 0: slope 0.25.');
	opens({ preset: 'tanh', xIndex: 0 }, 'Tangent at x = 0: slope 1.');
	opens({ preset: 'gelu', xIndex: 0 }, 'Tangent at x = 0: slope 0.5.');
	opens({ xIndex: 4 }, 'Tangent at x = 2: slope ≈ 0.1050.');
	assert.deepEqual(
		lineC({ xIndex: 0 }),
		pair("Tangent at x = 0: slope 0.25. This ruler's slope, ≈ 0.2311, is ≈ 0.0189 below it.", "Tangent at x equals 0: slope 0.25. This ruler's slope, about 0.2311, is about 0.0189 below it."),
	);
	assert.deepEqual(
		lineC({ preset: 'relu-activation', xIndex: 0 }),
		pair('No tangent at x = 0: rulers to the right give 1, rulers to the left give 0.', 'No tangent at x equals 0: rulers to the right give 1, rulers to the left give 0.'),
	);
	assert.equal(lineC({ preset: 'relu-activation', xIndex: 4 }).visible, "Tangent at x = 2: slope 1. This ruler's slope, 1, matches it.");
	// Line C in Slope curve, at x = 4, −4 and 2.
	const slopeCurve = (preset, xIndex) => fcSay.tangentLine(after({ preset, xIndex, stage: 'slope-curve' })).visible;
	assert.deepEqual(fcSay.tangentLine(after({ xIndex: 8, stage: 'slope-curve' })), pair('Slope curve: at x = 4 the slope of sigmoid(x) is ≈ 0.0177.', 'Slope curve: at x equals 4 the slope of sigmoid of x is about 0.0177.'));
	assert.deepEqual(
		PRESET_IDS.map((preset) => slopeCurve(preset, 8)),
		['Slope curve: at x = 4 the slope of sigmoid(x) is ≈ 0.0177.', 'Slope curve: at x = 4 the slope of tanh(x) is ≈ 0.0013.', 'Slope curve: at x = 4 the slope of GELU(x) is ≈ 1.0005.', 'Slope curve: at x = 4 the slope of ReLU(x) is 1.'],
	);
	assert.deepEqual(
		PRESET_IDS.map((preset) => slopeCurve(preset, -8)),
		['Slope curve: at x = −4 the slope of sigmoid(x) is ≈ 0.0177.', 'Slope curve: at x = −4 the slope of tanh(x) is ≈ 0.0013.', 'Slope curve: at x = −4 the slope of GELU(x) is ≈ −0.0005.', 'Slope curve: at x = −4 the slope of ReLU(x) is 0.'],
	);
	assert.deepEqual(
		FLOAT_PRESETS.map((preset) => slopeCurve(preset, 4)),
		['Slope curve: at x = 2 the slope of sigmoid(x) is ≈ 0.1050.', 'Slope curve: at x = 2 the slope of tanh(x) is ≈ 0.0707.', 'Slope curve: at x = 2 the slope of GELU(x) is ≈ 1.0852.'],
	);
	assert.deepEqual(
		fcSay.tangentLine(after({ preset: 'relu-activation', xIndex: 0, stage: 'slope-curve' })),
		pair('Slope curve: ReLU(x) has no slope at x = 0. Rulers to the right give 1, rulers to the left give 0.', 'Slope curve: relu of x has no slope at x equals 0. Rulers to the right give 1, rulers to the left give 0.'),
	);
	assert.equal(fcSay.tangentLine(after({ preset: 'tanh', xIndex: 8, stage: 'slope-curve' })).spoken, 'Slope curve: at x equals 4 the slope of tanch of x is about 0.0013.');
	// Slider value texts after Check: 0020's, with float heights.
	assert.equal(fcSay.pointDescription(after({}))(8), 'x equals 4, y about 0.9820');
	assert.equal(fcSay.pointDescription(after({ preset: 'relu-activation' }))(4), 'x equals 2, y equals 2');
	{
		const state = after({ xIndex: 4 });
		const position = fcState.allowedHIndices(state).indexOf(hAt(1, 2));
		assert.equal(fcSay.hDescription(state)(position), 'h equals 0.5, ruler to x equals 2.5');
		assert.equal(fcSay.hFormat(state)(position), '0.5');
	}

	// ---- Table view: the rulers, then in Slope curve the curve and its slope at seven points ----
	{
		const rows = (state) => fcSay.rulerTable(state).rows.map((row) => [row.header.visible, ...row.cells.map((cell) => cell.line.visible)].join(' | '));
		const sigmoidTable = fcSay.rulerTable(after({ stage: 'slope-curve' }));
		assert.deepEqual(sigmoidTable.caption, pair('sigmoid(x) and its slope at seven points', 'sigmoid of x and its slope at seven points'));
		assert.deepEqual(sigmoidTable.columns, [pair('x'), pair('Value'), pair('Slope')]);
		assert.deepEqual(rows(after({ stage: 'slope-curve' })), ['−4 | ≈ 0.0180 | ≈ 0.0177', '−2 | ≈ 0.1192 | ≈ 0.1050', '−1 | ≈ 0.2689 | ≈ 0.1966', '0 | 0.5 | 0.25', '1 | ≈ 0.7311 | ≈ 0.1966', '2 | ≈ 0.8808 | ≈ 0.1050', '4 | ≈ 0.9820 | ≈ 0.0177']);
		assert.deepEqual(rows(after({ preset: 'tanh', stage: 'slope-curve' })), ['−4 | ≈ −0.9993 | ≈ 0.0013', '−2 | ≈ −0.9640 | ≈ 0.0707', '−1 | ≈ −0.7616 | ≈ 0.4200', '0 | 0 | 1', '1 | ≈ 0.7616 | ≈ 0.4200', '2 | ≈ 0.9640 | ≈ 0.0707', '4 | ≈ 0.9993 | ≈ 0.0013']);
		assert.deepEqual(rows(after({ preset: 'gelu', stage: 'slope-curve' })), ['−4 | ≈ −0.0001 | ≈ −0.0005', '−2 | ≈ −0.0455 | ≈ −0.0852', '−1 | ≈ −0.1587 | ≈ −0.0833', '0 | 0 | 0.5', '1 | ≈ 0.8413 | ≈ 1.0833', '2 | ≈ 1.9545 | ≈ 1.0852', '4 | ≈ 3.9999 | ≈ 1.0005']);
		// ReLU has no slope at its corner: the cell reads "none", as the chain table's Outer cell where Δu = 0.
		assert.deepEqual(rows(after({ preset: 'relu-activation', stage: 'slope-curve' })), ['−4 | 0 | 0', '−2 | 0 | 0', '−1 | 0 | 0', '0 | 0 | none', '1 | 1 | 1', '2 | 2 | 1', '4 | 4 | 1']);
		assert.deepEqual(fcSay.rulerTable(after({ preset: 'tanh', stage: 'slope-curve' })).caption, pair('tanh(x) and its slope at seven points', 'tanch of x and its slope at seven points'));
		assert.deepEqual(
			fcSay.tableFoldBody(after({ stage: 'slope-curve' })),
			pair('It lists sigmoid(x) and its slope at 7 points. Values with ≈ are rounded to 4 decimal places.', 'It lists sigmoid of x and its slope at 7 points. Values said with about are rounded to 4 decimal places.'),
		);
		assert.equal(fcSay.announcementFor(after({ stage: 'slope-curve', tableOpen: true }), { type: 'table', open: true }), 'Table shown under the switch. It lists sigmoid of x and its slope at 7 points. Values said with about are rounded to 4 decimal places.');
		// In Ruler and Tangent the table lists the rulers, as on exp-slope.
		assert.deepEqual(fcSay.rulerTable(after({ stage: 'tangent' })).columns.map(vis), ['h', 'Slope', 'Miss']);
		assert.equal(fcSay.rulerTable(after({})).rows.length, 12);
		assert.equal(fcSay.tableFoldBody(after({ stage: 'tangent' })).visible, "It lists the 12 rulers from x = 0, with their slope and how far each misses the tangent's slope. Values with ≈ are rounded to 4 decimal places.");
		// ReLU at its corner in Tangent has no tangent to miss, so its table keeps Rise.
		assert.deepEqual(fcSay.rulerTable(after({ preset: 'relu-activation', stage: 'tangent' })).columns.map(vis), ['h', 'Rise', 'Slope']);
		// The published setups keep their ruler table in Slope curve.
		assert.deepEqual(fcSay.rulerTable({ ...fcState.initialState('ruler-to-tangent'), checked: true, stage: 'slope-curve' }).columns.map(vis), ['h', 'Slope', 'Miss']);
	}

	// ---- Every reachable state: the templates, every string rendered, no edge sentence ----
	const reachable = [];
	for (const hIndex of fcSetups.PRE_CHECK_H_INDICES) reachable.push({ ...start, hIndex });
	for (const preset of PRESET_IDS) {
		const [low, high] = fcSetups.rulerPresetOf(preset).view.xIndexRange;
		for (let xIndex = low; xIndex <= high; xIndex += 1) {
			for (const hIndex of fcState.allowedHIndices(after({ preset, xIndex }))) {
				for (const stage of setup.stages) reachable.push(after({ preset, xIndex, hIndex, stage }));
			}
		}
	}
	assert.equal(reachable.length, 6 + 4 * 17 * 12 * 3);
	const spokenOf = [];
	for (const state of reachable) {
		const where = `${state.preset} x=${state.xIndex / 2} h#${state.hIndex} ${state.stage} checked=${state.checked}`;
		assertWeek3LineB(state, where);
		assert.equal(fcSay.edgeLine(state), null, `no edge sentence: ${where}`);
		const table = fcSay.rulerTable(state);
		checkWeek3TableCells('activation-slopes', table);
		const lines = [
			fcSay.statusLine(state),
			fcSay.boardLabel(state),
			fcSay.hNote(state),
			...fcSay.readoutLines(state),
			fcSay.feedbackLine(state),
			fcSay.noticeLine(state),
			table.caption,
			...table.columns,
			fcSay.tableFoldBody(state),
			...table.rows.flatMap((row) => [row.header, ...row.cells.map((cell) => cell.line)]),
		].filter(Boolean);
		for (const entry of lines) assert.ok(!/σ\(|sigma\(/.test(entry.visible + entry.spoken), `the sigmoid is written sigmoid(x): ${where}: "${entry.visible}"`);
		spokenOf.push(...lines.map((entry) => entry.spoken));
		spokenOf.push(...fcState.allowedHIndices(state).map((_, position) => fcSay.hDescription(state)(position)), fcSay.pointDescription(state)(state.xIndex));
		for (const action of [{ type: 'h', index: state.hIndex }, { type: 'point', xIndex: state.xIndex }, { type: 'stage', stage: state.stage }]) spokenOf.push(fcSay.announcementFor(state, action));
		fcMarks.stripMarks(state);
	}
	for (const said of spokenOf) {
		assert.ok(!/[≈÷×·²ˣ₂₁₀¾σ]|\d\/\d/.test(said), `a spoken line holds a symbol: "${said}"`);
		assert.ok(!said.replaceAll(' (shown)', '').includes('('), `a spoken line holds a bracket: "${said}"`);
		week3SpokenLines.push({ setupId: ACT, line: said });
	}

	// ---- Spoilers before Check (756 states) ----
	{
		const BANS = [/tangent/i, /slope curve/i, /1\/4/, /quarter/, /steepest/, /derivative/, /′/, /Tanh/, /GELU/];
		/** "0.25" where it is a ruler's length or end, which A2 allows: "run 0.25", "x = −0.25", "h equals 0.25". */
		const POSITION_QUARTER = /(run|x =|x equals|h =|h equals) (−|minus )?0\.25(?!\d)/g;
		const CONTROL_TEXT = { guess: (state) => [fcSay.guessLabel(state), fcSay.guessSpokenLabel(state)], h: () => [fcSay.CONTROL_LABELS.h], check: () => [fcSay.CONTROL_LABELS.check, fcSay.CONTROL_LABELS.showAnswer], table: () => ['Table view'] };
		/** Every string a covered board shows or speaks, but the guess slider's own value text and what follows a commit. */
		const coveredStrings = (state) => {
			const table = fcSay.rulerTable(state);
			const readouts = [fcSay.statusLine(state), fcSay.boardLabel(state), fcSay.hNote(state), ...fcSay.readoutLines(state), fcSay.noticeLine(state), table.caption, ...table.columns, fcSay.tableFoldBody(state)].filter(Boolean);
			const texts = readouts.flatMap((entry) => [entry.visible, entry.spoken]);
			texts.push(...table.rows.flatMap((row) => row.cells.flatMap((cell) => [cell.line.visible, cell.line.spoken])));
			texts.push(...fcSay.controlsFor(state).flatMap((control) => CONTROL_TEXT[control](state)));
			texts.push(...fcState.allowedHIndices(state).map((_, position) => fcSay.hDescription(state)(position)));
			texts.push(...[...fcMarks.planeMarks(state), ...fcMarks.stripMarks(state)].flatMap((mark) => (mark.label ? [mark.label.text] : [])));
			for (const action of [{ type: 'h', index: state.hIndex }, { type: 'table', open: true }, { type: 'table', open: false }, { type: 'reset' }]) {
				const said = fcSay.announcementFor(state, action);
				if (said) texts.push(said);
			}
			return texts;
		};
		/** True when a text says 0.25 other than as a ruler's length or end. */
		const saysQuarter = (said) => said.replace(POSITION_QUARTER, '').includes('0.25');
		let covered = 0;
		let missesShown = 0;
		for (const misses of [0, 1, 2]) {
			const missActions = Array.from({ length: misses }, () => [{ type: 'guess', index: 1 }, { type: 'check' }]).flat();
			for (const hIndex of fcSetups.PRE_CHECK_H_INDICES) {
				for (let guessIndex = 0; guessIndex <= 20; guessIndex += 1) {
					for (const open of [false, true]) {
						const state = run(...missActions, { type: 'h', index: hIndex }, { type: 'table', open }, { type: 'guess', index: guessIndex });
						assert.equal(state.checked, false);
						assert.deepEqual(fcSay.controlsFor(state), ['guess', 'h', 'check', 'table'], 'no presets, Point x or stages before Check');
						const table = fcSay.rulerTable(state);
						for (const said of coveredStrings(state)) {
							for (const ban of BANS) assert.ok(!ban.test(said), `activation-slopes before Check says ${ban}: "${said}"`);
							assert.ok(!saysQuarter(said), `activation-slopes before Check says 0.25 other than as a ruler: "${said}"`);
						}
						// No slope field holds 0.25: line B's slope and the table's Slope cells.
						const r = fcModel.curveRuler(fcState.curveFor(state), fcState.pointOf(state), fcState.hOf(state));
						assert.ok(!fcNumbers.numberLine(r.slope).visible.includes('0.25'));
						const slopeColumn = table.columns.map(vis).indexOf('Slope') - 1;
						for (const row of table.rows) assert.ok(!row.cells[slopeColumn].line.visible.includes('0.25'));
						// The guess's own texts (its value may be 0.25), then a miss after one more Check: its verdict and Check's
						// announcement never say 0.25 or a ban, and the board with the miss showing holds none either.
						const where = `misses=${misses} h#${hIndex} guess#${guessIndex} table=${open}`;
						const guessOwn = [fcSay.guessFormatFor(state)(guessIndex), fcSay.guessDescriptionFor(state)(guessIndex), fcSay.announcementFor(state, { type: 'guess', index: guessIndex })];
						for (const said of guessOwn) for (const ban of BANS) assert.ok(!ban.test(said), `the guess says ${ban}: ${where}: "${said}"`);
						const checked = fcState.reducer(state, { type: 'check' });
						if (!checked.checked) {
							assert.equal(checked.missShown, true, where);
							const verdict = fcSay.feedbackLine(checked);
							for (const said of [verdict.visible, verdict.spoken, fcSay.announcementFor(checked, { type: 'check' }), ...coveredStrings(checked)]) {
								for (const ban of BANS) assert.ok(!ban.test(said), `activation-slopes with a miss showing says ${ban}: ${where}: "${said}"`);
								assert.ok(!saysQuarter(said), `activation-slopes with a miss showing says 0.25 other than as a ruler: ${where}: "${said}"`);
							}
							missesShown += 1;
						}
						covered += 1;
					}
				}
			}
		}
		assert.equal(covered, 756);
		assert.equal(missesShown, 756 - 3 * 6 * 2, 'every guess but the answer misses');
	}

	// ---- One ochre mark in every reachable state; curves and labels ink ----
	for (const state of reachable) {
		const where = `${state.preset} x=${state.xIndex / 2} h#${state.hIndex} ${state.stage}`;
		const marks = fcMarks.planeMarks(state);
		assert.equal(marks.filter((mark) => mark.color === 'ochre').length, 1, `exactly one ochre mark: ${where}`);
		assert.equal(marks.find((mark) => mark.color === 'ochre').kind, fcMarks.drawsTangent(state) ? 'tangent' : 'ruler', where);
		const curveMarks = marks.filter((mark) => mark.kind === 'float-curve' || mark.kind === 'curve');
		if (state.preset === 'relu-activation') assert.deepEqual(curveMarks.map((mark) => [mark.kind, mark.color]), [['curve', 'ink'], ['curve', 'ink']], where);
		else assert.deepEqual(curveMarks.map((mark) => [mark.curve, mark.of, mark.color]), [[fcState.curveFor(state).id, 'value', 'ink']], where);
		for (const mark of [...marks, ...fcMarks.stripMarks(state)]) if (mark.label) assert.equal(mark.label.color, mark.kind === 'axis-number' ? 'axis' : 'ink', `${mark.kind}'s label: ${where}`);
		assert.equal(fcMarks.stripMarks(state).filter((mark) => mark.color === 'ochre').length, 0, `the strip is ink only: ${where}`);
	}
	// ReLU's corner draws no tangent, so the ruler stays ochre there.
	assert.equal(fcMarks.ochreElement(after({ preset: 'relu-activation', stage: 'tangent' })), 'ruler');

	// ---- Labels of the page's pinned states, and every axis number fits its view ----
	{
		const SIZES = [270, 325, 400];
		const SCALES = [1, 1.25, 1.5];
		const SHORT = hAt(1, 100);
		/** The labels the board places: the week-3 layout for a float preset, the week-2 one for ReLU (CurvePlane.tsx). */
		const placedLabels = (state, size, scale) => {
			const planeSize = layoutPlaneSize(size * scale, scale);
			return fcState.curveFor(state).kind === 'float' ? fcLayout.layoutLabels(fcMarks.rulerDrawing(state), planeSize) : fcLayout.planeLabels(state, planeSize);
		};
		/** Whether the layout that places a label may leave it out: the drawing's rule, or the week-2 rule for ReLU. */
		const optionalOn = (state, mark) => (fcState.curveFor(state).kind === 'float' ? fcMarks.rulerDrawing(state).optionalLabel(mark) : fcMarks.optionalLabel(mark, state.stage === 'slide'));
		// Each pinned state, with the one optional label that gives way on a 270px plane (none elsewhere): the opening's
		// rise label meets the run label, and on tanh and GELU the point's label "(4, ≈ 3.9999)" finds no clear spot beside
		// the flat curve, the tangent and the plane's edge. Each value stays in lines A, B or C. The Tangent and Slope curve
		// states use h = 0.01, as the derivatives page's pinned Tangent state does.
		const pinned = [
			[start, ['rise ≈ 0.2311']],
			...PRESET_IDS.map((preset) => [after({ preset, xIndex: 0, hIndex: SHORT, stage: 'tangent' }), []]),
			[after({ preset: 'sigmoid', xIndex: 8, hIndex: SHORT, stage: 'slope-curve' }), []],
			[after({ preset: 'sigmoid', xIndex: -8, hIndex: SHORT, stage: 'slope-curve' }), []],
			[after({ preset: 'sigmoid', xIndex: 4, hIndex: SHORT, stage: 'slope-curve' }), []],
			[after({ preset: 'tanh', xIndex: 8, hIndex: SHORT, stage: 'slope-curve' }), ['(4, ≈ 0.9993)']],
			[after({ preset: 'tanh', xIndex: -8, hIndex: SHORT, stage: 'slope-curve' }), ['(−4, ≈ −0.9993)']],
			[after({ preset: 'tanh', xIndex: 4, hIndex: SHORT, stage: 'slope-curve' }), ['(2, ≈ 0.9640)']],
			[after({ preset: 'gelu', xIndex: 8, hIndex: SHORT, stage: 'slope-curve' }), ['(4, ≈ 3.9999)']],
			[after({ preset: 'gelu', xIndex: -8, hIndex: SHORT, stage: 'slope-curve' }), ['tangent']],
			[after({ preset: 'gelu', xIndex: 4, hIndex: SHORT, stage: 'slope-curve' }), ['(2, ≈ 1.9545)']],
			[after({ preset: 'relu-activation', xIndex: 8, hIndex: SHORT, stage: 'slope-curve' }), []],
			[after({ preset: 'relu-activation', xIndex: -8, hIndex: SHORT, stage: 'slope-curve' }), []],
		];
		const everySize = (x, y) => ({ 270: { x, y }, 325: { x, y }, 400: { x, y } });
		// In pinned order. At x = 0 (the opening and Tangent) sigmoid's point and tanh's tangent cover the y number 0.5, and
		// sigmoid's tangent crosses x −2; at x = ±4 the point covers x −4 (sigmoid, GELU, ReLU) or tanh's y ±1. The curve
		// itself strikes nothing (ruling 25).
		const NUMBER_PINS = [
			everySize([], [0.5]),
			everySize([-2], [0.5]),
			everySize([], [0.5]),
			{},
			{},
			{},
			everySize([-4], []),
			{},
			everySize([], [1]),
			everySize([], [-1]),
			{},
			{},
			everySize([-4], []),
			{},
			{},
			everySize([-4], []),
		];
		// The axis numbers each pinned state leaves out where a dot or the ochre line covers them, at 270, 325 and 400px and
		// every scale (rulings 24-25: the curve itself strikes none).
		const leftOutOf = (state, planeSize) => {
			const grid = fcLayout.gridNumbers(fcState.curveViewFor(state));
			const numbered = fcState.curveFor(state).kind === 'float' ? fcLayout.numberedValuesFor(fcMarks.rulerDrawing(state), planeSize) : fcLayout.numberedValues(state, planeSize);
			return { x: grid.x.filter((value) => !numbered.x.includes(value)), y: grid.y.filter((value) => !numbered.y.includes(value)) };
		};
		const none = { x: [], y: [] };
		NUMBER_PINS.forEach((expected, index) => {
			const [state] = pinned[index];
			for (const size of SIZES) {
				for (const scale of SCALES) assert.deepEqual(leftOutOf(state, layoutPlaneSize(size * scale, scale)), expected[size] ?? none, `the numbers left out: ${JSON.stringify(state)} on a ${size}px plane at scale ${scale}`);
			}
		});
		for (const [state, phoneDrops] of pinned) {
			const marks = fcMarks.planeMarks(state);
			const optional = new Set(marks.filter((mark) => mark.label && ['tangent', 'rise-leg', 'run-leg', 'point'].includes(mark.kind)).map((mark) => mark.label.text));
			for (const text of phoneDrops) assert.ok(optional.has(text), `only an optional label gives way: "${text}"`);
			for (const text of phoneDrops) {
				const mark = marks.find((entry) => entry.label?.text === text);
				assert.ok(optionalOn(state, mark), `"${text}" is optional where it is laid out`);
				assert.ok(floatStillSaid(state, mark), `"${text}" is still said in line A, B or C`);
			}
			const { x, y } = fcModel.viewNumbers(fcState.curveViewFor(state).view);
			const texts = marks.filter((mark) => mark.label).map((mark) => mark.label.text);
			for (const size of SIZES) {
				for (const scale of SCALES) {
					const placed = placedLabels(state, size, scale);
					const where = `${state.preset} x=${state.xIndex / 2} h#${state.hIndex} ${state.stage} on a ${size}px plane at scale ${scale}`;
					const kept = size === 270 ? texts.filter((entry) => !phoneDrops.includes(entry)) : texts;
					assert.deepEqual(placed.map((label) => label.text), kept, `every label kept: ${where}`);
					for (const label of placed) {
						assert.deepEqual(label.collisions, [], `"${label.text}" is clear: ${where}`);
						const marginX = (fcModel.LABEL_EDGE_MARGIN * (x[1] - x[0])) / size - 1e-9;
						const marginY = (fcModel.LABEL_EDGE_MARGIN * (y[1] - y[0])) / size - 1e-9;
						const { box } = label;
						assert.ok(box.left >= x[0] + marginX && box.right <= x[1] - marginX && box.bottom >= y[0] + marginY && box.top <= y[1] - marginY, `"${label.text}" stays on the plane: ${where}`);
					}
				}
			}
		}
		for (const preset of PRESET_IDS) {
			const curveView = fcSetups.rulerPresetOf(preset).view;
			const { x, y } = fcModel.viewNumbers(curveView.view);
			for (const size of SIZES) {
				const marginX = (fcModel.LABEL_EDGE_MARGIN * (x[1] - x[0])) / size;
				const marginY = (fcModel.LABEL_EDGE_MARGIN * (y[1] - y[0])) / size;
				for (const { name, box } of fcLayout.axisNumberBoxes(curveView, size, fcLayout.gridNumbers(curveView))) {
					assert.ok(box.left >= x[0] + marginX && box.right <= x[1] - marginX && box.bottom >= y[0] + marginY && box.top <= y[1] - marginY, `the ${name} fits the ${preset} view on a ${size}px plane`);
				}
			}
		}
		// Ruling 17 over every reachable state, at every size and scale, as on exp-slope.
		{
			const { collisions, layouts } = checkLeftOutLabels(reachable, {
				sizes: SIZES,
				scales: SCALES,
				labeledOf: (state) => fcMarks.planeMarks(state).filter((mark) => mark.label),
				viewOf: (state) => fcState.curveViewFor(state).view,
				placedOf: placedLabels,
				optionalOf: optionalOn,
				stillSaid: floatStillSaid,
				describe: rulerStateWhere,
				collisionKey: rulerStateKey,
			});
			assert.equal(layouts, reachable.length * 9);
			assert.deepEqual(collisions, []);
		}
		assert.deepEqual(fcLayout.gridNumbers(fcSetups.rulerPresetOf('sigmoid').view), { x: [-4, -2, 2, 4], y: [0.5, 1] });
		assert.deepEqual(fcLayout.gridNumbers(fcSetups.rulerPresetOf('gelu').view), { x: [-4, -2, 2, 4], y: [1, 2, 3, 4, 5] });
	}

	// ---- The slope strips: the week-2 strip checks on each preset's slope ----
	{
		const stripAt = (preset) => (xIndex) => fcMarks.stripMarks(after({ preset, xIndex, stage: 'slope-curve' }));
		for (const preset of FLOAT_PRESETS) {
			const { curve, view: curveView } = fcSetups.rulerPresetOf(preset);
			await checkWeek3SlopeStrip(preset, curveView, floatSlopesAt(curve), stripAt(preset));
			for (let xIndex = -8; xIndex <= 8; xIndex += 1) assert.equal(stripAt(preset)(xIndex).filter((mark) => mark.kind === 'value-dot').length, 1);
		}
		// ReLU's slope is 0 left of the corner and 1 right of it, with open dots at the jump.
		const reluView = fcSetups.rulerPresetOf('relu-activation').view;
		await checkWeek3SlopeStrip('relu-activation', reluView, (at) => (at < 0 ? [0] : at > 0 ? [1] : [0, 1]), stripAt('relu-activation'));
		const corner = stripAt('relu-activation')(0);
		assert.deepEqual(corner.filter((mark) => mark.kind === 'open-dot').map((mark) => mark.at), [[0, 0], [0, 1]]);
		assert.equal(corner.filter((mark) => mark.kind === 'value-dot').length, 0, 'no value at the corner');
		assert.deepEqual(stripAt('relu-activation')(4).find((mark) => mark.kind === 'value-dot').at, [2, 1]);
		assert.deepEqual(
			PRESET_IDS.map((preset) => fcSetups.rulerPresetOf(preset).view.strip),
			[
				{ y: [-0.25, 0.75], labels: [0, 0.5], leftNumbers: [], nameSpot: 'top-left' },
				{ y: [-0.75, 1.25], labels: [-0.5, 0], leftNumbers: [], nameSpot: 'top-left' },
				{ y: [-0.5, 1.5], labels: [0, 1], leftNumbers: [1], nameSpot: 'top-left' },
				{ y: [-0.5, 1.5], labels: [0, 1], leftNumbers: [1], nameSpot: 'top-left' },
			],
		);
		assert.deepEqual(fcMarks.stripMarks(after({ stage: 'tangent' })), [], 'no strip outside Slope curve');
	}
}

// ---- FunctionCurve week 3: chain-of-rulers (decision 0026) ----
// The chain rule board: one ruler through an inner link u = g(x), an outer link y = f(u) and the whole chain f(g(x)),
// shown one view at a time. Every pinned string, every state after Check (210 per view), Reset, the misses, the
// spoiler sweep before Check (2,700 states), one ochre mark, the pinned label states, the views and the island guard.
{
	const F = fraction;
	const chainSetups = await import('../src/components/react/functionCurve/chainSetups.ts');
	const chainState = await import('../src/components/react/functionCurve/chainState.ts');
	const chainSay = await import('../src/components/react/functionCurve/chainDescribe.ts');
	const chainMarks = await import('../src/components/react/functionCurve/chainMarks.ts');
	const fcSetups = await import('../src/components/react/functionCurve/setups.ts');
	const fcLayout = await import('../src/components/react/functionCurve/labelLayout.ts');
	const fcModel = await import('../src/components/react/functionCurve/model.ts');
	const fcCurves = await import('../src/components/react/functionCurve/functions.ts');
	const { NOTATION } = await import('../src/data/notation.mjs');
	const pair = (visible, spoken = visible) => ({ visible, spoken });
	const vis = (entry) => entry.visible;
	const start = chainState.initialChainState();
	const run = (...actions) => actions.reduce(chainState.chainReducer, start);
	/** A state after Check with these fields; every combination used here is one the reducer can reach. */
	const after = (patch) => ({ ...start, checked: true, ...patch });
	const { CHAIN_LADDER, CHAIN_PRE_CHECK, CHAIN_GUESS, CHAIN_PRESETS } = chainSetups;
	const hAt = (n, d) => CHAIN_LADDER.findIndex((h) => compareFractions(h, F(n, d)) === 0);
	const PRESET_IDS = ['chain', 'gears', 'loss-chain'];
	const LINKS = ['inner', 'outer', 'whole'];
	const PASS = [{ type: 'guess', index: 16 }, { type: 'check' }];
	const passed = run(...PASS);

	// ---- The setup's records ----
	assert.deepEqual(CHAIN_LADDER, fcSetups.H_LADDER.filter((h) => compareFractions(absoluteFraction(h), F(1, 1000)) !== 0), 'the chain ladder is H_LADDER without ±0.001');
	assert.equal(CHAIN_LADDER.length, 10);
	assert.deepEqual(CHAIN_PRE_CHECK, [0, 1, 2, 7, 8, 9]);
	assert.deepEqual(CHAIN_PRE_CHECK.map((index) => fcModel.numberText(CHAIN_LADDER[index])), ['−1', '−0.5', '−0.25', '0.25', '0.5', '1']);
	assert.deepEqual(CHAIN_GUESS, { step: F(1, 2), maxIndex: 24, openingIndex: 0, answerIndex: 16 });
	assert.deepEqual(Object.keys(CHAIN_PRESETS), PRESET_IDS);
	const W = fcCurves.WEEK3_CATALOG;
	assert.deepEqual(
		PRESET_IDS.map((id) => {
			const preset = CHAIN_PRESETS[id];
			return [preset.id, preset.label, preset.inner, preset.outer, preset.whole, preset.xIndex, preset.xIndexRange];
		}),
		[
			['chain', pair('Chain: (x² + 1)² at 1', 'Chain: x squared plus 1, all squared, at 1'), W['chain-inner'], W['chain-outer'], W['chain-whole'], 2, [-3, 3]],
			['gears', pair('Gears: 2 · 3x at 0', 'Gears: 2 times 3 x at 0'), W['gears-inner'], W['gears-outer'], W['gears-whole'], 0, [-3, 3]],
			['loss-chain', pair('Loss chain: (2w − 3)² at 0', 'Loss chain: 2 w minus 3, squared, at 0'), W['loss-inner'], W['loss-outer'], W['loss-whole'], 0, [0, 6]],
		],
	);
	// The views: the spec's, with each bottom (and Gears' top) moved out just far enough that every axis number fits a
	// 270px plane with the 4px margin (ruling 15's rule; decision 0026 records the change).
	const viewRecord = (plane) => [fcModel.viewNumbers(plane.view), plane.xLines, plane.yLines, plane.axisNames, plane.equalScale, plane.yScale.kind];
	assert.deepEqual(
		PRESET_IDS.map((id) => LINKS.map((link) => viewRecord(CHAIN_PRESETS[id].views[link]))),
		[
			[
				[{ x: [-2, 2], y: [-0.75, 5.5] }, 1, 1, { x: 'x', y: 'u' }, false, 'linear'],
				[{ x: [0, 6.5], y: [-1.5, 12] }, 1, 2, { x: 'u', y: 'y' }, false, 'linear'],
				[{ x: [-1.75, 1.75], y: [-1.5, 12] }, 1, 2, null, false, 'linear'],
			],
			[
				[{ x: [-1.75, 1.75], y: [-10.25, 10.25] }, 1, 3, { x: 'x', y: 'u' }, false, 'linear'],
				[{ x: [-5.5, 5.5], y: [-10.25, 10.25] }, 2, 3, { x: 'u', y: 'y' }, false, 'linear'],
				[{ x: [-1.75, 1.75], y: [-10.25, 10.25] }, 1, 3, null, false, 'linear'],
			],
			[
				[{ x: [-0.5, 3.5], y: [-1, 7] }, 1, 1, { x: 'w', y: 'u' }, false, 'linear'],
				[{ x: [-1, 7], y: [-3, 26] }, 1, 5, { x: 'u', y: 'loss' }, false, 'linear'],
				[{ x: [-0.5, 3.5], y: [-3, 26] }, 1, 5, { x: 'w', y: 'loss' }, false, 'linear'],
			],
		],
	);
	// The opening (critic must-change 4): Chain, x = 1, h = 1, Whole chain; Reset's target too.
	assert.deepEqual(start, {
		setupId: 'chain-of-rulers',
		checked: false,
		failedChecks: 0,
		preset: 'chain',
		xIndex: 2,
		hIndex: 9,
		guessIndex: 0,
		link: 'whole',
		tangentOn: false,
		tableOpen: false,
		missShown: false,
		answerShown: false,
	});
	assert.deepEqual(chainSetups.CHAIN_OPENING, { preset: 'chain', hIndex: 9, link: 'whole' });

	// ---- chainRulers: whole = inner × outer wherever Δu ≠ 0 ----
	{
		const at = chainSetups.chainRulers(CHAIN_PRESETS.chain, F(1, 1), F(1, 2));
		assert.deepEqual([at.inner.slope, at.outer.slope, at.whole.slope], [F(5, 2), F(21, 4), F(105, 8)]);
		assert.deepEqual([at.outer.start.x, at.outer.run], [F(2, 1), F(5, 4)], 'the outer ruler starts at u = 2 and runs the inner rise');
		assert.equal(chainSetups.chainRulers(CHAIN_PRESETS.chain, F(1, 2), F(-1, 1)).outer, null, 'no outer ruler where Δu = 0');
		const broken = { ...CHAIN_PRESETS.chain, whole: W['chain-inner'] };
		assert.throws(() => chainSetups.chainRulers(broken, F(1, 1), F(1, 2)), { message: 'chainRulers: chain at x = 1, h = 0.5: whole slope is not inner × outer' });
		assert.throws(() => chainSetups.chainRulers(CHAIN_PRESETS.chain, F(1, 1), F(0, 1)), /h = 0/);
		// validateChainSetup names what fails: a view that loses the point, and the broken composition.
		const lostPoint = { ...CHAIN_PRESETS.chain, views: { ...CHAIN_PRESETS.chain.views, outer: { ...CHAIN_PRESETS.chain.views.outer, view: { x: [F(0, 1), F(3, 1)], y: [F(-3, 2), F(12, 1)] } } } };
		assert.throws(() => chainSetups.validateChainSetup({ chain: lostPoint }), { message: 'validateChainSetup: chain loses its point on the outer link at x = −1.5' });
		assert.throws(() => chainSetups.validateChainSetup({ chain: broken }), /whole slope is not inner × outer/);
		chainSetups.validateChainSetup();
	}

	// ---- Before Check: the opening and every pinned string ----
	assert.deepEqual(chainSay.statusLine(start), pair("Find the whole chain's slope exactly at x = 1: try rulers in each view, set your guess, then press Check.", "Find the whole chain's slope exactly at x equals 1: try rulers in each view, set your guess, then press Check."));
	assert.deepEqual(
		chainSay.boardLabel(start),
		pair(
			'The chain y = (x² + 1)², shown as the whole chain, with a ruler from x = 1. Choose the view with Show as and the ruler with the Ruler length h slider, set Your slope for the whole chain at x = 1, then press Check.',
			'The chain y equals x squared plus 1, all squared, shown as the whole chain, with a ruler from x equals 1. Choose the view with Show as and the ruler with the Ruler length h slider, set Your slope for the whole chain at x equals 1, then press Check.',
		),
	);
	assert.deepEqual(
		chainSay.readoutLines(start),
		[
			pair('Point: x = 1, u = 2, y = 4.', 'Point: x equals 1, u equals 2, y equals 4.'),
			pair('Ruler to x = 2: y goes from 4 to 25, rise 21 over run 1, slope 21.', 'Ruler to x equals 2: y goes from 4 to 25, rise 21 over run 1, slope 21.'),
			pair("The ruler's other end, (2, 25), is off the board.", "The ruler's other end, at x equals 2, y equals 25, is off the board."),
			pair("This ruler's slopes: inner 3, outer 7, whole 21."),
		],
	);
	assert.deepEqual(chainSay.hNote(start), pair('h = 0 is left out: rise 0 over run 0 has no value. Shorter rulers appear after Check.', 'h equals 0 is left out: rise 0 over run 0 has no value. Shorter rulers appear after Check.'));
	assert.equal(chainSay.hNote(passed).visible, 'h = 0 is left out: rise 0 over run 0 has no value.');
	{
		const half = hAt(1, 2);
		const views = Object.fromEntries(LINKS.map((link) => [link, chainSay.readoutLines(run({ type: 'h', index: half }, { type: 'link', link }))]));
		for (const link of LINKS) assert.deepEqual(views[link][0], pair('Point: x = 1, u = 2, y = 4.', 'Point: x equals 1, u equals 2, y equals 4.'), `line A on ${link}`);
		assert.deepEqual(views.inner[1], pair('Ruler to x = 1.5: u goes from 2 to 3.25, rise 1.25 over run 0.5, slope 2.5.', 'Ruler to x equals 1.5: u goes from 2 to 3.25, rise 1.25 over run 0.5, slope 2.5.'));
		assert.deepEqual(views.outer[1], pair('Ruler from u = 2 to u = 3.25: rise 6.5625 over run 1.25, slope 5.25.', 'Ruler from u equals 2 to u equals 3.25: rise 6.5625 over run 1.25, slope 5.25.'));
		assert.deepEqual(views.whole[1], pair('Ruler to x = 1.5: y goes from 4 to 10.5625, rise 6.5625 over run 0.5, slope 13.125.', 'Ruler to x equals 1.5: y goes from 4 to 10.5625, rise 6.5625 over run 0.5, slope 13.125.'));
		for (const link of LINKS) {
			assert.equal(views[link].length, 3, `no edge sentence at h = 0.5 on ${link}`);
			assert.deepEqual(views[link][2], pair("This ruler's slopes: inner 2.5, outer 5.25, whole 13.125."), `the slopes line on ${link}`);
		}
	}
	assert.deepEqual(chainSay.edgeLine(run({ type: 'link', link: 'outer' })), pair("The ruler's other end, (5, 25), is off the board.", "The ruler's other end, at u equals 5, y equals 25, is off the board."));
	// The slopes before Check, as the page lists them: h, then inner, outer and whole.
	assert.deepEqual(
		CHAIN_PRE_CHECK.map((hIndex) => chainSay.slopesLine({ ...start, hIndex }).visible),
		[
			"This ruler's slopes: inner 1, outer 3, whole 3.",
			"This ruler's slopes: inner 1.5, outer 3.25, whole 4.875.",
			"This ruler's slopes: inner 1.75, outer 3.5625, whole 6.234375.",
			"This ruler's slopes: inner 2.25, outer 4.5625, whole 10.265625.",
			"This ruler's slopes: inner 2.5, outer 5.25, whole 13.125.",
			"This ruler's slopes: inner 3, outer 7, whole 21.",
		],
	);
	// The labels (CHAIN_LABELS) and the guess slider.
	assert.deepEqual(chainSay.CHAIN_LABELS.showAs, 'Show as');
	assert.deepEqual(chainSay.CHAIN_LABELS.links, { inner: 'Inner link', outer: 'Outer link', whole: 'Whole chain' });
	assert.equal(chainSay.CHAIN_LABELS.tangent, 'Tangent');
	assert.deepEqual(chainSay.CHAIN_LABELS.guess, pair('Your slope for the whole chain at x = 1', 'Your slope for the whole chain at x equals 1'));
	assert.equal(chainSay.CHAIN_LABELS.h, 'Ruler length h');
	assert.equal(chainSay.pointLabel(start), 'Point x');
	assert.equal(chainSay.pointLabel(after({ preset: 'loss-chain', xIndex: 0 })), 'Point w');
	const guessTexts = Array.from({ length: 25 }, (_, index) => chainSay.guessFormat(index));
	assert.deepEqual(guessTexts.slice(0, 4), ['0', '0.5', '1', '1.5']);
	assert.equal(guessTexts[17], '8.5');
	assert.equal(guessTexts[24], '12');
	// A guess slider states only its own value (spec "Slider value texts").
	assert.deepEqual(Array.from({ length: 25 }, (_, index) => chainSay.guessDescription(index)), guessTexts.map((value) => `your slope ${value}`));
	assert.equal(chainSay.announcementFor(run({ type: 'guess', index: 17 }), { type: 'guess', index: 17 }), 'Your slope for the whole chain at x equals 1: 8.5.');
	assert.deepEqual(chainSay.controlsFor(start), ['guess', 'h', 'show-as', 'check', 'table'], 'no Point x, presets or Tangent switch before Check');
	assert.deepEqual(chainSay.presetsFor(start), []);
	assert.deepEqual(chainState.allowedChainH(start), CHAIN_PRE_CHECK);
	assert.deepEqual(chainState.allowedChainH(passed), CHAIN_LADDER.map((_, index) => index));

	// ---- Accessible names (ruling 11, WCAG 2.5.3): every new control's name holds its visible label ----
	{
		const names = [
			[`${chainSay.CHAIN_LABELS.guess.visible}, ${chainSay.CHAIN_LABELS.guess.spoken}`, chainSay.CHAIN_LABELS.guess.visible],
			[chainSay.pointLabel(passed), chainSay.pointLabel(passed)],
			[chainSay.CHAIN_LABELS.h, chainSay.CHAIN_LABELS.h],
			[chainSay.CHAIN_LABELS.showAs, chainSay.CHAIN_LABELS.showAs],
			...LINKS.map((link) => [chainSay.CHAIN_LABELS.links[link], chainSay.CHAIN_LABELS.links[link]]),
			[chainSay.CHAIN_LABELS.tangent, chainSay.CHAIN_LABELS.tangent],
			...chainSay.presetsFor(passed).map((entry) => [entry.label.spoken, entry.label.visible]),
		];
		for (const [name, visible] of names) {
			const words = nameTokens(name);
			assert.ok(nameTokens(visible).every((token) => words.includes(token)), `the accessible name "${name}" holds its label "${visible}"`);
		}
		assert.ok(names[0][0].startsWith(chainSay.CHAIN_LABELS.guess.visible), 'the guess slider is named "<label>, <spokenLabel>"');
		assert.equal(chainSay.alreadyShowingLine('gears'), 'Gears: 2 times 3 x at 0 is already showing.');
	}

	// ---- Check (retry; the answer sets 8) ----
	const evidence = pair("Every ruler's whole slope is its inner slope times its outer slope, and those close in on 2 and 4: 2 × 4 = 8.", "Every ruler's whole slope is its inner slope times its outer slope, and those close in on 2 and 4: 2 times 4 equals 8.");
	assert.deepEqual(chainSay.feedbackLine(passed), pair(`Yes, 8. ${evidence.visible}`, `Yes, 8. ${evidence.spoken}`));
	const twoMisses = [{ type: 'guess', index: 8 }, { type: 'check' }, { type: 'guess', index: 12 }, { type: 'check' }];
	const shown = run(...twoMisses, { type: 'show-answer' });
	assert.deepEqual([shown.guessIndex, shown.checked, shown.answerShown, shown.hIndex, shown.link], [16, true, true, 9, 'whole']);
	assert.deepEqual(chainSay.feedbackLine(shown), pair(`Here it is: 8. ${evidence.visible}`, `Here it is: 8. ${evidence.spoken}`));
	const MISS_ON_4 = pair('Not yet: the outer link sees u = 2, not 1. Look at the Outer link view: where does its point sit?', 'Not yet: the outer link sees u equals 2, not 1. Look at the Outer link view: where does its point sit?');
	const MISS_ON_6 = pair('Not yet: 6 adds the two slopes. Compare one ruler\'s whole slope with its inner and outer slopes.');
	const otherMiss = (g) => `Not yet: ${g} is not where the whole rulers close in. Rulers to the right and left of x = 1 bracket it.`;
	const NUDGE = ' You can now show the answer.';
	assert.deepEqual(chainSay.feedbackLine(run({ type: 'guess', index: 8 }, { type: 'check' })), MISS_ON_4);
	assert.deepEqual(chainSay.feedbackLine(run({ type: 'guess', index: 12 }, { type: 'check' })), MISS_ON_6);
	assert.deepEqual(chainSay.feedbackLine(run({ type: 'guess', index: 5 }, { type: 'check' })), pair(otherMiss('2.5'), 'Not yet: 2.5 is not where the whole rulers close in. Rulers to the right and left of x equals 1 bracket it.'));
	assert.equal(chainSay.feedbackLine(run(...twoMisses)).visible, `${MISS_ON_6.visible}${NUDGE}`);
	const missLines = [];
	for (let guessIndex = 0; guessIndex <= 24; guessIndex += 1) {
		if (guessIndex === 16) continue;
		const once = chainSay.feedbackLine(run({ type: 'guess', index: guessIndex }, { type: 'check' }));
		const twice = chainSay.feedbackLine(run({ type: 'guess', index: guessIndex === 0 ? 1 : 0 }, { type: 'check' }, { type: 'guess', index: guessIndex }, { type: 'check' }));
		const expected = guessIndex === 8 ? MISS_ON_4.visible : guessIndex === 12 ? MISS_ON_6.visible : otherMiss(chainSay.guessFormat(guessIndex));
		assert.equal(once.visible, expected);
		assert.equal(twice.visible, `${expected}${NUDGE}`);
		missLines.push(once, twice);
	}
	// A miss comes after a commit, so it may say "adds", but it never says "×" or "multiply", and never gives 8.
	for (const said of missLines.flatMap((entry) => [entry.visible, entry.spoken])) {
		assert.ok(!/×|multipl/.test(said), `a miss never multiplies: "${said}"`);
		assert.ok(!/(?<![\d.])8(?![\d.])/.test(said), `a miss never gives 8: "${said}"`);
	}
	// Check never moves h, the view or the point.
	{
		const before = run({ type: 'h', index: 1 }, { type: 'link', link: 'inner' }, { type: 'guess', index: 3 });
		const checked = chainState.chainReducer(before, { type: 'check' });
		assert.deepEqual([checked.hIndex, checked.link, checked.xIndex, checked.missShown, checked.failedChecks], [1, 'inner', 2, true, 1]);
		assert.equal(chainState.chainReducer(checked, { type: 'guess', index: 4 }).missShown, false, 'a new guess clears a stale miss');
		assert.equal(chainState.chainReducer(checked, { type: 'h', index: 0 }).missShown, false, 'a new h clears a stale miss');
	}

	// ---- After Check ----
	assert.deepEqual(chainSay.controlsFor(passed), ['point', 'h', 'show-as', 'check', 'presets', 'tangent', 'table']);
	assert.deepEqual(chainSay.presetsFor(passed).map((entry) => entry.id), PRESET_IDS);
	assert.deepEqual(chainSay.statusLine(passed), null);
	assert.deepEqual(
		chainSay.boardLabel(after({ link: 'inner' })),
		pair(
			'The chain y = (x² + 1)², shown as the inner link, with a ruler from x = 1. Move the point with the Point x slider and choose the ruler with Ruler length h.',
			'The chain y equals x squared plus 1, all squared, shown as the inner link, with a ruler from x equals 1. Move the point with the Point x slider and choose the ruler with Ruler length h.',
		),
	);
	assert.equal(chainSay.boardLabel(after({ preset: 'loss-chain', xIndex: 0, link: 'outer' })).visible, 'The chain L = (2w − 3)², shown as the outer link, with a ruler from w = 0. Move the point with the Point w slider and choose the ruler with Ruler length h.');
	assert.deepEqual(chainSay.slopesLine(after({ hIndex: hAt(1, 2) })), pair('Inner 2.5 × outer 5.25 = whole 13.125.', 'Inner 2.5 times outer 5.25 equals whole 13.125.'));
	// The Tangent switch: each link's own tangent; the whole one reads inner × outer (ruling 5).
	const tangentOf = (patch) => chainSay.tangentLine(after({ tangentOn: true, ...patch }));
	assert.deepEqual(tangentOf({ link: 'inner' }), pair('Tangent of the inner link at x = 1: slope 2.', 'Tangent of the inner link at x equals 1: slope 2.'));
	assert.deepEqual(tangentOf({ link: 'outer' }), pair('Tangent of the outer link at u = 2: slope 4.', 'Tangent of the outer link at u equals 2: slope 4.'));
	assert.deepEqual(
		tangentOf({ link: 'whole', hIndex: hAt(1, 100) }),
		pair("Tangent of the whole chain at x = 1: slope 8, which is 2 × 4. This ruler's slope, 8.080401, is 0.080401 above it.", "Tangent of the whole chain at x equals 1: slope 8, which is 2 times 4. This ruler's slope, 8.080401, is 0.080401 above it."),
	);
	assert.equal(chainSay.tangentLine(after({ link: 'whole' })), null, 'no tangent line while the switch is off');
	assert.equal(chainSay.tangentLine({ ...start, tangentOn: true }), null, 'no tangent line before Check');
	// Δu = 0: Chain at x = 0.5, h = −1 (and at x = −0.5, h = 1).
	{
		const flat = (link, patch = {}) => chainSay.readoutLines(after({ xIndex: 1, hIndex: hAt(-1, 1), link, ...patch }));
		assert.deepEqual(flat('inner')[1], pair('Ruler to x = −0.5: u is 1.25 at both ends, rise 0 over run −1, slope 0.', 'Ruler to x equals minus 0.5: u is 1.25 at both ends, rise 0 over run minus 1, slope 0.'));
		assert.deepEqual(flat('outer')[1], pair("The inner link didn't move, so the outer ruler has no length and no slope."));
		assert.deepEqual(flat('whole')[1], pair('Ruler to x = −0.5: y goes from 1.5625 to 1.5625, rise 0 over run −1, slope 0.', 'Ruler to x equals minus 0.5: y goes from 1.5625 to 1.5625, rise 0 over run minus 1, slope 0.'));
		for (const link of LINKS) assert.deepEqual(flat(link).at(-1), pair('Inner 0: the whole ruler is flat, slope 0.'), `the flat slopes line on ${link}`);
		assert.deepEqual(flat('outer', { tangentOn: true }).at(-1), pair('Tangent of the outer link at u = 1.25: slope 2.5.', 'Tangent of the outer link at u equals 1.25: slope 2.5.'));
		assert.equal(chainSay.readoutLines(after({ xIndex: -1, hIndex: hAt(1, 1), link: 'outer' }))[1].visible, "The inner link didn't move, so the outer ruler has no length and no slope.");
	}
	// Gears (after Check only) and Loss chain.
	assert.deepEqual(chainSay.slopesLine(after({ preset: 'gears', xIndex: 0, hIndex: hAt(1, 2) })), pair('Inner 3 × outer 2 = whole 6. Straight links: every ruler gives the same slopes.', 'Inner 3 times outer 2 equals whole 6. Straight links: every ruler gives the same slopes.'));
	{
		const loss = after({ preset: 'loss-chain', xIndex: 0, hIndex: hAt(1, 2) });
		assert.deepEqual(chainSay.pointLine(loss), pair('Point: w = 0, u = 0, loss 9.', 'Point: w equals 0, u equals 0, loss 9.'));
		assert.deepEqual(chainSay.slopesLine(loss), pair('Inner 2 × outer −5 = whole −10.', 'Inner 2 times outer minus 5 equals whole minus 10.'));
		assert.deepEqual(chainSay.tangentLine({ ...loss, tangentOn: true }), pair('Tangent of the whole chain at w = 0: slope −12, which is 2 × (−6). A step to the right lowers the loss.', 'Tangent of the whole chain at w equals 0: slope minus 12, which is 2 times minus 6. A step to the right lowers the loss.'));
		assert.deepEqual(chainSay.rulerLine(loss), pair('Ruler to w = 0.5: loss goes from 9 to 4, rise −5 over run 0.5, slope −10.', 'Ruler to w equals 0.5: loss goes from 9 to 4, rise minus 5 over run 0.5, slope minus 10.'));
		assert.equal(chainSay.rulerLine({ ...loss, link: 'outer' }).visible, 'Ruler from u = 0 to u = 1: rise −5 over run 1, slope −5.');
		assert.equal(chainSay.tangentLine({ ...loss, xIndex: 3, tangentOn: true }).visible, 'Tangent of the whole chain at w = 1.5: slope 0, which is 2 × 0. The loss is flat here.');
		assert.equal(chainSay.tangentLine({ ...loss, xIndex: 6, tangentOn: true }).visible, 'Tangent of the whole chain at w = 3: slope 12, which is 2 × 6. A step to the right raises the loss.');
	}
	assert.equal(chainSay.tangentLine(after({ preset: 'gears', xIndex: 0, tangentOn: true })).visible, "Tangent of the whole chain at x = 0: slope 6, which is 3 × 2. This ruler's slope, 6, matches it.");
	assert.equal(chainSay.tangentLine(after({ xIndex: -2, tangentOn: true })).visible, "Tangent of the whole chain at x = −1: slope −8, which is −2 × 4. This ruler's slope, −3, is 5 above it.");
	// Edge sentences of the other forms (my choice; the spec pins Whole and Outer on Chain).
	assert.deepEqual(chainSay.edgeLine(after({ xIndex: 3, link: 'inner' })), pair("The ruler's other end, (2.5, 7.25), is off the board.", "The ruler's other end, at x equals 2.5, u equals 7.25, is off the board."));
	assert.equal(chainSay.edgeLine(after({ preset: 'loss-chain', xIndex: 6, link: 'whole' })).spoken, "The ruler's other end, at w equals 4, loss 25, is off the board.");
	// Slider value texts after Check.
	assert.equal(chainSay.pointFormat(-3), '−1.5');
	assert.equal(chainSay.pointDescription(after({}))(2), 'x equals 1, u equals 2, y equals 4');
	assert.equal(chainSay.pointDescription(after({ preset: 'loss-chain', xIndex: 0 }))(0), 'w equals 0, u equals 0, loss 9');
	{
		const position = chainState.allowedChainH(passed).indexOf(hAt(1, 2));
		assert.equal(chainSay.hFormat(passed)(position), '0.5');
		assert.equal(chainSay.hDescription(passed)(position), 'h equals 0.5, ruler to x equals 1.5');
		assert.equal(chainSay.hDescription(after({ preset: 'loss-chain', xIndex: 0 }))(position), 'h equals 0.5, ruler to w equals 0.5');
	}
	// Announcements: h says lines B on; a view, point or preset says every line; the switch says its line.
	assert.equal(chainSay.announcementFor(start, { type: 'h', index: 9 }), "Ruler to x equals 2: y goes from 4 to 25, rise 21 over run 1, slope 21. The ruler's other end, at x equals 2, y equals 25, is off the board. This ruler's slopes: inner 3, outer 7, whole 21.");
	assert.equal(chainSay.announcementFor(run({ type: 'link', link: 'inner' }), { type: 'link', link: 'inner' }).split('. ')[0], 'Point: x equals 1, u equals 2, y equals 4');
	assert.equal(chainSay.announcementFor(after({ tangentOn: true, link: 'inner' }), { type: 'tangent', on: true }), 'Tangent of the inner link at x equals 1: slope 2.');
	assert.equal(chainSay.announcementFor(passed, { type: 'check' }), null, 'focus moves to the verdict');
	assert.equal(chainSay.announcementFor(run({ type: 'guess', index: 8 }, { type: 'check' }), { type: 'check' }), MISS_ON_4.spoken);
	assert.equal(chainSay.announcementFor(start, { type: 'reset' }), chainSay.statusLine(start).spoken);

	// ---- Table view ----
	{
		const cells = (table) => table.rows.map((row) => [row.header.visible, ...row.cells.map((cell) => cell.line.visible)]);
		const table = chainSay.chainTable(start);
		assert.deepEqual(table.caption, pair('Rulers of length h from x = 1 through y = (x² + 1)²', 'Rulers of length h from x equals 1 through y equals x squared plus 1, all squared'));
		assert.deepEqual(table.columns, [pair('h'), pair('Inner'), pair('Outer'), pair('Whole')]);
		assert.deepEqual(cells(table), [
			['−1', '1', '3', '3'],
			['−0.5', '1.5', '3.25', '4.875'],
			['−0.25', '1.75', '3.5625', '6.234375'],
			['0.25', '2.25', '4.5625', '10.265625'],
			['0.5', '2.5', '5.25', '13.125'],
			['1 (shown)', '3', '7', '21'],
		]);
		assert.deepEqual(chainSay.tableFoldBody(start), pair('It lists the 6 rulers from x = 1, with the inner, outer and whole slope of each.', 'It lists the 6 rulers from x equals 1, with the inner, outer and whole slope of each.'));
		assert.equal(chainSay.announcementFor({ ...start, tableOpen: true }, { type: 'table', open: true }), 'Table shown under the switch. It lists the 6 rulers from x equals 1, with the inner, outer and whole slope of each.');
		// The widest row: Chain, x = −1.5, h = −0.25.
		assert.deepEqual(cells(chainSay.chainTable(after({ xIndex: -3 }))).find((row) => row[0] === '−0.25'), ['−0.25', '−3.25', '7.3125', '−23.765625']);
		assert.equal(chainSay.chainTable(passed).rows.length, 10);
		// The Outer cell where Δu = 0 reads "none".
		assert.deepEqual(cells(chainSay.chainTable(after({ xIndex: 1 })))[0], ['−1', '0', 'none', '0']);
		// With the Tangent switch on: h | Whole | Miss.
		const withTangent = chainSay.chainTable(after({ tangentOn: true, hIndex: hAt(1, 100) }));
		assert.deepEqual(withTangent.columns.map(vis), ['h', 'Whole', 'Miss']);
		assert.deepEqual(cells(withTangent).slice(4, 6), [['−0.01', '7.920399', '0.079601 below'], ['0.01 (shown)', '8.080401', '0.080401 above']]);
		assert.equal(chainSay.tableFoldBody(after({ tangentOn: true })).visible, "It lists the 10 rulers from x = 1, with the whole slope of each and how far it misses the whole chain's tangent.");
		assert.deepEqual(cells(chainSay.chainTable(after({ preset: 'gears', xIndex: 0, tangentOn: true }))).map((row) => row[2]), Array(10).fill('matches'));
	}

	// ---- Every state after Check: each view × x × h (210 per view), exact within 9 places ----
	const afterStates = [];
	const flatStates = [];
	for (const preset of PRESET_IDS) {
		const [low, high] = CHAIN_PRESETS[preset].xIndexRange;
		for (let xIndex = low; xIndex <= high; xIndex += 1) {
			for (let hIndex = 0; hIndex < CHAIN_LADDER.length; hIndex += 1) {
				const x = F(xIndex, 2);
				const h = CHAIN_LADDER[hIndex];
				const r = chainSetups.chainRulers(CHAIN_PRESETS[preset], x, h);
				if (r.outer === null) flatStates.push(`${preset} x=${fcModel.numberText(x)} h=${fcModel.numberText(h)}`);
				else assert.deepEqual(r.whole.slope, multiplyFractions(r.inner.slope, r.outer.slope), `whole = inner × outer: ${preset} ${xIndex} ${hIndex}`);
				for (const link of LINKS) for (const tangentOn of [false, true]) afterStates.push(after({ preset, xIndex, hIndex, link, tangentOn }));
			}
		}
	}
	assert.equal(afterStates.length, 210 * 3 * 2, '210 states per view (3 presets × 7 points × 10 rulers), with the switch off and on');
	assert.deepEqual(flatStates, ['chain x=−0.5 h=1', 'chain x=0.5 h=−1'], 'the only Δu = 0 states');
	const spokenOf = [];
	for (const state of afterStates) {
		const where = `${state.preset} x=${state.xIndex / 2} h#${state.hIndex} ${state.link} tangent=${state.tangentOn}`;
		const table = chainSay.chainTable(state);
		checkWeek3TableCells('chain-of-rulers', table);
		const lines = [chainSay.boardLabel(state), chainSay.hNote(state), ...chainSay.readoutLines(state), table.caption, ...table.columns, chainSay.tableFoldBody(state), ...table.rows.flatMap((row) => [row.header, ...row.cells.map((cell) => cell.line)])];
		for (const entry of lines) assert.ok(!/≈|\d\/\d/.test(entry.visible), `every value prints exactly within 9 places: ${where}: "${entry.visible}"`);
		spokenOf.push(...lines.map((entry) => entry.spoken));
		spokenOf.push(...chainState.allowedChainH(state).map((_, position) => chainSay.hDescription(state)(position)), chainSay.pointDescription(state)(state.xIndex));
		const everyAction = [
			{ type: 'h', index: state.hIndex },
			{ type: 'point', xIndex: state.xIndex },
			{ type: 'link', link: state.link },
			{ type: 'preset', id: state.preset },
			{ type: 'tangent', on: state.tangentOn },
			{ type: 'table', open: true },
			{ type: 'table', open: false },
			{ type: 'reset' },
			{ type: 'guess', index: state.guessIndex },
			{ type: 'check' },
			{ type: 'show-answer' },
		];
		for (const action of everyAction) {
			const said = chainSay.announcementFor(state, action);
			if (said) spokenOf.push(said);
		}
	}
	for (const said of [...spokenOf, ...missLines.map((entry) => entry.spoken), evidence.spoken]) {
		assert.ok(!/[≈÷×·²ˣ₂₁₀¾σ]|\d\/\d/.test(said), `a spoken line holds a symbol: "${said}"`);
		assert.ok(!said.replaceAll(' (shown)', '').includes('('), `a spoken line holds a bracket: "${said}"`);
		week3SpokenLines.push({ setupId: 'chain-of-rulers', line: said });
	}

	// ---- Reset after any action sequence returns the opening; a no-op returns the same object ----
	{
		const sequences = [
			[{ type: 'h', index: 0 }, { type: 'link', link: 'outer' }, { type: 'table', open: true }],
			[{ type: 'guess', index: 3 }, { type: 'check' }, { type: 'guess', index: 5 }, { type: 'check' }, { type: 'show-answer' }, { type: 'preset', id: 'loss-chain' }, { type: 'point', xIndex: 5 }, { type: 'tangent', on: true }],
			[...PASS, { type: 'preset', id: 'gears' }, { type: 'h', index: 4 }, { type: 'link', link: 'inner' }, { type: 'table', open: true }],
		];
		for (const actions of sequences) assert.deepEqual(chainState.chainReducer(run(...actions), { type: 'reset' }), chainState.initialChainState());
		assert.equal(chainState.chainReducer(start, { type: 'link', link: 'whole' }), start);
		assert.equal(chainState.chainReducer(start, { type: 'h', index: 4 }), start, 'a short ruler waits for Check');
		assert.equal(chainState.chainReducer(start, { type: 'point', xIndex: 0 }), start, 'x waits for Check');
		assert.equal(chainState.chainReducer(start, { type: 'tangent', on: true }), start, 'the Tangent switch waits for Check');
		assert.equal(chainState.chainReducer(start, { type: 'preset', id: 'gears' }), start, 'presets wait for Check');
		assert.equal(chainState.chainReducer(start, { type: 'show-answer' }), start, 'no answer before two misses');
		assert.equal(chainState.chainReducer(passed, { type: 'check' }), passed);
		assert.equal(chainState.chainReducer(passed, { type: 'guess', index: 3 }), passed, 'the guess is fixed after Check');
		const moved = chainState.chainReducer(passed, { type: 'preset', id: 'loss-chain' });
		assert.deepEqual([moved.preset, moved.xIndex, moved.hIndex, moved.link], ['loss-chain', 0, 9, 'whole']);
		assert.throws(() => chainState.chainReducer(passed, { type: 'point', xIndex: 4 }), /outside -3 to 3/);
		assert.throws(() => chainState.chainReducer(start, { type: 'guess', index: 25 }), /outside 0 to 24/);
		assert.equal(chainState.activeChainPresetOf(moved), 'loss-chain');
		assert.equal(chainState.activeChainPresetOf(chainState.chainReducer(moved, { type: 'point', xIndex: 1 })), null);
	}

	// ---- Spoilers before Check (Review Focus 4): 2,700 states ----
	{
		const BANS = [/×/, /times/, /multipl/, /product/, /\badd/, /chain rule/i, /tangent/i, /derivative/, /close in/];
		/** A miss verdict follows a commit: it may say "adds" and "close in", never "×", "multiply" or 8. */
		const MISS_BANS = BANS.filter((ban) => !['\\badd', 'close in'].includes(ban.source));
		let covered = 0;
		for (const misses of [0, 1, 2]) {
			const missActions = Array.from({ length: misses }, (_, index) => [{ type: 'guess', index: [8, 12][index] }, { type: 'check' }]).flat();
			for (const hIndex of CHAIN_PRE_CHECK) {
				for (const link of LINKS) {
					for (let guessIndex = 0; guessIndex <= 24; guessIndex += 1) {
						for (const open of [false, true]) {
							const state = run(...missActions, { type: 'h', index: hIndex }, { type: 'link', link }, { type: 'table', open }, { type: 'guess', index: guessIndex });
							const where = `misses=${misses} h#${hIndex} ${link} guess#${guessIndex} table=${open}`;
							assert.equal(state.checked, false);
							assert.deepEqual(chainSay.controlsFor(state), ['guess', 'h', 'show-as', 'check', 'table'], `no Tangent switch, Point x or presets before Check: ${where}`);
							assert.deepEqual(chainSay.presetsFor(state), []);
							const table = chainSay.chainTable(state);
							checkWeek3TableCells('chain-of-rulers', table);
							const readouts = [chainSay.statusLine(state), chainSay.boardLabel(state), chainSay.hNote(state), ...chainSay.readoutLines(state), table.caption, ...table.columns, chainSay.tableFoldBody(state), ...table.rows.flatMap((row) => [row.header, ...row.cells.map((cell) => cell.line)])].filter(Boolean);
							const texts = readouts.flatMap((entry) => [entry.visible, entry.spoken]);
							texts.push(chainSay.CHAIN_LABELS.guess.visible, chainSay.CHAIN_LABELS.guess.spoken, chainSay.CHAIN_LABELS.h, chainSay.CHAIN_LABELS.showAs, ...Object.values(chainSay.CHAIN_LABELS.links), chainSay.CHAIN_LABELS.check, chainSay.CHAIN_LABELS.showAnswer, tableFold.TABLE_FOLD_LABEL);
							texts.push(...chainState.allowedChainH(state).map((_, position) => chainSay.hDescription(state)(position)));
							texts.push(...chainMarks.chainDrawing(state).marks.flatMap((mark) => (mark.label ? [mark.label.text] : [])));
							for (const action of [{ type: 'h', index: state.hIndex }, { type: 'link', link }, { type: 'table', open: true }, { type: 'table', open: false }, { type: 'reset' }]) {
								const said = chainSay.announcementFor(state, action);
								if (said) texts.push(said);
							}
							for (const said of texts) for (const ban of BANS) assert.ok(!ban.test(said), `chain-of-rulers before Check says ${ban}: ${where}: "${said}"`);
							// The guess's own value text and its announcement may say 8; nothing else does.
							const guessTexts = [chainSay.guessFormat(guessIndex), chainSay.guessDescription(guessIndex), chainSay.announcementFor(state, { type: 'guess', index: guessIndex })];
							for (const said of guessTexts) for (const ban of BANS) assert.ok(!ban.test(said), `the guess says ${ban}: ${where}: "${said}"`);
							// The verdict and Check's announcement, with misses shown, under the bans that still apply after a commit.
							const verdicts = [chainSay.feedbackLine(state), chainSay.feedbackLine(chainState.chainReducer(state, { type: 'check' }))].filter(Boolean);
							const checkSaid = guessIndex === CHAIN_GUESS.answerIndex ? null : chainSay.announcementFor(chainState.chainReducer(state, { type: 'check' }), { type: 'check' });
							for (const said of [...verdicts.flatMap((entry) => [entry.visible, entry.spoken]), ...(checkSaid ? [checkSaid] : [])]) {
								if (said.startsWith('Yes, 8.')) continue;
								for (const ban of MISS_BANS) assert.ok(!ban.test(said), `a miss says ${ban}: ${where}: "${said}"`);
								assert.ok(!/(?<![\d.])8(?![\d.])/.test(said), `a miss gives 8: ${where}: "${said}"`);
							}
							// No slope field equals 8: line B's slope, the slopes line and the table's slope cells.
							const r = chainState.chainRulersOf(state);
							for (const slope of [r.inner.slope, r.outer?.slope, r.whole.slope].filter(Boolean)) assert.notEqual(fcModel.numberText(slope), '8', where);
							for (const row of table.rows) for (const cell of row.cells) assert.notEqual(cell.line.visible, '8', where);
							covered += 1;
						}
					}
				}
			}
		}
		assert.equal(covered, 2700);
	}

	// ---- One ochre mark in every reachable state: the link's ruler, its tangent, or the point on Outer when Δu = 0 ----
	{
		const reachable = [...afterStates];
		for (const hIndex of CHAIN_PRE_CHECK) for (const link of LINKS) reachable.push({ ...start, hIndex, link });
		let pointOchre = 0;
		for (const state of reachable) {
			const where = `${state.preset} x=${state.xIndex / 2} h#${state.hIndex} ${state.link} tangent=${state.tangentOn} checked=${state.checked}`;
			const { marks } = chainMarks.chainDrawing(state);
			const ochre = marks.filter((mark) => mark.color === 'ochre');
			assert.equal(ochre.length, 1, `exactly one ochre mark: ${where}`);
			const flat = state.link === 'outer' && chainState.chainRulersOf(state).outer === null;
			const expected = state.checked && state.tangentOn ? 'tangent' : flat ? 'point' : 'ruler';
			assert.equal(ochre[0].kind, expected, where);
			if (expected === 'point') pointOchre += 1;
			assert.equal(marks.filter((mark) => mark.kind === 'ruler').length, flat ? 0 : 1, `a ruler unless the outer link has none: ${where}`);
			assert.deepEqual(marks.filter((mark) => mark.kind === 'curve').map((mark) => mark.color), ['ink'], where);
			for (const mark of marks) if (mark.label) assert.equal(mark.label.color, 'ink', `${mark.kind}'s label: ${where}`);
			assert.equal(marks.find((mark) => mark.kind === 'point').movable, state.checked && state.link !== 'outer', `the point drags after Check, on Inner and Whole only: ${where}`);
		}
		assert.equal(pointOchre, 2, 'the point is ochre only on Outer with Δu = 0 and the switch off');
		// With the switch on in that state the tangent takes the ochre and the point goes back to ink.
		const flatTangent = chainMarks.chainDrawing(after({ xIndex: 1, hIndex: hAt(-1, 1), link: 'outer', tangentOn: true })).marks;
		assert.deepEqual(flatTangent.filter((mark) => mark.color === 'ochre').map((mark) => mark.kind), ['tangent']);
		assert.equal(flatTangent.find((mark) => mark.kind === 'point').color, 'ink');
	}

	// ---- Labels of C's pinned states at 270, 325 and 400 px and scales 1, 1.25 and 1.5 (ruling 16) ----
	{
		const SIZES = [270, 325, 400];
		const SCALES = [1, 1.25, 1.5];
		const half = hAt(1, 2);
		// Each pinned state with the optional labels that give way on a 270px plane only, each value still in line B: on
		// the Whole chain at h = 0.5 the rise leg runs 0.25 from the right edge, beside the curve, and on Gears the run
		// labels find no spot clear of the steep curve and the ruler.
		const PHONE_DROPS = { inner: [], outer: [], whole: ['rise 6.5625'] };
		const GEARS_DROPS = { inner: ['run 0.5'], outer: ['run 1.5'], whole: ['run 0.5'] };
		const pinned = [
			[start, []],
			...LINKS.map((link) => [{ ...start, hIndex: half, link }, PHONE_DROPS[link]]),
			[after({ hIndex: hAt(1, 100), link: 'whole', tangentOn: true }), []],
			[after({ xIndex: 1, hIndex: hAt(-1, 1), link: 'inner' }), []],
			[after({ xIndex: 1, hIndex: hAt(-1, 1), link: 'outer' }), []],
			...LINKS.map((link) => [after({ preset: 'gears', xIndex: 0, hIndex: half, link }), GEARS_DROPS[link]]),
			[after({ preset: 'loss-chain', xIndex: 0, hIndex: half, link: 'whole' }), []],
			[after({ preset: 'loss-chain', xIndex: 0, hIndex: half, link: 'whole', tangentOn: true }), []],
		];
		const OPTIONAL = ['tangent', 'rise-leg', 'run-leg', 'point'];
		const KNOWN_COLLISIONS = ['gears inner x=0.5 h#9 270px "x" touches rise-leg'];
		/**
		 * True when what a left-out label says is still on screen in words (ruling 17): the point's two coordinates as line
		 * A writes them ("u = 2," or "loss 9."), the run or rise as line B writes it ("over run 0.5," or "rise 1.25 over"),
		 * or, for the tangent's name, the switch on with the tangent's slope in its readout line.
		 */
		const stillSaid = (state, mark) => {
			const [lineA, lineB] = chainSay.readoutLines(state).map(vis);
			const { text } = mark.label;
			switch (mark.kind) {
				case 'tangent':
					return state.checked && state.tangentOn && chainSay.tangentLine(state) !== null;
				case 'run-leg':
					return lineB.includes(` over ${text}, `);
				case 'rise-leg':
					return lineB.includes(`: ${text} over `) || lineB.includes(`, ${text} over `);
				case 'point': {
					const preset = CHAIN_PRESETS[state.preset];
					const input = preset.inner.variable;
					const output = state.preset === 'loss-chain' ? 'loss' : 'y';
					const names = { inner: [input, 'u'], outer: ['u', output], whole: [input, output] }[state.link];
					const values = text.slice(1, -1).split(', ');
					const said = (name, value) => (name === 'loss' ? `loss ${value}` : `${name} = ${value}`);
					return names.every((name, index) => lineA.includes(` ${said(name, values[index])},`) || lineA.endsWith(` ${said(name, values[index])}.`));
				}
				default:
					return false;
			}
		};
		// The check is exact: "0.5" is not found inside "10.5625", nor "1" inside "1.25".
		{
			const point = (text) => ({ kind: 'point', label: { text } });
			assert.ok(stillSaid(start, point('(1, 4)')));
			assert.ok(!stillSaid(start, point('(1, 4.5)')) && !stillSaid(start, point('(0.5, 4)')));
			// The "." form counts only at the very end of line A: "y = 10." is not found inside "y = 10.5625.", nor "u = 3." inside "u = 3.25,".
			assert.ok(stillSaid(after({ xIndex: 3, link: 'whole' }), point('(1.5, 10.5625)')));
			assert.ok(!stillSaid(after({ xIndex: 3, link: 'whole' }), point('(1.5, 10)')) && !stillSaid(after({ xIndex: 3, link: 'inner' }), point('(1.5, 3)')));
			assert.ok(stillSaid({ ...start, hIndex: hAt(1, 2), link: 'inner' }, { kind: 'run-leg', label: { text: 'run 0.5' } }));
			assert.ok(!stillSaid(start, { kind: 'run-leg', label: { text: 'run 0.5' } }));
			assert.ok(stillSaid({ ...start, hIndex: hAt(1, 2), link: 'inner' }, { kind: 'rise-leg', label: { text: 'rise 1.25' } }));
			assert.ok(!stillSaid({ ...start, hIndex: hAt(1, 2), link: 'inner' }, { kind: 'rise-leg', label: { text: 'rise 1.2' } }));
			assert.ok(!stillSaid(start, { kind: 'tangent', label: { text: 'tangent' } }), 'no tangent name before Check');
		}
		// The opening's rise leg stands at x = 2, past the view's right edge: it carries no label, and the edge sentence names the end.
		assert.deepEqual(chainMarks.chainDrawing(start).marks.filter((mark) => mark.label).map((mark) => mark.label.text), ['run 1', '(1, 4)']);
		for (const [state, phoneDrops] of pinned) {
			const drawing = chainMarks.chainDrawing(state);
			const texts = drawing.marks.filter((mark) => mark.label).map((mark) => mark.label.text);
			for (const text of phoneDrops) {
				const mark = drawing.marks.find((entry) => entry.label?.text === text);
				assert.ok(mark && OPTIONAL.includes(mark.kind) && drawing.optionalLabel(mark), `only an optional label gives way: "${text}"`);
				assert.ok(stillSaid(state, mark), `"${text}" is still said in line A or B`);
			}
			for (const size of SIZES) {
				for (const scale of SCALES) {
					const placed = fcLayout.layoutLabels(drawing, layoutPlaneSize(size * scale, scale));
					const where = `${state.preset} x=${state.xIndex / 2} h#${state.hIndex} ${state.link} tangent=${state.tangentOn} on a ${size}px plane at scale ${scale}`;
					const kept = size === 270 ? texts.filter((entry) => !phoneDrops.includes(entry)) : texts;
					assert.deepEqual(placed.map((label) => label.text), kept, `every label kept: ${where}`);
					const { x, y } = fcModel.viewNumbers(drawing.plane.view);
					for (const label of placed) {
						assert.deepEqual(label.collisions, [], `"${label.text}" is clear: ${where}`);
						const marginX = (fcModel.LABEL_EDGE_MARGIN * (x[1] - x[0])) / size - 1e-9;
						const marginY = (fcModel.LABEL_EDGE_MARGIN * (y[1] - y[0])) / size - 1e-9;
						const { box } = label;
						assert.ok(box.left >= x[0] + marginX && box.right <= x[1] - marginX && box.bottom >= y[0] + marginY && box.top <= y[1] - marginY, `"${label.text}" stays on the plane: ${where}`);
					}
				}
			}
		}
		// Every axis number of every link view fits it on every plane size.
		for (const preset of PRESET_IDS) {
			for (const link of LINKS) {
				const plane = CHAIN_PRESETS[preset].views[link];
				const { x, y } = fcModel.viewNumbers(plane.view);
				for (const size of SIZES) {
					const marginX = (fcModel.LABEL_EDGE_MARGIN * (x[1] - x[0])) / size;
					const marginY = (fcModel.LABEL_EDGE_MARGIN * (y[1] - y[0])) / size;
					for (const { name, box } of fcLayout.axisNumberBoxes(plane, size, fcLayout.gridNumbers(plane))) {
						assert.ok(box.left >= x[0] + marginX && box.right <= x[1] - marginX && box.bottom >= y[0] + marginY && box.top <= y[1] - marginY, `the ${name} fits the ${preset} ${link} view on a ${size}px plane`);
					}
				}
			}
		}
		// Ruling 17: in every reachable state, at every size and scale, a label gives way only when it is optional and
		// what it says is still on screen; required labels (the axis names) never do. Every placed label stays on the
		// plane, and none touches anything but one known case: on Gears' inner link at x = 0.5, h = 1 the axis name "x"
		// touches the dotted rise leg on a 270px plane, where a required label keeps its least-crowded spot.
		{
			const reachable = [...afterStates];
			for (const hIndex of CHAIN_PRE_CHECK) for (const link of LINKS) reachable.push({ ...start, hIndex, link });
			const drawingOf = oncePerState(chainMarks.chainDrawing);
			const { collisions, layouts } = checkLeftOutLabels(reachable, {
				sizes: SIZES,
				scales: SCALES,
				labeledOf: (state) => drawingOf(state).marks.filter((mark) => mark.label),
				viewOf: (state) => drawingOf(state).plane.view,
				placedOf: (state, size, scale) => fcLayout.layoutLabels(drawingOf(state), layoutPlaneSize(size * scale, scale)),
				optionalOf: (state, mark) => OPTIONAL.includes(mark.kind) && drawingOf(state).optionalLabel(mark),
				stillSaid,
				describe: (state) => `${state.checked ? 'after' : 'before'} ${state.preset} x=${state.xIndex / 2} h#${state.hIndex} ${state.link} tangent=${state.tangentOn}`,
				collisionKey: (state) => `${state.preset} ${state.link} x=${state.xIndex / 2} h#${state.hIndex}`,
			});
			assert.equal(layouts, (1260 + 18) * 9);
			assert.deepEqual(collisions, KNOWN_COLLISIONS);
		}

		// The views changed only where the axis numbers need room: against the spec's views, the ruler ends off the
		// board are the same on Chain and Loss chain, and on Gears only the ends at y = ±9.6 come on.
		const q = (value) => F(Math.round(value * 4), 4);
		const specView = (x0, x1, y0, y1) => ({ x: [q(x0), q(x1)], y: [q(y0), q(y1)] });
		const SPEC_VIEWS = {
			chain: { inner: specView(-2, 2, 0, 5.5), outer: specView(0, 6.5, -1, 12), whole: specView(-1.75, 1.75, -1, 12) },
			gears: { inner: specView(-1.75, 1.75, -9.5, 9.5), outer: specView(-5.5, 5.5, -9.5, 9.5), whole: specView(-1.75, 1.75, -9.5, 9.5) },
			'loss-chain': { inner: specView(-0.5, 3.5, -1, 7), outer: specView(-1, 7, -1, 26), whole: specView(-0.5, 3.5, -1, 26) },
		};
		const changed = [];
		for (const preset of PRESET_IDS) {
			const [low, high] = CHAIN_PRESETS[preset].xIndexRange;
			for (let xIndex = low; xIndex <= high; xIndex += 1) {
				for (let hIndex = 0; hIndex < CHAIN_LADDER.length; hIndex += 1) {
					const r = chainSetups.chainRulers(CHAIN_PRESETS[preset], F(xIndex, 2), CHAIN_LADDER[hIndex]);
					for (const link of LINKS) {
						if (r[link] === null) continue;
						const end = r[link].end;
						if (fcModel.offBoard(CHAIN_PRESETS[preset].views[link].view, end) !== fcModel.offBoard(SPEC_VIEWS[preset][link], end)) changed.push(`${preset} ${link} x=${xIndex / 2} h=${fcModel.numberText(CHAIN_LADDER[hIndex])}`);
					}
				}
			}
		}
		assert.deepEqual(changed, ['gears outer x=-1.5 h=−0.1', 'gears whole x=-1.5 h=−0.1', 'gears outer x=1.5 h=0.1', 'gears whole x=1.5 h=0.1']);
	}

	// ---- File scans: the island and the chain modules (0020's scans, which cover functionCurve/, and the island) ----
	{
		const island = readText('src/components/react/FunctionCurveChain.tsx');
		for (const token of ['plotColors', 'var(--', '—', 'σ(', 'handleLabels', 'strokeDasharray', 'toFixed', 'formatNumber']) assert.ok(!island.includes(token), `FunctionCurveChain.tsx contains "${token}"`);
		assert.ok(!/#[0-9a-fA-F]{3,8}\b/.test(island) && !/attach="|strokeWidth: \d|weight=\{\d/.test(island), 'FunctionCurveChain.tsx picks no color, side or weight itself');
		assert.ok(/\{[^}]*\bsend\b[^}]*\} = useGuidedBoard\(/.test(island) && !/useReducer|useCommittedSlider|useAnnouncer/.test(island), 'FunctionCurveChain takes its wiring from the shared hook (ruling 20)');
		assert.ok(island.includes('role="switch"') && island.includes('aria-checked={state.tangentOn}'), 'the Tangent control is a switch');
		for (const file of ['chainSetups.ts', 'chainState.ts', 'chainDescribe.ts', 'chainMarks.ts']) {
			const source = readText(`src/components/react/functionCurve/${file}`);
			assert.ok(!/toFixed|formatNumber|decimalText/.test(source), `${file} formats a number outside numbers.ts`);
		}
	}

	// ---- The island guard and the registry ----
	assert.throws(() => fcSetups.assertSetupFamily('FunctionCurveChain', 'chain', 'exp-slope'), { message: 'FunctionCurveChain: setup "exp-slope" belongs to FunctionCurve' });
	fcSetups.assertSetupFamily('FunctionCurveChain', 'chain', 'chain-of-rulers');
	const notationKeys = new Set(NOTATION.map((entry) => entry.key));
	assert.ok(notationKeys.has('composition') && notationKeys.has('inner-value'), 'the registry has composition and inner-value');
}

// ---- FunctionCurve week 3: strips-to-area (decision 0026) ----
// Integrals board 1: left-edge, right-edge and (after Check) middle strips under the hill from 0 to 1, then the area
// itself. The model against closed forms, every pinned string, the table, the spoiler sweep before Check (468 states),
// one ochre element (the strips as one group, or the area), the views and axis numbers, the island guard and the registry.
{
	const F = fraction;
	const area = await import('../src/components/react/functionCurve/area.ts');
	const areaSetups = await import('../src/components/react/functionCurve/areaSetups.ts');
	const areaState = await import('../src/components/react/functionCurve/areaState.ts');
	const areaSay = await import('../src/components/react/functionCurve/areaDescribe.ts');
	const areaMarks = await import('../src/components/react/functionCurve/areaMarks.ts');
	const fcSetups = await import('../src/components/react/functionCurve/setups.ts');
	const fcLayout = await import('../src/components/react/functionCurve/labelLayout.ts');
	const fcModel = await import('../src/components/react/functionCurve/model.ts');
	const fcCurves = await import('../src/components/react/functionCurve/functions.ts');
	const { NOTATION } = await import('../src/data/notation.mjs');
	const pair = (visible, spoken = visible) => ({ visible, spoken });
	const vis = (entry) => entry.visible;
	const W = fcCurves.WEEK3_CATALOG;
	const HILL = W['beta-hill'];
	const BOWL = W['bowl-area'];
	const RULES = ['left', 'right', 'middle'];
	const PRESET_IDS = ['hill', 'whole-hill', 'right-half', 'bowl'];
	const { STRIP_COUNTS, PRE_CHECK_STRIPS, STRIPS_GUESS, AREA_PRESETS } = areaSetups;
	const stripIndexOf = (n) => STRIP_COUNTS.indexOf(n);
	const start = areaState.initialAreaState('strips-to-area');
	const run = (...actions) => actions.reduce(areaState.areaReducer, start);
	/** A state after Check with these fields; every combination used here is one the reducer can reach. */
	const after = (patch) => ({ ...start, checked: true, ...patch });
	const at = (n, rule, patch = {}) => after({ stripIndex: stripIndexOf(n), rule, ...patch });
	const PASS = [{ type: 'guess', index: 5 }, { type: 'check' }];
	const passed = run(...PASS);

	// ---- The model (area.ts), against closed forms ----
	{
		const total = (f, a, b, n, where) => area.stripTotal(f, F(a, 1), F(b, 1), n, where);
		// The hill from 0 to 1, as I's Code plan gives it.
		assert.deepEqual([1, 2, 4, 8].map((n) => total(HILL, 0, 1, n, 'left')), [F(0, 1), F(9, 64), F(57, 256), F(273, 1024)]);
		assert.deepEqual([1, 2, 4, 8].map((n) => total(HILL, 0, 1, n, 'right')), [F(3, 4), F(33, 64), F(105, 256), F(369, 1024)]);
		assert.deepEqual([1, 2, 4].map((n) => total(HILL, 0, 1, n, 'middle')), [F(9, 32), F(39, 128), F(159, 512)]);
		// The presets' intervals and the curves' first slopes at their ends, for the closed forms below.
		const INTERVALS = { hill: [HILL, 0, 1, F(5, 16)], 'whole-hill': [HILL, 0, 2, F(1, 1)], 'right-half': [HILL, 1, 2, F(11, 16)], bowl: [BOWL, 0, 2, F(8, 3)] };
		/** f′ at x from the one piece that covers all of [a, b]: the hill's middle piece, even at its corner at 2. */
		const endSlope = (f, a, b, x) => {
			const inside = f.pieces.find((piece) => (piece.from === null || compareFractions(piece.from, F(a, 1)) <= 0) && (piece.to === null || compareFractions(piece.to, F(b, 1)) >= 0));
			return fcCurves.derivativeCoefficients(inside.coefficients).reduceRight((sum, c) => addFractions(multiplyFractions(sum, F(x, 1)), c), F(0, 1));
		};
		for (const id of PRESET_IDS) {
			const [f, a, b, exact] = INTERVALS[id];
			assert.deepEqual(fcCurves.areaBetween(f, F(a, 1), F(b, 1)), exact, `the ${id} area`);
			const rise = subtractFractions(fcCurves.evaluate(f, F(b, 1)), fcCurves.evaluate(f, F(a, 1)));
			const slopeChange = subtractFractions(endSlope(f, a, b, b), endSlope(f, a, b, a));
			for (const n of STRIP_COUNTS) {
				const width = F(b - a, n);
				const [left, right, middle] = RULES.map((where) => total(f, a, b, n, where));
				// Telescoping: every inner height is in both sums, so right − left = (f(b) − f(a)) × width.
				assert.deepEqual(subtractFractions(right, left), multiplyFractions(rise, width), `${id} n=${n}: right − left`);
				// A cubic piece's middle sum misses by exactly (width²/24)(f′(b) − f′(a)).
				assert.deepEqual(subtractFractions(exact, middle), multiplyFractions(divideFractions(multiplyFractions(width, width), F(24, 1)), slopeChange), `${id} n=${n}: area − middle`);
				// The left sum, added up here strip by strip.
				let byHand = F(0, 1);
				for (let index = 0; index < n; index += 1) byHand = addFractions(byHand, multiplyFractions(fcCurves.evaluate(f, addFractions(F(a, 1), multiplyFractions(F(index, 1), width))), width));
				assert.deepEqual(left, byHand, `${id} n=${n}: the left sum`);
			}
		}
		for (const n of STRIP_COUNTS) {
			assert.deepEqual(subtractFractions(total(HILL, 0, 1, n, 'right'), total(HILL, 0, 1, n, 'left')), F(3, 4 * n), `hill: right − left = (3/4)/${n}`);
			assert.deepEqual(subtractFractions(F(5, 16), total(HILL, 0, 1, n, 'middle')), F(1, 32 * n * n), `hill: 5/16 − middle = 1/(32 · ${n}²)`);
			assert.ok(compareFractions(total(HILL, 0, 1, n, 'left'), F(5, 16)) < 0 && compareFractions(F(5, 16), total(HILL, 0, 1, n, 'right')) < 0, `left < 5/16 < right at n=${n}`);
		}
		// The other presets, as I's Code plan gives them.
		assert.deepEqual([1, 2, 4, 8].map((n) => total(HILL, 0, 2, n, 'left')), [F(0, 1), F(3, 4), F(15, 16), F(63, 64)]);
		assert.deepEqual([1, 2, 4, 8].map((n) => total(HILL, 0, 2, n, 'right')), [F(0, 1), F(3, 4), F(15, 16), F(63, 64)]);
		assert.deepEqual([total(HILL, 1, 2, 4, 'left'), total(HILL, 1, 2, 4, 'right')], [F(195, 256), F(147, 256)]);
		for (const n of [1, 2, 4, 8]) assert.ok(compareFractions(total(HILL, 1, 2, n, 'left'), F(11, 16)) > 0 && compareFractions(F(11, 16), total(HILL, 1, 2, n, 'right')) > 0, `Right half: left > 11/16 > right at n=${n}`);
		assert.deepEqual(RULES.map((where) => total(BOWL, 0, 2, 4, where)), [F(7, 4), F(15, 4), F(21, 8)]);
		// The rows: edges, the point each height is read at, and the height.
		assert.deepEqual(area.stripRows(HILL, F(0, 1), F(1, 1), 4, 'left'), [
			{ from: F(0, 1), to: F(1, 4), at: F(0, 1), height: F(0, 1) },
			{ from: F(1, 4), to: F(1, 2), at: F(1, 4), height: F(21, 256) },
			{ from: F(1, 2), to: F(3, 4), at: F(1, 2), height: F(9, 32) },
			{ from: F(3, 4), to: F(1, 1), at: F(3, 4), height: F(135, 256) },
		]);
		assert.deepEqual(area.stripRows(BOWL, F(0, 1), F(2, 1), 4, 'middle').map((row) => row.height), [F(1, 16), F(9, 16), F(25, 16), F(49, 16)]);
		assert.deepEqual(area.stripRows(HILL, F(0, 1), F(1, 1), 2, 'right').map((row) => row.at), [F(1, 2), F(1, 1)]);
		assert.throws(() => area.stripTotal(HILL, F(0, 1), F(1, 1), 0, 'left'), { message: 'area: 0 strips from 0 to 1 is not a strip sum' });
		assert.throws(() => area.stripTotal(HILL, F(1, 1), F(1, 1), 4, 'left'), { message: 'area: 4 strips from 1 to 1 is not a strip sum' });
		assert.throws(() => area.stripRows(HILL, F(2, 1), F(1, 1), 4, 'right'), { message: 'area: 4 strips from 2 to 1 is not a strip sum' });
		assert.throws(() => area.stripRows(HILL, F(0, 1), F(1, 1), 1.5, 'left'), /1\.5 strips from 0 to 1 is not a strip sum/);
		// The area so far, from 0, and its curve G = (8x³ − 3x⁴)/16 on the hill: continuous, piece by piece.
		assert.deepEqual([F(0, 1), F(1, 2), F(1, 1), F(4, 3), F(3, 2), F(2, 1), F(3, 1)].map((to) => area.areaSoFar(HILL, to)), [F(0, 1), F(13, 256), F(5, 16), F(16, 27), F(189, 256), F(1, 1), F(1, 1)]);
		assert.deepEqual(area.areaSoFar(BOWL, F(-1, 1)), F(-1, 3), 'left of 0 the area so far counts back');
		const G = area.areaSoFarCurve(HILL);
		fcCurves.validateFunction(G, []);
		assert.deepEqual(G.pieces[1].coefficients, [F(0, 1), F(0, 1), F(0, 1), F(1, 2), F(-3, 16)]);
		assert.deepEqual(fcCurves.derivativeCoefficients(G.pieces[1].coefficients), HILL.pieces[1].coefficients, "G's slope is the hill");
		for (let k = -2; k <= 12; k += 1) assert.deepEqual(fcCurves.evaluate(G, F(k, 4)), area.areaSoFar(HILL, F(k, 4)), `G(${k}/4)`);
		assert.deepEqual(fcCurves.evaluate(area.areaSoFarCurve(BOWL), F(2, 1)), F(8, 3));
	}

	// ---- The setup's records (areaSetups.ts) ----
	assert.deepEqual(STRIP_COUNTS, [1, 2, 4, 8, 16, 32, 64]);
	assert.deepEqual(PRE_CHECK_STRIPS, [1, 2, 4]);
	assert.deepEqual(STRIPS_GUESS, { step: F(1, 16), maxIndex: 12, openingIndex: 0, answerIndex: 5 });
	assert.deepEqual(areaSetups.stripsGuessValue(STRIPS_GUESS.answerIndex), fcCurves.areaBetween(HILL, F(0, 1), F(1, 1)), 'the answer is the area under the hill from 0 to 1');
	assert.deepEqual(Object.keys(AREA_PRESETS), PRESET_IDS);
	assert.deepEqual(
		PRESET_IDS.map((id) => [AREA_PRESETS[id].label, AREA_PRESETS[id].curve, AREA_PRESETS[id].from, AREA_PRESETS[id].to]),
		[
			[pair('Hill: 0 to 1'), HILL, F(0, 1), F(1, 1)],
			[pair('Whole hill: 0 to 2'), HILL, F(0, 1), F(2, 1)],
			[pair('Right half: 1 to 2'), HILL, F(1, 1), F(2, 1)],
			[pair('Bowl: x² from 0 to 2', 'Bowl: x squared from 0 to 2'), BOWL, F(0, 1), F(2, 1)],
		],
	);
	// The hill view on the three hill presets, and the derivatives board's own square view object on Bowl.
	const viewRecord = (plane) => [fcModel.viewNumbers(plane.view), plane.xLines, plane.yLines, plane.axisNames, plane.equalScale, plane.yScale.kind];
	for (const id of ['hill', 'whole-hill', 'right-half']) assert.deepEqual(viewRecord(AREA_PRESETS[id].plane), [{ x: [-0.25, 2.25], y: [-0.15, 1.1] }, 0.5, 0.25, null, false, 'linear'], `the ${id} view`);
	assert.equal(AREA_PRESETS.bowl.plane.view, fcSetups.CURVE_VIEWS.square.view, "Bowl uses the square view's own object");
	assert.deepEqual(viewRecord(AREA_PRESETS.bowl.plane), [{ x: [-2.5, 2.5], y: [-0.5, 4.5] }, 1, 1, null, true, 'linear']);
	assert.deepEqual(areaSetups.STRIPS_OPENING, { preset: 'hill', stripIndex: 2, rule: 'left' });
	assert.deepEqual(start, {
		setupId: 'strips-to-area',
		checked: false,
		failedChecks: 0,
		preset: 'hill',
		stripIndex: 2,
		rule: 'left',
		guessIndex: 0,
		stage: 'strips',
		tableOpen: false,
		missShown: false,
		answerShown: false,
	});
	assert.equal(areaState.initialAreaState('area-so-far').setupId, 'area-so-far', 'area-so-far is built (Task 13)');
	// validateAreaSetups names the setup and what fails.
	{
		const SETUP = areaSetups.STRIPS_SETUP;
		areaSetups.validateAreaSetups();
		const broken = (patch) => () => areaSetups.validateAreaSetups([{ ...SETUP, ...patch }]);
		const why = (text) => ({ message: `FunctionCurve setup "strips-to-area": ${text}` });
		assert.throws(broken({ guess: { ...STRIPS_GUESS, answerIndex: 13 } }), why('the answer is off its guess grid'));
		assert.throws(broken({ guess: { ...STRIPS_GUESS, answerIndex: 4 } }), why('the answer 0.25 is not the area 0.3125'));
		assert.throws(broken({ guess: { ...STRIPS_GUESS, openingIndex: 5 } }), why('the guess opens on the answer'));
		assert.throws(broken({ presets: { ...AREA_PRESETS, extra: { ...AREA_PRESETS.hill, id: 'extra' } } }), why('it has 5 presets, more than 4'));
		const notSquare = { ...AREA_PRESETS.bowl, plane: { ...AREA_PRESETS.bowl.plane, view: { x: [F(-5, 2), F(5, 2)], y: [F(-1, 2), F(4, 1)] } } };
		assert.throws(broken({ presets: { ...AREA_PRESETS, bowl: notSquare } }), why('preset "bowl" has an equal-scale view that isn\'t square'));
		assert.throws(broken({ counts: [1, 2, 4, 13] }), why('preset "hill" has a strip edge 1/13 that breaks rule 3'));
		const low = { ...AREA_PRESETS.bowl, plane: { ...AREA_PRESETS.bowl.plane, equalScale: false, view: { x: [F(-5, 2), F(5, 2)], y: [F(-1, 2), F(7, 2)] } } };
		assert.throws(broken({ presets: { ...AREA_PRESETS, bowl: low } }), why('preset "bowl" has a strip top at 4 that leaves the view'));
		assert.throws(broken({ presets: { ...AREA_PRESETS, 'whole-hill': { ...AREA_PRESETS['whole-hill'], to: F(3, 1) } } }), why('preset "whole-hill" has an interval off its view'));
		const thin = { ...AREA_PRESETS['right-half'], from: F(1, 12), to: F(1, 11) };
		assert.throws(broken({ presets: { ...AREA_PRESETS, 'right-half': thin }, counts: [1], preCheckCounts: [1], opening: { ...areaSetups.STRIPS_OPENING, stripIndex: 0 } }), why('preset "right-half" has a strip width 1/132 that breaks rule 3'));
		assert.throws(broken({ guess: { ...STRIPS_GUESS, step: F(5, 48), answerIndex: 3 } }), why('the guess value 1 has no exact decimal'));
		assert.throws(broken({ preCheckCounts: [1, 2, 3] }), why('a strip count offered before Check is missing after it'));
		assert.throws(broken({ opening: { ...areaSetups.STRIPS_OPENING, stripIndex: 3 } }), why('the board opens on strips it does not offer before Check'));
		assert.deepEqual([SETUP.preCheckCounts, SETUP.opening], [PRE_CHECK_STRIPS, areaSetups.STRIPS_OPENING]);
	}

	// ---- Before Check: every pinned string ----
	const HILL_NAME = pair('y = ¾x²(2 − x)', 'y equals three quarters x squared times 2 minus x');
	assert.deepEqual(areaSay.statusLine(start), pair('Find the area under the hill from 0 to 1: try strips, set your guess, then press Check.'));
	assert.equal(areaSay.statusLine(passed), null);
	assert.deepEqual(
		areaSay.boardLabel(start),
		pair(
			`The hill ${HILL_NAME.visible} from 0 to 1 under 4 strips with heights at left edges. Choose the strips with the Strips slider and Strip height, set Your area from 0 to 1, then press Check.`,
			`The hill ${HILL_NAME.spoken} from 0 to 1 under 4 strips with heights at left edges. Choose the strips with the Strips slider and Strip height, set Your area from 0 to 1, then press Check.`,
		),
	);
	assert.equal(areaSay.boardLabel({ ...start, stripIndex: 0, rule: 'right' }).visible.split('. ')[0], `The hill ${HILL_NAME.visible} from 0 to 1 under 1 strip with heights at right edges`);
	const PRE_CHECK_READOUTS = [
		[1, 'left', '1 strip, 1 wide, heights at left edges: total 0.'],
		[1, 'right', '1 strip, 1 wide, heights at right edges: total 0.75.'],
		[2, 'left', '2 strips, 0.5 wide, heights at left edges: total 0.140625.'],
		[2, 'right', '2 strips, 0.5 wide, heights at right edges: total 0.515625.'],
		[4, 'left', '4 strips, 0.25 wide, heights at left edges: total 0.22265625.'],
		[4, 'right', '4 strips, 0.25 wide, heights at right edges: total 0.41015625.'],
	];
	for (const [n, rule, text] of PRE_CHECK_READOUTS) assert.deepEqual(areaSay.readoutLines({ ...start, stripIndex: stripIndexOf(n), rule }), [pair(text)], `${n} ${rule} before Check`);
	assert.deepEqual(areaSay.AREA_LABELS, {
		strips: 'Strips',
		rule: 'Strip height',
		rules: { left: 'Left edge', right: 'Right edge', middle: 'Middle' },
		showAs: 'Show as',
		stages: { strips: 'Strips', area: 'Area' },
		guess: 'Your area from 0 to 1',
		check: 'Check',
		showAnswer: 'Show the answer',
		presets: 'Area presets',
		presetsCaption: 'Areas',
	});
	// The guess has no spokenLabel: its name holds no "=" (critic round 2). It states only its own value.
	const guessTexts = Array.from({ length: 13 }, (_, index) => areaSay.guessFormat(index));
	assert.deepEqual(guessTexts, ['0', '0.0625', '0.125', '0.1875', '0.25', '0.3125', '0.375', '0.4375', '0.5', '0.5625', '0.625', '0.6875', '0.75']);
	assert.deepEqual(Array.from({ length: 13 }, (_, index) => areaSay.guessDescription(index)), guessTexts.map((value) => `your area ${value}`));
	assert.equal(areaSay.announcementFor(run({ type: 'guess', index: 3 }), { type: 'guess', index: 3 }), 'Your area from 0 to 1: 0.1875.');
	// The Strips slider: "4", spoken "4 strips".
	assert.deepEqual(areaState.allowedStrips(start), [0, 1, 2]);
	assert.deepEqual(areaState.allowedStrips(passed), [0, 1, 2, 3, 4, 5, 6]);
	assert.deepEqual([0, 1, 2].map(areaSay.stripsFormat(start)), ['1', '2', '4']);
	assert.deepEqual([0, 1, 2].map(areaSay.stripsDescription(start)), ['1 strip', '2 strips', '4 strips']);
	assert.deepEqual([0, 1, 2, 3, 4, 5, 6].map(areaSay.stripsDescription(passed)), ['1 strip', '2 strips', '4 strips', '8 strips', '16 strips', '32 strips', '64 strips']);
	assert.deepEqual(areaSay.controlsFor(start), ['guess', 'strips', 'rule', 'check', 'table'], 'no Show as and no presets before Check');
	assert.deepEqual(areaState.allowedRules(start), ['left', 'right'], 'no Middle before Check');
	assert.deepEqual(areaState.allowedRules(passed), ['left', 'right', 'middle']);
	assert.deepEqual(areaSay.presetsFor(start), []);

	// ---- Accessible names (ruling 11, WCAG 2.5.3): every control's name holds its visible label ----
	{
		const L = areaSay.AREA_LABELS;
		const names = [L.guess, L.strips, L.rule, ...Object.values(L.rules), L.showAs, ...Object.values(L.stages), ...areaSay.presetsFor(passed).map((entry) => [entry.label.spoken, entry.label.visible])].map((entry) => (Array.isArray(entry) ? entry : [entry, entry]));
		for (const [name, visible] of names) {
			const words = nameTokens(name);
			assert.ok(nameTokens(visible).every((token) => words.includes(token)), `the accessible name "${name}" holds its label "${visible}"`);
		}
		assert.equal(areaSay.alreadyShowingLine('bowl'), 'Bowl: x squared from 0 to 2 is already showing.');
	}

	// ---- Check (retry; the answer sets 0.3125) ----
	const evidence = 'Left-edge strips gave 0, 0.140625 and 0.22265625; right-edge strips gave 0.75, 0.515625 and 0.41015625. Both close in on 0.3125.';
	assert.deepEqual(areaSay.feedbackLine(passed), pair(`Yes, 0.3125. ${evidence}`));
	const twoMisses = [{ type: 'guess', index: 4 }, { type: 'check' }, { type: 'guess', index: 6 }, { type: 'check' }];
	const shown = run(...twoMisses, { type: 'show-answer' });
	assert.deepEqual([shown.guessIndex, shown.checked, shown.answerShown, shown.stripIndex, shown.rule], [5, true, true, 2, 'left']);
	assert.deepEqual(areaSay.feedbackLine(shown), pair(`Here it is: 0.3125. ${evidence}`));
	const missOf = (g) => `Not yet: ${g} is not the area. It lies between the left-edge and right-edge totals for the same strips; with 4 strips, between 0.22265625 and 0.41015625.`;
	const NUDGE = ' You can now show the answer.';
	const missLines = [];
	for (let guessIndex = 0; guessIndex <= 12; guessIndex += 1) {
		if (guessIndex === 5) continue;
		const once = areaSay.feedbackLine(run({ type: 'guess', index: guessIndex }, { type: 'check' }));
		const twice = areaSay.feedbackLine(run({ type: 'guess', index: guessIndex === 0 ? 1 : 0 }, { type: 'check' }, { type: 'guess', index: guessIndex }, { type: 'check' }));
		assert.deepEqual(once, pair(missOf(guessTexts[guessIndex])));
		assert.deepEqual(twice, pair(`${missOf(guessTexts[guessIndex])}${NUDGE}`));
		missLines.push(once, twice);
	}
	// Check never moves the strips, the rule or the guess.
	{
		const before = run({ type: 'strips', index: 0 }, { type: 'rule', rule: 'right' }, { type: 'guess', index: 3 });
		const checked = areaState.areaReducer(before, { type: 'check' });
		assert.deepEqual([checked.stripIndex, checked.rule, checked.guessIndex, checked.missShown, checked.failedChecks], [0, 'right', 3, true, 1]);
		assert.equal(areaState.areaReducer(checked, { type: 'guess', index: 4 }).missShown, false, 'a new guess clears a stale miss');
		assert.equal(areaState.areaReducer(checked, { type: 'strips', index: 1 }).missShown, false, 'new strips clear a stale miss');
		assert.equal(areaState.areaReducer(checked, { type: 'rule', rule: 'left' }).missShown, false, 'a new rule clears a stale miss');
		assert.equal(areaSay.announcementFor(checked, { type: 'check' }), missOf('0.1875'));
	}

	// ---- After Check ----
	assert.deepEqual(areaSay.controlsFor(passed), ['strips', 'rule', 'show-as', 'check', 'presets', 'table']);
	assert.deepEqual(areaSay.presetsFor(passed).map((entry) => entry.id), PRESET_IDS);
	assert.deepEqual(
		areaSay.boardLabel(passed),
		pair(`The hill ${HILL_NAME.visible} from 0 to 1 under 4 strips with heights at left edges. Choose the strips with the Strips slider and Strip height.`, `The hill ${HILL_NAME.spoken} from 0 to 1 under 4 strips with heights at left edges. Choose the strips with the Strips slider and Strip height.`),
	);
	assert.equal(areaSay.boardLabel(at(8, 'middle', { preset: 'bowl' })).visible, 'The bowl y = x² from 0 to 2 under 8 strips with heights at middles. Choose the strips with the Strips slider and Strip height.');
	assert.deepEqual(areaSay.boardLabel(after({ stage: 'area' })), pair(`The hill ${HILL_NAME.visible} with the area from 0 to 1 shaded.`, `The hill ${HILL_NAME.spoken} with the area from 0 to 1 shaded.`));
	assert.equal(areaSay.boardLabel(after({ stage: 'area', preset: 'right-half' })).visible, `The hill ${HILL_NAME.visible} with the area from 1 to 2 shaded.`);
	// Totals beyond 9 places: "p/q ≈ d.dddd", spoken "p over q, about d.dddd".
	assert.deepEqual(areaSay.totalLine(at(8, 'left')), pair('8 strips, 0.125 wide, heights at left edges: total 273/1024 ≈ 0.2666.', '8 strips, 0.125 wide, heights at left edges: total 273 over 1024, about 0.2666.'));
	assert.equal(areaSay.totalLine(at(64, 'right')).visible, '64 strips, 0.015625 wide, heights at right edges: total 20865/65536 ≈ 0.3184.');
	assert.equal(areaSay.totalLine(at(1, 'right', { preset: 'whole-hill' })).visible, '1 strip, 2 wide, heights at right edges: total 0.');
	// The gap line, Left or Right: the factor is |f(b) − f(a)|.
	const GAP_4 = pair('Right-edge total minus left-edge total: 0.1875, that is 0.75 × 0.25.', 'Right-edge total minus left-edge total: 0.1875, that is 0.75 times 0.25.');
	assert.deepEqual(areaSay.readoutLines(at(4, 'left')), [pair('4 strips, 0.25 wide, heights at left edges: total 0.22265625.'), GAP_4]);
	assert.deepEqual(areaSay.readoutLines(at(4, 'right'))[1], GAP_4);
	assert.equal(areaSay.gapLine(at(64, 'right')).visible, 'Right-edge total minus left-edge total: 0.01171875, that is 0.75 × 0.015625.');
	assert.equal(areaSay.gapLine(at(4, 'left', { preset: 'right-half' })).visible, 'Left-edge total minus right-edge total: 0.1875, that is 0.75 × 0.25.');
	assert.equal(areaSay.gapLine(at(4, 'right', { preset: 'bowl' })).visible, 'Right-edge total minus left-edge total: 2, that is 4 × 0.5.');
	assert.equal(areaSay.gapLine(at(4, 'left', { preset: 'whole-hill' })).visible, 'The two totals are equal: the curve is 0 at both ends.');
	assert.equal(areaSay.gapLine(at(4, 'middle')), null, 'no gap line on middles');
	assert.equal(areaSay.gapLine({ ...start }), null, 'no gap line before Check');
	// The middle line: "p/q ≈ d" for a long gap, "just p/q" when it rounds under 0.0001.
	const MIDDLES = [
		[1, '1 strip, heights at middles: total 0.28125, 0.03125 below the area.'],
		[2, '2 strips, heights at middles: total 0.3046875, 0.0078125 below the area.'],
		[4, '4 strips, heights at middles: total 0.310546875, 0.001953125 below the area.'],
		[8, '8 strips, heights at middles: total 639/2048 ≈ 0.3120, 1/2048 ≈ 0.0005 below the area.'],
		[16, '16 strips, heights at middles: total 2559/8192 ≈ 0.3124, 1/8192 ≈ 0.0001 below the area.'],
		[32, '32 strips, heights at middles: total 10239/32768 ≈ 0.3125, just 1/32768 below the area.'],
		[64, '64 strips, heights at middles: total 40959/131072 ≈ 0.3125, just 1/131072 below the area.'],
	];
	for (const [n, text] of MIDDLES) {
		assert.equal(areaSay.totalLine(at(n, 'middle')).visible, text);
		assert.deepEqual(areaSay.readoutLines(at(n, 'middle')), [areaSay.totalLine(at(n, 'middle'))], `only the middle line at n=${n}`);
	}
	assert.equal(areaSay.totalLine(at(8, 'middle')).spoken, '8 strips, heights at middles: total 639 over 2048, about 0.3120, 1 over 2048, about 0.0005 below the area.');
	assert.equal(areaSay.totalLine(at(32, 'middle')).spoken, '32 strips, heights at middles: total 10239 over 32768, about 0.3125, just 1 over 32768 below the area.');
	assert.equal(areaSay.totalLine(at(4, 'middle', { preset: 'bowl' })).visible, '4 strips, heights at middles: total 2.625, 1/24 ≈ 0.0417 below the area.');
	assert.equal(areaSay.totalLine(at(4, 'middle', { preset: 'whole-hill' })).visible, '4 strips, heights at middles: total 1.03125, 0.03125 above the area.');
	assert.equal(areaSay.totalLine(at(64, 'middle', { preset: 'right-half' })).visible, '64 strips, heights at middles: total 90117/131072 ≈ 0.6875, just 5/131072 above the area.');
	// Bowl strips at n = 4: left 1.75, right 3.75, middle 2.625.
	assert.deepEqual(RULES.map((rule) => areaSay.totalLine(at(4, rule, { preset: 'bowl' })).visible.split('total ')[1]), ['1.75.', '3.75.', '2.625, 1/24 ≈ 0.0417 below the area.']);
	// The Area stage: the strip lines, then the area.
	const AREAS = { hill: pair('Area from 0 to 1: 0.3125, that is 5/16.', 'Area from 0 to 1: 0.3125, that is 5 over 16.'), 'whole-hill': pair('Area from 0 to 2: 1.'), 'right-half': pair('Area from 1 to 2: 0.6875, that is 11/16.', 'Area from 1 to 2: 0.6875, that is 11 over 16.'), bowl: pair('Area from 0 to 2: 8/3 ≈ 2.6667.', 'Area from 0 to 2: 8 over 3, about 2.6667.') };
	for (const id of PRESET_IDS) {
		const state = after({ stage: 'area', preset: id });
		assert.deepEqual(areaSay.areaLine(state), AREAS[id], `the ${id} area line`);
		assert.deepEqual(areaSay.readoutLines(state), [...areaSay.readoutLines({ ...state, stage: 'strips' }), AREAS[id]]);
	}
	assert.equal(areaSay.areaLine(passed), null, 'no area line in Strips');
	// Presets and stages keep the strips, the rule and the table.
	{
		const moved = areaState.areaReducer(at(16, 'middle', { tableOpen: true }), { type: 'preset', id: 'bowl' });
		assert.deepEqual([moved.preset, moved.stripIndex, moved.rule, moved.tableOpen, moved.stage], ['bowl', 4, 'middle', true, 'strips']);
		assert.equal(areaState.areaReducer(moved, { type: 'stage', stage: 'area' }).stage, 'area');
		assert.equal(areaState.areaReducer(moved, { type: 'preset', id: 'bowl' }), moved, 'the preset in view changes nothing');
	}
	// Announcements: strips, the rule, a stage or a preset say every readout line.
	assert.equal(areaSay.announcementFor(at(4, 'left'), { type: 'strips', index: 2 }), `4 strips, 0.25 wide, heights at left edges: total 0.22265625. ${GAP_4.spoken}`);
	assert.equal(areaSay.announcementFor(after({ stage: 'area' }), { type: 'stage', stage: 'area' }).split(' Area from')[1], ' 0 to 1: 0.3125, that is 5 over 16.');
	assert.equal(areaSay.announcementFor(start, { type: 'rule', rule: 'left' }), '4 strips, 0.25 wide, heights at left edges: total 0.22265625.');
	assert.equal(areaSay.announcementFor(passed, { type: 'check' }), null, 'focus moves to the verdict');
	assert.equal(areaSay.announcementFor(start, { type: 'reset' }), areaSay.statusLine(start).spoken);

	// ---- Table view: Strip | Height, rows up to 8 strips, then a Total row ----
	{
		const cells = (table) => table.rows.map((row) => [row.header.visible, ...row.cells.map((cell) => cell.line.visible)]);
		const table = areaSay.areaTable(start);
		assert.deepEqual(table.caption, pair(`4 strips under ${HILL_NAME.visible} from 0 to 1, each 0.25 wide, heights at left edges`, `4 strips under ${HILL_NAME.spoken} from 0 to 1, each 0.25 wide, heights at left edges`));
		assert.deepEqual(table.columns, [pair('Strip'), pair('Height')]);
		assert.deepEqual(cells(table), [
			['0 to 0.25', '0'],
			['0.25 to 0.5', '0.08203125'],
			['0.5 to 0.75', '0.28125'],
			['0.75 to 1', '0.52734375'],
			['Total', '0.22265625'],
		]);
		assert.deepEqual(areaSay.tableFoldBody(start), pair('It lists the 4 strips with their heights, then the total.'));
		assert.equal(areaSay.announcementFor({ ...start, tableOpen: true }, { type: 'table', open: true }), 'Table shown under the switch. It lists the 4 strips with their heights, then the total.');
		const one = { ...start, stripIndex: 0, rule: 'right' };
		assert.equal(areaSay.areaTable(one).caption.visible, `1 strip under ${HILL_NAME.visible} from 0 to 1, 1 wide, heights at right edges`);
		assert.deepEqual(cells(areaSay.areaTable(one)), [['0 to 1', '0.75'], ['Total', '0.75']]);
		assert.deepEqual(areaSay.tableFoldBody(one), pair('It lists the 1 strip with its height, then the total.'));
		const eight = areaSay.areaTable(at(8, 'middle'));
		assert.equal(eight.rows.length, 9);
		assert.deepEqual(cells(eight)[0], ['0 to 0.125', '93/16384 ≈ 0.0057']);
		assert.ok(eight.rows[0].cells[0].wraps, 'a "p/q ≈ d" cell may wrap');
		assert.ok(!areaSay.areaTable(start).rows[1].cells[0].wraps, 'an exact decimal stays on one line');
		assert.deepEqual(cells(eight).at(-1), ['Total', '639/2048 ≈ 0.3120']);
		for (const n of [16, 32, 64]) {
			assert.deepEqual(cells(areaSay.areaTable(at(n, 'left'))), [['Total', areaSay.totalLine(at(n, 'left')).visible.split('total ')[1].slice(0, -1)]], `the total only at n=${n}`);
			assert.deepEqual(areaSay.tableFoldBody(at(n, 'left')), pair('It gives the total only: strips are listed one by one up to 8.'));
		}
		assert.equal(areaSay.areaTable(at(16, 'right', { preset: 'bowl' })).caption.visible, '16 strips under y = x² from 0 to 2, each 0.125 wide, heights at right edges');
	}

	// ---- Every state after Check: 4 presets × 7 strip counts × 3 rules × 2 stages ----
	const afterStates = [];
	for (const preset of PRESET_IDS) for (let stripIndex = 0; stripIndex < STRIP_COUNTS.length; stripIndex += 1) for (const rule of RULES) for (const stage of ['strips', 'area']) afterStates.push(after({ preset, stripIndex, rule, stage }));
	assert.equal(afterStates.length, 168);
	const spokenOf = [];
	let largestDenominator = 0;
	const linesOf = (state) => {
		const table = areaSay.areaTable(state);
		checkWeek3TableCells('strips-to-area', table);
		return [areaSay.statusLine(state), areaSay.boardLabel(state), ...areaSay.readoutLines(state), areaSay.feedbackLine(state), table.caption, ...table.columns, areaSay.tableFoldBody(state), ...table.rows.flatMap((row) => [row.header, ...row.cells.map((cell) => cell.line)])].filter(Boolean);
	};
	for (const state of afterStates) {
		const lines = linesOf(state);
		for (const entry of lines) {
			for (const [, , denominator] of entry.visible.matchAll(/(\d+)\/(\d+)/g)) largestDenominator = Math.max(largestDenominator, Number(denominator));
			assert.ok(!/\d\.\d{10}/.test(entry.visible), `no exact decimal past 9 places: "${entry.visible}"`);
		}
		spokenOf.push(...lines.map((entry) => entry.spoken));
		spokenOf.push(...areaState.allowedStrips(state).map((_, position) => areaSay.stripsDescription(state)(position)));
		for (const action of [{ type: 'strips', index: state.stripIndex }, { type: 'rule', rule: state.rule }, { type: 'stage', stage: state.stage }, { type: 'preset', id: state.preset }, { type: 'table', open: true }, { type: 'table', open: false }, { type: 'reset' }, { type: 'check' }, { type: 'show-answer' }]) {
			const said = areaSay.announcementFor(state, action);
			if (said) spokenOf.push(said);
		}
	}
	// No printed fraction has a denominator over 131,072 (the 64 middle strips' gap).
	assert.equal(largestDenominator, 131072);
	for (const said of [...spokenOf, ...missLines.map((entry) => entry.spoken), evidence]) {
		assert.ok(!/[≈÷×·²ˣ₂₁₀¾σ]|\d\/\d/.test(said), `a spoken line holds a symbol: "${said}"`);
		assert.ok(!said.includes('('), `a spoken line holds a bracket: "${said}"`);
		week3SpokenLines.push({ setupId: 'strips-to-area', line: said });
	}

	// ---- Reset after any action sequence returns the opening; a no-op returns the same object ----
	{
		const sequences = [
			[{ type: 'strips', index: 0 }, { type: 'rule', rule: 'right' }, { type: 'table', open: true }],
			[...twoMisses, { type: 'show-answer' }, { type: 'preset', id: 'bowl' }, { type: 'strips', index: 6 }, { type: 'rule', rule: 'middle' }, { type: 'stage', stage: 'area' }],
		];
		for (const actions of sequences) assert.deepEqual(areaState.areaReducer(run(...actions), { type: 'reset' }), start);
		assert.equal(areaState.areaReducer(start, { type: 'rule', rule: 'left' }), start);
		assert.equal(areaState.areaReducer(start, { type: 'strips', index: 3 }), start, '8 strips wait for Check');
		assert.equal(areaState.areaReducer(start, { type: 'rule', rule: 'middle' }), start, 'Middle waits for Check');
		assert.equal(areaState.areaReducer(start, { type: 'stage', stage: 'area' }), start, 'the Area stage waits for Check');
		assert.equal(areaState.areaReducer(start, { type: 'preset', id: 'bowl' }), start, 'presets wait for Check');
		assert.equal(areaState.areaReducer(start, { type: 'show-answer' }), start, 'no answer before two misses');
		assert.equal(areaState.areaReducer(passed, { type: 'check' }), passed);
		assert.equal(areaState.areaReducer(passed, { type: 'guess', index: 3 }), passed, 'the guess is fixed after Check');
		assert.throws(() => areaState.areaReducer(passed, { type: 'strips', index: 7 }), /strip index 7 is outside 0 to 6/);
		assert.throws(() => areaState.areaReducer(start, { type: 'guess', index: 13 }), /guess index 13 is outside 0 to 12/);
		assert.throws(() => areaState.areaReducer(passed, { type: 'preset', id: 'dome' }), /no preset "dome"/);
	}

	// ---- Spoilers before Check: 468 states ----
	{
		const BANS = [/integral/i, /exactly/, /close in/, /5\/16/, /0\.3125/, /area is/, /Middle/, /Area from/];
		const TOTAL_BAN = F(5, 16);
		let covered = 0;
		for (const misses of [0, 1, 2]) {
			const missActions = Array.from({ length: misses }, (_, index) => [{ type: 'guess', index: [4, 6][index] }, { type: 'check' }]).flat();
			for (const stripIndex of [0, 1, 2]) {
				for (const rule of ['left', 'right']) {
					for (let guessIndex = 0; guessIndex <= 12; guessIndex += 1) {
						for (const open of [false, true]) {
							const state = run(...missActions, { type: 'strips', index: stripIndex }, { type: 'rule', rule }, { type: 'table', open }, { type: 'guess', index: guessIndex });
							const where = `misses=${misses} n=${STRIP_COUNTS[stripIndex]} ${rule} guess#${guessIndex} table=${open}`;
							assert.equal(state.checked, false);
							assert.deepEqual(areaSay.controlsFor(state), ['guess', 'strips', 'rule', 'check', 'table'], `no Show as or presets before Check: ${where}`);
							assert.deepEqual(areaState.allowedRules(state), ['left', 'right'], `no Middle before Check: ${where}`);
							assert.deepEqual(areaSay.presetsFor(state), []);
							const texts = linesOf(state).flatMap((entry) => [entry.visible, entry.spoken]);
							const L = areaSay.AREA_LABELS;
							texts.push(L.guess, L.strips, L.rule, L.rules.left, L.rules.right, L.check, L.showAnswer, tableFold.TABLE_FOLD_LABEL);
							texts.push(...areaState.allowedStrips(state).flatMap((_, position) => [areaSay.stripsFormat(state)(position), areaSay.stripsDescription(state)(position)]));
							texts.push(...areaMarks.areaDrawing(state).marks.flatMap((mark) => (mark.label ? [mark.label.text] : [])));
							for (const action of [{ type: 'strips', index: stripIndex }, { type: 'rule', rule }, { type: 'table', open: true }, { type: 'table', open: false }, { type: 'reset' }]) {
								const said = areaSay.announcementFor(state, action);
								if (said) texts.push(said);
							}
							// The verdict after one more Check, and Check's announcement: a miss holds none of the bans.
							const checked = areaState.areaReducer(state, { type: 'check' });
							const verdict = areaSay.feedbackLine(checked);
							if (!checked.checked) texts.push(verdict.visible, verdict.spoken, areaSay.announcementFor(checked, { type: 'check' }));
							// The board with that miss showing: every line, label and announcement it holds.
							if (!checked.checked) {
								assert.equal(checked.missShown, true, where);
								texts.push(...linesOf(checked).flatMap((entry) => [entry.visible, entry.spoken]));
								texts.push(...areaMarks.areaDrawing(checked).marks.flatMap((mark) => (mark.label ? [mark.label.text] : [])));
								for (const action of [{ type: 'strips', index: stripIndex }, { type: 'rule', rule }, { type: 'table', open: true }, { type: 'table', open: false }, { type: 'reset' }]) {
									const said = areaSay.announcementFor(checked, action);
									if (said) texts.push(said);
								}
							}
							for (const said of texts) for (const ban of BANS) assert.ok(!ban.test(said), `strips-to-area before Check says ${ban}: ${where}: "${said}"`);
							// The guess's own value text, description and announcement may say 0.3125; nothing else in them is banned.
							const guessOwn = [areaSay.guessFormat(guessIndex), areaSay.guessDescription(guessIndex), areaSay.announcementFor(state, { type: 'guess', index: guessIndex })];
							for (const said of guessOwn) for (const ban of BANS.filter((entry) => entry.source !== '0\\.3125')) assert.ok(!ban.test(said), `the guess says ${ban}: ${where}: "${said}"`);
							// No total field equals 0.3125: the total, and the table's heights and Total cell.
							const preset = AREA_PRESETS[state.preset];
							assert.notEqual(compareFractions(area.stripTotal(preset.curve, preset.from, preset.to, STRIP_COUNTS[stripIndex], rule), TOTAL_BAN), 0, where);
							for (const row of areaSay.areaTable(state).rows) for (const cell of row.cells) assert.notEqual(cell.line.visible, '0.3125', where);
							covered += 1;
						}
					}
				}
			}
		}
		assert.equal(covered, 468);
	}

	// ---- One ochre element per state: the strips as one group in Strips, the area in Area ----
	const reachable = [...afterStates];
	for (const stripIndex of [0, 1, 2]) for (const rule of ['left', 'right']) reachable.push({ ...start, stripIndex, rule });
	for (const state of reachable) {
		const where = `${state.preset} n=${STRIP_COUNTS[state.stripIndex]} ${state.rule} ${state.stage} checked=${state.checked}`;
		const { marks } = areaMarks.areaDrawing(state);
		const ochre = marks.filter((mark) => mark.color === 'ochre');
		const groups = new Set(ochre.map((mark) => mark.kind));
		assert.equal(groups.size, 1, `exactly one ochre element: ${where}`);
		const preset = AREA_PRESETS[state.preset];
		if (state.stage === 'strips') {
			assert.deepEqual([...groups], ['strip'], where);
			const rows = area.stripRows(preset.curve, preset.from, preset.to, STRIP_COUNTS[state.stripIndex], state.rule);
			assert.deepEqual(
				ochre.map((mark) => [mark.from, mark.to]),
				rows.map((row) => [[toNumber(row.from), 0], [toNumber(row.to), toNumber(row.height)]]),
				`one strip mark per strip, flat ones too: ${where}`,
			);
			assert.ok(ochre.every((mark) => mark.lineStyle === 'dashed'), where);
			assert.ok(!marks.some((mark) => mark.kind === 'area'), where);
		} else {
			assert.deepEqual(ochre.map((mark) => mark.kind), ['area'], where);
			assert.ok(!marks.some((mark) => mark.kind === 'strip'), where);
			const [{ domain }] = ochre[0].pieces;
			assert.deepEqual([domain[0], ochre[0].pieces.at(-1).domain[1]], [toNumber(preset.from), toNumber(preset.to)], where);
		}
		const curves = marks.filter((mark) => mark.kind === 'curve');
		assert.ok(curves.length > 0 && curves.every((mark) => mark.color === 'ink' && mark.lineStyle === 'solid'), `the curve is ink: ${where}`);
		assert.equal(marks.at(-1).kind, 'curve', `the curve is drawn over the strips and the area: ${where}`);
		assert.ok(!marks.some((mark) => mark.kind === 'point'), where);
		assert.deepEqual(areaMarks.areaDrawing(state).plane, preset.plane, where);
	}

	// ---- Labels and axis numbers (rulings 15-18): I's pinned states at 270, 325 and 400 px and scales 1, 1.25, 1.5 ----
	{
		const SIZES = [270, 325, 400];
		const SCALES = [1, 1.25, 1.5];
		const pinned = [];
		for (const stripIndex of [0, 1, 2]) for (const rule of ['left', 'right']) pinned.push({ ...start, stripIndex, rule });
		for (const n of [4, 16, 32, 64]) for (const rule of RULES) pinned.push(at(n, rule));
		for (const preset of PRESET_IDS) pinned.push(after({ preset, stage: 'area' }));
		const keyOf = (state) => JSON.stringify(state);
		const reachableKeys = new Set(reachable.map(keyOf));
		for (const state of pinned) assert.ok(reachableKeys.has(keyOf(state)), `the pinned state is reachable: ${keyOf(state)}`);
		// The plane carries no text of its own (strips and the area are read out, not labeled), so every label is kept
		// trivially. What gives way is an axis number a strip's outline crosses (ruling 19): checked here against the
		// measured number extents (18px text, 11.5px a character; a y number's ink from 5px right of the axis, 7.1px below
		// to 9.9px above its value) and the outline's half stroke, independently of labelLayout.
		const strikesYNumber = (state, value, size) => {
			const { x, y } = fcModel.viewNumbers(AREA_PRESETS[state.preset].plane.view);
			const ux = (x[1] - x[0]) / size;
			const uy = (y[1] - y[0]) / size;
			const half = 1;
			const box = { left: (5 - half) * ux, right: (5 + fcModel.axisNumber(value).length * 11.5 + half) * ux, bottom: value - (7.1 + half) * uy, top: value + (9.9 + half) * uy };
			const preset = AREA_PRESETS[state.preset];
			return area.stripRows(preset.curve, preset.from, preset.to, STRIP_COUNTS[state.stripIndex], state.rule).some((row) => {
				const [x0, x1, top] = [toNumber(row.from), toNumber(row.to), toNumber(row.height)];
				const topCrosses = top >= box.bottom && top <= box.top && x1 >= box.left && x0 <= box.right;
				const sideCrosses = [x0, x1].some((side) => side >= box.left && side <= box.right) && top >= box.bottom;
				return topCrosses || sideCrosses;
			});
		};
		const leftOut = (drawing, layoutSize) => {
			const grid = fcLayout.gridNumbers(drawing.plane);
			const kept = fcLayout.numberedValuesFor(drawing, layoutSize);
			return { x: grid.x.filter((value) => !kept.x.includes(value)), y: grid.y.filter((value) => !kept.y.includes(value)) };
		};
		const leftOutAt = new Map();
		for (const state of reachable) {
			const drawing = areaMarks.areaDrawing(state);
			assert.deepEqual(drawing.marks.filter((mark) => mark.label), [], 'the plane draws no labels');
			const where = `${state.preset} n=${STRIP_COUNTS[state.stripIndex]} ${state.rule} ${state.stage} checked=${state.checked}`;
			for (const size of SIZES) {
				for (const scale of SCALES) {
					const layoutSize = layoutPlaneSize(size * scale, scale);
					assert.deepEqual(fcLayout.layoutLabels(drawing, layoutSize), []);
					const gone = leftOut(drawing, layoutSize);
					assert.deepEqual(gone.x, [], `no x number gives way: ${where} on a ${size}px plane at scale ${scale}`);
					const struck = state.stage === 'area' ? [] : fcLayout.gridNumbers(drawing.plane).y.filter((value) => strikesYNumber(state, value, layoutSize));
					assert.deepEqual(gone.y, struck, `exactly the y numbers a strip outline crosses give way: ${where} on a ${size}px plane at scale ${scale}`);
					if (scale === 1) leftOutAt.set(`${keyOf(state)}@${size}`, gone.y);
					else assert.deepEqual(gone.y, leftOutAt.get(`${keyOf(state)}@${size}`), `the same numbers give way at every scale: ${where} at ${size}px`);
				}
			}
		}
		// The pinned states' numbers that give way, per size [270, 325, 400] (ruling 19).
		const PINNED_LEFT_OUT = [
			[{ ...start, stripIndex: 0, rule: 'right' }, [[0.75], [0.75], [0.75]]],
			[{ ...start, stripIndex: 1, rule: 'right' }, [[0.25], [0.25], [0.25]]],
			[{ ...start, stripIndex: 2, rule: 'right' }, [[0.25], [0.25], [0.25]]],
			[at(4, 'right'), [[0.25], [0.25], [0.25]]],
			[at(16, 'left'), [[0.25], [], []]],
			[at(16, 'right'), [[0.25], [0.25], []]],
			[at(16, 'middle'), [[0.25], [], []]],
			...[32, 64].flatMap((n) => RULES.map((rule) => [at(n, rule), [[0.25], [], []]])),
		];
		const pinnedKeys = new Set(PINNED_LEFT_OUT.map(([state]) => keyOf(state)));
		for (const [state, perSize] of PINNED_LEFT_OUT) SIZES.forEach((size, index) => assert.deepEqual(leftOutAt.get(`${keyOf(state)}@${size}`), perSize[index], `pinned: ${keyOf(state)} at ${size}px`));
		for (const state of pinned.filter((entry) => !pinnedKeys.has(keyOf(entry)))) for (const size of SIZES) assert.deepEqual(leftOutAt.get(`${keyOf(state)}@${size}`), [], `pinned: nothing gives way in ${keyOf(state)} at ${size}px`);
		// The crossings the Task 12 review found off the pinned states, at every size.
		for (const [state, value] of [[at(1, 'right', { preset: 'bowl' }), 4], [at(1, 'middle', { preset: 'bowl' }), 1], [at(1, 'middle', { preset: 'whole-hill' }), 0.75], [at(2, 'right', { preset: 'whole-hill' }), 0.75]]) {
			for (const size of SIZES) assert.deepEqual(leftOutAt.get(`${keyOf(state)}@${size}`), [value], `${keyOf(state)} at ${size}px`);
		}
		// Every axis number of each view fits it with the 4px margin (the hill view's top moved from 1.05 to 1.1 for the 1).
		for (const id of PRESET_IDS) {
			const { plane } = AREA_PRESETS[id];
			const { x, y } = fcModel.viewNumbers(plane.view);
			for (const size of SIZES) {
				const marginX = (fcModel.LABEL_EDGE_MARGIN * (x[1] - x[0])) / size;
				const marginY = (fcModel.LABEL_EDGE_MARGIN * (y[1] - y[0])) / size;
				for (const { name, box } of fcLayout.axisNumberBoxes(plane, size, fcLayout.gridNumbers(plane))) {
					assert.ok(box.left >= x[0] + marginX && box.right <= x[1] - marginX && box.bottom >= y[0] + marginY && box.top <= y[1] - marginY, `the ${name} fits the ${id} view on a ${size}px plane`);
				}
			}
		}
		assert.deepEqual(fcLayout.gridNumbers(AREA_PRESETS.hill.plane), { x: [0.5, 1, 1.5, 2], y: [0.25, 0.5, 0.75, 1] });
	}

	// ---- File scans, the island guard and the registry ----
	{
		const island = readText('src/components/react/FunctionCurveArea.tsx');
		for (const token of ['plotColors', 'var(--', '—', 'σ(', 'handleLabels', 'strokeDasharray', 'toFixed', 'formatNumber']) assert.ok(!island.includes(token), `FunctionCurveArea.tsx contains "${token}"`);
		assert.ok(!/#[0-9a-fA-F]{3,8}\b/.test(island) && !/attach="|strokeWidth: \d|weight=\{\d/.test(island), 'FunctionCurveArea.tsx picks no color, side or weight itself');
		assert.ok(island.includes('assertSetupFamily("FunctionCurveArea", "area", setup)'), 'the island checks its family');
		assert.ok(/\{[^}]*\bsend\b[^}]*\} = useGuidedBoard\(/.test(island) && !/useReducer|useCommittedSlider|useAnnouncer/.test(island), 'FunctionCurveArea takes its wiring from the shared hook (ruling 20)');
		assert.ok(/const send = useCallback\(\s*\(action: A\) => \{\s*sliderGuard\.interrupt\(\);/.test(readText('src/components/react/guided/useGuidedBoard.ts')), 'every non-slider action interrupts the slider guard first');
		assert.ok(!island.includes('spokenLabel'), 'the guess has no spokenLabel');
		for (const file of ['area.ts', 'areaSetups.ts', 'areaState.ts', 'areaDescribe.ts', 'areaMarks.ts']) {
			const source = readText(`src/components/react/functionCurve/${file}`);
			assert.ok(!/toFixed|formatNumber|decimalText/.test(source), `${file} formats a number outside numbers.ts`);
			for (const token of ['—', 'σ(', 'sigma(']) assert.ok(!source.includes(token), `${file} contains "${token}"`);
		}
		assert.throws(() => fcSetups.assertSetupFamily('FunctionCurveArea', 'area', 'exp-slope'), { message: 'FunctionCurveArea: setup "exp-slope" belongs to FunctionCurve' });
		assert.throws(() => fcSetups.assertSetupFamily('FunctionCurveArea', 'area', 'chain-of-rulers'), { message: 'FunctionCurveArea: setup "chain-of-rulers" belongs to FunctionCurveChain' });
		fcSetups.assertSetupFamily('FunctionCurveArea', 'area', 'strips-to-area');
		const binWidth = NOTATION.find((entry) => entry.key === 'bin-width');
		assert.ok(binWidth && binWidth.meaning.includes('one strip under a curve'), 'the bin-width key covers a strip under a curve');
	}
}

// ---- FunctionCurve week 3: area-so-far (decision 0026) ----
// Integrals board 2: the hill shaded from 0 to To, the one-shot question "where does the area so far grow fastest",
// then the area-so-far curve in a panel under the plane. Values, every pinned string, the refusal, the table, the
// spoiler sweep before Check (48 paths, 30 distinct states), one ochre element, the "top" label and the panel at every size and scale.
{
	const F = fraction;
	const area = await import('../src/components/react/functionCurve/area.ts');
	const areaSetups = await import('../src/components/react/functionCurve/areaSetups.ts');
	const areaState = await import('../src/components/react/functionCurve/areaState.ts');
	const areaSay = await import('../src/components/react/functionCurve/areaDescribe.ts');
	const areaMarks = await import('../src/components/react/functionCurve/areaMarks.ts');
	const fcLayout = await import('../src/components/react/functionCurve/labelLayout.ts');
	const fcModel = await import('../src/components/react/functionCurve/model.ts');
	const fcCurves = await import('../src/components/react/functionCurve/functions.ts');
	const fcPlane = await import('../src/components/react/functionCurve/planeModel.ts');
	const fcMarks = await import('../src/components/react/functionCurve/marks.ts');
	const pair = (visible, spoken = visible) => ({ visible, spoken });
	const vis = (entry) => entry.visible;
	const HILL = fcCurves.WEEK3_CATALOG['beta-hill'];
	const { TO_STOPS, PRE_CHECK_TO, TO_LABELS } = { ...areaSetups, ...areaSay };
	const start = areaState.initialAreaState('area-so-far');
	const run = (...actions) => actions.reduce(areaState.areaReducer, start);
	const after = (patch) => ({ ...start, checked: true, choice: 'top', ...patch });
	const HILL_NAME = pair('y = ¾x²(2 − x)', 'y equals three quarters x squared times 2 minus x');
	const STOP_TEXTS = ['0', '0.5', '1', '4/3', '1.5', '2'];
	const STOP_SPOKEN = ['0', '0.5', '1', '4 over 3', '1.5', '2'];

	// ---- Values (I's Code plan) ----
	assert.deepEqual(area.areaSoFar(HILL, F(4, 3)), F(16, 27));
	assert.deepEqual(fcCurves.evaluate(HILL, F(4, 3)), F(8, 9));
	assert.deepEqual(fcCurves.slopeAt(HILL, F(4, 3)), { kind: 'exact', value: F(0, 1) }, "the hill's top is flat");
	assert.deepEqual([F(1, 2), F(3, 2)].map((to) => area.areaSoFar(HILL, to)), [F(13, 256), F(189, 256)]);
	assert.deepEqual(subtractFractions(area.areaSoFar(HILL, F(3, 2)), area.areaSoFar(HILL, F(1, 1))), F(109, 256));
	assert.deepEqual(subtractFractions(area.areaSoFar(HILL, F(2, 1)), area.areaSoFar(HILL, F(3, 2))), F(67, 256));
	assert.deepEqual([F(1, 2), F(1, 1), F(3, 2)].map((x) => fcCurves.evaluate(HILL, x)), [F(9, 32), F(3, 4), F(27, 32)]);
	// The hill rises on [0, 4/3] and falls on [4/3, 2], on a fine Fraction grid of its slope.
	for (let k = 1; k < 96; k += 1) {
		const x = F(k, 48);
		const slope = fcCurves.slopeAt(HILL, x).value;
		assert.equal(Math.sign(slope.numerator), compareFractions(x, F(4, 3)) < 0 ? 1 : compareFractions(x, F(4, 3)) > 0 ? -1 : 0, `the hill's slope at ${k}/48`);
	}

	// ---- The setup's records ----
	assert.deepEqual(TO_STOPS, [F(0, 1), F(1, 2), F(1, 1), F(4, 3), F(3, 2), F(2, 1)]);
	assert.deepEqual(PRE_CHECK_TO, [0, 1, 2]);
	assert.deepEqual(areaSetups.FASTEST_CHOICES, ['near-0', 'top', 'near-2']);
	assert.equal(areaSetups.FASTEST_ANSWER, 'top');
	assert.deepEqual(start, { setupId: 'area-so-far', checked: false, failedChecks: 0, toIndex: 1, choice: null, stage: 'area', tableOpen: false, refused: false });
	assert.throws(() => areaState.initialAreaState('stack-layers'), { message: 'FunctionCurveArea: no area setup "stack-layers"' });
	// Its own view: the hill view with the right edge at 2.15 (rulings 15 and 18), and the panel on the same x.
	const viewRecord = (plane) => [fcModel.viewNumbers(plane.view), plane.xLines, plane.yLines, plane.axisNames, plane.equalScale, plane.yScale.kind];
	assert.deepEqual(viewRecord(areaSetups.TO_PRESET.plane), [{ x: [-0.25, 2.15], y: [-0.15, 1.1] }, 0.5, 0.25, null, false, 'linear']);
	assert.deepEqual(viewRecord(areaSetups.PANEL_PLANE), [{ x: [-0.25, 2.15], y: [-0.25, 1.25] }, 0.5, 0.5, null, false, 'linear']);
	assert.equal(areaSetups.TO_PRESET.curve, HILL);
	// validateToSetup names the setup and what fails.
	{
		const SETUP = areaSetups.TO_SETUP;
		areaSetups.validateToSetup();
		const broken = (patch) => () => areaSetups.validateToSetup({ ...SETUP, ...patch });
		const why = (text) => ({ message: `FunctionCurve setup "area-so-far": ${text}` });
		assert.throws(broken({ stops: [...TO_STOPS, F(25, 13)] }), why('the To stop 25/13 breaks rule 3'));
		assert.throws(broken({ stops: [...TO_STOPS, F(5, 2)] }), why('the To stop 5/2 is off the hill'));
		assert.throws(broken({ stops: [F(1, 2), F(0, 1), ...TO_STOPS.slice(2)] }), why('the To stops do not rise'));
		assert.throws(broken({ preCheck: [0, 1, 6] }), why('a To stop before Check is not a stop'));
		assert.throws(broken({ openingIndex: 3 }), why('the board opens on a To stop it does not offer before Check'));
		assert.throws(broken({ top: F(5, 4) }), why('the top is not a To stop'));
		assert.throws(broken({ top: F(3, 2) }), why('the hill is not flat at its top 3/2'));
		const flatTop = { ...SETUP.preset, curve: fcCurves.WEEK3_CATALOG['bowl-area'] };
		assert.throws(broken({ preset: flatTop, top: F(0, 1), stops: [F(0, 1), F(1, 1)], preCheck: [0], openingIndex: 0, panel: { ...SETUP.panel, view: { ...SETUP.panel.view, y: [F(-1, 4), F(5, 1)] } } }), why('a To stop is taller than the top'));
		assert.throws(broken({ panel: { ...SETUP.panel, view: { ...SETUP.panel.view, y: [F(-1, 4), F(3, 4)] } } }), why('the area so far at 2 leaves the lower panel'));
	}

	// ---- Before Check: every pinned string ----
	const STATUS = pair('Slide To and watch the shaded area, then choose where the area so far grows fastest and press Check.');
	assert.deepEqual(areaSay.statusLine(start), STATUS);
	const label = (to, spoken, tail) => pair(`The hill ${HILL_NAME.visible} shaded from 0 to ${to}. ${tail}`, `The hill ${HILL_NAME.spoken} shaded from 0 to ${spoken}. ${tail}`);
	const BEFORE_TAIL = 'Move To with the To slider, then answer the question below and press Check.';
	assert.deepEqual(areaSay.boardLabel(start), label('0.5', '0.5', BEFORE_TAIL));
	const PRE_READOUTS = [[pair('Area from 0 to 0: 0.')], [pair('Area from 0 to 0.5: 0.05078125.'), pair('The hill is 0.28125 tall at 0.5.')], [pair('Area from 0 to 1: 0.3125.'), pair('The hill is 0.75 tall at 1.')]];
	for (const toIndex of PRE_CHECK_TO) assert.deepEqual(areaSay.readoutLines({ ...start, toIndex }), PRE_READOUTS[toIndex], `the readouts at To = ${STOP_TEXTS[toIndex]} before Check`);
	assert.equal(areaSay.readoutLines({ ...start, toIndex: 1 }).map(vis).join(' '), 'Area from 0 to 0.5: 0.05078125. The hill is 0.28125 tall at 0.5.');
	assert.deepEqual(TO_LABELS, {
		to: 'To',
		choice: 'The area so far grows fastest',
		choices: {
			'near-0': pair('Near 0, where the hill starts'),
			top: pair("At the hill's top, x = 4/3", "At the hill's top, x equals 4 over 3"),
			'near-2': pair('Near 2, where the hill ends'),
		},
		showAs: 'Show as',
		stages: { area: 'Area', 'area-so-far': 'Area-so-far curve' },
		check: 'Check',
		showAnswer: 'Show the answer',
		refusal: 'Pick where the area so far grows fastest first.',
		panel: 'area so far',
		top: 'top',
	});
	assert.deepEqual(areaSay.controlsFor(start), ['to', 'choice', 'check', 'table'], 'no Show as before Check');
	assert.deepEqual(areaSay.presetsFor(start), []);
	assert.deepEqual(areaState.allowedTo(start), [0, 1, 2]);
	assert.deepEqual([0, 1, 2].map(areaSay.toFormat(start)), ['0', '0.5', '1']);
	assert.deepEqual([0, 1, 2].map(areaSay.toDescription(start)), ['to 0', 'to 0.5', 'to 1']);
	assert.deepEqual(['area', 'area-so-far'].map(areaSay.stageAllowed(start)), [true, false], 'the Area-so-far curve waits for Check');

	// ---- Refusal: Check with no choice is refused, visibly, and said once per press ----
	{
		assert.equal(areaSay.checkRefusal(start), TO_LABELS.refusal, 'the RefusalNote shows until a choice is made');
		const refused = run({ type: 'check' });
		assert.deepEqual([refused.checked, refused.refused, refused.failedChecks], [false, true, 0], 'a refused Check is not a miss');
		assert.equal(areaSay.announcementFor(refused, { type: 'check' }), TO_LABELS.refusal, 'the first refused press is said by the effect');
		assert.equal(areaState.areaReducer(refused, { type: 'check' }), refused, 'a repeated refused press changes no state, so the press itself says it (pressCheck)');
		const picked = areaState.areaReducer(refused, { type: 'choice', choice: 'near-0' });
		assert.deepEqual([picked.choice, picked.refused], ['near-0', false]);
		assert.equal(areaSay.checkRefusal(picked), null);
		assert.equal(areaSay.announcementFor(picked, { type: 'choice', choice: 'near-0' }), null, 'the radio speaks for itself');
		const hook = readText('src/components/react/guided/useGuidedBoard.ts');
		assert.ok(hook.includes('if (reason && current.refused) announce(reason);'), 'the shared hook speaks a repeated refusal from the press only');
		assert.equal(areaSay.checkRefusal(passedStrips()), null, 'strips-to-area has no refusal');
	}
	function passedStrips() {
		return { ...areaState.initialAreaState('strips-to-area'), checked: true };
	}

	// ---- Check (once): "Yes." passes (decision 0026), any other choice reads "Not quite." and also answers ----
	const WHY_VISIBLE = "A small step to the right adds a thin strip whose area is about the hill's height there times the step, so the area so far grows fastest where the hill is tallest, at 4/3";
	const WHY_SPOKEN = WHY_VISIBLE.replace('at 4/3', 'at 4 over 3');
	const PASS = pair(`Yes. ${WHY_VISIBLE}, and more slowly after it, but it never falls.`, `Yes. ${WHY_SPOKEN}, and more slowly after it, but it never falls.`);
	const NOT_QUITE = pair(`Not quite. ${WHY_VISIBLE}. It never falls.`, `Not quite. ${WHY_SPOKEN}. It never falls.`);
	assert.equal(PASS.visible, "Yes. A small step to the right adds a thin strip whose area is about the hill's height there times the step, so the area so far grows fastest where the hill is tallest, at 4/3, and more slowly after it, but it never falls.");
	for (const choice of areaSetups.FASTEST_CHOICES) {
		const checked = run({ type: 'to', index: 2 }, { type: 'choice', choice }, { type: 'check' });
		assert.deepEqual([checked.checked, checked.toIndex, checked.choice, checked.stage], [true, 2, choice, 'area'], `Check answers and moves nothing: ${choice}`);
		assert.deepEqual(areaSay.feedbackLine(checked), choice === 'top' ? PASS : NOT_QUITE, choice);
		assert.equal(areaSay.announcementFor(checked, { type: 'check' }), null, 'focus moves to the verdict');
		assert.equal(areaState.areaReducer(checked, { type: 'choice', choice: 'near-2' }), checked, 'the choice is fixed after Check');
		assert.equal(areaState.areaReducer(checked, { type: 'check' }), checked);
	}
	assert.equal(areaSay.feedbackLine(start), null);
	assert.equal(areaState.areaReducer(start, { type: 'show-answer' }), start, 'a one-shot board has no answer to show');

	// ---- After Check ----
	const passed = run({ type: 'choice', choice: 'top' }, { type: 'check' });
	assert.equal(areaSay.statusLine(passed), null);
	assert.deepEqual(areaSay.boardLabel(passed), label('0.5', '0.5', 'Move To with the To slider.'));
	assert.deepEqual(areaSay.boardLabel(after({ toIndex: 3 })), label('4/3', '4 over 3', 'Move To with the To slider.'));
	assert.deepEqual(areaSay.controlsFor(passed), ['to', 'show-as', 'check', 'table']);
	assert.deepEqual(areaState.allowedTo(passed), [0, 1, 2, 3, 4, 5]);
	assert.deepEqual([0, 1, 2, 3, 4, 5].map(areaSay.toFormat(passed)), STOP_TEXTS);
	assert.deepEqual([0, 1, 2, 3, 4, 5].map(areaSay.toDescription(passed)), STOP_SPOKEN.map((text) => `to ${text}`));
	assert.equal(areaSay.toDescription(passed)(3), 'to 4 over 3');
	assert.deepEqual(['area', 'area-so-far', 'strips'].map(areaSay.stageAllowed(passed)), [true, true, false]);
	// The readouts at every stop, in both stages. Area: line A, then the hill's height (the top sentence at 4/3, none
	// where the hill is 0). Area-so-far curve: line A, the climb line (the top sentence at 4/3) and, at the half stops
	// only, the step line.
	const TOP = pair('The hill is 8/9 ≈ 0.8889 tall at 4/3, its top: the area-so-far curve climbs fastest here.', 'The hill is 8 over 9, about 0.8889 tall at 4 over 3, its top: the area-so-far curve climbs fastest here.');
	const LINE_A = [
		pair('Area from 0 to 0: 0.'),
		pair('Area from 0 to 0.5: 0.05078125.'),
		pair('Area from 0 to 1: 0.3125.'),
		pair('Area from 0 to 4/3: 16/27 ≈ 0.5926.', 'Area from 0 to 4 over 3: 16 over 27, about 0.5926.'),
		pair('Area from 0 to 1.5: 0.73828125.'),
		pair('Area from 0 to 2: 1.'),
	];
	const AREA_STAGE = [[], [pair('The hill is 0.28125 tall at 0.5.')], [pair('The hill is 0.75 tall at 1.')], [TOP], [pair('The hill is 0.84375 tall at 1.5.')], []];
	const CURVE_STAGE = [
		[pair("At 0 the area-so-far curve starts flat: the hill's height there is 0.")],
		[pair("At 0.5 the area-so-far curve climbs 0.28125 per unit: the hill's height there."), pair('The step from 0 to 0.5 adds 0.05078125: on average 0.1015625 per unit.')],
		[pair("At 1 the area-so-far curve climbs 0.75 per unit: the hill's height there."), pair('The step from 0.5 to 1 adds 0.26171875: on average 0.5234375 per unit.')],
		[TOP],
		[pair("At 1.5 the area-so-far curve climbs 0.84375 per unit: the hill's height there."), pair('The step from 1 to 1.5 adds 0.42578125: on average 0.8515625 per unit.')],
		[pair('At 2 the hill ends: the area-so-far curve levels off at 1.'), pair('The step from 1.5 to 2 adds 0.26171875: on average 0.5234375 per unit.')],
	];
	for (let toIndex = 0; toIndex < 6; toIndex += 1) {
		assert.deepEqual(areaSay.readoutLines(after({ toIndex })), [LINE_A[toIndex], ...AREA_STAGE[toIndex]], `Area at To = ${STOP_TEXTS[toIndex]}`);
		assert.deepEqual(areaSay.readoutLines(after({ toIndex, stage: 'area-so-far' })), [LINE_A[toIndex], ...CURVE_STAGE[toIndex]], `Area-so-far curve at To = ${STOP_TEXTS[toIndex]}`);
	}
	assert.equal([LINE_A[3], TOP].map(vis).join(' '), 'Area from 0 to 4/3: 16/27 ≈ 0.5926. The hill is 8/9 ≈ 0.8889 tall at 4/3, its top: the area-so-far curve climbs fastest here.');
	// The step lines appear at the half stops only: none at 0 or 4/3.
	assert.deepEqual([0, 1, 2, 3, 4, 5].map((toIndex) => areaSay.stepLine(after({ toIndex, stage: 'area-so-far' })) !== null), [false, true, true, false, true, true]);
	// Announcements: To and a stage say every readout line; the table its body; Reset the status.
	assert.equal(areaSay.announcementFor(after({ toIndex: 4, stage: 'area-so-far' }), { type: 'to', index: 4 }), 'Area from 0 to 1.5: 0.73828125. At 1.5 the area-so-far curve climbs 0.84375 per unit: the hill\'s height there. The step from 1 to 1.5 adds 0.42578125: on average 0.8515625 per unit.');
	assert.equal(areaSay.announcementFor(after({ toIndex: 3 }), { type: 'stage', stage: 'area' }), `${LINE_A[3].spoken} ${TOP.spoken}`);
	assert.equal(areaSay.announcementFor(start, { type: 'reset' }), STATUS.spoken);
	assert.throws(() => areaSay.announcementFor(start, { type: 'guess', index: 1 }), /area-so-far has no "guess" action/);
	assert.throws(() => areaState.areaReducer(start, { type: 'strips', index: 1 }), /area-so-far has no "strips" action/);
	assert.throws(() => areaState.areaReducer(passedStrips(), { type: 'to', index: 1 }), /strips-to-area has no "to" action/);

	// ---- Table view: To | Area so far | Height over the allowed stops ----
	{
		const cells = (table) => table.rows.map((row) => [row.header.visible, ...row.cells.map((cell) => cell.line.visible)]);
		const table = areaSay.areaTable(start);
		assert.deepEqual(table.caption, pair(`Area under ${HILL_NAME.visible} from 0 to each stop`, `Area under ${HILL_NAME.spoken} from 0 to each stop`));
		assert.deepEqual(table.columns, [pair('To'), pair('Area so far'), pair('Height')]);
		assert.deepEqual(cells(table), [['0', '0', '0'], ['0.5', '0.05078125', '0.28125'], ['1', '0.3125', '0.75']]);
		assert.deepEqual(areaSay.tableFoldBody(start), pair("It lists the area so far and the hill's height at each of the 3 stops."));
		assert.equal(areaSay.announcementFor({ ...start, tableOpen: true }, { type: 'table', open: true }), "Table shown under the switch. It lists the area so far and the hill's height at each of the 3 stops.");
		const full = areaSay.areaTable(passed);
		assert.deepEqual(cells(full), [['0', '0', '0'], ['0.5', '0.05078125', '0.28125'], ['1', '0.3125', '0.75'], ['4/3', '16/27 ≈ 0.5926', '8/9 ≈ 0.8889'], ['1.5', '0.73828125', '0.84375'], ['2', '1', '0']]);
		assert.equal(full.rows[3].header.spoken, '4 over 3');
		assert.deepEqual(full.rows[3].cells.map((cell) => cell.wraps === true), [true, true], 'a "p/q ≈ d" cell may wrap');
		assert.ok(!full.rows[1].cells[0].wraps);
		assert.deepEqual(areaSay.tableFoldBody(passed), pair("It lists the area so far and the hill's height at each of the 6 stops."));
	}

	// ---- Accessible names (ruling 11, R9) ----
	{
		assert.deepEqual(nameTokens("At the hill's top, x = 4/3"), ['at', 'the', "hill's", 'top', 'x', '4', '3']);
		const names = [TO_LABELS.to, TO_LABELS.choice, TO_LABELS.showAs, ...Object.values(TO_LABELS.stages)].map((entry) => pair(entry)).concat(Object.values(TO_LABELS.choices));
		for (const { visible, spoken } of names) {
			const words = nameTokens(spoken);
			assert.ok(nameTokens(visible).every((token) => words.includes(token)), `the accessible name "${spoken}" holds its label "${visible}"`);
		}
		const tray = readText('src/components/react/TrayChoice.tsx');
		assert.ok(tray.includes('<span>{typeof option.label === "string" ? option.label : <SpokenText line={option.label} />}</span>'), 'a plain option renders as before; a SpokenLine option speaks its spoken form');
	}

	// ---- Reducer contract: covered actions ignored, Reset restores the opening, no-ops return the same object ----
	{
		assert.equal(areaState.areaReducer(start, { type: 'to', index: 3 }), start, 'To past 1 waits for Check');
		assert.equal(areaState.areaReducer(start, { type: 'stage', stage: 'area-so-far' }), start, 'the Area-so-far curve waits for Check');
		assert.equal(areaState.areaReducer(passed, { type: 'stage', stage: 'strips' }), passed, 'no Strips stage on area-so-far');
		assert.equal(areaState.areaReducer(start, { type: 'to', index: 1 }), start);
		assert.equal(areaState.areaReducer(passed, { type: 'to', index: 4 }).toIndex, 4);
		assert.throws(() => areaState.areaReducer(passed, { type: 'to', index: 6 }), /To index 6 is outside 0 to 5/);
		assert.throws(() => areaState.areaReducer(start, { type: 'choice', choice: 'middle' }), /no choice "middle"/);
		const sequences = [
			[{ type: 'to', index: 0 }, { type: 'check' }, { type: 'table', open: true }],
			[{ type: 'choice', choice: 'near-2' }, { type: 'check' }, { type: 'to', index: 5 }, { type: 'stage', stage: 'area-so-far' }, { type: 'table', open: true }],
		];
		for (const actions of sequences) assert.deepEqual(areaState.areaReducer(run(...actions), { type: 'reset' }), start);
		const moved = areaState.areaReducer(after({ toIndex: 5, stage: 'area-so-far', tableOpen: true }), { type: 'to', index: 3 });
		assert.deepEqual([moved.toIndex, moved.stage, moved.tableOpen], [3, 'area-so-far', true], 'To keeps the stage and the table');
	}

	// ---- Every reachable state: 6 stops × 2 stages × 3 choices × table after Check; spoken lines scanned ----
	const afterStates = [];
	for (let toIndex = 0; toIndex < 6; toIndex += 1) for (const stage of ['area', 'area-so-far']) for (const choice of areaSetups.FASTEST_CHOICES) for (const tableOpen of [false, true]) afterStates.push(after({ toIndex, stage, choice, tableOpen }));
	const linesOf = (state) => {
		const table = areaSay.areaTable(state);
		checkWeek3TableCells('area-so-far', table);
		return [areaSay.statusLine(state), areaSay.boardLabel(state), ...areaSay.readoutLines(state), areaSay.feedbackLine(state), table.caption, ...table.columns, areaSay.tableFoldBody(state), ...table.rows.flatMap((row) => [row.header, ...row.cells.map((cell) => cell.line)])].filter(Boolean);
	};
	const actionsOf = (state) => [{ type: 'to', index: state.toIndex }, { type: 'stage', stage: state.stage }, { type: 'choice', choice: 'top' }, { type: 'check' }, { type: 'table', open: true }, { type: 'table', open: false }, { type: 'reset' }];
	const spokenOf = [PASS.spoken, NOT_QUITE.spoken, TO_LABELS.refusal, TO_LABELS.choices.top.spoken];
	for (const state of afterStates) {
		spokenOf.push(...linesOf(state).map((entry) => entry.spoken));
		spokenOf.push(...areaState.allowedTo(state).map((_, position) => areaSay.toDescription(state)(position)));
		for (const action of actionsOf(state)) {
			const said = areaSay.announcementFor(state, action);
			if (said) spokenOf.push(said);
		}
		for (const entry of linesOf(state)) assert.ok(!/\d\.\d{10}/.test(entry.visible), `no exact decimal past 9 places: "${entry.visible}"`);
	}
	for (const said of spokenOf) {
		assert.ok(!/[≈÷×·²ˣ₂₁₀¾σ]|\d\/\d/.test(said), `a spoken line holds a symbol: "${said}"`);
		assert.ok(!said.includes('('), `a spoken line holds a bracket: "${said}"`);
		week3SpokenLines.push({ setupId: 'area-so-far', line: said });
	}

	// ---- Spoilers before Check: 48 paths, 30 distinct states ----
	// 3 To stops × 4 choice states (none or one of three) × the table folded or open × with or without a refused
	// Check first. A refused Check followed by a choice lands on the same state as the choice alone; the sweep keeps
	// both paths. "fastest" may appear only in the question: the legend, the status and the refusal, which repeats it.
	const beforeStates = [];
	{
		const BANS = [/never falls/, /per unit/, /climbs/, /slope/i, /levels off/];
		const QUESTION = [TO_LABELS.choice, STATUS.visible, TO_LABELS.refusal];
		for (const toIndex of PRE_CHECK_TO) {
			for (const choice of [null, ...areaSetups.FASTEST_CHOICES]) {
				for (const tableOpen of [false, true]) {
					for (const refusedFirst of [false, true]) {
						const actions = [...(refusedFirst ? [{ type: 'check' }] : []), { type: 'to', index: toIndex }, ...(choice ? [{ type: 'choice', choice }] : []), { type: 'table', open: tableOpen }];
						const state = run(...actions);
						const where = `To=${STOP_TEXTS[toIndex]} choice=${choice} table=${tableOpen} refusedFirst=${refusedFirst}`;
						assert.equal(state.checked, false, where);
						assert.equal(state.refused, refusedFirst && choice === null, where);
						assert.deepEqual(areaSay.controlsFor(state), ['to', 'choice', 'check', 'table'], `no Show as before Check: ${where}`);
						assert.ok(areaState.allowedTo(state).every((index) => index <= 2), `To stops at 1 before Check: ${where}`);
						assert.equal(areaMarks.panelDrawing(state), null, `no lower panel before Check: ${where}`);
						const texts = linesOf(state).flatMap((entry) => [entry.visible, entry.spoken]);
						texts.push(TO_LABELS.to, TO_LABELS.check, tableFold.TABLE_FOLD_LABEL, ...Object.values(TO_LABELS.choices).flatMap((entry) => [entry.visible, entry.spoken]));
						texts.push(...areaState.allowedTo(state).flatMap((_, position) => [areaSay.toFormat(state)(position), areaSay.toDescription(state)(position)]));
						texts.push(...areaMarks.areaDrawing(state).marks.flatMap((mark) => (mark.label ? [mark.label.text] : [])));
						const refusal = areaSay.checkRefusal(state);
						if (refusal) texts.push(refusal);
						for (const action of [{ type: 'to', index: toIndex }, { type: 'table', open: true }, { type: 'table', open: false }, { type: 'reset' }, { type: 'check' }, ...(choice ? [{ type: 'choice', choice }] : [])]) {
							const said = areaSay.announcementFor(state, action);
							if (said) texts.push(said);
						}
						for (const said of texts) {
							for (const ban of BANS) assert.ok(!ban.test(said), `area-so-far before Check says ${ban}: ${where}: "${said}"`);
							if (/fastest/.test(said)) assert.ok(QUESTION.includes(said), `"fastest" outside the question before Check: ${where}: "${said}"`);
						}
						beforeStates.push(state);
					}
				}
			}
		}
		assert.equal(beforeStates.length, 48);
		assert.equal(new Set(beforeStates.map((state) => JSON.stringify(state))).size, 30, '48 paths reach 30 distinct states');
	}

	// ---- One ochre element: the shaded area from 0 to To (none at To = 0, where it has no width) ----
	const reachable = [...beforeStates, ...afterStates];
	for (const state of reachable) {
		const where = `To=${STOP_TEXTS[state.toIndex]} ${state.stage} checked=${state.checked}`;
		const { marks, plane } = areaMarks.areaDrawing(state);
		assert.equal(plane, areaSetups.TO_PRESET.plane, where);
		const ochre = marks.filter((mark) => mark.color === 'ochre');
		if (state.toIndex === 0) {
			// Ruling 21: at To = 0 the area has no width, so the plane has no ochre element at all (the one named exception).
			assert.deepEqual(ochre, [], `nothing is ochre at To = 0: ${where}`);
		} else {
			assert.deepEqual(ochre.map((mark) => mark.kind), ['area'], `the shaded area is the one ochre element: ${where}`);
			assert.deepEqual([ochre[0].pieces[0].domain[0], ochre[0].pieces.at(-1).domain[1]], [0, toNumber(TO_STOPS[state.toIndex])], where);
		}
		const curves = marks.filter((mark) => mark.kind === 'curve');
		assert.ok(curves.length === HILL.pieces.length && curves.every((mark) => mark.color === 'ink' && mark.lineStyle === 'solid'), `the hill is ink: ${where}`);
		const ticks = marks.filter((mark) => mark.kind === 'top-tick');
		assert.deepEqual(ticks.map((mark) => [mark.at, mark.color, mark.label.text, mark.label.color]), [[[4 / 3, 0], 'ink', 'top', 'ink']], `the ink "top" tick: ${where}`);
		assert.equal(areaMarks.areaDrawing(state).optionalLabel(ticks[0]), false, '"top" is required');
		const panel = areaMarks.panelDrawing(state);
		assert.equal(panel !== null, state.checked && state.stage === 'area-so-far', `the lower panel is drawn in the Area-so-far curve stage only: ${where}`);
		if (panel) {
			assert.deepEqual(panel.marks.filter((mark) => mark.color === 'ochre'), [], `the lower panel has no ochre: ${where}`);
			const dots = panel.marks.filter((mark) => mark.kind === 'value-dot');
			assert.deepEqual(dots.map((mark) => [mark.at, mark.color]), [[[toNumber(TO_STOPS[state.toIndex]), toNumber(area.areaSoFar(HILL, TO_STOPS[state.toIndex]))], 'ink']], where);
			assert.deepEqual(panel.marks.filter((mark) => mark.kind === 'axis-name').map((mark) => mark.label.text), ['area so far']);
			assert.deepEqual(panel.marks.filter((mark) => mark.kind === 'curve').map((mark) => mark.coefficients), area.areaSoFarCurve(HILL).pieces.map((piece) => piece.coefficients));
			assert.equal(panel.plane, areaSetups.PANEL_PLANE);
			assert.ok(panel.marks.every((mark) => ['curve', 'value-dot', 'axis-number', 'axis-name'].includes(mark.kind)), 'DrawnStrip draws every kind the panel uses');
		}
	}

	// ---- Labels and axis numbers (rulings 15-18): every reachable state at 270, 325 and 400 px and scales 1, 1.25, 1.5 ----
	{
		const SIZES = [270, 325, 400];
		const SCALES = [1, 1.25, 1.5];
		const segmentMeets = (from, to, box) => {
			const steps = 50;
			for (let index = 0; index <= steps; index += 1) {
				const x = from[0] + ((to[0] - from[0]) * index) / steps;
				const y = from[1] + ((to[1] - from[1]) * index) / steps;
				if (x >= box.left && x <= box.right && y >= box.bottom && y <= box.top) return true;
			}
			return false;
		};
		for (const state of reachable) {
			const drawing = areaMarks.areaDrawing(state);
			const tick = drawing.marks.find((mark) => mark.kind === 'top-tick');
			for (const size of SIZES) {
				for (const scale of SCALES) {
					const layoutSize = layoutPlaneSize(size * scale, scale);
					const where = `To=${STOP_TEXTS[state.toIndex]} ${state.stage} checked=${state.checked} on a ${size}px plane at scale ${scale}`;
					const labels = fcLayout.layoutLabels(drawing, layoutSize);
					assert.deepEqual(labels.map((placed) => [placed.text, placed.collisions]), [['top', []]], `"top" is kept on a clear spot: ${where}`);
					const numbered = fcLayout.numberedValuesFor(drawing, layoutSize);
					assert.deepEqual(numbered, fcLayout.gridNumbers(drawing.plane), `no axis number gives way: ${where}`);
					const xBoxes = fcLayout.axisNumberBoxes(drawing.plane, layoutSize, { x: numbered.x, y: [] });
					const { x, y } = fcModel.viewNumbers(drawing.plane.view);
					const halfTick = (fcMarks.WEIGHTS.tick / 2) * ((x[1] - x[0]) / layoutSize);
					const [low, high] = fcPlane.tickEnds(tick, drawing.plane.view, layoutSize);
					for (const { name, box } of xBoxes) {
						assert.ok(!labelsMeet(labels[0].box, box), `"top" clears the ${name}: ${where}`);
						const grown = { ...box, left: box.left - halfTick, right: box.right + halfTick };
						assert.ok(!segmentMeets(low, high, grown), `the top tick clears the ${name}: ${where}`);
					}
					assert.ok(labels[0].box.bottom > 0, `"top" sits above the axis: ${where}`);
					assert.ok(y[1] > labels[0].box.top, where);
				}
			}
		}
		function labelsMeet(one, two) {
			return one.left < two.right && two.left < one.right && one.bottom < two.top && two.bottom < one.top;
		}
		// Every axis number of the view fits it with the 4px margin (the right edge moved from 2.25 to 2.15 for the tick).
		const { plane } = areaSetups.TO_PRESET;
		const { x, y } = fcModel.viewNumbers(plane.view);
		for (const size of SIZES) {
			const marginX = (fcModel.LABEL_EDGE_MARGIN * (x[1] - x[0])) / size;
			const marginY = (fcModel.LABEL_EDGE_MARGIN * (y[1] - y[0])) / size;
			for (const { name, box } of fcLayout.axisNumberBoxes(plane, size, fcLayout.gridNumbers(plane))) {
				assert.ok(box.left >= x[0] + marginX && box.right <= x[1] - marginX && box.bottom >= y[0] + marginY && box.top <= y[1] - marginY, `the ${name} fits the area-so-far view on a ${size}px plane`);
			}
		}
		assert.deepEqual(fcLayout.gridNumbers(plane), { x: [0.5, 1, 1.5, 2], y: [0.25, 0.5, 0.75, 1] });
		// The pinned state: To = 4/3 with the lower panel.
		assert.ok(reachable.some((state) => state.toIndex === 3 && state.stage === 'area-so-far' && state.checked));
	}

	// ---- The lower panel: its name, its number and the value dot at every To (the week-2 strip checks) ----
	{
		const G = area.areaSoFarCurve(HILL);
		const curveAt = (at) => [fcCurves.pieceCurve(G.pieces.find((piece) => (piece.from === null || toNumber(piece.from) <= at) && (piece.to === null || at <= toNumber(piece.to))).coefficients)(at)];
		const markSets = TO_STOPS.map((_, toIndex) => areaMarks.panelDrawing(after({ toIndex, stage: 'area-so-far' })).marks);
		await checkWeek3Panel({
			where: 'area-so-far',
			name: areaMarks.panelNameLabel(),
			view: fcModel.viewNumbers(areaSetups.PANEL_PLANE.view),
			numbers: areaSetups.PANEL_NUMBERS,
			curveAt,
			markSets,
		});
		const numbers = markSets[0].filter((mark) => mark.kind === 'axis-number');
		assert.deepEqual(numbers.map((mark) => [mark.label.text, mark.label.attach, mark.color]), [['1', 'w', 'axis']]);
	}

	// ---- File scans: the island and the shared hook ----
	{
		const island = readText('src/components/react/FunctionCurveArea.tsx');
		assert.ok(island.includes('onCheck={() => pressCheck({ type: "check" })}'), 'Check goes through the shared refusal handler');
		assert.ok(island.includes('{checkReason && <RefusalNote id={checkReasonId}>{checkReason}</RefusalNote>}'), 'the refusal is shown visibly');
		assert.ok(island.includes('<DrawnStrip drawing={panel} width={planeSize} />'), 'the lower panel is a DrawnStrip');
		assert.ok(!island.includes('spokenLabel'), 'no control name holds "="');
		for (const file of ['areaSetups.ts', 'areaState.ts', 'areaDescribe.ts', 'areaMarks.ts']) {
			const source = readText(`src/components/react/functionCurve/${file}`);
			assert.ok(!/toFixed|formatNumber|decimalText/.test(source), `${file} formats a number outside numbers.ts`);
		}
	}
}

// ---- FunctionCurve week 3: stack-layers (decision 0026) ----
// Activation functions board 1: y = a₁ + v a₂ with no activation, a one-shot question on the dot every line passes,
// then ReLU between the layers, target presets and "Show the units". Every pinned string, the readouts over every v,
// activation and preset, the refusal, the table, the spoiler sweep before Check (144 paths, 90 distinct states), one ochre element, the
// axis numbers at every size and scale, and the accessible names of every new board's controls (R9).
{
	const F = fraction;
	const fcCurves = await import('../src/components/react/functionCurve/functions.ts');
	const fcSetups = await import('../src/components/react/functionCurve/setups.ts');
	const layersSetups = await import('../src/components/react/functionCurve/layersSetups.ts');
	const layersState = await import('../src/components/react/functionCurve/layersState.ts');
	const layersSay = await import('../src/components/react/functionCurve/layersDescribe.ts');
	const layersMarks = await import('../src/components/react/functionCurve/layersMarks.ts');
	const fcLayout = await import('../src/components/react/functionCurve/labelLayout.ts');
	const fcModel = await import('../src/components/react/functionCurve/model.ts');
	const fcNumbers = await import('../src/components/react/functionCurve/numbers.ts');
	const pair = (visible, spoken = visible) => ({ visible, spoken });
	const vis = (entry) => entry.visible;
	const { V_STOPS, TARGET_PRESETS, PIVOT_OPTIONS } = layersSetups;
	const { LAYERS_LABELS } = layersSay;
	const start = layersState.initialLayersState('stack-layers');
	const run = (...actions) => actions.reduce(layersState.layersReducer, start);
	const vIndexOf = (v) => V_STOPS.findIndex((stop) => compareFractions(stop, F(v * 2, 2)) === 0);
	const after = (patch) => ({ ...start, checked: true, choice: '1,1', ...patch });
	const V_TEXTS = ['−3', '−2.5', '−2', '−1.5', '−1', '−0.5', '0', '0.5', '1'];

	// ---- The setup's records ----
	assert.deepEqual(V_STOPS, [-3, -2.5, -2, -1.5, -1, -0.5, 0, 0.5, 1].map((v) => F(v * 2, 2)));
	assert.equal(layersSetups.V_OPENING_INDEX, 8);
	assert.deepEqual(start, { setupId: 'stack-layers', checked: false, failedChecks: 0, vIndex: 8, choice: null, activation: 'none', preset: 'tent', unitsOn: false, tableOpen: false, refused: false });
	assert.throws(() => layersState.initialLayersState('area-so-far'), { message: 'FunctionCurveLayers: no layers setup "area-so-far"' });
	assert.throws(() => fcSetups.assertSetupFamily('FunctionCurveLayers', 'layers', 'exp-slope'), { message: 'FunctionCurveLayers: setup "exp-slope" belongs to FunctionCurve' });
	fcSetups.assertSetupFamily('FunctionCurveLayers', 'layers', 'stack-layers');
	assert.deepEqual(
		Object.values(TARGET_PRESETS).map((preset) => [preset.id, preset.label, preset.name]),
		[
			['tent', pair('Tent: (0, 0), (1, 1), (2, 0)', 'Tent: dots at 0, 0; 1, 1; and 2, 0'), 'Tent'],
			['plateau', pair('Plateau: (0, 0), (1, 1), (2, 1)', 'Plateau: dots at 0, 0; 1, 1; and 2, 1'), 'Plateau'],
			['ramp', pair('Ramp: (0, 0), (1, 1), (2, 3)', 'Ramp: dots at 0, 0; 1, 1; and 2, 3'), 'Ramp'],
		],
	);
	assert.deepEqual(Object.values(TARGET_PRESETS).map((preset) => preset.dots.map(([x, y]) => [toNumber(x), toNumber(y)])), [[[0, 0], [1, 1], [2, 0]], [[0, 0], [1, 1], [2, 1]], [[0, 0], [1, 1], [2, 3]]]);
	assert.deepEqual(PIVOT_OPTIONS.map((option) => [option.value, option.label]), [
		['0,0', pair('(0, 0)', 'the dot at 0, 0')],
		['1,1', pair('(1, 1)', 'the dot at 1, 1')],
		['2,0', pair('(2, 0)', 'the dot at 2, 0')],
	]);
	assert.equal(layersSetups.PIVOT_ANSWER, '1,1');
	const viewRecord = (plane) => [fcModel.viewNumbers(plane.view), plane.xLines, plane.yLines, plane.axisNames, plane.equalScale, plane.yScale.kind];
	assert.deepEqual(viewRecord(layersSetups.LAYERS_PLANE), [{ x: [-1.5, 3.5], y: [-3.5, 5.5] }, 1, 1, null, false, 'linear']);
	assert.deepEqual(layersSetups.TABLE_XS, [-1, 0, 1, 2, 3].map((x) => F(x, 1)));
	// validateLayersSetup names the setup and what fails.
	{
		const SETUP = layersSetups.LAYERS_SETUP;
		layersSetups.validateLayersSetup();
		const broken = (patch) => () => layersSetups.validateLayersSetup({ ...SETUP, ...patch });
		const why = (text) => ({ message: `FunctionCurve setup "stack-layers": ${text}` });
		assert.throws(broken({ stops: [...V_STOPS, F(1, 3)] }), why('the weight v = 1/3 has no exact decimal'));
		assert.throws(broken({ openingIndex: 9 }), why('the board opens on a weight it does not offer'));
		assert.throws(broken({ answer: '3,3' }), why('the answer "3,3" is not an option'));
		assert.throws(broken({ answer: '0,0' }), why('the answer (0, 0) is not on every line with no activation'));
		assert.throws(broken({ options: [...PIVOT_OPTIONS, { value: '1,1b', label: pair('(1, 1)'), at: [F(1, 1), F(1, 1)] }] }), why('the option (1, 1) is on every line too'));
		const extra = (id) => ({ ...TARGET_PRESETS.tent, id });
		assert.throws(broken({ presets: { ...TARGET_PRESETS, a: extra('a'), b: extra('b') } }), why(`it has 5 presets, more than ${fcSetups.MAX_PRESETS}`));
		assert.throws(broken({ presets: { ...TARGET_PRESETS, high: { ...TARGET_PRESETS.tent, id: 'high', dots: [[F(2, 1), F(6, 1)]] } } }), why('preset "high" has a target dot (2, 6) off the view'));
		assert.throws(broken({ stops: [...V_STOPS, F(4, 1)] }), why('the output with none at v = 4 is -4 at x = 0, off the view'));
		assert.throws(broken({ plane: { ...SETUP.plane, view: { ...SETUP.plane.view, y: [F(-1, 2), F(11, 2)] } } }), why('the output with none at v = -3 is -1 at x = 2, off the view'));
	}

	// ---- Before Check: every pinned string ----
	const STATUS = pair('Try weights v, then answer the question below and press Check.');
	assert.deepEqual(layersSay.statusLine(start), STATUS);
	assert.deepEqual(
		layersSay.boardLabel(start),
		pair(
			"The network's output for v = 1 with no activation, and three target dots. Choose v with the Weight v slider, then answer the question below and press Check.",
			"The network's output for v equals 1 with no activation, and three target dots. Choose v with the Weight v slider, then answer the question below and press Check.",
		),
	);
	const NONE_READOUTS = {
		1: pair('No activation: y = 2x − 1. At x = 0, 1 and 2 it gives −1, 1 and 3.', 'No activation: y equals 2 x minus 1. At x equals 0, 1 and 2 it gives minus 1, 1 and 3.'),
		0: pair('No activation: y = x. At x = 0, 1 and 2 it gives 0, 1 and 2.', 'No activation: y equals x. At x equals 0, 1 and 2 it gives 0, 1 and 2.'),
		[-1]: pair('No activation: y = 1. At x = 0, 1 and 2 it gives 1, 1 and 1.', 'No activation: y equals 1. At x equals 0, 1 and 2 it gives 1, 1 and 1.'),
		[-2]: pair('No activation: y = −x + 2. At x = 0, 1 and 2 it gives 2, 1 and 0.', 'No activation: y equals minus x plus 2. At x equals 0, 1 and 2 it gives 2, 1 and 0.'),
		0.5: pair('No activation: y = 1.5x − 0.5. At x = 0, 1 and 2 it gives −0.5, 1 and 2.5.', 'No activation: y equals 1.5 x minus 0.5. At x equals 0, 1 and 2 it gives minus 0.5, 1 and 2.5.'),
		[-3]: pair('No activation: y = −2x + 3. At x = 0, 1 and 2 it gives 3, 1 and −1.', 'No activation: y equals minus 2 x plus 3. At x equals 0, 1 and 2 it gives 3, 1 and minus 1.'),
	};
	for (const [v, readout] of Object.entries(NONE_READOUTS)) {
		const state = { ...start, vIndex: vIndexOf(Number(v)) };
		assert.deepEqual(layersSay.readoutLines(state), [readout], `the readout at v = ${v} before Check`);
		assert.deepEqual(layersSay.readoutLines({ ...state, checked: true, choice: '0,0' }), [readout], `the same readout after Check, with no activation: v = ${v}`);
	}
	assert.deepEqual(LAYERS_LABELS, {
		v: 'Weight v',
		pivot: 'Pivot: which dot does every line pass?',
		activation: 'Activation',
		activations: { none: pair('None'), relu: pair('ReLU', 'relu') },
		units: 'Show the units',
		check: 'Check',
		showAnswer: 'Show the answer',
		refusal: 'Pick a dot first.',
		presets: 'Target presets',
		presetsCaption: 'Targets',
	});
	assert.deepEqual(layersSay.controlsFor(start), ['v', 'pivot', 'check', 'table'], 'no Activation, presets or units switch before Check');
	assert.deepEqual(layersSay.presetsFor(start), []);
	assert.deepEqual(['none', 'relu'].map(layersState.activationAllowed(start)), [true, false], 'ReLU waits for Check');
	// Slider value texts (spec "Slider value texts"): the stop, and "v equals minus 2".
	assert.deepEqual(V_STOPS.map((_, position) => layersSay.vFormat(position)), V_TEXTS);
	assert.equal(layersSay.vDescription(2), 'v equals minus 2');
	assert.deepEqual(V_STOPS.map((_, position) => layersSay.vDescription(position)), V_TEXTS.map((text) => `v equals ${text.replace('−', 'minus ')}`));

	// ---- Readouts over every v, activation and preset: the three values are the output at 0, 1 and 2 ----
	for (const activation of ['none', 'relu']) {
		for (const preset of Object.keys(TARGET_PRESETS)) {
			for (let vIndex = 0; vIndex < V_STOPS.length; vIndex += 1) {
				const v = V_STOPS[vIndex];
				const state = after({ vIndex, activation, preset });
				const curve = fcCurves.layerCurve(activation, v);
				const values = [0, 1, 2].map((x) => fcCurves.evaluate(curve, F(x, 1)));
				const where = `${activation} ${preset} v = ${toNumber(v)}`;
				const [readout] = layersSay.readoutLines(state);
				assert.equal(layersSay.readoutLines(state).length, 1, where);
				if (activation === 'none') {
					assert.ok(readout.visible.endsWith(`At x = 0, 1 and 2 it gives ${fcNumbers.listLine(values.map(fcNumbers.exactNumber)).visible}.`), `${where}: ${readout.visible}`);
					assert.ok(readout.visible.startsWith(`No activation: ${curve.name.visible}. `), where);
					continue;
				}
				assert.deepEqual(values.slice(0, 2), [F(0, 1), F(1, 1)], `ReLU passes (0, 0) and (1, 1): ${where}`);
				assert.ok(readout.visible.startsWith(`ReLU: ${curve.name.visible}. `), where);
				const third = TARGET_PRESETS[preset].dots[2][1];
				const hit = compareFractions(values[2], third) === 0;
				const ends = hit ? `It passes (0, 0), (1, 1) and (2, ${fcNumbers.positionLine(third).visible}).` : `It passes (0, 0) and (1, 1); at x = 2 it gives ${fcNumbers.numberLine(fcNumbers.exactNumber(values[2])).visible}.`;
				assert.ok(readout.visible.endsWith(ends), `${where}: ${readout.visible}`);
			}
		}
	}

	// ---- Refusal: Check with no choice is refused, visibly, and said once per press ----
	{
		assert.equal(layersSay.checkRefusal(start), 'Pick a dot first.', 'the RefusalNote shows until a dot is picked');
		const refused = run({ type: 'check' });
		assert.deepEqual([refused.checked, refused.refused, refused.failedChecks], [false, true, 0], 'a refused Check is not a miss');
		assert.equal(layersSay.announcementFor(refused, { type: 'check' }), 'Pick a dot first.');
		assert.equal(layersState.layersReducer(refused, { type: 'check' }), refused, 'a repeated refused press changes no state, so the press itself says it (pressCheck)');
		const picked = layersState.layersReducer(refused, { type: 'choice', choice: '2,0' });
		assert.deepEqual([picked.choice, picked.refused], ['2,0', false]);
		assert.equal(layersSay.checkRefusal(picked), null);
		assert.equal(layersSay.announcementFor(picked, { type: 'choice', choice: '2,0' }), null, 'the radio speaks for itself');
	}

	// ---- Check (once): "Right: (1, 1)." passes (decision 0026); any other dot reads "Not quite" and also answers ----
	const WHY = pair(
		'Every v gives y = (1 + v)x − v, which is 1 at x = 1 whatever v is. So with no activation one v can add (0, 0) or (2, 0), never both.',
		'Every v gives y equals 1 plus v, times x, minus v, which is 1 at x equals 1 whatever v is. So with no activation one v can add the dot at 0, 0 or the dot at 2, 0, never both.',
	);
	const PASS = pair(`Right: (1, 1). ${WHY.visible}`, `Right: the dot at 1, 1. ${WHY.spoken}`);
	const NOT_QUITE = pair(`Not quite: it is (1, 1). ${WHY.visible}`, `Not quite: it is the dot at 1, 1. ${WHY.spoken}`);
	assert.equal(PASS.visible, 'Right: (1, 1). Every v gives y = (1 + v)x − v, which is 1 at x = 1 whatever v is. So with no activation one v can add (0, 0) or (2, 0), never both.');
	assert.equal(NOT_QUITE.visible, 'Not quite: it is (1, 1). Every v gives y = (1 + v)x − v, which is 1 at x = 1 whatever v is. So with no activation one v can add (0, 0) or (2, 0), never both.');
	for (const { value: choice } of PIVOT_OPTIONS) {
		const checked = run({ type: 'v', index: 2 }, { type: 'choice', choice }, { type: 'check' });
		assert.deepEqual([checked.checked, checked.vIndex, checked.choice, checked.activation, checked.preset], [true, 2, choice, 'none', 'tent'], `Check answers and moves nothing: ${choice}`);
		assert.equal(checked.failedChecks, choice === '1,1' ? 0 : 1);
		assert.deepEqual(layersSay.feedbackLine(checked), choice === '1,1' ? PASS : NOT_QUITE, choice);
		assert.equal(layersSay.announcementFor(checked, { type: 'check' }), null, 'focus moves to the verdict');
		assert.equal(layersState.layersReducer(checked, { type: 'choice', choice: '0,0' }), checked, 'the choice is fixed after Check');
		assert.equal(layersState.layersReducer(checked, { type: 'check' }), checked);
	}
	assert.equal(layersSay.feedbackLine(start), null);
	assert.equal(layersState.layersReducer(start, { type: 'show-answer' }), start, 'a one-shot board has no answer to show');

	// ---- After Check: ReLU readouts, coefficients, board label, controls ----
	const passed = run({ type: 'choice', choice: '1,1' }, { type: 'check' });
	assert.equal(layersSay.statusLine(passed), null);
	assert.deepEqual(layersSay.controlsFor(passed), ['v', 'activation', 'check', 'presets', 'units', 'table']);
	assert.deepEqual(layersSay.presetsFor(passed), Object.values(TARGET_PRESETS).map((preset) => ({ id: preset.id, label: preset.label })));
	assert.deepEqual(['none', 'relu'].map(layersState.activationAllowed(passed)), [true, true]);
	const relu = (v, preset = 'tent') => layersSay.readoutLines(after({ vIndex: vIndexOf(v), activation: 'relu', preset }))[0];
	assert.deepEqual(
		relu(-2),
		pair(
			'ReLU: y = ReLU(x) − 2 ReLU(x − 1). Corners at x = 0 and x = 1; slopes 0, 1, −1. It passes (0, 0), (1, 1) and (2, 0).',
			'relu: y equals relu of x, minus 2 relu of x minus 1. Corners at x equals 0 and x equals 1; slopes 0, 1, minus 1. It passes the dots at 0, 0; 1, 1; and 2, 0.',
		),
	);
	assert.deepEqual(
		relu(-1, 'plateau'),
		pair('ReLU: y = ReLU(x) − ReLU(x − 1). Corners at x = 0 and x = 1; slopes 0, 1, 0. It passes (0, 0), (1, 1) and (2, 1).', 'relu: y equals relu of x, minus relu of x minus 1. Corners at x equals 0 and x equals 1; slopes 0, 1, 0. It passes the dots at 0, 0; 1, 1; and 2, 1.'),
	);
	assert.deepEqual(
		relu(1, 'ramp'),
		pair('ReLU: y = ReLU(x) + ReLU(x − 1). Corners at x = 0 and x = 1; slopes 0, 1, 2. It passes (0, 0), (1, 1) and (2, 3).', 'relu: y equals relu of x, plus relu of x minus 1. Corners at x equals 0 and x equals 1; slopes 0, 1, 2. It passes the dots at 0, 0; 1, 1; and 2, 3.'),
	);
	assert.deepEqual(
		relu(0),
		pair('ReLU: y = ReLU(x). One corner, at x = 0; slopes 0, 1. It passes (0, 0) and (1, 1); at x = 2 it gives 2.', 'relu: y equals relu of x. One corner, at x equals 0; slopes 0, 1. It passes the dots at 0, 0 and 1, 1; at x equals 2 it gives 2.'),
	);
	// The generic form when the preset's third dot isn't hit: "at x = 2 it gives {2 + v}".
	assert.equal(relu(-2, 'ramp').visible, 'ReLU: y = ReLU(x) − 2 ReLU(x − 1). Corners at x = 0 and x = 1; slopes 0, 1, −1. It passes (0, 0) and (1, 1); at x = 2 it gives 0.');
	assert.equal(relu(-1).visible, 'ReLU: y = ReLU(x) − ReLU(x − 1). Corners at x = 0 and x = 1; slopes 0, 1, 0. It passes (0, 0) and (1, 1); at x = 2 it gives 1.');
	// Coefficients: "+ 0.5 ReLU(x − 1)" and "− 2.5 ReLU(x − 1)", and the slopes after the second corner.
	assert.equal(relu(0.5).visible, 'ReLU: y = ReLU(x) + 0.5 ReLU(x − 1). Corners at x = 0 and x = 1; slopes 0, 1, 1.5. It passes (0, 0) and (1, 1); at x = 2 it gives 2.5.');
	assert.equal(relu(-2.5).visible, 'ReLU: y = ReLU(x) − 2.5 ReLU(x − 1). Corners at x = 0 and x = 1; slopes 0, 1, −1.5. It passes (0, 0) and (1, 1); at x = 2 it gives −0.5.');
	assert.equal(relu(-2.5).spoken, 'relu: y equals relu of x, minus 2.5 relu of x minus 1. Corners at x equals 0 and x equals 1; slopes 0, 1, minus 1.5. It passes the dots at 0, 0 and 1, 1; at x equals 2 it gives minus 0.5.');
	assert.equal(fcCurves.layerCurve('relu', F(-2, 1)).name.spoken, 'y equals relu of x, minus 2 relu of x minus 1');
	assert.deepEqual(
		layersSay.boardLabel(after({ vIndex: 2, activation: 'relu' })),
		pair(
			"The network's output for v = −2 with ReLU, and the Tent target dots. Choose v with the Weight v slider and the activation with Activation.",
			"The network's output for v equals minus 2 with relu, and the Tent target dots. Choose v with the Weight v slider and the activation with Activation.",
		),
	);
	assert.equal(layersSay.boardLabel(after({ preset: 'ramp' })).visible, "The network's output for v = 1 with no activation, and the Ramp target dots. Choose v with the Weight v slider and the activation with Activation.");
	// Announcements: v and the activation say the readout; a preset its dots, then the readout; the switches speak for
	// themselves; the table its body; Reset the status.
	assert.equal(layersSay.announcementFor(after({ vIndex: 2, activation: 'relu' }), { type: 'v', index: 2 }), relu(-2).spoken);
	assert.equal(layersSay.announcementFor(after({ vIndex: 2, activation: 'relu' }), { type: 'activation', activation: 'relu' }), relu(-2).spoken);
	assert.equal(layersSay.announcementFor(after({ vIndex: 4, activation: 'relu', preset: 'plateau' }), { type: 'preset', id: 'plateau' }), `Plateau: dots at 0, 0; 1, 1; and 2, 1. ${relu(-1, 'plateau').spoken}`);
	assert.equal(layersSay.announcementFor(after({ unitsOn: true }), { type: 'units', on: true }), null, 'the switch speaks its own state');
	assert.equal(layersSay.announcementFor(start, { type: 'reset' }), STATUS.spoken);
	assert.equal(layersSay.alreadyShowingLine('tent'), 'Tent: dots at 0, 0; 1, 1; and 2, 0 is already showing.');

	// ---- Table view: x | a₁ | a₂ | y at five inputs ----
	{
		const cells = (table) => table.rows.map((row) => [row.header.visible, ...row.cells.map((cell) => cell.line.visible)]);
		const table = layersSay.layersTable(start);
		assert.deepEqual(table.caption, pair('The network with no activation at five inputs, v = 1', 'The network with no activation at five inputs, v equals 1'));
		assert.deepEqual(table.columns, [pair('x'), pair('a₁', 'a 1'), pair('a₂', 'a 2'), pair('y')]);
		assert.deepEqual(cells(table), [['−1', '−1', '−2', '−3'], ['0', '0', '−1', '−1'], ['1', '1', '0', '1'], ['2', '2', '1', '3'], ['3', '3', '2', '5']]);
		const reluTable = layersSay.layersTable(after({ vIndex: 2, activation: 'relu' }));
		assert.deepEqual(reluTable.caption, pair('The network with ReLU at five inputs, v = −2', 'The network with relu at five inputs, v equals minus 2'));
		assert.deepEqual(cells(reluTable), [['−1', '0', '0', '0'], ['0', '0', '0', '0'], ['1', '1', '0', '1'], ['2', '2', '1', '0'], ['3', '3', '2', '−1']]);
		assert.deepEqual(layersSay.tableFoldBody(start), pair('It lists the two units and the output at 5 inputs.'));
		assert.equal(layersSay.announcementFor({ ...start, tableOpen: true }, { type: 'table', open: true }), 'Table shown under the switch. It lists the two units and the output at 5 inputs.');
		assert.equal(tableFold.TABLE_FOLD_LABEL, 'Table view');
		// Every row's y is the output curve at that x.
		for (const state of [start, after({ vIndex: 2, activation: 'relu' }), after({ vIndex: 7, activation: 'relu' })]) {
			const curve = layersState.outputCurveOf(state);
			assert.deepEqual(layersSay.layersTable(state).rows.map((row) => row.cells[2].line.visible), layersSetups.TABLE_XS.map((x) => fcNumbers.numberLine(fcNumbers.exactNumber(fcCurves.evaluate(curve, x))).visible));
		}
	}

	// ---- Accessible names (ruling 11, R9): every SpokenLine label of every new board's presets, options and legends ----
	{
		const chainSetups = await import('../src/components/react/functionCurve/chainSetups.ts');
		const areaSetups = await import('../src/components/react/functionCurve/areaSetups.ts');
		const areaSay = await import('../src/components/react/functionCurve/areaDescribe.ts');
		// Every visible token appears in the spoken tokens, in order.
		const holdsInOrder = ({ visible, spoken }) => {
			const words = nameTokens(spoken);
			let from = 0;
			for (const token of nameTokens(visible)) {
				const found = words.indexOf(token, from);
				if (found < 0) return false;
				from = found + 1;
			}
			return true;
		};
		assert.equal(holdsInOrder(pair('Tent: (0, 0)', '0, 0 Tent')), false, 'the order check fails on a reordered name');
		assert.equal(fcSetups.WEEK3_RULER_PRESETS.tanh.label, 'Tanh', '"Tanh" is a plain string, with no spoken override');
		const labels = [
			...Object.values(fcSetups.WEEK3_RULER_PRESETS).map((preset) => preset.label),
			...Object.values(chainSetups.CHAIN_PRESETS).map((preset) => preset.label),
			...Object.values(areaSetups.AREA_PRESETS).map((preset) => preset.label),
			...Object.values(areaSay.TO_LABELS.choices),
			...Object.values(TARGET_PRESETS).map((preset) => preset.label),
			...PIVOT_OPTIONS.map((option) => option.label),
			...Object.values(LAYERS_LABELS.activations),
			LAYERS_LABELS.pivot,
			LAYERS_LABELS.activation,
			LAYERS_LABELS.units,
			LAYERS_LABELS.v,
		];
		const spokenPairs = labels.filter((label) => typeof label !== 'string');
		for (const label of spokenPairs) assert.ok(holdsInOrder(label), `the accessible name "${label.spoken}" holds its label "${label.visible}" in order`);
		const visibles = spokenPairs.map(vis);
		for (const pinned of ['Gears: 2 · 3x at 0', 'Loss chain: (2w − 3)² at 0', 'Tent: (0, 0), (1, 1), (2, 0)', 'Plateau: (0, 0), (1, 1), (2, 1)', 'Ramp: (0, 0), (1, 1), (2, 3)', 'Base e: eˣ at 0', '(1, 1)', '(2, 0)']) {
			assert.ok(visibles.includes(pinned), `the pinned name "${pinned}" is among the labels checked`);
		}
		assert.deepEqual(nameTokens('Tent: (0, 0), (1, 1), (2, 0)'), ['tent', '0', '0', '1', '1', '2', '0']);
		const tray = readText('src/components/react/TrayChoice.tsx');
		assert.ok(tray.includes('<span>{typeof option.label === "string" ? option.label : <SpokenText line={option.label} />}</span>'), 'a plain option renders as before; a SpokenLine option speaks its spoken form');
	}

	// ---- Reducer contract: covered actions ignored, Reset restores the opening, no-ops return the same object ----
	{
		for (const action of [{ type: 'activation', activation: 'relu' }, { type: 'preset', id: 'ramp' }, { type: 'units', on: true }]) {
			assert.equal(layersState.layersReducer(start, action), start, `${action.type} waits for Check`);
		}
		assert.equal(layersState.layersReducer(start, { type: 'activation', activation: 'none' }), start);
		assert.equal(layersState.layersReducer(start, { type: 'v', index: 8 }), start);
		assert.equal(layersState.layersReducer(start, { type: 'v', index: 0 }).vIndex, 0, 'every v before Check');
		assert.throws(() => layersState.layersReducer(start, { type: 'v', index: 9 }), { message: 'FunctionCurveLayers: v index 9 is outside 0 to 8' });
		assert.throws(() => layersState.layersReducer(start, { type: 'choice', choice: '3,3' }), { message: 'FunctionCurveLayers: no choice "3,3"' });
		assert.throws(() => layersState.layersReducer(passed, { type: 'preset', id: 'hill' }), { message: 'FunctionCurveLayers: no preset "hill"' });
		assert.throws(() => layersState.layersReducer(passed, { type: 'activation', activation: 'gelu' }), { message: 'FunctionCurveLayers: no activation "gelu"' });
		const moved = layersState.layersReducer(after({ activation: 'relu', preset: 'ramp', unitsOn: true, tableOpen: true }), { type: 'v', index: 3 });
		assert.deepEqual([moved.vIndex, moved.activation, moved.preset, moved.unitsOn, moved.tableOpen], [3, 'relu', 'ramp', true, true], 'v keeps everything else');
		const preset = layersState.layersReducer(after({ vIndex: 5 }), { type: 'preset', id: 'plateau' });
		assert.deepEqual([preset.preset, preset.vIndex], ['plateau', 5], 'a preset moves only the target dots, never v');
		const sequences = [
			[{ type: 'v', index: 0 }, { type: 'check' }, { type: 'table', open: true }],
			[{ type: 'choice', choice: '2,0' }, { type: 'check' }, { type: 'activation', activation: 'relu' }, { type: 'preset', id: 'ramp' }, { type: 'units', on: true }, { type: 'table', open: true }],
		];
		for (const actions of sequences) assert.deepEqual(layersState.layersReducer(run(...actions), { type: 'reset' }), start);
	}

	// ---- Every reachable state after Check: 9 v × 2 activations × 3 presets × units × table × 3 choices ----
	const afterStates = [];
	for (let vIndex = 0; vIndex < V_STOPS.length; vIndex += 1) {
		for (const activation of ['none', 'relu']) {
			for (const preset of Object.keys(TARGET_PRESETS)) {
				for (const unitsOn of [false, true]) {
					for (const tableOpen of [false, true]) {
						for (const { value: choice } of PIVOT_OPTIONS) afterStates.push(after({ vIndex, activation, preset, unitsOn, tableOpen, choice, failedChecks: choice === '1,1' ? 0 : 1 }));
					}
				}
			}
		}
	}
	assert.equal(afterStates.length, 648);
	const linesOf = (state) => {
		const table = layersSay.layersTable(state);
		checkWeek3TableCells('stack-layers', table);
		return [layersSay.statusLine(state), layersSay.boardLabel(state), ...layersSay.readoutLines(state), layersSay.feedbackLine(state), table.caption, ...table.columns, layersSay.tableFoldBody(state), ...table.rows.flatMap((row) => [row.header, ...row.cells.map((cell) => cell.line)])].filter(Boolean);
	};
	const actionsOf = (state) => [
		{ type: 'v', index: state.vIndex },
		{ type: 'activation', activation: state.activation },
		{ type: 'preset', id: state.preset },
		{ type: 'units', on: state.unitsOn },
		{ type: 'choice', choice: '1,1' },
		{ type: 'check' },
		{ type: 'show-answer' },
		{ type: 'table', open: true },
		{ type: 'table', open: false },
		{ type: 'reset' },
	];
	const spokenOf = [PASS.spoken, NOT_QUITE.spoken, LAYERS_LABELS.refusal, ...PIVOT_OPTIONS.map((option) => option.label.spoken), ...Object.values(TARGET_PRESETS).map((preset) => preset.label.spoken)];
	for (const state of afterStates) {
		spokenOf.push(...linesOf(state).map((entry) => entry.spoken));
		spokenOf.push(...V_STOPS.map((_, position) => layersSay.vDescription(position)));
		for (const action of actionsOf(state)) {
			const said = layersSay.announcementFor(state, action);
			if (said) spokenOf.push(said);
		}
		for (const entry of linesOf(state)) assert.ok(!/\d\.\d{10}/.test(entry.visible) && !entry.visible.includes('≈'), `every layers value is exact: "${entry.visible}"`);
	}
	for (const said of spokenOf) {
		assert.ok(!/[≈÷×·²ˣ₂₁₀¾σ]|\d\/\d/.test(said), `a spoken line holds a symbol: "${said}"`);
		assert.ok(!said.includes('('), `a spoken line holds a bracket: "${said}"`);
		week3SpokenLines.push({ setupId: 'stack-layers', line: said });
	}

	// ---- Spoilers before Check: 144 paths, 90 distinct states ----
	// 9 v × 4 choice states (none or one of three) × the table folded or open × with or without a refused Check first.
	// A refused Check followed by a choice lands on the same state as the choice alone; the sweep keeps both paths.
	// Nothing outside the legend says /passes/, /every/, /always/, /never/, /pivot point is/, /corner/, /ReLU/ or /hinge/,
	// nothing names ReLU even in speech, and the answer "(1, 1)" appears only as its own option.
	const beforeStates = [];
	{
		const BANS = [/passes/, /every/, /always/, /never/, /pivot point is/, /corner/, /ReLU/, /relu/i, /hinge/];
		const OPTION_TEXTS = PIVOT_OPTIONS.flatMap((option) => [option.label.visible, option.label.spoken]);
		for (let vIndex = 0; vIndex < V_STOPS.length; vIndex += 1) {
			for (const choice of [null, ...PIVOT_OPTIONS.map((option) => option.value)]) {
				for (const tableOpen of [false, true]) {
					for (const refusedFirst of [false, true]) {
						const actions = [...(refusedFirst ? [{ type: 'check' }] : []), { type: 'v', index: vIndex }, ...(choice ? [{ type: 'choice', choice }] : []), { type: 'table', open: tableOpen }];
						const state = run(...actions);
						const where = `v=${V_TEXTS[vIndex]} choice=${choice} table=${tableOpen} refusedFirst=${refusedFirst}`;
						assert.deepEqual([state.checked, state.activation, state.preset, state.unitsOn], [false, 'none', 'tent', false], where);
						assert.equal(state.refused, refusedFirst && choice === null, where);
						assert.deepEqual(layersSay.controlsFor(state), ['v', 'pivot', 'check', 'table'], `no Activation, presets or units before Check: ${where}`);
						assert.deepEqual(layersSay.presetsFor(state), [], where);
						const texts = linesOf(state).flatMap((entry) => [entry.visible, entry.spoken]);
						texts.push(LAYERS_LABELS.v, LAYERS_LABELS.check, tableFold.TABLE_FOLD_LABEL);
						texts.push(...V_STOPS.flatMap((_, position) => [layersSay.vFormat(position), layersSay.vDescription(position)]));
						texts.push(...layersMarks.layersDrawing(state).marks.flatMap((mark) => (mark.label ? [mark.label.text] : [])));
						const refusal = layersSay.checkRefusal(state);
						if (refusal) texts.push(refusal);
						for (const action of [{ type: 'v', index: vIndex }, { type: 'table', open: true }, { type: 'table', open: false }, { type: 'reset' }, { type: 'check' }, ...(choice ? [{ type: 'choice', choice }] : [])]) {
							const said = layersSay.announcementFor(state, action);
							if (said) texts.push(said);
						}
						for (const said of [...texts, ...OPTION_TEXTS]) {
							for (const ban of BANS) assert.ok(!ban.test(said), `stack-layers before Check says ${ban}: ${where}: "${said}"`);
						}
						for (const said of texts) assert.ok(!said.includes('(1, 1)') && !said.includes('dot at 1, 1'), `the answer outside its option before Check: ${where}: "${said}"`);
						beforeStates.push(state);
					}
				}
			}
		}
		assert.equal(beforeStates.length, 144);
		assert.equal(new Set(beforeStates.map((state) => JSON.stringify(state))).size, 90, '144 paths reach 90 distinct states');
		// The legend is the one place the question's words appear.
		assert.ok(/every/.test(LAYERS_LABELS.pivot));
	}

	// ---- One ochre element, the output curve; target dots hollow ink; the units muted and dotted while shown ----
	const reachable = [...beforeStates, ...afterStates];
	const stateName = (state) => `v=${V_TEXTS[state.vIndex]} ${state.activation} ${state.preset} units=${state.unitsOn} checked=${state.checked}`;
	for (const state of reachable) {
		const where = stateName(state);
		const drawing = layersMarks.layersDrawing(state);
		assert.equal(drawing.plane, layersSetups.LAYERS_PLANE, where);
		const output = layersState.outputCurveOf(state);
		const ochre = drawing.marks.filter((mark) => mark.color === 'ochre');
		// The output is one element drawn piece by piece (one piece with no activation, three with ReLU), as the strips are.
		assert.deepEqual(ochre.map((mark) => [mark.kind, mark.coefficients, mark.lineStyle]), output.pieces.map((piece) => ['curve', piece.coefficients, 'solid']), `the output curve is the one ochre element: ${where}`);
		const dots = drawing.marks.filter((mark) => mark.kind === 'target-dot');
		assert.deepEqual(dots.map((mark) => [mark.at, mark.color]), TARGET_PRESETS[state.preset].dots.map(([x, y]) => [[toNumber(x), toNumber(y)], 'ink']), `the target dots are ink rings: ${where}`);
		const units = drawing.marks.filter((mark) => mark.color === 'muted');
		assert.equal(units.length > 0, state.unitsOn, `the units are drawn only while shown: ${where}`);
		assert.ok(units.every((mark) => mark.kind === 'curve' && mark.lineStyle === 'dotted' && mark.coefficients.length <= 2), `the units are dotted straight pieces: ${where}`);
		assert.ok(drawing.marks.every((mark) => ['curve', 'target-dot'].includes(mark.kind)), where);
		assert.ok(drawing.marks.every((mark) => mark.color !== 'ink' || mark.kind === 'target-dot'), where);
		if (state.unitsOn) {
			const unitAt = (x, shift) => units.filter((mark) => mark.domain[0] <= x && x <= mark.domain[1] && Math.abs(fcCurves.pieceCurve(mark.coefficients)(x) - toNumber(layersSetups.unitValue(state.activation, F(shift, 1), F(x * 4, 4)))) < 1e-12);
			for (const x of [-1, -0.5, 0.5, 1.5, 3]) for (const shift of [0, 1]) assert.ok(unitAt(x, shift).length >= 1, `a unit a${shift + 1} is drawn at x = ${x}: ${where}`);
		}
		assert.equal(drawing.optionalLabel(dots[0]), false);
	}

	// ---- Labels and axis numbers (rulings 15-18): every reachable state at 270, 325 and 400 px and scales 1, 1.25, 1.5 ----
	{
		const SIZES = [270, 325, 400];
		const SCALES = [1, 1.25, 1.5];
		const grid = fcLayout.gridNumbers(layersSetups.LAYERS_PLANE);
		assert.deepEqual(grid, { x: [-1, 1, 2, 3], y: [-3, -2, -1, 1, 2, 3, 4, 5] });
		const leftOut = (drawing, layoutSize) => {
			const numbered = fcLayout.numberedValuesFor(drawing, layoutSize);
			return { x: grid.x.filter((value) => !numbered.x.includes(value)), y: grid.y.filter((value) => !numbered.y.includes(value)) };
		};
		for (const state of reachable) {
			const drawing = layersMarks.layersDrawing(state);
			for (const size of SIZES) {
				for (const scale of SCALES) {
					const layoutSize = layoutPlaneSize(size * scale, scale);
					assert.deepEqual(fcLayout.layoutLabels(drawing, layoutSize), [], `the plane has no labels: ${stateName(state)} on a ${size}px plane at scale ${scale}`);
				}
			}
		}
		// The numbers each pinned state (A's page states) leaves out where a target dot or the ochre output covers them
		// (decision 0020's rule, extended to the output line as ruling 19 extends it to strip outlines). The dot (2, 0)
		// sits on the x number 2; the line y = x crosses the x number −1 on a 270px plane only.
		const everywhere = (x, y) => ({ 270: { x, y }, 325: { x, y }, 400: { x, y } });
		const PINNED = [
			[start, everywhere([2], [-1])],
			[{ ...start, vIndex: vIndexOf(0) }, { ...everywhere([2], []), 270: { x: [-1, 2], y: [] } }],
			[{ ...start, vIndex: vIndexOf(-1) }, everywhere([2], [1])],
			[{ ...start, vIndex: vIndexOf(-2) }, everywhere([2], [2])],
			[after({ vIndex: vIndexOf(-2), activation: 'relu' }), everywhere([2], [])],
			[after({ vIndex: vIndexOf(-1), activation: 'relu', preset: 'plateau' }), everywhere([], [])],
			[after({ vIndex: vIndexOf(1), activation: 'relu', preset: 'ramp' }), everywhere([], [])],
		];
		for (const [state, expected] of PINNED) {
			const drawing = layersMarks.layersDrawing(state);
			for (const size of SIZES) {
				for (const scale of SCALES) assert.deepEqual(leftOut(drawing, layoutPlaneSize(size * scale, scale)), expected[size], `the numbers left out: ${stateName(state)} on a ${size}px plane at scale ${scale}`);
			}
		}
		// The units, muted dotted lines, strike the numbers they cross too (rulings 24 and 25): with no activation
		// a₂ = x − 1 runs through the y number −1, which gives way while the units are shown and comes back when they
		// are hidden. ReLU's units stay at 0 or above, so they strike nothing. The answer's numbers, x 1 and y 1, are
		// never left out for a unit.
		{
			const UNITS_PINNED = [
				[after({ vIndex: vIndexOf(0), activation: 'none', unitsOn: true }), { ...everywhere([2], [-1]), 270: { x: [-1, 2], y: [-1] } }],
				[after({ vIndex: vIndexOf(0), activation: 'none' }), { ...everywhere([2], []), 270: { x: [-1, 2], y: [] } }],
				[after({ vIndex: vIndexOf(-2), activation: 'none', unitsOn: true }), everywhere([2], [-1, 2])],
				[after({ vIndex: vIndexOf(-2), activation: 'relu', unitsOn: true }), everywhere([2], [])],
			];
			for (const [state, expected] of UNITS_PINNED) {
				const drawing = layersMarks.layersDrawing(state);
				for (const size of SIZES) {
					for (const scale of SCALES) assert.deepEqual(leftOut(drawing, layoutPlaneSize(size * scale, scale)), expected[size], `the numbers left out: ${stateName(state)} on a ${size}px plane at scale ${scale}`);
				}
			}
			for (const state of reachable.filter((candidate) => candidate.unitsOn)) {
				const shown = layersMarks.layersDrawing(state);
				const hidden = layersMarks.layersDrawing({ ...state, unitsOn: false });
				for (const size of SIZES) {
					for (const scale of SCALES) {
						const layoutSize = layoutPlaneSize(size * scale, scale);
						const withUnits = leftOut(shown, layoutSize);
						const without = leftOut(hidden, layoutSize);
						const struck = state.activation === 'none' ? [-1] : [];
						const where = `${stateName(state)} on a ${size}px plane at scale ${scale}`;
						assert.deepEqual(withUnits, { x: without.x, y: grid.y.filter((value) => without.y.includes(value) || struck.includes(value)) }, `the units strike only ${struck.join() || 'nothing'}: ${where}`);
						assert.ok(!withUnits.x.includes(1) || without.x.includes(1), `a unit strikes the answer's x number 1: ${where}`);
						assert.ok(!withUnits.y.includes(1) || without.y.includes(1), `a unit strikes the answer's y number 1: ${where}`);
					}
				}
			}
			// In every state with the units shown, no number a unit crosses is kept (the same sampling as the output's).
			for (const state of reachable.filter((candidate) => candidate.unitsOn)) {
				const drawing = layersMarks.layersDrawing(state);
				const units = drawing.marks.filter((mark) => mark.color === 'muted');
				for (const size of SIZES) {
					const numbered = fcLayout.numberedValuesFor(drawing, size);
					for (const { name, box } of fcLayout.axisNumberBoxes(drawing.plane, size, numbered)) {
						const crossed = units.some((mark) => {
							const y = fcCurves.pieceCurve(mark.coefficients);
							for (let step = 0; step <= 400; step += 1) {
								const at = mark.domain[0] + ((mark.domain[1] - mark.domain[0]) * step) / 400;
								if (at >= box.left && at <= box.right && y(at) >= box.bottom && y(at) <= box.top) return true;
							}
							return false;
						});
						assert.ok(!crossed, `a unit crosses the ${name} it should leave out: ${stateName(state)} on a ${size}px plane`);
					}
				}
			}
		}
		// In every reachable state, no number is left uncovered under the ochre output: each one it crosses gives way.
		for (const state of reachable) {
			const drawing = layersMarks.layersDrawing(state);
			const ochre = drawing.marks.filter((mark) => mark.color === 'ochre');
			for (const size of SIZES) {
				const numbered = fcLayout.numberedValuesFor(drawing, size);
				for (const { name, box } of fcLayout.axisNumberBoxes(drawing.plane, size, numbered)) {
					const crossed = ochre.some((mark) => {
						const y = fcCurves.pieceCurve(mark.coefficients);
						for (let step = 0; step <= 400; step += 1) {
							const at = mark.domain[0] + ((mark.domain[1] - mark.domain[0]) * step) / 400;
							if (at >= box.left && at <= box.right && y(at) >= box.bottom && y(at) <= box.top) return true;
						}
						return false;
					});
					assert.ok(!crossed, `the output crosses the ${name} it should leave out: ${stateName(state)} on a ${size}px plane`);
				}
			}
		}
		// Every axis number of the view fits it with the 4px margin.
		const { plane } = layersMarks.layersDrawing(start);
		const { x, y } = fcModel.viewNumbers(plane.view);
		for (const size of SIZES) {
			const marginX = (fcModel.LABEL_EDGE_MARGIN * (x[1] - x[0])) / size;
			const marginY = (fcModel.LABEL_EDGE_MARGIN * (y[1] - y[0])) / size;
			for (const { name, box } of fcLayout.axisNumberBoxes(plane, size, grid)) {
				assert.ok(box.left >= x[0] + marginX && box.right <= x[1] - marginX && box.bottom >= y[0] + marginY && box.top <= y[1] - marginY, `the ${name} fits the stack-layers view on a ${size}px plane`);
			}
		}
	}

	// ---- Registry and file scans ----
	{
		const { NOTATION } = await import('../src/data/notation.mjs');
		assert.ok(NOTATION.some((entry) => entry.key === 'relu'), 'the relu notation key exists');
		const island = readText('src/components/react/FunctionCurveLayers.tsx');
		assert.ok(island.includes('assertSetupFamily("FunctionCurveLayers", "layers", setup);'), 'the island checks its family first');
		assert.ok(island.includes('useGuidedBoard('), 'the island uses the shared hook (ruling 20)');
		assert.ok(island.includes('controlsFor(state)'), 'the island draws only the controls controlsFor lists');
		assert.ok(island.includes('onCheck={() => pressCheck({ type: "check" })}'), 'Check goes through the shared refusal handler');
		assert.ok(island.includes('{checkReason && <RefusalNote id={checkReasonId}>{checkReason}</RefusalNote>}'), 'the refusal is shown visibly');
		assert.ok(island.includes('role="switch" aria-checked={state.unitsOn}'), '"Show the units" is a switch');
		assert.ok(!island.includes('spokenLabel'), 'no control name holds "="');
		for (const file of ['layersSetups.ts', 'layersState.ts', 'layersDescribe.ts', 'layersMarks.ts']) {
			const source = readText(`src/components/react/functionCurve/${file}`);
			assert.ok(!/toFixed|formatNumber|decimalText/.test(source), `${file} formats a number outside numbers.ts`);
			assert.ok(!/σ\(|sigma\(/.test(source), `${file} writes the sigmoid as σ`);
		}
		const lab = readText('src/content/docs/lab/function-curve.mdx');
		assert.ok(lab.includes('## stack-layers') && lab.includes('<FunctionCurveLayers client:visible setup="stack-layers" />'), 'the lab page has the stack-layers section');
	}
}

// ---- FunctionCurve week 3: doubling-jar (decision 0026) ----
// Logarithms board 1: a jar of candies that doubles every night, the first night with at least 1,000, then half
// nights, Backward, a log scale and the Tenfold and Base e jars. Every pinned string, the spoiler sweep before Check
// (588 states), Log scale never on Base e, one ochre element (the point), the labels and axis numbers at every size
// and scale, accessible names, the registry and a file scan of functionCurveJar/.
{
	const F = fraction;
	const jarSetups = await import('../src/components/react/functionCurveJar/jarSetups.ts');
	const jarState = await import('../src/components/react/functionCurveJar/jarState.ts');
	const jarSay = await import('../src/components/react/functionCurveJar/jarDescribe.ts');
	const jarMarks = await import('../src/components/react/functionCurveJar/jarMarks.ts');
	const fcSetups = await import('../src/components/react/functionCurve/setups.ts');
	const fcLayout = await import('../src/components/react/functionCurve/labelLayout.ts');
	const fcModel = await import('../src/components/react/functionCurve/model.ts');
	const fcPlane = await import('../src/components/react/functionCurve/planeModel.ts');
	const { FLOAT_CATALOG, validateFloatFunction } = await import('../src/components/react/functionCurve/floatCurves.ts');
	const { readdirSync } = await import('node:fs');
	const groupWhole = (value) => value.toLocaleString('en-US');
	const pair = (visible, spoken = visible) => ({ visible, spoken });
	const { JAR_PRESETS, TARGETS, JAR_GUESS } = jarSetups;
	const { JAR_LABELS } = jarSay;
	const start = jarState.initialJarState('doubling-jar');
	const run = (...actions) => actions.reduce(jarState.jarReducer, start);
	const PASS_ACTIONS = [{ type: 'guess', index: 3 }, { type: 'check' }];
	const passed = run(...PASS_ACTIONS);
	const after = (patch) => ({ ...passed, ...patch });
	const night = (n) => n * 2;

	// ---- The setup's records ----
	assert.deepEqual(start, {
		setupId: 'doubling-jar',
		checked: false,
		failedChecks: 0,
		preset: 'doubling',
		nightIndex: 0,
		targetIndex: 5,
		guessIndex: 0,
		stage: 'jar',
		tableOpen: false,
		missShown: false,
		answerShown: false,
		notice: null,
	});
	assert.throws(() => jarState.initialJarState('exp-slope'), { message: 'FunctionCurveJar: no jar setup "exp-slope"' });
	assert.throws(() => fcSetups.assertSetupFamily('FunctionCurveJar', 'jar', 'stack-layers'), { message: 'FunctionCurveJar: setup "stack-layers" belongs to FunctionCurveLayers' });
	fcSetups.assertSetupFamily('FunctionCurveJar', 'jar', 'doubling-jar');
	assert.deepEqual(TARGETS, [1, 2, 8, 64, 100, 1000]);
	assert.equal(TARGETS[jarSetups.TARGET_OPENING_INDEX], 1000);
	assert.deepEqual(JAR_GUESS, { nights: [7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20], openingIndex: 0, answerIndex: 3, goal: 1000 });
	assert.deepEqual(jarSetups.PRE_CHECK_NIGHT_INDICES.map((index) => toNumber(jarSetups.nightValue(index))), [0, 1, 2, 3, 4, 5, 6]);
	assert.deepEqual(
		Object.values(JAR_PRESETS).map((preset) => [preset.id, preset.label, preset.curve, preset.backCurve, preset.maxNightIndex / 2, preset.pinnedNightIndex / 2, preset.logPlane !== null]),
		[
			['doubling', pair('Doubling: 2ˣ', 'Doubling: 2 to the x'), 'pow2', 'log2', 12, 10, true],
			['tenfold', pair('Tenfold: 10ˣ', 'Tenfold: 10 to the x'), 'pow10', 'log10', 3.5, 3, true],
			['base-e', pair('Base e: eˣ', 'Base e: e to the x'), 'exp', 'log', 7.5, 7, false],
		],
	);
	assert.deepEqual(JAR_LABELS.stages, { jar: 'Jar', backward: 'Backward', 'log-scale': 'Log scale' });
	assert.deepEqual(jarSay.STAGE_OPTIONS.map((option) => option.label), ['Jar', 'Backward', 'Log scale']);
	// The views: the spec's, with edges moved for the axis-number fit and the axis names' room at 270px (rulings 15, 18).
	const viewRecord = (plane) => [fcModel.viewNumbers(plane.view), plane.xLines, plane.yLines, plane.axisNames, plane.equalScale, plane.yScale.kind];
	assert.deepEqual(viewRecord(jarSetups.PRE_CHECK_PLANE), [{ x: [-0.5, 7.5], y: [-8.5, 75] }, 1, 10, { x: 'night', y: 'candies' }, false, 'linear']);
	assert.deepEqual(viewRecord(JAR_PRESETS.doubling.jarPlane), [{ x: [-0.5, 13], y: [-500, 4400] }, 2, 1000, null, false, 'linear']);
	assert.deepEqual(viewRecord(JAR_PRESETS.tenfold.jarPlane), [{ x: [-0.25, 3.75], y: [-500, 4400] }, 1, 1000, null, false, 'linear']);
	assert.deepEqual(viewRecord(JAR_PRESETS['base-e'].jarPlane), [{ x: [-0.5, 8], y: [-250, 2200] }, 1, 500, null, false, 'linear']);
	assert.deepEqual(viewRecord(JAR_PRESETS.doubling.backwardPlane), [{ x: [-60, 1400], y: [-1.5, 12] }, 200, 2, { x: 'candies', y: 'doublings' }, false, 'linear']);
	assert.deepEqual(viewRecord(JAR_PRESETS.tenfold.backwardPlane), [{ x: [-60, 1400], y: [-0.5, 3.5] }, 200, 1, { x: 'candies', y: 'tenfolds' }, false, 'linear']);
	assert.deepEqual(viewRecord(JAR_PRESETS['base-e'].backwardPlane), [{ x: [-60, 1400], y: [-1, 8] }, 200, 1, { x: 'candies', y: 'log' }, false, 'linear']);
	assert.deepEqual(viewRecord(JAR_PRESETS.doubling.logPlane), [{ x: [-0.5, 13], y: [-1.5, 12.75] }, 2, 1, null, false, 'log']);
	assert.deepEqual(viewRecord(JAR_PRESETS.tenfold.logPlane), [{ x: [-0.25, 3.75], y: [-0.75, 3.75] }, 1, 1, null, false, 'log']);
	assert.deepEqual(JAR_PRESETS.doubling.logPlane.yScale, { kind: 'log', base: 2, gridlines: [1, 2, 4, 8, 16, 32, 64, 128, 256, 512, 1024, 2048, 4096], labeled: [1, 4, 16, 64, 256, 1024, 4096] });
	assert.deepEqual(JAR_PRESETS.tenfold.logPlane.yScale, { kind: 'log', base: 10, gridlines: [1, 10, 100, 1000], labeled: [1, 10, 100, 1000] });
	// validateJarSetup names the setup and what fails.
	{
		const SETUP = jarSetups.JAR_SETUP;
		jarSetups.validateJarSetup();
		const broken = (patch) => () => jarSetups.validateJarSetup({ ...SETUP, ...patch });
		const why = (text) => ({ message: `FunctionCurve setup "doubling-jar": ${text}` });
		assert.throws(broken({ guess: { ...JAR_GUESS, answerIndex: 14 } }), why('the answer is off its guess grid'));
		assert.throws(broken({ guess: { ...JAR_GUESS, openingIndex: 3 } }), why('the guess opens on the answer'));
		assert.throws(broken({ guess: { ...JAR_GUESS, answerIndex: 2 } }), why('the answer is night 9, but the jar first reaches 1000 on night 10'));
		const extra = (id) => ({ ...JAR_PRESETS.doubling, id });
		assert.throws(broken({ presets: { ...JAR_PRESETS, a: extra('a'), b: extra('b') } }), why(`it has 5 presets, more than ${fcSetups.MAX_PRESETS}`));
		const lowJar = { ...JAR_PRESETS.doubling, jarPlane: { ...JAR_PRESETS.doubling.jarPlane, view: { x: [F(-1, 2), F(13, 1)], y: [F(-500, 1), F(4000, 1)] } } };
		assert.throws(broken({ presets: { ...JAR_PRESETS, doubling: lowJar } }), why('night 12 on doubling on Jar is off its view'));
		const lowLog = { ...JAR_PRESETS.tenfold, logPlane: { ...JAR_PRESETS.tenfold.logPlane, view: { x: [F(-1, 4), F(15, 4)], y: [F(-3, 4), F(3, 1)] } } };
		assert.throws(broken({ presets: { ...JAR_PRESETS, tenfold: lowLog } }), why('night 3.5 on tenfold on Log scale is off its view'));
		assert.throws(broken({ preCheckPlane: { ...jarSetups.PRE_CHECK_PLANE, view: { x: [F(-1, 2), F(15, 2)], y: [F(-17, 2), F(60, 1)] } } }), why('night 6 on doubling before Check is off its view'));
		assert.throws(broken({ targets: [...TARGETS, 2000] }), why('target 2000 on doubling Backward is off its view'));
		assert.throws(broken({ presets: { ...JAR_PRESETS, doubling: { ...JAR_PRESETS.doubling, pinnedNightIndex: 30 } } }), why('preset "doubling" pins a night it does not offer'));
		assert.throws(broken({ preCheckNights: [0, 3] }), why('a night before Check is not a whole night'));
		assert.throws(broken({ preCheckNights: [2, 4] }), why('the board opens on a night it does not offer before Check'));
		// The slope check runs over the plotted nights only: night 20 would fail its absolute tolerance on a correct slope.
		assert.throws(() => validateFloatFunction(FLOAT_CATALOG.pow2, [F(20, 1)]), /pow2 at x = 20: slope/);
	}

	// ---- Before Check: every pinned string ----
	const STATUS = pair('Find the first night with at least 1,000 candies: watch the jar double, set your guess, then press Check.');
	const FAR_ABOVE = pair('1,000 candies is far above the top of the board.');
	assert.deepEqual(jarSay.statusLine(start), STATUS);
	assert.deepEqual(
		jarSay.boardLabel(start),
		pair("The jar's candies on night 0, doubling each night. Choose the night with the Night slider, set First night with at least 1,000 candies, then press Check."),
	);
	const PRE_COUNTS = ['1 candy', '2 candies', '4 candies', '8 candies', '16 candies', '32 candies', '64 candies'];
	PRE_COUNTS.forEach((count, n) => assert.deepEqual(jarSay.readoutLines({ ...start, nightIndex: night(n) }), [pair(`Night ${n}: ${count}.`), FAR_ABOVE], `night ${n} before Check`));
	assert.equal(jarSay.readoutLines(start)[0].visible, 'Night 0: 1 candy.');
	assert.equal(jarSay.readoutLines({ ...start, nightIndex: 12 })[0].visible, 'Night 6: 64 candies.');
	assert.deepEqual(jarSay.controlsFor(start), ['night', 'guess', 'check', 'table'], 'no stages, presets or Target before Check');
	assert.deepEqual(jarSay.presetsFor(start), []);
	assert.deepEqual(['jar', 'backward', 'log-scale'].map(jarState.stageAllowed(start)), [true, false, false]);
	assert.deepEqual(jarState.allowedNights(start), [0, 2, 4, 6, 8, 10, 12], 'whole nights 0 to 6 before Check');
	assert.deepEqual(JAR_LABELS, {
		night: 'Night',
		guess: 'First night with at least 1,000 candies',
		target: 'Target candies',
		showAs: 'Show as',
		stages: { jar: 'Jar', backward: 'Backward', 'log-scale': 'Log scale' },
		check: 'Check',
		showAnswer: 'Show the answer',
		presets: 'Growth presets',
		presetsCaption: 'Growth',
	});

	// ---- Check (retry): the pass, the shown answer, and the miss at every wrong night up to 20 ----
	const EVIDENCE = 'Night 9 holds 512 candies and night 10 holds 1,024, so the jar passes 1,000 during the tenth doubling.';
	const PASS = pair(`Yes, night 10. ${EVIDENCE}`);
	const SHOWN = pair(`Here it is: night 10. ${EVIDENCE}`);
	assert.deepEqual(jarSay.feedbackLine(passed), PASS);
	assert.equal(PASS.visible, 'Yes, night 10. Night 9 holds 512 candies and night 10 holds 1,024, so the jar passes 1,000 during the tenth doubling.');
	assert.deepEqual([passed.checked, passed.nightIndex, passed.failedChecks, passed.answerShown], [true, 0, 0, false], 'Check moves nothing');
	assert.equal(jarSay.announcementFor(passed, { type: 'check' }), null, 'focus moves to the verdict');
	const COUNTS = { 7: '128', 8: '256', 9: '512', 11: '2,048', 12: '4,096', 13: '8,192', 14: '16,384', 15: '32,768', 16: '65,536', 17: '131,072', 18: '262,144', 19: '524,288', 20: '1,048,576' };
	for (const [guessNight, count] of Object.entries(COUNTS)) {
		const index = JAR_GUESS.nights.indexOf(Number(guessNight));
		const missed = run({ type: 'night', index: 8 }, { type: 'guess', index }, { type: 'check' });
		const tail = Number(guessNight) < 10 ? ' 1,000 is still above that.' : ' That is already past 1,000; try an earlier night.';
		const verdict = pair(`Not yet: night ${guessNight} holds ${count} candies.${tail}`);
		assert.deepEqual(jarSay.feedbackLine(missed), verdict, `the miss at night ${guessNight}`);
		assert.deepEqual([missed.checked, missed.missShown, missed.failedChecks, missed.nightIndex], [false, true, 1, 8], 'a miss moves nothing');
		assert.equal(jarSay.announcementFor(missed, { type: 'check' }), verdict.spoken);
		assert.ok(!/log/i.test(verdict.visible), 'a miss never says log');
		const twice = jarState.jarReducer(missed, { type: 'check' });
		assert.deepEqual(jarSay.feedbackLine(twice), pair(`${verdict.visible} You can now show the answer.`), 'the second miss offers the answer');
		const shown = jarState.jarReducer(twice, { type: 'show-answer' });
		assert.deepEqual([shown.checked, shown.answerShown, shown.guessIndex, shown.nightIndex], [true, true, 3, 8]);
		assert.deepEqual(jarSay.feedbackLine(shown), SHOWN);
	}
	assert.equal(jarSay.feedbackLine(run({ type: 'guess', index: 13 }, { type: 'check' })).visible, 'Not yet: night 20 holds 1,048,576 candies. That is already past 1,000; try an earlier night.');
	assert.equal(jarState.jarReducer(run({ type: 'check' }), { type: 'show-answer' }).checked, false, 'one miss is not enough to show the answer');
	assert.equal(jarSay.feedbackLine(run({ type: 'guess', index: 4 }, { type: 'check' }, { type: 'guess', index: 5 })), null, 'a new guess clears the stale miss');

	// ---- After Check: Jar readouts, board labels, controls ----
	const jarLine = (preset, n) => jarSay.readoutLines(after({ preset, nightIndex: night(n) }));
	assert.deepEqual(jarLine('doubling', 10), [pair('Night 10: 1,024 candies.')]);
	assert.deepEqual(jarLine('doubling', 9.5), [pair('Night 9.5: ≈ 724.0773 candies.', 'Night 9.5: about 724.0773 candies.')]);
	assert.deepEqual(jarLine('doubling', 12), [pair('Night 12: 4,096 candies.')]);
	assert.deepEqual(jarLine('tenfold', 3), [pair('Night 3: 1,000 candies.')]);
	assert.deepEqual(jarLine('tenfold', 2.5), [pair('Night 2.5: ≈ 316.2278 candies.', 'Night 2.5: about 316.2278 candies.')]);
	assert.deepEqual(jarLine('base-e', 7), [pair('Night 7: ≈ 1,096.6332 candies.', 'Night 7: about 1,096.6332 candies.')]);
	assert.deepEqual(jarLine('base-e', 0), [pair('Night 0: 1 candy.')]);
	assert.deepEqual(jarLine('doubling', 0), [pair('Night 0: 1 candy.')]);
	assert.equal(jarSay.statusLine(passed), null);
	assert.deepEqual(jarSay.controlsFor(passed), ['night', 'show-as', 'check', 'presets', 'table']);
	assert.deepEqual(jarSay.controlsFor(after({ stage: 'backward' })), ['target', 'show-as', 'check', 'presets', 'table'], 'the Night slider gives way to Target candies on Backward');
	assert.deepEqual(jarSay.presetsFor(passed), Object.values(JAR_PRESETS).map((preset) => ({ id: preset.id, label: preset.label })));
	assert.deepEqual(['jar', 'backward', 'log-scale'].map(jarState.stageAllowed(passed)), [true, true, true]);
	assert.deepEqual(['jar', 'backward', 'log-scale'].map(jarState.stageAllowed(after({ preset: 'base-e' }))), [true, true, false], 'no Log scale on Base e (ruling 8)');
	assert.equal(jarState.allowedNights(passed).length, 25, 'half nights 0 to 12 on Doubling');
	assert.equal(jarState.allowedNights(after({ preset: 'tenfold' })).length, 8, 'half nights 0 to 3.5 on Tenfold');
	assert.equal(jarState.allowedNights(after({ preset: 'base-e' })).length, 16, 'half nights 0 to 7.5 on Base e');
	const BOARD_LABELS = [
		[after({ nightIndex: 20 }), "The jar's candies on night 10, doubling each night. Choose the night with the Night slider."],
		[after({ preset: 'tenfold', nightIndex: 6 }), "The jar's candies on night 3, growing tenfold each night. Choose the night with the Night slider."],
		[after({ preset: 'base-e', nightIndex: 15 }), "The jar's candies on night 7.5, growing by e each night. Choose the night with the Night slider."],
		[after({ stage: 'backward' }), 'Backward: the doublings for 1,000 candies. Choose the target with the Target candies slider.'],
		[after({ stage: 'backward', preset: 'tenfold', targetIndex: 0 }), 'Backward: the tenfolds for 1 candy. Choose the target with the Target candies slider.'],
		[after({ stage: 'backward', preset: 'base-e', targetIndex: 4 }), 'Backward: the log for 100 candies. Choose the target with the Target candies slider.'],
		[after({ stage: 'log-scale', nightIndex: 20 }), 'The jar on a log scale, night 10. Choose the night with the Night slider.'],
	];
	for (const [state, visible] of BOARD_LABELS) assert.deepEqual(jarSay.boardLabel(state), pair(visible), visible);

	// ---- Backward: all 18 strings, visible and spoken ----
	const BACKWARD = {
		doubling: [
			pair('1 candy: log₂ 1 = 0 doublings exactly.', '1 candy: log base 2 of 1 equals 0 doublings exactly.'),
			pair('2 candies: log₂ 2 = 1 doubling exactly.', '2 candies: log base 2 of 2 equals 1 doubling exactly.'),
			pair('8 candies: log₂ 8 = 3 doublings exactly.', '8 candies: log base 2 of 8 equals 3 doublings exactly.'),
			pair('64 candies: log₂ 64 = 6 doublings exactly.', '64 candies: log base 2 of 64 equals 6 doublings exactly.'),
			pair('100 candies: log₂ 100 ≈ 6.6439 doublings.', '100 candies: log base 2 of 100 is about 6.6439 doublings.'),
			pair('1,000 candies: log₂ 1,000 ≈ 9.9658 doublings.', '1,000 candies: log base 2 of 1,000 is about 9.9658 doublings.'),
		],
		tenfold: [
			pair('1 candy: log₁₀ 1 = 0 tenfolds exactly.', '1 candy: log base 10 of 1 equals 0 tenfolds exactly.'),
			pair('2 candies: log₁₀ 2 ≈ 0.3010 tenfolds.', '2 candies: log base 10 of 2 is about 0.3010 tenfolds.'),
			pair('8 candies: log₁₀ 8 ≈ 0.9031 tenfolds.', '8 candies: log base 10 of 8 is about 0.9031 tenfolds.'),
			pair('64 candies: log₁₀ 64 ≈ 1.8062 tenfolds.', '64 candies: log base 10 of 64 is about 1.8062 tenfolds.'),
			pair('100 candies: log₁₀ 100 = 2 tenfolds exactly.', '100 candies: log base 10 of 100 equals 2 tenfolds exactly.'),
			pair('1,000 candies: log₁₀ 1,000 = 3 tenfolds exactly.', '1,000 candies: log base 10 of 1,000 equals 3 tenfolds exactly.'),
		],
		'base-e': [
			pair('1 candy: log 1 = 0 exactly.', '1 candy: log 1 equals 0 exactly.'),
			pair('2 candies: log 2 ≈ 0.6931.', '2 candies: log 2 is about 0.6931.'),
			pair('8 candies: log 8 ≈ 2.0794.', '8 candies: log 8 is about 2.0794.'),
			pair('64 candies: log 64 ≈ 4.1589.', '64 candies: log 64 is about 4.1589.'),
			pair('100 candies: log 100 ≈ 4.6052.', '100 candies: log 100 is about 4.6052.'),
			pair('1,000 candies: log 1,000 ≈ 6.9078.', '1,000 candies: log 1,000 is about 6.9078.'),
		],
	};
	for (const [preset, lines] of Object.entries(BACKWARD)) {
		TARGETS.forEach((_, targetIndex) => assert.deepEqual(jarSay.readoutLines(after({ preset, stage: 'backward', targetIndex })), [lines[targetIndex]], `${preset} Backward at ${TARGETS[targetIndex]}`));
	}

	// ---- Log scale: one gridline per night, number words one to twelve ----
	const WORDS = ['one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve'];
	const OPENING = 'On a log scale each night climbs one gridline: ';
	const logLine = (preset, n) => jarSay.readoutLines(after({ preset, stage: 'log-scale', nightIndex: night(n) }));
	assert.deepEqual(logLine('doubling', 10), [pair(`${OPENING}night 10 is 1,024, ten doublings above 1.`)]);
	assert.deepEqual(logLine('tenfold', 3), [pair(`${OPENING}night 3 is 1,000, three tenfolds above 1.`)]);
	assert.deepEqual(logLine('doubling', 0), [pair(`${OPENING}night 0 is 1, on the night axis.`)]);
	assert.deepEqual(logLine('tenfold', 0), [pair(`${OPENING}night 0 is 1, on the night axis.`)]);
	assert.deepEqual(logLine('doubling', 9.5), [pair(`${OPENING}night 9.5 is ≈ 724.0773, halfway between the gridlines for 512 and 1,024.`, `${OPENING}night 9.5 is about 724.0773, halfway between the gridlines for 512 and 1,024.`)]);
	assert.deepEqual(logLine('tenfold', 2.5), [pair(`${OPENING}night 2.5 is ≈ 316.2278, halfway between the gridlines for 100 and 1,000.`, `${OPENING}night 2.5 is about 316.2278, halfway between the gridlines for 100 and 1,000.`)]);
	assert.deepEqual(logLine('doubling', 1), [pair(`${OPENING}night 1 is 2, one doubling above 1.`)]);
	assert.deepEqual(logLine('tenfold', 1), [pair(`${OPENING}night 1 is 10, one tenfold above 1.`)]);
	for (let n = 1; n <= 12; n += 1) assert.ok(logLine('doubling', n)[0].visible.endsWith(`is ${groupWhole(2 ** n)}, ${WORDS[n - 1]} ${n === 1 ? 'doubling' : 'doublings'} above 1.`), `Log scale night ${n}`);
	for (let n = 1; n <= 3; n += 1) assert.ok(logLine('tenfold', n)[0].visible.endsWith(`is ${groupWhole(10 ** n)}, ${WORDS[n - 1]} ${n === 1 ? 'tenfold' : 'tenfolds'} above 1.`), `Log scale tenfold night ${n}`);
	assert.throws(() => jarSay.logScaleLine(after({ preset: 'base-e', stage: 'log-scale' })), { message: 'FunctionCurveJar: Log scale is not drawn on "base-e"' });

	// ---- Base e: Log scale is never shown; leaving it for Base e moves to Jar with a notice said once ----
	const NOTICE = pair('Showing Jar: the log scale is drawn for Doubling and Tenfold only.');
	{
		const onLog = after({ stage: 'log-scale', nightIndex: 15 });
		const moved = jarState.jarReducer(onLog, { type: 'preset', id: 'base-e' });
		assert.deepEqual([moved.preset, moved.stage, moved.nightIndex, moved.notice], ['base-e', 'jar', 14, 'log-scale-base-e']);
		assert.deepEqual(jarSay.noticeLine(moved), NOTICE);
		assert.equal(jarSay.announcementFor(moved, { type: 'preset', id: 'base-e' }), `${NOTICE.spoken} Night 7: about 1,096.6332 candies.`, 'the notice comes first, then the readout');
		const next = jarState.jarReducer(moved, { type: 'table', open: true });
		assert.equal(next.notice, null, 'the next action clears the notice');
		assert.equal(jarSay.noticeLine(next), null);
		const ignored = jarState.jarReducer(moved, { type: 'stage', stage: 'log-scale' });
		assert.deepEqual([ignored.stage, ignored.notice], ['jar', null], 'Log scale is refused on Base e, and the refusal clears the notice too');
		const baseE = after({ preset: 'base-e' });
		assert.equal(jarState.jarReducer(baseE, { type: 'stage', stage: 'log-scale' }), baseE, 'a refused stage returns the same object');
		assert.equal(jarState.jarReducer(after({ stage: 'jar' }), { type: 'preset', id: 'base-e' }).notice, null, 'no notice when Jar was already showing');
		const toBackward = jarState.jarReducer(after({ stage: 'backward', targetIndex: 2 }), { type: 'preset', id: 'base-e' });
		assert.deepEqual([toBackward.stage, toBackward.targetIndex, toBackward.notice], ['backward', 2, null], 'a preset keeps the stage and the target');
	}

	// ---- Slider value texts, the table, announcements ----
	assert.deepEqual(JAR_GUESS.nights.map((_, index) => jarSay.guessFormat(index)), JAR_GUESS.nights.map(String));
	assert.equal(jarSay.guessDescription(3), 'night 10');
	assert.equal(jarSay.nightFormat(start)(6), '6');
	assert.equal(jarSay.nightDescription(start)(6), 'night 6, 64 candies');
	assert.equal(jarSay.nightDescription(start)(0), 'night 0, 1 candy');
	assert.equal(jarSay.nightFormat(passed)(19), '9.5');
	assert.equal(jarSay.nightDescription(passed)(19), 'night 9.5, about 724.0773 candies');
	assert.deepEqual(TARGETS.map((_, index) => jarSay.targetFormat(index)), ['1', '2', '8', '64', '100', '1,000']);
	assert.deepEqual(TARGETS.map((_, index) => jarSay.targetDescription(index)), ['1 candy', '2 candies', '8 candies', '64 candies', '100 candies', '1,000 candies']);
	assert.equal(jarSay.announcementFor(run({ type: 'guess', index: 3 }), { type: 'guess', index: 3 }), 'First night with at least 1,000 candies: night 10.');
	assert.equal(jarSay.announcementFor(run({ type: 'night', index: 12 }), { type: 'night', index: 12 }), 'Night 6: 64 candies. 1,000 candies is far above the top of the board.');
	assert.equal(jarSay.announcementFor(start, { type: 'reset' }), STATUS.spoken);
	assert.equal(jarSay.alreadyShowingLine('tenfold'), 'Tenfold: 10 to the x is already showing.');
	{
		const cells = (table) => table.rows.map((row) => [row.header.visible, ...row.cells.map((cell) => cell.line.visible)]);
		const opening = jarSay.jarTable(start);
		assert.deepEqual(opening.caption, pair('Candies on each whole night, doubling'));
		assert.deepEqual(opening.columns, [pair('Night'), pair('Candies')]);
		assert.deepEqual(cells(opening), [['0', '1'], ['1', '2'], ['2', '4'], ['3', '8'], ['4', '16'], ['5', '32'], ['6', '64']]);
		assert.deepEqual(jarSay.tableFoldBody(start), pair('It lists the candies on each of the 7 whole nights.'));
		assert.equal(jarSay.announcementFor({ ...start, tableOpen: true }, { type: 'table', open: true }), 'Table shown under the switch. It lists the candies on each of the 7 whole nights.');
		assert.equal(cells(jarSay.jarTable(passed)).at(-1).join(' | '), '12 | 4,096');
		assert.equal(jarSay.jarTable(after({ preset: 'tenfold' })).caption.visible, 'Candies on each whole night, tenfold');
		const baseE = jarSay.jarTable(after({ preset: 'base-e' }));
		assert.equal(baseE.caption.visible, 'Candies on each whole night, base e');
		assert.deepEqual(cells(baseE).slice(0, 2), [['0', '1'], ['1', '≈ 2.7183']]);
		assert.deepEqual(jarSay.tableFoldBody(after({ preset: 'base-e' })), pair('It lists the candies on each of the 8 whole nights. Values with ≈ are rounded to 4 decimal places.', 'It lists the candies on each of the 8 whole nights. Values said with about are rounded to 4 decimal places.'));
		const back = jarSay.jarTable(after({ stage: 'backward' }));
		assert.deepEqual([back.caption, back.columns], [pair('Doublings to reach each target'), [pair('Candies'), pair('Doublings')]]);
		assert.deepEqual(cells(back), [['1', '0'], ['2', '1'], ['8', '3'], ['64', '6'], ['100', '≈ 6.6439'], ['1,000', '≈ 9.9658']]);
		assert.deepEqual(jarSay.tableFoldBody(after({ stage: 'backward' })), pair('It lists the doublings for each of the 6 targets. Values with ≈ are rounded to 4 decimal places.', 'It lists the doublings for each of the 6 targets. Values said with about are rounded to 4 decimal places.'));
		assert.deepEqual(jarSay.jarTable(after({ stage: 'backward', preset: 'tenfold' })).columns, [pair('Candies'), pair('Tenfolds')]);
		assert.deepEqual([jarSay.jarTable(after({ stage: 'backward', preset: 'base-e' })).caption, jarSay.tableFoldBody(after({ stage: 'backward', preset: 'base-e' }))], [pair('Log of each target'), pair('It lists the log of each of the 6 targets. Values with ≈ are rounded to 4 decimal places.', 'It lists the log of each of the 6 targets. Values said with about are rounded to 4 decimal places.')]);
		assert.equal(tableFold.TABLE_FOLD_LABEL, 'Table view');
	}

	// ---- Reducer contract ----
	{
		for (const action of [{ type: 'stage', stage: 'backward' }, { type: 'preset', id: 'tenfold' }, { type: 'target', index: 0 }, { type: 'night', index: 1 }, { type: 'night', index: 14 }]) {
			assert.equal(jarState.jarReducer(start, action), start, `${action.type} waits for Check`);
		}
		assert.equal(jarState.jarReducer(start, { type: 'night', index: 0 }), start, 'a no-op returns the same object');
		assert.throws(() => jarState.jarReducer(start, { type: 'night', index: 25 }), { message: 'FunctionCurveJar: night index 25 is outside 0 to 24' });
		assert.throws(() => jarState.jarReducer(start, { type: 'guess', index: 14 }), { message: 'FunctionCurveJar: guess index 14 is outside 0 to 13' });
		assert.throws(() => jarState.jarReducer(passed, { type: 'target', index: 6 }), { message: 'FunctionCurveJar: target index 6 is outside 0 to 5' });
		assert.throws(() => jarState.jarReducer(passed, { type: 'preset', id: 'hill' }), { message: 'FunctionCurveJar: no preset "hill"' });
		const tenfold = after({ preset: 'tenfold' });
		assert.equal(jarState.jarReducer(tenfold, { type: 'night', index: 8 }), tenfold, 'night 4 is past Tenfold');
		assert.equal(jarState.jarReducer(passed, { type: 'guess', index: 0 }), passed, 'the guess is fixed after Check');
		assert.equal(jarState.jarReducer(passed, { type: 'check' }), passed);
		const preset = jarState.jarReducer(after({ stage: 'log-scale', nightIndex: 3 }), { type: 'preset', id: 'tenfold' });
		assert.deepEqual([preset.preset, preset.stage, preset.nightIndex], ['tenfold', 'log-scale', 6], 'a preset puts the night on its pinned night');
		const sequences = [
			[{ type: 'night', index: 12 }, { type: 'guess', index: 5 }, { type: 'check' }, { type: 'table', open: true }],
			[...PASS_ACTIONS, { type: 'stage', stage: 'log-scale' }, { type: 'preset', id: 'base-e' }, { type: 'night', index: 3 }, { type: 'table', open: true }],
		];
		for (const actions of sequences) assert.deepEqual(jarState.jarReducer(run(...actions), { type: 'reset' }), start);
	}

	// ---- Every reachable state after Check, found by walking every action from the pass ----
	const actionsAfter = (state) => [
		...jarState.allowedNights({ ...state, preset: 'doubling' }).map((index) => ({ type: 'night', index })),
		...TARGETS.map((_, index) => ({ type: 'target', index })),
		...['jar', 'backward', 'log-scale'].map((stage) => ({ type: 'stage', stage })),
		...Object.keys(JAR_PRESETS).map((id) => ({ type: 'preset', id })),
		{ type: 'table', open: true },
		{ type: 'table', open: false },
		{ type: 'check' },
		{ type: 'show-answer' },
		{ type: 'guess', index: 0 },
	];
	const keyOf = (state) => JSON.stringify(state);
	const afterStates = [];
	{
		const seen = new Set();
		const queue = [passed, run({ type: 'check' }, { type: 'check' }, { type: 'show-answer' })];
		while (queue.length > 0) {
			const state = queue.pop();
			const key = keyOf(state);
			if (seen.has(key)) continue;
			seen.add(key);
			afterStates.push(state);
			for (const action of actionsAfter(state)) {
				const next = jarState.jarReducer(state, action);
				assert.ok(!(next.preset === 'base-e' && next.stage === 'log-scale'), 'no reachable state shows Log scale on Base e');
				// The notice fires exactly when Log scale is left for Base e.
				assert.equal(next.notice !== null, action.type === 'preset' && action.id === 'base-e' && state.stage === 'log-scale', `the notice after ${JSON.stringify(action)}`);
				queue.push(next);
			}
		}
	}
	// Stage × night × target (the target and night are kept across stages): Doubling 3 × 25 × 6, Tenfold 3 × 8 × 6, Base e
	// 2 × 16 × 6 = 786; × table × passed or shown = 3,144; plus Base e's notice state (night 7, any target) × 2 × 2 = 24.
	assert.equal(afterStates.length, (3 * 25 * 6 + 3 * 8 * 6 + 2 * 16 * 6) * 2 * 2 + 6 * 2 * 2, 'every state after Check');
	assert.ok(afterStates.some((state) => state.notice !== null) && afterStates.some((state) => state.answerShown));
	const linesOf = (state) => {
		const table = jarSay.jarTable(state);
		checkWeek3TableCells('doubling-jar', table);
		return [jarSay.statusLine(state), jarSay.boardLabel(state), ...jarSay.readoutLines(state), jarSay.noticeLine(state), jarSay.feedbackLine(state), table.caption, ...table.columns, jarSay.tableFoldBody(state), ...table.rows.flatMap((row) => [row.header, ...row.cells.map((cell) => cell.line)])].filter(Boolean);
	};
	const sliderTexts = (state) => [
		...jarState.allowedNights(state).flatMap((_, position) => [jarSay.nightFormat(state)(position), jarSay.nightDescription(state)(position)]),
		...(jarState.jarCovered(state) ? [] : TARGETS.flatMap((_, position) => [jarSay.targetFormat(position), jarSay.targetDescription(position)])),
	];
	const spokenOf = [PASS.spoken, SHOWN.spoken, NOTICE.spoken, ...Object.values(JAR_PRESETS).map((preset) => preset.label.spoken)];
	for (const state of afterStates) {
		spokenOf.push(...linesOf(state).map((entry) => entry.spoken));
		spokenOf.push(...sliderTexts(state).filter((_, index) => index % 2 === 1));
		for (const action of actionsAfter(state)) {
			const said = jarSay.announcementFor(state, action);
			if (said) spokenOf.push(said);
		}
	}
	for (const said of spokenOf) {
		assert.ok(!/[≈÷×·²ˣ₂₁₀¾σ]|\d\/\d/.test(said), `a spoken line holds a symbol: "${said}"`);
		assert.ok(!said.includes('('), `a spoken line holds a bracket: "${said}"`);
		week3SpokenLines.push({ setupId: 'doubling-jar', line: said });
	}

	// ---- Spoilers before Check: 588 states ----
	// 7 nights × 14 guesses × the table folded or open × 0, 1 or 2 misses. Nothing says log, doublings, 9.9658, ≈,
	// Backward, Log scale, 512, 1,024, 10ˣ or eˣ, except the guess slider's own value text and the miss verdicts, which
	// follow the reader's commit (a miss at night 9 says 512); those never say log.
	const beforeStates = [];
	const missStates = [];
	{
		const BANS = [/log/i, /doublings/, /9\.9658/, /≈/, /Backward/, /Log scale/, /512/, /1,024/, /10ˣ/, /eˣ/];
		for (const nightIndex of jarSetups.PRE_CHECK_NIGHT_INDICES) {
			for (let guessIndex = 0; guessIndex < JAR_GUESS.nights.length; guessIndex += 1) {
				for (const tableOpen of [false, true]) {
					for (const misses of [0, 1, 2]) {
						// The misses guess night 7 then 8, which are wrong, before the reader moves to this guess.
						const missActions = Array.from({ length: misses }, (_, miss) => [{ type: 'guess', index: miss }, { type: 'check' }]).flat();
						const state = run(...missActions, { type: 'night', index: nightIndex }, { type: 'guess', index: guessIndex }, { type: 'table', open: tableOpen });
						const where = `night ${nightIndex / 2} guess ${JAR_GUESS.nights[guessIndex]} table=${tableOpen} misses=${misses}`;
						assert.deepEqual([state.checked, state.failedChecks, state.stage, state.preset, state.targetIndex], [false, misses, 'jar', 'doubling', 5], where);
						assert.deepEqual(jarSay.controlsFor(state), ['night', 'guess', 'check', 'table'], `no stages, presets or Target before Check: ${where}`);
						assert.deepEqual(jarSay.presetsFor(state), [], where);
						const texts = linesOf(state).flatMap((entry) => [entry.visible, entry.spoken]);
						texts.push(JAR_LABELS.night, JAR_LABELS.guess, JAR_LABELS.check, tableFold.TABLE_FOLD_LABEL, ...sliderTexts(state));
						texts.push(...jarMarks.jarDrawing(state).marks.flatMap((mark) => (mark.label ? [mark.label.text] : [])));
						const actions = [{ type: 'night', index: nightIndex }, { type: 'table', open: true }, { type: 'table', open: false }, { type: 'reset' }, { type: 'guess', index: guessIndex }];
						for (const action of actions) {
							const said = jarSay.announcementFor(state, action);
							if (said) texts.push(said);
						}
						for (const said of texts) for (const ban of BANS) assert.ok(!ban.test(said), `doubling-jar before Check says ${ban}: ${where}: "${said}"`);
						// The miss verdict after a wrong Check from here is exempt, but never says log.
						const checked = jarState.jarReducer(state, { type: 'check' });
						if (!checked.checked) {
							const verdict = jarSay.feedbackLine(checked);
							for (const said of [verdict.visible, verdict.spoken, jarSay.announcementFor(checked, { type: 'check' })]) assert.ok(!/log/i.test(said), `a miss says log: ${where}`);
							missStates.push(checked);
						}
						beforeStates.push(state);
					}
				}
			}
		}
		assert.equal(beforeStates.length, 588);
	}

	// ---- One ochre element, the point; reading lines muted and dotted; the curve ink ----
	const reachable = [...beforeStates, ...missStates, ...afterStates];
	const stateName = (state) => `${state.checked ? state.preset : 'before Check'} ${state.stage} night ${state.nightIndex / 2} target ${TARGETS[state.targetIndex]}`;
	for (const state of reachable) {
		const where = stateName(state);
		const drawing = jarMarks.jarDrawing(state);
		const ochre = drawing.marks.filter((mark) => mark.color === 'ochre');
		assert.deepEqual(ochre.map((mark) => [mark.kind, mark.movable]), [['point', false]], `the point is the one ochre element, a filled dot: ${where}`);
		const lines = drawing.marks.filter((mark) => mark.kind === 'reading-line');
		// A reading line with no length is left out: at night 0 on a log scale the point sits where the axes cross.
		const axisX = fcPlane.yAxisX(drawing.plane.view);
		assert.equal(lines.length, Number(ochre[0].at[1] !== 0) + Number(ochre[0].at[0] !== axisX), `a reading line to each axis the point is off: ${where}`);
		assert.ok(lines.every((mark) => mark.color === 'muted' && mark.lineStyle === 'dotted' && (mark.from === ochre[0].at)), `reading lines run from the point, muted and dotted: ${where}`);
		assert.ok(lines.every((mark) => mark.to[1] === 0 || mark.to[0] === fcPlane.yAxisX(drawing.plane.view)), `reading lines end on an axis: ${where}`);
		const curves = drawing.marks.filter((mark) => mark.kind === 'float-curve');
		const backward = state.checked && state.stage === 'backward';
		const preset = JAR_PRESETS[state.preset];
		assert.deepEqual(curves.map((mark) => [mark.curve, mark.color]), [[backward ? preset.backCurve : preset.curve, 'ink']], where);
		assert.equal(drawing.plane, jarMarks.jarPlaneOf(state), where);
		const point = ochre[0];
		const labeled = !(backward && jarSetups.UNLABELED_TARGETS.includes(TARGETS[state.targetIndex]));
		assert.equal(point.label !== undefined, labeled, `Backward's targets 1, 2 and 8 have no point label: ${where}`);
		const gridlines = drawing.marks.filter((mark) => mark.kind === 'gridline-label');
		assert.deepEqual(gridlines.map((mark) => mark.y), drawing.plane.yScale.kind === 'log' ? drawing.plane.yScale.labeled : [], where);
		if (drawing.plane.yScale.kind === 'log') assert.ok(Math.abs(point.at[1] - state.nightIndex / 2) < 1e-12, `on a log scale the night's point sits at its night: ${where}`);
	}

	// ---- Labels and axis numbers (rulings 15-18, 25): every reachable state at 270, 325 and 400px and scales 1, 1.25, 1.5 ----
	{
		const SIZES = [270, 325, 400];
		const SCALES = [1, 1.25, 1.5];
		// L's pinned states keep every label at every size.
		const PINNED = [
			{ ...start, nightIndex: 12 },
			after({ nightIndex: 20 }),
			...Object.keys(JAR_PRESETS).map((preset) => after({ preset, stage: 'backward' })),
			after({ stage: 'log-scale', nightIndex: 20 }),
		];
		const pinnedKeys = new Set(PINNED.map(keyOf));
		const distinct = new Map();
		for (const state of reachable) distinct.set(JSON.stringify(jarMarks.jarDrawing(state)), state);
		for (const state of PINNED) distinct.set(`pinned ${keyOf(state)}`, state);
		for (const state of distinct.values()) {
			const drawing = jarMarks.jarDrawing(state);
			const pinned = pinnedKeys.has(keyOf(state));
			const labeled = drawing.marks.filter((mark) => mark.label || mark.kind === 'gridline-label');
			const readouts = jarSay.readoutLines(state).map((entry) => entry.visible).join(' ');
			const { x, y } = fcModel.viewNumbers(drawing.plane.view);
			for (const size of SIZES) {
				const base = fcLayout.layoutLabels(drawing, size);
				for (const scale of SCALES) {
					const layoutSize = layoutPlaneSize(size * scale, scale);
					const placed = fcLayout.layoutLabels(drawing, layoutSize);
					const where = `${stateName(state)} on a ${size}px plane at scale ${scale}`;
					assert.deepEqual(placed, base, `labels lie the same at every scale: ${where}`);
					for (const label of placed) {
						assert.deepEqual(label.collisions, [], `"${label.text}" is clear: ${where}`);
						const marginX = (fcModel.LABEL_EDGE_MARGIN * (x[1] - x[0])) / size - 1e-9;
						const marginY = (fcModel.LABEL_EDGE_MARGIN * (y[1] - y[0])) / size - 1e-9;
						assert.ok(label.box.left >= x[0] + marginX && label.box.right <= x[1] - marginX && label.box.bottom >= y[0] + marginY && label.box.top <= y[1] - marginY, `"${label.text}" stays on the plane: ${where}`);
					}
					const point = drawing.marks.find((mark) => mark.kind === 'point');
					const dropped = labeled.length - placed.length;
					assert.ok(dropped === 0 || (dropped === 1 && point.label && !placed.some((label) => label.text === point.label.text)), `only the point's label may give way: ${where}`);
					if (dropped > 0) {
						// Rulings 16-17: the point's label gives way only where the readout states its value, never in a pinned state.
						assert.ok(!pinned, `a pinned state keeps every label: ${where}`);
						assert.ok(drawing.optionalLabel(point), where);
						// Both coordinates: the night or target, and the count or log.
						const [across, up] = point.label.text.slice(1, -1).split(', ');
						assert.ok(readouts.includes(` ${across}`) && readouts.includes(up), `the dropped "${point.label.text}" is in the readout: ${where}`);
					}
					assert.deepEqual(fcLayout.numberedValuesFor(drawing, layoutSize), fcLayout.numberedValuesFor(drawing, size), `axis numbers at every scale: ${where}`);
				}
				// Ruling 25: the curve and the reading lines strike no axis number; only the point's dot may cover one.
				const dotOnly = { ...drawing, marks: drawing.marks.filter((mark) => mark.kind !== 'reading-line' && mark.kind !== 'float-curve') };
				assert.deepEqual(fcLayout.numberedValuesFor(drawing, size), fcLayout.numberedValuesFor(dotOnly, size), `the curve and reading lines leave every number: ${stateName(state)} at ${size}px`);
			}
		}
		// The numbers each pinned state leaves out, at every size and scale: none. The goal 1,000 stays numbered on Jar
		// (y) and on Backward (x), and the answer night 10 on Jar and Log scale.
		for (const state of PINNED) {
			const drawing = jarMarks.jarDrawing(state);
			const grid = fcLayout.gridNumbers(drawing.plane);
			const numbers = drawing.plane.yScale.kind === 'log' ? { x: grid.x, y: [] } : grid;
			for (const size of SIZES) {
				for (const scale of SCALES) {
					const numbered = fcLayout.numberedValuesFor(drawing, layoutPlaneSize(size * scale, scale));
					const where = `${stateName(state)} on a ${size}px plane at scale ${scale}`;
					assert.deepEqual({ x: numbers.x.filter((value) => !numbered.x.includes(value)), y: numbers.y.filter((value) => !numbered.y.includes(value)) }, { x: [], y: [] }, `the numbers left out: ${where}`);
				}
			}
		}
		/** True when the state's plane numbers this value on this axis at every size. */
		const keeps = (state, axis, value) => SIZES.every((size) => fcLayout.numberedValuesFor(jarMarks.jarDrawing(state), size)[axis].includes(value));
		assert.ok(keeps(after({ nightIndex: 20 }), 'y', 1000) && keeps(after({ nightIndex: 20 }), 'x', 10), 'Jar at night 10 numbers the goal 1,000 and the answer 10');
		for (const preset of Object.keys(JAR_PRESETS)) assert.ok(keeps(after({ preset, stage: 'backward' }), 'x', 1000), `Backward at 1,000 numbers 1,000: ${preset}`);
		assert.ok(keeps(after({ stage: 'log-scale', nightIndex: 20 }), 'x', 10), 'Log scale at night 10 numbers the answer 10');
		// Every axis number each plane can draw fits it with the 4px margin.
		const planes = [jarSetups.PRE_CHECK_PLANE, ...Object.values(JAR_PRESETS).flatMap((preset) => [preset.jarPlane, preset.backwardPlane, ...(preset.logPlane ? [preset.logPlane] : [])])];
		for (const plane of planes) {
			const grid = fcLayout.gridNumbers(plane);
			const numbers = plane.yScale.kind === 'log' ? { x: grid.x, y: [] } : grid;
			const { x, y } = fcModel.viewNumbers(plane.view);
			for (const size of SIZES) {
				const marginX = (fcModel.LABEL_EDGE_MARGIN * (x[1] - x[0])) / size;
				const marginY = (fcModel.LABEL_EDGE_MARGIN * (y[1] - y[0])) / size;
				for (const { name, box } of fcLayout.axisNumberBoxes(plane, size, numbers)) {
					assert.ok(box.left >= x[0] + marginX && box.right <= x[1] - marginX && box.bottom >= y[0] + marginY && box.top <= y[1] - marginY, `the ${name} fits the view [${x}] × [${y}] on a ${size}px plane`);
				}
			}
		}
		// Grouped axis numbers: the jar's thousands read as the readouts write them.
		assert.deepEqual(fcLayout.gridNumbers(JAR_PRESETS.doubling.jarPlane).y.map(fcModel.axisNumber), ['1,000', '2,000', '3,000', '4,000']);
	}

	// ---- Accessible names (ruling 11, R9) ----
	for (const preset of Object.values(JAR_PRESETS)) {
		const words = nameTokens(preset.label.spoken);
		let from = 0;
		for (const token of nameTokens(preset.label.visible)) {
			const found = words.indexOf(token, from);
			assert.ok(found >= 0, `the accessible name "${preset.label.spoken}" holds "${token}" in order`);
			from = found + 1;
		}
	}
	assert.ok(!Object.values(JAR_LABELS).some((label) => typeof label === 'string' && label.includes('=')), 'no control name holds "=", so none needs a spokenLabel');

	// ---- Registry, island, lab and file scans ----
	{
		const { NOTATION } = await import('../src/data/notation.mjs');
		for (const key of ['exponential-function', 'log-base', 'euler-number']) assert.ok(NOTATION.some((entry) => entry.key === key), `the ${key} notation key exists`);
		const island = readText('src/components/react/FunctionCurveJar.tsx');
		assert.ok(island.includes('assertSetupFamily("FunctionCurveJar", "jar", setup);'), 'the island checks its family first');
		assert.ok(island.includes('useGuidedBoard('), 'the island uses the shared hook (ruling 20)');
		assert.ok(island.includes('controlsFor(state)'), 'the island draws only the controls controlsFor lists');
		assert.ok(island.includes('<CurveTables table={jarTable(state)} />'), 'the table is the one child of the fold');
		const swept = new RegExp(['pro', 'mpt|swe', 'et'].join(''), 'i');
		const files = [...readdirSync('src/components/react/functionCurveJar').map((file) => `src/components/react/functionCurveJar/${file}`), 'src/components/react/FunctionCurveJar.tsx'];
		assert.deepEqual(files.slice(0, -1).map((file) => file.split('/').at(-1)).sort(), ['jarDescribe.ts', 'jarMarks.ts', 'jarSetups.ts', 'jarState.ts']);
		for (const file of files) {
			const source = readText(file);
			for (const token of ['plotColors.mu', 'plotColors.sigma', '--ms-mu', '--ms-sigma', '<LaTeX', 'σ(', 'sigma(', '—', 'Line.Segment', 'Theme.', 'toFixed(', 'formatNumber(', 'decimalText(']) {
				assert.ok(!source.includes(token), `${file} holds ${token}`);
			}
			assert.ok(!/#[0-9a-fA-F]{3,8}\b/.test(source), `${file} holds a hex color`);
			assert.ok(!swept.test(source), `${file} holds a word the week-2 scans ban`);
		}
		const lab = readText('src/content/docs/lab/function-curve.mdx');
		assert.ok(lab.includes('## doubling-jar') && lab.includes('<FunctionCurveJar client:visible setup="doubling-jar" />'), 'the lab page has the doubling-jar section');
	}
}

// ---- FunctionCurve week 3: where table cells wrap (decision 0026) ----
// Every week-3 table cell the seven sweeps above built went through checkWeek3TableCells. Here: each setup sent cells,
// the families with long cells marked some, and the derivatives board's ruler tables mark none, so their markup stays.
{
	const WEEK3_SETUPS = ['exp-slope', 'activation-slopes', 'chain-of-rulers', 'strips-to-area', 'area-so-far', 'stack-layers', 'doubling-jar'];
	assert.deepEqual([...week3TableCells.keys()].sort(), [...WEEK3_SETUPS].sort(), 'every week-3 setup, and only those, sent its table cells');
	for (const id of WEEK3_SETUPS) assert.ok(week3TableCells.get(id).cells > 0, `${id} sent table cells`);
	for (const id of ['exp-slope', 'activation-slopes', 'chain-of-rulers', 'strips-to-area', 'area-so-far']) assert.ok(week3TableCells.get(id).wrapping > 0, `${id} has a wrapping cell`);
	for (const id of ['stack-layers', 'doubling-jar']) assert.equal(week3TableCells.get(id).wrapping, 0, `${id} has no cell long enough to wrap`);
	// Each wrapping cell takes at most one break of each kind: two pieces, or three for "p/q ≈ d above".
	for (const [id, { pieceCounts }] of week3TableCells) for (const count of pieceCounts) assert.ok(count === 2 || count === 3, `${id}: a wrapping cell of ${count} pieces`);

	// The derivatives board: every week-2 state's ruler table holds bare { line } cells, never a wraps key.
	const { week2States } = await import('./fixtures/make-function-curve-week2.mjs');
	const fcSay = await import('../src/components/react/functionCurve/describe.ts');
	let week2Cells = 0;
	const { drawing, covered } = week2States();
	for (const state of [...drawing, ...covered]) {
		for (const row of fcSay.rulerTable(state).rows) {
			for (const cell of row.cells) {
				assert.deepEqual(Object.keys(cell), ['line'], `a week-2 table cell is { line }: ${state.setupId} "${cell.line.visible}"`);
				week2Cells += 1;
			}
		}
	}
	assert.ok(week2Cells > 1000, `checked ${week2Cells} week-2 table cells`);

	// CurveTables renders a wrapping cell's pieces through SpokenText's markup slot; SpokenText without it is unchanged.
	const tables = readText('src/components/react/functionCurve/CurveTables.tsx');
	assert.ok(tables.includes('<span className="ms-fncurve-piece">{piece}</span>') && tables.includes('wrapPieces(visible)'), 'a wrapping cell shows its pieces');
	assert.ok(tables.includes('<SpokenText line={cell.line} shown={<WrapPieces visible={cell.line.visible} />} />'), 'its spoken twin is the cell line, said in one run');
	assert.ok(tables.includes('<td className="ms-fncurve-wrap">') && tables.includes('if (!cell.wraps) {'), 'only a wrapping cell takes the class');
	const spokenText = readText('src/components/react/guided/SpokenText.tsx');
	assert.ok(spokenText.includes('if (shown === undefined && line.visible === line.spoken) return <>{line.visible}</>;'), 'SpokenText without shown is plain text when the two agree');
	assert.ok(spokenText.includes('<span aria-hidden="true">{shown === undefined ? line.visible : shown}</span>'), 'SpokenText without shown shows visible, as before');
	// The piece rule keeps each piece on one line, holds no px, and follows the wrap rule.
	const css = readText('src/styles/components.css');
	assert.ok(/\n\.ms-fncurve-piece \{\s*white-space: nowrap;\s*\}/.test(css), 'a piece never breaks inside');
	assert.equal(css.replace(/\/\*[\s\S]*?\*\//g, '').match(/\.ms-fncurve-piece\b/g).length, 1, 'one rule styles the piece class');
	assert.ok(css.indexOf('\n.ms-fncurve-piece') > css.indexOf('\ntd.ms-fncurve-wrap'), 'the piece rule follows the wrap rule');
}

// ---- FunctionCurve week 3: shared helpers (decision 0026) ----
// The helpers the week-3 files share: the printable-position test, pointOffView beside offBoard, one optional-label
// rule, the numbered values layoutLabels can be handed, the whole-number domain edge, and the checked layers preset id.
{
	const F = fraction;
	const fcNumbers = await import('../src/components/react/functionCurve/numbers.ts');
	const fcModel = await import('../src/components/react/functionCurve/model.ts');
	const fcSetups = await import('../src/components/react/functionCurve/setups.ts');
	const fcState = await import('../src/components/react/functionCurve/state.ts');
	const fcMarks = await import('../src/components/react/functionCurve/marks.ts');
	const fcLayout = await import('../src/components/react/functionCurve/labelLayout.ts');
	const rulerText = await import('../src/components/react/functionCurve/rulerText.ts');
	const { FLOAT_CATALOG, validateFloatFunction } = await import('../src/components/react/functionCurve/floatCurves.ts');
	const { targetPresetId } = await import('../src/components/react/functionCurve/layersSetups.ts');

	// A position prints when it terminates within 9 places or its denominator is at most 12; positionLine still
	// reduces first and keeps its own message.
	for (const value of [F(1, 8), F(4, 3), F(1, 12), F(-7, 12), F(3, 1)]) assert.ok(fcNumbers.isPrintablePosition(value), formatFraction(value));
	for (const value of [F(1, 13), F(-5, 14)]) assert.ok(!fcNumbers.isPrintablePosition(value), formatFraction(value));
	assert.equal(fcNumbers.positionLine(F(8, 6)).visible, '4/3');
	assert.throws(() => fcNumbers.positionLine(F(2, 26)), (error) => error.message === 'numbers.positionLine: 1/13 is a position with no exact decimal and a denominator over 12');

	// pointOffView lives beside offBoard; setups.ts hands out the same function.
	assert.equal(fcSetups.pointOffView, fcModel.pointOffView);
	const view = { x: [F(0, 1), F(2, 1)], y: [F(0, 1), F(1, 1)] };
	assert.equal(fcModel.pointOffView(view, F(2, 1), fcNumbers.exactNumber(F(1, 1))), false, 'a point on the edge is on the board');
	assert.equal(fcModel.pointOffView(view, F(1, 1), fcNumbers.floatNumber(1.5)), true);
	assert.equal(fcModel.pointOffView(view, F(5, 2), fcNumbers.floatNumber(0.5)), true);

	// One optional-label rule: the labels that repeat a readout, and the point's except on the slide.
	const mark = (kind) => ({ kind, at: [0, 0], color: 'ink', lineStyle: 'solid', weight: 1 });
	for (const kind of ['tangent', 'rise-leg', 'run-leg', 'corner-line', 'point']) assert.ok(fcMarks.optionalLabel(mark(kind)), kind);
	assert.equal(fcMarks.optionalLabel(mark('point'), true), false, '"you" on the slide is never left out');
	for (const kind of ['axis-name', 'ruler-end', 'target-dot', 'gridline-label']) assert.equal(fcMarks.optionalLabel(mark(kind)), false, kind);
	assert.equal('OPTIONAL_RULER_LABELS' in fcMarks, false, 'the rule has one home');

	// layoutLabels takes the numbered values a caller already has, and places the same labels as working them out.
	for (const patch of [{}, { preset: 'log', xIndex: 4 }, { checked: true, preset: 'base-3', xIndex: 2, stage: 'tangent' }]) {
		const drawing = fcMarks.rulerDrawing({ ...fcState.initialState('exp-slope'), ...patch });
		for (const size of [270, 325, 400]) {
			assert.deepEqual(fcLayout.layoutLabels(drawing, size, fcLayout.numberedValuesFor(drawing, size)), fcLayout.layoutLabels(drawing, size), `${JSON.stringify(patch)} ${size}px`);
		}
	}

	// A float curve's domain edge is a whole number, which domainEdge writes as a Fraction over 1.
	assert.deepEqual(rulerText.domainEdge({ ...fcState.initialState('exp-slope'), preset: 'log', xIndex: 4 }), F(0, 1));
	validateFloatFunction(FLOAT_CATALOG.log, [F(1, 1)]);
	assert.throws(
		() => validateFloatFunction({ ...FLOAT_CATALOG.log, domain: { above: 0.5 } }, [F(1, 1)]),
		(error) => error.message === "floatCurves: log's domain edge 0.5 is not a whole number",
	);

	// A preset button's id comes back checked: a known id as itself, anything else throws.
	for (const id of ['tent', 'plateau', 'ramp']) assert.equal(targetPresetId(id), id);
	for (const id of ['cliff', 'toString', '']) assert.throws(() => targetPresetId(id), (error) => error.message === `FunctionCurve setup "stack-layers": no preset "${id}"`);
}

// ---- FunctionCurve week 3: domain errors, drawing and validation (decision 0026) ----
// Off its domain every float logarithm throws one domain error, from its exact slope too.
{
	const F = fraction;
	const { FLOAT_CATALOG, validateFloatFunction } = await import('../src/components/react/functionCurve/floatCurves.ts');

	// log2 and log10 have no exact slope anywhere, and no slope at all off x > 0.
	assert.throws(() => FLOAT_CATALOG.log2.exactSlope(F(0, 1)), (error) => error.message === 'floatCurves: log2 has no value at x = 0');
	assert.throws(() => FLOAT_CATALOG.log10.exactSlope(F(-1, 2)), (error) => error.message === 'floatCurves: log10 has no value at x = -0.5');
	assert.equal(FLOAT_CATALOG.log2.exactSlope(F(2, 1)), null);
	assert.equal(FLOAT_CATALOG.log10.exactSlope(F(10, 1)), null);
	// The domain message is spelled once, in domainError; validateFloatFunction throws that error too.
	const floatSource = readText('src/components/react/functionCurve/floatCurves.ts');
	assert.equal(floatSource.split('has no value at x = ').length - 1, 1, 'floatCurves spells the domain message once');
	for (const [id, x] of [['log2', F(0, 1)], ['log10', F(-1, 2)], ['log', F(0, 1)]]) {
		const messageOf = (throwing) => {
			try {
				throwing();
			} catch (error) {
				return error.message;
			}
			assert.fail(`floatCurves: ${id} at x = ${toNumber(x)} should throw`);
		};
		assert.equal(messageOf(() => validateFloatFunction(FLOAT_CATALOG[id], [x])), messageOf(() => FLOAT_CATALOG[id].exactSlope(x)), `${id}: validateFloatFunction and exactSlope throw the same domain error`);
	}
}

// The forced-colors hatch draws each line down the middle of its tile, so the tile's edge clips none of its stroke.
{
	const curvePlane = readText('src/components/react/functionCurve/CurvePlane.tsx');
	assert.ok(curvePlane.includes('<line x1={spacing / 2} y1={0} x2={spacing / 2} y2={spacing} className="ms-fncurve-hatch-line" />'), 'the hatch line is centered in its tile');
}

// validateSetup checks a value table's rows: some, on the half-index grid, strictly increasing, at most twelve (the
// caption's count words), and each one a point every preset can reach on its curve. The domain check runs before the
// presets' own, which would otherwise report the reachable point first.
{
	const fcSetups = await import('../src/components/react/functionCurve/setups.ts');
	const { SETUPS, validateSetup, rulerPresetOf } = fcSetups;
	assert.equal(fcSetups.MAX_TABLE_ROWS, 12);
	validateSetup(SETUPS['activation-slopes']);
	const withRows = (id, tableValueRows, grids) => () => validateSetup({ ...SETUPS[id], tableValueRows }, grids);
	const why = (id, text) => (error) => error.message === `FunctionCurve setup "${id}": ${text}`;
	assert.throws(withRows('activation-slopes', []), why('activation-slopes', 'the value table has no rows'));
	assert.throws(withRows('activation-slopes', [0, 1.5]), why('activation-slopes', 'the value table row 1.5 is not a whole half-index'));
	assert.throws(withRows('activation-slopes', [0, 2, 2]), why('activation-slopes', 'the value table rows are not strictly increasing at x = 1'));
	assert.throws(withRows('activation-slopes', [4, 2]), why('activation-slopes', 'the value table rows are not strictly increasing at x = 1'));
	assert.throws(withRows('activation-slopes', [-8, 10]), why('activation-slopes', `the value table row x = 5 is outside preset "sigmoid"'s range`));
	assert.throws(withRows('activation-slopes', Array.from({ length: 13 }, (_, index) => index - 6)), why('activation-slopes', 'the value table has 13 rows, more than 12'));
	validateSetup({ ...SETUPS['activation-slopes'], tableValueRows: Array.from({ length: 12 }, (_, index) => index - 6) });
	// The Log preset's range widened to x = 0, so only the domain stops the row there.
	const log = rulerPresetOf('log');
	const widened = { presets: { log: { ...log, view: { ...log.view, xIndexRange: [0, log.view.xIndexRange[1]] } } } };
	assert.throws(withRows('exp-slope', [0, 2], widened), why('exp-slope', `the value table row x = 0 is outside preset "log"'s curve's domain`));
	assert.throws(withRows('exp-slope', [0, 2]), why('exp-slope', `the value table row x = 0 is outside preset "log"'s range`));
	validateSetup({ ...SETUPS['exp-slope'], tableValueRows: [2, 4] });
}

// A log plane's `gridlines` are its whole-candy gridlines: every power b^k, k >= 0, inside the view. Mafs also draws a
// line at each integer k below 0 in the view (Doubling's 2⁻¹ = 0.5), which no jar holds, so the field leaves it out.
// Nothing reads the field to draw; `labeled` are the ones written beside their lines.
{
	const { JAR_PRESETS } = await import('../src/components/react/functionCurveJar/jarSetups.ts');
	const fcModel = await import('../src/components/react/functionCurve/model.ts');
	const logPlanes = Object.values(JAR_PRESETS).flatMap((preset) => (preset.logPlane ? [[preset.id, preset.logPlane]] : []));
	assert.deepEqual(logPlanes.map(([id]) => id), ['doubling', 'tenfold']);
	for (const [id, plane] of logPlanes) {
		const [low, high] = fcModel.viewNumbers(plane.view).y;
		const { base, gridlines, labeled } = plane.yScale;
		const powers = [];
		for (let k = Math.max(0, Math.ceil(low)); k <= Math.floor(high); k += 1) powers.push(base ** k);
		assert.deepEqual(gridlines, powers, `${id}: the gridlines are the whole-candy powers in the view`);
		assert.ok(labeled.every((value) => gridlines.includes(value)), `${id}: every labeled power is a gridline`);
	}
}

// On a week-3 plane a fixed dot's label starts LABEL_CLEARANCE (2px) past the room the dot keeps (its 6px radius and
// 3px clearance), as a target dot's does, so it never starts exactly on that edge, where rounding decides whether its
// own side counts as touching: on a clear plane it takes its own side at every size.
{
	const F = fraction;
	const fcLayout = await import('../src/components/react/functionCurve/labelLayout.ts');
	const fcMarks = await import('../src/components/react/functionCurve/marks.ts');
	const fcModel = await import('../src/components/react/functionCurve/model.ts');
	const plane = { view: { x: [F(-5, 1), F(5, 1)], y: [F(-5, 1), F(5, 1)] }, equalScale: true, xLines: 1, yLines: 1, axisNames: null, yScale: { kind: 'linear' } };
	const at = [2, 2];
	const drawing = {
		plane,
		marks: [{ kind: 'point', at, movable: false, color: 'ochre', lineStyle: 'solid', weight: 1, label: fcMarks.markLabel('(2, 2)', at, 'e') }],
		optionalLabel: () => false,
	};
	for (const size of [270, 325, 400]) {
		const scale = fcModel.planeScale(plane.view, size);
		const [label] = fcLayout.layoutLabels(drawing, size);
		assert.deepEqual([label.text, label.attach, label.collisions], ['(2, 2)', 'e', []], `${size}px`);
		const gap = (label.box.left - at[0]) / scale.x;
		assert.ok(Math.abs(gap - (6 + 3 + 2)) < 1e-9, `${size}px: the label starts 11px from the dot, not ${gap}`);
	}
}

// ---- FunctionCurve week 3: every new file (decision 0026) ----
// Board-wide scans over the files week 3 added (and, for the board scale, the plane files it changed), and over every
// spoken line the seven new setups' sweeps above pushed to week3SpokenLines.
{
	const { readdirSync } = await import('node:fs');
	const REACT = 'src/components/react';
	const WEEK2_FILES = ['CurvePlane.tsx', 'CurveTables.tsx', 'SlopeStrip.tsx', 'describe.ts', 'functions.ts', 'hill.ts', 'labelLayout.ts', 'marks.ts', 'model.ts', 'setups.ts', 'state.ts'];
	const WEEK3_FAMILY_FILES = [
		'functionCurve/area.ts',
		'functionCurve/areaDescribe.ts',
		'functionCurve/areaMarks.ts',
		'functionCurve/areaSetups.ts',
		'functionCurve/areaState.ts',
		'functionCurve/chainDescribe.ts',
		'functionCurve/chainMarks.ts',
		'functionCurve/chainSetups.ts',
		'functionCurve/chainState.ts',
		'functionCurve/curveTable.ts',
		'functionCurve/erf.ts',
		'functionCurve/floatCurves.ts',
		'functionCurve/floatRulerCopy.ts',
		'functionCurve/layersDescribe.ts',
		'functionCurve/layersMarks.ts',
		'functionCurve/layersSetups.ts',
		'functionCurve/layersState.ts',
		'functionCurve/numbers.ts',
		'functionCurve/planeModel.ts',
		'functionCurve/rulerText.ts',
		'functionCurveJar/jarDescribe.ts',
		'functionCurveJar/jarMarks.ts',
		'functionCurveJar/jarSetups.ts',
		'functionCurveJar/jarState.ts',
	];
	const NEW_ISLANDS = ['FunctionCurveArea.tsx', 'FunctionCurveChain.tsx', 'FunctionCurveJar.tsx', 'FunctionCurveLayers.tsx'];
	// A file added to either family directory joins the list below, or this fails: the scans never skip a new file.
	const onDisk = ['functionCurve', 'functionCurveJar'].flatMap((dir) => readdirSync(`${REACT}/${dir}`).filter((name) => !(dir === 'functionCurve' && WEEK2_FILES.includes(name))).map((name) => `${dir}/${name}`));
	assert.deepEqual(onDisk.sort(), [...WEEK3_FAMILY_FILES].sort(), 'every week-3 file in functionCurve/ and functionCurveJar/ is scanned');
	const newFiles = [...WEEK3_FAMILY_FILES, ...NEW_ISLANDS, 'guided/useGuidedBoard.ts'].map((name) => `${REACT}/${name}`);

	// Numbers are formatted in numbers.ts only, and dashes come from the shared Segment (planeLines.tsx).
	const NUMBER_FORMATTING = /\b(toFixed|formatNumber|decimalText)\(/;
	for (const file of newFiles) {
		const source = readText(file);
		if (!file.endsWith('/numbers.ts')) assert.ok(!NUMBER_FORMATTING.test(source), `${file} formats a number outside numbers.ts`);
		assert.ok(!source.includes('strokeDasharray'), `${file} defines strokeDasharray`);
	}

	// The rounded-values sentence under the ruler and jar tables is defined once, in curveTable.ts, and both use it.
	const roundedNoteFiles = newFiles.filter((file) => /Values (with ≈|said with about) are rounded/.test(readText(file)));
	assert.deepEqual(roundedNoteFiles, [`${REACT}/functionCurve/curveTable.ts`], 'the rounded-values table sentence is written in curveTable.ts only');
	for (const name of ['functionCurve/floatRulerCopy.ts', 'functionCurveJar/jarDescribe.ts']) {
		assert.ok(/\bROUNDED_VALUES_NOTE\b/.test(readText(`${REACT}/${name}`)), `${name} uses the shared rounded-values sentence`);
	}
	const { ROUNDED_VALUES_NOTE } = await import('../src/components/react/functionCurve/curveTable.ts');
	assert.deepEqual(ROUNDED_VALUES_NOTE, { visible: ' Values with ≈ are rounded to 4 decimal places.', spoken: ' Values said with about are rounded to 4 decimal places.' });

	// Every Mafs height, size and weight is multiplied by the board scale (decision 0025), in the new islands and the
	// changed plane files. The strays are sizes that are already on screen: a plane's measured width, the strip's height
	// from it, and the hatch tile (HATCH_SPACING × scale).
	const scaledFiles = [...NEW_ISLANDS, 'FunctionCurve.tsx', 'functionCurve/CurvePlane.tsx', 'functionCurve/SlopeStrip.tsx'];
	const unscaled = scaledFiles.flatMap((name) => {
		const source = readText(`${REACT}/${name}`);
		return [...source.matchAll(/\b(height|size|weight)=\{([^{}]*)\}/g)]
			.filter((match) => !/\* (scale|boardScale)\b/.test(match[2]))
			.map((match) => `${name} <${/<([\w.]+)[^<]*$/.exec(source.slice(0, match.index))[1]} ${match[0]}`);
	});
	assert.deepEqual(
		unscaled,
		[
			'FunctionCurveArea.tsx <DrawnPlane size={planeSize}',
			'FunctionCurveChain.tsx <DrawnPlane size={planeSize}',
			'FunctionCurveJar.tsx <DrawnPlane size={planeSize}',
			'FunctionCurveLayers.tsx <DrawnPlane size={planeSize}',
			'FunctionCurve.tsx <CurvePlane size={planeSize}',
			'functionCurve/CurvePlane.tsx <DrawnPlane size={size}',
			'functionCurve/CurvePlane.tsx <Mafs height={size}',
			'functionCurve/CurvePlane.tsx <pattern height={spacing}',
			'functionCurve/CurvePlane.tsx <Mafs height={size}',
			'functionCurve/SlopeStrip.tsx <Mafs height={height}',
			'functionCurve/SlopeStrip.tsx <Mafs height={height}',
		],
		'every other Mafs height, size and weight is multiplied by the board scale',
	);

	// components.css: the whole-file scan after the large-screen root block already keeps every rule, week 3's
	// included, to hairlines and the 44px floor. Here: the week-3 rules exist and their bodies hold no px at all.
	const css = readText('src/styles/components.css').replace(/\/\*[\s\S]*?\*\//g, '');
	const WEEK3_CLASSES = /\.ms-fncurve-(wrap|strip-outline|area|area-hatch|hatch-line|target)(?![\w-])/;
	const week3Rules = [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].filter((rule) => WEEK3_CLASSES.test(rule[1]));
	assert.equal(week3Rules.length, 9, 'the week-3 rules in components.css');
	for (const [, selector, body] of week3Rules) assert.ok(!/\dpx\b/.test(body), `${selector.trim()} sizes in rem`);

	// Each island checks its setup's family first, and draws only the controls its family's controlsFor lists.
	for (const name of ['FunctionCurve.tsx', ...NEW_ISLANDS]) {
		const source = readText(`${REACT}/${name}`);
		assert.ok(source.includes('assertSetupFamily('), `${name} calls assertSetupFamily`);
		assert.ok(source.includes('controlsFor('), `${name} calls controlsFor`);
		assert.ok(source.indexOf('assertSetupFamily(') < source.indexOf('controlsFor('), `${name} checks the family before it lists controls`);
	}

	// Spoken lines say their symbols in words, in every state of all seven new setups.
	const WEEK3_SETUPS = ['exp-slope', 'activation-slopes', 'chain-of-rulers', 'strips-to-area', 'area-so-far', 'stack-layers', 'doubling-jar'];
	assert.deepEqual([...new Set(week3SpokenLines.map(({ setupId }) => setupId))].sort(), [...WEEK3_SETUPS].sort(), 'every new setup, and only those, contributed spoken lines');
	for (const id of WEEK3_SETUPS) assert.ok(week3SpokenLines.filter(({ setupId }) => setupId === id).length > 0, `${id} contributed spoken lines`);
	for (const { setupId, line } of week3SpokenLines) {
		assert.equal(typeof line, 'string', `${setupId}: a spoken line is a string`);
		assert.ok(!/[≈÷×·²ˣ₂₁₀¾]|\d\s*\/\s*\d/.test(line), `${setupId}: a spoken line holds a symbol: "${line}"`);
		assert.ok(!line.replaceAll(' (shown)', '').includes('('), `${setupId}: a spoken line holds a bracket: "${line}"`);
	}
}

console.log('Board check passed.');
