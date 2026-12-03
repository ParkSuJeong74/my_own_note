# EasyOpen Desktop (macOS development / Windows beta)

Electron 45 + React + TypeScript 데스크톱 MVP. EasyOpen이 자동으로 사용하는 오픈소스 자산은 공개 GitHub 저장소·Release·GHCR로 제한합니다. 현재 Windows Jellyfin GitHub Release에는 실행 자산이 없고 Mac GitHub DMG는 서명 검증에 실패해 두 플랫폼의 자동 준비를 비활성화했습니다. EasyOpen 공개 Mac DMG도 Developer ID 서명·공증 전까지 보류합니다.

## 실행

```powershell
cd workspace/my_own_note/easyopen/apps/desktop
npm install
npm test
npm run typecheck
npm run dev
```

`npm run build`는 정적 UI와 Electron main/preload 코드를 컴파일합니다. Windows PC에서 `npm run package:win`으로 NSIS 설치 파일을 빌드할 수 있지만 코드 서명 및 배포 검증은 별도입니다.

Windows 패키지는 `build/icon.ico`를 설치 파일과 실행 파일에, `build/icon.png`를 실행 창에 사용합니다.
공개 prerelease(`publish=true`)에는 Doppler `mano/prd`의
`WINDOWS_CERTIFICATE_BASE64`(PFX의 base64), `WINDOWS_CERTIFICATE_PASSWORD`,
`WINDOWS_EXPECTED_PUBLISHER`(인증서 Subject에서 기대하는 법적 게시자 문자열)가 모두 필요합니다.
워크플로는 패키징 후 Authenticode 상태와 게시자 Subject를 확인하며, 하나라도 맞지 않으면 Release를
만들지 않습니다. 서명 없는 `publish=false` artifact는 내부 후보 검증 전용입니다.

macOS 서명·공증 값과 Android 서명키도 같은 `mano/prd` config에서 관리합니다. GitHub Actions에는
이 config만 읽을 수 있는 read-only Service Token을 `DOPPLER_TOKEN` 하나로 등록합니다. workflow는
플랫폼별로 필요한 키만 조회하며 `mano/prd` 전체를 GitHub Config Sync로 복제하지 않습니다.

개인 실기기에서 GitHub Release 다운로드·실행 흐름을 확인할 때는 `release_scope=test-all`과
`publish=true`를 함께 사용합니다. 이 범위는 Windows EXE와 macOS DMG를 **미서명·미공증 테스트
파일**로, Android APK/AAB는 설정된 Android 키로 서명해 prerelease에 게시합니다. Desktop
패키지에는 자동 업데이트 권한을 넣지 않으며 정식 지원·설치 성공의 증거로 사용하지 않습니다.
Windows SmartScreen과 macOS Gatekeeper 경고가 예상되므로 본인이 관리하는 테스트 기기에서만
해시를 확인한 뒤 사용합니다.

통합 Desktop/Android 수동 workflow의 기본 `publish=false`는 Windows EXE, 서명된 Android APK와
`SHA256SUMS.txt`를 Actions 검증 아티팩트로만 생성합니다. 태그와 공개 prerelease는 `master`에서
`publish=true`를 명시한 실행만 생성합니다.

서명·공증된 `release_scope=all`, `publish=true` Desktop 빌드만 앱 상단의 `앱 업데이트`에서 GitHub prerelease를
확인하고 다운로드한 뒤 사용자 승인으로 재시작 설치할 수 있습니다. 개발 모드와 unsigned 내부
artifact에는 업데이트 권한 metadata를 넣지 않습니다. 매 릴리스는 `package.json`의 SemVer를
올리고 태그를 정확히 `easyopen-v<version>`으로 맞춰야 하며, Windows installer blockmap과
채널별 `.yml`, macOS ZIP/blockmap과 `*-mac.yml`을 설치 파일과 함께 게시합니다.

## UX 개편 (2026-10-26)

웹사이트형 소개 배너/카드 중심 UI를 홈·프로그램 탐색·내 프로그램·업데이트 수동 점검·보관함 중심으로 재구성했습니다. 홈에서는 설치 감지 상태가 먼저 보이고, 업데이트 탭은 실제 업데이트 확인 결과로 오인하지 않도록 설치된 WinGet 앱의 *수동 점검 대상*만 표시합니다. 화면 디자인과 IPC/설치 엔진은 분리되어 있습니다.

## 구현 범위

