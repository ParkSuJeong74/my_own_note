# EasyOpen Mobile

React Native와 Expo 기반의 Android·iOS 앱입니다. 데스크톱과 **같은 원본 카탈로그 JSON**을 사용합니다.
현재 Expo SDK 58과 React Native 0.88을 사용하며, 스토어의 Expo Go SDK 58에서 실행합니다.

## 로컬 실행

```bash
cd workspace/my_own_note/easyopen/apps/mobile
npm install
npm run sync:catalog
npm test
npm run typecheck
npm run build
npm start
```

Expo Go에서 QR 코드를 스캔해 화면을 확인할 수 있습니다. 오프라인 실행과 시스템 폴더 선택기는 Android 또는 iOS 앱의 설치 빌드에서 확인합니다.

`npm audit --omit=dev`에는 Expo의 빌드 fingerprint 경로에서 사용하는 `minimatch 10.2.6`의
중간 위험 DoS 경고 3건이 남아 있습니다. High/Critical은 없으며 설치된 Android 앱의 런타임 기능이
아니라 CI 빌드 입력을 처리하는 도구 경로입니다. npm이 제안하는 자동 수정은 Expo 52로 역행하므로
적용하지 않습니다. Expo가 호환되는 수정 버전을 제공할 때 다시 올리고, 그 전에는 workflow를 신뢰된
저장소 코드와 수동 실행으로만 사용합니다.

