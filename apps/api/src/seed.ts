import { mkdir, readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { openDatabase } from "./runtime";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../..");
const { values } = parseArgs({ options: { database: { type: "string" } } });
const databasePath = values.database ?? path.join(root, "tmp/local/tpqr.sqlite");
if (!databasePath.trim()) throw new Error("--database requires a path");
await mkdir(path.dirname(databasePath), { recursive: true });
const database = openDatabase(databasePath);
const sql = await readFile(path.join(root, "infra/database/seed/local.sql"), "utf8");
await database.exec(sql);
database.close();
console.log(`seeded ${databasePath}`);
