export type { Ast, AstGuards, TranspileResult, TypeScriptBackend, TypeScriptModule } from "./types";
export { createClassicBackend } from "./classic";
export {
  TYPESCRIPT6_COMPAT_PACKAGE,
  isTypeScriptLoaded,
  loadTypeScriptBackend,
  pickClassicTypeScript,
  requireTypeScriptBackend,
  resolveTypeScriptBackend,
  type ModuleImporter,
} from "./load";
