'use client';

import Link from 'next/link';
import {useRef,useState} from 'react';
import styles from '../workspace.module.css';

type DeletionState='idle'|'submitting'|'deleted'|'verification_required'|'subscription_open'|'unavailable';

export function DeleteAccountForm({userId,email,verifyUrl}:{userId:string;email:string;verifyUrl:string}){
 const [confirmed,setConfirmed]=useState(false);
 const [state,setState]=useState<DeletionState>('idle');
 const [hostingCleanupPending,setHostingCleanupPending]=useState(false);
 const pending=useRef(false);

 async function removeAccount(){
  if(!confirmed||pending.current||state==='verification_required')return;
  pending.current=true;
  setState('submitting');
  try{
   const response=await fetch('/v1/me/account-deletion',{
    method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({userId,confirm:true}),
    cache:'no-store',redirect:'error',signal:AbortSignal.timeout(10000),
   });
   if(response.status===401||response.status===403){setState('verification_required');return;}
   if(response.status===409){setState('subscription_open');return;}
   if(!response.ok)throw new Error('Deletion failed');
   const result=await response.json();
   if(result.deleted!==true)throw new Error('Unexpected account deletion response');
   setHostingCleanupPending(result.hostingCleanupPending===true);
   setState('deleted');
  }catch{setState('unavailable');}
  finally{pending.current=false;}
 }

 if(state==='deleted')return <>
  <h2 role="status">EasyOpen 계정을 삭제했습니다</h2>
  <p>기기에 저장한 파일과 내 서버 연결은 계속 이용할 수 있습니다.</p>
  {hostingCleanupPending&&<p>배정받았던 Jellyfin 서버는 운영자가 정리합니다.</p>}
  <a className={styles.button} href="/workspace">내 계정으로 돌아가기</a>
 </>;

 const blocked=state==='submitting'||state==='verification_required'||state==='subscription_open';
 return <>
  <h2>삭제할 계정</h2>
  <p className={styles.accountEmail}><strong>{email}</strong></p>
  <form onSubmit={event=>{event.preventDefault();void removeAccount();}}>
   <label className={styles.confirmation}>
    <input type="checkbox" checked={confirmed} onChange={event=>setConfirmed(event.target.checked)} disabled={blocked} required/>
    이 EasyOpen 계정을 영구 삭제하는 데 동의합니다.
   </label>
   <div className={styles.actions}>
    <button className={`${styles.button} ${styles.destructive}`} type="submit" disabled={!confirmed||blocked}>
     {state==='submitting'?'삭제 중':'계정 영구 삭제'}
    </button>
    <Link className={`${styles.button} ${styles.secondary}`} href="/workspace">취소</Link>
   </div>
   {state==='verification_required'&&<p role="alert">계정 확인 시간이 지났거나 로그인한 계정이 바뀌었습니다. <a href={verifyUrl}>Google 계정을 다시 확인하세요.</a></p>}
   {state==='subscription_open'&&<p role="alert">종료되지 않은 구독이 있습니다. 구독을 해지한 뒤 이 페이지에서 다시 진행해 주세요.</p>}
   {state==='unavailable'&&<p role="alert">삭제 결과를 확인하지 못했습니다. 다시 시도해 주세요.</p>}
  </form>
 </>;
}
