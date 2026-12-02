import {access} from 'node:fs/promises';
import {posix} from 'node:path';
import type {NetworkInterfaceInfo} from 'node:os';
import {setTimeout as delay} from 'node:timers/promises';

export const JELLYFIN_LOCAL_URL='http://127.0.0.1:8096';
export const JELLYFIN_PORT=8096;
export const JELLYFIN_MAC_DOWNLOAD_URL='https://github.com/jellyfin/jellyfin-server-macos/releases';

export type JellyfinMacStatus={
  supported:boolean;
  installed:boolean;
  running:boolean;
  appPath:string|null;
  url:string;
  message:string;
};

export function jellyfinMacCandidates(home:string):string[]{
  return ['/Applications/Jellyfin.app',posix.join(home,'Applications','Jellyfin.app')];
}

export async function findJellyfinMacApp(home:string,canAccess:(path:string)=>Promise<unknown>=access):Promise<string|null>{
  for(const candidate of jellyfinMacCandidates(home)){
    try{await canAccess(candidate);return candidate;}catch{continue;}
  }
  return null;
}

export async function readJellyfinPublicInfo(url=JELLYFIN_LOCAL_URL,request:typeof fetch=fetch):Promise<{id:string}|null>{
  try{
    const response=await request(`${url}/System/Info/Public`,{signal:AbortSignal.timeout(1500),redirect:'error'});
    const contentType=response.headers.get('content-type')??'';
    if(!response.ok||!contentType.toLowerCase().includes('application/json'))return null;
    const info=await response.json() as {ProductName?:unknown;Id?:unknown;ServerName?:unknown}|null;
    if(info?.ProductName!=='Jellyfin Server'||typeof info.Id!=='string'||!info.Id.trim()||
      typeof info.ServerName!=='string'||!info.ServerName.trim())return null;
    return {id:info.Id};
  }catch{return null;}
}

export async function isJellyfinLocalServerRunning(request:typeof fetch=fetch):Promise<boolean>{
  return Boolean(await readJellyfinPublicInfo(JELLYFIN_LOCAL_URL,request));
}

export async function waitForJellyfinReady(probe=()=>isJellyfinLocalServerRunning(),attempts=60,intervalMs=2000):Promise<boolean>{
  for(let attempt=0;attempt<attempts;attempt++){
    if(await probe())return true;
    if(attempt+1<attempts)await delay(intervalMs);
  }
  return false;
}

export async function readJellyfinMacStatus(home:string,canAccess:(path:string)=>Promise<unknown>=access,request:typeof fetch=fetch):Promise<JellyfinMacStatus>{
  const [appPath,running]=await Promise.all([findJellyfinMacApp(home,canAccess),isJellyfinLocalServerRunning(request)]);
  const installed=Boolean(appPath);
  return {
    supported:true,installed,running,appPath,url:JELLYFIN_LOCAL_URL,
    message:running?'Jellyfin을 이 Mac에서 사용 중입니다.':installed?'공식 Jellyfin 앱을 감지했지만 현재는 멈춰 있습니다.':'공식 Jellyfin 앱을 Applications에 설치하면 EasyOpen이 자동으로 감지합니다.',
  };
}

export function isPrivateIpv4(address:string):boolean{
  const parts=address.split('.').map(Number);
  if(parts.length!==4||parts.some(part=>!Number.isInteger(part)||part<0||part>255))return false;
  return parts[0]===10||(parts[0]===172&&parts[1]>=16&&parts[1]<=31)||(parts[0]===192&&parts[1]===168);
}

export function selectLanIpv4(interfaces:NodeJS.Dict<NetworkInterfaceInfo[]>):string|null{
  const candidates=Object.entries(interfaces).flatMap(([name,entries])=>(entries??[]).map(entry=>({name,entry})))
    .filter(({name,entry})=>/^(en|eth|wi-?fi|wlan)/i.test(name)&&entry.family==='IPv4'&&!entry.internal&&isPrivateIpv4(entry.address));
  candidates.sort((left,right)=>{
    const rank=(name:string)=>name==='en0'?0:name==='en1'?1:/^(en|eth)/.test(name)?2:3;
    return rank(left.name)-rank(right.name)||left.name.localeCompare(right.name);
  });
  return candidates[0]?.entry.address??null;
}

export function jellyfinLanUrl(address:string|null):string|null{
  return address&&isPrivateIpv4(address)?`http://${address}:${JELLYFIN_PORT}`:null;
}

export async function verifiedJellyfinLanUrl(lanUrl:string|null,readInfo=readJellyfinPublicInfo):Promise<string|null>{
  if(!lanUrl)return null;
  const [local,lan]=await Promise.all([readInfo(JELLYFIN_LOCAL_URL),readInfo(lanUrl)]);
  return local&&lan?.id===local.id?lanUrl:null;
}
