'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import type { DriveMediaItem, DriveMediaKind, DriveMediaPage } from '@/types/driveMedia';

const button = 'rounded-xl bg-white/10 px-3 py-2 text-sm text-slate-100 hover:bg-white/20 disabled:opacity-40';

export default function DriveMediaBrowser({ kind, query }: { kind: DriveMediaKind; query: string }) {
  const [path, setPath] = useState<DriveMediaItem[]>([]);
  const [tokens, setTokens] = useState<string[]>([]);
  const [data, setData] = useState<DriveMediaPage | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [retry, setRetry] = useState(0);
  const [playing, setPlaying] = useState<DriveMediaItem | null>(null);
  const folder = path.at(-1)?.id;
  const pageToken = tokens.at(-1);

  useEffect(() => {
    const controller = new AbortController();
    const params = new URLSearchParams({ kind });
    if (folder) params.set('folder', folder);
    if (pageToken) params.set('page', pageToken);
    fetch('/api/library/drive-media?' + params, { signal: controller.signal, cache: 'no-store' })
      .then(async (response) => {
        const result = await response.json();
        if (!response.ok) throw new Error(result.error || 'Unable to read Drive');
        if (!controller.signal.aborted) { setData(result as DriveMediaPage); setError(null); setLoading(false); }
      })
      .catch((reason: unknown) => {
        if (!controller.signal.aborted) {
          setError(reason instanceof Error ? reason.message : 'Unable to read Drive');
          setLoading(false);
        }
      });
    return () => controller.abort();
  }, [kind, folder, pageToken, retry]);

  const begin = () => { setLoading(true); setData(null); setError(null); };
  const navigate = (next: DriveMediaItem[]) => {
    begin();
    setPath(next);
    setTokens([]);
  };
  const changePage = (next: string[]) => { begin(); setTokens(next); };
  const term = query.trim().toLowerCase();
  const items = data?.items.filter((item) => !term || item.name.toLowerCase().includes(term)) ?? [];

  return (
    <section aria-label={kind === 'music' ? 'Drive music' : 'Drive movies'} className="space-y-4 rounded-3xl border border-white/10 bg-slate-900/80 p-4 sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-xl font-semibold text-white">{kind === 'music' ? 'Your music collections' : 'Additional Drive movies'}</h2>
          <p className="mt-1 text-sm text-slate-400">Browse the original folders; files stay in Google Drive.</p>
        </div>
        <button type="button" className={button} onClick={() => { begin(); setRetry((n) => n + 1); }}>Refresh</button>
      </div>
      <nav aria-label="Media folder path" className="flex flex-wrap items-center gap-2">
        <button type="button" className={button} disabled={!path.length} onClick={() => navigate([])}>Collections</button>
        {path.map((item, index) => (
          <button type="button" key={item.id + index} className={button} disabled={index === path.length - 1}
            onClick={() => navigate(path.slice(0, index + 1))}>{item.name}</button>
        ))}
      </nav>
      {playing && (
        <div className="space-y-2 rounded-2xl bg-slate-950 p-3">
          <p className="break-words text-sm text-slate-200">Now playing: {playing.name}</p>
          <audio key={playing.id} controls autoPlay preload="metadata" className="w-full"
            src={'/api/stream/' + encodeURIComponent(playing.id) + '?mime=' + encodeURIComponent(playing.mime ?? 'audio/mpeg')} />
          <button type="button" className={button} onClick={() => setPlaying(null)}>Close player</button>
        </div>
      )}
      {loading && <p role="status" className="text-slate-400">Loading Drive collection…</p>}
      {error && <p role="alert" className="text-rose-300">{error}</p>}
      {data?.missing?.length ? <p role="alert" className="text-amber-300">Unavailable collections: {data.missing.join(', ')}. Check the signed-in Google account.</p> : null}
      {data && !items.length && <p className="text-slate-400">{term ? 'No matches on this page.' : 'No supported media or folders on this page.'}</p>}
      {term && <p className="text-xs text-slate-400">Filtering this page only. Open artist or album folders to browse their tracks.</p>}
      <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
        {items.map((item) => (
          <div key={item.id} className="flex min-w-0 flex-wrap items-center gap-2 rounded-xl border border-white/10 p-3">
            {item.type === 'folder' ? (
              <button type="button" className="min-w-0 flex-1 break-words text-left font-medium text-sky-200" onClick={() => navigate([...path, item])}>📁 {item.name}</button>
            ) : (
              <>
                <span className="min-w-0 flex-1 break-words text-sm text-slate-100">{item.name}</span>
                {item.type === 'audio' ? (
                  <button type="button" className={button} onClick={() => setPlaying(item)}>Play</button>
                ) : (
                  <Link className={button} href={'/watch/' + encodeURIComponent(item.id) + '?title=' + encodeURIComponent(item.name)}>Watch</Link>
                )}
                <a className="text-xs text-sky-300" href={'https://drive.google.com/file/d/' + encodeURIComponent(item.id) + '/view'} target="_blank" rel="noopener noreferrer">Drive</a>
              </>
            )}
          </div>
        ))}
      </div>
      {data && (tokens.length > 0 || data.nextPageToken) && (
        <div className="flex items-center gap-2">
          <button type="button" className={button} disabled={!tokens.length} onClick={() => changePage(tokens.slice(0, -1))}>Previous page</button>
          <span className="text-xs text-slate-400">Page {tokens.length + 1}</span>
          <button type="button" className={button} disabled={!data.nextPageToken} onClick={() => { if (data.nextPageToken) changePage([...tokens, data.nextPageToken]); }}>Next page</button>
        </div>
      )}
    </section>
  );
}
