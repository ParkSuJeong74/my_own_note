import {Body,Controller,Get,Inject,Param,Put,Req,Res} from '@nestjs/common';
import type {Request,Response} from 'express';
import {AuthService} from '../auth/auth.service.js';
import {validDeviceToken} from '../auth/device-auth.js';
import {deviceSession} from '../device/device-repository.js';
import {JellyfinHostingService} from './jellyfin-hosting.service.js';
import {isJellyfinHostingSlug} from './jellyfin-hosting.js';

@Controller('v1')
export class JellyfinHostingController{
 constructor(@Inject(AuthService) private readonly auth:AuthService,@Inject(JellyfinHostingService) private readonly hosting:JellyfinHostingService){}

 @Get('auth/device/jellyfin-hosting') async device(@Req() request:Request,@Res() response:Response){
  response.set('Cache-Control','no-store');
  const token=request.headers.authorization?.match(/^Bearer (\S+)$/)?.[1];
  if(!validDeviceToken(token))return response.status(401).json({error:'unauthorized'});
  try{
   const session=await deviceSession(token);
   if(!session)return response.status(401).json({error:'unauthorized'});
   return response.json({url:await this.hosting.urlFor(session.userId)});
  }catch{return response.status(503).json({error:'hosting_unavailable'});}
 }

 @Get('me/jellyfin-hosting') async mine(@Req() request:Request,@Res() response:Response){
  response.set('Cache-Control','no-store');
  try{
   const session=await this.auth.session(request);
   if(!session)return response.status(401).json({error:'unauthorized'});
   return response.json({url:await this.hosting.urlFor(session.userId)});
  }catch{return response.status(503).json({error:'hosting_unavailable'});}
 }

 @Get('admin/jellyfin-hosting') async assignments(@Req() request:Request,@Res() response:Response){
  response.set('Cache-Control','no-store');
  if(!await this.auth.admin(request))return response.status(403).json({error:'forbidden'});
  try{return response.json({assignments:await this.hosting.listRecentAssignments()});}
  catch{return response.status(503).json({error:'hosting_unavailable'});}
 }

 @Get('admin/jellyfin-hosting/cleanup') async pendingCleanup(@Req() request:Request,@Res() response:Response){
  if(!await this.auth.admin(request))return response.status(403).json({error:'forbidden'});
  return response.json({servers:await this.hosting.listPendingCleanup()});
 }

 @Put('admin/jellyfin-hosting/cleanup/:slug') async completeCleanup(@Req() request:Request,@Res() response:Response,@Param('slug') slug:string){
  if(!this.auth.sameOrigin(request))return response.status(403).json({error:'invalid_origin'});
  const admin=await this.auth.admin(request);
  if(!admin)return response.status(403).json({error:'forbidden'});
  if(!isJellyfinHostingSlug(slug))return response.status(400).json({error:'invalid_server_id'});
  if(!await this.hosting.completeCleanup(admin.userId,slug))return response.status(404).json({error:'server_not_found'});
  return response.json({ok:true});
 }

 @Put('admin/users/:id/jellyfin-hosting') async assign(@Req() request:Request,@Res() response:Response,@Param('id') id:string,@Body() body:unknown){
  const admin=await this.auth.admin(request);
  if(!admin)return response.status(403).json({error:'forbidden'});
  if(!this.auth.sameOrigin(request))return response.status(403).json({error:'invalid_origin'});
  const slug=(body as {slug?:unknown}|null)?.slug;
  if(!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)||
     (slug!==null&&!isJellyfinHostingSlug(slug)))return response.status(400).json({error:'invalid_assignment'});
  try{
   const result=await this.hosting.setAssignment(admin.userId,id,slug);
   if(result==='conflict')return response.status(409).json({error:'assignment_conflict'});
   if(result==='not_found')return response.status(404).json({error:'user_not_found'});
   return response.json({ok:true});
  }catch{return response.status(503).json({error:'hosting_unavailable'});}
 }
}
