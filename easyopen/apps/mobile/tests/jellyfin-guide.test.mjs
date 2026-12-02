import test from 'node:test';
import assert from 'node:assert/strict';
import {jellyfinMobileGuide} from '../src/jellyfin-guide.ts';

test('모바일 Jellyfin 가이드는 PC나 NAS 서버 주소로 내부 재생을 안내',()=>{
  assert.deepEqual(jellyfinMobileGuide.map(step=>step.title),['Jellyfin 서버 확인','서버 주소 추가','Jellyfin 로그인','영상 골라서 재생']);
  assert.match(jellyfinMobileGuide[0].body,/같은 네트워크.*PC나 NAS/);
  assert.doesNotMatch(jellyfinMobileGuide[0].body,/Docker|Windows 또는 Mac의 EasyOpen/);
  assert.match(jellyfinMobileGuide[2].body,/비밀번호를 따로 수집하지/);
  assert.match(jellyfinMobileGuide[3].body,/서버 실행 상태, 같은 네트워크, 주소/);
});
