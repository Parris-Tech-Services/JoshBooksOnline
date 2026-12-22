import { createHash } from 'node:crypto';
import type { DriveMediaItem, DriveMediaKind, DriveMediaPage } from '@/types/driveMedia';

const FOLDER = 'application/vnd.google-apps.folder';
const SHORTCUT = 'application/vnd.google-apps.shortcut';
const API = 'https://www.googleapis.com/drive/v3/files';
const ID = /^[A-Za-z0-9_-]{10,200}$/;

// Identify the requested private collections without publishing their raw Drive
// IDs or filenames. Discovery and all reads use the signed-in user's token.
const ROOTS = {
  music: [
    { name: 'Music', label: 'Music 1', digest: '3ef546954ebdf9914f73720711dd9f1557c77b502fd227cd425c86b0a97e42f5' },
    { name: 'Music', label: 'Music 2', digest: '82654211d5bd2881154fecd802e4247195c4903018e94836be36481892a6f688' },
  ],
  movies: [
    { name: 'movies', label: 'Movies', digest: '5a40743c93e04fd7d4d4aab18e7a1318105623bbbbdf12991535ce233cdc7734' },
  ],
} as const;

interface DriveFile {
  id?: string;
  name?: string;
  mimeType?: string;
  shortcutDetails?: { targetId?: string; targetMimeType?: string };
}
interface DriveList { files?: DriveFile[]; nextPageToken?: string; incompleteSearch?: boolean }

export function isDriveMediaKind(value: string | null): value is DriveMediaKind {
  return value === 'music' || value === 'movies';
}

export function validMediaFolder(value: string): boolean {
  return ID.test(value);
}

function extensionMime(name: string): string | undefined {
  const extension = name.toLowerCase().split('.').pop();
  const mimes: Record<string, string> = {
    mp3: 'audio/mpeg', m4a: 'audio/mp4', m4b: 'audio/mp4', aac: 'audio/aac',
    ogg: 'audio/ogg', opus: 'audio/ogg', wav: 'audio/wav', flac: 'audio/flac',
    wma: 'audio/x-ms-wma', mp4: 'video/mp4', m4v: 'video/mp4', webm: 'video/webm',
    mkv: 'video/x-matroska', avi: 'video/x-msvideo', mov: 'video/quicktime',
    mpg: 'video/mpeg', mpeg: 'video/mpeg', wmv: 'video/x-ms-wmv',
    amv: 'video/x-amv', '3gp': 'video/3gpp',
  };
  return extension && Object.hasOwn(mimes, extension) ? mimes[extension] : undefined;
}

export function toDriveMediaItem(file: DriveFile, kind: DriveMediaKind): DriveMediaItem | null {
  const id = file.mimeType === SHORTCUT ? file.shortcutDetails?.targetId : file.id;
  const rawMime = file.mimeType === SHORTCUT ? file.shortcutDetails?.targetMimeType : file.mimeType;
  const name = file.name;
  if (!id || !ID.test(id) || !name) return null;
  if (rawMime === FOLDER) return { id, name, type: 'folder' };
  const mime = rawMime && /^(audio|video)\/[a-z0-9.+-]+$/i.test(rawMime)
    ? rawMime.toLowerCase()
    : extensionMime(name);
  if (mime?.startsWith('video/')) return { id, name, type: 'video', mime };
  if (kind === 'music' && mime?.startsWith('audio/')) return { id, name, type: 'audio', mime };
  return null;
}

async function driveList(token: string, q: string, pageToken?: string): Promise<DriveList> {
  const params = new URLSearchParams({
    q, fields: 'nextPageToken,incompleteSearch,files(id,name,mimeType,shortcutDetails)',
    pageSize: '200', supportsAllDrives: 'true', includeItemsFromAllDrives: 'true',
    orderBy: 'folder,name_natural',
  });
  if (pageToken) params.set('pageToken', pageToken);
  const response = await fetch(API + '?' + params, {
    headers: { Authorization: 'Bearer ' + token }, cache: 'no-store',
  });
  if (!response.ok) throw new Error('Drive listing failed (' + response.status + ')');
  const result = await response.json() as DriveList;
  if (result.incompleteSearch) throw new Error('Drive returned an incomplete listing');
  return result;
}

async function discoverRoots(token: string, kind: DriveMediaKind): Promise<DriveMediaPage> {
  const expected = ROOTS[kind];
  const found = new Map<string, DriveMediaItem>();
  const name = expected[0].name;
  let pageToken: string | undefined;
  for (let i = 0; i < 20; i++) {
    const page = await driveList(token, "trashed = false and mimeType = '" + FOLDER + "' and name = '" + name + "'", pageToken);
    for (const file of page.files ?? []) {
      if (!file.id || !ID.test(file.id)) continue;
      const digest = createHash('sha256').update(file.id).digest('hex');
      const root = expected.find((entry) => entry.digest === digest);
      if (root) found.set(root.label, { id: file.id, name: root.label, type: 'folder' });
    }
    pageToken = page.nextPageToken;
    if (!pageToken || found.size === expected.length) break;
  }
  return {
    items: expected.flatMap((entry) => {
      const item = found.get(entry.label);
      return item ? [item] : [];
    }),
    missing: expected.filter((entry) => !found.has(entry.label)).map((entry) => entry.label),
  };
}

export async function getDriveMediaPage(
  token: string, kind: DriveMediaKind, folder?: string, pageToken?: string,
): Promise<DriveMediaPage> {
  if (!folder) return discoverRoots(token, kind);
  if (!validMediaFolder(folder)) throw new Error('Invalid folder');
  // Validate folder access explicitly: Drive list can otherwise report an
  // inaccessible parent as an empty result.
  const response = await fetch(API + '/' + encodeURIComponent(folder) + '?fields=mimeType,trashed&supportsAllDrives=true', {
    headers: { Authorization: 'Bearer ' + token }, cache: 'no-store',
  });
  if (!response.ok) throw new Error('Drive folder unavailable (' + response.status + ')');
  const metadata = await response.json() as { mimeType?: string; trashed?: boolean };
  if (metadata.mimeType !== FOLDER || metadata.trashed) throw new Error('Drive folder unavailable');
  const page = await driveList(token, "'" + folder + "' in parents and trashed = false", pageToken);
  const items = new Map<string, DriveMediaItem>();
  for (const file of page.files ?? []) {
    const item = toDriveMediaItem(file, kind);
    if (item) items.set(item.id, item);
  }
  return { items: [...items.values()], nextPageToken: page.nextPageToken };
}
