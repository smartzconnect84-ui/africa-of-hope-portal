#!/usr/bin/env node
/**
 * Full logical backup of the portal's public tables plus the storage file
 * register. Writes a JSON file to .local/backups/ and records the run in
 * public.backup_runs so admins can see the last backup status.
 *
 * Usage:
 *   node scripts/backup-portal.mjs
 *   node scripts/backup-portal.mjs --scheduled
 */
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { connect, listPublicTables, loadEnv, qi, tableColumns } from "./backup-lib.mjs";

await loadEnv();
const scheduled = process.argv.includes("--scheduled");
const kind = scheduled ? "scheduled" : "manual";
const outDir = path.resolve(import.meta.dirname, "..", ".local", "backups");
const stamp = new Date().toISOString().replace(/[:.]/g, "-");
const fileName = `portal-${stamp}.json`;

const counts = {};
let bytes = 0;
let client;

async function recordRun(run) {
  if (!client) return;
  try {
    await client.query(
      `insert into public.backup_runs (kind, status, table_counts, file_bytes, file_name, note)
       values ($1, $2, $3::jsonb, $4, $5, $6)`,
      [run.kind, run.status, JSON.stringify(run.counts ?? {}), run.bytes ?? 0, run.fileName ?? "", run.note ?? ""],
    );
  } catch (error) {
    console.warn(`Could not record backup status: ${error.message}`);
  }
}

try {
  await mkdir(outDir, { recursive: true });
  client = await connect();
  const tables = await listPublicTables(client);
  const data = {};
  const columns = {};

  for (const table of tables) {
    columns[table] = await tableColumns(client, table);
    const result = await client.query(
      `select coalesce(json_agg(row_to_json(t)), '[]'::json) as rows from public.${qi(table)} t`,
    );
    const rows = result.rows[0]?.rows ?? [];
    data[table] = rows;
    counts[table] = Array.isArray(rows) ? rows.length : 0;
  }

  let storageFiles = [];
  let storageNote = "";
  try {
    const result = await client.query(`
      select bucket_id, name, owner, created_at, updated_at,
             (metadata->>'size')::bigint as size,
             metadata->>'mimetype' as mimetype
      from storage.objects
      order by bucket_id, name
    `);
    storageFiles = result.rows;
  } catch (error) {
    storageNote = `Storage file register unavailable: ${error.message}`;
  }

  const payload = {
    version: 1,
    createdAt: new Date().toISOString(),
    projectRef: "gatnzfjpuokopqyksqoy",
    tables: data,
    columns,
    storageFiles,
    note: storageNote,
  };
  const json = JSON.stringify(payload);
  await writeFile(path.join(outDir, fileName), json);
  bytes = Buffer.byteLength(json);

  const totalRows = Object.values(counts).reduce((sum, value) => sum + value, 0);
  const note = [
    `${storageFiles.length} storage file records`,
    storageNote,
  ].filter(Boolean).join("; ");

  await recordRun({ kind, status: "success", counts, bytes, fileName, note });
  console.log(
    `Backup complete: ${path.join(outDir, fileName)} (${(bytes / 1024).toFixed(1)} kB, ` +
      `${tables.length} tables, ${totalRows} rows, ${storageFiles.length} storage file records)`,
  );
} catch (error) {
  await recordRun({
    kind,
    status: "failed",
    counts,
    bytes,
    fileName: "",
    note: String(error?.message ?? error).slice(0, 500),
  });
  console.error(`Backup failed: ${error?.message ?? error}`);
  process.exitCode = 1;
} finally {
  await client?.end().catch(() => {});
}
