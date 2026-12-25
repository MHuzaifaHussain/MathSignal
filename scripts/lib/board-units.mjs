// Reads a file of board checks (scripts/check-boards.mjs) for the parallel runner, scripts/run-board-checks.mjs.
// A "unit" is one top-level statement. Imports and declarations are helpers: they run in every process that needs them.
// Every other unit is a check, and runs in one process only. A "block" is what stands under one `// ---- heading ----`.
// Nothing here runs the file. What the parser can't see is caught while it runs: see board-process-hooks.mjs.
import ts from 'typescript';
import { withLineFeeds } from './line-feeds.mjs';

const HEADING = /^\/\/ ---- (.*?)(?: ----)?$/gm;
/** What the file prints at its end. It belongs to no block: the runner prints it itself, once all processes are through. */
const PASS_LINE = "console.log('Board check passed.');";
const BEFORE_FIRST_HEADING = '(before the first heading)';
/** Methods that change the object they are called on. */
const CHANGING_METHODS = new Set(['push', 'unshift', 'pop', 'shift', 'splice', 'sort', 'reverse', 'fill', 'copyWithin', 'set', 'add', 'delete', 'clear', 'next']);
/** Methods of Object and Reflect that change their first argument. */
const OBJECT_CHANGERS = new Set(['assign', 'defineProperty', 'defineProperties', 'setPrototypeOf', 'set', 'deleteProperty']);
/** A regular expression with the g or y flag remembers where these stopped. */
const STEPPING_METHODS = new Set(['test', 'exec']);

const isMember = (node) => ts.isPropertyAccessExpression(node) || ts.isElementAccessExpression(node);
const isAssignment = (node) => ts.isBinaryExpression(node) && node.operatorToken.kind >= ts.SyntaxKind.FirstAssignment && node.operatorToken.kind <= ts.SyntaxKind.LastAssignment;
const isStep = (node) => (ts.isPrefixUnaryExpression(node) || ts.isPostfixUnaryExpression(node)) && (node.operator === ts.SyntaxKind.PlusPlusToken || node.operator === ts.SyntaxKind.MinusMinusToken);
const isPattern = (node) => ts.isArrayLiteralExpression(node) || ts.isObjectLiteralExpression(node);
const isLoopOverExistingName = (node) => (ts.isForOfStatement(node) || ts.isForInStatement(node)) && !ts.isVariableDeclarationList(node.initializer);

/** The name an expression starts from: `list` for `list[0].items`. */
function rootOf(node) {
	if (isMember(node) || ts.isParenthesizedExpression(node)) return rootOf(node.expression);
	return ts.isIdentifier(node) ? node : null;
}

/** Every name an assignment's left side writes to, inside patterns too: a, b and c for `[a, { x: b.y }] = c = …`. */
function rootsOf(target) {
	if (!isPattern(target)) return [rootOf(target)];
	const roots = [];
	const collect = (node) => {
		if (ts.isIdentifier(node)) roots.push(node);
		ts.forEachChild(node, collect);
	};
	collect(target);
	return roots;
}

/** The identifiers whose value `node` itself changes. */
function changedBy(node) {
	if (isAssignment(node)) return rootsOf(node.left);
	if (isLoopOverExistingName(node)) return rootsOf(node.initializer);
	if (isStep(node)) return [rootOf(node.operand)];
	if (ts.isDeleteExpression(node)) return [rootOf(node.expression)];
	if (!ts.isCallExpression(node) || !ts.isPropertyAccessExpression(node.expression)) return [];
	const { expression: owner, name: method } = node.expression;
	if (ts.isIdentifier(owner) && ['Object', 'Reflect'].includes(owner.text)) return OBJECT_CHANGERS.has(method.text) && node.arguments.length > 0 ? [rootOf(node.arguments[0])] : [];
	return CHANGING_METHODS.has(method.text) ? [rootOf(owner)] : [];
}

