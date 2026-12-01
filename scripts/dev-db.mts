/**
 * Starts the local embedded PostgreSQL, applies bootstrap + migrations + seed
 * (idempotent) and keeps running. Usage: pnpm db:dev
 */
import {
  startEmbeddedPostgres,
  applyBootstrapSql,
  applyMigrations,
  applySeedSql,
} from '../tests/helpers/embedded-pg-runner.ts';

const handle = await startEmbeddedPostgres();
const { rows } = await handle.pool.query(
  "SELECT to_regclass('supabase_migrations.schema_migrations') AS t",
);
if (!rows[0].t) {
  await applyBootstrapSql(handle.pool);
}
const applied = await applyMigrations(handle.pool);
if (applied.length) {
  await applySeedSql(handle.pool);
}
console.log(
  `[db:dev] ready on ${handle.config.host}:${handle.config.port} (applied ${applied.length} new migrations)`,
);

const shutdown = async () => {
  await handle.stop();
  process.exit(0);
};
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
setInterval(() => undefined, 1 << 30);
