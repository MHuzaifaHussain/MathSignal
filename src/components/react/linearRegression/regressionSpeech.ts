// The words a screen reader hears for the regression board's lines: rules for "=", "+" and "−", which spokenMath leaves
// as they are in an equation, and then spokenMath for the rest. Design and reasoning: decision 0032.
import { spokenMath } from '../spokenMath.ts';

/** `text` with its notation in words: "arm span = height − 2 cm" becomes "arm span equals height minus 2 cm". */
export function spokenRegression(text: string): string {
	const worded = text
		.replaceAll(' = ', ' equals ')
		.replaceAll(' + ', ' plus ')
		.replaceAll(' − ', ' minus ')
		.replace(/−(?=\d)/g, 'minus ');
	return spokenMath(worded);
}
