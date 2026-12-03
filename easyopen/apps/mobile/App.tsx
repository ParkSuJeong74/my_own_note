import {AppUpdatePanel} from './src/ui/AppUpdatePanel';
import {AccountPanel} from './src/ui/AccountPanel';
import {MobileNavigation} from './src/ui/MobileNavigation';
import {HomeScreen} from './src/screens/HomeScreen';
import {KlecksScreen} from './src/screens/KlecksScreen';
import React, {useCallback, useEffect, useMemo, useRef, useState} from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import {isHostedJellyfinNavigation} from '@easyopen/account-client';
import {Alert, Linking, Modal, Platform, Pressable, SafeAreaView, ScrollView, StatusBar, Text, TextInput, View} from 'react-native';
import {StartupSplash} from './src/StartupSplash';
import {WebView} from 'react-native-webview';
import {styles} from './src/ui/styles';
import {Badge, AppIcon, AppRow} from './src/ui/ProgramRow';
import {jellyfinMobileGuide} from './src/jellyfin-guide';
import {accountClient} from './src/account';
import list from './src/catalog.generated.json';
import {fetchRemoteCatalog, validateCatalog} from './src/catalog';
import {filterMobileApps, managedMobileApps, mobileCategories, mobileLaunchMode, publicMobileApps, refreshMobileAppPresentation, type MobileApp, type MobilePage, type MobilePlatform} from './src/mobile-view-model';
import {addServer, emptyServerRegistry, isAllowedJellyfinNavigation, jellyfinWebUrl, normalizeLanServerUrl, parseServerRegistry, removeServer, setDefaultServer, updateServerStatus, type SavedServer, type ServerRegistry} from './src/server-registry';

const mobilePlatform: MobilePlatform = Platform.OS === 'ios' ? 'ios' : 'android';
const bundledCatalog = publicMobileApps(validateCatalog(list), mobilePlatform);


const SERVER_STORAGE_KEY='easyopen.jellyfin.servers.v1';
const PRIVACY_URL='https://easy-open.mano.io.kr/legal/#app-privacy';

