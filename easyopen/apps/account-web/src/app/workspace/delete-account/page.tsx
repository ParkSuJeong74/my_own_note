import Link from 'next/link';
import type {Metadata} from 'next';
import {accountDeletionStatus} from '@/lib/request-auth';
import {DeleteAccountForm} from './DeleteAccountForm';
import styles from '../workspace.module.css';

export const dynamic='force-dynamic';
export const metadata:Metadata={title:'계정 삭제 · EasyOpen'};
const verify='/v1/auth/google/start?returnTo=%2Fworkspace%2Fdelete-account';

export default async function DeleteAccountPage({searchParams}:{searchParams:Promise<{status?:string}>}){
 const [{session,deletionVerified},{status}]=await Promise.all([accountDeletionStatus(),searchParams]);
 const accountNotFound=status==='account-not-found';
 return <>
  <h1 className={styles.heading}>EasyOpen 계정 삭제</h1>
  <p className={styles.description}>계정이 삭제되면 EasyOpen 프로필, 기기 연결과 이용 권한이 사라집니다. 모든 기기에서 계정 연결이 해제됩니다.</p>
  <section className={styles.card}>
   <h2>삭제 전에 확인하세요</h2>
   <p>Google 계정, 기기에 저장한 그림과 파일, 직접 운영하는 Jellyfin 서버는 각 서비스나 기기에서 관리할 수 있습니다.</p>
   <p>EasyOpen에서 Jellyfin 서버를 배정받았다면 삭제 전에 필요한 미디어를 가져가세요. 계정을 삭제하면 이지오픈에서 서버를 열 수 없고, 호스팅 계정과 저장 데이터는 운영자가 정리합니다.</p>
   <a href="https://easy-open.mano.io.kr/legal/#app-privacy">개인정보처리방침</a>
  </section>
  <section className={styles.card}>
   {session&&deletionVerified&&!accountNotFound?<DeleteAccountForm key={session.userId} {...session} verifyUrl={verify}/>:<>
    <h2>삭제할 계정을 확인하세요</h2>
    {accountNotFound&&<p role="alert">이 Google 계정에 연결된 EasyOpen 계정을 찾을 수 없습니다.</p>}
    {session&&<p className={styles.accountEmail}>현재 로그인한 계정 <strong>{session.email}</strong></p>}
    <p>EasyOpen에 가입할 때 사용한 Google 계정을 선택하세요. 확인 후 10분 동안 삭제할 수 있습니다.</p>
    <div className={styles.actions}>
     <a className={styles.button} href={verify}>Google 계정 확인하고 계속</a>
     <Link className={`${styles.button} ${styles.secondary}`} href="/workspace">내 계정으로 돌아가기</Link>
    </div>
   </>}
  </section>
 </>;
}
