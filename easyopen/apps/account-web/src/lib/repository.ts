import {backendRequest} from './backend';
export async function listUsers(){return (await backendRequest('/v1/admin/users')).users;}
export type HostingAssignment={userId:string;slug:string;active:boolean};
export type HostingCleanup={slug:string;revokedAt:string|null};
export async function listJellyfinHostingAssignments(){
 return (await backendRequest('/v1/admin/jellyfin-hosting')).assignments as HostingAssignment[];
}
export async function listJellyfinHostingCleanup(){
 const {servers}=await backendRequest('/v1/admin/jellyfin-hosting/cleanup');
 return servers as HostingCleanup[];
}
export async function hasJellyfinHosting(){
 const {url}=await backendRequest('/v1/me/jellyfin-hosting');
 return typeof url==='string';
}
export async function listEntitlements(_userId:string){
 const result=await backendRequest('/v1/me/entitlements');
 return (result.entitlements as string[]).map(key=>({key,startsAt:new Date(0),endsAt:null,revokedAt:null}));
}
