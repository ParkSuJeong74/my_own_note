import {applyMigrations} from '../dist/database/migration-runner.js';
import {createServer} from 'node:net';
import {DataSource} from 'typeorm';
import {entities} from '../dist/database/entities.js';
import {AccountService} from '../dist/accounts/account.service.js';
import assert from 'node:assert/strict';
import {execFile,spawn} from 'node:child_process';
import {createRequire} from 'node:module';
import {promisify} from 'node:util';
import {randomBytes,createHash} from 'node:crypto';
import {readFile} from 'node:fs/promises';
import {setTimeout as delay} from 'node:timers/promises';
import {SignJWT} from 'jose';
import pg from 'pg';
if(process.env.EASYOPEN_DOCKER_QA!=='1')throw new Error('Set EASYOPEN_DOCKER_QA=1 for isolated temporary PostgreSQL QA.');
const exec=promisify(execFile),docker=process.env.EASYOPEN_QA_DOCKER||'docker';
const name='easyopen-account-qa-'+Date.now(),password=randomBytes(32).toString('hex'),secret=randomBytes(32).toString('hex');
const hash=value=>createHash('sha256').update(value).digest('hex');
const origin='http://127.0.0.1:4284',publicOrigin='https://easyopen-api.mano.io.kr';
let server,web,db,created=false;
const request=(path,options={})=>fetch(origin+path,{redirect:'manual',...options});
const post=(path,body,headers={})=>request(path,{method:'POST',headers:{'content-type':'application/json',...headers},body:JSON.stringify(body)});
try{
  for(const port of [3001,4284,...(process.env.EASYOPEN_UI_NODE?[4281,4282]:[])]){const listener=createServer();await new Promise((resolve,reject)=>{listener.once('error',()=>reject(new Error('QA port already in use: '+port)));listener.listen(port,'127.0.0.1',resolve);});await new Promise(resolve=>listener.close(resolve));}
  await exec(docker,['run','--pull=never','-d','--name',name,'--label','kr.io.mano.easyopen.qa='+name,'--env','POSTGRES_PASSWORD','-p','127.0.0.1::5432','postgres:16.16-alpine@sha256:81e77a4833487b8132fe4b00bedd39dc3f74b8641e387f19312a48f7de218c2e'],{env:{...process.env,POSTGRES_PASSWORD:password}});created=true;
  const {stdout}=await exec(docker,['port',name,'5432/tcp']);const port=Number(stdout.trim().split(':').at(-1));
  db=new pg.Pool({host:'127.0.0.1',port,user:'postgres',password,database:'postgres',connectionTimeoutMillis:1000});
  let ready=false;for(let i=0;i<40;i++){try{await db.query('SELECT 1');ready=true;break;}catch{}await delay(500);}assert.ok(ready);
  console.log('Isolated PostgreSQL '+(await db.query('SHOW server_version')).rows[0].server_version);
  const dbEnv={...process.env,PGHOST:'127.0.0.1',PGPORT:String(port),PGUSER:'postgres',PGPASSWORD:password,PGDATABASE:'postgres'};
  const migrate=()=>exec(process.execPath,['dist/database/migrate.js'],{env:dbEnv});
  await Promise.all([migrate(),migrate()]);
  assert.equal((await db.query('SELECT count(*)::int AS count FROM easyopen_migrations')).rows[0].count,4);
  // An incompatible legacy schema must fail without recording or half-applying a migration.
  await db.query('DROP SCHEMA public CASCADE; CREATE SCHEMA public; CREATE TABLE easyopen_users(id uuid PRIMARY KEY)');
  await assert.rejects(migrate);
  assert.equal((await db.query("SELECT to_regclass('public.easyopen_entitlements') AS name")).rows[0].name,null);
  assert.equal((await db.query('SELECT count(*)::int AS count FROM easyopen_migrations')).rows[0].count,0);
  // Rehearse migration from the existing SQL-managed schema with a preserved member.
  await db.query('DROP SCHEMA public CASCADE; CREATE SCHEMA public');
  await db.query(await readFile(new URL('../db/legacy/001-initial.sql',import.meta.url),'utf8'));
  const user=(await db.query("INSERT INTO easyopen_users(google_subject,email) VALUES('qa','qa@example.invalid') RETURNING id")).rows[0];
  await migrate();await migrate();
  assert.equal((await db.query('SELECT id FROM easyopen_users WHERE id=$1',[user.id])).rowCount,1);
  assert.equal((await db.query('SELECT count(*)::int AS count FROM easyopen_migrations')).rows[0].count,4);
  // Re-run the additive cleanup migration against the production predecessor with an existing assignment.
  await db.query(`INSERT INTO easyopen_jellyfin_hosting(slug,user_id) VALUES('qa-existing',$1)`,[user.id]);
  await db.query(`ALTER TABLE easyopen_jellyfin_hosting DROP COLUMN cleanup_completed_at;
    DELETE FROM easyopen_migrations WHERE name='JellyfinHostingCleanup1795392000003'`);
  await migrate();
  assert.deepEqual((await db.query(`SELECT user_id,cleanup_completed_at FROM easyopen_jellyfin_hosting WHERE slug='qa-existing'`)).rows,
    [{user_id:user.id,cleanup_completed_at:null}]);
  await db.query(`DELETE FROM easyopen_jellyfin_hosting WHERE slug='qa-existing'`);
  const orm=new DataSource({type:'postgres',host:'127.0.0.1',port,username:'postgres',password,database:'postgres',entities,synchronize:false});
  await orm.initialize();
  try{
    const accounts=new AccountService(orm);
    const updated=await accounts.upsertGoogleUser({subject:'qa',email:'QA@EXAMPLE.INVALID',name:'QA User',picture:null});
    assert.equal(updated.id,user.id);assert.equal(updated.email,'qa@example.invalid');
    await accounts.setAdminEntitlement({actorUserId:user.id,userId:user.id,key:'commercial:cosyvoice-studio',active:true,endsAt:null});
    assert.equal((await accounts.listEntitlements(user.id)).length,1);
    await accounts.setAdminEntitlement({actorUserId:user.id,userId:user.id,key:'commercial:cosyvoice-studio',active:false,endsAt:null});
    assert.ok((await accounts.listEntitlements(user.id))[0].revokedAt);
    const before=(await db.query('SELECT count(*)::int AS count FROM easyopen_audit_events')).rows[0].count;
    await assert.rejects(()=>accounts.setAdminEntitlement({actorUserId:'00000000-0000-0000-0000-000000000000',userId:user.id,key:'commercial:jellyfin-plus',active:true,endsAt:null}));
    assert.equal((await accounts.listEntitlements(user.id)).length,1);
    assert.equal((await db.query('SELECT count(*)::int AS count FROM easyopen_audit_events')).rows[0].count,before);
    assert.equal((await accounts.listUsers())[0].id,user.id);
  }finally{await orm.destroy();}
  class SlowMigration1999999999999{async up(runner){await runner.query('SELECT pg_sleep(2)');}async down(){}}
  const timeoutSource=new DataSource({type:'postgres',host:'127.0.0.1',port,username:'postgres',password,database:'postgres',migrations:[SlowMigration1999999999999],migrationsTableName:'easyopen_qa_timeout_migrations',logging:false});
  await timeoutSource.initialize();
  try{
    await assert.rejects(()=>applyMigrations(timeoutSource,100),error=>error.code==='57014');
    assert.equal((await db.query('SELECT count(*)::int AS count FROM easyopen_qa_timeout_migrations')).rows[0].count,0);
    assert.equal((await db.query('SELECT id FROM easyopen_users WHERE id=$1',[user.id])).rowCount,1);
  }finally{await timeoutSource.destroy();}
  const browserToken=await new SignJWT({sub:user.id,email:'qa@example.invalid'}).setProtectedHeader({alg:'HS256'}).setIssuer('easyopen-account-api').setAudience('easyopen').setExpirationTime('10m').sign(new TextEncoder().encode(secret));
  const serverEnv={...dbEnv,HOSTNAME:'127.0.0.1',PORT:'3001',EASYOPEN_API_ORIGIN:publicOrigin,EASYOPEN_WEB_ORIGIN:'https://easy-open.mano.io.kr',EASYOPEN_ADMIN_ORIGIN:publicOrigin,EASYOPEN_GOOGLE_CLIENT_ID:'qa',EASYOPEN_GOOGLE_CLIENT_SECRET:'qa-only',EASYOPEN_SESSION_SECRET:secret,EASYOPEN_ADMIN_EMAILS:'admin@example.invalid'};
  server=spawn(process.execPath,['dist/main.js'],{stdio:'ignore',env:serverEnv});
  web=spawn(process.execPath,['../account-web/node_modules/next/dist/bin/next','start','-H','127.0.0.1','-p','4284'],{cwd:new URL('../../account-web/',import.meta.url),stdio:'ignore',env:{...process.env,EASYOPEN_BACKEND_ORIGIN:'http://127.0.0.1:3001'}});
  ready=false;for(let i=0;i<80;i++){if(server.exitCode!==null||web.exitCode!==null)throw new Error('QA API failed to start');try{ready=(await request('/api/health')).ok;if(ready)break;}catch{}await delay(250);}assert.ok(ready);
  const start=async()=>{const r=await post('/v1/auth/device/start',{platform:'desktop'});assert.equal(r.status,200);return r.json();};
  const approve=(code,extra={})=>request('/workspace/connect/approve',{method:'POST',headers:{origin:publicOrigin,cookie:'easyopen_session='+browserToken,...extra},body:new URLSearchParams({userCode:code})});
  for(const path of ['/workspace','/workspace/purchases','/workspace/connect','/workspace/delete-account','/admin'])assert.equal((await request(path)).status,200);
  for(const path of ['/workspace','/workspace/purchases','/workspace/connect','/workspace/delete-account','/admin','https://attacker.invalid']){
    const r=await request('/v1/auth/google/start?returnTo='+encodeURIComponent(path));assert.equal(r.status,307);
    const location=new URL(r.headers.get('location'));assert.equal(location.origin,'https://accounts.google.com');assert.equal(location.searchParams.get('redirect_uri'),publicOrigin+'/v1/auth/google/callback');
    const state=location.searchParams.get('state');const payload=JSON.parse(Buffer.from(state.split('.')[1],'base64url').toString());assert.equal(payload.returnTo,path.startsWith('/')?path:'https://easy-open.mano.io.kr');
    const cookie=r.headers.get('set-cookie');for(const flag of ['Secure','HttpOnly','SameSite=Lax'])assert.ok(cookie.includes(flag));
    const denied=await request('/v1/auth/google/callback?error=access_denied&state='+state,{headers:{cookie:'easyopen_oauth_state='+state}});assert.equal(denied.status,400);assert.equal((await denied.json()).error,'google_authorization_denied');
  }
  for(const path of ['/workspace/logout','/admin/logout','/v1/auth/logout']){
    assert.equal((await request(path,{method:'POST',headers:{origin:'https://attacker.invalid'}})).status,403);
    const response=await request(path,{method:'POST',headers:{origin:publicOrigin}});assert.equal(response.status,path==='/v1/auth/logout'?200:303);assert.ok(response.headers.get('set-cookie').includes('easyopen_session=;'));
    if(response.status===303)assert.equal(new URL(response.headers.get('location')).origin,publicOrigin);
  }
  assert.equal((await post('/v1/auth/device/start',{platform:'shell'})).status,400);
  const pending=await start();assert.equal((await post('/v1/auth/device/exchange',{deviceCode:pending.deviceCode})).status,400);
  const slow=await post('/v1/auth/device/exchange',{deviceCode:pending.deviceCode});assert.equal(slow.status,429);assert.equal((await slow.json()).error,'slow_down');
  const a=await start();
  assert.equal((await approve(a.userCode,{origin:'https://attacker.invalid'})).status,403);
  assert.equal((await approve(a.userCode,{cookie:''})).status,401);
  assert.equal((await approve(a.userCode)).status,200);
  assert.equal((await approve(a.userCode)).status,400);
  const results=await Promise.all([post('/v1/auth/device/exchange',{deviceCode:a.deviceCode}),post('/v1/auth/device/exchange',{deviceCode:a.deviceCode})]);
  assert.deepEqual(results.map(r=>r.status).sort(),[200,400]);
  const token=(await results.find(r=>r.status===200).json()).token;
  const stored=(await db.query('SELECT token_hash FROM easyopen_device_sessions')).rows[0].token_hash;assert.equal(stored,hash(token));assert.notEqual(stored,token);
  const headers={authorization:'Bearer '+token};const account=await request('/v1/auth/device/session',{headers});assert.equal(account.status,200);assert.deepEqual(await account.json(),{email:'qa@example.invalid',entitlements:[]});
  assert.equal((await request('/v1/auth/device/session',{headers:{authorization:'Bearer '+browserToken}})).status,401);
  const expired=await start();await db.query("UPDATE easyopen_device_requests SET expires_at=now()-interval '1 second' WHERE device_hash=$1",[hash(expired.deviceCode)]);
  assert.equal((await approve(expired.userCode)).status,400);assert.equal((await post('/v1/auth/device/exchange',{deviceCode:expired.deviceCode})).status,400);
  const b=await start();assert.equal((await approve(b.userCode)).status,200);const bToken=(await (await post('/v1/auth/device/exchange',{deviceCode:b.deviceCode})).json()).token;await db.query("UPDATE easyopen_device_sessions SET expires_at=now()-interval '1 second' WHERE token_hash=$1",[hash(bToken)]);assert.equal((await request('/v1/auth/device/session',{headers:{authorization:'Bearer '+bToken}})).status,401);
  const adminUser=(await db.query("INSERT INTO easyopen_users(google_subject,email) VALUES('qa-admin','admin@example.invalid') RETURNING id")).rows[0];
  const adminToken=await new SignJWT({sub:adminUser.id,email:'admin@example.invalid'}).setProtectedHeader({alg:'HS256'}).setIssuer('easyopen-account-api').setAudience('easyopen').setExpirationTime('10m').sign(new TextEncoder().encode(secret));
  const adminHeaders={cookie:'easyopen_session='+adminToken,origin:publicOrigin,'content-type':'application/json'};
  assert.equal((await request('/v1/admin/users',{headers:adminHeaders})).status,200);
  assert.equal((await request('/v1/admin/users',{headers:{authorization:'Bearer '+token}})).status,403);
  const adminPage=await request('/admin',{headers:adminHeaders});
  assert.equal(adminPage.status,200);
  assert.match(await adminPage.text(),/Jellyfin 호스팅/);
  const memberPage=await request('/admin',{headers:{cookie:'easyopen_session='+browserToken}});
  assert.doesNotMatch(await memberPage.text(),/Jellyfin 호스팅/);
  const grantPath='/v1/admin/users/'+user.id+'/entitlements/commercial:jellyfin-plus';
  assert.equal((await request(grantPath,{method:'PUT',headers:{...adminHeaders,origin:'https://attacker.invalid'},body:JSON.stringify({active:true})})).status,403);
  assert.equal((await request(grantPath,{method:'PUT',headers:{cookie:'easyopen_session='+browserToken,origin:publicOrigin,'content-type':'application/json'},body:JSON.stringify({active:true})})).status,403);
  for(const active of [true,false]){
    assert.equal((await request(grantPath,{method:'PUT',headers:adminHeaders,body:JSON.stringify({active})})).status,200);
    const updated=await request('/v1/auth/device/session',{headers});
    assert.equal(updated.status,200);
    assert.deepEqual((await updated.json()).entitlements,active?['commercial:jellyfin-plus']:[]);
  }
  assert.equal((await request(grantPath,{method:'PUT',headers:adminHeaders,body:JSON.stringify({active:true,endsAt:'2000-01-01T00:00:00Z'})})).status,200);
  assert.deepEqual((await (await request('/v1/auth/device/session',{headers})).json()).entitlements,[]);
  const hostingPath='/v1/auth/device/jellyfin-hosting';
  const memberHeaders={cookie:'easyopen_session='+browserToken};
  const assign=(id,slug,overrides={})=>request(`/v1/admin/users/${id}/jellyfin-hosting`,{
    method:'PUT',headers:{...adminHeaders,...overrides},body:JSON.stringify({slug}),
  });
  const getHosting=async auth=>{
    const response=await request(hostingPath,{headers:auth});
    assert.equal(response.status,200);
    assert.equal(response.headers.get('cache-control'),'no-store');
    return (await response.json()).url;
  };
  assert.equal((await request(hostingPath)).status,401);
  assert.equal((await request(hostingPath,{headers:{authorization:token}})).status,401);
  assert.equal((await request('/v1/admin/jellyfin-hosting',{headers:memberHeaders})).status,403);
  assert.equal(await getHosting(headers),null);
  assert.equal((await assign(user.id,'qa-tenant',{origin:'https://attacker.invalid'})).status,403);
  assert.equal((await assign(user.id,'qa-tenant',memberHeaders)).status,403);
  for(const slug of ['https://untrusted.invalid','nested.server','QA','',undefined]){
    assert.equal((await assign(user.id,slug)).status,400);
  }
  const otherMember=(await db.query("INSERT INTO easyopen_users(google_subject,email) VALUES('qa-other','other@example.invalid') RETURNING id")).rows[0];
  const otherToken=randomBytes(32).toString('hex');
  await db.query("INSERT INTO easyopen_device_sessions(token_hash,user_id,expires_at) VALUES ($1,$2,now()+interval '1 hour')",[hash(otherToken),otherMember.id]);
  const otherHeaders={authorization:'Bearer '+otherToken};
  const resultsForSlug=await Promise.all([assign(user.id,'qa-tenant'),assign(otherMember.id,'qa-tenant')]);
  assert.deepEqual(resultsForSlug.map(result=>result.status).sort(),[200,409]);
  const [hostedUser,freeUser,hostedHeaders,freeHeaders]=resultsForSlug[0].ok
    ?[user,otherMember,headers,otherHeaders]:[otherMember,user,otherHeaders,headers];
  const hostedOrigin='https://qa-tenant.jellyfin.mano.io.kr';
  assert.equal(await getHosting(hostedHeaders),hostedOrigin);
  assert.equal(await getHosting(freeHeaders),null);
  assert.equal((await assign(hostedUser.id,'another-server')).status,409);
  assert.equal((await assign(hostedUser.id,'qa-tenant')).status,200);
  let active=(await (await request('/v1/admin/jellyfin-hosting',{headers:adminHeaders})).json()).assignments;
  assert.deepEqual(active,[{userId:hostedUser.id,slug:'qa-tenant',active:true}]);
  if(hostedUser.id===user.id){
    assert.equal((await (await request('/v1/me/jellyfin-hosting',{headers:memberHeaders})).json()).url,hostedOrigin);
    const purchases=await request('/workspace/purchases',{headers:memberHeaders});
    assert.match(await purchases.text(),/Jellyfin 호스팅/);
  }
  assert.equal((await assign(hostedUser.id,null)).status,200);
  assert.equal((await assign(hostedUser.id,null)).status,200);
  assert.equal(await getHosting(hostedHeaders),null);
  assert.equal((await assign(freeUser.id,'qa-tenant')).status,409);
  assert.equal((await assign(hostedUser.id,'qa-tenant')).status,200);
  assert.equal(await getHosting(hostedHeaders),hostedOrigin);
  assert.equal((await assign(freeUser.id,'qa-other-tenant')).status,200);
  assert.equal(await getHosting(freeHeaders),'https://qa-other-tenant.jellyfin.mano.io.kr');
  assert.equal(await getHosting(hostedHeaders),hostedOrigin);
  active=(await (await request('/v1/admin/jellyfin-hosting',{headers:adminHeaders})).json()).assignments;
  assert.equal(active.length,2);
  assert.equal((await db.query("SELECT count(*)::int AS count FROM easyopen_audit_events WHERE action='jellyfin_hosting.assign'")).rows[0].count,3);
  assert.equal((await db.query("SELECT count(*)::int AS count FROM easyopen_audit_events WHERE action='jellyfin_hosting.revoke'")).rows[0].count,1);
  await db.query('ALTER TABLE easyopen_jellyfin_hosting RENAME TO qa_jellyfin_hosting');
  try{
    assert.equal((await request('/v1/auth/device/session',{headers})).status,200);
    assert.equal((await request(hostingPath,{headers})).status,503);
  }finally{await db.query('ALTER TABLE qa_jellyfin_hosting RENAME TO easyopen_jellyfin_hosting');}
  assert.equal((await request('/v1/auth/device/session',{method:'DELETE',headers})).status,200);
  assert.equal((await request('/v1/auth/device/session',{headers})).status,401);
  assert.equal((await request(hostingPath,{headers})).status,401);
  const archivedSlug=hostedUser.id===otherMember.id?'qa-tenant':'qa-other-tenant';
  const billing=await post('/v1/billing/checkout-sessions',{},adminHeaders);assert.equal(billing.status,503);assert.equal((await billing.json()).error,'billing_provider_not_configured');
  const records=(await db.query('SELECT device_hash,user_code_hash FROM easyopen_device_requests')).rows;assert.ok(!JSON.stringify(records).includes(a.deviceCode));assert.ok(!JSON.stringify(records).includes(a.userCode));
  const loggedIn=await request('/workspace/purchases',{headers:{cookie:'easyopen_session='+browserToken}});assert.equal(loggedIn.status,200);assert.ok((await loggedIn.text()).includes('qa@example.invalid'));
  const adminDenied=await request('/v1/admin/users',{headers:{cookie:'easyopen_session='+browserToken}});assert.equal(adminDenied.status,403);
  const fakeState=await request('/v1/auth/google/callback?code=unused&state=malformed',{headers:{cookie:'easyopen_oauth_state=malformed'}});assert.equal(fakeState.status,400);

  const deletionPath='/v1/me/account-deletion';
  const cleanupPath='/v1/admin/jellyfin-hosting/cleanup';
  const deletionHeaders=async(id,email,age=0)=>({origin:publicOrigin,cookie:'easyopen_session='+await new SignJWT({
    sub:id,email,verifyAccountDeletion:true,
  }).setProtectedHeader({alg:'HS256'}).setIssuer('easyopen-account-api').setAudience('easyopen')
    .setIssuedAt(Math.floor(Date.now()/1000)-age).setExpirationTime('1h').sign(new TextEncoder().encode(secret))});
  const confirmed={userId:otherMember.id,confirm:true};
  const verified=await deletionHeaders(otherMember.id,'other@example.invalid');
  const expiredVerification=await deletionHeaders(otherMember.id,'other@example.invalid',601);
  assert.match(await (await request('/workspace/delete-account')).text(),/Google 계정 확인하고 계속/);
  assert.match(await (await request('/workspace/delete-account',{headers:verified})).text(),/계정 영구 삭제/);
  assert.match(await (await request('/workspace/delete-account',{headers:expiredVerification})).text(),/Google 계정 확인하고 계속/);
  assert.deepEqual(await (await request(deletionPath)).json(),{session:null,deletionVerified:false});
  assert.equal((await post(deletionPath,confirmed,otherHeaders)).status,403);
  assert.equal((await post(deletionPath,confirmed,{...otherHeaders,origin:publicOrigin})).status,401);
  assert.equal((await post(deletionPath,confirmed,{...verified,origin:'https://attacker.invalid'})).status,403);
  assert.equal((await post(deletionPath,confirmed,expiredVerification)).status,403);
  assert.equal((await post(deletionPath,{userId:user.id,confirm:true},verified)).status,403);
  assert.equal((await post(deletionPath,{userId:user.id,confirm:true},{...memberHeaders,origin:publicOrigin})).status,403);
  assert.equal((await post(deletionPath,{...confirmed,confirm:false},verified)).status,400);

  await db.query(`INSERT INTO easyopen_subscriptions(user_id,provider,product_key,status)
    VALUES($1,'fixture','hosting','active')`,[otherMember.id]);
  assert.equal((await post(deletionPath,confirmed,verified)).status,409);
  await db.query(`UPDATE easyopen_subscriptions SET status='canceled' WHERE user_id=$1`,[otherMember.id]);
  const approved=await start();
  assert.equal((await approve(approved.userCode,verified)).status,200);

  await db.query('ALTER TABLE easyopen_audit_events RENAME TO qa_audit_events');
  try{assert.equal((await post(deletionPath,confirmed,verified)).status,500);}
  finally{await db.query('ALTER TABLE qa_audit_events RENAME TO easyopen_audit_events');}
  assert.equal(await getHosting(otherHeaders),`https://${archivedSlug}.jellyfin.mano.io.kr`);
  assert.equal((await request('/v1/auth/device/session',{headers:otherHeaders})).status,200);

  const deletions=await Promise.all([post(deletionPath,confirmed,verified),post(deletionPath,confirmed,verified)]);
  assert.deepEqual(deletions.map(result=>result.status).sort(),[200,401]);
  const deleted=deletions.find(result=>result.ok);
  assert.deepEqual(await deleted.json(),{deleted:true,hostingCleanupPending:true});
  assert.match(deleted.headers.get('set-cookie'),/easyopen_session=;/);
  assert.deepEqual(await (await request('/v1/me',{headers:verified})).json(),{session:null,admin:false});
  assert.equal((await request('/v1/auth/device/session',{headers:otherHeaders})).status,401);
  assert.equal((await request(hostingPath,{headers:otherHeaders})).status,401);
  assert.equal((await post('/v1/auth/device/exchange',{deviceCode:approved.deviceCode})).status,400);
  assert.equal((await db.query('SELECT id FROM easyopen_subscriptions WHERE user_id=$1',[otherMember.id])).rowCount,0);
  assert.equal((await db.query('SELECT id FROM easyopen_audit_events WHERE target_id=$1',[otherMember.id])).rowCount,0);
  assert.deepEqual((await (await request('/v1/me',{headers:memberHeaders})).json()).session,{userId:user.id,email:'qa@example.invalid'});

  const cleanup=(auth=adminHeaders)=>request(cleanupPath+'/'+archivedSlug,{headers:auth,method:'PUT'});
  assert.equal((await request(cleanupPath,{headers:memberHeaders})).status,403);
  assert.equal((await cleanup({...adminHeaders,origin:'https://attacker.invalid'})).status,403);
  assert.equal((await cleanup({...memberHeaders,origin:publicOrigin})).status,403);
  const queue=(await (await request(cleanupPath,{headers:adminHeaders})).json()).servers;
  assert.deepEqual(queue.map(({slug})=>slug),[archivedSlug]);
  assert.ok(queue[0].revokedAt);
  assert.match(await (await request('/admin',{headers:adminHeaders})).text(),new RegExp(archivedSlug));
  const otherSlug=archivedSlug==='qa-tenant'?'qa-other-tenant':'qa-tenant';
  assert.equal((await request(`${cleanupPath}/${otherSlug}`,{method:'PUT',headers:adminHeaders})).status,404);
  assert.equal((await cleanup()).status,200);
  assert.equal((await cleanup()).status,200);
  assert.deepEqual((await (await request(cleanupPath,{headers:adminHeaders})).json()).servers,[]);
  assert.equal((await assign(adminUser.id,archivedSlug)).status,409);
  assert.equal((await db.query("SELECT count(*)::int AS count FROM easyopen_audit_events WHERE action='jellyfin_hosting.cleanup'")).rows[0].count,1);

  const verifiedAdmin=await deletionHeaders(adminUser.id,'admin@example.invalid');
  let deletedAdmin;
  if(process.env.EASYOPEN_UI_NODE){
    const require=createRequire(new URL('../../web/package.json',import.meta.url));
    const {chromium}=require('@playwright/test');
    const browser=await chromium.launch();
    try{
      const page=await browser.newPage({viewport:{width:320,height:760}});
      await page.context().addCookies([{name:'easyopen_session',value:verifiedAdmin.cookie.split('=')[1],url:origin,httpOnly:true}]);
      let attempts=0;
      await page.route(origin+deletionPath,async route=>{
        if(++attempts===1)return route.fulfill({status:503,json:{error:'temporarily_unavailable'}});
        const response=await route.fetch({headers:{...await route.request().allHeaders(),origin:publicOrigin}});
        await route.fulfill({response});
      });
      await page.goto(origin+'/workspace/delete-account');
      const confirm=page.getByRole('checkbox',{name:/영구 삭제/});
      const submit=page.getByRole('button',{name:'계정 영구 삭제'});
      await confirm.waitFor();
      assert.equal(await submit.isEnabled(),false);
      assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
      await confirm.check();
      await submit.click();
      await page.getByRole('alert').filter({hasText:'삭제 결과를 확인하지 못했습니다'}).waitFor();
      const response=page.waitForResponse(result=>result.url()===origin+deletionPath&&result.request().method()==='POST');
      await submit.click();
      const saved=await response;
      deletedAdmin=await saved.json();
      assert.equal(saved.status(),200,deletedAdmin.error??'Account deletion failed');
      await page.getByRole('status').filter({hasText:'EasyOpen 계정을 삭제했습니다'}).waitFor();
      await page.getByRole('link',{name:'내 계정으로 돌아가기'}).click();
      await page.getByRole('link',{name:'Google로 로그인'}).waitFor();
      assert.equal(attempts,2);
    }finally{await browser.close();}
  }else{
    const deleteAdmin=await post(deletionPath,{userId:adminUser.id,confirm:true},verifiedAdmin);
    deletedAdmin=await deleteAdmin.json();
  }
  assert.deepEqual(deletedAdmin,{deleted:true,hostingCleanupPending:false});
  assert.equal((await request('/v1/admin/users',{headers:adminHeaders})).status,403);
  const retainedGrant=(await db.query(`SELECT source_id FROM easyopen_entitlements WHERE user_id=$1 AND entitlement_key='commercial:jellyfin-plus'`,[user.id])).rows[0];
  assert.match(retainedGrant.source_id,/^deleted-operator:/);
  assert.equal((await db.query('SELECT id FROM easyopen_audit_events WHERE actor_user_id=$1',[adminUser.id])).rowCount,0);
  if(process.env.EASYOPEN_UI_NODE){const result=await exec(process.env.EASYOPEN_UI_NODE,['scripts/verify-workspace-ui.mjs'],{cwd:new URL('../../../',import.meta.url),env:{...process.env,EASYOPEN_ACCOUNT_WEB_NODE:process.execPath},timeout:60000});console.log(result.stdout.trim());}
  console.log('PASS: migrations, device authorization, entitlements, concurrent hosting assignment, account deletion and hosting cleanup.');
}finally{
  if(web){web.kill('SIGTERM');await new Promise(resolve=>{if(web.exitCode!==null)return resolve();web.once('exit',resolve);});}
  if(server){server.kill('SIGTERM');await new Promise(resolve=>{if(server.exitCode!==null||web.exitCode!==null)return resolve();server.once('exit',resolve);});}
  if(db)await db.end();
  if(created){const {stdout}=await exec(docker,['inspect','--format','{{index .Config.Labels "kr.io.mano.easyopen.qa"}}',name]);if(stdout.trim()!==name)throw new Error('Refusing to remove unowned QA container');await exec(docker,['rm','-f','-v',name]);}
}
