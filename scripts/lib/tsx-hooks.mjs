// Lets plain Node import the boards' .tsx files, which its own type stripping can't read (JSX), so a check can render a
// board on the server. It compiles with the installed typescript and finds a relative import written without its
// extension, as Vite does. Use it in a child process: node --import ./scripts/lib/tsx-hooks.mjs …
import { existsSync, readFileSync } from 'node:fs';
import { registerHooks } from 'node:module';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';

const COMPILER_OPTIONS = { jsx: ts.JsxEmit.ReactJSX, module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ESNext };
const EXTENSIONS = ['.tsx', '.ts'];

registerHooks({
	resolve(specifier, context, nextResolve) {
		if (/^\.{1,2}\//.test(specifier) && context.parentURL) {
			const url = new URL(specifier, context.parentURL);
			const extension = url.protocol === 'file:' && !existsSync(fileURLToPath(url)) && EXTENSIONS.find((ending) => existsSync(fileURLToPath(url.href + ending)));
			if (extension) return nextResolve(specifier + extension, context);
		}
		return nextResolve(specifier, context);
	},
	load(url, context, nextLoad) {
		if (!/^file:.*\.tsx?$/.test(url) || url.includes('/node_modules/')) return nextLoad(url, context);
		const source = ts.transpileModule(readFileSync(fileURLToPath(url), 'utf8'), { compilerOptions: COMPILER_OPTIONS, fileName: fileURLToPath(url) }).outputText;
		return { format: 'module', source, shortCircuit: true };
	},
});
