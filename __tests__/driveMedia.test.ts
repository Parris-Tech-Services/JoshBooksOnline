import { toDriveMediaItem, isDriveMediaKind, validMediaFolder } from '@/lib/driveMedia';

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
