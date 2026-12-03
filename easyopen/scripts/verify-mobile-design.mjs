import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {createRequire} from 'node:module';
import {fileURLToPath} from 'node:url';
import {mkdir, readFile} from 'node:fs/promises';
import {setTimeout as delay} from 'node:timers/promises';
const require=createRequire(new URL('../apps/web/package.json',import.meta.url));const {chromium}=require('@playwright/test');
const directory=fileURLToPath(new URL('../apps/mobile/dist-web/',import.meta.url));
const catalog = JSON.parse(await readFile(new URL('../apps/mobile/src/catalog.generated.json', import.meta.url), 'utf8'));
const legacyJellyfin = {...catalog.find(app => app.id === 'jellyfin'), summary: '이전 서버 카탈로그에서 받은 Jellyfin 안내'};
const server=spawn('python3',['-m','http.server','4286','--bind','127.0.0.1','--directory',directory],{stdio:'ignore'});
let browser;

function assertFits(page, context) {
 return page.evaluate(() => document.documentElement.scrollWidth <= innerWidth).then(fits => assert.ok(fits, context));
}

async function drawWithTouch(page, canvas) {
 const box = await canvas.boundingBox();
 assert.ok(box && box.width >= 300 && box.height >= 300, 'The canvas should fill the phone with its tools collapsed');
 const session = await page.context().newCDPSession(page);
 const points = [0, 1, 2, 3, 4, 5].map(index => ({
  x: box.x + box.width * (0.3 + 0.06 * index),
  y: box.y + box.height * (0.46 + 0.018 * index),
  force: 0.7,
 }));
 try {
  await session.send('Input.dispatchTouchEvent', {type: 'touchStart', touchPoints: [points[0]]});
  for (const point of points.slice(1)) {
   await session.send('Input.dispatchTouchEvent', {type: 'touchMove', touchPoints: [point]});
  }
  await session.send('Input.dispatchTouchEvent', {type: 'touchEnd', touchPoints: []});
 } finally {
  await session.detach();
 }
}

async function exportPng(page, button, input = 'touch') {
 const activate = input === 'keyboard' ? () => button.press('Enter') : input === 'mouse' ? () => button.click() : () => button.tap();
 const [download] = await Promise.all([page.waitForEvent('download'), activate()]);
 assert.match(download.suggestedFilename(), /^Klecks-.*\.png$/);
 const bytes = await readFile(await download.path());
 const ink = await page.evaluate(async base64 => {
  const response = await fetch('data:image/png;base64,' + base64);
  const image = await createImageBitmap(await response.blob());
  const canvas = new OffscreenCanvas(image.width, image.height);
  const context = canvas.getContext('2d');
  context.drawImage(image, 0, 0);
  const pixels = context.getImageData(0, 0, image.width, image.height).data;
  let coloredPixels = 0;
  for (let offset = 0; offset < pixels.length; offset += 4) {
   if (pixels[offset + 3] === 255 && Math.min(pixels[offset], pixels[offset + 1], pixels[offset + 2]) < 192) {
    coloredPixels++;
   }
  }
  return {width: image.width, height: image.height, coloredPixels};
 }, bytes.toString('base64'));
 assert.equal(ink.width, 1024);
 assert.equal(ink.height, 1024);
 return {download, pixels: ink.coloredPixels};
}

