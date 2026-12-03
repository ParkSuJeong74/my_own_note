import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import test from 'node:test';
import {isAllowedKlecksMessageSource, isAllowedKlecksNavigation, isKlecksPickerCancellation, klecksPngName, readKlecksMessage} from '../src/klecks.ts';

const fixture = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+j+7sAAAAASUVORK5CYII=';
const directory = new URL('../assets/opensource/',import.meta.url);

test('the offline editor is tied to a pinned upstream and contains its license and restrictive policy', () => {
  const manifest = JSON.parse(readFileSync(new URL('klecks.json',directory),'utf8'));
  const html = readFileSync(new URL('klecks.html',directory),'utf8');
  assert.equal(manifest.source,'https://github.com/bitbof/klecks');
  assert.match(manifest.commit,/^[0-9a-f]{40}$/);
  assert.ok(html.includes(`${manifest.source}/tree/${manifest.commit}`));
  assert.equal(manifest.license,'MIT');
  assert.match(html,/MIT License[\s\S]+Copyright \(c\) 2026 bitbof/);
  assert.ok(html.includes('Open-source licenses'));
  assert.ok(html.includes('SIL OPEN FONT LICENSE'));
  assert.ok(html.includes('glfx.js by Evan Wallace'));
  assert.match(html,/Content-Security-Policy" content="default-src 'none';[^\"]*connect-src data:[^\"]*form-action 'none'/);
  assert.doesNotMatch(html,/<script src=|<link rel="stylesheet"|klecks-logo\.png|bitbof-logo\.png/);
  assert.ok(!/[ \t]+$/m.test(html), 'The generated bundle should have no trailing spaces');
  assert.equal(createHash('sha256').update(html).digest('hex'),manifest.sha256);
});

test('the bridge accepts only the editor protocol and bounded PNG data', () => {
  assert.deepEqual(readKlecksMessage('{"type":"ready"}'),{type:'ready'});
  assert.deepEqual(readKlecksMessage({type:'exit-deferred'}),{type:'exit-deferred'});
  assert.deepEqual(readKlecksMessage({type:'exit',changed:false}),{type:'exit',changed:false});
  assert.deepEqual(readKlecksMessage(JSON.stringify({type:'export',data:fixture})),{type:'export',data:fixture});
  for (const raw of [null,'{bad JSON}', {type:'unknown'}, {type:'exit',changed:1},
    {type:'export',path:'/tmp/drawing.png'}, {type:'export',data:'x'},
    {type:'export',data:fixture.slice(0,-4)+'++++='},
    {type:'export',data:fixture.slice(0,-4)+'AAA?'},
    {type:'export',data:fixture.slice(0,-4)+'=A=='},
    {type:'export',data:fixture.slice(0,-4)+'AAAA'.repeat(3 * 1024 * 1024)}]) {
    assert.equal(readKlecksMessage(raw),null);
  }
});

test('the WebView accepts only its own inline document and child help document', () => {
  assert.ok(isAllowedKlecksNavigation('about:blank'));
  assert.ok(isAllowedKlecksNavigation('about:srcdoc',false));
  assert.ok(!isAllowedKlecksNavigation('about:srcdoc'));
  for (const url of ['about:blank#anything','https://klecks.org/','file:///etc/hosts','data:text/html,test','tel:01000000000']) {
    assert.ok(!isAllowedKlecksNavigation(url));
    assert.ok(!isAllowedKlecksNavigation(url,false));
  }
  assert.ok(isAllowedKlecksMessageSource('null','android'));
  assert.ok(isAllowedKlecksMessageSource('about:blank','ios'));
  assert.ok(!isAllowedKlecksMessageSource('null','ios'));
  assert.ok(!isAllowedKlecksMessageSource('about:srcdoc','android'));
  assert.ok(!isAllowedKlecksMessageSource('https://klecks.org/','android'));
});

test('saving uses a generated local filename and preserves explicit picker cancellation', () => {
  assert.equal(klecksPngName(new Date('2026-12-02T01:02:03.004Z')),'Klecks-2026-12-02T01-02-03-004Z.png');
  assert.ok(isKlecksPickerCancellation({code:'ERR_PICKER_CANCELLED'}));
  assert.ok(isKlecksPickerCancellation({code:'ERR_FILE_PICKING_CANCELLED'}));
  assert.ok(!isKlecksPickerCancellation({code:'ERR_FILE_WRITE_FAILED'}));
  assert.ok(!isKlecksPickerCancellation('ERR_PICKER_CANCELLED'));
});
