'use client';
import {useTransition} from 'react';
import {useRouter} from 'next/navigation';

export function useServerRetry(reset:()=>void){
 const router=useRouter();
 const [pending,startTransition]=useTransition();
 const retry=()=>startTransition(()=>{
  // Reset alone reuses the rejected Server Component payload.
  router.refresh();
  reset();
 });
 return {pending,retry};
}