export default function App() {
  const [apps,setApps] = useState<MobileApp[]>(bundledCatalog);
  const [page,setPage] = useState<MobilePage>('home');
  const [search,setSearch] = useState('');
  const [category,setCategory] = useState('전체');
  const [selected,setSelected] = useState<MobileApp | null>(null);
  const [klecksOpen,setKlecksOpen] = useState(false);
  const [advanced,setAdvanced] = useState(false);
  const [searchFocus,setSearchFocus] = useState(false);
  const [registry,setRegistry] = useState<ServerRegistry>(emptyServerRegistry);
  const [serversLoaded,setServersLoaded] = useState(false);
  const [serverName,setServerName] = useState('Jellyfin');
  const [serverAddress,setServerAddress] = useState('');
  const [activeServer,setActiveServer] = useState<SavedServer|null>(null);
  const [hostedJellyfin,setHostedJellyfin] = useState<string|null>(null);
  const [hostingBusy,setHostingBusy] = useState(false);
  const [hostingNotice,setHostingNotice] = useState('');
  const hostingRequest=useRef(0);
  const closeKlecks = useCallback(() => setKlecksOpen(false), []);
  const jellyfinAddress=hostedJellyfin??activeServer?.url;
  const jellyfinPage=hostedJellyfin?`${hostedJellyfin}/web/index.html`:activeServer&&jellyfinWebUrl(activeServer.url);

  useEffect(()=>{
    let active = true;
    void fetchRemoteCatalog()
      .then(remote=>{if(active)setApps(refreshMobileAppPresentation(bundledCatalog,remote,mobilePlatform));})
      .catch(()=>{});
    return ()=>{active=false;};
  },[]);

  useEffect(()=>{
    let active=true;
    void AsyncStorage.getItem(SERVER_STORAGE_KEY).then(value=>{
      if(active&&value)setRegistry(parseServerRegistry(JSON.parse(value)));
    }).catch(()=>{}).finally(()=>{if(active)setServersLoaded(true);});
    return()=>{active=false;};
  },[]);

  useEffect(()=>{
    if(!serversLoaded)return;
    void AsyncStorage.setItem(SERVER_STORAGE_KEY,JSON.stringify(registry)).catch(()=>{
      Alert.alert('서버 목록을 저장하지 못했어요','앱 저장 공간을 확인해 주세요.');
    });
  },[registry,serversLoaded]);

  const categories = useMemo(()=>mobileCategories(apps,mobilePlatform),[apps]);
  const managedApps = useMemo(()=>managedMobileApps(apps,registry.servers.length>0,mobilePlatform),[apps,registry.servers.length]);
  const visible = useMemo(()=>page==='saved'?managedApps:filterMobileApps(apps,search,category,[],false,mobilePlatform),[apps,search,category,managedApps,page]);
  function switchPage(next:MobilePage) {setPage(next);setCategory('전체');setSearch('');}
  function openProgram(app:MobileApp) {
    const mode = mobileLaunchMode(app, mobilePlatform);
    if (mode === 'jellyfin') {
      setAdvanced(false);
      setHostingNotice('');
      setSelected(app);
    } else if (mode === 'klecks') {
      setKlecksOpen(true);
    }
  }
  function registerServer(){
    const url=normalizeLanServerUrl(serverAddress);
    if(!url){Alert.alert('서버 주소를 확인해 주세요','같은 Wi-Fi의 사설 주소를 http://192.168.x.x:8096 형식으로 입력해 주세요.');return;}
    try{
      setRegistry(previous=>addServer(previous,{id:`manual:${url}`,name:serverName,url}));
      setServerAddress('');
    }catch{Alert.alert('서버를 등록하지 못했어요','기기 이름과 주소를 다시 확인해 주세요.');}
  }
  async function checkServer(server:SavedServer):Promise<boolean>{
    setRegistry(previous=>updateServerStatus(previous,server.id,'checking',server.lastCheckedAt));
    const controller=new AbortController();
    const timeout=setTimeout(()=>controller.abort(),4000);
    try{
      const response=await fetch(`${server.url}/System/Info/Public`,{headers:{Accept:'application/json'},signal:controller.signal});
      const data=await response.json() as {Id?:unknown;ServerName?:unknown};
      if(!response.ok||typeof data.Id!=='string'||typeof data.ServerName!=='string')throw new Error('invalid-response');
      setRegistry(previous=>updateServerStatus(previous,server.id,'online',new Date().toISOString()));
      return true;
    }catch{
      setRegistry(previous=>updateServerStatus(previous,server.id,'offline',new Date().toISOString()));
      return false;
    }finally{clearTimeout(timeout);}
  }
  async function useServer(server:SavedServer){
    if(!await checkServer(server)){Alert.alert('서버에 연결할 수 없어요','Jellyfin이 실행 중이고 휴대폰과 같은 네트워크에 있는지 확인해 주세요.');return;}
    setRegistry(previous=>setDefaultServer(previous,server.id));
    setActiveServer(server);
  }
  function startJellyfin(){
    const preferred=registry.servers.find(server=>server.id===registry.defaultServerId)??registry.servers[0];
    closeProgram();
    if(preferred){void useServer(preferred);return;}
    switchPage('servers');
  }
  function closeProgram(){
    hostingRequest.current++;
    setHostingBusy(false);
    setSelected(null);
  }
  async function openHostedJellyfin(){
    if(hostingBusy)return;
    if(Platform.OS==='web'){setHostingNotice('설치한 EasyOpen에서 내 호스팅 서버를 열 수 있어요.');return;}
    const request=++hostingRequest.current;
    setHostingBusy(true);setHostingNotice('');
    const hosting=await accountClient.hostedJellyfin();
    if(request!==hostingRequest.current)return;
    setHostingBusy(false);
    if(hosting.status!=='ready'){setHostingNotice(hosting.message);return;}
    closeProgram();
    setActiveServer(null);
    setHostedJellyfin(hosting.origin);
  }
  function closeJellyfin(){
    setActiveServer(null);
    setHostedJellyfin(null);
  }

  return <View style={styles.startupHost}><SafeAreaView style={styles.safe}>
    <StatusBar barStyle="dark-content"/>
    <View style={styles.topbar}>
      <View style={styles.brandMark}><Text style={styles.brandLetter}>e.</Text></View>
      <View style={styles.brandStack}><Text style={styles.brandTitle}>easy<Text style={styles.brandAccent}>open</Text></Text><Text style={styles.brandBy}>BY MANO</Text></View>
      <View style={styles.topbarSpace}/>
      <Badge soft>{Platform.OS==='web'?'레이아웃 미리보기':Platform.OS==='ios'?'IOS BETA':'ANDROID BETA'}</Badge>
    </View>

    <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.scrollContent}>
      <AppUpdatePanel visible={page==='info'}/>
      {page==='home'&&<HomeScreen apps={apps} managedApps={managedApps} platform={mobilePlatform} onNavigate={switchPage} onOpen={openProgram}/>}

      {page==='servers'&&<View style={styles.page}>
        <View style={styles.titleBlock}><Text accessibilityRole="header" style={styles.pageTitle}>Jellyfin 연결</Text><Text style={styles.pageDescription}>휴대폰과 같은 네트워크에 있는 Jellyfin 서버를 추가하세요.</Text></View>
        <View style={styles.serverForm}><Text style={styles.formHeading}>서버 주소 추가</Text>
          <Text style={styles.inputLabel}>서버 이름</Text><TextInput value={serverName} onChangeText={setServerName} placeholder="예: 집 Jellyfin" placeholderTextColor="#9AA2B1" style={styles.serverInput} accessibilityLabel="서버 이름"/>
          <Text style={styles.inputLabel}>서버 주소</Text><TextInput value={serverAddress} onChangeText={setServerAddress} placeholder="예: 192.168.0.10:8096" placeholderTextColor="#9AA2B1" autoCapitalize="none" autoCorrect={false} keyboardType="url" style={styles.serverInput} accessibilityLabel="서버 주소"/>
          <Pressable accessibilityRole="button" onPress={registerServer} style={styles.primaryButton}><Text style={styles.primaryLabel}>주소 저장</Text></Pressable>
          <Text style={styles.formHelp}>같은 네트워크에서 실행 중인 Jellyfin 서버의 주소를 입력하세요.</Text>
        </View>
        <View style={styles.sectionLine}><Text style={styles.sectionTitle}>저장한 서버</Text><Text style={styles.resultCount}>{registry.servers.length}개</Text></View>
        {registry.servers.length===0?<View style={styles.emptyCard}><Text style={styles.emptyTitle}>저장한 서버가 없어요</Text></View>:<View style={styles.serverList}>{registry.servers.map(server=>{
          const isDefault=registry.defaultServerId===server.id;
          const statusLabel=server.status==='online'?'온라인':server.status==='offline'?'오프라인':server.status==='checking'?'확인 중':'확인 전';
          return <View key={server.id} style={[styles.serverCard,isDefault&&styles.serverCardDefault]}>
            <View style={styles.serverHeading}><View style={styles.flex1}><Text style={styles.serverName}>{server.name}</Text><Text style={styles.serverUrl}>{server.url}</Text></View>{isDefault&&<Badge>기본</Badge>}</View>
            <Text accessibilityLiveRegion="polite" style={[styles.serverStatus,server.status==='online'&&styles.serverOnline]}>{statusLabel}{server.lastCheckedAt?` · ${new Date(server.lastCheckedAt).toLocaleString('ko-KR')}`:''}</Text>
            <View style={styles.serverActions}><Pressable accessibilityRole="button" accessibilityLabel={server.name+' 사용하기'} accessibilityState={{disabled:server.status==='checking'}} disabled={server.status==='checking'} onPress={()=>void useServer(server)} style={[styles.smallButton,styles.useButton]}><Text style={styles.useButtonText}>사용하기</Text></Pressable><Pressable accessibilityRole="button" accessibilityLabel={server.name+' 상태 확인'} accessibilityState={{disabled:server.status==='checking'}} disabled={server.status==='checking'} onPress={()=>void checkServer(server)} style={styles.smallButton}><Text style={styles.smallButtonText}>상태 확인</Text></Pressable>{!isDefault&&<Pressable accessibilityRole="button" accessibilityLabel={server.name+' 기본 서버로 선택'} onPress={()=>setRegistry(previous=>setDefaultServer(previous,server.id))} style={styles.smallButton}><Text style={styles.smallButtonText}>기본으로</Text></Pressable>}<Pressable accessibilityRole="button" accessibilityLabel={server.name+' 연결 정보 삭제'} onPress={()=>Alert.alert('연결 정보를 삭제할까요?',`${server.name} 주소를 이 휴대폰의 저장 목록에서 제거합니다.`,[{text:'취소',style:'cancel'},{text:'삭제',style:'destructive',onPress:()=>setRegistry(previous=>removeServer(previous,server.id))}])} style={styles.smallButton}><Text style={styles.removeText}>삭제</Text></Pressable></View>
          </View>;
        })}</View>}
      </View>}

      {(page==='discover'||page==='saved')&&<View style={styles.page}>
        <View style={styles.titleBlock}>
          <Text accessibilityRole="header" style={styles.pageTitle}>{page==='discover'?'프로그램 찾기':'연결한 프로그램'}</Text>
        </View>
        {page==='discover'&&apps.length>1&&<><View style={[styles.searchBar,searchFocus&&styles.searchBarFocused]}>
          <Text style={styles.searchIcon}>⌕</Text>
          <TextInput value={search} onChangeText={setSearch} onFocus={()=>setSearchFocus(true)} onBlur={()=>setSearchFocus(false)} placeholder="앱 이름이나 기능 검색" placeholderTextColor="#9AA2B1" style={styles.searchInput} returnKeyType="search" accessibilityLabel="프로그램 검색"/>
          {search.length>0&&<Pressable accessibilityRole="button" accessibilityLabel="검색어 지우기" onPress={()=>setSearch('')} style={styles.clearButton}><Text style={styles.clear}>×</Text></Pressable>}
        </View>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chips} style={styles.chipsScroll}>
          {categories.map(item=><Pressable key={item} accessibilityRole="button" accessibilityState={{selected:category===item}} onPress={()=>setCategory(item)} style={[styles.chip,category===item&&styles.chipActive]}><Text style={[styles.chipText,category===item&&styles.chipTextActive]}>{item}</Text></Pressable>)}
        </ScrollView></>}
        <View style={styles.sectionLine}><Text style={styles.sectionTitle}>{page==='discover'?'전체 프로그램':'연결한 프로그램'}</Text><Text style={styles.resultCount}>{visible.length}개</Text></View>
        <View style={styles.listCard}>{visible.map(app=><AppRow key={app.id} app={app}
          requiresServer={mobileLaunchMode(app,mobilePlatform)==='jellyfin'} connected={managedApps.some(item=>item.id===app.id)} onOpen={()=>openProgram(app)}/>)}
          {visible.length===0&&<View style={styles.empty}><Text style={styles.emptyTitle}>{page==='saved'?'아직 연결한 프로그램이 없어요':'검색 결과가 없어요'}</Text><Text style={styles.emptyDescription}>{page==='saved'?'Jellyfin 서버 주소를 저장하면 여기에 표시돼요.':'검색어나 카테고리를 변경해 보세요.'}</Text>{page==='saved'&&<Pressable accessibilityRole="button" onPress={()=>switchPage('discover')} style={styles.emptyButton}><Text style={styles.emptyButtonText}>프로그램 보기</Text></Pressable>}</View>}
        </View>
        <Text style={styles.footnote}>새로운 프로그램은 지원 준비가 끝나는 대로 이 목록에 추가됩니다.</Text>
      </View>}

      {page==='info'&&<View style={styles.page}>
        <View style={styles.titleBlock}><Text style={styles.eyebrow}>APP SETTINGS</Text><Text accessibilityRole="header" style={styles.pageTitle}>설정</Text><Text style={styles.pageDescription}>현재 베타의 연결 정보와 지원 범위를 확인하세요.</Text></View>
        <AccountPanel/>
        <Pressable accessibilityRole="button" onPress={()=>{void Linking.openURL('https://easyopen-api.mano.io.kr/workspace').catch(()=>Alert.alert('열기 실패','브라우저를 열지 못했어요. 잠시 후 다시 시도해 주세요.'));}} style={styles.infoCard}><Text style={styles.infoHeading}>온라인 계정과 이용 권한  ↗</Text><Text style={styles.infoParagraph}>계정과 등록된 이용 권한을 브라우저에서도 확인할 수 있어요.</Text></Pressable>


        <Pressable accessibilityRole="button" onPress={()=>switchPage('servers')} style={styles.infoCard}><Text style={styles.infoHeading}>Jellyfin 연결 관리  ›</Text><Text style={styles.infoParagraph}>저장한 서버 {registry.servers.length}개</Text></Pressable>
        <View style={styles.infoCard}>
          <Text style={styles.infoHeading}>데이터와 개인정보</Text>
          <Text style={styles.infoParagraph}>서버 주소는 이 휴대폰에 저장돼요. Jellyfin 로그인은 연결한 서버의 화면에서 진행해요.</Text>
          <Pressable accessibilityRole="link" style={styles.secondaryButton} onPress={()=>{
            void Linking.openURL(PRIVACY_URL).catch(()=>Alert.alert('열기 실패','개인정보처리방침을 열지 못했어요.'));
          }}><Text style={styles.secondaryLabel}>개인정보처리방침 ↗</Text></Pressable>
        </View>
      </View>}
    </ScrollView>

    <MobileNavigation page={page} onNavigate={switchPage}/>

    {klecksOpen&&<KlecksScreen onClose={closeKlecks}/>}
    <Modal animationType="slide" presentationStyle="pageSheet" visible={Boolean(selected)} onRequestClose={closeProgram}>
      <SafeAreaView style={styles.modalSafe} accessibilityViewIsModal>
        <View style={styles.modalHeader}><Text style={styles.modalCaption}>프로그램 정보</Text><Pressable accessibilityRole="button" accessibilityLabel="프로그램 상세 닫기" onPress={closeProgram} style={styles.closeButton}><Text style={styles.closeLabel}>닫기  ×</Text></Pressable></View>
        {selected&&<ScrollView contentContainerStyle={styles.detailContent}>
          <View style={styles.detailHeading}><AppIcon app={selected} large/><View style={styles.detailHeadingText}><Text style={styles.detailCategory}>{selected.category} · 공식 오픈소스</Text><Text style={styles.detailTitle}>{selected.name}</Text></View></View>
          <Text style={styles.detailSummary}>{selected.summary}</Text>
          <View style={styles.detailNotice}><Text style={styles.detailNoticeTitle}>서버 연결 필요</Text><Text style={styles.detailNoticeBody}>같은 네트워크의 PC나 NAS에서 실행 중인 Jellyfin을 EasyOpen 안에서 열어요.</Text></View>
          <Pressable style={styles.primaryButton} accessibilityRole="button" onPress={startJellyfin}><Text style={styles.primaryLabel}>{registry.servers.length?'Jellyfin 열기':'Jellyfin 서버 연결'}</Text></Pressable>
          <Pressable style={styles.secondaryButton} accessibilityRole="button" accessibilityState={{disabled:hostingBusy}}
            disabled={hostingBusy} onPress={()=>void openHostedJellyfin()}>
            <Text style={styles.secondaryLabel}>{hostingBusy?'서버 확인 중':'내 호스팅 서버 열기'}</Text>
          </Pressable>
          {hostingNotice&&<Text accessibilityLiveRegion="polite" style={styles.infoParagraph}>{hostingNotice}</Text>}
          <View style={styles.jellyfinGuide}>
            <View style={styles.guideIntro}><Text style={styles.guideTitle}>Jellyfin 시작 가이드</Text></View>
            {jellyfinMobileGuide.map((step,index)=><View key={step.title} style={styles.guideStep}><View style={styles.guideNumber}><Text style={styles.guideNumberText}>{index+1}</Text></View><View style={styles.flex1}><Text style={styles.guideStepTitle}>{step.title}</Text><Text style={styles.guideStepBody}>{step.body}</Text></View></View>)}
            <View style={styles.guideTrust}><Text style={styles.guideTrustIcon}>✓</Text><Text style={styles.guideTrustText}>서버 주소에는 계정·비밀번호·인증 토큰이 들어 있지 않아요.</Text></View>
          </View>
          <Pressable style={styles.advancedHeader} accessibilityRole="button" accessibilityState={{expanded:advanced}} onPress={()=>setAdvanced(!advanced)}><Text style={styles.advancedTitle}>기술 정보 및 라이선스</Text><Text style={styles.advancedArrow}>{advanced?'⌄':'›'}</Text></Pressable>
          {advanced&&<View style={styles.advancedBody}><Text style={styles.technical}>라이선스  {selected.license}</Text></View>}
        </ScrollView>}
      </SafeAreaView>
    </Modal>
    <Modal animationType="slide" presentationStyle="fullScreen" visible={Boolean(jellyfinPage)} onRequestClose={closeJellyfin}>
      <SafeAreaView style={styles.webSafe} accessibilityViewIsModal>
        <View style={styles.webHeader}><View style={styles.flex1}><Text style={styles.webTitle}>{hostedJellyfin?'내 Jellyfin 서버':activeServer?.name??'Jellyfin'}</Text><Text style={styles.webAddress}>{jellyfinAddress}</Text></View><Pressable accessibilityRole="button" accessibilityLabel="Jellyfin 화면 닫기" onPress={closeJellyfin} style={styles.closeButton}><Text style={styles.closeLabel}>닫기  ×</Text></Pressable></View>
        {jellyfinPage&&<WebView key={jellyfinAddress}
          source={{uri:jellyfinPage}}
          originWhitelist={hostedJellyfin?['*']:[activeServer!.url]}
          onShouldStartLoadWithRequest={request=>hostedJellyfin?
            isHostedJellyfinNavigation(hostedJellyfin,request.url):isAllowedJellyfinNavigation(activeServer!.url,request.url)}
          javaScriptEnabled domStorageEnabled allowsFullscreenVideo mediaPlaybackRequiresUserAction={false}
          mixedContentMode="never" setSupportMultipleWindows={false}
          onError={()=>Alert.alert('Jellyfin 화면을 열지 못했어요',hostedJellyfin?'인터넷 연결을 확인한 뒤 다시 시도해 주세요.':'서버가 실행 중인지 확인한 뒤 다시 시도해 주세요.')}
          style={styles.webView}/>
        }
      </SafeAreaView>
    </Modal>
  </SafeAreaView><StartupSplash/></View>;
}
