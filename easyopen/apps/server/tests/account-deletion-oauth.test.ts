import assert from 'node:assert/strict';
import {randomBytes} from 'node:crypto';
import test from 'node:test';
import type {Request,Response} from 'express';
import {exportJWK,generateKeyPair,SignJWT} from 'jose';
import type {AccountService} from '../dist/accounts/account.service.js';
import {AuthController} from '../dist/auth/auth.controller.js';
import type {AuthService} from '../dist/auth/auth.service.js';
import {ACCOUNT_DELETION_PATH} from '../dist/auth/auth-destination.js';
import {OAUTH_STATE_COOKIE,SESSION_COOKIE,signToken,verifyToken} from '../dist/auth/session.js';

test('deletion verification confirms an existing Google subject without registering a user',async t=>{
 const secret=randomBytes(32).toString('hex');
 const apiOrigin='https://easyopen-api.mano.io.kr';
 const googleClientId='fixture-client';
 const nonce='fixture-nonce';
 const email='account@example.invalid';
 const user={id:'443a4f14-54d2-4400-8ceb-76efc9321299',email};
 const {privateKey,publicKey}=await generateKeyPair('RS256',{extractable:true});
 const key={...await exportJWK(publicKey),kid:'fixture',alg:'RS256'};
 t.mock.method(globalThis,'fetch',async (target:URL|string,options:RequestInit)=>{
  if(String(target)==='https://www.googleapis.com/oauth2/v3/certs')return Response.json({keys:[key]});
  assert.equal(String(target),'https://oauth2.googleapis.com/token');
  const subject=(options.body as URLSearchParams).get('code')!;
  const idToken=await new SignJWT({nonce:subject==='wrong-nonce'?'other-nonce':nonce,email,email_verified:true})
   .setProtectedHeader({alg:'RS256',kid:'fixture'}).setIssuer('https://accounts.google.com')
   .setAudience(googleClientId).setSubject(subject).setExpirationTime('5m').sign(privateKey);
  return Response.json({id_token:idToken});
 });
 const findGoogleUser=t.mock.fn(async (subject:string)=>subject==='known'?user:null);
 const upsertGoogleUser=t.mock.fn(async ()=>user);
 const auth={config:{apiOrigin,webOrigin:'https://easy-open.mano.io.kr',googleClientId,googleClientSecret:'fixture',sessionSecret:secret}} as unknown as AuthService;
 const accounts={findGoogleUser,upsertGoogleUser} as unknown as AccountService;
 const controller=new AuthController(auth,accounts);

 async function callback(path:string,code:string){
  const state=await signToken({nonce,returnTo:path},secret,'10m');
  const request={query:{state,code},cookies:{[OAUTH_STATE_COOKIE]:state}} as unknown as Request;
  const result={cookies:new Map<string,string>(),location:'',status:0};
  const response={
   cookie(name:string,value:string){result.cookies.set(name,value);return this;},
   clearCookie(name:string){result.cookies.delete(name);return this;},
   redirect(status:number,location:string){result.location=location;result.status=status;return this;},
   status(status:number){result.status=status;return this;},
   json(){return this;},
  } as unknown as Response;
  await controller.callback(request,response);
  return result;
 }

 const missing=await callback(ACCOUNT_DELETION_PATH,'unregistered');
 assert.equal(missing.status,303);
 assert.equal(missing.location,apiOrigin+ACCOUNT_DELETION_PATH+'?status=account-not-found');
 assert.equal(missing.cookies.has(SESSION_COOKIE),false);

 const wrongNonce=await callback(ACCOUNT_DELETION_PATH,'wrong-nonce');
 assert.equal(wrongNonce.status,403);
 assert.equal(wrongNonce.cookies.has(SESSION_COOKIE),false);

 const verified=await callback(ACCOUNT_DELETION_PATH,'known');
 assert.equal(verified.location,apiOrigin+ACCOUNT_DELETION_PATH);
 assert.equal((await verifyToken(verified.cookies.get(SESSION_COOKIE)!,secret)).verifyAccountDeletion,true);
 assert.equal(findGoogleUser.mock.callCount(),2);
 assert.equal(upsertGoogleUser.mock.callCount(),0);

 const signIn=await callback('/workspace','normal-sign-in');
 assert.equal(signIn.location,apiOrigin+'/workspace');
 assert.equal((await verifyToken(signIn.cookies.get(SESSION_COOKIE)!,secret)).verifyAccountDeletion,false);
 assert.equal(upsertGoogleUser.mock.callCount(),1);
});
