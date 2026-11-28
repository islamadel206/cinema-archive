/* CINÉMA poster cache — same-origin service worker for GitHub Pages.
   Cache-first posters with stale fallback if the network is temporarily unavailable. */
const CACHE_PREFIX='cinema-poster-cache-';
const CACHE_NAME=CACHE_PREFIX+'v3';
const META_CACHE_NAME='cinema-poster-meta-v3';
const MAX_POSTERS=2000;
const TRIM_TARGET_POSTERS=1850;
const META_TOUCH_INTERVAL=6*60*60*1000;
const metaTouchTimes=new Map();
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

function trustedSourceUrl(value){
  try{
    const url=new URL(value);
    const host=url.hostname.toLowerCase();
    return url.protocol==='https:'&&!url.username&&!url.password&&!url.port&&!url.hash&&
      (TRUSTED_HOSTS.has(host)||host.endsWith('.mzstatic.com'));
  }catch(e){return false}
}

function trustedPosterUrl(value){
  try{
    const url=new URL(value);
    const host=url.hostname.toLowerCase();
    if(host.endsWith('.workers.dev')){
      const source=url.searchParams.get('url');
      const size=url.searchParams.get('size');
      return url.protocol==='https:'&&!url.username&&!url.password&&!url.port&&!url.hash&&
        url.pathname==='/image'&&['card','retina'].includes(size)&&trustedSourceUrl(source);
    }
    return trustedSourceUrl(value);
  }catch(e){return false}
}

function metaKey(url){
  return new URL('__poster_cache_meta__?url='+encodeURIComponent(url),self.registration.scope).href;
}

function cacheablePosterResponse(response){
  return !!response&&response.ok&&response.type!=='opaque'&&
    /^image\//i.test(response.headers.get('Content-Type')||'');
}

async function savePosterMeta(metaCache,url,savedAt=Date.now(),lastUsed=Date.now()){
  metaTouchTimes.set(url,lastUsed);
  if(metaTouchTimes.size>MAX_POSTERS*2){
    const cutoff=Date.now()-META_TOUCH_INTERVAL*2;
    for(const [key,touched] of metaTouchTimes)if(touched<cutoff)metaTouchTimes.delete(key);
    if(metaTouchTimes.size>MAX_POSTERS*2)metaTouchTimes.delete(metaTouchTimes.keys().next().value);
  }
  try{
    await metaCache.put(metaKey(url),new Response(JSON.stringify({savedAt,lastUsed}),{
      headers:{'Content-Type':'application/json'}
    }));
    return true;
  }catch(e){return false}
}

async function trimPosterCache(cache,metaCache){
  const keys=await cache.keys();
  // Hysteresis avoids rescanning the full cache for every single image after the cap is hit.
  if(keys.length<=MAX_POSTERS)return;
  const excess=keys.length-TRIM_TARGET_POSTERS;
  if(excess<=0)return;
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
  const now=Date.now(),lastTouch=metaTouchTimes.get(url)||0;
  let maintenance=Promise.resolve();
  // Avoid a Cache Storage metadata read/write on every poster hit. One LRU touch
  // per URL per six hours is sufficient for the 2,000-item bounded cache.
  if(now-lastTouch>=META_TOUCH_INTERVAL){
    metaTouchTimes.set(url,now);
    maintenance=(async()=>{
      let savedAt=now;
      try{
        const meta=await metaCache.match(metaKey(url));
        savedAt=Number((await meta?.json())?.savedAt)||now;
      }catch(e){}
      await savePosterMeta(metaCache,url,savedAt,now);
    })().catch(()=>{});
  }
  return{response,maintenance,fresh:true};
}

async function cacheLoadedPoster(url){
  if(!trustedPosterUrl(url))return false;
  const cache=await caches.open(CACHE_NAME);
  const metaCache=await caches.open(META_CACHE_NAME);
  const existing=await cache.match(url);
  if(existing){
    await savePosterMeta(metaCache,url);
    return true;
  }
  // This message path covers the first page view, when an image may load before
  // the new Service Worker has taken control of the page.
  const workerImage=new URL(url).hostname.toLowerCase().endsWith('.workers.dev');
  const response=await fetch(url,{mode:workerImage?'cors':'no-cors',credentials:'omit',cache:'force-cache'});
  // Opaque no-cors responses have inflated storage estimates and cannot be
  // inspected for status or MIME type. Only confirmed image bodies are stored.
  if(!cacheablePosterResponse(response))return false;
  await cache.put(url,response.clone());
  await savePosterMeta(metaCache,url);
  await trimPosterCache(cache,metaCache);
  return true;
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
  if(!data||!trustedPosterUrl(data.url))return;
  if(data.type==='INVALIDATE_POSTER'){
    event.waitUntil((async()=>{
      const cache=await caches.open(CACHE_NAME);
      const metaCache=await caches.open(META_CACHE_NAME);
      await cache.delete(data.url);
      await metaCache.delete(metaKey(data.url));
    })().catch(()=>false));
    return;
  }
  if(data.type==='CACHE_POSTER'){
    event.waitUntil(cacheLoadedPoster(data.url).catch(()=>false));
  }
});

self.addEventListener('fetch',event=>{
  const request=event.request;
  if(request.method!=='GET'||request.destination!=='image'||!trustedPosterUrl(request.url))return;

  let maintenance=Promise.resolve();
  const task=(async()=>{
    const cache=await caches.open(CACHE_NAME);
    const metaCache=await caches.open(META_CACHE_NAME);
    const cached=await cachedPoster(cache,metaCache,request.url);
    if(cached?.fresh){
      maintenance=cached.maintenance||maintenance;
      return cached.response;
    }

    try{
      const response=await fetch(request,{cache:'no-store'});
      if(cacheablePosterResponse(response)){
        maintenance=(async()=>{
          try{
            await cache.put(request.url,response.clone());
            await savePosterMeta(metaCache,request.url);
            await trimPosterCache(cache,metaCache);
          }catch(e){}
        })();
      }
      return response;
    }catch(error){
      if(cached?.response)return cached.response;
      throw error;
    }
  })();

  event.respondWith(task.catch(()=>Response.error()));
  event.waitUntil(task.then(()=>maintenance).catch(()=>{}));
});
