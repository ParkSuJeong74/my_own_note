import {createAccountClient} from './account';
import {runMediaFolderCheck} from './jellyfin-plus';
import {readJellyfinContainerStatus} from './jellyfin-container-status';
import {app,BrowserWindow,clipboard,dialog,ipcMain,shell,session} from 'electron';
import {join} from 'node:path';
import {cpus,freemem,networkInterfaces,platform,totalmem,release} from 'node:os';
import {access,statfs} from 'node:fs/promises';
import {readFileSync} from 'node:fs';
import {allowedPackage,loadCatalog} from './registry';
import {buildArgs,readWingetStatus,readWingetUpdateStatus,runWinget,WinGetAction} from './winget';
import {detectNvidiaGpu,evaluateCosyVoiceReadiness,readinessBlockMessage} from './cosyvoice';
import {detectRuntime,runRuntimeAction,RuntimeAction} from './runtime';
import {ContainerAction,listManagedContainers,readManagedContainerLogs,runManagedContainerAction} from './container-manager';
import {containerAppSpec,cosyVoiceContainerSpec,loadCachedContainerImages,loadContainerImages,needsContainerUpdate,resolveContainerImages,saveCachedContainerImages,type ResolvedContainerImages} from './container-apps';
import {installContainerApp,waitForHealth,type InstallProgress} from './container-installer';
import {replaceContainerImage} from './container-updater';
import {classifyManagedNavigation,managedAppOrigin} from './embedded-app';
import {JELLYFIN_LOCAL_URL,jellyfinLanUrl,selectLanIpv4} from './jellyfin';
import {appUpdateStatus,checkAppUpdate,configureAppUpdater,downloadAppUpdate,installAppUpdate} from './app-updater';
let win:BrowserWindow|null=null;
const managedAppWindows=new Map<string,BrowserWindow>();
let busy=false;
let jellyfinMediaPath:string|undefined;
let activeContainerInstall:{id:string;controller:AbortController}|null=null;
const appIcon=join(app.getAppPath(),'build','icon.png');
app.setAsDefaultProtocolClient('easyopen');
const hasSingleInstanceLock=app.requestSingleInstanceLock();
if(!hasSingleInstanceLock)app.quit();
function focusMainWindow(){
  if(!win||win.isDestroyed())return;
  if(win.isMinimized())win.restore();
  win.show();win.focus();
}
app.on('second-instance',()=>focusMainWindow());
app.on('open-url',event=>{event.preventDefault();focusMainWindow();});
function trustworthy(e:Electron.IpcMainInvokeEvent){return Boolean(win&&e.sender.id===win.webContents.id);}
function authorize(e:Electron.IpcMainInvokeEvent){if(!trustworthy(e))throw new Error('잘못된 창의 요청');}
async function openManagedAppWindow(id:string,title:string,url:string){
  const existing=managedAppWindows.get(id);
  if(existing&&!existing.isDestroyed()){existing.show();existing.focus();return true;}
  const allowedOrigin=managedAppOrigin(url);
  const child=new BrowserWindow({width:1280,height:860,minWidth:900,minHeight:640,title:`${title} | EasyOpen`,icon:appIcon,parent:win??undefined,show:false,backgroundColor:'#f7f8fc',webPreferences:{contextIsolation:true,nodeIntegration:false,sandbox:true,webSecurity:true,partition:`easyopen-local-${id}`}});
  managedAppWindows.set(id,child);
  child.once('ready-to-show',()=>child.show());
  child.on('closed',()=>managedAppWindows.delete(id));
  child.webContents.session.setPermissionRequestHandler((_contents,_permission,callback)=>callback(false));
  child.webContents.setWindowOpenHandler(({url:target})=>{
    const action=classifyManagedNavigation(target,allowedOrigin);
    if(action==='external')void shell.openExternal(target);
    else if(action==='internal')void child.loadURL(target);
    return {action:'deny'};
  });
  child.webContents.on('will-navigate',(event,target)=>{
    const action=classifyManagedNavigation(target,allowedOrigin);
    if(action==='internal')return;
    event.preventDefault();
    if(action==='external')void shell.openExternal(target);
  });
  await child.loadURL(url);
  return true;
}
async function create(){
  win=new BrowserWindow({width:1200,height:820,minWidth:900,minHeight:660,title:'EasyOpen',icon:appIcon,backgroundColor:'#f7f8fc',show:false,webPreferences:{
    preload:join(__dirname,'preload.js'),contextIsolation:true,nodeIntegration:false,sandbox:true,
  }});
  win.once('ready-to-show',()=>win?.show());
  win.webContents.setWindowOpenHandler(()=>({action:'deny'}));
  win.webContents.on('will-navigate',e=>e.preventDefault());
  session.defaultSession.setPermissionRequestHandler((_webContents,_permission,callback)=>callback(false));
  if(process.env.EASYOPEN_DEV_URL==='http://127.0.0.1:5173'&&!app.isPackaged)await win.loadURL(process.env.EASYOPEN_DEV_URL);
  else await win.loadFile(join(app.getAppPath(),'dist','index.html'));
}
async function readCosyVoiceReadiness(){
  let freeDiskGb:number|null=null;
  try{const disk=await statfs(app.getPath('userData'));freeDiskGb=Math.floor(Number(disk.bavail)*Number(disk.bsize)/1024**3);}
  catch{freeDiskGb=null;}
  const [gpu,runtime]=await Promise.all([platform()==='win32'?detectNvidiaGpu():Promise.resolve(null),detectRuntime(platform())]);
  return evaluateCosyVoiceReadiness({platform:platform(),memoryGb:Math.round(totalmem()/1024**3),freeDiskGb,gpu,runtime});
}
app.whenReady().then(async()=>{
  let updatesEnabled=false;
  if(app.isPackaged)try{const packaged=JSON.parse(readFileSync(join(app.getAppPath(),'package.json'),'utf8')) as {easyopenUpdates?:unknown};updatesEnabled=packaged.easyopenUpdates===true;}catch{updatesEnabled=false;}
  configureAppUpdater({enabled:updatesEnabled,currentVersion:app.getVersion(),onChange:value=>win?.webContents.send('easyopen:app-update',value)});
  const catalog=loadCatalog();
  const bundledContainerImages=loadContainerImages(app.getAppPath());
  const containerImagesCache=join(app.getPath('userData'),'container-images-cache.json');
  const cachedContainerImages=loadCachedContainerImages(containerImagesCache);
  let containerImageState:ResolvedContainerImages={images:cachedContainerImages??bundledContainerImages,source:cachedContainerImages?'cache':'bundled'};
  let containerImagesRefreshedAt=0;
  let containerImagesRefresh:Promise<ResolvedContainerImages>|null=null;
  async function refreshContainerImages(force=false){
    if(!force&&Date.now()-containerImagesRefreshedAt<5*60*1000)return containerImageState;
    if(containerImagesRefresh)return containerImagesRefresh;
    containerImagesRefresh=resolveContainerImages({bundled:bundledContainerImages,cached:loadCachedContainerImages(containerImagesCache)}).then(result=>{
      containerImageState=result;containerImagesRefreshedAt=Date.now();
      if(result.source==='remote')saveCachedContainerImages(containerImagesCache,result.images);
      return result;
    }).finally(()=>{containerImagesRefresh=null;});
    return containerImagesRefresh;
  }
  void refreshContainerImages();
  ipcMain.handle('easyopen:machine',e=>{authorize(e);return {platform:platform(),release:release(),cpu:cpus()[0]?.model??'확인 불가',totalMemoryGb:Math.round(totalmem()/1024**3),freeMemoryGb:Math.round(freemem()/1024**3),gpu:'실제 GPU 진단 미구현',disk:'저장 공간 진단 미구현'};});
  ipcMain.handle('easyopen:app-update-guide',async e=>{authorize(e);await shell.openExternal('https://easy-open.mano.io.kr/download/');return true;});
  ipcMain.handle('easyopen:app-update-status',e=>{authorize(e);return appUpdateStatus();});
  ipcMain.handle('easyopen:app-update-check',e=>{authorize(e);return checkAppUpdate();});
  ipcMain.handle('easyopen:app-update-download',e=>{authorize(e);return downloadAppUpdate();});
  ipcMain.handle('easyopen:app-update-install',async e=>{authorize(e);if(appUpdateStatus().state!=='downloaded')return false;const choice=await dialog.showMessageBox(win!,{type:'info',title:'EasyOpen 업데이트',message:'업데이트를 설치하고 EasyOpen을 다시 시작할까요?',detail:'실행 중인 EasyOpen 작업을 마친 뒤 재시작합니다. 앱 데이터와 컨테이너 데이터는 유지됩니다.',buttons:['나중에','재시작하고 설치'],defaultId:1,cancelId:0,noLink:true});return choice.response===1?installAppUpdate():false;});
  ipcMain.handle('easyopen:runtime-status',e=>{authorize(e);return detectRuntime(platform());});
  ipcMain.handle('easyopen:runtime-action',async(e,action:unknown)=>{
    authorize(e);
    if(busy)return {ok:false,message:'다른 설치 작업이 진행 중입니다.'};
    if(action==='start-docker'){
      if(platform()==='darwin'){
        try{await access('/Applications/Docker.app');const error=await shell.openPath('/Applications/Docker.app');return error?{ok:false,message:error}:{ok:true,message:'Docker Desktop을 시작했습니다. 준비가 끝난 뒤 다시 확인하세요.'};}
        catch{return {ok:false,message:'Applications에서 Docker Desktop을 찾지 못했습니다. 공식 Docker Desktop을 설치하고 이용 조건을 확인해 주세요.'};}
      }
      if(platform()!=='win32')return {ok:false,message:'이 운영체제에서는 Docker Desktop 자동 실행을 지원하지 않습니다.'};
      const candidates=[process.env.LOCALAPPDATA&&join(process.env.LOCALAPPDATA,'Programs','Docker','Docker','Docker Desktop.exe'),process.env.ProgramFiles&&join(process.env.ProgramFiles,'Docker','Docker','Docker Desktop.exe')].filter((value):value is string=>Boolean(value));
      for(const candidate of candidates){try{await access(candidate);const error=await shell.openPath(candidate);return error?{ok:false,message:error}:{ok:true,message:'Docker Desktop을 시작했습니다. Engine 준비 후 다시 확인하세요.'};}catch{continue;}}
      return {ok:false,message:'Docker Desktop 실행 파일을 찾지 못했습니다. 직접 실행한 뒤 다시 확인하세요.'};
    }
    if(platform()!=='win32')return {ok:false,message:'macOS에서는 Docker Desktop의 공식 설치 화면에서 직접 설치하고 이용 조건을 확인해 주세요.'};
    if(!['install-wsl','install-docker'].includes(String(action)))return {ok:false,message:'허용되지 않은 Runtime 작업입니다.'};
    const selected=action as RuntimeAction;
    const detail=selected==='install-wsl'
      ?'Microsoft WSL2 기능을 설치합니다. 관리자 승인과 Windows 재부팅이 필요할 수 있습니다.'
      :'공식 WinGet 패키지 Docker.DockerDesktop을 설치합니다. Docker 이용약관과 조직별 유료 조건을 확인해야 합니다.';
    const choice=await dialog.showMessageBox(win!,{type:'warning',title:'EasyOpen Runtime 준비',message:selected==='install-wsl'?'WSL2를 설치할까요?':'Docker Desktop을 설치할까요?',detail,buttons:['취소','설치'],defaultId:0,cancelId:0,noLink:true});
    if(choice.response!==1)return {ok:false,message:'사용자가 취소했습니다.'};
    busy=true;
    try{return await runRuntimeAction(selected,message=>win?.webContents.send('easyopen:runtime-log',message));}
    finally{busy=false;}
  });
  ipcMain.handle('easyopen:containers',async e=>{authorize(e);if(!['win32','darwin'].includes(platform()))return [];try{return await listManagedContainers();}catch{return [];}});
  ipcMain.handle('easyopen:container-action',async(e,action:unknown,name:unknown)=>{
    authorize(e);
    if(!['win32','darwin'].includes(platform())||typeof name!=='string'||!['start','stop','restart','remove'].includes(String(action)))return {ok:false,message:'허용되지 않은 컨테이너 작업입니다.'};
    if(busy)return {ok:false,message:'다른 설치 작업이 진행 중입니다.'};
    const kind=action as ContainerAction;
    const destructive=kind==='remove';
    const choice=await dialog.showMessageBox(win!,{type:destructive?'warning':'question',title:'EasyOpen 컨테이너 관리',message:`${name} · ${kind}`,detail:destructive?'컨테이너를 제거합니다. 연결된 모델 volume과 결과물은 이 작업에서 삭제하지 않습니다.':'EasyOpen이 관리하는 컨테이너에만 작업을 실행합니다.',buttons:['취소','계속'],defaultId:0,cancelId:0,noLink:true});
    if(choice.response!==1)return {ok:false,message:'사용자가 취소했습니다.'};
    if(busy)return {ok:false,message:'다른 설치 작업이 진행 중입니다.'};
    busy=true;try{return await runManagedContainerAction(kind,name);}finally{busy=false;}
  });
  ipcMain.handle('easyopen:container-logs',async(e,name:unknown)=>{authorize(e);if(!['win32','darwin'].includes(platform())||typeof name!=='string')return '';try{return await readManagedContainerLogs(name);}catch(error){return error instanceof Error?error.message:'로그를 읽지 못했습니다.';}});
  ipcMain.handle('easyopen:container-app-status',async(e,id:unknown)=>{
    authorize(e);
    if(typeof id!=='string'||!['win32','darwin'].includes(platform()))return {available:false,message:'현재 Windows와 macOS에서만 제공하는 시험 기능입니다.'};
    try{
      const resolved=await refreshContainerImages();const spec=containerAppSpec(id,resolved.images);
      if(!spec)return {available:false,updateAvailable:false,source:resolved.source,message:'검증된 CosyVoice 이미지 digest가 아직 등록되지 않았습니다.'};
      const installed=(await listManagedContainers()).find(container=>container.name===spec.containerName);
      const updateAvailable=needsContainerUpdate(installed?.image,spec.image);
      return {available:true,updateAvailable,source:resolved.source,installedImage:installed?.image,availableImage:spec.image,message:updateAvailable?'새 CosyVoice 이미지가 준비되었습니다. 모델 데이터는 보존한 채 업데이트할 수 있습니다.':`승인된 컨테이너 이미지가 준비되었습니다. · ${resolved.source}`};
    }
    catch(error){return {available:false,message:error instanceof Error?error.message:'컨테이너 앱 명세를 확인하지 못했습니다.'};}
  });
  ipcMain.handle('easyopen:install-container-app',async(e,id:unknown)=>{
    authorize(e);
    if(!['win32','darwin'].includes(platform())||typeof id!=='string')return {ok:false,message:'현재 Windows와 macOS에서만 제공하는 시험 기능입니다.'};
    if(busy)return {ok:false,message:'다른 설치 작업이 진행 중입니다.'};
    const resolved=await refreshContainerImages();const spec=containerAppSpec(id,resolved.images,{mediaPath:id==='jellyfin'?jellyfinMediaPath:undefined});
    if(!spec)return {ok:false,message:'승인된 이미지 digest가 없어 설치할 수 없습니다.'};
    const blocked=id==='cosyvoice'?readinessBlockMessage(await readCosyVoiceReadiness()):null;
    if(blocked)return {ok:false,message:blocked};
    const target=catalog.find(item=>item.id===id);
    if(!target)return {ok:false,message:'카탈로그에 없는 앱입니다.'};
    const accessNotice=spec.networkScope==='lan'
      ? `같은 로컬 네트워크의 다른 기기에서도 ${spec.ports[0].host} 포트로 접속할 수 있습니다. 관리자 비밀번호를 설정하고 공유기에서 인터넷 포트 포워딩은 켜지 마세요.`
      : `화면은 이 PC의 127.0.0.1:${spec.ports[0].host}에만 열립니다.`;
    const choice=await dialog.showMessageBox(win!,{type:'warning',title:'EasyOpen 컨테이너 앱 설치',message:`${target.name}을 설치할까요?`,detail:`이미지: ${spec.image}\n설정 데이터는 전용 저장 공간에 보존됩니다.${spec.binds?.length?' 선택한 미디어 폴더는 읽기 전용으로 연결됩니다.':''} ${accessNotice}`,buttons:['취소','설치'],defaultId:0,cancelId:0,noLink:true});
    if(choice.response!==1)return {ok:false,message:'사용자가 취소했습니다.'};
    if(busy)return {ok:false,message:'다른 설치 작업이 진행 중입니다.'};
    const controller=new AbortController();activeContainerInstall={id,controller};busy=true;
    try{return await installContainerApp(spec,undefined,(url,signal)=>waitForHealth(url,600,3000,fetch,signal),message=>win?.webContents.send('easyopen:runtime-log',message),controller.signal,value=>win?.webContents.send('easyopen:container-install-progress',id,value));}
    finally{activeContainerInstall=null;busy=false;}
  });
  ipcMain.handle('easyopen:update-container-app',async(e,id:unknown)=>{
    authorize(e);
    if(platform()!=='win32'||id!=='cosyvoice')return {ok:false,message:'현재 Windows CosyVoice만 업데이트할 수 있습니다.'};
    if(busy)return {ok:false,message:'다른 설치 작업이 진행 중입니다.'};
    const resolved=await refreshContainerImages(true);const nextSpec=containerAppSpec(id,resolved.images);
    if(!nextSpec)return {ok:false,message:'업데이트할 승인 이미지가 없습니다.'};
    const installed=(await listManagedContainers()).find(container=>container.name===nextSpec.containerName);
    if(!installed)return {ok:false,message:'설치된 CosyVoice 컨테이너가 없습니다.'};
    if(!needsContainerUpdate(installed.image,nextSpec.image))return {ok:true,message:'이미 최신 CosyVoice 이미지입니다.'};
    let previousSpec;
    try{previousSpec=cosyVoiceContainerSpec(installed.image,resolved.images.cosyvoiceModel??undefined);}catch{return {ok:false,message:'현재 컨테이너의 이미지 digest를 검증할 수 없어 자동 업데이트하지 않습니다.'};}
    if(!previousSpec)return {ok:false,message:'현재 컨테이너의 복구 이미지를 확인하지 못했습니다.'};
    const blocked=readinessBlockMessage(await readCosyVoiceReadiness());if(blocked)return {ok:false,message:blocked};
    const choice=await dialog.showMessageBox(win!,{type:'warning',title:'CosyVoice 이미지 업데이트',message:'새 CosyVoice 이미지로 업데이트할까요?',detail:`현재: ${installed.image}\n새 이미지: ${nextSpec.image}\n컨테이너는 교체하지만 모델 volume과 사용자 결과물은 보존합니다. 새 이미지 준비에 실패하면 이전 digest 복구를 시도합니다.`,buttons:['취소','업데이트'],defaultId:0,cancelId:0,noLink:true});
    if(choice.response!==1)return {ok:false,message:'사용자가 취소했습니다.'};
    if(busy)return {ok:false,message:'다른 설치 작업이 진행 중입니다.'};
    const controller=new AbortController();activeContainerInstall={id,controller};busy=true;
    const health=(url:string,signal?:AbortSignal)=>waitForHealth(url,600,3000,fetch,signal);
    const log=(message:string)=>win?.webContents.send('easyopen:runtime-log',message);
    const progress=(value:InstallProgress)=>win?.webContents.send('easyopen:container-install-progress',id,value);
    try{
      return await replaceContainerImage({previous:previousSpec,next:nextSpec,remove:name=>runManagedContainerAction('remove',name),install:spec=>installContainerApp(spec,undefined,health,log,spec.image===nextSpec.image?controller.signal:undefined,progress),log});
    }finally{activeContainerInstall=null;busy=false;}
  });
  ipcMain.handle('easyopen:cancel-container-install',(e,id:unknown)=>{
    authorize(e);
    if(typeof id!=='string'||activeContainerInstall?.id!==id)return {ok:false,message:'취소할 컨테이너 설치 작업이 없습니다.'};
    activeContainerInstall.controller.abort();
    return {ok:true,message:'설치 취소를 요청했습니다. 정리 작업이 끝날 때까지 기다려 주세요.'};
  });
  ipcMain.handle('easyopen:open-container-app',async(e,id:unknown)=>{
    authorize(e);
    if(typeof id!=='string')return false;
    const spec=containerAppSpec(id,containerImageState.images);
    if(!spec)return false;
    const target=catalog.find(item=>item.id===id);
    if(!target)return false;
    try{return await openManagedAppWindow(id,target.name,spec.healthUrl);}
    catch{return false;}
  });
  ipcMain.handle('easyopen:cosyvoice-readiness',async e=>{
    authorize(e);
    return readCosyVoiceReadiness();
  });
  ipcMain.handle('easyopen:jellyfin-status',async e=>{
    authorize(e);
    if(!['win32','darwin'].includes(platform()))return {supported:false,installed:false,running:false,appPath:null,url:JELLYFIN_LOCAL_URL,message:'이 운영체제의 Jellyfin 컨테이너 사용은 아직 제공하지 않습니다.'};
    const spec=containerAppSpec('jellyfin',containerImageState.images,{mediaPath:jellyfinMediaPath});
    if(!spec)return {supported:false,installed:false,running:false,appPath:null,url:JELLYFIN_LOCAL_URL,message:'검증된 Jellyfin 이미지가 준비되지 않았습니다.'};
    return readJellyfinContainerStatus();
  });
  ipcMain.handle('easyopen:jellyfin-action',async(e,action:unknown)=>{
    authorize(e);
    if(!['prepare','launch','open','forget'].includes(String(action)))return {ok:false,message:'허용되지 않은 Jellyfin 작업입니다.'};
    if(!['win32','darwin'].includes(platform()))return {ok:false,message:'이 운영체제에서는 Jellyfin 컨테이너 테스트를 제공하지 않습니다.'};
    if(action==='open'){
      const status=await readJellyfinContainerStatus();
      if(!status.running)return {ok:false,message:status.message};
      try{await openManagedAppWindow('jellyfin','Jellyfin',JELLYFIN_LOCAL_URL);return {ok:true,message:'Jellyfin을 열었습니다.'};}
      catch{return {ok:false,message:'Jellyfin 화면을 열지 못했습니다.'};}
    }
    if(busy)return {ok:false,message:'다른 준비 작업이 진행 중입니다.'};
    busy=true;
    try{
      const resolved=await refreshContainerImages();
      let spec=containerAppSpec('jellyfin',resolved.images,{mediaPath:jellyfinMediaPath});
      if(!spec)return {ok:false,message:'검증된 Jellyfin 이미지가 준비되지 않았습니다.'};
      let installed;
      try{installed=(await listManagedContainers()).find(item=>item.name===spec!.containerName);}
      catch{return {ok:false,message:'Docker 설치 상태를 확인하지 못해 작업을 진행하지 않았습니다. 실행 환경을 확인한 뒤 다시 시도하세요.'};}
      if(action==='forget'){
        if(!installed)return {ok:true,message:'제거할 Jellyfin 컨테이너가 없습니다.'};
        const choice=await dialog.showMessageBox(win!,{type:'warning',title:'Jellyfin 컨테이너 제거',message:'Jellyfin 테스트 컨테이너를 제거할까요?',detail:'설정·캐시 volume과 원본 미디어는 삭제하지 않습니다.',buttons:['취소','컨테이너 제거'],defaultId:0,cancelId:0,noLink:true});
        if(choice.response!==1)return {ok:false,message:'변경하지 않았습니다.'};
        return await runManagedContainerAction('remove',spec.containerName);
      }
      if(action==='prepare'&&installed)return {ok:false,message:'기존 Jellyfin 컨테이너가 있습니다. 다시 시작하거나 실행 환경에서 상태를 확인하세요.'};
      if(action==='launch'&&!installed)return {ok:false,message:'Jellyfin 컨테이너가 없습니다. 상태를 새로 확인한 뒤 설치해 주세요.'};
      if(action==='launch'&&installed){
        const result=await runManagedContainerAction('start',spec.containerName);
        if(!result.ok)return result;
        const healthy=await waitForHealth(spec.healthUrl,60,2000);
        return healthy?{ok:true,message:'Jellyfin을 시작했습니다.'}:{ok:false,message:'Jellyfin을 시작했지만 준비 상태를 확인하지 못했습니다. 로그를 확인해 주세요.'};
      }
      if(!jellyfinMediaPath){
        const selected=await dialog.showOpenDialog(win!,{title:'Jellyfin에서 사용할 미디어 폴더 선택',properties:['openDirectory'],message:'선택한 폴더는 컨테이너에 읽기 전용으로 연결합니다.',buttonLabel:'이 폴더 연결'});
        if(selected.canceled||selected.filePaths.length!==1)return {ok:false,message:'미디어 폴더 선택을 취소했습니다.'};
        jellyfinMediaPath=selected.filePaths[0];
        spec=containerAppSpec('jellyfin',resolved.images,{mediaPath:jellyfinMediaPath});
        if(!spec)return {ok:false,message:'Jellyfin 명세를 만들지 못했습니다.'};
      }
      const choice=await dialog.showMessageBox(win!,{type:'warning',title:'Jellyfin 컨테이너 실테스트',message:'Jellyfin을 컨테이너로 준비할까요?',detail:`공식 upstream 이미지 digest를 사용합니다. 선택한 미디어 폴더는 읽기 전용이며 설정과 캐시는 별도 volume에 보존됩니다. 같은 로컬 네트워크에서는 8096 포트로 접속할 수 있으므로 Jellyfin 관리자 비밀번호를 설정하고 공유기의 인터넷 포트 포워딩은 켜지 마세요. Windows/macOS 컨테이너 실행은 Jellyfin 공식 지원 범위 밖인 테스트 기능입니다.`,buttons:['취소','테스트 시작'],defaultId:0,cancelId:0,noLink:true});
      if(choice.response!==1)return {ok:false,message:'사용 준비를 취소했습니다.'};
      const controller=new AbortController();activeContainerInstall={id:'jellyfin',controller};
      try{return await installContainerApp(spec,undefined,(url,signal)=>waitForHealth(url,90,2000,fetch,signal),message=>win?.webContents.send('easyopen:runtime-log',message),controller.signal,value=>win?.webContents.send('easyopen:jellyfin-prepare-progress',value));}
      finally{activeContainerInstall=null;}
    }finally{busy=false;}
  });
  ipcMain.handle('easyopen:jellyfin-connection',e=>{
    authorize(e);
    const lanUrl=jellyfinLanUrl(selectLanIpv4(networkInterfaces()));
    return lanUrl?{available:true,lanUrl,message:'같은 Wi-Fi의 모바일 EasyOpen에서 이 주소로 연결할 수 있습니다. 인터넷에는 공개하지 마세요.'}:{available:false,lanUrl:null,message:'연결 가능한 사설 네트워크 주소를 찾지 못했습니다.'};
  });
  ipcMain.handle('easyopen:jellyfin-copy-address',e=>{
    authorize(e);
    const lanUrl=jellyfinLanUrl(selectLanIpv4(networkInterfaces()));
    if(!lanUrl)return {ok:false,message:'연결 가능한 사설 네트워크 주소를 찾지 못했습니다.'};
    clipboard.writeText(lanUrl);
    return {ok:true,message:'같은 Wi-Fi에서 사용할 Jellyfin 주소를 복사했습니다.'};
  });
  ipcMain.handle('easyopen:jellyfin-select-media-folder',async e=>{
    authorize(e);
    if(!['darwin','win32'].includes(platform()))return {ok:false,message:'현재 macOS와 Windows에서만 미디어 폴더 선택을 지원합니다.'};
    const selected=await dialog.showOpenDialog(win!,{title:'Jellyfin에서 사용할 미디어 폴더 선택',properties:['openDirectory','createDirectory'],securityScopedBookmarks:false,message:'EasyOpen은 선택한 폴더의 파일을 수정하거나 삭제하지 않습니다.',buttonLabel:'이 폴더 선택'});
    if(selected.canceled||selected.filePaths.length!==1)return {ok:false,message:'폴더 선택을 취소했습니다.'};
    jellyfinMediaPath=selected.filePaths[0];
    return {ok:true,path:jellyfinMediaPath,message:'폴더를 선택했습니다. Jellyfin 컨테이너에 읽기 전용으로 연결됩니다.'};
  });
  ipcMain.handle('easyopen:status',async(e,id:unknown)=>{
    authorize(e);if(typeof id!=='string')return 'unknown';
    if(['darwin','win32'].includes(platform())&&id==='jellyfin')try{return (await listManagedContainers()).some(item=>item.name==='easyopen-jellyfin')?'installed':'not-installed';}catch{return 'unknown';}
    const pkg=allowedPackage(catalog,id);
    if(platform()!=='win32'||!pkg)return 'unknown';
    return readWingetStatus(pkg);
  });
  ipcMain.handle('easyopen:update-status',async(e,id:unknown)=>{
    authorize(e);if(typeof id!=='string')return 'unknown';
    const pkg=allowedPackage(catalog,id);
    if(platform()!=='win32'||!pkg)return 'unknown';
    return readWingetUpdateStatus(pkg);
  });
  ipcMain.handle('easyopen:action',async(e,id:unknown,kind:unknown)=>{
    authorize(e);
    if(platform()!=='win32')return {ok:false,message:'현재 설치/관리 기능은 Windows의 WinGet에서만 작동합니다.'};
    if(busy)return {ok:false,message:'다른 설치 작업이 진행 중입니다.'};
    const pkg=typeof id==='string'?allowedPackage(catalog,id):null;
    if(!pkg||!['install','update','remove'].includes(String(kind)))return {ok:false,message:'검증 대상 목록에 없는 작업입니다.'};
    const target=catalog.find(a=>a.id===id)!;
    const message=kind==='remove'?'앱 설정 또는 데이터에 영향을 줄 수 있습니다.': '설치 및 업데이트 과정에서 시스템 권한 승인이 필요할 수 있습니다.';
    const choice=await dialog.showMessageBox(win!,{type:'warning',title:'EasyOpen 작업 최종 확인',message:`${target.name} · ${kind==='install'?'설치':kind==='update'?'업데이트':'제거'}`,detail:`WinGet 패키지: ${pkg}\nWindows 실기기에서 검증되지 않은 시험 기능입니다.\n${message}`,buttons:['취소','계속'],defaultId:0,cancelId:0,noLink:true});
    if(choice.response!==1)return {ok:false,message:'사용자가 취소했습니다.'};
    busy=true;
    try{ return await runWinget(buildArgs(kind as WinGetAction,pkg),msg=>win?.webContents.send('easyopen:log',id,msg));}
    finally{busy=false;}
  });
  const accountClient=createAccountClient(app.getPath('userData'));
  let mediaCheckRunning = false;
  ipcMain.handle('easyopen:jellyfin-plus-media-check', async e => {
    authorize(e);
    if (!win || !['darwin', 'win32'].includes(platform()) || mediaCheckRunning) return {status: 'unavailable'};
    const owner = win;
    mediaCheckRunning = true;
    try {
      return await runMediaFolderCheck({
        check: () => accountClient.check(),
        async chooseFolder() {
          if (owner.isDestroyed()) return undefined;
          const selection = await dialog.showOpenDialog(owner, {title: '점검할 미디어 폴더 선택', properties: ['openDirectory']});
          return selection.canceled ? undefined : selection.filePaths[0];
        },
      });
    } finally {
      mediaCheckRunning = false;
    }
  });
  ipcMain.handle('easyopen:account-state',async e=>{authorize(e);return accountClient.check();});
  ipcMain.handle('easyopen:account-connect',async e=>{authorize(e);const state=await accountClient.begin();await shell.openExternal('https://easyopen-api.mano.io.kr/workspace/connect');return state;});
  ipcMain.handle('easyopen:account-logout',async e=>{authorize(e);return accountClient.logout();});
  ipcMain.handle('easyopen:account-verification',async e=>{authorize(e);await shell.openExternal('https://easyopen-api.mano.io.kr/workspace/connect');return true;});
  ipcMain.handle('easyopen:account-workspace',async e=>{
    authorize(e);
    await shell.openExternal('https://easyopen-api.mano.io.kr/workspace');
    return true;
  });
  ipcMain.handle('easyopen:official',async(e,id:unknown)=>{
    authorize(e);
    const a=typeof id==='string'?catalog.find(a=>a.id===id):undefined;
    if(!a)return false;
    const url=new URL(a.officialUrl);
    if(url.protocol!=='https:'||url.username||url.password)return false;
    await shell.openExternal(url.toString());return true;
  });
  await create();
});
app.on('window-all-closed',()=>{if(process.platform!=='darwin')app.quit();});
app.on('activate',()=>{if(BrowserWindow.getAllWindows().length===0)void create();});
