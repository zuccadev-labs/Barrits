import { requireTypeScriptBackend, type Ast } from "./backend";

const AST_CACHE = new Map<
  string,
  {
    readonly source: string;
    readonly sourceFile: Ast.SourceFile;
  }
>();

const MAX_AST_CACHE_ENTRIES = 2048;

/**
 * [EN] Retrieves a cached AST source file for a path and source text. A cache hit requires the exact same source;
 * otherwise the file is re-parsed and the entry replaced.
 * [ES] Recupera un SourceFile AST cacheado para una ruta y un texto fuente. Un acierto de caché exige exactamente el
 * mismo fuente; en caso contrario el archivo se vuelve a parsear y la entrada se reemplaza.
 *
 * @param relativePath - [EN] Portable relative path of the file. [ES] Ruta relativa portable del archivo.
 * @param source - [EN] Current source text. [ES] Texto fuente actual.
 * @returns [EN] The parsed SourceFile. [ES] El SourceFile parseado.
 */
export const createCachedSourceFile = (relativePath: string, source: string): Ast.SourceFile => {
  const cached = AST_CACHE.get(relativePath);

  if (cached?.source === source) {
    return cached.sourceFile;
  }

  const sourceFile = requireTypeScriptBackend().parse(relativePath, source);

  if (!AST_CACHE.has(relativePath) && AST_CACHE.size >= MAX_AST_CACHE_ENTRIES) {
    const oldestPath = AST_CACHE.keys().next().value;

    if (oldestPath !== undefined) {
      AST_CACHE.delete(oldestPath);
    }
  }

  AST_CACHE.set(relativePath, { source, sourceFile });
  return sourceFile;
};

/**
 * [EN] Purges the AST cache. Use it after each inspection cycle in long-running watch sessions to bound memory.
 * [ES] Vacía la caché AST. Úsala tras cada ciclo de inspección en sesiones watch de larga duración para acotar memoria.
 */
export const clearAstCache = (): void => {
  AST_CACHE.clear();
};
