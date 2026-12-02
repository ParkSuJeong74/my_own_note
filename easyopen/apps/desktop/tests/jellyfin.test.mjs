import test from 'node:test';
import assert from 'node:assert/strict';
import {findJellyfinMacApp,isJellyfinLocalServerRunning,isPrivateIpv4,JELLYFIN_LOCAL_URL,JELLYFIN_MAC_DOWNLOAD_URL,jellyfinLanUrl,jellyfinMacCandidates,readJellyfinMacStatus,selectLanIpv4,verifiedJellyfinLanUrl,waitForJellyfinReady} from '../electron/jellyfin.ts';

test('Jellyfin macOS 앱은 시스템과 사용자 Applications 경로만 탐색',()=>{
  assert.deepEqual(jellyfinMacCandidates('/Users/test'),['/Applications/Jellyfin.app','/Users/test/Applications/Jellyfin.app']);
  assert.deepEqual(jellyfinMacCandidates('/Users/test/'),['/Applications/Jellyfin.app','/Users/test/Applications/Jellyfin.app']);
});

test('Mac 미설치 안내는 Jellyfin 공식 HTTPS 다운로드 경로만 사용',()=>{
  const url=new URL(JELLYFIN_MAC_DOWNLOAD_URL);
  assert.equal(url.protocol,'https:');
  assert.equal(url.hostname,'github.com');
  assert.equal(url.pathname,'/jellyfin/jellyfin-server-macos/releases');
});

test('첫 번째로 실제 접근 가능한 Jellyfin 앱만 반환',async()=>{
  const visited=[];
  const found=await findJellyfinMacApp('/Users/test',async path=>{visited.push(path);if(path.startsWith('/Applications/'))throw new Error('missing');});
  assert.equal(found,'/Users/test/Applications/Jellyfin.app');
  assert.equal(visited.length,2);
});

test('로컬 Jellyfin health는 다른 제품, 빈 응답, HTTP 오류와 이동을 거부한다',async()=>{
  const publicInfo={ProductName:'Jellyfin Server',Id:'server',ServerName:'My library'};
  const response=(value,status=200,type='application/json')=>async(url,options)=>{
    assert.equal(url,`${JELLYFIN_LOCAL_URL}/System/Info/Public`);
    assert.equal(options.redirect,'error');
    return new Response(JSON.stringify(value),{status,headers:{'content-type':type}});
  };
  assert.equal(await isJellyfinLocalServerRunning(response(publicInfo)),true);
  assert.equal(await isJellyfinLocalServerRunning(response({})),false);
  assert.equal(await isJellyfinLocalServerRunning(response({...publicInfo,Id:' '})),false);
  assert.equal(await isJellyfinLocalServerRunning(response({...publicInfo,ProductName:'Other Server'})),false);
  assert.equal(await isJellyfinLocalServerRunning(response(publicInfo,503)),false);
  assert.equal(await isJellyfinLocalServerRunning(response(publicInfo,200,'text/html')),false);
  assert.equal(await isJellyfinLocalServerRunning(response(publicInfo,302)),false);
  assert.equal(await isJellyfinLocalServerRunning(async()=>{throw new Error('offline');}),false);
});

test('기존 설치 호환 감지와 사용 상태를 사용자 용어로 분리',async()=>{
  const status=await readJellyfinMacStatus('/Users/test',async()=>undefined,async()=>new Response('',{status:503}));
  assert.equal(status.installed,true);
  assert.equal(status.running,false);
  assert.match(status.message,/공식 Jellyfin 앱.*멈춰/);
  assert.doesNotMatch(status.message,/설치되어/);
});

test('Mac에 Jellyfin이 없으면 Applications 공식 설치를 안내',async()=>{
  const status=await readJellyfinMacStatus('/Users/test',async()=>{throw new Error('missing');},async()=>new Response('',{status:503}));
  assert.equal(status.installed,false);
  assert.match(status.message,/공식 Jellyfin 앱/);
  assert.match(status.message,/Applications/);
});

test('LAN 연결 주소는 사설 IPv4만 사용하고 en0를 우선',()=>{
  const entry=(address,internal=false)=>({address,netmask:'255.255.255.0',family:'IPv4',mac:'00:00:00:00:00:00',internal,cidr:`${address}/24`});
  assert.equal(isPrivateIpv4('192.168.0.7'),true);
  assert.equal(isPrivateIpv4('8.8.8.8'),false);
  assert.equal(selectLanIpv4({docker0:[entry('172.17.0.1')],en1:[entry('10.0.0.4')],en0:[entry('192.168.0.7')],lo0:[entry('127.0.0.1',true)]}),'192.168.0.7');
  assert.equal(selectLanIpv4({docker0:[entry('172.17.0.1')]}),null);
  assert.equal(selectLanIpv4({'Wi-Fi':[entry('192.168.0.8')],'vEthernet (WSL)':[entry('172.17.0.1')]}),'192.168.0.8');
  assert.equal(selectLanIpv4({'Ethernet 2':[entry('192.168.0.9')]}),'192.168.0.9');
  assert.equal(jellyfinLanUrl('192.168.0.7'),'http://192.168.0.7:8096');
  assert.equal(jellyfinLanUrl('8.8.8.8'),null);
});

test('모바일 공유 주소는 루프백과 LAN에서 같은 Jellyfin ID가 응답할 때만 표시한다',async()=>{
  const lan='http://192.168.0.7:8096';
  const server={id:'server'};
  assert.equal(await verifiedJellyfinLanUrl(lan,async()=>server),lan);
  assert.equal(await verifiedJellyfinLanUrl(lan,async url=>url===lan?{id:'other'}:server),null);
  assert.equal(await verifiedJellyfinLanUrl(lan,async url=>url===lan?null:server),null);
  assert.equal(await verifiedJellyfinLanUrl(lan,async url=>url===lan?server:null),null);
  assert.equal(await verifiedJellyfinLanUrl(null,async()=>assert.fail('missing LAN address should not be probed')),null);
});

test('기존 서버 시작 시 Jellyfin 제품 응답이 확인될 때까지 다시 조회한다',async()=>{
  let probes=0;
  assert.equal(await waitForJellyfinReady(async()=>++probes===2,3,0),true);
  assert.equal(probes,2);
  assert.equal(await waitForJellyfinReady(async()=>false,2,0),false);
});