Windows 빌드 도구의 간접 의존성인 `cross-spawn`은 `7.1.2`로 잠급니다. [수정 버전과 보안 권고](https://github.com/advisories/GHSA-ghv9-86vm-4v8m).

## GitHub Releases APK와 Play Console AAB

통합 GitHub Actions 워크플로는 Expo prebuild 후 Android APK·Google Play용 AAB와 Desktop 패키지를 만듭니다.
Android 패키징은 `npm ci`로 설치한 Expo 의존성의 호환성을 검증한 뒤 서명 자격 증명 조회와 prebuild를 진행합니다.
로컬에서는 `npx --no-install expo install --check`로 같은 검사를 실행합니다. Expo 또는 네이티브 모듈 변경은 새 APK·AAB·IPA로 검증합니다.
기본 `publish=false`는 앱 번들이 내장된 Android release APK에 debug key로 서명해 실기기에서 사용할 수 있게 만듭니다.
테스트 APK는 Expo 자동 업데이트를 끄고 Metro 없이 시작합니다. 업로드 전에 앱 번들과 오프라인 Klecks 파일이 APK에 포함됐는지 확인합니다.
테스트 APK와 Desktop 후보 및 `SHA256SUMS.txt`는 Actions 검증 아티팩트로 남깁니다. `master`에서 `publish=true`를 명시한 경우에만 공개 패키지를
공개 prerelease에 첨부하고 태그를 만들며, 이때만 Doppler `mano/prd`에 다음 값이 모두 필요합니다.

- `EASYOPEN_ANDROID_KEYSTORE_BASE64`
- `EASYOPEN_ANDROID_KEY_ALIAS`
- `EASYOPEN_ANDROID_KEYSTORE_PASSWORD`
- `EASYOPEN_ANDROID_KEY_PASSWORD`

Play Console 후보만 만들 때는 workflow의 `release_scope`를 `android`, `publish`를 `true`로 선택합니다.
이 경우 Windows·macOS 패키징과 해당 플랫폼의 서명 비밀값 검사는 실행하지 않습니다. 전체 플랫폼
후보는 `release_scope=all`을 사용하며 Windows 인증서와 macOS 서명·공증 비밀값도 모두 필요합니다.

키스토어 원본과 비밀번호를 저장소나 문서에 커밋하지 않습니다. 동일 패키지의 업데이트에는
같은 서명키가 계속 필요하므로 별도 암호화 백업과 접근 복구 절차를 마련해야 합니다.
테스트 APK를 설치해 오프라인 Klecks 실행·PNG 저장 및 Jellyfin 연결·재생을 확인합니다. 공개 APK에서 업데이트를 검증할 때는 공개 APK의 서명키와 일치하는 새 빌드를 사용합니다.

GitHub Actions에는 위 네 값을 각각 복사하지 않습니다. `mano/prd` config에 대한 read-only Doppler
Service Token만 repository secret `DOPPLER_TOKEN`으로 등록하며, workflow가 필요한 네 값만 실행 중
조회합니다. `mano/prd` 전체를 GitHub Config Sync 대상으로 연결하지 않습니다.

공개 후보의 `EasyOpen-Android-<version>-play.aab`는 Google Play Console 내부 테스트에 업로드하는 파일입니다.
이 파일을 휴대폰에 직접 설치하지 않으며, GitHub에서 직접 설치할 때는 같은 후보의 `.apk`를 사용합니다.
Play App Signing을 활성화한 뒤에는 현재 CI 키를 업로드 키로 일관되게 유지하고, Play Console에 이미 등록된
`versionCode`보다 큰 값으로 `app.json`을 올린 다음 새 릴리스를 만들어야 합니다. 기존 GitHub Release를
다시 빌드해 덮어쓰지 않습니다.

## iPhone 테스트용 IPA

모바일 코드 변경이 master에 들어오면 GitHub Actions의 **EasyOpen iOS test IPA**가 미서명 IPA와 체크섬을 산출물로 저장합니다.
공개할 때는 같은 워크플로를 master에서 수동으로 실행하고 `publish`를 선택합니다.
`app.json`의 버전으로 iOS 전용 prerelease를 생성하면 다운로드 페이지가 IPA를 표시합니다.
이미 게시한 버전의 파일은 GitHub에서 덮어쓰지 않으므로 새 버전이 필요합니다.

IPA 설치에는 대상 기기에 맞는 개발 서명이 필요합니다. 본인 기기에서 무료로 테스트하려면 Xcode에서 Personal Team을 선택하고 연결된 아이폰에서 실행할 수 있습니다.

### Apple 배포용 서명 아카이브

계정 소유자가 Apple Developer 팀과 `kr.io.mano.easyopen` 앱을 사용할 수 있는 상태에서 진행합니다. `app.json`의 `ios.buildNumber`를 App Store Connect에 이미 올라간 빌드보다 높은 번호로 지정합니다. GitHub 릴리스는 `0.1.1-beta.2` 형식을 사용하고, 기존 Expo 플러그인이 Apple 아카이브의 마케팅 버전을 `0.1.1`로 기록합니다.

1. 모바일 디렉터리에서 `npm ci`, `npx --no-install expo prebuild --platform ios --no-install`, `pod install --project-directory=ios`를 실행합니다.
2. `ios/EasyOpen.xcworkspace`를 Xcode에서 엽니다. `EasyOpen` 타깃의 **Signing & Capabilities**에서 Bundle Identifier와 Apple Developer 팀을 확인합니다. **EasyOpen** 스킴과 **Any iOS Device (arm64)** 대상에서 **Product → Archive**를 선택합니다.
3. Organizer의 **Distribute App**에서 해당 App Store Connect 배포 채널로 서명 아카이브를 전달합니다. 계정 삭제와 개인정보 URL을 심사 자료에 포함하고 소셜 로그인 가이드라인의 적용 여부를 확인합니다. 웹 다운로드에는 실제 발급된 TestFlight 공개 URL만 연결합니다. [Apple 빌드 업로드 안내](https://developer.apple.com/help/app-store-connect/manage-builds/upload-builds/) · [Apple 로그인 심사 지침](https://developer.apple.com/app-store/review/guidelines/#login-services)

## Google Play 인앱 업데이트

Google Play에서 설치한 EasyOpen을 열면 Play가 제공하는 새 버전을 확인합니다. 다운로드를 수락하면
앱을 계속 사용할 수 있고, 다운로드가 끝난 뒤 재시작을 선택하면 설치됩니다.

기존 테스터는 인앱 업데이트가 포함된 첫 버전을 Play 스토어에서 한 번 업데이트합니다. 같은 내부 테스트
트랙에 더 높은 versionCode의 AAB를 출시한 뒤, 첫 버전이 설치된 폰에서 앱을 열어 동의 화면, 취소,
다운로드 완료 및 앱 재시작을 확인합니다. 이 검증 중에는 Play 자동 업데이트를 잠시 꺼 둘 수 있습니다.

## Jellyfin LAN 서버 연결 베타

- 같은 네트워크의 PC나 NAS에 실행 중인 Jellyfin을 사설 IPv4 또는 `.local` 주소로 등록합니다. 연결에는 HTTP 포트 8096을 사용합니다.
- 기본 서버 선택, 온라인 상태 확인, 연결 정보의 기기 저장을 제공합니다.
- 등록 삭제는 모바일 연결 정보만 삭제하며 PC의 Jellyfin·라이브러리·미디어를 변경하지 않습니다.
- 온라인 상태를 다시 확인한 서버는 EasyOpen 내부 Jellyfin Web UI에서 로그인·탐색·재생할 수 있습니다. 최상위 화면 이동은 등록한 서버의 같은 origin으로 제한합니다.
- 자동 탐색과 Desktop 승인 코드/QR은 아직 미구현이며 내부 영상 재생은 Android 실기기 검증 전입니다.

운영자가 배정한 개인 Jellyfin은 상세 화면의 `내 호스팅 서버 열기`에서 엽니다. 미리 EasyOpen 계정을 연결하면 서버 배정을 조회합니다. 배정된 HTTPS 주소에서 Jellyfin 로그인과 재생을 진행합니다.

## Klecks 오프라인 그림 편집기

- 홈이나 찾기에서 `Klecks`를 열어 그림을 그립니다. 도구 패널은 휴대폰 화면에서 접힌 상태로 시작합니다. 도구 버튼으로 브러시·레이어 편집과 도움말을 열 수 있습니다.
- `PNG 저장`으로 시스템 폴더 선택기를 엽니다. 취소하거나 쓰기에 실패하면 편집을 계속할 수 있습니다. 편집기를 닫을 때 마지막 저장 이후의 변경사항이 있으면 확인합니다. 편집 중인 그림은 화면에 머무르는 동안 유지합니다.
- EasyOpen 앱에 포함되는 것은 bitbof의 Klecks Embed 원본 소스를 로컬 용도로 빌드한 파일입니다. 작품 저장과 도움말은 앱 안에서 열립니다. 프로그램은 MIT이고, 글꼴·의존성의 원문 고지는 Klecks 편집기의 **설정 → 오픈소스 라이선스**에서 오프라인으로 열 수 있습니다. 배포 권한이 빠진 원본 로고는 번들에서 제외합니다. [Klecks Embed 원본](https://github.com/bitbof/klecks/tree/b86ba7d0edb2c48ad21ca58aae4775fccf329632)
- 네이티브 빌드는 앱 자산에서 번들을 읽습니다. 편집기는 외부 네트워크 요청과 페이지 이동을 차단합니다. 앱의 카탈로그 갱신이 실패해도 그림을 그리고 내보낼 수 있습니다. 휴대폰 실기기까지 검증되기 전에는 카탈로그의 `validated`를 `false`로 둡니다.

### 고정 원본으로 번들 다시 만들기

```bash
klecks_checkout=/path/to/klecks
git clone https://github.com/bitbof/klecks.git "$klecks_checkout"
git -C "$klecks_checkout" checkout --detach b86ba7d0edb2c48ad21ca58aae4775fccf329632
npx --yes npm@10.9.4 --prefix "$klecks_checkout" ci
npm --prefix "$klecks_checkout" run icon:build
npm --prefix "$klecks_checkout" run lang:build
npm run bundle:klecks -- "$klecks_checkout"
npm test
```

`assets/opensource/klecks.html`과 `klecks.json`이 함께 생성됩니다. 일반 EasyOpen 빌드는 이 자산을 사용합니다.

## 프로그램과 계정

- Jellyfin은 서버 연결이 필요한 영역에 표시합니다. 주소는 `연결` 탭에서 저장하고 재생은 EasyOpen 안에서 진행합니다.
- 설정에서 브라우저를 통한 EasyOpen 계정 연결을 지원합니다. 운영 계정 연결·재시작·로그아웃은 실기기에서 확인합니다.

## 공유 카탈로그

`../catalog/apps.json`만 수정합니다. 앱은 시작할 때
`https://catalog.easy-open.mano.io.kr/v1/apps.json`을 조회하고 실패하거나 응답이 유효하지 않으면
`src/catalog.generated.json`을 사용합니다. 모바일 공개 항목은 EasyOpen 안의 실행 경로와 프로그램의 공식 소스가 있어야 합니다. 원격 응답은 Jellyfin의 이름·설명·카테고리를 갱신할 수 있습니다. Klecks의 공식 이름과 출처, 각 프로그램의 실행 방식은 앱 번들에 고정합니다. `npm run sync:catalog`는 이 내장 목록을 생성합니다.

## 화면 디자인 검증

공통 토큰은 `../../packages/design-tokens`, 화면 조합은 `src/screens/HomeScreen.tsx`, 카드·내비게이션·계정 표현은 `src/ui`에서 관리합니다. 홈은 휴대폰에서 바로 쓰는 프로그램을 서버 연결 영역 위에 표시합니다.

`npm run build:preview`는 같은 React Native 컴포넌트를 브라우저 검증용으로 빌드합니다. 빌드 뒤 `node ../../scripts/verify-mobile-design.mjs`로 320/390/768px 화면, 200% 글자, 홈·찾기·설정·Jellyfin 연결과 Klecks의 그리기·실행 취소·PNG 저장을 확인합니다. `apps/web`의 Playwright와 Chromium 설치가 필요합니다. 캡처와 샘플 PNG 경로는 `EASYOPEN_SCREENSHOT_DIR`로 지정합니다. 원격 카탈로그는 이전 응답 fixture 또는 실패로 재현합니다. 시스템 폴더 선택과 권한, TalkBack·VoiceOver는 설치 빌드에서 확인합니다.

## App updates

OTA setup and native build limitations: [OTA-SETUP.md](OTA-SETUP.md). No OTA endpoint is enabled without EASYOPEN_EAS_PROJECT_ID.

The upstream pinned checkout uses an unnamed package manifest; use npm 10.9.4 for its existing lockfile. The EasyOpen app keeps its normal Node/npm runtime. PNG save handles touchend directly so Chromium touch cancellation cannot swallow the save click; synthetic clicks are suppressed to avoid duplicate exports. Browser QA covers touch, mouse and keyboard export.
