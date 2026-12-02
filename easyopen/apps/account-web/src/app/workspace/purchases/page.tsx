import {currentSession} from '@/lib/request-auth';
import {hasJellyfinHosting,listEntitlements} from '@/lib/repository';
import {activeEntitlements} from '@/lib/entitlements';
import styles from '../workspace.module.css';
export const dynamic = 'force-dynamic';
const labels: Record<string, string> = {'commercial:jellyfin-plus': 'Jellyfin 폴더 점검 파일럿','commercial:cosyvoice-studio': 'CosyVoice Studio'};
export default async function PurchasesPage() {
  const session = await currentSession();
  if (!session) return <><h1 className={styles.heading}>이용 권한</h1><section className={styles.card}><h2>EasyOpen 계정으로 로그인하세요.</h2><a className={styles.button} href="/v1/auth/google/start?returnTo=%2Fworkspace%2Fpurchases">Google로 로그인</a></section></>;
  let keys: string[];
  const hosting=hasJellyfinHosting().catch(()=>false);
  try {keys = activeEntitlements(await listEntitlements(session.userId));}
  catch {return <><h1 className={styles.heading}>이용 권한</h1><p className={styles.error} role="alert">이용 권한을 조회하지 못했어요. 잠시 후 다시 확인해 주세요.</p><a className={styles.button} href="/workspace/purchases">다시 확인</a></>;}
  const assigned=await hosting;
  return <><h1 className={styles.heading}>이용 권한</h1><p className={styles.description}>{session.email} 계정에 등록된 현재 권한입니다.</p><section className={styles.card}><h2>{keys.length||assigned ? '이용 가능한 서비스' : '등록된 유료 이용 권한이 없어요.'}</h2><ul className={styles.list}>{assigned&&<li>Jellyfin 호스팅 · EasyOpen의 Jellyfin 화면에서 내 서버를 열 수 있어요.</li>}{keys.map(key=><li key={key}>{labels[key]??key}</li>)}</ul><p>관리자가 부여한 이용 권한이 표시됩니다.</p></section></>;
}
