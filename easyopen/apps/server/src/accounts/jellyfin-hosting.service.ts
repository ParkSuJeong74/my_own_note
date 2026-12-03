import {Inject,Injectable} from '@nestjs/common';
import {DataSource,IsNull,QueryFailedError} from 'typeorm';
import {AuditEntity,JellyfinHostingEntity,UserEntity} from '../database/entities.js';
import {isJellyfinHostingSlug,jellyfinHostingUrl} from './jellyfin-hosting.js';

@Injectable()
export class JellyfinHostingService{
 constructor(@Inject(DataSource) private readonly source:DataSource){}

 async urlFor(userId:string){
  const assignment=await this.source.getRepository(JellyfinHostingEntity).findOneBy({user_id:userId,revoked_at:IsNull()});
  return assignment?jellyfinHostingUrl(assignment.slug):null;
 }

 async listRecentAssignments(){
  return this.source.query<{userId:string;slug:string;active:boolean}[]>(`
   SELECT hosting.user_id AS "userId", hosting.slug, hosting.revoked_at IS NULL AS active
   FROM (SELECT id FROM easyopen_users ORDER BY created_at DESC LIMIT 200) users
   JOIN easyopen_jellyfin_hosting hosting ON hosting.user_id=users.id
  `);
 }

 async listPendingCleanup(){
  const rows=await this.source.getRepository(JellyfinHostingEntity).find({
   where:{user_id:IsNull(),cleanup_completed_at:IsNull()},select:{slug:true,revoked_at:true},
   order:{revoked_at:'ASC',slug:'ASC'},take:200,
  });
  return rows.map(row=>({slug:row.slug,revokedAt:row.revoked_at}));
 }

 async completeCleanup(actorUserId:string,slug:string){
  return this.source.transaction(async manager=>{
   const hosting=manager.getRepository(JellyfinHostingEntity);
   const orphaned={slug,user_id:IsNull()};
   const result=await hosting.update({...orphaned,cleanup_completed_at:IsNull()},{cleanup_completed_at:new Date()});
   if(!result.affected)return hosting.existsBy(orphaned);
   await manager.getRepository(AuditEntity).save({actor_user_id:actorUserId,action:'jellyfin_hosting.cleanup',
    target_type:'jellyfin_hosting_cleanup',target_id:slug,metadata:{}});
   return true;
  });
 }

 async setAssignment(actorUserId:string,userId:string,slug:string|null):Promise<'ok'|'conflict'|'not_found'>{
  if(slug!==null&&!isJellyfinHostingSlug(slug))throw new Error('Invalid Jellyfin hosting ID');
  try{
   return await this.source.transaction(async manager=>{
    if(!await manager.getRepository(UserEntity).existsBy({id:userId}))return 'not_found';
    const assignments=manager.getRepository(JellyfinHostingEntity);
    if(slug===null){
     const update=await assignments.update({user_id:userId,revoked_at:IsNull()},{revoked_at:new Date()});
     if(!update.affected)return 'ok';
    }else{
     const changed=await manager.query<{slug:string}[]>(`
      INSERT INTO easyopen_jellyfin_hosting (slug,user_id) VALUES ($1,$2)
      ON CONFLICT (user_id) DO UPDATE SET revoked_at=NULL
      WHERE easyopen_jellyfin_hosting.slug=EXCLUDED.slug AND easyopen_jellyfin_hosting.revoked_at IS NOT NULL
      RETURNING slug
     `,[slug,userId]);
     if(!changed.length){
      const existing=await assignments.findOneBy({user_id:userId});
      return existing?.slug===slug&&existing.revoked_at===null?'ok':'conflict';
     }
    }
    await manager.getRepository(AuditEntity).save({actor_user_id:actorUserId,
     action:slug===null?'jellyfin_hosting.revoke':'jellyfin_hosting.assign',
     target_type:'jellyfin_hosting',target_id:userId,metadata:{}});
    return 'ok';
   });
  }catch(error){
   const constraint=error instanceof QueryFailedError?(error.driverError as {constraint?:string}).constraint:undefined;
   if(constraint==='easyopen_jellyfin_hosting_pkey')return 'conflict';
   if(constraint==='easyopen_jellyfin_hosting_user_id_fkey')return 'not_found';
   throw error;
  }
 }
}
