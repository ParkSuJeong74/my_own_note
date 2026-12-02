import assert from 'node:assert/strict';
import test from 'node:test';
import {createRequire} from 'node:module';
import {readFile,mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {execFileSync} from 'node:child_process';
import vm from 'node:vm';
import {fileURLToPath} from 'node:url';
const require=createRequire(new URL('../../apps/desktop/package.json',import.meta.url));
const yaml=require('js-yaml');
const app=yaml.load(await readFile(new URL('../../../.github/workflows/easyopen-desktop-release.yml',import.meta.url),'utf8'));
const ios=yaml.load(await readFile(new URL('../../../.github/workflows/easyopen-ios-test.yml',import.meta.url),'utf8'));
function enabled(expression,event,scope='',publish=false,results={}){
 const needs=Object.fromEntries(['release-metadata','package-windows','package-macos','package-android','prepare-release-assets','build'].map(name=>[name,{result:'success'}]));
 for(const [name,result] of Object.entries(results))needs[name]={result};
 const code=expression.replace(/^\s*\$\{\{\s*|\s*\}\}\s*$/g,'').replace(/needs\.([a-zA-Z0-9_-]+)/g,(_,name)=>'needs['+JSON.stringify(name)+']');
 return Boolean(vm.runInNewContext(code,{github:{event_name:event,ref:'refs/heads/master'},inputs:{release_scope:scope,publish},needs,always:()=>true},{timeout:1000}));
}
test('push creates Windows/macOS/Android plus the separate unsigned iOS build',()=>{
 for(const name of ['package-windows','package-macos','package-android'])assert.equal(enabled(app.jobs[name].if,'push'),true,name);
 for(const workflow of [app,ios]){
  assert.deepEqual(workflow.on.push.branches,['master']);
  assert.ok(workflow.on.push.paths.includes('.gitattributes'));
  for(const path of ['easyopen/apps/desktop/**','easyopen/apps/mobile/**','easyopen/apps/catalog/**','easyopen/packages/**'])assert.ok(workflow.on.push.paths.includes(path));
  assert.equal(workflow.permissions.contents,'read');
 }
 assert.equal(enabled(app.jobs['create-prerelease'].if,'push'),false);
 assert.equal(enabled(ios.jobs.publish.if,'push'),false);
});
test('push cannot load signing secrets or publish; unsigned metadata is removed',()=>{
 for(const platform of ['windows','android','macos']){
  const job=app.jobs['package-'+platform];
  for(const step of job.steps.filter(step=>/Doppler|signing secrets|release secrets/.test(step.name||'')))assert.equal(enabled(step.if,'push'),false,step.name);
 }
 for(const platform of ['windows','macos']){
  const step=app.jobs['package-'+platform].steps.find(step=>/^Remove .* update metadata/.test(step.name||''));assert.equal(enabled(step.if,'push'),true);
 }
});

test('Android packaging requires Expo compatibility before prebuild or signing access', () => {
 const steps = app.jobs['package-android'].steps;
 const install = steps.findIndex(step => step.run === 'npm ci');
 const compatibility = steps.findIndex(step => step.run === 'npx --no-install expo install --check');
 assert.ok(install >= 0);
 assert.ok(compatibility > install);
 assert.equal(steps[compatibility].if, undefined);
 assert.equal(steps[compatibility]['continue-on-error'], undefined);

 for (const name of ['Install Doppler CLI', 'Load Android release secrets from Doppler mano/prd', 'Generate Android project']) {
  assert.ok(steps.findIndex(step => step.name === name) > compatibility, name);
 }
});

test('Android test packages embed the app and offline editor without enabling production updates', () => {
 const android = app.jobs['package-android'];
 const build = android.steps.find(step => step.name === 'Build internal APK with embedded app');
 const verify = android.steps.find(step => step.name === 'Verify embedded Android app');
 const upload = android.steps.find(step => step.name === 'Upload Android packages');
 assert.equal(enabled(build.if, 'push'), true);
 assert.equal(enabled(build.if, 'workflow_dispatch', 'android', true), false);
 assert.equal(build.env.EASYOPEN_ANDROID_INTERNAL_BUILD, '1');
 assert.match(build.run, /gradlew assembleRelease --no-daemon/);
 const updateProject = android.env.EASYOPEN_EAS_PROJECT_ID.replace(/^\s*\$\{\{\s*|\s*\}\}\s*$/g, '');
 const vars = {EASYOPEN_EAS_PROJECT_ID: 'published-project'};
 assert.equal(vm.runInNewContext(updateProject, {vars, inputs: {publish: false}}), '');
 assert.equal(vm.runInNewContext(updateProject, {vars, inputs: {publish: true}}), vars.EASYOPEN_EAS_PROJECT_ID);
 assert.ok(android.steps.indexOf(verify) > android.steps.indexOf(build));
 assert.ok(android.steps.indexOf(verify) < android.steps.indexOf(upload));
 assert.equal(verify.if, undefined);
 assert.match(verify.run, /assets\/index\.android\.bundle/);
 assert.match(verify.run, /assets\/opensource\/klecks\.html/);
});

test('candidate requires every selected platform, including automatic builds',()=>{
 const condition=app.jobs['prepare-release-assets'].if;
 assert.equal(enabled(condition,'push'),true);
 for(const platform of ['windows','macos','android'])for(const result of ['failure','cancelled','skipped'])assert.equal(enabled(condition,'push','',false,{['package-'+platform]:result}),false);
 assert.equal(enabled(condition,'workflow_dispatch','macos',false,{'package-windows':'skipped','package-android':'skipped'}),true);
 assert.equal(enabled(condition,'workflow_dispatch','android',false,{'package-windows':'skipped','package-macos':'skipped'}),true);
 for(const scope of ['all','test-all','android','macos']){
  assert.equal(enabled(condition,'workflow_dispatch',scope),true);
  const selected=scope==='android'?['android']:scope==='macos'?['macos']:['windows','macos','android'];
  for(const platform of selected)assert.equal(enabled(condition,'workflow_dispatch',scope,false,{['package-'+platform]:'failure'}),false);
  for(const platform of ['windows','macos','android'])assert.equal(enabled(app.jobs['package-'+platform].if,'workflow_dispatch',scope),selected.includes(platform));
 }
});
test('publishing remains explicit and requires successful preparation',()=>{
 const condition=app.jobs['create-prerelease'].if;
 assert.equal(enabled(condition,'workflow_dispatch','all',false),false);
 assert.equal(enabled(condition,'workflow_dispatch','all',true),true);
 assert.equal(enabled(condition,'workflow_dispatch','all',true,{'prepare-release-assets':'failure'}),false);
});
test('build evidence identifies the commit and run without secrets',async()=>{
 const output=await mkdtemp(join(tmpdir(),'easyopen-build-evidence-'));
 try{
  for(const platform of ['windows','macos','android','ios']){
   execFileSync(process.execPath,[fileURLToPath(new URL('../write-build-info.mjs',import.meta.url)),platform,output],{env:{...process.env,GITHUB_SHA:'a'.repeat(40),GITHUB_EVENT_NAME:'push',GITHUB_REPOSITORY:'example/repo',GITHUB_RUN_ID:'123',GITHUB_SERVER_URL:'https://github.com'}});
   const info=JSON.parse(await readFile(join(output,'BUILD-INFO-'+platform+'.json'),'utf8'));assert.equal(info.commit,'a'.repeat(40));assert.equal(info.platform,platform);assert.equal(info.runUrl,'https://github.com/example/repo/actions/runs/123');assert.equal(info.event,'push');
  }
 }finally{await rm(output,{recursive:true,force:true});}
});

test('Windows checkout preserves exact generated CSS through LF attributes',async()=>{
 const attrs=await readFile(new URL('../../../.gitattributes',import.meta.url),'utf8');
 assert.match(attrs,/^easyopen\/\*\* text=auto eol=lf$/m);
 assert.match(attrs,/^\.github\/\*\* text=auto eol=lf$/m);
});
