import { getServerSession } from 'next-auth';
import authOptions from '@/lib/auth';
import { getDriveMediaPage, isDriveMediaKind, validMediaFolder } from '@/lib/driveMedia';

export const dynamic = 'force-dynamic';
const headers = { 'Cache-Control': 'private, no-store' };

export async function GET(request: Request) {
  const session = await getServerSession(authOptions);
  if (!session?.accessToken) return Response.json({ error: 'Unauthorized' }, { status: 401, headers });
  const params = new URL(request.url).searchParams;
  const kind = params.get('kind');
  const folder = params.get('folder') ?? undefined;
  const pageToken = params.get('page') ?? undefined;
  if (!isDriveMediaKind(kind) || (folder !== undefined && !validMediaFolder(folder)) ||
      (pageToken && (!folder || pageToken.length > 4096))) {
    return Response.json({ error: 'Invalid media request' }, { status: 400, headers });
  }
  try {
    return Response.json(await getDriveMediaPage(session.accessToken, kind, folder, pageToken), { headers });
  } catch {
    return Response.json({ error: 'Unable to read this Drive collection. Check your signed-in Google account or try again.' }, { status: 502, headers });
  }
}
