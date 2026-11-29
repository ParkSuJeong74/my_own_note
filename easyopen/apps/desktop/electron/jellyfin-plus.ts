import { opendir, lstat } from 'node:fs/promises';
import { extname, join } from 'node:path';
import type { AccountState } from '@easyopen/account-client';

const entitlement = 'commercial:jellyfin-plus';
const videoExtensions = new Set(['.avi', '.m2ts', '.m4v', '.mkv', '.mov', '.mp4', '.mpeg', '.mpg', '.ts', '.webm', '.wmv']);
const subtitleExtensions = new Set(['.ass', '.srt', '.ssa', '.sub', '.sup', '.vtt']);

export type MediaFolderReport = {
  videos: number;
  subtitles: number;
  otherFiles: number;
  skippedLinks: number;
  unreadableFolders: number;
  limited: boolean;
};

export type MediaFolderResult =
  | { status: 'complete'; report: MediaFolderReport }
  | { status: 'cancelled' | 'connect' | 'forbidden' | 'unavailable' | 'scan-error' };

export async function inspectMediaFolder(root: string, maxEntries = 10_000): Promise<MediaFolderReport> {
  const report: MediaFolderReport = {
    videos: 0, subtitles: 0, otherFiles: 0, skippedLinks: 0, unreadableFolders: 0, limited: false,
  };
  const folders = [root];
  let entries = 0;
  while (folders.length) {
    const folder = folders.pop()!;
    try {
      const info = await lstat(folder);
      if (info.isSymbolicLink()) {
        if (folder === root) throw new Error('Selected folder is a link');
        report.skippedLinks++;
        continue;
      }
      for await (const entry of await opendir(folder)) {
        if (++entries > maxEntries) return { ...report, limited: true };
        if (entry.isSymbolicLink()) report.skippedLinks++;
        else if (entry.isDirectory()) folders.push(join(folder, entry.name));
        else if (entry.isFile()) {
          const extension = extname(entry.name).toLowerCase();
          if (videoExtensions.has(extension)) report.videos++;
          else if (subtitleExtensions.has(extension)) report.subtitles++;
          else report.otherFiles++;
        }
      }
    } catch (error) {
      if (folder === root) throw error;
      report.unreadableFolders++;
    }
  }
  return report;
}

async function checkAccess(check: () => Promise<AccountState>): Promise<'allowed' | 'connect' | 'forbidden' | 'unavailable'> {
  try {
    const state = await check();
    if (state.status === 'error') return 'unavailable';
    if (state.status !== 'connected') return 'connect';
    return state.entitlements.includes(entitlement) ? 'allowed' : 'forbidden';
  } catch {
    return 'unavailable';
  }
}

export async function runMediaFolderCheck({ check, chooseFolder, inspect = inspectMediaFolder }: {
  check: () => Promise<AccountState>;
  chooseFolder: () => Promise<string | undefined>;
  inspect?: typeof inspectMediaFolder;
}): Promise<MediaFolderResult> {
  const access = await checkAccess(check);
  if (access !== 'allowed') return { status: access };
  try {
    const folder = await chooseFolder();
    if (!folder) return { status: 'cancelled' };
    const report = await inspect(folder);
    const latest = await checkAccess(check);
    return latest === 'allowed' ? { status: 'complete', report } : { status: latest };
  } catch {
    return { status: 'scan-error' };
  }
}
