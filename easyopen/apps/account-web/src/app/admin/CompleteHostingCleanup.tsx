'use client';

import {useState} from 'react';
import styles from './admin.module.css';

export function CompleteHostingCleanup({slug}:{slug:string}){
 const [state,setState]=useState<'ready'|'saving'|'complete'|'error'>('ready');

 async function recordCompletion(){
  if(!window.confirm(`${slug} 서버의 계정·세션과 저장 데이터 정리를 마쳤나요?`))return;
  setState('saving');
  try{
   const response=await fetch(`/v1/admin/jellyfin-hosting/cleanup/${encodeURIComponent(slug)}`,{method:'PUT',redirect:'error'});
   if(!response.ok)throw new Error('Failed to record cleanup');
   setState('complete');
  }catch{setState('error');}
 }

 if(state==='complete')return <span role="status">정리 완료</span>;
 return <>
  <button className={`${styles.button} ${styles.secondary}`} type="button" disabled={state==='saving'} onClick={()=>void recordCompletion()}>
   {state==='saving'?'기록 중':'정리 완료 기록'}
  </button>
  {state==='error'&&<p role="alert">완료를 기록하지 못했습니다. 다시 시도해 주세요.</p>}
 </>;
}
