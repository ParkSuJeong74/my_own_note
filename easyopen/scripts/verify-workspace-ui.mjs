import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {createServer} from 'node:http';
import {createRequire} from 'node:module';
import {fileURLToPath} from 'node:url';
import {setTimeout as delay} from 'node:timers/promises';

const require = createRequire(new URL('../apps/web/package.json', import.meta.url));
const {chromium} = require('@playwright/test');
const accountWebDirectory = fileURLToPath(new URL('../apps/account-web/', import.meta.url));
const desktopDirectory = fileURLToPath(new URL('../apps/desktop/', import.meta.url));
const servers = [];
let browser;
let backendAvailable = true;
// A local signed-out API fixture keeps layout QA independent from production
// accounts. Real auth/device flows are verified by server integration tests.
const backend = createServer((request, response) => {
  response.setHeader('content-type', 'application/json');
  if (!backendAvailable) {response.writeHead(503);response.end('{"error":"qa-unavailable"}');return;}
  if (request.url === '/v1/me') {response.end('{"session":null,"admin":false}');return;}
  response.writeHead(404);response.end('{"error":"unexpected-qa-route"}');
});

function start(directory, command, args, environment = {}) {
  const child = spawn(command, args, {cwd: directory, stdio: 'ignore', env: {...process.env, ...environment}});
  servers.push(child);
  return child;
}

async function ready(url, process) {
  for (let attempt = 0; attempt < 80; attempt++) {
    if (process.exitCode !== null) throw new Error('Preview server exited before becoming ready');
    try {
      if ((await fetch(url, {signal: AbortSignal.timeout(2000)})).ok) return;
    } catch {}
    await delay(250);
  }
  throw new Error('Preview server timeout: ' + url);
}

async function doubleTextSize(page, selector = 'body *') {
  await page.evaluate(selector => {
    const sizes = Array.from(document.querySelectorAll(selector))
      .filter(element => element instanceof HTMLElement)
      .map(element => {
        const style = getComputedStyle(element);
        return {element, font: parseFloat(style.fontSize), line: parseFloat(style.lineHeight)};
      });
    for (const {element, font, line} of sizes) {
      element.style.fontSize = font * 2 + 'px';
      if (Number.isFinite(line)) element.style.lineHeight = line * 2 + 'px';
    }
  }, selector);
}

