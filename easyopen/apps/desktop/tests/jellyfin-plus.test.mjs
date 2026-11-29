import assert from 'node:assert/strict';
import { mkdtemp, mkdir, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { inspectMediaFolder, runMediaFolderCheck } from '../electron/jellyfin-plus.ts';
import { createRequire } from 'node:module';

const {default: PublicPanel} = createRequire(import.meta.url)('../src/jellyfin-plus-panel.tsx');

const permitted = {status: 'connected', entitlements: ['commercial:jellyfin-plus']};
const report = {videos: 1, subtitles: 2, otherFiles: 0, skippedLinks: 0, unreadableFolders: 0, limited: false};

test('public renderer has no Plus panel', () => {
  assert.equal(PublicPanel({scan: async () => assert.fail('public panel called IPC'), onAccountSettings() {}}), null);
});

test('checks fresh exact entitlement before showing a folder picker and again before delivering results', async () => {
  for (const [state, expected] of [
    [{status: 'signed-out', entitlements: []}, 'connect'],
    [{status: 'pending', entitlements: []}, 'connect'],
    [{status: 'connected', entitlements: ['commercial:cosyvoice-studio']}, 'forbidden'],
    [{status: 'error', entitlements: permitted.entitlements}, 'unavailable'],
  ]) {
    assert.deepEqual(await runMediaFolderCheck({check: async () => state, chooseFolder: async () => assert.fail('picker opened')}), {status: expected});
  }
  assert.deepEqual(await runMediaFolderCheck({check: async () => { throw new Error('offline'); }, chooseFolder: async () => assert.fail('picker opened')}), {status: 'unavailable'});

  const options = {check: async () => permitted, chooseFolder: async () => '/selected', inspect: async () => report};
  assert.deepEqual(await runMediaFolderCheck(options), {status: 'complete', report});
  let reads = 0;
  assert.deepEqual(await runMediaFolderCheck({...options, check: async () => ++reads === 1 ? permitted : {status: 'connected', entitlements: []}}), {status: 'forbidden'});
  assert.deepEqual(await runMediaFolderCheck({...options, chooseFolder: async () => undefined, inspect: async () => assert.fail('cancelled scan ran')}), {status: 'cancelled'});
  assert.deepEqual(await runMediaFolderCheck({...options, inspect: async () => { throw new Error('/private/path'); }}), {status: 'scan-error'});
});

test('scans nested media by extension with a total entry limit and skips directory links', async t => {
  const temp = await mkdtemp(join(tmpdir(), 'easyopen-media-qa-'));
  t.after(() => rm(temp, {recursive: true, force: true}));
  const root = join(temp, 'root');
  const outside = join(temp, 'outside');
  await mkdir(join(root, 'nested'), {recursive: true});
  await mkdir(outside);
  await Promise.all([
    writeFile(join(root, 'clip.MP4'), ''),
    writeFile(join(root, 'nested', 'clip.ko.srt'), ''),
    writeFile(join(root, 'notes.txt'), ''),
    writeFile(join(outside, 'excluded.mkv'), ''),
    symlink(outside, join(root, 'link'), process.platform === 'win32' ? 'junction' : 'dir'),
  ]);
  assert.deepEqual(await inspectMediaFolder(root), {...report, subtitles: 1, otherFiles: 1, skippedLinks: 1});
  assert.equal((await inspectMediaFolder(root, 1)).limited, true);
  await assert.rejects(inspectMediaFolder(join(root, 'link')));
  await assert.rejects(inspectMediaFolder(join(root, 'missing')));
});
