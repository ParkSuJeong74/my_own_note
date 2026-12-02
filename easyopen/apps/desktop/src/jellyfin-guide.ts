export type JellyfinGuideStep={title:string;body:string};

export const desktopJellyfinGuide:JellyfinGuideStep[]=[
  {title:'이 컴퓨터의 서버 열기',body:'Jellyfin을 이 컴퓨터에서 실행한 뒤 EasyOpen에서 Jellyfin 열기를 선택하세요.'},
  {title:'첫 관리자 설정',body:'Jellyfin 화면의 안내에 따라 언어와 관리자 계정을 정하세요. 계정과 비밀번호는 Jellyfin에만 저장되며 EasyOpen은 수집하지 않습니다.'},
  {title:'미디어 폴더 연결',body:'Jellyfin의 라이브러리 설정에서 영상이 있는 폴더를 추가하세요.'},
  {title:'휴대폰에서 이어 보기',body:'같은 네트워크의 모바일 EasyOpen에서 아래에 표시된 서버 주소를 등록하세요.'},
];
