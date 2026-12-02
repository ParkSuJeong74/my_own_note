import {test} from 'node:test';
import assert from 'node:assert/strict';
import catalog from '../src/catalog.generated.json' with {type:'json'};
import {appsForPlatform, filterMobileApps, managedMobileApps, mobileCategories, mobileLaunchMode, publicMobileApps, refreshMobileAppPresentation, toggleSaved} from '../src/mobile-view-model.ts';

const klecks = catalog.find(app => app.id === 'klecks');
const jellyfin = catalog.find(app => app.id === 'jellyfin');
const vlc = catalog.find(app => app.id === 'vlc');

test('Android list excludes Windows-only CosyVoice',()=>{
  const list=appsForPlatform(catalog,'android');
  assert.ok(list.some(app=>app.id==='localsend'));
  assert.ok(!list.some(app=>app.id==='cosyvoice'));
});
test('두 모바일 플랫폼에서 Klecks를 서버 없이 열고 Jellyfin을 별도로 제공한다', () => {
  for (const platform of ['android', 'ios']) {
    const list = publicMobileApps([jellyfin, vlc, klecks], platform);
    assert.deepEqual(list.map(app => app.id), ['klecks', 'jellyfin']);
    assert.deepEqual(list.map(app => mobileLaunchMode(app, platform)), ['klecks', 'jellyfin']);
    assert.deepEqual(publicMobileApps(catalog, platform).map(app => app.id), list.map(app => app.id));
  }
});
test('이전 모바일 빌드는 실행 코드가 포함된 Jellyfin만 표시한다',()=>{
  const legacyList=catalog.filter(app=>app.os.includes('android')&&app.publication?.mobile===true);
  assert.deepEqual(legacyList.map(app=>app.id),['jellyfin']);
});
test('내 프로그램은 실제 Jellyfin 연결이 있을 때만 표시',()=>{
  for(const platform of ['android','ios']){
    assert.deepEqual(managedMobileApps(catalog,false,platform),[]);
    assert.deepEqual(managedMobileApps(catalog,true,platform).map(app=>app.id),['jellyfin']);
  }
});
test('이전 원격 카탈로그의 Jellyfin 안내를 반영하면서 Klecks를 유지한다', () => {
  const bundled = publicMobileApps(catalog, 'ios');
  const update = {...jellyfin, summary: '원격에서 갱신한 안내'};
  const refreshed = refreshMobileAppPresentation(bundled, [update], 'ios');
  assert.deepEqual(refreshed, [klecks, update]);
});
test('원격 카탈로그의 스토어 링크나 새로운 앱이 내부 실행 경로를 대체할 수 없다', () => {
  const bundled = publicMobileApps(catalog, 'android');
  const remote = [
    {...klecks, name: '다른 앱', summary: '스토어 안내', install: vlc.install},
    {...vlc, publication: {mobile: true, mobileLocal: true}},
    {...jellyfin, summary: '갱신한 설명', install: {...jellyfin.install, android: {
      ...jellyfin.install.android, storeUrl: vlc.install.android.storeUrl,
    }}},
  ];
  const refreshed = refreshMobileAppPresentation(bundled, remote, 'android');
  assert.deepEqual(refreshed, [klecks, {...jellyfin, summary: '갱신한 설명'}]);
  assert.deepEqual(refreshMobileAppPresentation(bundled,[{...klecks,name:'변경한 이름',summary:'갱신한 출처'}],'android'),bundled);
});
test('고정 ID와 공식 소스, 플랫폼, 공개 플래그, 내부 실행 방식이 모두 필요하다', () => {
  for (const app of [
    {...klecks, id:'easyopen-local-video'},
    {...klecks, id:'easyopen-document-scan'},
    {...klecks, sourceUrl:'https://example.net/klecks'},
    {...klecks, sourceUrl:undefined},
    {...klecks, os: ['android']},
    {...klecks, publication: {mobile: true}},
    {...klecks, install: {}},
    {...klecks, install:{...klecks.install,ios:{...klecks.install.ios,storeUrl:'https://example.net/store'}}},
    {...jellyfin, install: klecks.install},
  ]) {
    assert.equal(mobileLaunchMode(app, 'ios'), null);
  }
});
test('category list includes all, plus Android categories only',()=>{
  const result=mobileCategories(catalog);
  assert.equal(result[0],'전체');
  assert.ok(result.includes('파일 · 공유'));
  assert.ok(!result.includes('AI · 음성'));
});
test('search filters Android apps case-insensitively',()=>{
  const result=filterMobileApps(catalog,' LOCALsend ', '전체',[]);
  assert.deepEqual(result.map(app=>app.id),['localsend']);
});
test('saved filter does not return unselected programs',()=>{
  assert.deepEqual(filterMobileApps(catalog,'','전체',['vlc'],true).map(x=>x.id),['vlc']);
  assert.equal(filterMobileApps(catalog,'','전체',[],true).length,0);
});
test('saved IDs toggle in both directions without mutation',()=>{
  const start=['localsend'];
  assert.deepEqual(toggleSaved(start,'vlc'),['localsend','vlc']);
  assert.deepEqual(toggleSaved(start,'localsend'),[]);
  assert.deepEqual(start,['localsend']);
});
