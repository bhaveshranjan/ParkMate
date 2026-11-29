import { readdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import pg from 'pg';

const { Pool } = pg;
const here = fileURLToPath(new URL('.', import.meta.url));
const migrationsDirectory = join(here, '..', 'database', 'migrations');
const connectionString =
  process.env.DATABASE_URL ??
  'postgresql://parkmate:parkmate_dev_password@localhost:5432/parkmate';

const pool = new Pool({ connectionString });

try {
  await pool.query(`
    CREATE TABLE IF NOT EXISTS schema_migrations (
      version text PRIMARY KEY,
      applied_at timestamptz NOT NULL DEFAULT now()
    )
  `);

  const files = (await readdir(migrationsDirectory))
    .filter((file) => file.endsWith('.sql'))
    .sort();

  for (const file of files) {
    const version = file.replace(/\.sql$/, '');
    const { rowCount } = await pool.query(
      'SELECT 1 FROM schema_migrations WHERE version = $1',
      [version],
    );

    if (rowCount) {
      continue;
    }

    const sql = await readFile(join(migrationsDirectory, file), 'utf8');
    const client = await pool.connect();

    try {
      await client.query('BEGIN');
      await client.query(sql);
      await client.query(
        'INSERT INTO schema_migrations (version) VALUES ($1)',
        [version],
      );
      await client.query('COMMIT');
      console.log(`Applied migration ${version}`);
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
  }
} finally {
  await pool.end();
}
