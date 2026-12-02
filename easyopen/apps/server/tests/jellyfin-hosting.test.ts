import assert from 'node:assert/strict';
import test from 'node:test';
import {isJellyfinHostingSlug,jellyfinHostingUrl} from '../src/accounts/jellyfin-hosting.ts';

test('a hosted server gets a single HTTPS hostname under the EasyOpen hosting domain',()=>{
 for(const slug of ['a','0','tenant-42','a'.repeat(63)]){
  assert.equal(isJellyfinHostingSlug(slug),true);
  assert.equal(jellyfinHostingUrl(slug),`https://${slug}.jellyfin.mano.io.kr`);
 }
 for(const slug of [null,'','-a','a-','two.labels','tenant\n','Uppercase','https://x.test','x@host','a'.repeat(64)]){
  assert.equal(isJellyfinHostingSlug(slug),false);
  if(typeof slug==='string')assert.throws(()=>jellyfinHostingUrl(slug));
 }
});
