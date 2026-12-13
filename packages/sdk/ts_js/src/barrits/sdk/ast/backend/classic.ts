import type { Ast, AstGuards, TranspileResult, TypeScriptBackend, TypeScriptModule } from "./types";

const pickGuards = (ts: TypeScriptModule): AstGuards => ({
  isArrayLiteralExpression: ts.isArrayLiteralExpression,
  isAsExpression: ts.isAsExpression,
  isAwaitExpression: ts.isAwaitExpression,
  isBinaryExpression: ts.isBinaryExpression,
  isCallExpression: ts.isCallExpression,
  isClassDeclaration: ts.isClassDeclaration,
  isConditionalExpression: ts.isConditionalExpression,
  isExportDeclaration: ts.isExportDeclaration,
  isFunctionDeclaration: ts.isFunctionDeclaration,
  isIdentifier: ts.isIdentifier,
  isNamedExports: ts.isNamedExports,
  isNonNullExpression: ts.isNonNullExpression,
  isObjectLiteralExpression: ts.isObjectLiteralExpression,
  isParenthesizedExpression: ts.isParenthesizedExpression,
  isPropertyAccessExpression: ts.isPropertyAccessExpression,
  isPropertyAssignment: ts.isPropertyAssignment,
  isSatisfiesExpression: ts.isSatisfiesExpression,
  isStringLiteralLike: ts.isStringLiteralLike,
  isTypeAssertionExpression: ts.isTypeAssertionExpression,
  isVariableStatement: ts.isVariableStatement,
});

/**
 * [EN] Backend over the in-process classic compiler API (TypeScript 5/6, or `@typescript/typescript6` next to
 * TypeScript 7.0). It owns no external resources, so `dispose()` does nothing.
 * [ES] Backend sobre la API clásica del compilador en proceso (TypeScript 5/6, o `@typescript/typescript6` junto a
 * TypeScript 7.0). No posee recursos externos, así que `dispose()` no hace nada.
 *
 * @param ts - [EN] The classic compiler API module. [ES] El módulo de la API clásica del compilador.
 * @returns [EN] The backend. [ES] El backend.
 */
export const createClassicBackend = (ts: TypeScriptModule): TypeScriptBackend => ({
  kind: "classic",

  parse: (fileName: string, text: string): Ast.SourceFile => ts.createSourceFile(fileName, text, ts.ScriptTarget.Latest, true),

  transpileConfig: (source: string, fileName: string): TranspileResult => {
    const output = ts.transpileModule(source, {
      fileName,
      reportDiagnostics: true,
      compilerOptions: {
        module: ts.ModuleKind.ESNext,
        target: ts.ScriptTarget.ES2022,
        isolatedModules: true,
        sourceMap: false,
      },
    });
    const diagnostic = output.diagnostics?.[0];

    return diagnostic
      ? { outputText: output.outputText, diagnostic: ts.flattenDiagnosticMessageText(diagnostic.messageText, "\n") }
      : { outputText: output.outputText };
  },

  jsDocOf: (node: Ast.Node): readonly Ast.JSDoc[] =>
    ts.getJSDocCommentsAndTags(node).filter((entry): entry is Ast.JSDoc => ts.isJSDoc(entry)),

  isExported: (node: Ast.Node): boolean =>
    ts.canHaveModifiers(node) && (ts.getModifiers(node)?.some((modifier) => modifier.kind === ts.SyntaxKind.ExportKeyword) ?? false),

  isConstDeclarationList: (list: Ast.VariableDeclarationList): boolean => (list.flags & ts.NodeFlags.Const) !== 0,

  is: pickGuards(ts),

  dispose: (): void => undefined,
});
