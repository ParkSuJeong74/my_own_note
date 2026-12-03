export type AccountState={status:'signed-out'|'pending'|'connected'|'error';email:string|null;entitlements:string[];userCode:string|null;message:string};
export const ACCOUNT_DELETION_URL:string;
export type HostedJellyfinResult={status:'ready';origin:string}|{status:'signed-out'|'unassigned'|'unavailable';message:string};
export function hostedJellyfinOrigin(value:unknown):string|null;
export function isHostedJellyfinNavigation(origin:string,target:string):boolean;
export type AccountStorage={ready():Promise<void>;get():Promise<string|null>;set(token:string):Promise<void>;clear():Promise<void>};
export class AccountClient{
  constructor(storage:AccountStorage,platform:'desktop'|'android'|'ios',fetcher?:typeof fetch);
  snapshot():AccountState;
  begin():Promise<AccountState>;
  check():Promise<AccountState>;
  hostedJellyfin():Promise<HostedJellyfinResult>;
  logout():Promise<AccountState>;
}