- 한국어 탐색 UI, 카테고리·검색, 앱 상세·공식 링크·한국어 첫 사용 안내
- 실행 중인 macOS·Windows에 맞춘 카탈로그 필터와 Jellyfin 사용 진입점
- Windows·macOS에서 `127.0.0.1:8096`의 Jellyfin 공개 제품 정보를 확인하고, 실행 중인 서버의 Web UI를 EasyOpen 작업창에서 엽니다. Jellyfin의 라이브러리 설정에서 미디어 폴더를 추가합니다.
- Jellyfin 상세의 `내 호스팅 서버 열기`는 연결한 계정의 배정을 확인하고, 준비된 HTTPS 서버를 EasyOpen 작업창에서 엽니다.
- 사설 IPv4 주소에서 같은 Jellyfin 서버가 응답하면 모바일 연결 주소와 QR을 표시합니다. 클립보드 복사 전에도 서버를 확인합니다.
- 내 컴퓨터 CPU/RAM·OS 정보와 CosyVoice용 NVIDIA GPU·저장 공간·Runtime 준비 진단
- 정적 JSON 카탈로그를 패키징. 계정·백엔드·DB 없음
- Windows에서 `LocalSend`, `OBS Studio`, `HandBrake`의 WinGet ID를 이용한 *시험* 설치·상태 조회·업데이트·제거 명령
- 설치·업데이트·제거 전 확인 창, 개발용 로그 표시, 설치 작업 중 중복 실행 방지
- Docker 준비 상태는 Windows CosyVoice와 `실행 환경`에서 확인합니다. 실행 환경에서 기존 EasyOpen 컨테이너를 시작·중지·재시작하고 로그 조회와 제거를 할 수 있습니다. Jellyfin 컨테이너를 제거할 때 설정·캐시와 원본 미디어를 보존합니다.
- CosyVoice 후보 이미지 정의, digest allowlist, loopback Web UI, 모델 volume, 설치·health check 어댑터. 준비된 UI는 외부 브라우저 대신 격리된 EasyOpen 작업창에서 열며, `resources/container-images.json`에 검증된 digest가 없으면 설치는 비활성화
- Jellyfin 네이티브 신규 설치는 공식 GitHub의 실행 패키지 확보, 해시와 플랫폼 서명 검사, Windows·macOS 설치 및 기동 검증을 거친 뒤 지원합니다.

## 신뢰 모델

Electron renderer에서 Node 통합 비활성화·context isolation·sandbox 활성화. IPC는 고정 메서드만 호출. 패키지는 로컬 패키지 ID allowlist만 허용하며 쉘 없이 `winget` 인자로 실행. 보안 점검 후 서명된 정식 빌드로 배포해야 합니다.

컨테이너 이미지는 `repository@sha256:<digest>`만 허용하고 포트는 loopback에만 게시합니다. 현재 CosyVoice 이미지 소스는 `../../containers/cosyvoice/`에 있으나 아직 Windows 실기기 빌드·SBOM·취약점 검사·서명이 끝나지 않아 기본 이미지 목록은 비어 있습니다.

Jellyfin Runtime은 검토한 버전의 불변 URL과 SHA-256만 허용합니다. Windows에서는 압축을 풀기 전 구조를 검사하고 실행 파일의 Authenticode가 유효하지 않으면 준비 결과를 남기지 않습니다. macOS 후보에는 격리 해제나 임시 재서명 같은 우회를 적용하지 않습니다.

WinGet은 설치 프로그램 다운로드 검증과 매니페스트를 관리하지만 EasyOpen이 Windows 실기기에서 패키지 버전·설치 단계·데이터 보존을 검증했다는 뜻은 **아닙니다**.

## CosyVoice 후보 digest 등록

이미지 워크플로를 `publish=true`로 실행해 서명·검증까지 성공하면
`easyopen-cosyvoice-desktop-manifest-<SHA>` 아티팩트의 `container-images.json`을 받습니다. 임의 tag나
Actions 화면의 값을 직접 복사하지 말고 다음 명령으로 먼저 검사한 뒤 등록합니다.

```powershell
cd easyopen/apps/desktop
npm run container-image:check -- C:\Users\me\Downloads\container-images.json
npm run container-image:set -- C:\Users\me\Downloads\container-images.json
npm test
npm run typecheck
npm run package:win
```

등록 명령은 `ghcr.io/parksujeong74/easyopen-cosyvoice@sha256:<64자리>` 한 항목만 허용합니다.
등록 명령은 번들 fallback인 `resources/container-images.json`과 기존 설치 앱이 조회하는
`../catalog/container-images.json`을 함께 갱신합니다. 원격 manifest가 공개된 뒤에는 기존
Desktop도 재설치 없이 새 digest를 확인하고 사용자 승인 후 컨테이너를 교체할 수 있습니다. 네트워크나
manifest 검증이 실패하면 마지막 정상 cache 또는 번들 사본을 사용합니다.

## Windows 11 CosyVoice 후보 시험

테스트 PC는 NVIDIA GPU, RAM 16GB 이상, 시스템 드라이브 여유 공간 20GB 이상을 준비합니다. 현재
코드 서명 전 베타이므로 개인 테스트 PC에서만 진행합니다.

