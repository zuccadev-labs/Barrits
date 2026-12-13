# ADR 0006: Backend de TypeScript 7.1 nativo para el descubrimiento de traits

## Status
Proposed — hito 1 implementado (2026-12-12); hitos 2 a 5 pendientes de `typescript@7.1` estable.

## Context
Barrits usa la API clásica del compilador (TypeScript 5/6) en dos sitios:

- **Descubrimiento de traits y exports** (`src/barrits/sdk/ast/{cache,extractor,traits}.ts`, `sdk/crawler/layer.ts`,
  `sdk/inspect.ts`): `createSourceFile`, `getJSDocCommentsAndTags`, `getModifiers`/`canHaveModifiers`, unas 20
  guardas `isX` y los enums `SyntaxKind`, `NodeFlags` y `ScriptTarget`.
- **Carga de `barrits.config.ts`** (`src/barrits/config.ts`): `transpileModule`, `flattenDiagnosticMessageText` y
  `ModuleKind`/`ScriptTarget`.

TypeScript 7 es la reescritura nativa en Go. La 7.0.2 solo expone su API en `typescript/unstable/*`, y por eso la
ADR 0005 difirió la migración. Desde 0.3.1, con TS 7 instalado barrits usa `@typescript/typescript6` (ADR 0005,
`TYPESCRIPT6_COMPAT_PACKAGE`).

La **7.1.1-rc** (2026-12-04) publica la API sin el prefijo `unstable` y la reparte en dos capas:

| Capa | Export | Naturaleza |
|---|---|---|
| Utilidades del AST | `typescript/ast`, `typescript/ast/is` | Funciones JS síncronas y en proceso: `getJSDocCommentsAndTags`, `canHaveModifiers`, `isX`, `SyntaxKind`, `NodeFlags`, `Node.getModifiers()` |
| Compilador | `typescript/sync`, `typescript/async` | Clase `API` que **lanza el binario nativo `tsc`** y habla por IPC. `createSourceFile` y `transpileModule` son métodos de esa instancia y devuelven recursos retenidos que se liberan (`Symbol.dispose` / `close()`) |

Consecuencias para barrits:
1. Parsear deja de ser una función pura en proceso: necesita un proceso hijo con su ciclo de vida.
2. Los valores numéricos de `SyntaxKind`/`NodeFlags` no están garantizados iguales entre 6 y 7, así que ningún
   módulo puede comparar `kind` con un enum de otra versión.
