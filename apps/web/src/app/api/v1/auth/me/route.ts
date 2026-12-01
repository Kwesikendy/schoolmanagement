import { apiOk, requireApiAuth } from '@/lib/api-helpers';

export async function GET() {
  const auth = await requireApiAuth();
  if (auth.response) return auth.response;
  return apiOk(auth.session);
}