1. GitHub Release의 `SHA256SUMS.txt`와 설치 파일 해시를 비교합니다.
   `Get-FileHash .\EasyOpen-*-Setup.exe -Algorithm SHA256` 결과가 다르면 실행하지 않습니다.
2. EasyOpen을 설치하고 실행합니다. 게시자 경고가 표시됐는지 기록하되 경고 우회 방법을 배포 안내로
   일반화하지 않습니다.
3. Runtime 화면에서 WSL2와 Docker Desktop 상태를 확인합니다. 필요한 설치는 안내를 읽고 직접
   승인하며 재부팅 후 EasyOpen을 다시 실행합니다.
4. CosyVoice 상세의 여섯 준비 항목이 모두 `확인`인지 확인하고 설치를 누릅니다. 작업 센터에서
   이미지 다운로드 → 컨테이너 준비 → 시작 → 모델·Web UI 확인 단계를 관찰합니다.
5. 완료 후 `Web UI 열기`가 기본 브라우저의 `http://127.0.0.1:50000`만 여는지 확인합니다. 다른
   PC나 휴대폰에서 이 주소에 접근 가능하면 실패로 기록합니다.
6. 사전 제공 음색이 있으면 짧은 한국어 문장을 생성합니다. 참조 음성이 필요하면 본인의 음성 또는
   명시적 허락을 받은 자료만 사용하고 결과 파일은 브라우저 다운로드로 별도 보관합니다.
7. Runtime에서 중지 → 시작 → 재시작 → 로그 열기를 차례로 확인하고 Web UI가 다시 열리는지 봅니다.
8. 컨테이너를 제거한 뒤 모델 volume이 보존되는지 확인합니다. 모델·결과물 삭제와 Docker/WSL 제거는
   아직 같은 동작으로 취급하지 않습니다.

실패 시 화면 캡처, 실패 단계, Windows 버전, GPU 이름·VRAM, NVIDIA 드라이버 버전, 남은 디스크와
아래 명령 결과를 함께 기록합니다. 입력 문장과 참조 음성 같은 개인정보는 공유 로그에서 제거합니다.

```powershell
docker ps -a --filter "label=kr.io.mano.easyopen.managed=true"
docker logs --tail 200 --timestamps easyopen-cosyvoice
docker inspect easyopen-cosyvoice --format '{{json .State}}'
```

## 카탈로그 관리

`../catalog/apps.json`만 직접 수정합니다. `npm run sync:catalog`가 `resources/catalog.json`을 생성합니다. 웹과 모바일 앱도 동일 파일을 읽도록 유지합니다.

## 유지보수 주의

- Windows에서 WinGet 사용 가능 여부 및 명령 출력을 검증하세요.
- WinGet의 지역화된 출력은 달라질 수 있어 상태 감지가 일부 실패할 수 있습니다. 확인 실패를 설치 안 됨으로 단정하지 않도록 향후 보강 필요.
- 개발 모드의 Vite 웹 UI는 보여주기용이며 실제 설치 동작은 Electron IPC에서만 가능합니다.
- 기존 사이트와 mano-admin은 변경하지 않았습니다.

## 작업 공간 디자인 구성

`WorkspaceOverview`는 실제 관리 수/작업 수와 health 확인된 이어서 사용하기를 표시하며 초기·미리보기 상태를 실행 중으로 만들지 않습니다. `ProgramCard`는 출처/라이선스/감지 상태/동작을 분리하고 `DesktopSidebar`는 로컬 작업 메뉴, `AccountPanel`은 기존 main IPC로만 계정 동작을 요청합니다. 표현은 `workspace.css`, 공통 색·타입은 design-tokens를 사용합니다. 상세는 넓은 접근성 dialog이며 focus/Tab/Escape/복귀와 가이드 잘림 검사를 유지합니다.

## Reproducible layout and lifecycle QA

The account/desktop layout check uses a loopback-only signed-out account API fixture.
It verifies account/admin backend failure and recovery by the retry button, not a
browser reload. It does not prove real OAuth/native credential storage.
After building desktop and account-web, run from the repository root:
```sh
EASYOPEN_ACCOUNT_WEB_NODE=/path/to/node22 node easyopen/scripts/verify-workspace-ui.mjs
```
The EasyOpen Validate workflow runs this and the mobile layout QA as app-screen-qa,
with screenshots attached as easyopen-app-screen-qa. Linux CI execution is separate
from local browser checks and Windows/macOS installed-package verification.

For temporary real Docker lifecycle QA, use the desktop runtime with tsx:
```sh
cd easyopen/apps/desktop
EASYOPEN_DOCKER_QA=1 node --import tsx ../../scripts/verify-jellyfin-lifecycle.mjs
```
Only the approved cached image digest and uniquely labelled temporary resources
are used. Install/health/read-only media/stop/start/restart/removal and retained
config/cache/media are checked. The script cleans up only its own QA resources.
