import assert from 'node:assert/strict';
import {execFile} from 'node:child_process';
import {createHash, randomBytes} from 'node:crypto';
import {setTimeout as delay} from 'node:timers/promises';
import {fileURLToPath} from 'node:url';
import {promisify} from 'node:util';
import {SignJWT} from 'jose';

if (process.env.EASYOPEN_DOCKER_QA !== '1') {
  throw new Error('Set EASYOPEN_DOCKER_QA=1 for disposable container QA');
}

const exec = promisify(execFile);
const docker = process.env.EASYOPEN_QA_DOCKER || 'docker';
const serverImage = process.env.EASYOPEN_QA_SERVER_IMAGE || 'easyopen-account-server:qa';
const webImage = process.env.EASYOPEN_QA_WEB_IMAGE || 'easyopen-account-web:qa';
const id = 'easyopen-stack-qa-' + randomBytes(6).toString('hex');
const labelKey = 'kr.io.mano.easyopen.qa';
const label = ['--label', labelKey + '=' + id];
const containers = [];
let networkCreated = false;

const password = randomBytes(32).toString('hex');
const secret = randomBytes(32).toString('hex');
const publicOrigin = 'https://easyopen-api.mano.io.kr';
const serverEnv = [
  '--env', 'PGHOST=easyopen-postgres',
  '--env', 'PGPORT=5432',
  '--env', 'PGUSER=postgres',
  '--env', 'PGPASSWORD',
  '--env', 'EASYOPEN_API_ORIGIN=' + publicOrigin,
  '--env', 'EASYOPEN_WEB_ORIGIN=https://easy-open.mano.io.kr',
  '--env', 'EASYOPEN_ADMIN_ORIGIN=' + publicOrigin,
  '--env', 'EASYOPEN_GOOGLE_CLIENT_ID=qa-only',
  '--env', 'EASYOPEN_GOOGLE_CLIENT_SECRET=qa-only',
  '--env', 'EASYOPEN_SESSION_SECRET',
  '--env', 'EASYOPEN_ADMIN_EMAILS=admin@example.invalid',
];
const readOnly = [
  '--read-only', '--tmpfs', '/tmp:size=64m,mode=1777',
  '--security-opt', 'no-new-privileges:true', '--cap-drop', 'ALL',
];

async function run(args) {
  const {stdout} = await exec(docker, args, {
    env: {...process.env, POSTGRES_PASSWORD: password, EASYOPEN_SESSION_SECRET: secret, PGPASSWORD: password},
    timeout: 120_000,
  });
  return stdout.trim();
}

async function create(suffix, args) {
  const name = id + '-' + suffix;
  containers.push(name);
  await run(['run', '--pull=never', '-d', '--name', name, ...label, '--network', id, ...args]);
  return name;
}

async function waitUntilReady(description, probe) {
  for (let attempt = 0; attempt < 40; attempt++) {
    try {
      if (await probe()) return;
    } catch {
      // Containers can reject requests while they start.
    }
    await delay(500);
  }
  throw new Error('Timed out waiting for ' + description);
}

async function migrate(database) {
  await run([
    'run', '--pull=never', '--rm', ...label, '--network', id,
    ...readOnly, ...serverEnv, '--env', 'PGDATABASE=' + database,
    serverImage, 'npm', 'run', 'migration:run',
  ]);
}

async function sessionCookie(sub, email) {
  const jwt = await new SignJWT({sub, email})
    .setProtectedHeader({alg: 'HS256'})
    .setIssuedAt()
    .setIssuer('easyopen-account-api')
    .setAudience('easyopen')
    .setExpirationTime('10m')
    .sign(new TextEncoder().encode(secret));
  return 'easyopen_session=' + jwt;
}

