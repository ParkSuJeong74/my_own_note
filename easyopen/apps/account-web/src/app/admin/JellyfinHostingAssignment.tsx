'use client';

import {useRef,useState} from 'react';
import type {HostingAssignment} from '@/lib/repository';
import styles from './admin.module.css';

export function JellyfinHostingAssignment({userId,initial}:{userId:string;initial:HostingAssignment|undefined}){
  const pending=useRef(false);
  const [assigned,setAssigned]=useState(initial);
  const [slug,setSlug]=useState(initial?.slug??'');
  const [busy,setBusy]=useState(false);
  const [message,setMessage]=useState('');

  async function update(next:string|null){
    if(pending.current)return;
    if(next===null&&!window.confirm('이 회원의 이지오픈 호스팅 배정을 해제할까요?'))return;
    pending.current=true;
    setBusy(true);setMessage('저장 중입니다.');
    try{
      const response=await fetch(`/v1/admin/users/${encodeURIComponent(userId)}/jellyfin-hosting`,{
        method:'PUT',headers:{'Content-Type':'application/json'},body:JSON.stringify({slug:next}),
      });
      if(response.status===409){setMessage('서버 ID가 이미 배정되어 있거나 이 회원의 기존 배정과 달라요.');return;}
      if(response.status===400){setMessage('서버 ID에 영문 소문자, 숫자와 하이픈을 사용해 주세요.');return;}
      if(!response.ok)throw new Error('Failed to save hosting assignment');
      if(next!==null)setAssigned({userId,slug:next,active:true});
      else setAssigned(value=>value&&{...value,active:false});
      setMessage(next===null?'이지오픈의 서버 배정을 해제했어요. Jellyfin 계정 회수는 서버에서 진행하세요.':'서버를 배정했어요.');
    }catch{setMessage('서버 배정을 저장하지 못했어요. 다시 시도해 주세요.');}
    finally{pending.current=false;setBusy(false);}
  }

  return <form onSubmit={event=>{event.preventDefault();void update(assigned?.slug??slug.trim());}}>
    <label>
      서버 ID
      <input className={styles.serverId} value={assigned?.slug??slug} onChange={event=>setSlug(event.target.value)}
        autoCapitalize="none" autoCorrect="off" maxLength={63} required readOnly={Boolean(assigned)} disabled={busy}/>
    </label>
    {assigned?.active
      ? <button className={`${styles.button} ${styles.secondary}`} type="button" disabled={busy} onClick={()=>void update(null)}>배정 해제</button>
      : <button className={styles.button} type="submit" disabled={busy}>{assigned?'다시 배정':'배정'}</button>}
    {message&&<p role="status">{message}</p>}
  </form>;
}
