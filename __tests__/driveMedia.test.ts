/** @jest-environment node */
import { toDriveMediaItem, isDriveMediaKind, validMediaFolder, getDriveMediaPage } from '@/lib/driveMedia';

describe('private Drive media library', () => {
  const id = 'syntheticFile123';
  it('keeps folders navigable in either library', () => {
    const file = { id, name: 'Artist / Album', mimeType: 'application/vnd.google-apps.folder' };
    expect(toDriveMediaItem(file, 'music')).toEqual({ id, name: file.name, type: 'folder' });
    expect(toDriveMediaItem(file, 'movies')?.type).toBe('folder');
  });
  it('supports audio and music video without mixing audio into movies', () => {
    expect(toDriveMediaItem({ id, name: 'Track.mp3', mimeType: 'application/octet-stream' }, 'music')?.mime).toBe('audio/mpeg');
    expect(toDriveMediaItem({ id, name: 'Track.mp3', mimeType: 'audio/mpeg' }, 'movies')).toBeNull();
    expect(toDriveMediaItem({ id, name: 'Video.mp4', mimeType: 'video/mp4' }, 'music')?.type).toBe('video');
    expect(toDriveMediaItem({ id, name: 'Film.mkv' }, 'movies')?.type).toBe('video');
  });
  it('follows media shortcuts and rejects unsupported or malformed items', () => {
    expect(toDriveMediaItem({ id, name: 'Song', mimeType: 'application/vnd.google-apps.shortcut', shortcutDetails: { targetId: 'syntheticTarget1', targetMimeType: 'audio/mpeg' } }, 'music')?.id).toBe('syntheticTarget1');
    expect(toDriveMediaItem({ id, name: 'Notes.pdf', mimeType: 'application/pdf' }, 'music')).toBeNull();
    expect(toDriveMediaItem({ id: "../unsafe-id", name: 'Track.mp3' }, 'music')).toBeNull();
    expect(validMediaFolder("' in parents")).toBe(false);
    expect(isDriveMediaKind('ebooks')).toBe(false);
  });
});

describe('authenticated Drive collection reads', () => {
  const folder = 'syntheticFolder123';
  const file = 'syntheticTrack123';
  const mimeType = 'application/vnd.google-apps.folder';
  const reply = (body: unknown, status = 200) =>
    new Response(JSON.stringify(body), { status });
  let fetchMock: jest.SpyInstance;
  beforeEach(() => { fetchMock = jest.spyOn(globalThis, 'fetch'); });
  afterEach(() => { jest.restoreAllMocks(); });

  it('paginates collection discovery and reports missing private roots', async () => {
    fetchMock.mockResolvedValueOnce(reply({ files: [{ id: 'unrelatedFolder123', name: 'Music' }, {}], nextPageToken: 'next' }));
    fetchMock.mockResolvedValueOnce(reply({ files: [] }));
    expect(await getDriveMediaPage('synthetic-token', 'music')).toEqual({
      items: [], missing: ['Music 1', 'Music 2'],
    });
    expect(fetchMock).toHaveBeenCalledTimes(2);
    const [url, options] = fetchMock.mock.calls[1];
    expect(new URL(url).searchParams.get('pageToken')).toBe('next');
    expect(options.headers.Authorization).toBe('Bearer synthetic-token');
    expect(options.cache).toBe('no-store');
  });

  it('lists authorized folder contents, filters nonmedia, deduplicates and returns a next-page token', async () => {
    fetchMock.mockResolvedValueOnce(reply({ mimeType, trashed: false }));
    fetchMock.mockResolvedValueOnce(reply({
      files: [
        { id: file, name: 'Track.mp3', mimeType: 'audio/mpeg' },
        { id: 'shortcutTrack123', name: 'Track.mp3', mimeType: 'application/vnd.google-apps.shortcut', shortcutDetails: { targetId: file, targetMimeType: 'audio/mpeg' } },
        { id: 'syntheticNotes123', name: 'Notes.pdf', mimeType: 'application/pdf' },
        { id: 'syntheticAlbum123', name: 'Album', mimeType },
      ], nextPageToken: 'another-page',
    }));
    expect(await getDriveMediaPage('synthetic-token', 'music', folder, 'previous-page')).toEqual({
      items: [{ id: file, name: 'Track.mp3', type: 'audio', mime: 'audio/mpeg' }, { id: 'syntheticAlbum123', name: 'Album', type: 'folder' }],
      nextPageToken: 'another-page',
    });
    expect(new URL(fetchMock.mock.calls[1][0]).searchParams.get('q')).toBe("'" + folder + "' in parents and trashed = false");
    expect(new URL(fetchMock.mock.calls[1][0]).searchParams.get('pageToken')).toBe('previous-page');
  });

  it('distinguishes inaccessible, trashed and non-folder items from empty collections', async () => {
    fetchMock.mockResolvedValueOnce(reply({}, 403));
    await expect(getDriveMediaPage('token', 'music', folder)).rejects.toThrow('Drive folder unavailable (403)');
    fetchMock.mockResolvedValueOnce(reply({ mimeType, trashed: true }));
    await expect(getDriveMediaPage('token', 'music', folder)).rejects.toThrow('Drive folder unavailable');
    fetchMock.mockResolvedValueOnce(reply({ mimeType: 'audio/mpeg' }));
    await expect(getDriveMediaPage('token', 'music', folder)).rejects.toThrow('Drive folder unavailable');
    await expect(getDriveMediaPage('token', 'music', "' in parents")).rejects.toThrow('Invalid folder');
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });

  it('reports upstream errors and incomplete searches rather than claiming an empty library', async () => {
    fetchMock.mockResolvedValueOnce(reply({}, 429));
    await expect(getDriveMediaPage('token', 'movies')).rejects.toThrow('Drive listing failed (429)');
    fetchMock.mockResolvedValueOnce(reply({ incompleteSearch: true }));
    await expect(getDriveMediaPage('token', 'movies')).rejects.toThrow('Drive returned an incomplete listing');
  });

  it('allows a genuinely empty accessible folder', async () => {
    fetchMock.mockResolvedValueOnce(reply({ mimeType }));
    fetchMock.mockResolvedValueOnce(reply({}));
    expect(await getDriveMediaPage('token', 'movies', folder)).toEqual({ items: [], nextPageToken: undefined });
  });
});
