'use client';
import {useServerRetry} from '@/lib/use-server-retry';
export default function AdminError({reset}:{reset:()=>void}){
 const {pending,retry}=useServerRetry(reset);
 return <main role="alert"><h1>관리자 정보를 불러오지 못했습니다.</h1><p>서버 연결 상태를 확인한 뒤 다시 시도해 주세요.</p><button onClick={retry} disabled={pending} aria-busy={pending}>다시 시도</button></main>;
}
