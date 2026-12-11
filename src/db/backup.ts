import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate';
import { db, saveSettings, SCHEMA_VERSION } from './schema';

const TABLES = ['kv', 'sessions', 'sets', 'bodyLogs', 'pains', 'meals', 'customFoods', 'recents', 'days', 'e1rmLog'] as const;

/** ZIP: data.json + photos/<id>.jpg + thumbs/<id>.jpg */
export async function exportZip(): Promise<File> {
  const data: Record<string, unknown> = { app: 'big3-cut', schemaVersion: SCHEMA_VERSION, exportedAt: new Date().toISOString() };
  for (const t of TABLES) data[t] = await db.table(t).toArray();
  const files: Record<string, Uint8Array> = { 'data.json': strToU8(JSON.stringify(data)) };
  const photos = await db.photos.toArray();
  for (const p of photos) {
    files[`photos/${p.id}.jpg`] = new Uint8Array(await p.full.arrayBuffer());
    files[`thumbs/${p.id}.jpg`] = new Uint8Array(await p.thumb.arrayBuffer());
  }
  const zip = zipSync(files, { level: 0 }); // JPEGs don't compress; keep it fast
  const stamp = new Date().toISOString().slice(0, 10);
  return new File([zip], `big3cut-backup-${stamp}.zip`, { type: 'application/zip' });
}

/** Share to Files (iOS) or download. Records the backup time on success. */
export async function saveBackup(): Promise<'shared' | 'downloaded' | 'cancelled'> {
  const file = await exportZip();
  const nav = navigator as Navigator & { canShare?: (d: ShareData) => boolean };
  if (nav.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file], title: 'BIG3 Cut バックアップ' });
      await saveSettings({ lastBackupAt: Date.now() });
      return 'shared';
    } catch (e) {
      if ((e as Error).name === 'AbortError') return 'cancelled';
    }
  }
  const url = URL.createObjectURL(file);
  const a = document.createElement('a');
  a.href = url; a.download = file.name;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
  await saveSettings({ lastBackupAt: Date.now() });
  return 'downloaded';
}

export async function importZip(file: File): Promise<void> {
  const files = unzipSync(new Uint8Array(await file.arrayBuffer()));
  if (!files['data.json']) throw new Error('バックアップファイルではありません');
  const data = JSON.parse(strFromU8(files['data.json']));
  if (data.app !== 'big3-cut') throw new Error('バックアップファイルではありません');
  if (data.schemaVersion > SCHEMA_VERSION) throw new Error('新しいバージョンのアプリで作られたバックアップです');
  await db.transaction('rw', [...TABLES.map((t) => db.table(t)), db.photos], async () => {
    for (const t of [...TABLES, 'photos'] as const) await db.table(t).clear();
    for (const t of TABLES) if (Array.isArray(data[t])) await db.table(t).bulkAdd(data[t]);
    for (const name of Object.keys(files)) {
      const m = name.match(/^photos\/(\d+)\.jpg$/);
      if (!m) continue;
      const id = Number(m[1]);
      const thumb = files[`thumbs/${id}.jpg`] ?? files[name];
      await db.photos.add({ id, full: new Blob([files[name] as BlobPart], { type: 'image/jpeg' }), thumb: new Blob([thumb as BlobPart], { type: 'image/jpeg' }), createdAt: Date.now() });
    }
  });
}
