import type {CatalogApp} from './catalog';

export type MobileApp = CatalogApp;

export type MobilePage = 'home' | 'servers' | 'discover' | 'saved' | 'info';
export type MobilePlatform = 'android' | 'ios';
export type MobileLaunchMode = 'klecks' | 'jellyfin';

export function appsForPlatform(apps: MobileApp[], platform: MobilePlatform): MobileApp[] {
  return apps.filter(app => app.os.includes(platform));
}

export function publicMobileApps(apps: MobileApp[], platform: MobilePlatform = 'android'): MobileApp[] {
  return appsForPlatform(apps, platform)
    .filter(app => mobileLaunchMode(app, platform) !== null)
    .sort((left, right) => Number(mobileLaunchMode(left, platform) === 'jellyfin') -
      Number(mobileLaunchMode(right, platform) === 'jellyfin'));
}

export function refreshMobileAppPresentation(bundled: MobileApp[], remote: MobileApp[], platform: MobilePlatform): MobileApp[] {
  const published = new Map(publicMobileApps(remote, platform).map(app => [app.id, app]));
  return bundled.map(app => {
    if (mobileLaunchMode(app, platform) === 'klecks') return app;
    const update = published.get(app.id);
    return update ? {...app, name:update.name, summary:update.summary, category:update.category} : app;
  });
}

/** A mobile program is managed only after its EasyOpen connection is actually saved. */
export function managedMobileApps(apps: MobileApp[], hasJellyfinConnection: boolean, platform: MobilePlatform = 'android'): MobileApp[] {
  if (!hasJellyfinConnection) return [];
  return apps.filter(app => mobileLaunchMode(app, platform) === 'jellyfin');
}

export function mobileCategories(apps: MobileApp[], platform: MobilePlatform = 'android'): string[] {
  return ['전체', ...new Set(appsForPlatform(apps, platform).map(app => app.category))];
}

export function filterMobileApps(
  apps: MobileApp[],
  search: string,
  category: string,
  savedIds: string[],
  savedOnly = false,
  platform: MobilePlatform = 'android',
): MobileApp[] {
  const needle = search.trim().toLocaleLowerCase('ko');
  return appsForPlatform(apps, platform).filter(app =>
    (category === '전체' || app.category === category) &&
    (!savedOnly || savedIds.includes(app.id)) &&
    (!needle || [app.name, app.summary, app.category].join(' ').toLocaleLowerCase('ko').includes(needle))
  );
}

export function mobileLaunchMode(app: MobileApp, platform: MobilePlatform): MobileLaunchMode | null {
  if (!app.os.includes(platform)) return null;
  const method = app.install?.[platform]?.method;
  if (app.id === 'klecks' && app.sourceUrl === 'https://github.com/bitbof/klecks' &&
      method === 'bundled-open-source' && app.publication?.mobileLocal === true && !app.install[platform].storeUrl) {
    return 'klecks';
  }
  if (app.id === 'jellyfin' && method === 'easyopen-client' && app.publication?.mobile === true) {
    return 'jellyfin';
  }
  return null;
}

export function isSaved(savedIds: string[], appId: string): boolean {
  return savedIds.includes(appId);
}

export function toggleSaved(savedIds: string[], appId: string): string[] {
  return isSaved(savedIds, appId) ? savedIds.filter(id => id !== appId) : [...savedIds, appId];
}
