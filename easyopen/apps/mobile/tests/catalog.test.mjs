import test from 'node:test';import assert from 'node:assert/strict';import {readFileSync} from 'node:fs';
import {fetchRemoteCatalog,validateCatalog} from '../src/catalog.ts';
const apps=JSON.parse(readFileSync(new URL('../../catalog/apps.json',import.meta.url),'utf8'));
const klecksSource=JSON.parse(readFileSync(new URL('../assets/opensource/klecks.json',import.meta.url),'utf8'));
test('Android 카탈로그는 스토어 후보와 EasyOpen 내부 실행을 구분',()=>{
 const android=apps.filter(x=>x.os.includes('android'));
 assert.ok(android.length>=3);
 for(const app of android){
  const install=app.install.android;
  assert.ok(install);
  if(install.method==='bundled-open-source'){assert.equal(app.id,'klecks');assert.equal(install.storeUrl,undefined);continue;}
  if(install.method==='easyopen-client'){assert.equal(app.id,'jellyfin');assert.equal(install.storeUrl,undefined);continue;}
  assert.ok(install.storeUrl);const u=new URL(install.storeUrl);assert.equal(u.protocol,'https:');assert.ok(u.hostname==='play.google.com');assert.ok(install.packageName);
 }
});
test('Klecks의 공식 소스가 번들과 일치하고 두 모바일 플랫폼에서 내부 실행한다', () => {
  const program = apps.find(app => app.id === 'klecks');
  assert.equal(program.name, 'Klecks');
  assert.equal(program.sourceUrl, klecksSource.source);
  assert.deepEqual(program.os, ['android', 'ios']);
  assert.deepEqual(program.publication, {mobileLocal: true});
  for (const platform of program.os) {
    assert.deepEqual(program.install[platform], {method:'bundled-open-source',validated:false});
  }
  assert.ok(!apps.some(app => app.id.startsWith('easyopen-local') || app.id === 'easyopen-document-scan'));
});
test('Android 카탈로그 항목을 실기기 설치 검증으로 표시하지 않음',()=>{
 for(const app of apps){assert.notEqual(app.install.android?.validated,true)}
});
test('원격 Catalog 검증은 중복 ID와 비 HTTPS URL을 거절',()=>{
 assert.equal(validateCatalog(apps).length,apps.length);
 assert.throws(()=>validateCatalog([...apps,apps[0]]));
 assert.throws(()=>validateCatalog([{...apps[0],officialUrl:'http://example.com'}]));
});
test('원격 Catalog 조회는 정상 응답만 사용',async()=>{
 const original=globalThis.fetch;
 try{
  globalThis.fetch=async()=>({ok:true,json:async()=>apps});
  assert.equal((await fetchRemoteCatalog()).length,apps.length);
  globalThis.fetch=async()=>({ok:false,status:503});
  await assert.rejects(()=>fetchRemoteCatalog(),/HTTP 503/);
 }finally{globalThis.fetch=original}
});
