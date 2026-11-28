/* CINÉMA poster cache — same-origin service worker for GitHub Pages.
   Caches poster responses from known image CDNs, with an age and size limit.
   Cache Storage is browser-managed and may be evicted when device storage is low. */
const CACHE_PREFIX='cinema-poster-cache-';
const CACHE_NAME=CACHE_PREFIX+'v2';
const META_CACHE_NAME='cinema-poster-meta-v2';
const MAX_POSTERS=1200;
const CACHE_TTL=180*24*60*60*1000;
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

function metaKey(url){
  return new URL('__poster_cache_meta__?url='+encodeURIComponent(url),self.registration.scope).href;
}

async function trimPosterCache(cache,metaCache){
  const keys=await cache.keys();
  const excess=keys.length-MAX_POSTERS;
  if(excess>0){
    await Promise.all(keys.slice(0,excess).map(async key=>{
      await cache.delete(key);
      await metaCache.delete(metaKey(key.url));
    }));
  }
}

async function cachedPoster(cache,metaCache,url){
  const response=await cache.match(url);
  if(!response)return null;
  let savedAt=0;
  try{
    const meta=await metaCache.match(metaKey(url));
    savedAt=Number((await meta?.json())?.savedAt)||0;
  }catch(e){}
  const age=Date.now()-savedAt;
  if(savedAt>0&&age>=0&&age<CACHE_TTL)return response;
  await cache.delete(url);
  await metaCache.delete(metaKey(url));
  return null;
}

self.addEventListener('install',event=>{
  event.waitUntil(self.skipWaiting());
});

self.addEventListener('activate',event=>{
  event.waitUntil((async()=>{
    const names=await caches.keys();
    await Promise.all(names.filter(name=>name.startsWith(CACHE_PREFIX)&&name!==CACHE_NAME).map(name=>caches.delete(name)));
    await Promise.all(names.filter(name=>name.startsWith('cinema-poster-meta-')&&name!==META_CACHE_NAME).map(name=>caches.delete(name)));
    await self.clients.claim();
  })());
});

self.addEventListener('message',event=>{
  const data=event.data;
  if(!data||data.type!=='INVALIDATE_POSTER'||!trustedPosterUrl(data.url))return;
  event.waitUntil((async()=>{
    const cache=await caches.open(CACHE_NAME);
    const metaCache=await caches.open(META_CACHE_NAME);
    await cache.delete(data.url);
    await metaCache.delete(metaKey(data.url));
  })().catch(()=>false));
});

self.addEventListener('fetch',event=>{
  const request=event.request;
  if(request.method!=='GET'||request.destination!=='image'||!trustedPosterUrl(request.url))return;

  const task=(async()=>{
    const cache=await caches.open(CACHE_NAME);
    const metaCache=await caches.open(META_CACHE_NAME);
    const cached=await cachedPoster(cache,metaCache,request.url);
    if(cached)return cached;

    const response=await fetch(request);
    // Cross-origin image CDNs without CORS return opaque responses. They can still
    // be cached and served as images; the page invalidates any opaque response that fails.
    const cacheable=response.type==='opaque'||
      (response.ok&&/^image\//i.test(response.headers.get('Content-Type')||''));
    if(cacheable){
      try{
        await cache.put(request.url,response.clone());
        await metaCache.put(metaKey(request.url),new Response(JSON.stringify({savedAt:Date.now()}),{
          headers:{'Content-Type':'application/json'}
        }));
        await trimPosterCache(cache,metaCache);
      }catch(e){}
    }
    return response;
  })();

  event.respondWith(task.catch(async()=>{
    try{
      const cache=await caches.open(CACHE_NAME);
      const metaCache=await caches.open(META_CACHE_NAME);
      return await cachedPoster(cache,metaCache,request.url)||Response.error();
    }catch(e){return Response.error()}
  }));
});
