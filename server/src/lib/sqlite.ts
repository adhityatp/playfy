import { createRequire } from "node:module";

/**
 * tsup/esbuild rewrites `import ... from "node:sqlite"` to the bare package name
 * "sqlite" (unknown-builtin handling), which breaks at runtime. Loading it through
 * createRequire keeps the specifier untouched in the bundle.
 */
const nodeRequire = createRequire(import.meta.url);
const sqlite = nodeRequire("node:sqlite") as typeof import("node:sqlite");

export const DatabaseSync = sqlite.DatabaseSync;
export type Database = InstanceType<typeof sqlite.DatabaseSync>;
export type Statement = ReturnType<Database["prepare"]>;
