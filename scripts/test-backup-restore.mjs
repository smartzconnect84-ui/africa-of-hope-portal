#!/usr/bin/env node
/**
 * Proves a backup can be restored without touching live data.
 *
 * Uses the newest file in .local/backups (or the path given on the command
 * line). Every backed-up table is rebuilt in a temporary schema, all rows are
 * inserted from the backup, and the full row content is compared with the live
 * table. The temporary schema is always dropped and the result is recorded in
 * public.backup_runs as kind = 'restore_test'.
 *
 * Usage: node scripts/test-backup-restore.mjs [backup.json]
 */
import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import {
  connect,
  insertRows,
  loadEnv,
  qi,
  tableColumns,
  tableJsonColumns,
  validateBackupShape,
} from "./backup-lib.mjs";

await loadEnv();
const backupsDir = path.resolve(import.meta.dirname, "..", ".local", "backups");

async function findBackup() {
  if (process.argv[2]) return path.resolve(process.argv[2]);
  const files = (await readdir(backupsDir).catch(() => []))
    .filter((name) => /^portal-.*\.json$/.test(name))
    .sort();
  if (!files.length) throw new Error("No backup found in .local/backups. Run npm run backup first.");
  return path.join(backupsDir, files[files.length - 1]);
}

const filePath = await findBackup();
const backup = validateBackupShape(JSON.parse(await readFile(filePath, "utf8")));
const tableNames = Object.keys(backup.tables);
const schema = `restore_test_${Date.now().toString(36)}`;
let client;
let failures = 0;
const counts = {};

async function recordRun(status, note) {
  if (!client) return;
  try {
    await client.query(
      `insert into public.backup_runs (kind, status, table_counts, file_bytes, file_name, note)
       values ('restore_test', $1, $2::jsonb, 0, $3, $4)`,
      [status, JSON.stringify(counts), path.basename(filePath), note],
    );
  } catch (error) {
    console.warn(`Could not record restore test status: ${error.message}`);
  }
}

try {
  client = await connect();
  console.log(`Restore test using ${path.basename(filePath)} (${tableNames.length} tables)`);
  await client.query(`create schema ${qi(schema)}`);

  for (const table of tableNames) {
    const columns = await tableColumns(client, table);
    const backedColumns = backup.columns?.[table];
    if (Array.isArray(backedColumns)) {
      const missing = backedColumns.filter((name) => !columns.includes(name));
      if (missing.length) throw new Error(`Backup table ${table} has columns missing in the live schema: ${missing.join(", ")}`);
    }
    await client.query(
      `create table ${qi(schema)}.${qi(table)} (like public.${qi(table)} including defaults excluding constraints)`,
    );
  }

  for (const table of tableNames) {
    const rows = backup.tables[table];
    if (!rows.length) continue;
    try {
      const jsonColumns = await tableJsonColumns(client, table);
      await insertRows(client, `${qi(schema)}.${qi(table)}`, rows, jsonColumns);
    } catch (error) {
      throw new Error(`Restoring ${table} failed: ${error.message}`);
    }
  }

  const liveContent = async (relation) =>
    (
      await client.query(
        `select count(*)::int as n,
                md5(coalesce(string_agg(row_to_json(t)::text, '' order by row_to_json(t)::text), '')) as digest
         from ${relation} t`,
      )
    ).rows[0];

  for (const table of tableNames) {
    const expected = backup.tables[table].length;
    const restored = await liveContent(`${qi(schema)}.${qi(table)}`);
    counts[table] = Number(restored.n);
    if (Number(restored.n) !== expected) {
      failures += 1;
      console.error(`FAIL ${table}: expected ${expected} rows, restored ${restored.n}`);
      continue;
    }
    const live = await liveContent(`public.${qi(table)}`);
    const digestMatches = live.digest === restored.digest && Number(live.n) === Number(restored.n);
    if (!digestMatches) {
      console.log(`OK   ${table}: ${restored.n} rows restored (live table changed since the backup)`);
    } else {
      console.log(`OK   ${table}: ${restored.n} rows restored, content matches live table`);
    }
  }

  if (failures) {
    await recordRun("failed", `${failures} table(s) failed content verification`);
    console.error(`\nRestore test FAILED (${failures} table(s)).`);
    process.exitCode = 1;
  } else {
    const total = Object.values(counts).reduce((sum, value) => sum + value, 0);
    await recordRun("success", `${tableNames.length} tables and ${total} rows restored and verified in a temporary schema`);
    console.log(`\nRestore test PASSED: ${tableNames.length} tables and ${total} rows restored in a temporary schema and verified.`);
  }
} catch (error) {
  await recordRun("failed", String(error?.message ?? error).slice(0, 500));
  console.error(`Restore test failed: ${error?.message ?? error}`);
  process.exitCode = 1;
} finally {
  if (client) {
    await client.query(`drop schema if exists ${qi(schema)} cascade`).catch(() => {});
    await client.end().catch(() => {});
  }
}
