import { createClassicBackend } from "./classic";
import type { TypeScriptBackend, TypeScriptModule } from "./types";

/**
 * [EN] Microsoft's package that re-exports the TypeScript 6 compiler API next to TypeScript 7, whose
 * native compiler has no stable JavaScript API (no `createSourceFile`) before 7.1.
 * [ES] Paquete de Microsoft que reexporta la API de TypeScript 6 junto a TypeScript 7, cuyo compilador
 * nativo no tiene API JavaScript estable (sin `createSourceFile`) antes de la 7.1.
 */
export const TYPESCRIPT6_COMPAT_PACKAGE = "@typescript/typescript6";

/**
 * [EN] Imports a module by specifier. [ES] Importa un módulo por especificador.
 */
export type ModuleImporter = (specifier: string) => Promise<unknown>;

const describeError = (error: unknown): string => {
  return error instanceof Error ? error.message : String(error);
};

const hasClassicCompilerApi = (candidate: unknown): candidate is TypeScriptModule =>
  typeof (candidate as { createSourceFile?: unknown } | null)?.createSourceFile === "function" &&
  typeof (candidate as { transpileModule?: unknown } | null)?.transpileModule === "function";

const unwrapDefault = (imported: unknown): unknown => (imported as { default?: unknown } | null)?.default ?? imported;

/**
 * [EN] Returns the classic compiler API from `imported` (the "typescript" module), or from
 * `@typescript/typescript6` when "typescript" is TypeScript 7+. Throws an actionable error otherwise.
 * [ES] Devuelve la API clásica del compilador desde "typescript" o, si es TypeScript 7+, desde
 * `@typescript/typescript6`; si no, lanza un error accionable.
 *
 * @param imported - [EN] The loaded "typescript" module. [ES] El módulo "typescript" cargado.
 * @param importer - [EN] Imports a module by specifier. [ES] Importa un módulo por especificador.
 * @returns [EN] The classic compiler API. [ES] La API clásica del compilador.
 */
export const pickClassicTypeScript = async (imported: unknown, importer: ModuleImporter): Promise<TypeScriptModule> => {
  const primary = unwrapDefault(imported);
  if (hasClassicCompilerApi(primary)) {
    return primary;
  }
  const compat = await importer(TYPESCRIPT6_COMPAT_PACKAGE).then(unwrapDefault, () => undefined);
  if (hasClassicCompilerApi(compat)) {
    return compat;
  }
  const version = (primary as { version?: unknown } | null)?.version;
  throw new Error(
    `Barrits needs the TypeScript 5/6 compiler API, but the installed "typescript"${typeof version === "string" ? ` (${version})` : ""} does not expose it (TypeScript 7 has no stable JavaScript API yet). Install "typescript@^6" or add "${TYPESCRIPT6_COMPAT_PACKAGE}" next to TypeScript 7.`,
  );
};

/**
 * [EN] Chooses the compiler backend for the loaded "typescript" module (ADR 0006). Today that is always the classic
 * backend, through `@typescript/typescript6` when "typescript" is 7.x; the native TypeScript 7.1 backend plugs in here.
 * [ES] Elige el backend del compilador para el módulo "typescript" cargado (ADR 0006). Hoy siempre es el clásico, a
 * través de `@typescript/typescript6` si "typescript" es 7.x; el backend nativo de TypeScript 7.1 se conecta aquí.
 *
 * @param imported - [EN] The loaded "typescript" module. [ES] El módulo "typescript" cargado.
 * @param importer - [EN] Imports a module by specifier. [ES] Importa un módulo por especificador.
 * @returns [EN] The backend. [ES] El backend.
 */
export const resolveTypeScriptBackend = async (imported: unknown, importer: ModuleImporter): Promise<TypeScriptBackend> => {
  return createClassicBackend(await pickClassicTypeScript(imported, importer));
};

let loadedBackend: TypeScriptBackend | undefined;
let backendLoading: Promise<TypeScriptBackend> | undefined;

// A variable specifier keeps bundlers from trying to resolve the optional compat package.
const importOptional: ModuleImporter = (specifier) => import(specifier);

/**
 * [EN] Loads the `typescript` peer dependency lazily, picks its backend and caches it for the synchronous AST helpers.
 * Keeping the import lazy means every Barrits entrypoint can be imported on any runtime without resolving
 * `typescript`; only source inspection pays for it, and a missing dependency yields an actionable error.
 * [ES] Carga la dependencia peer `typescript` de forma perezosa, elige su backend y lo cachea para los helpers AST
 * síncronos. Mantener el import perezoso permite importar cualquier entrypoint de Barrits en cualquier runtime sin
 * resolver `typescript`; solo la inspección de fuentes lo paga, y una dependencia ausente produce un error accionable.
 *
 * @returns [EN] The compiler backend. [ES] El backend del compilador.
 * @throws Error - [EN] When the peer dependency cannot be resolved. [ES] Cuando la dependencia peer no puede resolverse.
 */
export const loadTypeScriptBackend = async (): Promise<TypeScriptBackend> => {
  if (loadedBackend) {
    return loadedBackend;
  }

  backendLoading ??= (import("typescript") as Promise<unknown>)
    .catch((error: unknown) => {
      throw new Error(
        `Barrits AST inspection requires the "typescript" peer dependency. Install it with your package manager (or "deno add npm:typescript"). Cause: ${describeError(error)}`,
        { cause: error },
      );
    })
    .then((imported) => resolveTypeScriptBackend(imported, importOptional))
    .then((backend) => {
      loadedBackend = backend;
      return backend;
    })
    .catch((error: unknown) => {
      backendLoading = undefined;
      throw error;
    });

  return backendLoading;
};

/**
 * [EN] Returns the already loaded compiler backend for synchronous helpers.
 * [ES] Devuelve el backend del compilador ya cargado para los helpers síncronos.
 *
 * @throws Error - [EN] When `loadTypeScriptBackend()` has not completed yet. [ES] Cuando `loadTypeScriptBackend()` aún no ha terminado.
 */
export const requireTypeScriptBackend = (): TypeScriptBackend => {
  if (!loadedBackend) {
    throw new Error(
      "TypeScript compiler API is not loaded yet. Await loadTypeScriptBackend() (inspectBarritsIntegrations, inspectLayer and extractExports do it automatically) before calling synchronous AST helpers.",
    );
  }

  return loadedBackend;
};

/**
 * [EN] Whether the compiler backend has been loaded in this process.
 * [ES] Indica si el backend del compilador ya se cargó en este proceso.
 */
export const isTypeScriptLoaded = (): boolean => {
  return loadedBackend !== undefined;
};