/** One file, without the modules it imports: enough to tell which declaration a name belongs to. */
function parse(name, text) {
	const file = ts.createSourceFile(name, text, ts.ScriptTarget.Latest, true, ts.ScriptKind.JS);
	const [broken] = file.parseDiagnostics;
	if (broken) throw new Error(`${name}:${file.getLineAndCharacterOfPosition(broken.start).line + 1}: ${ts.flattenDiagnosticMessageText(broken.messageText, ' ')}`);
	const host = {
		...ts.createCompilerHost({}),
		getSourceFile: (path) => (path === name ? file : undefined),
		fileExists: (path) => path === name,
		readFile: () => undefined,
	};
	const options = { allowJs: true, noLib: true, noResolve: true, types: [], target: ts.ScriptTarget.Latest, module: ts.ModuleKind.ESNext };
	return { file, checker: ts.createProgram([name], options, host).getTypeChecker() };
}

/** The names a declaration's left side makes: a and b for `{ a, x: [b] }`. */
const namesIn = (name) => (ts.isIdentifier(name) ? [name.text] : name.elements.flatMap((element) => (element.name ? namesIn(element.name) : [])));

function declaredNames(statement) {
	if (ts.isVariableStatement(statement)) return statement.declarationList.declarations.flatMap(({ name }) => namesIn(name));
	if (ts.isFunctionDeclaration(statement) || ts.isClassDeclaration(statement)) return statement.name ? [statement.name.text] : [];
	if (!ts.isImportDeclaration(statement) || !statement.importClause) return [];
	const { name, namedBindings } = statement.importClause;
	const named = !namedBindings ? [] : ts.isNamespaceImport(namedBindings) ? [namedBindings] : [...namedBindings.elements];
	return [...(name ? [name] : []), ...named.map((element) => element.name)].map((identifier) => identifier.text);
}

const withoutWrapping = (node) => (node && (ts.isAwaitExpression(node) || ts.isParenthesizedExpression(node)) ? withoutWrapping(node.expression) : node);
const isDynamicImport = (node) => ts.isCallExpression(node) && node.expression.kind === ts.SyntaxKind.ImportKeyword;
const isEmptyContainer = (node) =>
	(ts.isArrayLiteralExpression(node) && node.elements.length === 0) ||
	(ts.isObjectLiteralExpression(node) && node.properties.length === 0) ||
	(ts.isNewExpression(node) && !node.arguments?.length);

/** For each top-level variable: whether it can change from its start, came out of a call, or is a stepping expression. */
function startsOf(statement) {
	if (!ts.isVariableStatement(statement)) return [];
	const { declarations, flags } = statement.declarationList;
	return declarations.flatMap((declaration) => {
		const start = withoutWrapping(declaration.initializer);
		return namesIn(declaration.name).map((name) => ({
			name,
			changeable: !(flags & ts.NodeFlags.Const) || (start !== undefined && isEmptyContainer(start)),
			made: start !== undefined && ts.isCallExpression(start) && !isDynamicImport(start),
			stepping: start !== undefined && ts.isRegularExpressionLiteral(start) && /[gy][a-z]*$/.test(start.text),
		}));
	});
}

function headingsOf(name, text, file) {
	const lineOf = (position) => file.getLineAndCharacterOfPosition(position).line + 1;
	const headings = [...text.matchAll(HEADING)].map((match) => ({ position: match.index, line: lineOf(match.index), name: match[1].trim() }));
	const seen = new Map();
	for (const heading of headings) {
		const inside = file.statements.find((statement) => statement.getStart() < heading.position && heading.position < statement.end);
		if (inside) throw new Error(`${name}:${heading.line}: the heading "${heading.name}" stands inside a statement that starts on line ${lineOf(inside.getStart())}`);
		if (seen.has(heading.name)) throw new Error(`${name}:${heading.line}: the heading "${heading.name}" is already used on line ${seen.get(heading.name)}`);
		seen.set(heading.name, heading.line);
	}
	return headings;
}

/**
 * { units, changeable }: the units in file order, and the top-level names whose value may change after their declaration.
 * A unit has: index, start, end, line, heading, names (what it declares), uses (names other units declare), changes,
 * isImport, isHelper (an import or a declaration), isData (a declaration of something other than a function or class) and
 * mentionsAssert.
 */
