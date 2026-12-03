import assert from 'node:assert/strict';
import test from 'node:test';
import {readFileSync} from 'node:fs';
test('account workspace has a fixed HTTPS destination behind sender authorization',()=>{
  const main=readFileSync(new URL('../electron/main.ts',import.meta.url),'utf8');
  const start=main.indexOf("ipcMain.handle('easyopen:account-workspace'");
  const handler=main.slice(start,main.indexOf('ipcMain.handle(',start+1));
  assert.match(handler,/authorize\(e\)/);
  assert.match(handler,/shell.openExternal\('https:\/\/easyopen-api\.mano\.io\.kr\/workspace'\)/);
  assert.doesNotMatch(handler,/id:|url:unknown/);
});
test('account deletion opens the fixed account page through a sender-authorized bridge',()=>{
  const main=readFileSync(new URL('../electron/main.ts',import.meta.url),'utf8');
  const preload=readFileSync(new URL('../electron/preload.ts',import.meta.url),'utf8');
  const panel=readFileSync(new URL('../src/components/AccountPanel.tsx',import.meta.url),'utf8');
  const start=main.indexOf("ipcMain.handle('easyopen:account-deletion'");
  const handler=main.slice(start,main.indexOf('ipcMain.handle(',start+1));
  assert.match(handler,/async e=>\{\s*authorize\(e\);\s*await shell\.openExternal\(ACCOUNT_DELETION_URL\)/);
  assert.match(preload,/accountDeletion:\(\)=>ipcRenderer\.invoke\('easyopen:account-deletion'\)/);
  assert.match(panel,/accountDeletion\(\)/);
});
