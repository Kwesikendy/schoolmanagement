import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';
import EmbeddedPostgres from 'embedded-postgres';
import pg from 'pg';
import type { Pool as PoolType, PoolClient } from 'pg';

const { Pool, Client } = pg;

const here = path.dirname(fileURLToPath(import.meta.url));
export const REPO_ROOT = path.resolve(here, '..', '..');

export interface EmbeddedPgConfig {
  host: string;
  port: number;
  database: string;
  user: string;
  password: string;
  databaseDir: string;
}

export interface EmbeddedPgHandle {
  config: EmbeddedPgConfig;
  pool: PoolType;
  ownsCluster: boolean;
  stop: () => Promise<void>;
}

export type DbRole = 'anon' | 'authenticated' | 'service_role';

export interface JwtClaimsInput {
  sub?: string;
  role: DbRole;
  email?: string;
  aud?: string;
  [key: string]: unknown;
}

const VALID_ROLES: readonly DbRole[] = ['anon', 'authenticated', 'service_role'];

export function loadTestEnv(repoRoot: string = REPO_ROOT): void {
  dotenv.config({ path: path.join(repoRoot, '.env.local'), override: false, quiet: true });
  dotenv.config({ path: path.join(repoRoot, '.env'), override: false, quiet: true });
}

export function resolveEmbeddedPgConfig(overrides: Partial<EmbeddedPgConfig> = {}): EmbeddedPgConfig {
  loadTestEnv();
  return {
    host: process.env['EMBEDDED_PG_HOST'] ?? '127.0.0.1',
    port: Number(process.env['EMBEDDED_PG_PORT'] ?? 54322),
    database: process.env['EMBEDDED_PG_DB'] ?? 'postgres',
    user: process.env['EMBEDDED_PG_USER'] ?? 'postgres',
    password: process.env['EMBEDDED_PG_PASSWORD'] ?? 'postgres',
    databaseDir: path.resolve(REPO_ROOT, process.env['EMBEDDED_PG_DATA_DIR'] ?? '.embedded-postgres'),
    ...overrides,
  };
}

async function probe(cfg: EmbeddedPgConfig): Promise<boolean> {
  const client = new Client({
    host: cfg.host,
    port: cfg.port,
    database: cfg.database,
    user: cfg.user,
    password: cfg.password,
    connectionTimeoutMillis: 1500,
  });
  try {
    await client.connect();
    await client.query('SELECT 1');
    return true;
  } catch {
    return false;
  } finally {
    await client.end().catch(() => undefined);
  }
}

export async function startEmbeddedPostgres(
  overrides: Partial<EmbeddedPgConfig> = {},
): Promise<EmbeddedPgHandle> {
  const config = resolveEmbeddedPgConfig(overrides);
  let instance: EmbeddedPostgres | null = null;
  let ownsCluster = false;

  if (!(await probe(config))) {
    instance = new EmbeddedPostgres({
      databaseDir: config.databaseDir,
      port: config.port,
      user: config.user,
      password: config.password,
      authMethod: 'password',
      persistent: true,
      autoRehydrateSymlinks: true,
      initdbFlags: ['--encoding=UTF8', '--locale=C'],
      onLog: () => undefined,
      onError: (e: unknown) => console.error('[embedded-pg]', e),
    });
    if (!fs.existsSync(path.join(config.databaseDir, 'PG_VERSION'))) {
      await instance.initialise();
    }
    await instance.start();
    ownsCluster = true;
  }

  const pool = new Pool({
    host: config.host,
    port: config.port,
    database: config.database,
    user: config.user,
    password: config.password,
    max: 10,
  });
  await pool.query('SELECT 1');

  return {
    config,
    pool,
    ownsCluster,
    stop: async () => {
      await pool.end();
      if (ownsCluster && instance) await instance.stop();
    },
  };
}

export async function applyBootstrapSql(pool: PoolType): Promise<void> {
  const sql = fs.readFileSync(path.join(here, 'supabase-pg-bootstrap.sql'), 'utf8');
  await pool.query(sql);
}

export async function applyMigrations(
  pool: PoolType,
  options: { migrationsDir?: string } = {},
): Promise<string[]> {
  const dir = options.migrationsDir ?? path.join(REPO_ROOT, 'supabase', 'migrations');
  const files = fs
    .readdirSync(dir)
    .filter((f) => f.endsWith('.sql'))
    .sort((a, b) => a.localeCompare(b, 'en'));
  const applied: string[] = [];
  for (const file of files) {
    const version = file.split('_')[0] ?? file;
    const { rowCount } = await pool.query(
      'SELECT 1 FROM supabase_migrations.schema_migrations WHERE version = $1',
      [version],
    );
    if (rowCount) continue;
    const sql = fs.readFileSync(path.join(dir, file), 'utf8');
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      await client.query(sql);
      await client.query(
        'INSERT INTO supabase_migrations.schema_migrations (version, name) VALUES ($1, $2)',
        [version, file],
      );
      await client.query('COMMIT');
      applied.push(file);
    } catch (err) {
      await client.query('ROLLBACK').catch(() => undefined);
      throw new Error(`Migration ${file} failed: ${err instanceof Error ? err.message : String(err)}`);
    } finally {
      client.release();
    }
  }
  return applied;
}

export async function applySeedSql(pool: PoolType, seedPath?: string): Promise<void> {
  const sql = fs.readFileSync(seedPath ?? path.join(REPO_ROOT, 'supabase', 'seed.sql'), 'utf8');
  await pool.query(sql);
}

export async function resetDatabase(
  pool: PoolType,
  options: { withSeed?: boolean } = {},
): Promise<{ appliedMigrations: string[] }> {
  await pool.query(
    'DROP SCHEMA IF EXISTS public, auth, storage, supabase_migrations CASCADE; CREATE SCHEMA public;',
  );
  await applyBootstrapSql(pool);
  const appliedMigrations = await applyMigrations(pool);
  if (options.withSeed ?? true) await applySeedSql(pool);
  return { appliedMigrations };
}

/** Runs `fn` in a transaction as the given DB role with JWT claims (real RLS enforcement). */
export async function withRlsContext<T>(
  pool: PoolType,
  claims: JwtClaimsInput,
  fn: (client: PoolClient) => Promise<T>,
  options: { commit?: boolean } = {},
): Promise<T> {
  if (!VALID_ROLES.includes(claims.role)) throw new Error(`Invalid role: ${String(claims.role)}`);
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await client.query(`SET LOCAL ROLE ${claims.role}`);
    await client.query("SELECT set_config('request.jwt.claims', $1, true)", [JSON.stringify(claims)]);
    await client.query("SELECT set_config('request.jwt.claim.sub', $1, true)", [claims.sub ?? '']);
    await client.query("SELECT set_config('request.jwt.claim.role', $1, true)", [claims.role]);
    const result = await fn(client);
    await client.query(options.commit === false ? 'ROLLBACK' : 'COMMIT');
    return result;
  } catch (err) {
    await client.query('ROLLBACK').catch(() => undefined);
    throw err;
  } finally {
    client.release();
  }
}