export function readUnits(name, source) {
	const text = withLineFeeds(source);
	const { file, checker } = parse(name, text);
	const headings = headingsOf(name, text, file);
	const lineOf = (position) => file.getLineAndCharacterOfPosition(position).line + 1;
	const statements = file.statements.filter((statement) => statement.getText() !== PASS_LINE);
	const units = statements.map((statement, index) => {
		const start = statement.getStart();
		const names = declaredNames(statement);
		return {
			index,
			start,
			end: statement.end,
			line: lineOf(start),
			lines: lineOf(statement.end) - lineOf(start) + 1,
			heading: headings.findLast(({ position }) => position < start)?.name ?? BEFORE_FIRST_HEADING,
			names,
			uses: new Set(),
			changes: new Set(),
			isImport: ts.isImportDeclaration(statement),
			isHelper: ts.isImportDeclaration(statement) || names.length > 0,
			isData: ts.isVariableStatement(statement),
			mentionsAssert: false,
		};
	});

	const topLevelNames = new Set(units.flatMap((unit) => unit.names));
	const starts = new Map(statements.flatMap(startsOf).map((start) => [start.name, start]));
	const changeable = new Set([...starts.values()].filter((start) => start.changeable).map((start) => start.name));
	/** Whether an identifier means the top-level declaration of its name, and not a local one or a property. */
	const isTopLevel = (identifier) => {
		if (!topLevelNames.has(identifier.text)) return false;
		const { parent } = identifier;
		if (ts.isPropertyAccessExpression(parent) && parent.name === identifier) return false;
		const symbol = ts.isShorthandPropertyAssignment(parent) ? checker.getShorthandAssignmentValueSymbol(parent) : checker.getSymbolAtLocation(identifier);
		return symbol?.declarations?.some((declaration) => ts.isSourceFile(scopeOf(declaration))) ?? false;
	};
	const noteChange = (unit, identifier) => {
		if (!identifier || !isTopLevel(identifier)) return;
		unit.changes.add(identifier.text);
		changeable.add(identifier.text);
	};
	units.forEach((unit, index) => {
		const visit = (node) => {
			if (ts.isIdentifier(node)) {
				if (node.text === 'assert') unit.mentionsAssert = true;
				if (!unit.names.includes(node.text) && isTopLevel(node)) unit.uses.add(node.text);
			}
			changedBy(node).forEach((identifier) => noteChange(unit, identifier));
			if (ts.isCallExpression(node)) {
				// `const next = makeCounter()`: a function that a call returned may count its own calls.
				// The same goes for a method of an object that a call returned.
				const called = rootOf(node.expression);
				if (called && starts.get(called.text)?.made) noteChange(unit, called);
				if (ts.isPropertyAccessExpression(node.expression) && STEPPING_METHODS.has(node.expression.name.text)) {
					const root = rootOf(node.expression.expression);
					if (root && starts.get(root.text)?.stepping) noteChange(unit, root);
				}
			}
			ts.forEachChild(node, visit);
		};
		visit(statements[index]);
	});
	for (const heading of headings) {
		const own = units.filter((unit) => unit.heading === heading.name);
		const isUsed = (helper) => units.some((unit) => unit !== helper && helper.names.some((helperName) => unit.uses.has(helperName)));
		if (own.every((unit) => unit.isHelper && !isUsed(unit))) throw new Error(`${name}:${heading.line}: nothing is checked under the heading "${heading.name}"`);
	}
	return { text, units, changeable };
}

/** The function, block or file a declaration belongs to. */
function scopeOf(declaration) {
	let node = declaration.parent;
	while (ts.isVariableDeclarationList(node) || ts.isVariableStatement(node) || ts.isBindingElement(node) || ts.isObjectBindingPattern(node) || ts.isArrayBindingPattern(node) || ts.isVariableDeclaration(node) || ts.isImportClause(node) || ts.isNamedImports(node) || ts.isNamespaceImport(node) || ts.isImportSpecifier(node) || ts.isImportDeclaration(node)) node = node.parent;
	return node;
}

/** For each unit, every top-level name it needs, directly or through other declarations. */
export function neededNames(units) {
	const declaredBy = new Map(units.flatMap((unit) => unit.names.map((name) => [name, unit])));
	return units.map((unit) => {
		const needed = new Set();
		const waiting = [...unit.uses];
		while (waiting.length > 0) {
			const name = waiting.pop();
			if (needed.has(name)) continue;
			needed.add(name);
			waiting.push(...declaredBy.get(name).uses);
		}
		return needed;
	});
}
