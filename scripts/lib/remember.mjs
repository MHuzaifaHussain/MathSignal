/**
 * `call`, which takes one text and always answers it alike, asked once per text. The boards' records hold the same few
 * hundred sentences in tens of thousands of states. A text it refuses is asked again, so it is refused every time.
 */
export function remembered(call) {
	const answers = new Map();
	return (text) => {
		if (!answers.has(text)) answers.set(text, call(text));
		return answers.get(text);
	};
}
