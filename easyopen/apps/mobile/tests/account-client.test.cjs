require('../../../packages/account-client/tests/client.test.cjs');
const assert=require('node:assert/strict');
const test=require('node:test');
const {readFileSync}=require('node:fs');
const {join}=require('node:path');

test('installed app settings open the account deletion page and refresh the account after returning',()=>{
 const panel=readFileSync(join(__dirname,'../src/ui/AccountPanel.tsx'),'utf8');
 assert.match(panel,/Linking\.openURL\(ACCOUNT_DELETION_URL\)/);
 assert.match(panel,/AppState\.addEventListener\('change',status=>\{if\(status==='active'\)void action\('check'\)/);
});

test('mobile app settings include a link to the app privacy notice',()=>{
 const app=readFileSync(join(__dirname,'../App.tsx'),'utf8');
 assert.ok(app.includes('https://easy-open.mano.io.kr/legal/#app-privacy'));
 assert.match(app,/Linking\.openURL\(PRIVACY_URL\)/);
});
