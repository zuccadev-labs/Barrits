import type * as TypeScript from "typescript";

/**
 * [EN] Shape of the classic TypeScript compiler API module (TypeScript 5/6 or `@typescript/typescript6`).
 * [ES] Forma del módulo de la API clásica del compilador (TypeScript 5/6 o `@typescript/typescript6`).
 */
export type TypeScriptModule = typeof TypeScript;

/**
 * [EN] AST node types used by the Barrits AST layer. Modules outside `backend/` name the compiler's types only
 * through this alias, so a backend with its own node model (TypeScript 7.1's `typescript/ast`) changes one line.
 * [ES] Tipos de nodo AST que usa la capa AST de Barrits. Los módulos fuera de `backend/` nombran los tipos del
 * compilador solo a través de este alias, así que un backend con su propio modelo de nodos (`typescript/ast` de
 * TypeScript 7.1) cambia una sola línea.
 */
export type { TypeScript as Ast };

/**
 * [EN] Node guards the AST layer needs. The names are the classic compiler's; a backend whose compiler names or
 * splits them differently (TypeScript 7.1 has no `isStringLiteralLike` or `isTypeAssertionExpression`) maps them.
 * [ES] Guardas de nodo que necesita la capa AST. Los nombres son los del compilador clásico; un backend cuyo
 * compilador los nombre o divida de otra forma (TypeScript 7.1 no tiene `isStringLiteralLike` ni
 * `isTypeAssertionExpression`) los traduce.
 */
export type AstGuards = Pick<
  TypeScriptModule,
  | "isArrayLiteralExpression"
  | "isAsExpression"
  | "isAwaitExpression"
  | "isBinaryExpression"
  | "isCallExpression"
  | "isClassDeclaration"
  | "isConditionalExpression"
  | "isExportDeclaration"
  | "isFunctionDeclaration"
  | "isIdentifier"
  | "isNamedExports"
  | "isNonNullExpression"
  | "isObjectLiteralExpression"
  | "isParenthesizedExpression"
  | "isPropertyAccessExpression"
  | "isPropertyAssignment"
  | "isSatisfiesExpression"
  | "isStringLiteralLike"
  | "isTypeAssertionExpression"
  | "isVariableStatement"
>;

/**
 * [EN] Result of transpiling a TypeScript config file to ESM.
 * [ES] Resultado de transpilar un archivo de configuración TypeScript a ESM.
 */
export type TranspileResult = {
  /** [EN] Emitted JavaScript. [ES] JavaScript emitido. */
  readonly outputText: string;
  /** [EN] First diagnostic, flattened to text, when transpiling failed. [ES] Primer diagnóstico, aplanado a texto, si falló. */
  readonly diagnostic?: string;
};

/**
 * [EN] Every use of the TypeScript compiler by Barrits goes through this trait (ADR 0006). `classic` wraps the
 * in-process TypeScript 5/6 API; a `native` backend for TypeScript 7.1 will drive the native compiler, which runs
 * as a separate process, so callers that own a backend must call `dispose()` when their operation ends.
 * [ES] Todo uso del compilador de TypeScript por parte de Barrits pasa por este trait (ADR 0006). `classic` envuelve
 * la API en proceso de TypeScript 5/6; un backend `native` para TypeScript 7.1 manejará el compilador nativo, que
 * corre en otro proceso, así que quien posea un backend debe llamar a `dispose()` al terminar su operación.
 */
export type TypeScriptBackend = {
  /** [EN] Which compiler implementation backs it. [ES] Qué implementación del compilador lo respalda. */
  readonly kind: "classic" | "native";
  /**
   * [EN] Parses a source file with parent pointers set. [ES] Parsea un archivo fuente con los punteros a padre.
   */
  parse(fileName: string, text: string): TypeScript.SourceFile;
  /**
   * [EN] Transpiles a config module to ES2022 ESM, isolated, without source maps.
   * [ES] Transpila un módulo de configuración a ESM ES2022, aislado y sin source maps.
   */
  transpileConfig(source: string, fileName: string): TranspileResult;
  /** [EN] JSDoc blocks attached to `node`, in source order. [ES] Bloques JSDoc adjuntos a `node`, en orden. */
  jsDocOf(node: TypeScript.Node): readonly TypeScript.JSDoc[];
  /** [EN] Whether `node` carries the `export` modifier. [ES] Si `node` lleva el modificador `export`. */
  isExported(node: TypeScript.Node): boolean;
  /** [EN] Whether a declaration list is `const`. [ES] Si una lista de declaraciones es `const`. */
  isConstDeclarationList(list: TypeScript.VariableDeclarationList): boolean;
  /** [EN] Node guards. [ES] Guardas de nodo. */
  readonly is: AstGuards;
  /** [EN] Releases compiler resources; a no-op for `classic`. [ES] Libera recursos del compilador; sin efecto en `classic`. */
  dispose(): void;
};
