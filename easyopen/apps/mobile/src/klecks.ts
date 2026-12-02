const maxPngBytes = 8 * 1024 * 1024;
const maxPngCharacters = 4 * Math.ceil(maxPngBytes / 3);

export type KlecksMessage =
  | {type: 'ready' | 'load-error' | 'save-error' | 'saved' | 'exit-deferred'}
  | {type: 'exit'; changed: boolean}
  | {type: 'export'; data: string};

export type KlecksEditorProps = {
  exitCheck: number;
  onMessage: (message: KlecksMessage) => void;
  onSaving: (saving: boolean) => void;
};

export function readKlecksMessage(raw: unknown): KlecksMessage | null {
  let value = raw;
  if (typeof raw === 'string') {
    if (raw.length > maxPngCharacters + 64) return null;
    try {
      value = JSON.parse(raw);
    } catch {
      return null;
    }
  }
  if (!value || typeof value !== 'object' || !('type' in value)) return null;

  if (value.type === 'ready' || value.type === 'load-error' || value.type === 'save-error' ||
    value.type === 'saved' || value.type === 'exit-deferred') return {type: value.type};
  if (value.type === 'exit' && 'changed' in value && typeof value.changed === 'boolean') {
    return {type: 'exit', changed: value.changed};
  }
  if (value.type === 'export' && 'data' in value && typeof value.data === 'string') {
    const data = value.data;
    if (data.length < 60 || data.length > maxPngCharacters || data.length % 4 !== 0 ||
      !data.startsWith('iVBORw0KGgoAAAANSUhEUg')) return null;
    const unpadded = data.replace(/={1,2}$/, '');
    if (/[^A-Za-z0-9+/]/.test(unpadded) || Math.floor(unpadded.length * 3 / 4) > maxPngBytes) return null;
    return {type: 'export', data};
  }
  return null;
}

export function isAllowedKlecksNavigation(url: string, isTopFrame = true): boolean {
  return url === 'about:blank' || (isTopFrame === false && url === 'about:srcdoc');
}

export function isAllowedKlecksMessageSource(url: string, platform: string): boolean {
  // Android WebMessageListener reports the origin of the inline document as an opaque origin.
  return url === 'about:blank' || (platform === 'android' && url === 'null');
}

export function klecksPngName(now = new Date()): string {
  return `Klecks-${now.toISOString().replace(/[:.]/g, '-')}.png`;
}

export function isKlecksPickerCancellation(error: unknown): boolean {
  if (!error || typeof error !== 'object' || !('code' in error)) return false;
  return error.code === 'ERR_PICKER_CANCELLED' || error.code === 'ERR_FILE_PICKING_CANCELLED';
}
