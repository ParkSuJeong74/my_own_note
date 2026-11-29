'use client';

import { useRef, useState } from 'react';
import styles from './admin.module.css';

export function JellyfinPlusGrant({ userId, email }: { userId: string; email: string }) {
  const pending = useRef(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');

  async function update(active: boolean) {
    if (pending.current) return;
    if (!window.confirm(`${email} 계정의 Jellyfin Plus 수동 권한을 ${active ? '부여' : '회수'}할까요?`)) return;
    pending.current = true;
    setBusy(true);
    setMessage('저장 중입니다.');
    try {
      const response = await fetch(`/v1/admin/users/${encodeURIComponent(userId)}/entitlements/commercial:jellyfin-plus`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'same-origin',
        body: JSON.stringify({ active }),
      });
      if (!response.ok) throw new Error('Entitlement update rejected');
      setMessage(active ? '만료일 없이 수동 권한을 부여했습니다.' : '관리자가 부여한 권한을 회수했습니다.');
    } catch {
      setMessage('변경을 확인하지 못했습니다. 관리자 로그인과 서버 상태를 확인해 주세요.');
    } finally {
      pending.current = false;
      setBusy(false);
    }
  }

  return <div>
    <button className={styles.button} type="button" disabled={busy} aria-label={`${email} Jellyfin Plus 권한 부여`} onClick={() => void update(true)}>부여</button>{' '}
    <button className={`${styles.button} ${styles.secondary}`} type="button" disabled={busy} aria-label={`${email} Jellyfin Plus 권한 회수`} onClick={() => void update(false)}>회수</button>
    <p role="status">{message}</p>
  </div>;
}