try {
  await new Promise((resolve, reject) => {backend.once('error', reject);backend.listen(0, '127.0.0.1', resolve);});
  const backendOrigin = 'http://127.0.0.1:' + backend.address().port;
  const webNode = process.env.EASYOPEN_ACCOUNT_WEB_NODE || process.env.EASYOPEN_API_NODE || process.execPath;
  const accountWeb = start(accountWebDirectory, webNode, [accountWebDirectory + '/node_modules/next/dist/bin/next', 'start', '-p', '4281'], {EASYOPEN_BACKEND_ORIGIN: backendOrigin});
  const desktop = start(desktopDirectory, process.execPath, [desktopDirectory + '/node_modules/vite/bin/vite.js', 'preview', '--host', '127.0.0.1', '--port', '4282', '--strictPort']);
  await Promise.all([
    ready('http://127.0.0.1:4281/workspace', accountWeb),
    ready('http://127.0.0.1:4282', desktop),
  ]);
  browser = await chromium.launch();
  let screens = 0;
  for (const width of [320, 390, 768, 1440]) {
    const page = await browser.newPage({viewport: {width, height: 1000}});
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    for (const path of ['/workspace', '/workspace/programs', '/workspace/purchases']) {
      await page.goto('http://127.0.0.1:4281' + path);
      await page.locator('h1').waitFor();
      assert.equal(await page.locator('nav [aria-current="page"]').count(), 1);
      assert.equal(await page.locator('nav [aria-current="page"]').getAttribute('href'), path);
      await page.keyboard.press('Tab');
      assert.equal(await page.getByRole('link', {name: '본문으로 이동'}).evaluate(element => element === document.activeElement), true);
      await page.keyboard.press('Enter');
      assert.equal(await page.locator('#workspace-main').evaluate(element => element === document.activeElement), true);
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false, 'Workspace overflow');
      if (path.endsWith('/purchases')) {
        assert.equal(await page.getByRole('link', {name: 'Google로 로그인'}).getAttribute('href'), '/v1/auth/google/start?returnTo=%2Fworkspace%2Fpurchases');
      }
      const primary = await page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--eo-primary').trim());
      assert.equal(primary, '#7258df');
      await doubleTextSize(page);
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false, 'Workspace text resize');
      screens++;
    }
    assert.deepEqual(errors, []);
    await page.close();
  }

  const outage = await browser.newPage({viewport: {width: 390, height: 900}});
  backendAvailable = false;
  await outage.goto('http://127.0.0.1:4281/workspace');
  await outage.locator('section[role="alert"]').waitFor();
  await outage.getByRole('button', {name: '다시 시도', exact: true}).waitFor();
  assert.equal(await outage.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
  backendAvailable = true;
  await outage.getByRole('button', {name: '다시 시도', exact: true}).click();
  await outage.getByRole('heading', {name: '내 계정', exact: true}).waitFor();
  await outage.close();
  screens += 2;
  const adminOutage = await browser.newPage({viewport: {width: 390, height: 900}});
  backendAvailable = false;
  await adminOutage.goto('http://127.0.0.1:4281/admin');
  await adminOutage.locator('main[role="alert"]').waitFor();
  backendAvailable = true;
  await adminOutage.getByRole('button', {name: '다시 시도', exact: true}).click();
  await adminOutage.getByRole('heading', {name: '관리자 로그인', exact: true}).waitFor();
  await adminOutage.close();
  screens += 2;
  const page = await browser.newPage({viewport: {width: 1440, height: 1000}});
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.route('https://catalog.easy-open.mano.io.kr/**', route => route.abort());
  await page.goto('http://127.0.0.1:4282');
  await page.locator('.startup-splash').waitFor({state: 'hidden'});
  for (const name of ['프로그램 찾기', '내 프로그램', '설정']) {
    await page.getByRole('button', {name, exact: true}).first().click();
    assert.equal(await page.locator('.nav-link[aria-current="page"]').textContent(), name);
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
    screens++;
  }
  await page.getByRole('button', {name: '프로그램 찾기', exact: true}).first().click();
  const columns = await page.locator('.program-list').evaluate(element => getComputedStyle(element).gridTemplateColumns.split(' ').length);
  assert.equal(columns, 2);
  await page.getByRole('button', {name: 'Jellyfin 상세 보기', exact: true}).click();
  await page.getByRole('heading', {name: 'Jellyfin', exact: true}).waitFor();
  const dialog = page.getByRole('dialog', {name: 'Jellyfin 상세 정보'});
  assert.equal(await dialog.locator('.jellyfin-guide').evaluate(element=>element.scrollHeight<=element.clientHeight+1),true,'Guide content must not be clipped');
  assert.equal(await dialog.locator('button').first().evaluate(element => element === document.activeElement), true);
  for (let index = 0; index < 24; index++) {
    await page.keyboard.press(index < 12 ? 'Tab' : 'Shift+Tab');
    assert.equal(await page.evaluate(() => Boolean(document.activeElement?.closest('dialog[open]'))), true);
  }
  await page.keyboard.press('Escape');
  assert.equal(await page.locator('dialog[open]').count(), 0);
  assert.equal(await page.getByRole('button', {name: 'Jellyfin 상세 보기', exact: true}).evaluate(element => element === document.activeElement), true);
  await page.getByRole('textbox', {name: '프로그램 검색'}).fill('no-such-program');
  await page.getByRole('heading', {name: '검색 결과가 없어요'}).waitFor();
  await page.getByRole('textbox', {name: '프로그램 검색'}).fill('');
  await page.getByRole('button', {name: '설정', exact: true}).first().click();
  await page.getByRole('button', {name: /작업 기록/}).click();
  await page.getByRole('heading', {name: '아직 작업 기록이 없어요'}).waitFor();
  screens += 3;
  for (const width of [1024, 720, 400]) {
    await page.setViewportSize({width, height: 850});
    for (const name of ['프로그램 찾기', '내 프로그램', '설정']) {
      await page.getByRole('button', {name, exact: true}).first().click();
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false, 'Desktop reflow at ' + width);
      screens++;
    }
  }
  await page.setViewportSize({width: 720, height: 850});
  await page.getByRole('button', {name: '프로그램 찾기', exact: true}).first().click();
  await doubleTextSize(page);
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false, 'Desktop text resize');
  await page.getByRole('button', {name: 'Jellyfin 상세 보기', exact: true}).click();
  await page.locator('dialog[open]').waitFor();
  await doubleTextSize(page, 'dialog[open] *');
  assert.equal(await page.locator('dialog[open]').evaluate(element => element.scrollWidth > element.clientWidth), false, 'Dialog overflow');
  await page.keyboard.press('Escape');
  screens += 2;
  assert.deepEqual(errors, []);
  const accountPage=await browser.newPage({viewport:{width:400,height:900}});
  await accountPage.route('https://catalog.easy-open.mano.io.kr/**',route=>route.abort());
  await accountPage.goto('http://127.0.0.1:4282');
  await accountPage.locator('.startup-splash').waitFor({state:'hidden'});
  await accountPage.evaluate(()=>{
    let checks=0;
    const signedOut={status:'signed-out',email:null,entitlements:[],userCode:null,message:'테스트 계정 미연결'};
    window.easyopen={accountState:async()=>++checks===1?signedOut:{status:'connected',email:'qa@example.invalid',entitlements:[],userCode:null,message:'연결 확인'},accountConnect:async()=>({status:'pending',email:null,entitlements:[],userCode:'ABCD-1234-5678',message:'브라우저에서 승인하세요.'}),accountLogout:async()=>signedOut};
  });
  await accountPage.getByRole('button',{name:'설정',exact:true}).first().click();
  await accountPage.getByRole('button',{name:'Google 계정 연결 ↗',exact:true}).click();
  await accountPage.getByText('ABCD-1234-5678',{exact:true}).waitFor();
  await accountPage.getByRole('button',{name:'연결 상태 확인',exact:true}).click();
  await accountPage.getByText('qa@example.invalid',{exact:true}).waitFor();
  await accountPage.getByText('등록된 유료 이용 권한이 없습니다.',{exact:true}).waitFor();
  assert.equal(await accountPage.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
  await accountPage.getByRole('button',{name:'앱 로그아웃',exact:true}).click();
  await accountPage.getByRole('button',{name:'Google 계정 연결 ↗',exact:true}).waitFor();
  screens+=4;
  if(process.env.EASYOPEN_SCREENSHOT_DIR){
    const {mkdir}=await import('node:fs/promises');await mkdir(process.env.EASYOPEN_SCREENSHOT_DIR,{recursive:true});
    const review=await browser.newPage({viewport:{width:1440,height:1000}});
    await review.route('https://catalog.easy-open.mano.io.kr/**',route=>route.abort());
    await review.goto('http://127.0.0.1:4282');await review.locator('.startup-splash').waitFor({state:'hidden'});
    for(const [label,file] of [['내 프로그램','desktop-library'],['프로그램 찾기','desktop-discover'],['설정','desktop-settings']]){await review.getByRole('button',{name:label,exact:true}).first().click();await review.screenshot({path:process.env.EASYOPEN_SCREENSHOT_DIR+'/'+file+'.png',animations:'disabled'});}
    await review.getByRole('button',{name:'프로그램 찾기',exact:true}).first().click();await review.getByRole('button',{name:'Jellyfin 상세 보기',exact:true}).click();await review.getByRole('dialog',{name:'Jellyfin 상세 정보'}).waitFor();await review.screenshot({path:process.env.EASYOPEN_SCREENSHOT_DIR+'/desktop-detail.png',animations:'disabled'});await review.close();
  }
  console.log(screens + ' workspace/desktop screen checks passed; shared theme, navigation, cards and program detail passed.');
} finally {
  if (browser) await browser.close();
  for (const process of servers) process.kill();
  backend.closeAllConnections();
  await new Promise(resolve => backend.close(resolve));
}
