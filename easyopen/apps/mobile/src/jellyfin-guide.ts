export type JellyfinMobileGuideStep={title:string;body:string};

export const jellyfinMobileGuide:JellyfinMobileGuideStep[]=[
  {title:'Jellyfin 서버 확인',body:'같은 네트워크의 PC나 NAS 등에서 Jellyfin 서버가 실행 중인지 확인하세요.'},
  {title:'서버 주소 추가',body:'192.168.x.x:8096 형식의 서버 주소와 알아보기 쉬운 이름을 입력하세요.'},
  {title:'Jellyfin 로그인',body:'Jellyfin을 열고 서버의 Jellyfin 계정으로 로그인하세요. EasyOpen은 비밀번호를 따로 수집하지 않습니다.'},
  {title:'영상 골라서 재생',body:'라이브러리에서 영상을 선택하면 EasyOpen 안에서 재생돼요. 연결이 안 되면 서버 실행 상태, 같은 네트워크, 주소를 확인하세요.'},
];
