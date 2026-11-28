/* CINÉMA poster cache — same-origin service worker for GitHub Pages.
   Caches poster requests from the project's known image CDNs.
   Cache Storage is browser-managed and may be evicted when device storage is low. */
const CACHE_PREFIX='cinema-poster-cache-';
const CACHE_NAME=CACHE_PREFIX+'v1';
const MAX_POSTERS=1400;
const TRUSTED_HOSTS=new Set([
  'images.metahub.space',
  'm.media-amazon.com',
  'images-na.ssl-images-amazon.com',
  'image.tmdb.org',
  'static.tvmaze.com',
  'upload.wikimedia.org',
  'images.contentstack.io',
  'd32qys9a6wm9no.cloudfront.net'
]);

function trustedPosterUrl(value){
  try{
    const url=new URL(value);
    const host=url.hostname.toLowerCase();
    return url.protocol==='https:'&&!url.username&&!url.password&&!url.port&&!url.hash&&
      (TRUSTED_HOSTS.has(host)||host.endsWith('.mzstatic.com'));
  }catch(e){return false}
}

async function trimPosterCache(cache){
  const keys=await cache.keys();
  const excess=keys.length-MAX_POSTERS;
  if(excess>0)await Promise.all(keys.slice(0,excess).map(key=>cache.delete(key)));
}

self.addEventListener('install',event=>{
  event.waitUntil(self.skipWaiting());
});

self.addEventListener('activate',event=>{
  event.waitUntil((async()=>{
    const names=await caches.keys();
    await Promise.all(names.filter(name=>name.startsWith(CACHE_PREFIX)&&name!==CACHE_NAME).map(name=>caches.delete(name)));
    await self.clients.claim();
  })());
});

self.addEventListener('message',event=>{
  const data=event.data;
  if(!data||data.type!=='INVALIDATE_POSTER'||!trustedPosterUrl(data.url))return;
  event.waitUntil(caches.open(CACHE_NAME).then(cache=>cache.delete(data.url)).catch(()=>false));
});

self.addEventListener('fetch',event=>{
  const request=event.request;
  if(request.method!=='GET'||request.destination!=='image'||!trustedPosterUrl(request.url))return;

  const task=(async()=>{
    const cache=await caches.open(CACHE_NAME);
    const cached=await cache.match(request.url);
    if(cached)return cached;

    const response=await fetch(request);
    // Cross-origin image CDNs without CORS return opaque responses. They can still
    // be cached and served as images; the page invalidates any opaque response that fails.
    const cacheable=response.type==='opaque'||
      (response.ok&&/^image\//i.test(response.headers.get('Content-Type')||''));
    if(cacheable){
      try{
        await cache.put(request.url,response.clone());
        await trimPosterCache(cache);
      }catch(e){}
    }
    return response;
  })();

  event.respondWith(task.catch(async()=>{
    try{
      const cache=await caches.open(CACHE_NAME);
      return await cache.match(request.url)||Response.error();
    }catch(e){return Response.error()}
  }));
});