3. typescript-eslint todavía no soporta TS 7 de forma estable (peer `typescript <6.1.0`; seguimiento en
   typescript-eslint#10940; backend experimental `projectService.EXPERIMENTAL_backend` desde la PR #12803; bug
   abierto #13294). Esto afecta al lint del repo, no al runtime del SDK.

## Decision
Introducir un trait **`TypeScriptBackend`** en `src/barrits/sdk/ast/` que aísle todo uso del compilador, con dos
implementaciones seleccionadas en `loadTypeScriptBackend()`:

- **`classicBackend`**: envuelve `typescript` 5/6 o `@typescript/typescript6`. Es el comportamiento actual, sin
  cambios.
- **`nativeBackend`**: TypeScript ≥ 7.1 estable. Usa `typescript/ast` para recorrer el AST y una única instancia de
  `API` de `typescript/sync` para `createSourceFile` y `transpileModule`. Se crea de forma perezosa y se cierra al
  terminar la operación pública (`inspectBarritsIntegrations`, `inspectLayer`, `extractExports`, carga de config).

Superficie mínima del trait, derivada del uso real:

```ts
interface TypeScriptBackend {
  readonly kind: "classic" | "native";
  parse(fileName: string, text: string): ParsedSource;          // createSourceFile
  transpileConfig(source: string, fileName: string): TranspileResult; // transpileModule + diagnósticos aplanados
  jsDocOf(node: AstNode): readonly JSDocView[];                 // getJSDocCommentsAndTags + isJSDoc
  isExported(node: AstNode): boolean;                           // modifiers + ExportKeyword
  isConstDeclarationList(statement: AstNode): boolean;          // NodeFlags.Const
  readonly is: NodeGuards;                                      // isIdentifier, isCallExpression, …
  dispose(): void;                                              // no-op en classic; cierra el proceso en native
}
```

Ningún módulo fuera de `sdk/ast/backend/` importa `typescript` ni compara con enums del compilador.

**Selección:** con `typescript` ≥ 7.1 estable y exports `./ast` y `./sync` → `nativeBackend`; con TS 7.0.x →
`classicBackend` vía `@typescript/typescript6` (como hoy); con TS 5/6 → `classicBackend`.

**Fuera de alcance de esta ADR:** subir el `typescript` de desarrollo del repo a 7 (depende de typescript-eslint) y
quitar el ignore de Dependabot. Se decidirá cuando typescript-eslint publique soporte estable.

## Consequences
### Positive
- Los consumidores con TS 7.1 dejan de necesitar `@typescript/typescript6`.
- Un único punto de acoplamiento con el compilador (responsabilidad única), testeable con dobles del trait.
- La migración del toolchain del repo queda desacoplada del soporte en runtime.

### Negative
- El backend nativo lanza un proceso: hay que garantizar `dispose()` también en errores y medir el coste de arranque
  frente al parser en proceso (benchmarks existentes).
- Dos backends que mantener hasta retirar el soporte de TS 5/6.
- Deno y Bun deben poder lanzar el binario nativo; hay que validarlo en `example-deno`, `example-deno-baas` y
  `example-bun`.

## Implementation
Plan por hitos (cada uno, un commit con entrada en el CHANGELOG):
1. `refactor(ast)`: extraer `TypeScriptBackend` y `classicBackend` sin cambiar comportamiento; los módulos dejan de
   usar `ts.*` directamente. Validación: suite completa y los 11 ejemplos.
2. `feat(ast)`: `nativeBackend` sobre `typescript@7.1` con tests de paridad (mismo resultado de
   `extractExports`/`inspectLayer` en ambos backends sobre los fixtures existentes).
3. `feat(config)`: `transpileConfig` por backend para `barrits.config.ts`.
4. `test(ci)`: job de matriz con `typescript@^6` y `typescript@^7.1`, más benchmarks comparados.
5. `docs`: actualizar la guía de compatibilidad, la ADR 0005 (estado) y los peers (`typescript >=5.0.0 <8.0.0`)
   cuando la 7.1 sea estable.

Bloqueo para el hito 2: que salga `typescript@7.1.x` estable. El hito 1 puede hacerse ya.

### Hito 1: implementado
Estructura en `src/barrits/sdk/ast/backend/`:

1. **`types.ts`**: el trait `TypeScriptBackend` y el alias de tipos `Ast`. Fuera de `backend/`, los módulos nombran
   los tipos de nodo solo como `Ast.Node`, `Ast.SourceFile`, etc., así que el backend nativo cambia una línea.
2. **`classic.ts`**: `createClassicBackend(ts)` sobre la API clásica; `dispose()` no hace nada.
3. **`load.ts`**: `loadTypeScriptBackend()`/`requireTypeScriptBackend()` (antes `loadTypeScript()`/
   `requireTypeScript()` en `cache.ts`), `pickClassicTypeScript` y `resolveTypeScriptBackend()`, el punto donde el
   hito 2 añadirá la detección de TypeScript ≥ 7.1.
4. **`cache.ts`** se queda solo con la caché de AST y parsea con `backend.parse()`.
5. **`config.ts`** resuelve el módulo `typescript` con el importador de su runtime, obtiene el backend con
   `resolveTypeScriptBackend()`, transpila con `transpileConfig()` y llama a `dispose()` en `finally`.

Ajustes frente al borrador de la interfaz:

- `parse`, `jsDocOf`, `isExported` e `isConstDeclarationList` trabajan con los tipos `Ast.*` en lugar de tipos
  propios (`ParsedSource`, `AstNode`, `JSDocView`); se introducirán en el hito 2 solo si el modelo de nodos de
  `typescript/ast` lo exige.
- `is` (`AstGuards`) conserva los nombres clásicos de las guardas. La 7.1 RC no tiene `isStringLiteralLike` ni
  `isTypeAssertionExpression` (sus equivalentes son `isStringLiteralLikeNode` e `isTypeAssertion`), así que el
  backend nativo los traducirá.
- Los nodos de la 7.1 RC conservan `getText`, `getStart` y `getSourceFile`, que usan `extractor.ts` y `traits.ts`.

Validación: `tests/ast-backend.test.ts` (12 tests, incluido uno de arquitectura que falla si algún módulo fuera de
`backend/` importa `typescript` o usa `ts.*`), la suite completa (1099/1099), los 10 ejemplos con build y tests
(incluidos `example-deno` y `example-deno-baas`, que cargan `barrits.config.ts`) y `deno publish --dry-run`.
`stryker.config.json` muta también `backend/classic.ts` y `backend/load.ts`.

## Related Decisions
- [ADR 0005](0005-toolchain-modernization-assessment.md): evaluación de modernización del toolchain (difiere TS 7).
- [ADR 0004](0004-split-consume-ts-into-single-responsibility-modules.md): precedente de división por
  responsabilidad única.

## References
- `typescript@7.1.1-rc`: `package.json#exports` (`./ast`, `./sync`, `./async`) y `dist/api/sync/api.d.ts` (clase `API`).
- typescript-eslint#10940 (soporte de TS 7), PR #12803 (backend experimental), #13294 (peer `@typescript/native`).
- `packages/sdk/ts_js/src/barrits/sdk/ast/backend/` (`types.ts`, `classic.ts`, `load.ts`): implementación del hito 1.
