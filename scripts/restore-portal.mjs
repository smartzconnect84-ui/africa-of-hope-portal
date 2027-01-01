#!/usr/bin/env node
/**
 * Restore a backup created by scripts/backup-portal.mjs.
 *
 * Default mode is a dry run: it checks the backup file against the live
 * schema and prints what would change, without writing anything.
 *
 * Usage:
 *   node scripts/restore-portal.mjs .local/backups/portal-<stamp>.json
 *   node scripts/restore-portal.mjs .local/backups/portal-<stamp>.json --confirm
 *
 * --confirm replaces the rows of every table present in the backup inside one
 * transaction. Stop other users before running it on production.
 */
import { readFile } from "node:fs/promises";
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
const filePath = process.argv[2];
const confirm = process.argv.includes("--confirm");

if (!filePath) {
  console.error("Usage: node scripts/restore-portal.mjs <backup.json> [--confirm]");
  process.exit(2);
}

let backup;
try {
  backup = validateBackupShape(JSON.parse(await readFile(path.resolve(filePath), "utf8")));
} catch (error) {
  console.error(`Invalid backup file: ${error.message}`);
  process.exit(2);
}

const tableNames = Object.keys(backup.tables);
const totalRows = tableNames.reduce((sum, table) => sum + backup.tables[table].length, 0);
let client;

try {
  client = await connect();

  // 1. Validate every table and column against the live database.
  const liveTables = new Set(
    (
      await client.query(
        `select table_name from information_schema.tables where table_schema = 'public' and table_type = 'BASE TABLE'`,
      )
    ).rows.map((row) => row.table_name),
  );
  for (const table of tableNames) {
    if (!liveTables.has(table)) throw new Error(`Table public.${table} is missing in this database.`);
    const liveColumns = new Set(await tableColumns(client, table));
    for (const row of backup.tables[table]) {
      for (const column of Object.keys(row)) {
        if (!liveColumns.has(column)) {
          throw new Error(`Column public.${table}.${column} from the backup is missing in this database.`);
        }
      }
    }
  }

  console.log(
    `Backup OK: ${tableNames.length} tables, ${totalRows} rows, created ${backup.createdAt ?? "unknown"}, ` +
      `${Array.isArray(backup.storageFiles) ? backup.storageFiles.length : 0} storage file records.`,
  );

  if (!confirm) {
    console.log("Dry run only. No data was changed.");
    console.log("Run again with --confirm to replace live rows with this backup inside one transaction.");
    process.exitCode = 0;
  } else {
    await client.query("begin");
    let replicaMode = false;
    try {
      await client.query("savepoint sr");
      try {
        await client.query("set local session_replication_role = replica");
        await client.query("release savepoint sr");
        replicaMode = true;
      } catch {
        await client.query("rollback to savepoint sr");
        await client.query("release savepoint sr");
      }

      const disabled = [];
      if (!replicaMode) {
        for (const table of tableNames) {
          try {
            await client.query(`alter table public.${qi(table)} disable trigger all`);
            disabled.push(table);
          } catch {
            /* will surface on the write below */
          }
        }
      }

      try {
        for (const table of tableNames) {
          await client.query(`delete from public.${qi(table)}`);
        }
        for (const table of tableNames) {
          const rows = backup.tables[table];
          if (!rows.length) continue;
          try {
            const jsonColumns = await tableJsonColumns(client, table);
            await insertRows(client, `public.${qi(table)}`, rows, jsonColumns);
          } catch (error) {
            throw new Error(`Restoring ${table} failed: ${error.message}`);
          }
        }
      } finally {
        if (!replicaMode) {
          for (const table of disabled) {
            await client.query(`alter table public.${qi(table)} enable trigger all`).catch(() => {});
          }
        }
      }

      for (const table of tableNames) {
        const expected = backup.tables[table].length;
        const got = Number((await client.query(`select count(*)::int as n from public.${qi(table)}`)).rows[0].n);
        if (got !== expected) throw new Error(`Row count mismatch for ${table}: expected ${expected}, got ${got}.`);
      }

      await client.query("commit");
      console.log(`Restore complete: ${tableNames.length} tables and ${totalRows} rows restored.`);
    } catch (error) {
      await client.query("rollback").catch(() => {});
      throw error;
    }
  }
} catch (error) {
  console.error(`Restore failed: ${error?.message ?? error}`);
  process.exitCode = 1;
} finally {
  await client?.end().catch(() => {});
}
