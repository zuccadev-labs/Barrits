import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { readdir, readFile } from "node:fs/promises";
import { join, relative } from "node:path";
import * as typescript from "typescript";
import {
  createClassicBackend,
  isTypeScriptLoaded,
  loadTypeScriptBackend,
  requireTypeScriptBackend,
  resolveTypeScriptBackend,
  type Ast,
} from "../src/barrits/sdk/ast/backend";

const backend = createClassicBackend(typescript);

const firstStatement = (source: string): Ast.Statement => {
  const statement = backend.parse("probe.ts", source).statements[0];
  assert.ok(statement, "expected one statement");
  return statement;
};

describe("classic TypeScript backend", () => {
  it("reports its kind", () => {
    assert.equal(backend.kind, "classic");
  });

  it("parses with parent pointers set", () => {
    const sourceFile = backend.parse("probe.ts", "export const a = 1;");
    const statement = sourceFile.statements[0];
    assert.ok(statement);
    assert.equal(statement.parent, sourceFile);
  });

  it("transpiles a config module to ESM without diagnostics", () => {
    const result = backend.transpileConfig("const port: number = 3000;\nexport default { port };\n", "barrits.config.ts");
    assert.equal(result.diagnostic, undefined);
    assert.match(result.outputText, /export default \{ port \}/);
    assert.doesNotMatch(result.outputText, /: number/);
  });

  it("flattens the first transpile diagnostic to text", () => {
    const result = backend.transpileConfig("export default {", "broken.config.ts");
    assert.equal(typeof result.diagnostic, "string");
    assert.ok(result.diagnostic && result.diagnostic.length > 0);
  });

  it("returns the JSDoc attached to a node with the closest block last", () => {
    const statement = firstStatement("/** first */\n/** second */\nexport const a = 1;");
    assert.equal(backend.jsDocOf(statement).at(-1)?.comment, "second");
    assert.deepEqual(backend.jsDocOf(firstStatement("export const a = 1;")), []);
  });

  it("detects the export modifier", () => {
    assert.equal(backend.isExported(firstStatement("export const a = 1;")), true);
    assert.equal(backend.isExported(firstStatement("const a = 1;")), false);
    assert.equal(backend.isExported(firstStatement("a();")), false);
  });

  it("detects const declaration lists", () => {
    const listOf = (source: string): Ast.VariableDeclarationList => {
      const statement = firstStatement(source);
      assert.ok(backend.is.isVariableStatement(statement));
      return statement.declarationList;
    };
    assert.equal(backend.isConstDeclarationList(listOf("const a = 1;")), true);
    assert.equal(backend.isConstDeclarationList(listOf("let a = 1;")), false);
    assert.equal(backend.isConstDeclarationList(listOf("var a = 1;")), false);
  });

  it("exposes the node guards the AST layer uses", () => {
    const statement = firstStatement("export function f() {}");
    assert.equal(backend.is.isFunctionDeclaration(statement), true);
    assert.equal(backend.is.isClassDeclaration(statement), false);
  });

  it("dispose is a no-op that can be called repeatedly", () => {
    backend.dispose();
    backend.dispose();
    assert.equal(backend.parse("after-dispose.ts", "const a = 1;").statements.length, 1);
  });
});

describe("backend selection", () => {
  it("resolves the classic backend for TypeScript 5/6", async () => {
    const resolved = await resolveTypeScriptBackend(typescript, () => Promise.reject(new Error("not needed")));
    assert.equal(resolved.kind, "classic");
  });

  it("loads once and serves the same backend to synchronous helpers", async () => {
    const loaded = await loadTypeScriptBackend();
    assert.equal(isTypeScriptLoaded(), true);
    assert.equal(requireTypeScriptBackend(), loaded);
    assert.equal(await loadTypeScriptBackend(), loaded);
  });
});

describe("compiler coupling (ADR 0006)", () => {
  const sourceRoot = join(import.meta.dirname, "..", "src");
  const backendDir = join(sourceRoot, "barrits", "sdk", "ast", "backend");

  const listSources = async (dir: string): Promise<string[]> => {
    const entries = await readdir(dir, { withFileTypes: true });
    const nested = await Promise.all(
      entries.map((entry) => {
        const path = join(dir, entry.name);
        return entry.isDirectory() ? listSources(path) : Promise.resolve(entry.name.endsWith(".ts") ? [path] : []);
      }),
    );
    return nested.flat();
  };

  it("only the backend imports the typescript package or calls the compiler namespace", async () => {
    const offenders: string[] = [];
    for (const file of await listSources(sourceRoot)) {
      if (file.startsWith(backendDir)) {
        continue;
      }
      const text = await readFile(file, "utf8");
      if (/from\s+["']typescript["']/.test(text) || /\bts\.[A-Za-z]+/.test(text)) {
        offenders.push(relative(sourceRoot, file));
      }
    }
    assert.deepEqual(offenders, []);
  });
});
