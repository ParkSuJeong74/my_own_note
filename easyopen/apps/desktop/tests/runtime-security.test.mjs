import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

function read(relativePath) {
  return readFileSync(new URL(relativePath, import.meta.url), 'utf8');
}

function packageJson(relativePath) {
  return JSON.parse(read(relativePath));
}

test('Node runtimes use the November 2026 patched releases', () => {
  assert.equal(read('../../../.nvmrc').trim(), '24.22.3');

  for (const path of [
    '../../catalog/package.json',
    '../package.json',
    '../../mobile/package.json',
    '../../web/package.json',
  ]) {
    assert.equal(packageJson(path).engines.node, '>=24.22.3 <25');
  }

  const accountWebDockerfile = read('../../account-web/Dockerfile');
  assert.equal(accountWebDockerfile.match(/^FROM node:22\.23\.5-alpine/gm)?.length, 2);
  assert.equal(packageJson('../../account-web/package.json').engines.node, '>=22.23.5 <23');

  const adminDockerfile = read('../../../../mano-admin/Dockerfile');
  assert.equal(adminDockerfile.match(/^FROM node:24\.22\.3-alpine/gm)?.length, 3);
});

test('server-rendered React apps use patched Next and React releases', () => {
  const accountWeb = packageJson('../../account-web/package.json');
  const web = packageJson('../../web/package.json');
  const admin = packageJson('../../../../mano-admin/package.json');

  assert.equal(accountWeb.dependencies.next, '16.4.6');
  assert.equal(accountWeb.dependencies.react, '19.3.1');
  assert.equal(accountWeb.dependencies['react-dom'], '19.3.1');
  assert.equal(web.dependencies.next, '16.4.6');
  assert.equal(web.dependencies.react, '19.3.1');
  assert.equal(web.dependencies['react-dom'], '19.3.1');
  assert.equal(admin.dependencies.next, '16.4.6');
  assert.equal(admin.dependencies.react, '19.3.1');
  assert.equal(admin.dependencies['react-dom'], '19.3.1');
});

test('EasyOpen lockfiles exclude versions affected by the Windows cross-spawn advisory', () => {
  const lockfiles = [
    '../package-lock.json',
    '../../mobile/package-lock.json',
    '../../server/package-lock.json',
  ];
  for (const lockfile of lockfiles) {
    const { packages } = packageJson(lockfile);
    for (const [path, { version }] of Object.entries(packages)) {
      if (!/(^|\/)node_modules\/cross-spawn$/.test(path)) continue;

      const [major, minor, patch] = version.split('.').map(Number);
      const patched = major > 7 || (major === 7 && minor >= 1) || (major === 6 && (minor > 0 || patch >= 7));
      assert.ok(Number.isInteger(patch) && patched, `GHSA-ghv9-86vm-4v8m: ${lockfile} pins ${path} at ${version}`);
    }
  }
});

test('desktop tar 7.x packages include the CVE-2026-140242 fix', () => {
  const { packages } = packageJson('../package-lock.json');
  for (const [path, { version }] of Object.entries(packages)) {
    if (!/(^|\/)node_modules\/tar$/.test(path)) continue;

    const [major, minor, patch] = version.split('.').map(Number);
    const affected = major === 7 && (minor < 5 || (minor === 5 && patch < 24));
    assert.ok(Number.isInteger(patch) && !affected, `CVE-2026-140242: ${path} is locked to ${version}`);
  }
});
