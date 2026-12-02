import test from 'node:test';
import assert from 'node:assert/strict';
import {desktopJellyfinGuide} from '../src/jellyfin-guide.ts';

test('Jellyfin 가이드는 실행 중인 서버를 열고 라이브러리와 모바일을 연결한다',()=>{
  const guide=desktopJellyfinGuide;
  assert.equal(guide.length,4);
  assert.deepEqual(guide.map(step=>step.title),['이 컴퓨터의 서버 열기','첫 관리자 설정','미디어 폴더 연결','휴대폰에서 이어 보기']);
  assert.match(guide[0].body,/실행한 뒤 EasyOpen/);
  assert.doesNotMatch(guide[0].body,/Docker|설치/);
  assert.match(guide[2].body,/Jellyfin의 라이브러리 설정/);
  assert.match(guide[3].body,/같은 네트워크/);
});