try{
 let ready=false;for(let i=0;i<60;i++){if(server.exitCode!==null)throw new Error('Preview server exited');try{ready=(await fetch('http://127.0.0.1:4286')).ok;}catch{}if(ready)break;await delay(250);}assert.ok(ready);
 if(process.env.EASYOPEN_SCREENSHOT_DIR)await mkdir(process.env.EASYOPEN_SCREENSHOT_DIR,{recursive:true});
 browser=await chromium.launch();let checks=0;
 for(const width of [320,390,768]){
  const page = await browser.newPage({viewport: {width, height: 900}, hasTouch:true, locale:'ko-KR'});
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.addInitScript(() => { window.open = url => { window.externalProgramUrl = String(url); return null; }; });
  await page.route('https://catalog.easy-open.mano.io.kr/**', route =>
   width === 768 ? route.fulfill({json: [legacyJellyfin]}) : route.abort());
  await page.goto('http://127.0.0.1:4286');
  await page.getByTestId('startup-splash').waitFor({state:'hidden'});
  await page.getByText('레이아웃 미리보기', {exact:true}).waitFor();
  if (width === 768) await page.getByText(legacyJellyfin.summary, {exact: true}).waitFor();

  const card = name => page.getByRole('button', {name: name + ' 상세 보기', exact: true});
  const klecks = page.getByRole('button', {name: 'Klecks 열기', exact: true});
  const closeKlecks = () => page.getByRole('button', {name: 'Klecks 닫기', exact: true}).click();
  const editor = page.frameLocator('iframe[title="Klecks 편집기"]');
  const savePng = editor.getByRole('button', {name: 'PNG 저장', exact: true});
  const openTab = name => page.getByRole('tab', {name, exact: true}).click();
  const screenshot = async name => {
   if (width === 390 && process.env.EASYOPEN_SCREENSHOT_DIR) {
    await page.screenshot({animations: 'disabled', path: process.env.EASYOPEN_SCREENSHOT_DIR + '/mobile-' + name + '.png'});
   }
  };

  await page.getByRole('heading', {name: '이 휴대폰에서 바로 사용'}).waitFor();
  await page.getByRole('heading', {name: '서버에 연결하는 앱'}).waitFor();
  await klecks.waitFor();
  assert.ok((await klecks.boundingBox()).y < (await card('Jellyfin').boundingBox()).y);
  assert.equal(await page.getByText(/VLC|Organic Maps|내 동영상|문서 스캔/).count(), 0);
  assert.equal(await page.getByRole('button', {name: /PC 연결|서버 연결/}).count(), 0);
  await assertFits(page, 'first launch at ' + width);
  await screenshot('home');
  checks++;

  const requests = [];
  const recordRequest = request => requests.push(request.url());
  page.on('request', recordRequest);
  await klecks.click();
  await page.getByRole('heading', {name: 'Klecks', exact: true}).waitFor();
  await savePng.waitFor();
  const canvas = editor.locator('.g-root canvas').first();
  await canvas.waitFor();
  await assertFits(page, 'Klecks at ' + width);
  assert.equal(requests.length, 1);
  assert.match(requests[0], /^http:\/\/127\.0\.0\.1:4286\/assets\/(?:assets\/)?opensource\/klecks\./);
  requests.length = 0;
  await page.context().setOffline(true);
  await drawWithTouch(page, canvas);
  await closeKlecks();
  await page.getByRole('heading', {name: '저장하지 않은 그림을 닫을까요?'}).waitFor();
  await page.getByRole('button', {name: '계속 그리기', exact: true}).click();
  await screenshot('klecks');

  if (width === 390) {
   await savePng.evaluate(() => {
    const create = URL.createObjectURL;
    URL.createObjectURL = blob => {
     if (blob.type !== 'image/png') return create(blob);
     URL.createObjectURL = create;
     throw new Error('QA save failure');
    };
   });
   await savePng.tap();
   await page.getByRole('alert').filter({hasText: 'PNG를 저장하지 못했어요'}).waitFor();
  }
  const drawing = await exportPng(page, savePng);
  assert.ok(drawing.pixels > 40, 'the exported drawing contains the touch stroke');
  await page.getByText('PNG 다운로드를 시작했어요.', {exact:true}).waitFor();
  if (width === 390 && process.env.EASYOPEN_SCREENSHOT_DIR) {
   await drawing.download.saveAs(process.env.EASYOPEN_SCREENSHOT_DIR + '/mobile-klecks-sample.png');
  }

  if (width === 390) {
   assert.equal((await exportPng(page, savePng, 'mouse')).pixels, drawing.pixels);
   assert.equal((await exportPng(page, savePng, 'keyboard')).pixels, drawing.pixels);
   checks += 2;
  }

  const [undo, redo] = [editor.getByRole('button', {name: /^(실행 취소|Undo)$/}), editor.getByRole('button', {name: /^(다시 실행|Redo)$/})];
  await undo.tap();
  assert.equal((await exportPng(page, savePng)).pixels, 0);
  await redo.tap();
  assert.equal((await exportPng(page, savePng)).pixels, drawing.pixels);

  if (width === 390) {
   await editor.locator('.kl-toolspace-toggle').tap();
   await editor.getByTitle('도움말', {exact:true}).tap();
   const help = editor.frameLocator('iframe[title="Klecks Help"]');
   await help.getByRole('heading', {name: 'About', exact:true}).waitFor();
   assert.equal(await help.locator('a[href^="https:"]').count(), 0);
   await editor.getByRole('button', {name: '도움말 닫기'}).tap();
   await editor.getByTitle('설정', {exact:true}).tap();
   await editor.getByRole('button', {name: '오픈소스 라이선스', exact:true}).tap();
   await editor.getByText('glfx.js by Evan Wallace', {exact:true}).waitFor();
   const fontNotice=editor.locator('details').filter({hasText:'Font: Diabolik by Camille Wisniewski'});
   await fontNotice.locator('summary').tap();
   await fontNotice.getByText(/SIL Open Font License v1\.1/).waitFor();
   await editor.locator('button.popup-x').tap();
   await editor.getByTitle('레이어', {exact:true}).tap();
   await editor.getByRole('button', {name: '새 레이어', exact:true}).tap();
   await editor.locator('.kl-layer__label', {hasText: /^레이어 \d+$/}).waitFor();
   assert.equal((await exportPng(page, savePng)).pixels, drawing.pixels);
  }
  assert.deepEqual(requests, []);
  page.off('request', recordRequest);
  assert.equal(await page.evaluate(() => window.externalProgramUrl), undefined);
  assert.equal(new URL(page.url()).origin, 'http://127.0.0.1:4286');
  await closeKlecks();
  await page.getByRole('heading', {name: 'Klecks', exact: true}).waitFor({state:'hidden'});
  await page.context().setOffline(false);
  checks += 2;

  await page.getByRole('button', {name: '전체 보기', exact: true}).click();
  const search = page.getByRole('textbox', {name: '프로그램 검색'});
  await search.fill('Klecks');
  await klecks.waitFor();
  assert.equal(await card('Jellyfin').count(), 0);
  await klecks.click();
  await savePng.waitFor();
  await drawWithTouch(page, editor.locator('.g-root canvas').first());
  await closeKlecks();
  await page.getByRole('button', {name: '저장하지 않고 닫기', exact: true}).click();
  await klecks.waitFor();
  await search.fill('없는 프로그램');
  await page.getByText('검색 결과가 없어요', {exact: true}).waitFor();
  await page.getByRole('button', {name: '검색어 지우기'}).click();
  await klecks.waitFor();
  await assertFits(page, 'search at ' + width);
  await screenshot('discover');
  checks++;

  await card('Jellyfin').click();
  await page.getByText('같은 네트워크의 PC나 NAS에서 실행 중인 Jellyfin을 EasyOpen 안에서 열어요.', {exact:true}).waitFor();
  await page.getByRole('button', {name:'내 호스팅 서버 열기', exact:true}).click();
  await page.getByText('설치한 EasyOpen에서 내 호스팅 서버를 열 수 있어요.', {exact:true}).waitFor();
  await page.getByRole('button', {name: 'Jellyfin 서버 연결', exact: true}).click();
  const serverInput = page.getByRole('textbox', {name: '서버 주소'});
  await serverInput.waitFor();
  await assertFits(page, 'Jellyfin connection at ' + width);
  await screenshot('connection');
  await serverInput.fill('jellyfin-nas.local');
  await page.getByRole('button', {name: '주소 저장'}).click();
  await page.getByRole('button', {name: 'Jellyfin 사용하기'}).waitFor();
  await page.getByText('http://jellyfin-nas.local:8096', {exact:true}).waitFor();
  await openTab('홈');
  await page.getByText('서버 주소 저장됨', {exact: true}).waitFor();
  await page.getByRole('button', {name: '연결한 프로그램 보기'}).click();
  await card('Jellyfin').waitFor();
  assert.equal(await klecks.count(), 0);
  checks++;

  await openTab('설정');
  await page.getByText('이 기기의 계정 연결', {exact: true}).waitFor();
  await assertFits(page, 'settings at ' + width);
  await screenshot('settings');
  checks++;

  await openTab('홈');
  await page.evaluate(()=>{for(const element of document.querySelectorAll('[dir="auto"]')){const style=getComputedStyle(element);const font=parseFloat(style.fontSize),line=parseFloat(style.lineHeight);element.style.fontSize=font*2+'px';if(Number.isFinite(line))element.style.lineHeight=line*2+'px';}});
  await assertFits(page, 'large text at ' + width);
  await klecks.click();
  await savePng.waitFor();
  await assertFits(page, 'Klecks at large text size and ' + width);
  await closeKlecks();
  assert.deepEqual(errors,[]);checks++;await page.close();
 }
 console.log(checks+' React Native Web checks passed, including offline Klecks touch drawing and verified PNG export.');
}finally{if(browser)await browser.close();server.kill();}
