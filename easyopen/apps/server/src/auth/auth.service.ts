import {Inject,Injectable} from '@nestjs/common';
import type {Request} from 'express';
import {AccountService} from '../accounts/account.service.js';
import {loadConfig} from './config.js';
import {SESSION_COOKIE,verifyToken} from './session.js';
@Injectable()
export class AuthService{
 readonly config=loadConfig();
 constructor(@Inject(AccountService) private readonly accounts:AccountService){}
 async browserSession(request:Request){
  const token=request.cookies?.[SESSION_COOKIE];if(typeof token!=='string')return null;
  const payload=await verifyToken(token,this.config.sessionSecret).catch(()=>null);
  if(typeof payload?.sub!=='string'||typeof payload.email!=='string')return null;
  const user=await this.accounts.findSessionUser(payload.sub);
  if(!user)return null;
  const age=typeof payload.iat==='number'?Math.floor(Date.now()/1000)-payload.iat:Infinity;
  return {session:{userId:user.id,email:user.email},deletionVerified:payload.verifyAccountDeletion===true&&age>=0&&age<600};
 }
 async session(request:Request){return (await this.browserSession(request))?.session??null;}
 async admin(request:Request){const session=await this.session(request);return session&&this.config.adminEmails.has(session.email.toLowerCase())?session:null;}
 sameOrigin(request:Request){return request.headers.origin===this.config.apiOrigin;}
}
