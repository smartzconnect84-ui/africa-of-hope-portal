// Shared helpers for the portal backup and restore scripts.
import path from "node:path";
import { Client } from "pg";

export async function loadEnv() {
  for (const file of [".env", ".env.local"]) {
    try {
      process.loadEnvFile(path.resolve(import.meta.dirname, "..", file));
    } catch {
      /* optional */
    }
  }
}

export function connectionString() {
  const url = (
    process.env.SUPABASE_DB_URL ??
    process.env.SUPABASE_DB ??
    process.env.DATABASE_URL ??
    ""
  ).trim();
  if (!url) {
    throw new Error("Missing SUPABASE_DB_URL or SUPABASE_DB. Set it in .env or the environment.");
  }
  return url;
}

export async function connect() {
  const client = new Client({ connectionString: connectionString(), ssl: { rejectUnauthorized: false } });
  await client.connect();
  return client;
}

export function qi(name) {
  return `"${String(name).replace(/"/g, '""')}"`;
}

export async function listPublicTables(client) {
  const result = await client.query(`
    select table_name
    from information_schema.tables
    where table_schema = 'public' and table_type = 'BASE TABLE'
    order by table_name
  `);
  return result.rows.map((row) => row.table_name);
}

export async function tableColumns(client, table, schema = "public") {
  const result = await client.query(
    `select column_name from information_schema.columns where table_schema = $1 and table_name = $2 order by ordinal_position`,
    [schema, table],
  );
  return result.rows.map((row) => row.column_name);
}

export async function tableJsonColumns(client, table, schema = "public") {
  const result = await client.query(
    `select column_name from information_schema.columns
     where table_schema = $1 and table_name = $2 and data_type in ('json', 'jsonb')`,
    [schema, table],
  );
  return new Set(result.rows.map((row) => row.column_name));
}

export function validateBackupShape(backup) {
  if (!backup || typeof backup !== "object") throw new Error("The backup file is not a JSON object.");
  if (backup.version !== 1) throw new Error(`Unsupported backup version: ${String(backup.version)}`);
  if (!backup.tables || typeof backup.tables !== "object" || Array.isArray(backup.tables)) {
    throw new Error("The backup file has no tables object.");
  }
  for (const [table, rows] of Object.entries(backup.tables)) {
    if (!Array.isArray(rows)) throw new Error(`Backup table ${table} is not an array.`);
    for (const row of rows) {
      if (!row || typeof row !== "object" || Array.isArray(row)) {
        throw new Error(`Backup table ${table} contains a row that is not an object.`);
      }
    }
  }
  return backup;
}

export function chunkRows(rows, size = 100) {
  const chunks = [];
  for (let i = 0; i < rows.length; i += size) chunks.push(rows.slice(i, i + size));
  return chunks;
}

export async function insertRows(client, qualifiedTable, rows, jsonColumns = new Set()) {
  for (const chunk of chunkRows(rows)) {
    const columns = Object.keys(chunk[0]);
    const params = [];
    const values = chunk.map((row, rowIndex) =>
      `(${columns
        .map((column, columnIndex) => {
          const value = row[column] ?? null;
          // node-postgres turns JS arrays into Postgres array literals, which is
          // wrong for a jsonb value that happens to be an array. Send JSON text.
          params.push(jsonColumns.has(column) && value !== null && typeof value === "object" ? JSON.stringify(value) : value);
          return `$${rowIndex * columns.length + columnIndex + 1}`;
        })
        .join(",")})`,
    );
    await client.query(
      `insert into ${qualifiedTable} (${columns.map(qi).join(",")}) values ${values.join(",")}`,
      params,
    );
  }
}
