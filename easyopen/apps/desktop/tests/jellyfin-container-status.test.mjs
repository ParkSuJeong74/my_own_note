import assert from 'node:assert/strict';
import test from 'node:test';
import {readDesktopJellyfinStatus,readJellyfinContainerStatus} from '../electron/jellyfin-container-status.ts';

const container={id:'abc',name:'easyopen-jellyfin',image:'approved',status:'Up',state:'running'};
test('Docker 조회 실패는 미설치와 구분한다',async()=>{
 const result=await readJellyfinContainerStatus(async()=>{throw Error('daemon down')});
 assert.equal(result.state,'unknown');assert.equal(result.running,false);
});
test('관리 컨테이너가 없으면 다른 서버가 응답해도 실행 중으로 표시하지 않는다',async()=>{
 let probes=0;
 const result=await readJellyfinContainerStatus(async()=>[],async()=>{probes++;return true});
 assert.equal(result.state,'missing');assert.equal(probes,0);
});
test('중지된 컨테이너와 실행 중이지만 준비되지 않은 컨테이너를 구분한다',async()=>{
 assert.equal((await readJellyfinContainerStatus(async()=>[{...container,state:'exited'}],async()=>true)).state,'stopped');
 assert.equal((await readJellyfinContainerStatus(async()=>[container],async()=>false)).state,'starting');
 assert.equal((await readJellyfinContainerStatus(async()=>[container],async()=>{throw Error()})).state,'starting');
 assert.equal((await readJellyfinContainerStatus(async()=>[container],async()=>true)).state,'running');
});
test('Desktop은 실행 중인 Jellyfin을 Docker 조회 없이 연결한다',async()=>{
 const result=await readDesktopJellyfinStatus(async()=>true,async()=>assert.fail('Docker was queried'));
 assert.equal(result.source,'local');
 assert.equal(result.state,'running');
 assert.equal(result.running,true);
 assert.equal(result.url,'http://127.0.0.1:8096');
});
test('로컬 응답 없을 때 기존 컨테이너 상태만 조회하고 미확인 상태에서는 설치를 제안하지 않는다',async()=>{
 const offline=async()=>false;
 const stopped=await readDesktopJellyfinStatus(offline,()=>readJellyfinContainerStatus(async()=>[{...container,state:'exited'}]));
 assert.equal(stopped.source,'container');
 assert.equal(stopped.state,'stopped');
 assert.equal(stopped.installed,true);
 const missing=await readDesktopJellyfinStatus(offline,()=>readJellyfinContainerStatus(async()=>[]));
 assert.equal(missing.source,null);
 assert.equal(missing.state,'missing');
 assert.doesNotMatch(missing.message,/Docker|설치/);
 const unknown=await readDesktopJellyfinStatus(offline,()=>readJellyfinContainerStatus(async()=>{throw Error('daemon down')}));
 assert.equal(unknown.source,null);
 assert.equal(unknown.state,'unknown');
 assert.equal(unknown.running,false);
});
