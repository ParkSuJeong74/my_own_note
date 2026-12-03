import type {Metadata} from 'next';
import {buildPageMetadata} from '@/lib/site-metadata';

export const metadata:Metadata=buildPageMetadata({path:'/legal/',title:'운영·개인정보 안내',description:'EasyOpen 앱과 계정의 개인정보 처리·삭제, 다운로드 출처와 오류 신고 안내.'});
const releases='https://github.com/ParkSuJeong74/my_own_note/releases';
const issues='https://github.com/ParkSuJeong74/my_own_note/issues';
const securityPolicy='https://github.com/ParkSuJeong74/my_own_note/security/policy';
const deleteAccount='https://easyopen-api.mano.io.kr/workspace/delete-account';

export default function Legal(){return <section className="shell page-section article-narrow"><span className="section-kicker">OPERATING POLICY</span><h1 className="page-title">운영·개인정보 안내</h1><p className="page-desc">최종 수정일 2026년 12월 3일</p><div className="content-panel prose">
 <h2>운영 주체와 배포물</h2><p>EasyOpen 앱과 이 웹사이트는 MANO가 운영·배포합니다. EasyOpen에서 이용할 수 있는 오픈소스 프로그램의 이름, 상표, 소스와 원본 배포물은 각 권리자에게 귀속됩니다. EasyOpen 설치 파일과 각 원본 프로젝트의 배포물은 서로 다른 배포물입니다.</p>
 <h2>공식 다운로드 출처</h2><p>웹사이트가 안내하는 EasyOpen 설치 파일은 <a href={releases} target="_blank" rel="noreferrer noopener">공개 GitHub Releases</a>와 다운로드 페이지에 명시된 공식 테스트 채널에서 확인합니다. 파일이 공개됐다는 사실만으로 코드 서명, 실기기 설치 또는 정식 지원이 완료됐다고 보지 않습니다.</p>
 <h2 id="app-privacy">이지오픈 앱과 계정의 개인정보</h2>
 <p>Klecks는 기기에서 그림을 편집하고 선택한 폴더에 PNG를 저장합니다. 입력한 Jellyfin 주소·이름과 기본 서버 선택은 기기에 저장합니다. Jellyfin 로그인과 재생은 연결한 서버에서 처리합니다. EasyOpen이 배정한 Jellyfin에 올린 미디어는 해당 회원의 호스팅 서버에 저장됩니다.</p>
 <p>EasyOpen 계정을 연결하면 MANO는 회원 식별과 기기 연결, 서버 배정 및 이용 권한 관리를 위해 Google의 계정 식별자와 확인된 이메일, 제공되는 이름과 프로필 사진 주소, 가입 및 로그인 시각을 저장합니다. 기기 연결에 사용하는 요청 코드와 세션 토큰은 해시로 저장합니다. 연결 코드는 10분, 브라우저와 기기 세션은 최대 7일 동안 사용할 수 있습니다. 서버는 새 기기 연결을 받을 때 기한이 지난 기기 기록을 정리합니다.</p>
 <h2>계정과 데이터 삭제</h2>
 <p>EasyOpen에 가입한 Google 계정을 확인하고 삭제를 요청할 수 있습니다. EasyOpen은 계정 프로필, 이용 권한과 기기 연결을 지우고 관리 기록에서 계정과의 연결을 제거합니다. 배정받은 호스팅이 있으면 운영자가 서버 접근과 저장 데이터를 정리합니다. 필요한 미디어는 삭제 전에 가져가세요. 직접 운영하는 Jellyfin 데이터와 기기에 저장한 파일은 해당 서버와 기기에서 관리합니다.</p>
 <p><a href={deleteAccount}>EasyOpen 계정 삭제 요청</a></p>
 <h2>다운로드 웹사이트의 기술 로그</h2><p>Cloudflare가 다운로드 웹사이트의 호스팅과 보안을 위해 IP 주소, 요청 시각, 접속 경로, 브라우저 정보 등의 기술 로그를 처리할 수 있습니다. Cloudflare Web Analytics가 설정된 경우 쿠키 없는 방문 통계가 처리될 수 있습니다.</p>
 <h2>베타 배포와 책임 범위</h2><p>운영체제와 보안 설정에 따라 설치 또는 실행이 제한될 수 있습니다. 다운로드 성공은 설치·실행 성공을 뜻하지 않으며, 확인이 끝나지 않은 배포물은 다운로드 페이지에 베타 또는 미검증 상태로 표시합니다.</p>
 <h2>오류와 보안 문제 신고</h2><p>잘못된 다운로드 링크나 웹사이트 오류는 <a href={issues} target="_blank" rel="noreferrer noopener">GitHub Issues</a>로 알려주세요. 보안 취약점은 공개 이슈에 작성하지 말고 <a href={securityPolicy} target="_blank" rel="noreferrer noopener">보안 신고 안내</a>를 이용해 주세요. 비밀번호, 인증정보와 개인정보는 공개 이슈에 첨부하지 마세요.</p>
 </div></section>}
