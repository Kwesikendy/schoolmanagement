import { getPool } from '@/lib/db';
import { apiError, apiOk } from '@/lib/api-helpers';

export async function GET() {
  try {
    await getPool().query('SELECT 1');
    return apiOk({ status: 'healthy', database: 'connected' });
  } catch {
    return apiError(503, 'ERR_SERVICE_UNAVAILABLE', 'Database health check failed.');
  }
}
