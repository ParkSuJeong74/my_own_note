import type { MediaFolderResult } from '../electron/jellyfin-plus';

export type JellyfinPlusPanelProps = {
  scan: () => Promise<MediaFolderResult>;
  onAccountSettings: () => void;
};

export default function JellyfinPlusPanel(_props: JellyfinPlusPanelProps) {
  return null;
}
