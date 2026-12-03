export const ACCOUNT_DELETION_PATH = '/workspace/delete-account';
const paths = new Set(['/admin', '/workspace/connect', '/workspace', '/workspace/programs', '/workspace/purchases', ACCOUNT_DELETION_PATH]);
export function authReturnPath(value: unknown): string | null {
  return typeof value === 'string' && paths.has(value) ? value : null;
}
