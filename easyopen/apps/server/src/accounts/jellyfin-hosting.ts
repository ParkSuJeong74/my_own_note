const domain='jellyfin.mano.io.kr';

export function isJellyfinHostingSlug(value:unknown):value is string{
 return typeof value==='string'&&value===value.trim()&&/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(value);
}

export function jellyfinHostingUrl(slug:string):string{
 if(!isJellyfinHostingSlug(slug))throw new Error('Invalid Jellyfin hosting ID');
 return `https://${slug}.${domain}`;
}
