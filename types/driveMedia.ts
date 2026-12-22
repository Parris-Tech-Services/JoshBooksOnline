export type DriveMediaKind = 'music' | 'movies';

export interface DriveMediaItem {
  id: string;
  name: string;
  type: 'folder' | 'audio' | 'video';
  mime?: string;
}

export interface DriveMediaPage {
  items: DriveMediaItem[];
  nextPageToken?: string;
  missing?: string[];
}
