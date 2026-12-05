import 'server-only';
import pg from 'pg';

const globalForPool = globalThis as unknown as { __school360Pool?: pg.Pool };

/**
 * Server-only DB pool. Uses DATABASE_URL, falling back to the local embedded
 * Postgres used in development (see scripts/dev-db.mts).
 */
export function getPool(): pg.Pool {
  if (!globalForPool.__school360Pool) {
    const url = process.env['DATABASE_URL'];
    const isRemote = Boolean(url && !url.includes('localhost') && !url.includes('127.0.0.1'));
    globalForPool.__school360Pool = url
      ? new pg.Pool({
          connectionString: url,
          max: 10,
          ...(isRemote ? { ssl: { rejectUnauthorized: false } } : {}),
        })
      : new pg.Pool({
          host: process.env['EMBEDDED_PG_HOST'] ?? '127.0.0.1',
          port: Number(process.env['EMBEDDED_PG_PORT'] ?? 54322),
          user: process.env['EMBEDDED_PG_USER'] ?? 'postgres',
          password: process.env['EMBEDDED_PG_PASSWORD'] ?? 'postgres',
          database: process.env['EMBEDDED_PG_DB'] ?? 'postgres',
          max: 5,
        });
  }
  return globalForPool.__school360Pool;
}

export interface SystemStatus {
  connected: boolean;
  error?: string;
  tables: { name: string; rls: boolean; policies: number }[];
  migrations: string[];
  roles: { key: string; scope: string | null }[];
  counts: { schools: number; permissions: number; roles: number; policies: number };
}

export async function getSystemStatus(): Promise<SystemStatus> {
  const empty: SystemStatus = {
    connected: false,
    tables: [],
    migrations: [],
    roles: [],
    counts: { schools: 0, permissions: 0, roles: 0, policies: 0 },
  };
  try {
    const pool = getPool();
    const tables = await pool.query<{ name: string; rls: boolean; policies: string }>(
      `select t.tablename as name, t.rowsecurity as rls,
              (select count(*) from pg_policies p where p.schemaname = t.schemaname and p.tablename = t.tablename) as policies
         from pg_tables t where t.schemaname = 'public' order by t.tablename`,
    );
    const migrations = await pool.query<{ name: string }>(
      'select name from supabase_migrations.schema_migrations order by version',
    );
    const counts = await pool.query<{
      schools: string;
      permissions: string;
      roles: string;
      policies: string;
    }>(
      `select (select count(*) from schools where deleted_at is null) as schools,
              (select count(*) from permissions) as permissions,
              (select count(*) from roles) as roles,
              (select count(*) from pg_policies where schemaname = 'public') as policies`,
    );
    const roles = await pool.query<{ key: string; scope: string | null }>(
      `select key, scope::text as scope from roles order by scope, key`,
    );
    const c = counts.rows[0]!;
    return {
      connected: true,
      tables: tables.rows.map((r) => ({ name: r.name, rls: r.rls, policies: Number(r.policies) })),
      migrations: migrations.rows.map((r) => r.name),
      roles: roles.rows,
      counts: {
        schools: Number(c.schools),
        permissions: Number(c.permissions),
        roles: Number(c.roles),
        policies: Number(c.policies),
      },
    };
  } catch (err) {
    return { ...empty, error: err instanceof Error ? err.message : 'Database unavailable' };
  }
}