try {
  await run(['network', 'create', ...label, id]);
  networkCreated = true;
  const postgres = await create('db', [
    '--network-alias', 'easyopen-postgres', '--env', 'POSTGRES_PASSWORD',
    'postgres:16.16-alpine@sha256:81e77a4833487b8132fe4b00bedd39dc3f74b8641e387f19312a48f7de218c2e',
  ]);
  await waitUntilReady('PostgreSQL TCP', () => run(['exec', postgres, 'pg_isready', '-h', '127.0.0.1', '-U', 'postgres']));
  const psql = (database, args) => run([
    'exec', postgres, 'psql', '-U', 'postgres', '-d', database, '-At', '-v', 'ON_ERROR_STOP=1', ...args,
  ]);

  await psql('postgres', ['-c', 'CREATE DATABASE fresh_qa']);
  await migrate('fresh_qa');
  assert.equal(await psql('fresh_qa', ['-c', 'SELECT count(*) FROM easyopen_migrations']), '3');
  assert.equal(await psql('fresh_qa', ['-c', 'SELECT count(*) FROM easyopen_jellyfin_hosting']), '0');

  for (const migration of ['001-initial.sql', '002-device-sessions.sql']) {
    const target = '/tmp/' + migration;
    const file = fileURLToPath(new URL('../db/legacy/' + migration, import.meta.url));
    await run(['cp', file, postgres + ':' + target]);
    await psql('postgres', ['-f', target]);
  }
  const member = '00000000-0000-4000-8000-000000000001';
  const admin = '00000000-0000-4000-8000-000000000002';
  const memberEmail = 'member@example.invalid';
  const adminEmail = 'admin@example.invalid';
  const token = randomBytes(32).toString('hex');
  const tokenHash = createHash('sha256').update(token).digest('hex');
  await psql('postgres', ['-c', `
    INSERT INTO easyopen_users(id,google_subject,email) VALUES
      ('${member}','qa-member','${memberEmail}'),('${admin}','qa-admin','${adminEmail}');
    INSERT INTO easyopen_device_sessions(token_hash,user_id,expires_at)
      VALUES ('${tokenHash}','${member}',now()+interval '1 hour');
  `]);
  await migrate('postgres');
  await migrate('postgres');
  assert.equal(await psql('postgres', ['-c', 'SELECT count(*) FROM easyopen_migrations']), '3');
  assert.equal(await psql('postgres', ['-c', 'SELECT count(*) FROM easyopen_users']), '2');

  const server = await create('server', [
    '--network-alias', 'easyopen-server', ...readOnly, ...serverEnv, '--env', 'PGDATABASE=postgres', serverImage,
  ]);
  await waitUntilReady('NestJS', () => run(['exec', server, 'wget', '-q', '-O', '-', 'http://127.0.0.1:3001/api/health']));
  const web = await create('web', [
    ...readOnly, '-p', '127.0.0.1::3000', '--env', 'EASYOPEN_BACKEND_ORIGIN=http://easyopen-server:3001', webImage,
  ]);
  const port = (await run(['port', web, '3000/tcp'])).split(':').at(-1);
  const origin = 'http://127.0.0.1:' + port;
  const request = (path, options) => fetch(origin + path, options);
  await waitUntilReady('Next.js health proxy', async () => (await request('/api/health')).ok);
  const health = await request('/api/health');
  assert.deepEqual(await health.json(), {service: 'easyopen-account-api', database: true});

  for (const path of ['/workspace', '/workspace/purchases', '/workspace/connect', '/admin']) {
    assert.equal((await request(path)).status, 200, path);
  }
  const started = await request('/v1/auth/device/start', {
    method: 'POST',
    headers: {'content-type': 'application/json'},
    body: JSON.stringify({platform: 'desktop'}),
  });
  assert.equal(started.status, 200);
  assert.match((await started.json()).deviceCode, /^[a-f0-9]{64}$/);

  const deviceHeaders = {authorization: 'Bearer ' + token};
  const memberHeaders = {cookie: await sessionCookie(member, memberEmail)};
  const adminHeaders = {cookie: await sessionCookie(admin, adminEmail)};
  const account = await request('/v1/auth/device/session', {headers: deviceHeaders});
  assert.equal(account.status, 200);
  assert.deepEqual(await account.json(), {email: memberEmail, entitlements: []});

  const hostingPath = '/v1/auth/device/jellyfin-hosting';
  const slug = 'deployment-test';
  const hostingUrl = 'https://' + slug + '.jellyfin.mano.io.kr';
  const assignmentPath = '/v1/admin/users/' + member + '/jellyfin-hosting';
  const assign = (value, headers) => request(assignmentPath, {
    method: 'PUT',
    headers: {origin: publicOrigin, 'content-type': 'application/json', ...headers},
    body: JSON.stringify({slug: value}),
  });
  assert.equal((await request(hostingPath)).status, 401);
  assert.equal((await assign(slug, memberHeaders)).status, 403);
  assert.equal((await assign(slug, {...adminHeaders, origin: 'https://example.invalid'})).status, 403);

  for (const [value, url] of [[slug, hostingUrl], [null, null]]) {
    assert.equal((await assign(value, adminHeaders)).status, 200);
    const hosting = await request(hostingPath, {headers: deviceHeaders});
    assert.equal(hosting.status, 200);
    assert.equal(hosting.headers.get('cache-control'), 'no-store');
    assert.deepEqual(await hosting.json(), {url});

    const purchases = await request('/workspace/purchases', {headers: memberHeaders});
    assert.equal(purchases.status, 200);
    assert.equal((await purchases.text()).includes('Jellyfin 호스팅 · EasyOpen'), url !== null);
  }
  const adminPage = await request('/admin', {headers: adminHeaders});
  assert.equal(adminPage.status, 200);
  assert.ok((await adminPage.text()).includes('Jellyfin 호스팅'), 'Admin hosting controls are missing');

  const [metadata] = JSON.parse(await run(['inspect', web]));
  assert.ok(!metadata.Config.Env.some(value => /^(PGPASSWORD|EASYOPEN_SESSION_SECRET|EASYOPEN_GOOGLE_CLIENT_SECRET)=/.test(value)));
} finally {
  for (const name of containers.reverse()) {
    let owned;
    try {
      owned = await run(['inspect', '--format', '{{index .Config.Labels "' + labelKey + '"}}', name]);
    } catch {
      continue;
    }
    if (owned !== id) throw new Error('Refusing to remove unowned QA container');
    await run(['rm', '-f', '-v', name]);
  }
  if (networkCreated) {
    const owned = await run(['network', 'inspect', '--format', '{{index .Labels "' + labelKey + '"}}', id]);
    if (owned !== id) throw new Error('Refusing to remove unowned QA network');
    await run(['network', 'rm', id]);
  }
}

console.log('PASS: production Docker images, fresh and legacy DB migrations, existing device session, hosting assignment/revocation, authorization and account pages.');
