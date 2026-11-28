/* CINÉMA poster cache — same-origin service worker for GitHub Pages.
   Cache-first posters with stale fallback if the network is temporarily unavailable. */
const CACHE_PREFIX='cinema-poster-cache-';
const CACHE_NAME=CACHE_PREFIX+'v2';
const META_CACHE_NAME='cinema-poster-meta-v2';
const MAX_POSTERS=2000;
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

async function savePosterMeta(metaCache,url,savedAt=Date.now(),lastUsed=Date.now()){
  try{
    await metaCache.put(metaKey(url),new Response(JSON.stringify({savedAt,lastUsed}),{
      headers:{'Content-Type':'application/json'}
    }));
    return true;
  }catch(e){return false}
}

async function trimPosterCache(cache,metaCache){
  const keys=await cache.keys();
  const excess=keys.length-MAX_POSTERS;
  if(excess<=0)return;
  // Evict least-recently-used images, not simply the oldest images ever added.
  const entries=await Promise.all(keys.map(async key=>{
    let meta=null;
    try{meta=await metaCache.match(metaKey(key.url)).then(r=>r?.json())}catch(e){}
    return{key,lastUsed:Number(meta?.lastUsed)||Number(meta?.savedAt)||0};
  }));
  entries.sort((a,b)=>a.lastUsed-b.lastUsed);
  await Promise.all(entries.slice(0,excess).map(async entry=>{
    await cache.delete(entry.key);
    await metaCache.delete(metaKey(entry.key.url));
  }));
}

async function cachedPoster(cache,metaCache,url){
  const response=await cache.match(url);
  if(!response)return null;
  let savedAt=0;
  try{
    const meta=await metaCache.match(metaKey(url));
    savedAt=Number((await meta?.json())?.savedAt)||0;
  }catch(e){}
  // Keep a verified image indefinitely. Backfill old metadata and record each
  // access so the cache can evict only the least recently used items if needed.
  if(!savedAt)savedAt=Date.now();
  await savePosterMeta(metaCache,url,savedAt,Date.now());
  return{response,fresh:true};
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
    if(cached?.fresh)return cached.response;

    try{
      // Avoid an HTTP-cache revalidation on a Cache Storage miss; Cache Storage
      // is the source of truth for poster bytes in this worker.
      const response=await fetch(request,{cache:'no-store'});
      const cacheable=response.type==='opaque'||
        (response.ok&&/^image\//i.test(response.headers.get('Content-Type')||''));
      if(cacheable){
        try{
          await cache.put(request.url,response.clone());
          await savePosterMeta(metaCache,request.url);
          await trimPosterCache(cache,metaCache);
        }catch(e){}
      }
      return response;
    }catch(error){
      // Prefer a previously saved image over a broken/empty poster during outages.
      if(cached?.response)return cached.response;
      throw error;
    }
  })();

  event.respondWith(task.catch(()=>Response.error()));
});
