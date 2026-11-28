/* CINÉMA — منطق الصفحة. يعتمد على المتغيرات المعرّفة في data.js. */
const ALL=[...SERIES,...MOVIES,...NETFLIX_SERIES,...NETFLIX_MOVIES];
const $=s=>document.querySelector(s);
const legacyKey=r=>`${r.kind}-${r.year}-${r.rank}`;
const stableSlug=value=>String(value||'').normalize('NFKD').toLowerCase()
  .replace(/[\u0300-\u036f]/g,'').replace(/[^\p{L}\p{N}]+/gu,'-').replace(/^-+|-+$/g,'')||'untitled';
const makeUid=r=>`ca-${r.collectionKey|| (r.netflix?'netflix':'archive')}-${r.kind}-${r.year}-${stableSlug(r.slugTitle||r.title)}${r.collectionKey==='popularity'?'-community':''}`;
for(const r of ALL)r.uid=makeUid(r);
const KEY=r=>r.uid||makeUid(r);
const BYKEY=new Map(ALL.map(r=>[KEY(r),r]));
for(const record of POPULARITY_RECORDS){record.uid=makeUid(record);BYKEY.set(record.uid,record)}
const LEGACY_TO_STABLE=new Map(ALL.map(r=>[legacyKey(r),KEY(r)]));
const FAV_KEY='cinema-archive-favorites-v1';
function readFavorites(){
  try{
    const v=JSON.parse(localStorage.getItem(FAV_KEY)||'[]');
    if(!Array.isArray(v))return new Set();
    const migrated=[...new Set(v.map(k=>BYKEY.has(k)?k:LEGACY_TO_STABLE.get(k)).filter(Boolean))];
    if(JSON.stringify(v)!==JSON.stringify(migrated))localStorage.setItem(FAV_KEY,JSON.stringify(migrated));
    return new Set(migrated);
  }catch(e){return new Set()}
}
let favorites=readFavorites(),favMode=false;
const esc=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const sleep=ms=>new Promise(r=>setTimeout(r,ms));

// Cache actual poster responses on this browser (not only their URLs in localStorage).
(function registerPosterCache(){
  if(!('serviceWorker' in navigator)||location.protocol!=='https:')return;
  // Resolve from the page URL, not document.currentScript, so registration also
  // works when this script is cached, wrapped or loaded by a different entry point.
  const projectRoot=new URL('./',document.baseURI);
  const workerUrl=new URL('service-worker.js',projectRoot);
  navigator.serviceWorker.register(workerUrl.href,{
    scope:projectRoot.pathname,
    updateViaCache:'none'
  }).catch(()=>{});
})();
const posterCacheMessageSent=new Set();
function cachePosterAfterLoad(url){
  if(!('serviceWorker' in navigator)||navigator.serviceWorker.controller||!safeImageUrl(url)||posterCacheMessageSent.has(url))return;
  posterCacheMessageSent.add(url);
  if(posterCacheMessageSent.size>2500)posterCacheMessageSent.clear();
  navigator.serviceWorker.ready.then(reg=>{
    const worker=navigator.serviceWorker.controller||reg.active;
    worker?.postMessage({type:'CACHE_POSTER',url});
  }).catch(()=>{});
}
// Cover every poster surface (cards, similar titles and the synopsis dialog),
// including the first page view before the Service Worker controls the tab.
document.addEventListener('load',event=>{
  const img=event.target;
  if(img?.tagName!=='IMG')return;
  const url=img.currentSrc||img.getAttribute('src')||'';
  if(isImageWorkerUrl(url))cachePosterAfterLoad(url);
},true);

// Wait for the service worker to control this page before assigning poster URLs.
const posterCacheControlReady=(()=>{
  if(!('serviceWorker' in navigator)||location.protocol!=='https:')return Promise.resolve(false);
  if(navigator.serviceWorker.controller)return Promise.resolve(true);
  return new Promise(resolve=>{
    let done=false,timer=0;
    const finish=controlled=>{
      if(done)return;
      done=true;
      clearTimeout(timer);
      navigator.serviceWorker.removeEventListener('controllerchange',onChange);
      resolve(!!controlled||!!navigator.serviceWorker.controller);
    };
    const onChange=()=>finish(true);
    navigator.serviceWorker.addEventListener('controllerchange',onChange,{once:true});
    timer=setTimeout(()=>finish(false),2500);
    navigator.serviceWorker.ready.then(()=>{if(navigator.serviceWorker.controller)finish(true)}).catch(()=>finish(false));
  });
})();

// Ask the browser to keep this site's poster cache across storage pressure when supported.
(function requestPersistentPosterStorage(){
  try{if(location.protocol==='https:'&&navigator.storage?.persist)navigator.storage.persist().catch(()=>false)}catch(e){}
})();

/* ================= state ================= */
let media='series',year='all',query='',genres=new Set(),sortMode='votes',sortDir='desc',viewMode='grid',limit=180;
let popularityMedia='movie',popularityCategory='all',archiveReturnState=null;
const archiveNoteMarkup=$('.archive-data-note')?.innerHTML||'';
let minRating=0,railReady=false,pagerRight=null,pagerLeft=null;
let currentAvailableYears=[],activeList=[];
const isNetflixMedia=m=>m==='netflix-series'||m==='netflix-movie';
const isSeriesMedia=m=>m==='series'||m==='netflix-series'||(m==='popularity'&&popularityMedia==='series');
const popularitySourceMemo=new Map();
function popularitySource(){
  let base=popularitySourceMemo.get(popularityMedia);
  if(!base){
    const items=POPULARITY_RECORDS.filter(r=>r.kind===popularityMedia);
    // Cache the archive exclusion once per media kind; category changes only filter this compact base.
    const archiveWorks=new Set(ALL.filter(r=>r.kind===popularityMedia).flatMap(r=>names(r).map(n=>norm(n)+'|'+r.year)));
    const seen=new Set();
    base=items.filter(r=>{
      const key=norm(r.title);
      if(!key||seen.has(key))return false;
      seen.add(key);
      return !names(r).some(n=>[-1,0,1].some(d=>archiveWorks.has(norm(n)+'|'+(r.year+d))));
    });
    popularitySourceMemo.set(popularityMedia,base);
  }
  return popularityCategory==='all'?base:base.filter(r=>r.popCategory===popularityCategory);
}
const sourceForMedia=m=>m==='popularity'?popularitySource():m==='netflix-series'?NETFLIX_SERIES:m==='netflix-movie'?NETFLIX_MOVIES:m==='series'?SERIES:MOVIES;
// Search is intentionally global: it ignores the selected tab, year and
// popularity sub-category, while keeping one canonical result per title/type/year.
const favoriteSource=()=>globalSearchSource().filter(r=>favorites.has(KEY(r)));
let yearBeforeFavorites='all';
function setFavMode(on){
  if(on===favMode)return;
  favMode=on;
  if(on){yearBeforeFavorites=year;year='all'}else year=yearBeforeFavorites;
  updateFavoriteUi();
}
function globalSearchSource(){
  const ordered=[...ALL,...POPULARITY_RECORDS],seen=new Set(),out=[];
  for(const r of ordered){
    const key=[r.kind,norm(r.title),Number(r.year)||0].join('|');
    if(!norm(r.title)||seen.has(key))continue;
    seen.add(key);out.push(r);
  }
  return out;
}
const yearIndexByMedia=new Map();
const yearsOf=m=>{
  const key=m==='popularity'?m+':'+popularityMedia+':'+popularityCategory:m;
  if(!yearIndexByMedia.has(key))yearIndexByMedia.set(key,[...new Set(sourceForMedia(m).map(x=>x.year))].sort((a,b)=>a-b));
  return yearIndexByMedia.get(key).slice();
};

/* ================= helpers ================= */
function votes(v){
  let s=String(v??'').toLowerCase().trim();if(!s||s==='—'||s==='-')return 0;
  const million=/مليون|million|m$/.test(s),thousand=/ألف|الف|k$/.test(s);
  let raw=(s.match(/[0-9][0-9.,\s]*/)||[''])[0].replace(/\s/g,'');if(!raw)return 0;
  if(raw.includes(',')&&raw.includes('.'))raw=raw.replace(/,/g,'');
  else if(raw.includes(',')){
    const tail=raw.split(',').pop();
    raw=(tail.length===3?raw.replace(/,/g,''):raw.replace(',','.'));
  }
  const n=Number(raw);if(!Number.isFinite(n)||n<0)return 0;
  return n*(million?1e6:thousand?1e3:1);
}
const NF=new Intl.NumberFormat('en',{notation:'compact',maximumFractionDigits:1});
const fmtVotes=n=>NF.format(n);
function synopsisMetaMarkup(r){
  const rating=r?.imdb_rating===null||r?.imdb_rating===undefined||r?.imdb_rating===''?null:Number(r.imdb_rating);
  const ratingText=Number.isFinite(rating)&&rating>0&&rating<=10?'★ '+rating.toFixed(1)+' IMDb':'— IMDb';
  const voteCount=votes(r?.imdb_votes);
  const voteText=voteCount>0?fmtVotes(voteCount):'—';
  return `<span class="synopsis-rating">${esc(ratingText)}</span><span>${r?.kind==='movie'?'فيلم':'مسلسل'}</span><span>${esc(monthYear(r))}</span><span>${esc(voteText)} صوت</span>`;
}
function refreshRecordMetaUI(r){
  if(!r)return;
  const key=KEY(r),rating=Number(r.imdb_rating),ratingKnown=Number.isFinite(rating)&&rating>0&&rating<=10;
  const ratingClass=ratingKnown?(rating>=8?'g':rating>=6.5?'m':'l'):'na';
  const voteCount=votes(r.imdb_votes),voteText=voteCount>0?fmtVotes(voteCount):'—';
  document.querySelectorAll('.card[data-k]').forEach(el=>{
    if(el.dataset.k!==key)return;
    const badge=el.querySelector('.poster .rt');
    if(badge){badge.className='rt '+ratingClass;badge.textContent=ratingKnown?'★ '+rating.toFixed(1):'—';}
    const votesNode=el.querySelector('.meta-votes');
    if(votesNode){votesNode.textContent=voteText+' صوت';votesNode.classList.toggle('na-votes',voteText==='—');}
  });
  if(typeof activeSynopsisKey!=='undefined'&&activeSynopsisKey===key&&synopsisDialog?.open){
    const meta=$('#synopsisMeta');if(meta)meta.innerHTML=synopsisMetaMarkup(r);
  }
}
function exactPremiereTimestamp(r){
  const raw=String(r?.premiere_date||'').trim();
  let d=0,m=0,y=0,match;
  if((match=raw.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/))){d=+match[1];m=+match[2];y=+match[3]}
  else if((match=raw.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/))){y=+match[1];m=+match[2];d=+match[3]}
  else return null;
  if(y!==Number(r.year)||m<1||m>12||d<1||d>31)return null;
  const t=Date.UTC(y,m-1,d),v=new Date(t);
  return v.getUTCFullYear()===y&&v.getUTCMonth()===m-1&&v.getUTCDate()===d?t:null;
}
const MONTHS_AR=['يناير','فبراير','مارس','أبريل','مايو','يونيو','يوليو','أغسطس','سبتمبر','أكتوبر','نوفمبر','ديسمبر'];
const MONTH_FMT=(()=>{try{return new Intl.DateTimeFormat('ar-EG-u-nu-latn',{month:'long',timeZone:'UTC'})}catch(e){return null}})();
function monthYear(r){const t=exactPremiereTimestamp(r);if(t){const d=new Date(t);return `${MONTH_FMT?MONTH_FMT.format(d):MONTHS_AR[d.getUTCMonth()]} ${r.year}`}return String(r.year)}
function cmp(a,b){
  const direction=sortDir==='desc'?-1:1;
  const tie=()=> (+a.rank||0)-(+b.rank||0)||String(a.title).localeCompare(String(b.title),'en',{sensitivity:'base'});
  const communitySort=sortMode==='community'||(media==='popularity'&&sortMode==='votes');
  if(communitySort&&a.collectionKey==='popularity'&&b.collectionKey==='popularity'){
    const x=Number(a.popCommunityScore)||0,y=Number(b.popCommunityScore)||0;
    return x===y?tie():direction*(x-y);
  }
  if(sortMode==='date'){
    // Sort by premiere year first, then exact day where known.
    const yearDiff=(Number(a.year)||0)-(Number(b.year)||0);
    if(yearDiff)return direction*yearDiff;
    const ad=exactPremiereTimestamp(a),bd=exactPremiereTimestamp(b);
    if(ad!==null&&bd!==null&&ad!==bd)return direction*(ad-bd);
    if(ad===null&&bd!==null)return 1;
    if(ad!==null&&bd===null)return -1;
    return tie();
  }
  const metric=r=>{
    if(sortMode==='rating'){
      const raw=r?.imdb_rating;
      if(raw===null||raw===undefined||raw==='')return null;
      const n=Number(raw);return Number.isFinite(n)?n:null;
    }
    const raw=String(r?.imdb_votes??'').trim();
    if(!raw||raw==='—'||raw==='-')return null;
    const n=votes(raw);return n>0?n:null;
  };
  const x=metric(a),y=metric(b);
  if(x===null&&y!==null)return 1;
  if(y===null&&x!==null)return -1;
  if(x===null&&y===null)return tie();
  if(x===y)return tie();
  return direction*(x-y);
}
function norm(v){
  return String(v||'').normalize('NFKD').replace(/[\u0300-\u036f]/g,'').toLowerCase()
   .replace(/[\u064B-\u065F\u0670\u0640]/g,'').replace(/[أإآٱ]/g,'ا').replace(/ة/g,'ه').replace(/ى/g,'ي')
   .replace(/&/g,' and ').replace(/[^a-z0-9\u0600-\u06FF]+/g,' ').replace(/\s+/g,' ').trim();
}
const ANIME_TITLES=new Set(['Attack on Titan','One-Punch Man','My Hero Academia','Demon Slayer','Cyberpunk: Edgerunners','Castlevania','Bleach: Thousand-Year Blood War','Chainsaw Man','Solo Leveling','The Ribbon Hero','Violet Evergarden','Pluto','Vinland Saga','Jujutsu Kaisen','Spy x Family','Tokyo Revengers','Blue Period','Dorohedoro','Devilman Crybaby','Beastars','Great Pretender','Baki','Record of Ragnarok','Kengan Ashura','JoJo’s Bizarre Adventure','Your Name.','Suzume','The Boy and the Heron','A Silent Voice','Weathering with You','I Want to Eat Your Pancreas','Demon Slayer: Kimetsu no Yaiba - The Movie: Mugen Train','Jujutsu Kaisen 0','The First Slam Dunk','Look Back','A Whisker Away','Bubble'].map(norm));
const PSYCHOLOGICAL_HORROR_TITLES=new Set(['The Haunting of Hill House','The Haunting of Bly Manor','Midnight Mass','The Fall of the House of Usher','Marianne','Archive 81','Brand New Cherry Flavor','The Outsider','Servant','The Babadook','The Witch','Hereditary','Midsommar','Black Swan','The Lighthouse','Saint Maud','Possessor','I’m Thinking of Ending Things','The Killing of a Sacred Deer','The Night House','The Lodge','Men','The Substance','Longlegs','Oddity','Cuckoo','The First Omen'].map(norm));
const LIMITED_SERIES_TITLES=new Set(["The Queen's Gambit",'Unbelievable','When They See Us','Godless','The Haunting of Hill House','Midnight Mass','The Fall of the House of Usher','Baby Reindeer','Eric','One Day','The Eternaut','The Final Problem','The East Palace','Maid','The Night Of','Chernobyl','Alias Grace','Maniac','The Spy','Hollywood','The Serpent','Behind Her Eyes','Clickbait','The Stranger','The Watcher','The Perfect Couple','Bodies','Griselda','Painkiller','The Days','The Playlist','The English Game','Self Made','The Queen of Flow','Band of Brothers','The Pacific','The Haunting of Bly Manor','Mare of Easttown','Sharp Objects','The Act','The Dropout','The Offer','The Staircase','The Undoing','The Little Drummer Girl','Escape at Dannemora','Olive Kitteridge','Fosse/Verdon','Mrs. America','The Looming Tower','The Loudest Voice','Bodyguard','Collateral','The Investigation','The Night Manager','The Sympathizer','A Very English Scandal','The Honourable Woman','The Assets','Devs','The Plot Against America','The Night Of'].map(norm));
function virtualGenres(r){
  const tags=[],n=norm(r.title),raw=String(r.genres||'');
  if(raw.includes('أنمي')||ANIME_TITLES.has(n))tags.push('أنمي');
  if(raw.includes('رعب نفسي')||PSYCHOLOGICAL_HORROR_TITLES.has(n))tags.push('رعب نفسي');
  if(r.kind==='series'&&LIMITED_SERIES_TITLES.has(n))tags.push('مسلسلات قصيرة');
  return tags;
}
const GEN=[['أكشن','action'],['مغامرة','adventure'],['دراما','drama'],['كوميديا','comedy'],['كوميديا سوداء','black comedy dark comedy'],['جريمة','crime'],['إثارة','thriller suspense'],['رعب','horror'],['رعب نفسي','psychological horror'],['غموض','mystery'],['خيال علمي','science fiction sci fi'],['فانتازيا','fantasy'],['رسوم متحركة','animation animated'],['أنمي','anime japanese animation'],['مسلسلات قصيرة','miniseries limited series'],['وثائقي','documentary'],['تاريخي','history historical'],['سيرة ذاتية','biography biographical'],['رومانسية','romance'],['موسيقى','music musical'],['حرب','war'],['عائلي','family'],['رياضة','sport sports'],['غربي','western'],['أخبار','news current affairs'],['حواري','talk show talk-show'],['طبي','medical'],['طبيعة','nature'],['علمي','science'],['قانوني','legal courtroom'],['واقعي','reality factual'],['خيال','fiction fantasy'],['تجسس','spy espionage'],['سخرية','satire parody'],['سياسي','political'],['إثارة نفسية','psychological thriller'],['إثارة سياسية','political thriller'],['مراهقون','teen young adult'],['بقاء','survival'],['نفسي','psychological']];
const hay=new Map();
function haystack(r){
  const k=KEY(r);let h=hay.get(k);
  if(!h){const g=String(r.genres||''),virtual=virtualGenres(r);h=norm([r.title,r.year,r.premiere_date,g,...virtual,...GEN.filter(([a])=>g.includes(a)||virtual.includes(a)).map(x=>x[1]),r.kind==='movie'?'movie film فيلم افلام':'series tv show مسلسل مسلسلات'].join(' '));hay.set(k,h)}
  return h;
}

/* ================= poster resolver ================= */
const ALIAS={
  'High Tension':['Switchblade Romance','Haute Tension'],
  'The End of the F***ing World':['The End of the Fucking World'],
  'One-Punch Man':['One Punch Man'],
  'Monster: The Jeffrey Dahmer Story':['Monster: The Jeffrey Dahmer Story','Monster','Dahmer - Monster: The Jeffrey Dahmer Story','Monster (Dahmer)'],
  'Shōgun':['Shogun'],
  'Star Wars: Episode VII – The Force Awakens':['Star Wars: The Force Awakens'],
  'Demon Slayer':['Demon Slayer: Kimetsu no Yaiba'],
  'It: Welcome to Derry':['IT: Welcome to Derry'],
  'F1: The Movie':['F1'],
  'Wake Up Dead Man: A Knives Out Mystery':['Wake Up Dead Man'],
  'The Fantastic Four: First Steps':['Fantastic Four: First Steps'],
  'Mission: Impossible – The Final Reckoning':['Mission: Impossible - The Final Reckoning'],
  'Mission: Impossible – Rogue Nation':['Mission: Impossible - Rogue Nation'],
  'Mission: Impossible – Fallout':['Mission: Impossible - Fallout'],
  'Mission: Impossible – Dead Reckoning Part One':['Mission: Impossible - Dead Reckoning Part One'],
  'The Hunger Games: Mockingjay – Part 1':['The Hunger Games: Mockingjay - Part 1'],
  'The Hunger Games: Mockingjay – Part 2':['The Hunger Games: Mockingjay - Part 2'],
  'John Wick: Chapter 3 – Parabellum':['John Wick: Chapter 3 - Parabellum'],
  'Dune: Part One':['Dune'],
  'Glass Onion: A Knives Out Mystery':['Glass Onion'],
  'El Camino: A Breaking Bad Movie':['El Camino'],
  'Birds of Prey':['Birds of Prey (and the Fantabulous Emancipation of One Harley Quinn)'],
  'Joker: Folie à Deux':['Joker: Folie a Deux'],
  'Spider-Man: Across the Spider-Verse':['Spider-Man: Across the Spider-Verse'],
  'The Super Mario Bros. Movie':['The Super Mario Bros. Movie','Super Mario Bros Movie'],
  'KPop Demon Hunters':['KPop Demon Hunters','K-Pop Demon Hunters'],
  'Thunderbolts*':['Thunderbolts*','Thunderbolts'],
  'Obsession':['Obsession'],
  'Special Ops: Lioness':['Lioness','Special Ops Lioness']
};
const names=r=>[...new Set([...(ALIAS[r.title]||[]),r.title])];
function toks(s){
  const t=norm(String(s).replace(/\s*\((?:19|20)\d{2}\)\s*$/,'')).split(' ').filter(Boolean);
  while(t.length>1&&['the','a','an'].includes(t[0]))t.shift();
  return t;
}
function close(a,b){
  const A=toks(a),B=toks(b);
  if(!A.length||!B.length)return false;
  if(A.join(' ')===B.join(' '))return true;
  // Retitled shows: "Special Ops: Lioness" is also listed as "Lioness" (year is verified by every caller).
  const tail=(L,S)=>L.length>S.length&&S.some(t=>t.length>=6)&&L.slice(-S.length).join(' ')===S.join(' ');
  if(tail(A,B)||tail(B,A))return true;
  const na=A.filter(x=>/^\d+$/.test(x)).join('|'),nb=B.filter(x=>/^\d+$/.test(x)).join('|');
  if(na!==nb)return false;
  const sa=new Set(A),sb=new Set(B);let c=0;sa.forEach(x=>sb.has(x)&&c++);
  const mn=Math.min(sa.size,sb.size),mx=Math.max(sa.size,sb.size);
  return mn>=2&&c/mn>=1&&c/mx>=.62;
}
const closeAny=(c,list)=>list.some(n=>close(c,n));

const LS='cat-s1-p22:',NEG=3*60e3;
// Change CACHE_VERSION to make every browser fetch posters, stories and IMDb data again, once.
// Favourites, watched marks and view options are not caches and are never touched.
const CACHE_VERSION='1',CACHE_VERSION_KEY='cinema-archive-cache-version';
(function resetOldCaches(){try{
  if(localStorage.getItem(CACHE_VERSION_KEY)===CACHE_VERSION)return;
  const cacheKey=/^(?:cat-s\d+-|cinema-synopsis-details-|cinema-verified-imdb-meta|cinema-imdb-title-id|cinema-agregarr|cinema-plot)/;
  for(const key of Object.keys(localStorage))if(cacheKey.test(key))localStorage.removeItem(key);
  localStorage.setItem(CACHE_VERSION_KEY,CACHE_VERSION);
}catch(e){}})();
const mem=new Map();
function isValidPosterEntry(value){
  return !!value&&safeImageUrl(value.u)&&(!value.f||safeImageUrl(value.f));
}
function cached(k){
  if(mem.has(k)){
    const o=mem.get(k),age=Date.now()-Number(o?.t||0);
    if(o?.u&&isValidPosterEntry(o)&&age>=0)return o;
    if(!o?.u&&age>=0&&age<NEG)return o;
    mem.delete(k);
  }
  try{
    const s=localStorage.getItem(LS+k);
    if(s){
      const o=JSON.parse(s),age=Date.now()-Number(o?.t||0);
      if(o?.u&&isValidPosterEntry(o)&&age>=0){mem.set(k,o);return o}
      if(!o?.u&&age>=0&&age<NEG){mem.set(k,o);return o}
      localStorage.removeItem(LS+k);
    }
  }catch(e){}
}
function remember(k,res){
  // Cached artwork must come from a known image CDN, even if an upstream API changes.
  const valid=res&&isValidPosterEntry(res);
  const o=valid?{...res,t:Date.now()}:{u:null,t:Date.now()};
  mem.set(k,o);
  try{localStorage.setItem(LS+k,JSON.stringify(o))}catch(e){}
}
function first(ps){return new Promise(res=>{let n=ps.length;if(!n)return res(null);
  ps.forEach(p=>Promise.resolve(p).then(v=>{if(v)res(v);else if(--n===0)res(null)},()=>{if(--n===0)res(null)}))})}
async function jget(url,ms=4000){
  const c=new AbortController(),t=setTimeout(()=>c.abort(),ms);
  try{const r=await fetch(url,{credentials:'omit',cache:'force-cache',signal:c.signal,headers:{Accept:'application/json'}});
    return r.ok?await r.json():null}catch(e){return null}finally{clearTimeout(t)}
}
const tmdb=(u,w)=>String(u).replace(/\/t\/p\/(?:w\d+|original)\//,'/t/p/'+w+'/');
const imdbImg=(u,w)=>String(u).replace(/\._V1_.*?\.(jpg|jpeg|png|webp)$/i,'._V1_UX'+w+'_.$1');
const TRUSTED_IMAGE_HOSTS=new Set([
  'images.metahub.space','m.media-amazon.com','images-na.ssl-images-amazon.com',
  'image.tmdb.org','static.tvmaze.com','upload.wikimedia.org',
  'images.contentstack.io','d32qys9a6wm9no.cloudfront.net'
]);
function safeImageUrl(value){
  if(typeof value!=='string'||!value||value.length>4096)return false;
  try{
    const url=new URL(value),host=url.hostname.toLowerCase();
    if(url.protocol!=='https:'||url.username||url.password||url.port||url.hash)return false;
    if(TRUSTED_IMAGE_HOSTS.has(host)||host.endsWith('.mzstatic.com'))return true;
    const configured=String(window.CINEMA_IMAGE_CDN||'').trim();
    if(!configured)return false;
    const worker=new URL(configured);
    if(worker.protocol!=='https:'||!worker.hostname.endsWith('.workers.dev')||url.origin!==worker.origin||url.pathname!=='/image')return false;
    const size=url.searchParams.get('size'),raw=url.searchParams.get('url');
    if(!['card','retina'].includes(size)||!raw)return false;
    const source=new URL(raw),sourceHost=source.hostname.toLowerCase();
    return source.protocol==='https:'&&!source.username&&!source.password&&!source.port&&!source.hash&&
      (TRUSTED_IMAGE_HOSTS.has(sourceHost)||sourceHost.endsWith('.mzstatic.com'));
  }catch(e){return false}
}
function isImageWorkerUrl(value){
  try{
    const url=new URL(value),configured=String(window.CINEMA_IMAGE_CDN||'').trim();
    if(!configured)return false;
    const worker=new URL(configured);
    return worker.protocol==='https:'&&worker.hostname.endsWith('.workers.dev')&&
      url.protocol==='https:'&&url.origin===worker.origin&&url.pathname==='/image';
  }catch(e){return false}
}
function posterDeliveryUrl(value,size='card'){
  if(!safeImageUrl(value))return value;
  try{
    const configured=String(window.CINEMA_IMAGE_CDN||'').trim();
    if(!configured)return value;
    const worker=new URL(configured);
    if(worker.protocol!=='https:'||!worker.hostname.endsWith('.workers.dev'))return value;
    const current=new URL(value);
    if(current.origin===worker.origin&&current.pathname==='/image')return value;
    const target=new URL('/image',worker.origin);
    target.searchParams.set('url',value);
    target.searchParams.set('size',size==='retina'?'retina':'card');
    return target.href;
  }catch(e){return value}
}
const validTmdb=u=>{try{const x=new URL(u);return safeImageUrl(u)&&x.hostname==='image.tmdb.org'}catch(e){return false}};

// Generated, periodically refreshed links avoid live title searches on first use.
// The current multi-provider resolver remains the fallback for absent or expired entries.
let POSTER_MANIFEST=Object.create(null);
const posterManifestReady=(()=>{
  const controller=new AbortController();
  // Do not block visible poster discovery for several seconds on a slow manifest request.
  // The preload still feeds the same request; the live resolver is only a short fallback.
  const timer=setTimeout(()=>controller.abort(),2000);
  // Match index.html's preload URL and credentials so the browser can reuse
  // the same transfer instead of downloading the manifest a second time.
  return fetch(new URL('assets/data/posters.json?v=2',document.baseURI),{
    cache:'default',credentials:'same-origin',signal:controller.signal
  }).then(response=>response.ok?response.json():null).then(data=>{
    if(data&&data.version===1&&data.posters&&typeof data.posters==='object')POSTER_MANIFEST=data.posters;
    return true;
  }).catch(()=>false).finally(()=>clearTimeout(timer));
})();

/* ---- movies: one batched query per year from a TMDb-derived index ---- */
const DS='ROSCOSMOS/Movie-Poster-WebURL-Dataset-1874-2025';
const sq=v=>"'"+String(v).replace(/'/g,"''")+"'";
const rowYear=r=>{const m=String(r?.release_year??'').match(/(?:19|20)\d{2}/);return m?+m[0]:NaN};
function hfPick(rows,r){
  const nm=names(r);
  for(const e of rows||[]){
    const row=e.row||e;
    if(rowYear(row)!==r.year||!validTmdb(row.web_url))continue;
    if(closeAny(row.title,nm)||closeAny(row.original_title,nm))return{u:tmdb(row.web_url,'w342'),f:tmdb(row.web_url,'w780'),src:'TMDb'};
  }
}
const yearJobs=new Map();
function movieYear(y){
  if(yearJobs.has(y))return yearJobs.get(y);
  const list=[...MOVIES,...NETFLIX_MOVIES].filter(m=>m.year===y),map=new Map();
  const job=(async()=>{
    const groups=[];for(let i=0;i<list.length;i+=6)groups.push(list.slice(i,i+6));
    await Promise.all(groups.map(async g=>{
      const preds=[...new Set(g.flatMap(m=>names(m).slice(0,3)))].map(n=>'"title"='+sq(n));
      const p=new URLSearchParams({dataset:DS,config:'default',split:'train',where:'('+preds.join(' OR ')+') AND "release_year"='+y,offset:'0',length:'100'});
      const j=await jget('https://datasets-server.huggingface.co/filter?'+p,7000);
      if(!j)return;
      for(const m of g){const hit=hfPick(j.rows,m);if(hit)map.set(KEY(m),hit)}
    }));
    return map;
  })();
  yearJobs.set(y,job);return job;
}
async function hfSearch(r){
  for(const n of names(r).slice(0,2)){
    const p=new URLSearchParams({dataset:DS,config:'default',split:'train',query:n,length:'60'});
    const j=await jget('https://datasets-server.huggingface.co/search?'+p,3500);
    const hit=hfPick(j?.rows,r);if(hit)return hit;
  }
  return null;
}

/* ---- IMDb suggestion catalogue (direct, then CORS relays raced in parallel) ---- */
let directFails=0;
const OWN_PROXY=(typeof window!=='undefined'&&window.CINEMA_PROXY)||'';
const relayUrls=t=>[...(OWN_PROXY?[OWN_PROXY+(OWN_PROXY.includes('?')?'&':'?')+'url='+encodeURIComponent(t)]:[]),
  'https://proxy.cors.dev/'+t,'https://corsproxy.io/?url='+encodeURIComponent(t),'https://api.allorigins.win/raw?url='+encodeURIComponent(t)];
async function imdbJson(q){
  const target='https://v3.sg.media-imdb.com/suggestion/x/'+encodeURIComponent(q.toLowerCase())+'.json?includeVideos=0';
  const ok=j=>j&&(Array.isArray(j.d)||Array.isArray(j.data))?j:null;
  if(directFails<2){
    const j=ok(await jget(target,2500));
    if(j)return j;directFails++;
  }
  return first([
    ...relayUrls(target).map(u=>jget(u,3800).then(ok))
  ]);
}
const CINEMETA_BASE='https://v3-cinemeta.strem.io',CM_LOOKUP=new Map();
const invalidRecordIds=new Set();
function cinemetaLookup(r){
  const k=KEY(r);
  if(CM_LOOKUP.has(k))return CM_LOOKUP.get(k);
  const job=(async()=>{
    const type=r.kind==='movie'?'movie':'series',nm=names(r);
    const toMeta=m=>{
      if(!m)return null;
      const poster=safeImageUrl(m.poster)?m.poster:'';
      const previousRating=r.imdb_rating,previousVotes=r.imdb_votes;
      const rating=Number(m.imdbRating);
      if((r.imdb_rating===null||r.imdb_rating===undefined||r.imdb_rating==='')&&Number.isFinite(rating)&&rating>0&&rating<=10)r.imdb_rating=rating;
      const voteText=String(m.imdbVotes??'').trim();
      if((!r.imdb_votes||r.imdb_votes==='—')&&voteText&&voteText!=='N/A'&&votes(voteText)>0)r.imdb_votes=voteText;
      if(previousRating!==r.imdb_rating||previousVotes!==r.imdb_votes)invalidateDerivedResults();
      refreshRecordMetaUI(r);
      return{id:String(m.id||''),poster,rating:Number.isFinite(rating)&&rating>0&&rating<=10?rating:null,meta:m};
    };
    const known=(/^tt\d{5,12}$/.test(String(r.imdb_id||''))?r.imdb_id:null)||savedImdbId(k);
    if(known){
      const exact=await jget(CINEMETA_BASE+'/meta/'+type+'/'+known+'.json',4200);
      const meta=exact?.meta;
      if(meta){
        const title=String(meta.name||meta.title||'').trim(),typeValue=String(meta.type||type).toLowerCase();
        const release=String(meta.releaseInfo||meta.released||meta.year||''),ym=release.match(/(?:19|20)\d{2}/);
        const titleOk=title&&closeAny(title,names(r));
        const typeOk=r.kind==='movie'?(!typeValue||typeValue==='movie'):(!typeValue||['series','tvseries','tvminiseries'].includes(typeValue));
        const yearOk=!ym||Number(ym[0])===Number(r.year);
        if(titleOk&&typeOk&&yearOk){saveImdbId(k,known);return toMeta({...meta,id:known})}
        // Never trust a cached/static title ID if the metadata resolves to another work.
        try{localStorage.removeItem(IMDB_ID_PREFIX+k)}catch(e){}
        imdbIdMemo.delete(k);invalidRecordIds.add(k);
      }
    }
    const yearOf=m=>{const t=String(m.releaseInfo||m.year||'').match(/(?:19|20)\d{2}/);return t?+t[0]:NaN};
    const qs=[...new Set([nm[0]+' '+r.year,nm[0]])];
    const datas=await Promise.all(qs.map(q=>jget(CINEMETA_BASE+'/catalog/'+type+'/top/search='+encodeURIComponent(q)+'.json',3500)));
    for(const d of datas){
      const metas=(Array.isArray(d?.metas)?d.metas:[]).filter(m=>/^tt\d{5,12}$/.test(String(m?.id||''))&&closeAny(m.name||m.title||'',nm));
      const hit=metas.find(m=>yearOf(m)===r.year)||(metas.length===1&&Number.isNaN(yearOf(metas[0]))?metas[0]:null);
      if(hit){
        saveImdbId(k,hit.id);
        return toMeta(hit);
      }
    }
    return null;
  })().then(v=>{if(!v)CM_LOOKUP.delete(k);return v},()=>{CM_LOOKUP.delete(k);return null});
  CM_LOOKUP.set(k,job);return job;
}
async function cinemetaPoster(r){
  const x=await cinemetaLookup(r);
  if(!x||!x.poster)return null;
  const re=/\/poster\/(?:small|medium|large)\//;
  return{u:x.poster.replace(re,'/poster/medium/'),f:x.poster.replace(re,'/poster/large/'),id:x.id,src:'Cinemeta'};
}
const IMDB_ID_PREFIX='cinema-imdb-title-id-v2:'; // v2 stores only IDs revalidated against title, type and year.
const imdbIdMemo=new Map(),imdbIdJobs=new Map(),imdbMatchJobs=new Map();
const directImdbUrl=id=>'https://www.imdb.com/title/'+id+'/';
const imdbFindUrl=r=>'https://www.imdb.com/find/?q='+encodeURIComponent(String(r.title||'')+' '+String(r.year||''));
// The poster remains linked to the external title search requested for this archive.
const egydeadSearchUrl=r=>{const u=new URL('https://egydead.fyi/');u.searchParams.set('s',String(r?.title||'').trim());return u.toString()};
function trustedIMDbPage(value){
  try{
    const u=new URL(value);
    return u.protocol==='https:'&&u.hostname==='www.imdb.com'&&/^\/title\/tt\d{5,12}\/(?:episodes\/)?$/.test(u.pathname)?u.href:'';
  }catch(e){return ''}
}
const imdbWorkUrl=r=>{
  const explicit=trustedIMDbPage(r?.imdb_url);
  if(explicit)return explicit;
  const id=savedImdbId(KEY(r));
  return id?directImdbUrl(id):imdbFindUrl(r);
};
function savedImdbId(k){
  // Never import V17's v1 ID cache: those IDs were not consistently validated.
  // Fresh v2 values are written only after matching title, media type and year.
  if(imdbIdMemo.has(k))return imdbIdMemo.get(k);
  try{
    const id=localStorage.getItem(IMDB_ID_PREFIX+k);
    if(/^tt\d{5,12}$/.test(id||'')){imdbIdMemo.set(k,id);return id}
  }catch(e){}
  return null;
}
function saveImdbId(k,id){
  if(!/^tt\d{5,12}$/.test(String(id||'')))return null;
  imdbIdMemo.set(k,id);try{localStorage.setItem(IMDB_ID_PREFIX+k,id)}catch(e){}return id;
}
function imdbTypeMatches(it,r){
  const q=String(it.qid||'').toLowerCase().replace(/[^a-z]/g,'');
  if(!q)return true;
  return r.kind==='movie'?['movie','feature'].includes(q):['tvseries','tvminiseries'].includes(q);
}
function imdbItemScore(it,r){
  const label=norm(String(it.l||'')),title=norm(r.title);
  return (label===title?100:0)+(it.i?10:0)+(it.y?2:0);
}
async function imdbMatches(r){
  const k=KEY(r);if(imdbMatchJobs.has(k))return imdbMatchJobs.get(k);
  const job=(async()=>{
    const nm=names(r),queries=[nm[0]+' '+r.year,nm[0],r.title].filter((v,i,a)=>a.indexOf(v)===i);
    let undated=[];
    const results=await Promise.all(queries.map(q=>imdbJson(q).catch(()=>null)));
    for(const j of results){
      const items=(j?.d||j?.data||[]).filter(it=>{
        if(!/^tt\d{5,12}$/.test(String(it.id||''))||!closeAny(it.l||'',nm)||!imdbTypeMatches(it,r))return false;
        const y=Number(it.y);return y===r.year||!Number.isFinite(y)||!it.y;
      });
      const sameYear=items.filter(it=>Number(it.y)===r.year);
      if(sameYear.length)return sameYear.sort((a,b)=>imdbItemScore(b,r)-imdbItemScore(a,r));
      if(!undated.length)undated=items.filter(it=>!it.y);
    }
    return undated.sort((a,b)=>imdbItemScore(b,r)-imdbItemScore(a,r));
  })().finally(()=>imdbMatchJobs.delete(k));
  imdbMatchJobs.set(k,job);return job;
}
async function resolveImdbId(r){
  const k=KEY(r),saved=savedImdbId(k);
  if(saved&&!invalidRecordIds.has(k))return saved;
  if(imdbIdJobs.has(k))return imdbIdJobs.get(k);
  const job=(async()=>{
    const cm=await cinemetaLookup(r);
    if(cm?.id)return saveImdbId(k,cm.id);
    const items=await imdbMatches(r),id=items.find(it=>it.id)?.id||null;
    return id?saveImdbId(k,id):null;
  })().finally(()=>imdbIdJobs.delete(k));
  imdbIdJobs.set(k,job);return job;
}
async function imdbPoster(r){
  const items=await imdbMatches(r);
  for(const it of items){
    const img=typeof it.i==='string'?it.i:(it.i?.imageUrl||'');
    if(!/^https:\/\/(?:m\.media-amazon\.com|images-na\.ssl-images-amazon\.com)\//i.test(img))continue;
    const id=saveImdbId(KEY(r),it.id);
    return{u:imdbImg(img,342),f:imdbImg(img,720),id,src:'IMDb'};
  }
  const id=items.find(it=>it.id)?.id;if(id)saveImdbId(KEY(r),id);
  return null;
}

/* ---- TVmaze: verified show match, Season 1 poster first, show poster as fallback ---- */
let tvNext=0;
const tvShowMemo=new Map();
async function tvmazeRequest(url){
  const now=Date.now(),at=Math.max(now,tvNext);tvNext=at+480;
  if(at>now)await sleep(at-now);
  return jget(url,5000);
}
async function tvmazeShow(r){
  const k=KEY(r);
  if(tvShowMemo.has(k))return tvShowMemo.get(k);
  const job=(async()=>{
    for(const n of names(r).slice(0,2)){
      const list=await tvmazeRequest('https://api.tvmaze.com/search/shows?q='+encodeURIComponent(n));
      if(!Array.isArray(list))continue;
      const matches=list.map(x=>x?.show).filter(show=>{
        const y=firstYear(show?.premiered);
        return show&&y===Number(r.year)&&exactSynopsisTitle(show.name,names(r));
      });
      const exact=matches.filter(show=>norm(show.name)===norm(r.title));
      if(exact.length===1)return exact[0];
      if(matches.length===1)return matches[0];
      if(matches.length>1)return null;
    }
    return null;
  })();
  tvShowMemo.set(k,job);
  const show=await job;
  tvShowMemo.set(k,show);
  return show;
}
async function tvmaze(r){
  const show=await tvmazeShow(r);
  if(!show)return null;
  // TVmaze exposes /shows/:id/seasons; prefer the season whose number is exactly 1.
  const seasons=await tvmazeRequest('https://api.tvmaze.com/shows/'+show.id+'/seasons');
  if(Array.isArray(seasons)){
    const seasonOne=seasons.find(season=>Number(season?.number)===1);
    const image=seasonOne?.image;
    const u=image?.medium||image?.original;
    const f=image?.original||image?.medium;
    if(safeImageUrl(u)&&safeImageUrl(f))return{u,f,src:'TVmaze · Season 1',seasonOne:true};
  }
  // Use the series poster only as an honest fallback when no Season 1 image is available.
  const image=show.image;
  const u=image?.medium||image?.original;
  const f=image?.original||image?.medium;
  if(safeImageUrl(u)&&safeImageUrl(f))return{u,f,src:'TVmaze · series poster',seasonOne:false};
  return null;
}
const tvSeasonMemo=new Map(),tvCastMemo=new Map(),tvCrewMemo=new Map();
async function tvmazeCast(show){
  if(!show?.id)return [];
  if(tvCastMemo.has(show.id))return tvCastMemo.get(show.id);
  const job=tvmazeRequest('https://api.tvmaze.com/shows/'+show.id+'/cast').then(v=>Array.isArray(v)?v:[]).catch(()=>[]);
  tvCastMemo.set(show.id,job);const result=await job;tvCastMemo.set(show.id,result);return result;
}
async function tvmazeCrew(show){
  if(!show?.id)return [];
  if(tvCrewMemo.has(show.id))return tvCrewMemo.get(show.id);
  const job=tvmazeRequest('https://api.tvmaze.com/shows/'+show.id+'/crew').then(v=>Array.isArray(v)?v:[]).catch(()=>[]);
  tvCrewMemo.set(show.id,job);const result=await job;tvCrewMemo.set(show.id,result);return result;
}
async function tvmazeSeasons(show){
  if(!show?.id)return null;
  if(tvSeasonMemo.has(show.id))return tvSeasonMemo.get(show.id);
  const job=tvmazeRequest('https://api.tvmaze.com/shows/'+show.id+'/seasons').then(v=>Array.isArray(v)?v:null).catch(()=>null);
  tvSeasonMemo.set(show.id,job);const result=await job;tvSeasonMemo.set(show.id,result);return result;
}
function netflixScope(r){
  if(!r.netflix)return '';
  return NETFLIX_LICENSE_OR_CONTINUATION.get(norm(r.title))||'مدرج ضمن مكتبة Netflix؛ نوع حقوق الإنتاج/التوزيع غير مؤكد هنا';
}
function toPeople(value){
  const pick=x=>typeof x==='string'?x:(x?.name||x?.person?.name||x?.title||x?.character?.name||'');
  if(Array.isArray(value))return [...new Set(value.map(pick).map(x=>String(x||'').trim()).filter(Boolean))].slice(0,8).join('، ');
  if(value&&typeof value==='object')return pick(value);
  if(typeof value==='string')return [...new Set(value.split(/[,;|،]+/).map(x=>x.trim()).filter(Boolean))].slice(0,8).join('، ');
  return '';
}
const META_UNAVAILABLE='غير متاح في المصدر حاليًا';
function firstValue(...values){
  for(const value of values){
    if(value===null||value===undefined)continue;
    if(Array.isArray(value)){const v=toPeople(value);if(v)return v;continue}
    const text=String(value).trim();if(text&&text!=='—'&&text!=='-')return text;
  }
  return '';
}
function formatRuntime(value){
  if(value===null||value===undefined||value==='')return '';
  if(typeof value==='number'&&Number.isFinite(value))return `${Math.round(value)} دقيقة`;
  const raw=String(value).trim();if(!raw)return '';
  const iso=raw.match(/^PT(?:(\d+)H)?(?:(\d+)M)?$/i);
  if(iso){const minutes=(+(iso[1]||0))*60+(+(iso[2]||0));return minutes?`${minutes} دقيقة`:''}
  const hm=raw.match(/(\d+(?:\.\d+)?)\s*(?:hours|hrs|hr|h|ساعة|ساعات)\s*(?:(\d+(?:\.\d+)?)\s*(?:minutes|mins|min|دقيقة|دقائق))?/i);
  if(hm)return `${Math.round(+hm[1]*60+(+(hm[2]||0)))} دقيقة`;
  const min=raw.match(/(\d+(?:\.\d+)?)\s*(?:min|mins|minutes|دقيقة|دقائق)/i);
  if(min)return `${Math.round(+min[1])} دقيقة`;
  const hrs=raw.match(/(\d+(?:\.\d+)?)\s*(?:hours|hrs|hr|h|ساعة|ساعات)/i);
  if(hrs)return `${Math.round(+hrs[1]*60)} دقيقة`;
  const n=raw.match(/^\d+(?:\.\d+)?$/);return n?`${Math.round(+raw)} دقيقة`:raw;
}
function normalizeReleaseDate(value,fallbackYear){
  const raw=String(value||'').trim();if(!raw)return fallbackYear?String(fallbackYear):'';
  let m;
  if((m=raw.match(/^(\d{4})-(\d{2})-(\d{2})/)))return `${m[3]}/${m[2]}/${m[1]}`;
  if((m=raw.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/)))return raw;
  const year=raw.match(/(?:19|20)\d{2}/);return year?year[0]:raw;
}
let synopsisExtraExpanded=false;
function extraFieldMarkup(item){
  const value=firstValue(item.value);
  return `<div class="extra-item"><span>${esc(item.label)}</span><b>${esc(String(value))}</b></div>`;
}
function hasUsefulExtraValue(item){
  const value=String(item?.value??'').trim();
  if(!value||value===META_UNAVAILABLE||value==='جارٍ التحميل…'||value==='غير محدد في السجل الأصلي'||value==='لا ينطبق على الأفلام')return false;
  if(item.label==='وضع Netflix'&&value.startsWith('ليس ضمن قسم Netflix'))return false;
  return true;
}
function extraMarkup(items,r){
  if(items.some(item=>String(item?.value||'').startsWith('جارٍ التحميل'))){
    return '<div class="extra-loading"><span class="synopsis-spinner" aria-hidden="true"></span><span>جارٍ تحميل المعلومات الأساسية المتاحة…</span></div>';
  }
  // Same component order and visual language for every title; only verified, available values are shown.
  const primaryLabels=r?.kind==='movie'
    ?['تاريخ العرض الأول','نوع العمل','المدة / متوسط مدة الحلقة','المخرجون','أبرز الممثلين','بلد الإنتاج / المنشأ']
    :['تاريخ العرض الأول','نوع العمل','عدد المواسم','حالة العرض','المخرجون','أبرز الممثلين'];
  const primarySet=new Set(primaryLabels);
  const available=items.filter(hasUsefulExtraValue);
  const primary=primaryLabels.map(label=>available.find(item=>item.label===label)).filter(Boolean);
  const secondary=available.filter(item=>!primarySet.has(item.label));
  const expanded=!!synopsisExtraExpanded;
  const mainMarkup=primary.length
    ?`<div class="extra-primary"><div class="extra-section-title"><span>المعلومات الأساسية</span><small>${primary.length} معلومات متاحة</small></div><div class="extra-grid extra-grid--${Math.min(primary.length,3)}">${primary.map(extraFieldMarkup).join('')}</div></div>`
    :'<div class="extra-empty">لا تتوفر معلومات أساسية موثوقة لهذا العمل حاليًا.</div>';
  const toggleMarkup=secondary.length
    ?`<div class="extra-secondary" id="synopsisSecondary" ${expanded?'':'hidden'}><div class="extra-section-title"><span>تفاصيل إضافية</span><small>${secondary.length} معلومات أخرى</small></div><div class="extra-grid extra-grid--${Math.min(secondary.length,3)}">${secondary.map(extraFieldMarkup).join('')}</div></div><button class="extra-toggle" type="button" data-extra-toggle aria-expanded="${expanded}" aria-controls="synopsisSecondary"><span>${expanded?'عرض أقل':'مزيد من المعلومات'}</span><b aria-hidden="true">${expanded?'⌃':'⌄'}</b></button>`
    :'';
  return mainMarkup+toggleMarkup;
}
const DETAIL_META_MEMO=new Map(),DETAIL_META_JOBS=new Map();
const META_JOBS=new Map(),META_PENDING=new Map(),META_ATTEMPTS=new Map();
const META_CACHE_PREFIX='cinema-verified-imdb-meta-v3:';
const META_RETRY_TTL=30*60e3;
// IMDb vote totals are not consistently included in Cinemeta's Meta object.
// Agregarr serves IMDb's official title.ratings dataset and supports batched IMDb IDs.
const AGREGARR_RATINGS_URL='https://api.agregarr.org/api/ratings';
const AGREGARR_CACHE_PREFIX='cinema-agregarr-imdb-v1:';
const AGREGARR_CACHE_TTL=24*60*60*1000;
const AGREGARR_PENDING=new Map(),AGREGARR_JOBS=new Map();
let agregarrFlushTimer=0,agregarrFlushRunning=false;
let metaRunning=0,metaRefreshTimer=0;
const validIMDbRating=value=>{const n=Number(value);return Number.isFinite(n)&&n>0&&n<=10?n:null};
const validIMDbVoteText=value=>{const s=String(value??'').trim();return s&&s!=='N/A'&&votes(s)>0?s:null};
// Existing snapshots remain visible immediately, but are refreshed once through the same provider.
// Match the main Movies / Series / Netflix catalogs: a valid IMDb rating AND vote total
// are the complete record. The provider label must never decide whether values stay visible.
function imdbMetaComplete(r){return !!validIMDbRating(r?.imdb_rating)&&!!validIMDbVoteText(r?.imdb_votes)}
function cacheIMDbMetadata(r,attemptedAt=Date.now()){
  const cacheKey=META_CACHE_PREFIX+KEY(r);
  let previous=null;try{previous=JSON.parse(localStorage.getItem(cacheKey)||'null')}catch(e){}
  const rating=validIMDbRating(r.imdb_rating)??validIMDbRating(previous?.imdb_rating);
  const voteText=validIMDbVoteText(r.imdb_votes)??validIMDbVoteText(previous?.imdb_votes);
  // Never replace a known IMDb value with an empty response or a temporary provider outage.
  const payload={title:r.title,year:Number(r.year),kind:r.kind,attemptedAt,
    imdb_id:r.imdb_id||previous?.imdb_id||'',imdb_rating:rating,
    imdb_votes:voteText,rating_source:r.rating_source||previous?.rating_source||'',
    data_checked_on:r.data_checked_on||previous?.data_checked_on||''};
  try{localStorage.setItem(cacheKey,JSON.stringify(payload))}catch(e){}
}
function restoreIMDbMetadata(r){
  const key=KEY(r);if(META_ATTEMPTS.has(key))return false;
  try{
    const raw=localStorage.getItem(META_CACHE_PREFIX+key);if(!raw)return false;
    const saved=JSON.parse(raw);
    // Keep verified snapshots across reloads and temporary outages. Only an identity mismatch
    // (different title/year/type) invalidates a stored snapshot; age alone never blanks a card.
    if(!saved||norm(saved.title)!==norm(r.title)||Number(saved.year)!==Number(r.year)||saved.kind!==r.kind||(r.imdb_id&&saved.imdb_id&&saved.imdb_id!==r.imdb_id)){localStorage.removeItem(META_CACHE_PREFIX+key);return false}
    const rating=validIMDbRating(saved.imdb_rating),voteText=validIMDbVoteText(saved.imdb_votes);
    let changed=false;
    if(rating!==null&&Number(r.imdb_rating)!==rating){r.imdb_rating=rating;changed=true}
    if(voteText&&votes(r.imdb_votes)!==votes(voteText)){r.imdb_votes=voteText;changed=true}
    if(saved.imdb_id&&/^tt\d{5,12}$/.test(String(saved.imdb_id)))r.imdb_id=saved.imdb_id;
    if(saved.rating_source)r.rating_source=saved.rating_source;
    if(saved.data_checked_on)r.data_checked_on=saved.data_checked_on;
    const attemptedAt=Number(saved.attemptedAt)||0;
    if(attemptedAt>0&&Date.now()-attemptedAt<META_RETRY_TTL)META_ATTEMPTS.set(key,attemptedAt);
    if(changed){invalidateDerivedResults();refreshRecordMetaUI(r);}
    return changed;
  }catch(e){return false}
}
function applyAgregarrRating(r,row){
  if(!r||!row)return false;
  const rating=validIMDbRating(row.rating),voteNumber=Number(row.votes);
  const voteText=Number.isFinite(voteNumber)&&voteNumber>0?String(Math.round(voteNumber)):null;
  let changed=false;
  if(rating!==null&&Number(r.imdb_rating)!==rating){r.imdb_rating=rating;changed=true;}
  if(voteText&&votes(r.imdb_votes)!==Number(voteText)){r.imdb_votes=voteText;changed=true;}
  if(rating!==null||voteText){
    r.rating_source='IMDb · official title.ratings dataset (Agregarr)';
    r.data_checked_on=new Date().toISOString().slice(0,10);
    cacheIMDbMetadata(r,Date.now());
  }
  if(changed){
    invalidateDerivedResults();
    refreshRecordMetaUI(r);
    if(metadataAffectsView(r))scheduleMetadataResort();
  }
  return changed;
}
function readAgregarrCache(id){
  try{
    const raw=localStorage.getItem(AGREGARR_CACHE_PREFIX+id);if(!raw)return null;
    const value=JSON.parse(raw),age=Date.now()-Number(value?.savedAt||0);
    if(!value||age<0||age>AGREGARR_CACHE_TTL){localStorage.removeItem(AGREGARR_CACHE_PREFIX+id);return null;}
    return {imdbId:id,rating:value.rating,votes:value.votes};
  }catch(e){return null;}
}
function queueAgregarrRating(r,id){
  if(!/^tt\d{5,12}$/.test(String(id||'')))return Promise.resolve(null);
  const cached=readAgregarrCache(id);
  if(cached){applyAgregarrRating(r,cached);return Promise.resolve(cached);}
  return new Promise(resolve=>{
    // A single IMDb ID may occur in more than one catalog; one request updates every copy.
    let entry=AGREGARR_JOBS.get(id);
    if(!entry){entry={targets:[],resolvers:[]};AGREGARR_JOBS.set(id,entry);AGREGARR_PENDING.set(id,entry);}
    entry.targets.push(r);entry.resolvers.push(resolve);
    if(AGREGARR_PENDING.size>=100)flushAgregarrRatings();
    else if(!agregarrFlushTimer)agregarrFlushTimer=setTimeout(flushAgregarrRatings,700);
  });
}
async function fetchAgregarrBatch(ids){
  const params=new URLSearchParams();ids.forEach(id=>params.append('id',id));
  const target=AGREGARR_RATINGS_URL+'?'+params.toString();
  const isRows=value=>Array.isArray(value)?value:(Array.isArray(value?.ratings)?value.ratings:null);
  // jget intentionally converts failures to null; try fallbacks independently so one failed
  // route cannot abort the remaining providers or leave a queue unresolved.
  let rows=null;
  try{rows=isRows(await jget(target,8000))}catch(e){}
  if(rows)return rows;
  const relays=relayUrls(target);
  for(const url of relays){
    try{rows=isRows(await jget(url,9000));if(rows)return rows}catch(e){}
  }
  return null;
}
async function flushAgregarrRatings(){
  if(agregarrFlushRunning)return;
  agregarrFlushRunning=true;clearTimeout(agregarrFlushTimer);agregarrFlushTimer=0;
  try{
    while(AGREGARR_PENDING.size){
      const batch=[...AGREGARR_PENDING.entries()].slice(0,100);
      batch.forEach(([id])=>AGREGARR_PENDING.delete(id));
      let rows=null;try{rows=await fetchAgregarrBatch(batch.map(([id])=>id))}catch(e){rows=null}
      const byId=new Map((rows||[]).map(row=>[String(row?.imdbId||''),row]));
      for(const [id,entry] of batch){
        const row=byId.get(id)||null;
        if(row){
          try{localStorage.setItem(AGREGARR_CACHE_PREFIX+id,JSON.stringify({rating:validIMDbRating(row.rating),votes:Number(row.votes)||null,savedAt:Date.now()}))}catch(e){}
          entry.targets.forEach(r=>applyAgregarrRating(r,row));
        }
        // Always release every waiter, even when the provider returns no row.
        AGREGARR_JOBS.delete(id);
        entry.resolvers.forEach(resolve=>{try{resolve(row)}catch(e){}});
      }
    }
  }finally{
    agregarrFlushRunning=false;
    if(AGREGARR_PENDING.size&&!agregarrFlushTimer)agregarrFlushTimer=setTimeout(flushAgregarrRatings,100);
  }
}
// New ratings can reorder the list, or let a popularity title pass the rating filter.
const metadataAffectsView=r=>activeList.includes(r)||(media==='popularity'&&minRating>0&&r.collectionKey==='popularity');
function scheduleMetadataResort(){
  const needsPopularityFilterRefresh=()=>media==='popularity'&&minRating>0;
  if(!['votes','rating'].includes(sortMode)&&!needsPopularityFilterRefresh())return;
  clearTimeout(metaRefreshTimer);
  const settle=()=>{
    // Wait until all metadata requests finish. A rating filter must re-run the
    // source list, not merely sort the cards that passed before metadata arrived.
    if(metaRunning||META_PENDING.size||META_JOBS.size||AGREGARR_PENDING.size||agregarrFlushRunning){
      metaRefreshTimer=setTimeout(settle,700);return;
    }
    if(needsPopularityFilterRefresh()){
      render();
      return;
    }
    activeList.sort(cmp);
    const containers=view?.querySelectorAll?.('.grid,.rail-track')||[];
    containers.forEach(container=>{
      const cards=[...container.children].filter(node=>node.matches?.('.card'));
      if(cards.length<2)return;
      cards.sort((a,b)=>cmp(BYKEY.get(a.dataset.k)||{},BYKEY.get(b.dataset.k)||{}));
      const fragment=document.createDocumentFragment();cards.forEach(card=>fragment.appendChild(card));
      container.appendChild(fragment);
    });
    if(view)syncRailControls(view);
  };
  metaRefreshTimer=setTimeout(settle,1100);
}
async function hydrateIMDbMetadata(r){
  if(!r)return r;
  const key=KEY(r);restoreIMDbMetadata(r);
  if(imdbMetaComplete(r))return r;
  const attempted=META_ATTEMPTS.get(key)||0;
  if(attempted&&Date.now()-attempted<META_RETRY_TTL)return r;
  if(META_JOBS.has(key))return META_JOBS.get(key);
  const job=(async()=>{
    // The same verified IMDb identity path is used by Movies, Series, Netflix and Popularity.
    const result=await fullCinemetaDetails(r).catch(()=>null);
    const meta=result?.meta||{};
    // Resolve the IMDb ID first, then get both the live rating and exact vote count
    // from one shared IMDb-ratings provider for Movies, Series, Netflix and Popularity.
    const imdbId=/^tt\d{5,12}$/.test(String(result?.id||''))?String(result.id):'';
    if(imdbId){
      r.imdb_id=imdbId;
      const agregarr=await queueAgregarrRating(r,imdbId).catch(()=>null);
      if(agregarr)applyAgregarrRating(r,agregarr);
    }
    const rating=validIMDbRating(meta.imdbRating);
    const voteText=validIMDbVoteText(meta.imdbVotes);
    let changed=false;
    if(!validIMDbRating(r.imdb_rating)&&rating!==null){r.imdb_rating=rating;changed=true}
    if(!validIMDbVoteText(r.imdb_votes)&&voteText){r.imdb_votes=voteText;changed=true}
    const checkedAt=Date.now();META_ATTEMPTS.set(key,checkedAt);
    if((rating!==null||voteText)&&!r.rating_source){
      r.rating_source='IMDb · Cinemeta metadata';
      r.data_checked_on=new Date(checkedAt).toISOString().slice(0,10);
    }
    // Cache successful values and failed attempts alike, but retry misses after 30 minutes.
    cacheIMDbMetadata(r,checkedAt);
    if(changed||rating!==null||voteText){
      if(changed)invalidateDerivedResults();
      refreshRecordMetaUI(r);
      if(metadataAffectsView(r))scheduleMetadataResort();
    }
    return r;
  })().finally(()=>META_JOBS.delete(key));
  META_JOBS.set(key,job);return job;
}
function pumpIMDbMetadata(){
  while(metaRunning<posterNetworkBudget().metadata&&META_PENDING.size){
    const [key,r]=META_PENDING.entries().next().value;META_PENDING.delete(key);
    restoreIMDbMetadata(r);
    const attempted=META_ATTEMPTS.get(key)||0;
    if(imdbMetaComplete(r)||(attempted&&Date.now()-attempted<META_RETRY_TTL)||META_JOBS.has(key))continue;
    metaRunning++;
    hydrateIMDbMetadata(r).catch(()=>{}).finally(()=>{metaRunning--;pumpIMDbMetadata()});
  }
}
function scheduleIMDbMetadata(r,urgent){
  if(!r)return;
  const key=KEY(r);restoreIMDbMetadata(r);
  // A restored snapshot is reflected in the existing card before any network attempt.
  refreshRecordMetaUI(r);
  const attempted=META_ATTEMPTS.get(key)||0;
  if(imdbMetaComplete(r)||(attempted&&Date.now()-attempted<META_RETRY_TTL)||META_JOBS.has(key))return;
  if(META_PENDING.has(key)){
    // Already queued: a card that just scrolled into view jumps to the front of the line.
    if(urgent&&META_PENDING.keys().next().value!==key){const rest=[...META_PENDING].filter(([k])=>k!==key);META_PENDING.clear();META_PENDING.set(key,r);rest.forEach(([k,v])=>META_PENDING.set(k,v))}
    return;
  }
  if(urgent&&META_PENDING.size){const rest=[...META_PENDING];META_PENDING.clear();META_PENDING.set(key,r);rest.forEach(([k,v])=>META_PENDING.set(k,v))}
  else META_PENDING.set(key,r);
  pumpIMDbMetadata();
}
function scheduleAllPopularityMeta(){
  if(minRating<=0)return;
  for(const r of POPULARITY_RECORDS)if(r.kind===popularityMedia)scheduleIMDbMetadata(r);
}
async function fullCinemetaDetails(r,seed){
  const k=KEY(r);if(DETAIL_META_MEMO.has(k))return DETAIL_META_MEMO.get(k);if(DETAIL_META_JOBS.has(k))return DETAIL_META_JOBS.get(k);
  const job=(async()=>{
    const initial=seed||await cinemetaLookup(r);
    let id=initial?.id||savedImdbId(k)||null;
    if(!id)id=await resolveImdbId(r);
    if(!id)return{meta:initial?.meta||{},id:null,source:initial?'Cinemeta catalog':'No verified metadata source'};
    const type=r.kind==='movie'?'movie':'series';
    const detail=await cinemetaMetaById(id,type);
    const m=detail?.meta;
    if(!m||typeof m!=='object')return{meta:initial?.meta||{},id,source:initial?'Cinemeta catalog':'IMDb ID only'};
    const returnedTitle=String(m.name||m.title||'').trim();
    const returnedType=String(m.type||type).toLowerCase();
    const release=String(m.releaseInfo||m.released||m.year||'').match(/(?:19|20)\d{2}/);
    const typeOK=r.kind==='movie'?(!returnedType||returnedType==='movie'):(!returnedType||['series','tvseries','tvminiseries'].includes(returnedType));
    const yearOK=!release||Number(release[0])===Number(r.year);
    if(!returnedTitle||!closeAny(returnedTitle,names(r))||!typeOK||!yearOK)return{meta:initial?.meta||{},id,source:initial?'Cinemeta catalog':'IMDb ID only'};
    return{meta:{...(initial?.meta||{}),...m},id,source:'Cinemeta'};
  })().then(v=>{if(v?.id)DETAIL_META_MEMO.set(k,v);return v}).finally(()=>DETAIL_META_JOBS.delete(k));
  DETAIL_META_JOBS.set(k,job);return job;
}
const SYNOPSIS_DETAIL_CACHE_PREFIX='cinema-synopsis-details-v1:';
const SYNOPSIS_DETAIL_CACHE_TTL=30*864e5,SYNOPSIS_DETAIL_REFRESH_TTL=30*864e5;
const synopsisDetailMemo=new Map(),synopsisDetailJobs=new Map();
function readSynopsisDetailCache(r){
  const key=KEY(r);
  if(synopsisDetailMemo.has(key)){
    const saved=synopsisDetailMemo.get(key),age=Date.now()-Number(saved?.savedAt||0);
    if(saved&&age>=0&&age<SYNOPSIS_DETAIL_CACHE_TTL)return saved;
    synopsisDetailMemo.delete(key);
  }
  try{
    const saved=JSON.parse(localStorage.getItem(SYNOPSIS_DETAIL_CACHE_PREFIX+key)||'null');
    const age=Date.now()-Number(saved?.savedAt||0);
    const valid=saved&&saved.title===norm(r.title)&&Number(saved.year)===Number(r.year)&&saved.kind===r.kind&&
      Array.isArray(saved.fields)&&saved.fields.length>0&&age>=0&&age<SYNOPSIS_DETAIL_CACHE_TTL&&
      saved.fields.every(x=>x&&typeof x.label==='string'&&typeof x.value==='string');
    if(valid){synopsisDetailMemo.set(key,saved);return saved}
    if(saved)localStorage.removeItem(SYNOPSIS_DETAIL_CACHE_PREFIX+key);
  }catch(e){}
  return null;
}
function saveSynopsisDetailCache(r,fields){
  const key=KEY(r),saved={title:norm(r.title),year:Number(r.year),kind:r.kind,savedAt:Date.now(),fields};
  synopsisDetailMemo.set(key,saved);
  try{localStorage.setItem(SYNOPSIS_DETAIL_CACHE_PREFIX+key,JSON.stringify(saved))}catch(e){}
  return saved;
}
function renderSynopsisDetails(r,fields){
  const panel=$('#synopsisExtra');if(!panel||!fields?.length)return;
  panel.hidden=false;panel.innerHTML=extraMarkup(fields,r);
  if(r.collectionKey==='popularity'&&r.popNote){
    const note=document.createElement('div');note.className='synopsis-community-note';
    note.textContent='سبب إدراج العمل: '+r.popNote;panel.appendChild(note);
  }
}
function getSynopsisDetails(r,forceRefresh=false){
  const key=KEY(r);
  if(synopsisDetailJobs.has(key))return synopsisDetailJobs.get(key);
  const job=(async()=>{
    await ensureSynopsisCatalogReady();
    const saved=readSynopsisDetailCache(r);
    if(saved&&!forceRefresh)return saved.fields;
    const kind=r.kind==='movie'?'فيلم':virtualGenres(r).includes('مسلسلات قصيرة')?'مسلسل قصير / محدود':'مسلسل';
    const [cmResult,show]=await Promise.all([
      fullCinemetaDetails(r).catch(()=>({meta:{},id:savedImdbId(key),source:'غير متاح'})),
      r.kind==='series'?tvmazeShow(r).catch(()=>null):Promise.resolve(null)
    ]);
    const m=cmResult?.meta||{};
    const previousRating=r.imdb_rating,previousVotes=r.imdb_votes;
    const discoveredRating=Number(m.imdbRating);
    if((r.imdb_rating===null||r.imdb_rating===undefined||r.imdb_rating==='')&&Number.isFinite(discoveredRating)&&discoveredRating>0&&discoveredRating<=10)r.imdb_rating=discoveredRating;
    const discoveredVotes=String(m.imdbVotes??'').trim();
    if((!r.imdb_votes||r.imdb_votes==='—')&&discoveredVotes&&discoveredVotes!=='N/A'&&votes(discoveredVotes)>0)r.imdb_votes=discoveredVotes;
    if(previousRating!==r.imdb_rating||previousVotes!==r.imdb_votes)invalidateDerivedResults();
    refreshRecordMetaUI(r);
    let seasons=null,cast=[],crew=[];
    if(show){[seasons,cast,crew]=await Promise.all([tvmazeSeasons(show),tvmazeCast(show),tvmazeCrew(show)]);}
    const directors=Array.isArray(crew)?crew.filter(x=>/director/i.test(String(x?.type||''))).map(x=>x.person?.name).filter(Boolean):[];
    const tvCast=Array.isArray(cast)?cast.map(x=>x.person?.name).filter(Boolean):[];
    const statusMap={Ended:'منتهٍ',Running:'مستمر','In Development':'قيد التطوير','To Be Determined':'لم يُحدد بعد','Canceled':'ملغي','番組終了':'منتهٍ'};
    const showStatus=show?(statusMap[show.status]||show.status||''):firstValue(m.status,m.statusText);
    const seasonCount=Array.isArray(seasons)?seasons.length:firstValue(m.numberOfSeasons,m.seasonsCount,m.seasonCount);
    const runtime=r.kind==='movie'
      ?formatRuntime(firstValue(m.runtime,m.duration,m.runtimeMinutes))
      :formatRuntime(firstValue(show?.averageRuntime,show?.runtime,m.averageRuntime,m.runtime,m.episodeRuntime));
    const director=firstValue(toPeople(directors),toPeople(m.director),toPeople(m.directors));
    const actors=firstValue(toPeople(tvCast),toPeople(m.cast),toPeople(m.starring),toPeople(m.actors));
    const country=firstValue(toPeople(m.country),show?.network?.country?.name,show?.webChannel?.country?.name,show?.webChannel?.country?.code,r.collectionKey==='popularity'?r.popOrigin:null);
    const language=firstValue(toPeople(m.language||m.languages),show?.language);
    const network=firstValue(toPeople(m.network||m.networks),show?.network?.name,show?.webChannel?.name);
    const release=normalizeReleaseDate(firstValue(r.premiere_date,m.released,m.releaseInfo,show?.premiered),r.year);
    const id=cmResult?.id||savedImdbId(key)||'';
    const fields=[
      {label:'تاريخ العرض الأول',value:release||META_UNAVAILABLE},
      {label:'نوع العمل',value:kind},
      {label:'المدة / متوسط مدة الحلقة',value:runtime||META_UNAVAILABLE},
      {label:'عدد المواسم',value:r.kind==='movie'?'لا ينطبق على الأفلام':(seasonCount!==null&&seasonCount!==undefined&&seasonCount!==''?String(seasonCount):META_UNAVAILABLE)},
      {label:'حالة العرض',value:r.kind==='movie'?'لا ينطبق على الأفلام':(showStatus||META_UNAVAILABLE)},
      {label:'المخرجون',value:director||META_UNAVAILABLE},
      {label:'أبرز الممثلين',value:actors||META_UNAVAILABLE},
      {label:'بلد الإنتاج / المنشأ',value:country||META_UNAVAILABLE},
      {label:'اللغة الأصلية',value:language||META_UNAVAILABLE},
      {label:'الشبكة / منصة العرض',value:network||(r.netflix?'Netflix':META_UNAVAILABLE)},
      {label:'وضع Netflix',value:r.netflix?netflixScope(r):'ليس ضمن قسم Netflix في هذا الأرشيف'},
      {label:'معرّف IMDb',value:id||META_UNAVAILABLE},
      {label:'مصدر التقييم والأصوات',value:r.rating_source||'IMDb — لقطة محفوظة في الأرشيف'},
      {label:'تاريخ تدقيق التقييم',value:r.data_checked_on||'غير محدد في السجل الأصلي'},
      {label:'تنبيه جودة البيانات',value:r.vote_status==='unusual_activity'?'نشاط تصويت غير معتاد؛ يُفضّل قراءة التقييم بحذر':'لا يوجد تنبيه مسجل'},
      {label:'مصادر التفاصيل',value:[cmResult?.source==='Cinemeta'?'Cinemeta':cmResult?.id?'Cinemeta catalog / IMDb ID':'Cinemeta غير متاح',show?'TVmaze':'لا يوجد مصدر تلفزيوني إضافي'].join(' · ')}
    ];
    if(r.collectionKey==='popularity'){
      fields.push(
        {label:'نوع الحضور الجماهيري',value:COMMUNITY_CATEGORY_LABELS[r.popCategory]||'اختيار جماهيري'},
        {label:'سياق النقاش والترشيح',value:r.popMetricContext||r.popMetricValue||META_UNAVAILABLE},
        {label:'ملاحظة الترشيح',value:r.popNote||META_UNAVAILABLE},
        {label:'المجتمع المرجعي',value:r.popSourceName||META_UNAVAILABLE}
      );
    }
    if(cmResult?.id||show)saveSynopsisDetailCache(r,fields);
    return fields;
  })().finally(()=>synopsisDetailJobs.delete(key));
  synopsisDetailJobs.set(key,job);return job;
}
function loadSupplementalMetadata(r){
  const panel=$('#synopsisExtra');if(!panel)return Promise.resolve(null);
  const key=KEY(r);
  return ensureSynopsisCatalogReady().then(()=>{
    const saved=readSynopsisDetailCache(r);
    panel.hidden=false;
    if(saved){
      renderSynopsisDetails(r,saved.fields);
    }else{
      const labels=['تاريخ العرض الأول','نوع العمل','المدة / متوسط مدة الحلقة','عدد المواسم','حالة العرض','المخرجون','أبرز الممثلين','بلد الإنتاج / المنشأ','اللغة الأصلية','الشبكة / منصة العرض','وضع Netflix','معرّف IMDb','مصدر التقييم والأصوات','تاريخ تدقيق التقييم','تنبيه جودة البيانات','مصادر التفاصيل'];
      panel.innerHTML=extraMarkup(labels.map(label=>({label,value:'جارٍ التحميل…'})),r);
    }
    hydrateIMDbMetadata(r).catch(()=>{});
    if(saved&&Date.now()-saved.savedAt<SYNOPSIS_DETAIL_REFRESH_TTL)return saved.fields;
    return getSynopsisDetails(r,!!saved).then(fields=>{
      if(synopsisDialog.open&&activeSynopsisKey===key)renderSynopsisDetails(r,fields);
      return fields;
    }).catch(()=>saved?.fields||null);
  });
}

/* ---- iTunes (movies): reliable artwork for titles the index lacks, e.g. numeric titles ---- */
// Read as data only (never as a script): directly first, then through the relays.
let itunesDirectFails=0;
async function itunesJson(term){
  const url='https://itunes.apple.com/search?media=movie&entity=movie&limit=50&term='+encodeURIComponent(term);
  const ok=j=>j&&Array.isArray(j.results)?j:null;
  if(itunesDirectFails<2){
    const j=ok(await jget(url,3000));
    if(j)return j;itunesDirectFails++;
  }
  return first(relayUrls(url).map(u=>jget(u,4500).then(ok)));
}
const isAppleArt=u=>{try{const x=new URL(u);return safeImageUrl(u)&&x.hostname.toLowerCase().endsWith('.mzstatic.com')}catch(e){return false}};
async function itunesPoster(r){
  if(r.kind!=='movie')return null;
  const nm=names(r);
  for(const n of nm.slice(0,2)){
    const j=await first([
      itunesJson(n+' '+r.year),
      itunesJson(n)
    ].map(pr=>pr.then(v=>v&&v.results&&v.results.some(it=>{const y=new Date(it.releaseDate).getFullYear();return Math.abs(y-r.year)<=1&&closeAny(it.trackName,nm)})?v:null)));
    for(const it of j?.results||[]){
      const y=new Date(it.releaseDate).getFullYear(),art=it.artworkUrl100;
      if(!isAppleArt(art)||!isFinite(y)||Math.abs(y-r.year)>1)continue;
      const nameOk=closeAny(it.trackName,nm);
      if(!nameOk)continue;
      if(y!==r.year&&!nm.some(x=>norm(x)===norm(it.trackName)))continue;
      return{u:art.replace('100x100bb','400x600bb'),f:art.replace('100x100bb','800x1200bb'),src:'iTunes'};
    }
  }
  return null;
}

/* ---- Wikipedia lead image (CORS-enabled); verifies title + year from the intro text ---- */
function wikiAccept(pg,r,nm){
  const th=pg?.thumbnail;if(!safeImageUrl(th?.source))return null;
  const base=String(pg.title).replace(/\s*\([^)]*\)\s*$/,'');
  if(!closeAny(base,nm))return null;
  const txt=String(pg.extract||'');
  if(!txt.includes(String(r.year))&&!txt.includes(String(r.year-1)))return null;
  if(!(r.kind==='movie'?/film|movie/i.test(txt):/series|show|anime|miniseries/i.test(txt)))return null;
  if(th.width&&th.height&&th.height/th.width<1.15)return null;
  return{u:th.source,f:th.source.replace(/\/\d+px-/,'/800px-'),src:'Wikipedia'};
}
async function wikiDirect(r){
  const nm=names(r),cand=[];
  for(const n of nm.slice(0,2)){
    if(r.kind==='movie')cand.push(n+' ('+r.year+' film)',n+' (film)',n);
    else cand.push(n+' (TV series)',n+' ('+r.year+' TV series)',n+' (American TV series)',n+' (British TV series)',n+' (miniseries)',n+' (anime)',n);
  }
  const url='https://en.wikipedia.org/w/api.php?action=query&redirects=1&titles='+encodeURIComponent(cand.join('|'))+'&prop=pageimages|extracts&piprop=thumbnail&pithumbsize=500&exintro=1&explaintext=1&exlimit=max&exchars=700&format=json&origin=*';
  const j=await jget(url,4500);
  const pages=Object.values(j?.query?.pages||{});
  // follow the order of our candidate list so "(2019 film)" beats a bare title
  const rank=pg=>{const i=cand.findIndex(c=>norm(c)===norm(pg.title));return i<0?99:i};
  pages.sort((a,b)=>rank(a)-rank(b));
  for(const pg of pages){const ok=wikiAccept(pg,r,nm);if(ok)return ok}
  return null;
}
async function wikiPoster(r){
  const nm=names(r),kind=r.kind==='movie'?'film':'television series';
  try{const d=await wikiDirect(r);if(d)return d}catch(e){}
  for(const n of nm.slice(0,2)){
    const url='https://en.wikipedia.org/w/api.php?action=query&generator=search&gsrsearch='+encodeURIComponent(n+' '+r.year+' '+kind)+'&gsrlimit=6&gsrnamespace=0&prop=pageimages|extracts&piprop=thumbnail&pithumbsize=500&exintro=1&explaintext=1&exlimit=6&exchars=700&format=json&origin=*';
    const j=await jget(url,4500);
    const pages=Object.values(j?.query?.pages||{}).sort((a,b)=>(a.index||0)-(b.index||0));
    for(const pg of pages){const ok=wikiAccept(pg,r,nm);if(ok)return ok}
  }
  return null;
}
const jobs=new Map(),POSTER_OWNER=new Map(),posterFailures=new Map();
function failedPosterSet(k){
  if(!posterFailures.has(k))posterFailures.set(k,new Set());
  return posterFailures.get(k);
}
function invalidatePosterResource(url){
  if(!safeImageUrl(url)||!('serviceWorker' in navigator))return;
  const message={type:'INVALIDATE_POSTER',url};
  try{
    if(navigator.serviceWorker.controller){
      navigator.serviceWorker.controller.postMessage(message);
      return;
    }
    // The active worker can still clear its cache before it controls this tab.
    navigator.serviceWorker.ready.then(reg=>reg.active?.postMessage(message)).catch(()=>{});
  }catch(e){}
}
function rememberPosterFailure(k,url){
  if(!safeImageUrl(url))return;
  const failed=failedPosterSet(k);
  failed.add(url);
  // Temporary outages must not blacklist a poster for the rest of the session.
  setTimeout(()=>{
    failed.delete(url);
    if(!failed.size)posterFailures.delete(k);
  },60000);
  if(isImageWorkerUrl(url))invalidatePosterResource(url);
}
async function probePoster(url,timeout=15000){
  if(!safeImageUrl(url)||typeof Image==='undefined')return false;
  const delivered=posterDeliveryUrl(url,'card');
  const load=(target,cors,limit)=>new Promise(resolve=>{
    const img=new Image();let done=false;
    const finish=ok=>{if(done)return;done=true;clearTimeout(timer);img.onload=img.onerror=null;img.removeAttribute('src');resolve(ok)};
    const timer=setTimeout(()=>finish(false),limit);
    img.onload=()=>finish(img.naturalWidth>40&&img.naturalHeight>60);
    img.onerror=()=>finish(false);
    if(cors)img.crossOrigin='anonymous';
    img.src=target;
  });
  const ok=await load(delivered,isImageWorkerUrl(delivered),timeout);
  if(ok)return true;
  if(isImageWorkerUrl(delivered)){
    invalidatePosterResource(delivered);
    // A valid original can still be used while Cloudflare is unavailable.
    return load(url,false,timeout);
  }
  invalidatePosterResource(delivered);
  return false;
}
// A failed probe is temporary; it will be considered again after the cooldown.
const validated=(pr,failed=new Set())=>Promise.resolve(pr).then(async c=>{
  if(!c?.u||failed.has(c.u))return null;
  const ok=await probePoster(c.u);
  if(!ok){
    failed.add(c.u);
    setTimeout(()=>failed.delete(c.u),60000);
    return null;
  }
  return c;
},()=>null);
async function altPoster(r,failed=failedPosterSet(KEY(r))){
  if(!r)return null;
  const run=sources=>first(sources.map(fn=>validated(Promise.resolve().then(fn),failed)));
  if(r.kind==='movie'){
    let hit=await run([()=>cinemetaPoster(r),()=>imdbPoster(r)]);
    if(hit)return hit;
    hit=await run([
      ()=>r.year<=2025?(async()=>{const m=await movieYear(r.year);return m.get(KEY(r))})():null,
      ()=>r.year<=2025?hfSearch(r):null
    ]);
    if(hit)return hit;
    return run([()=>itunesPoster(r),()=>wikiPoster(r)]);
  }
  const primary=await run([()=>cinemetaPoster(r),()=>imdbPoster(r)]);
  return primary||run([()=>tvmaze(r),()=>wikiPoster(r)]);
}
function fetchPoster(r){
  const k=KEY(r);
  if(jobs.has(k))return jobs.get(k);
  // Explicitly supplied artwork always wins over a previous negative cache entry.
  if(safeImageUrl(r.poster_url)&&!failedPosterSet(k).has(r.poster_url)){
    const pinned={u:r.poster_url,f:r.poster_url,id:null,src:'Supplied poster URL'};
    remember(k,pinned);return Promise.resolve(pinned);
  }
  // Reuse successful results and avoid repeating failed network lookups for 3 minutes.
  const saved=cached(k);
  if(saved?.u)return Promise.resolve(saved);
  const p=(async()=>{
    // Prefer a pre-validated manifest URL; old multi-provider lookup remains the fallback.
    await posterManifestReady;
    const manifest=POSTER_MANIFEST[k];
    if(manifest?.u&&safeImageUrl(manifest.u)&&!failedPosterSet(k).has(manifest.u)){
      const title=norm(r.title),previous=POSTER_OWNER.get(manifest.u);
      if(!previous||previous===title){
        POSTER_OWNER.set(manifest.u,title);
        const entry={u:manifest.u,f:safeImageUrl(manifest.f)?manifest.f:manifest.u,
          id:/^tt\d{5,12}$/.test(String(manifest.id||''))?manifest.id:null,
          src:manifest.src||'Poster Manifest'};
        remember(k,entry);
        return entry;
      }
    }
    if(saved)return saved;
    // Hedged race: the best source starts at once, the others join after a short delay and only
    // if nobody has won yet. The first image that really loads wins, so fallbacks cost no waiting.
    const tiers=r.kind==='movie'?[
      [0,()=>cinemetaPoster(r)],
      [0,async()=>r.year<=2025?(await movieYear(r.year)).get(k):null],
      [300,()=>imdbPoster(r)],
      [300,()=>r.year<=2025?hfSearch(r):null],
      [650,()=>itunesPoster(r)],
      [1100,()=>wikiPoster(r)]
    ]:[
      [0,()=>cinemetaPoster(r)],
      [300,()=>imdbPoster(r)],
      [650,()=>tvmaze(r)],
      [1100,()=>wikiPoster(r)]
    ];
    // A tier starts when its delay passes, or sooner if everything before it already came back empty.
    let settled=false;
    const failed=failedPosterSet(k);
    const started=[];
    tiers.forEach(([d,fn],i)=>{
      const before=started.slice();
      const gate=(!d||!before.length)?Promise.resolve():Promise.race([sleep(d),Promise.all(before).then(()=>0)]);
      started.push(validated(gate.then(()=>settled?null:fn()),failed));
    });
    let res=await first(started);
    settled=true;
    // Safety net: one artwork URL can never belong to two different titles (guards against a wrong match slipping through).
    if(res&&res.u){const t=norm(r.title),prev=POSTER_OWNER.get(res.u);if(prev&&prev!==t)res=null;else POSTER_OWNER.set(res.u,t)}
    remember(k,res);return res;
  })().finally(()=>jobs.delete(k));
  jobs.set(k,p);return p;
}

/* ================= poster scheduling ================= */
// Scale background work down only when the connection or device is constrained.
// On a normal fast desktop connection the existing maximum throughput is retained.
function posterNetworkBudget(){
  const connection=navigator.connection||navigator.mozConnection||navigator.webkitConnection;
  const type=String(connection?.effectiveType||'').toLowerCase();
  const downlink=Number(connection?.downlink)||0;
  const lowMemory=Number(navigator.deviceMemory)>0&&Number(navigator.deviceMemory)<=2;
  if(connection?.saveData||type==='slow-2g'||type==='2g'||(downlink>0&&downlink<0.7)){
    return{discoveries:3,backgroundDiscoveries:1,cardImages:6,backgroundCardImages:1,backgroundAssets:1,metadata:1};
  }
  if(type==='3g'||(downlink>0&&downlink<1.5)||lowMemory){
    return{discoveries:6,backgroundDiscoveries:2,cardImages:10,backgroundCardImages:2,backgroundAssets:2,metadata:2};
  }
  return{discoveries:14,backgroundDiscoveries:4,cardImages:20,backgroundCardImages:5,backgroundAssets:4,metadata:3};
}
const POSTER_BACKGROUND_START_GAP=5,queue=new Map();let running=0,nextPosterStartAt=0,posterScrollUntil=0;
let posterWarmGeneration=0,posterDiscoverySeq=0;
const posterDiscoveryActive=new Map(),posterDiscoveryDone=new Set();
function dist(el){const t=el.getBoundingClientRect().top;return t<0?Math.abs(t)*1.35:Math.max(0,t-innerHeight*.65)}
async function fetchPosterGradually(record,priority=3){
  if(priority<=1)return fetchPoster(record);
  const now=Date.now(),wait=Math.max(0,nextPosterStartAt-now);
  nextPosterStartAt=now+wait+POSTER_BACKGROUND_START_GAP;
  if(wait)await sleep(wait);
  return fetchPoster(record);
}
function findPosterCard(k){
  for(const el of view.querySelectorAll('.card'))if(el.dataset.k===k)return el;
  return null;
}
function enqueuePosterDiscovery(record,el=null,priority=2,order=null){
  if(!record)return;
  const k=KEY(record),generation=posterWarmGeneration;
  const active=posterDiscoveryActive.get(k);
  if(active?.generation===generation){
    if(el?.isConnected)active.el=el;
    active.priority=Math.min(active.priority,priority);
    return;
  }
  const old=queue.get(k);
  if(old?.generation===generation){
    if(el?.isConnected)old.el=el;
    old.priority=Math.min(old.priority,priority);
    if(order!==null)old.order=Math.min(old.order,order);
  }else{
    queue.set(k,{key:k,record,el:el?.isConnected?el:null,priority,order:order??posterDiscoverySeq++,generation});
  }
  pump();
}
function pump(){
  while(running<posterNetworkBudget().discoveries&&queue.size){
    let backgroundRunning=0;
    for(const active of posterDiscoveryActive.values()){
      if(active.generation===posterWarmGeneration&&active.priority>=2)backgroundRunning++;
    }
    let bestKey=null,best=null,bestPriority=Infinity,bestScore=Infinity;
    for(const [k,item] of queue){
      if(item.generation!==posterWarmGeneration){queue.delete(k);continue}
      const active=posterDiscoveryActive.get(k);
      if(active?.generation===item.generation){queue.delete(k);continue}
      const priority=item.priority;
      if(priority>=2&&Date.now()<posterScrollUntil)continue;
      if(priority>=2&&backgroundRunning>=posterNetworkBudget().backgroundDiscoveries)continue;
      const score=priority<=1&&item.el?.isConnected?dist(item.el):item.order;
      if(priority<bestPriority||(priority===bestPriority&&score<bestScore)){
        bestKey=k;best=item;bestPriority=priority;bestScore=score;
      }
    }
    if(!best)break;
    queue.delete(bestKey);
    running++;posterDiscoveryActive.set(bestKey,best);
    fetchPosterGradually(best.record,best.priority).then(res=>{
      if(best.generation!==posterWarmGeneration)return;
      posterDiscoveryDone.add(bestKey);
      const el=best.el?.isConnected?best.el:findPosterCard(bestKey);
      if(el){
        apply(el,res);
        if(best.order>=60)queuePosterAsset(null,best.generation,best.order);
      }else if(best.order>=60)queuePosterAsset(res?.u||null,best.generation,best.order);
    }).catch(()=>{
      if(best.generation!==posterWarmGeneration)return;
      posterDiscoveryDone.add(bestKey);
      const el=best.el?.isConnected?best.el:findPosterCard(bestKey);
      if(el)apply(el,null);
      else if(best.order>=60)queuePosterAsset(null,best.generation,best.order);
    }).finally(()=>{
      if(posterDiscoveryActive.get(bestKey)===best)posterDiscoveryActive.delete(bestKey);
      running--;pump();
    });
  }
}
function startPosterCatalogWarmup(list){
  const generation=posterWarmGeneration;
  // Catalog discovery is session-wide: preserve completed, pending and active work
  // when the user changes tabs, and seed only records the scheduler has not seen.
  for(let index=0;index<list.length;index++){
    const record=list[index];if(!record)continue;
    const key=KEY(record),priority=index<16?2:3;
    const active=posterDiscoveryActive.get(key);
    if(active?.generation===generation){
      active.priority=Math.min(active.priority,priority);
      continue;
    }
    const pending=queue.get(key);
    if(pending?.generation===generation){
      pending.priority=Math.min(pending.priority,priority);
      continue;
    }
    if(posterDiscoveryDone.has(key))continue;
    const order=posterDiscoverySeq++;
    queue.set(key,{key,record,el:null,priority,order,generation});
  }
  pump();
}
// Download posters outside the rendered 60-card window, preserving their list order.
const posterAssetReady=new Map(),posterAssetActive=new Map();
const BACKGROUND_POSTER_START_GAP=20;
let posterAssetTimer=0,posterAssetNextAt=0,posterAssetNextOrder=60;
function queuePosterAsset(url,generation=posterWarmGeneration,order=60){
  if(generation!==posterWarmGeneration||order<posterAssetNextOrder)return;
  posterAssetReady.set(order,{url:safeImageUrl(url)?url:null,generation});
  pumpPosterAssets();
}
function pumpPosterAssets(){
  if(document.hidden||posterAssetTimer||posterAssetActive.size>=posterNetworkBudget().backgroundAssets)return;
  if(!posterAssetReady.has(posterAssetNextOrder))return;
  const wait=Math.max(0,posterAssetNextAt-Date.now());
  posterAssetTimer=setTimeout(()=>{
    posterAssetTimer=0;
    if(Date.now()<posterScrollUntil){
      posterAssetTimer=setTimeout(()=>{posterAssetTimer=0;pumpPosterAssets()},Math.max(60,posterScrollUntil-Date.now()));
      return;
    }
    if(posterAssetActive.size>=posterNetworkBudget().backgroundAssets)return;
    const order=posterAssetNextOrder,item=posterAssetReady.get(order);
    if(!item)return;
    posterAssetReady.delete(order);posterAssetNextOrder++;
    const sourceUrl=item.url;
    const url=sourceUrl?posterDeliveryUrl(sourceUrl,'card'):null;
    if(!url||posterAssetActive.has(url)){pumpPosterAssets();return}
    const img=new Image();img.decoding='async';if(isImageWorkerUrl(url))img.crossOrigin='anonymous';if('fetchPriority' in img)img.fetchPriority='low';
    posterAssetActive.set(url,img);
    const finish=()=>{
      if(img.naturalWidth>40&&img.naturalHeight>60)cachePosterAfterLoad(url);
      img.onload=img.onerror=null;
      posterAssetActive.delete(url);
      pumpPosterAssets();
    };
    // Background assets only need to reach Cache Storage; decoding them now
    // would waste CPU and memory before their cards are actually displayed.
    img.onload=finish;
    img.onerror=finish;
    img.src=url;
    posterAssetNextAt=Date.now()+BACKGROUND_POSTER_START_GAP;
    pumpPosterAssets();
  },wait);
}
// A slow connection or a busy service can fail once: try each missing poster again, twice.
const RETRY_DELAYS=[5000,15000,30000,60000,120000,300000],posterRetries=new Map();
function retryLater(el){
  if(!navigator.onLine)return; // Resume immediately on the online event.
  const k=el.dataset.k,n=posterRetries.get(k)||0;
  if(n>=RETRY_DELAYS.length)return;
  posterRetries.set(k,n+1);
  setTimeout(()=>{
    if(!el.isConnected||!el.dataset.miss||!navigator.onLine)return;
    mem.delete(k);try{localStorage.removeItem(LS+k)}catch(e){}
    delete el.dataset.miss;delete el.dataset.d;delete el.dataset.q;delete el.dataset.err;
    if(io){io.unobserve(el);io.observe(el)}else{const record=BYKEY.get(k);if(record)enqueuePosterDiscovery(record,el,0)}
  },RETRY_DELAYS[n]);
}
function apply(el,res){
  if(!el.isConnected)return;
  el.dataset.d='1';
  const img=el.querySelector('img');
  const record=BYKEY.get(el.dataset.k);
  if(res&&res.u&&img){
    const key=el.dataset.k,sourcePosterUrl=res.u,posterUrl=posterDeliveryUrl(sourcePosterUrl,'card');
    img.dataset.posterSourceUrl=sourcePosterUrl;
    img.onload=()=>{
      const loadedUrl=img.getAttribute('src')||'';
      if(!el.isConnected||!loadedUrl||(img.dataset.posterActiveUrl&&img.dataset.posterActiveUrl!==loadedUrl))return;
      cachePosterAfterLoad(loadedUrl);
      preparePosterImage(el);
      delete el.dataset.miss;
      posterFailures.delete(key);
      posterRetries.delete(key);
    };
    // The delegated error listener first tries the original URL if the Worker fails.
    img.onerror=null;
    img.decoding='async';
    // Route newly discovered images through the same preloading queue as cached posters.
    schedulePosterImage(el,posterUrl);
    if(img.getAttribute('src')===posterUrl&&img.complete&&img.naturalWidth>40){
      preparePosterImage(el);
      delete el.dataset.miss;
      posterFailures.delete(key);posterRetries.delete(key);
    }else if(img.getAttribute('src')===posterUrl&&img.complete&&(img.currentSrc||img.src)){
      // Some already-failed cached images do not emit a second error event.
      img.onerror?.();
    }
    img.alt='بوستر '+(record?.title||'العمل');
    if(/^tt\d{5,12}$/.test(String(res.id||'')))setCardImdbId(el,res.id);
    if(record){
      const badge=el.querySelector('.rt');
      const rating=record.imdb_rating;
      const hasRating=rating!==null&&rating!==undefined&&rating!==''&&Number.isFinite(Number(rating));
      if(badge){
        badge.classList.remove('na','g','m','l');
        badge.classList.add(hasRating?(Number(rating)>=8?'g':Number(rating)>=6.5?'m':'l'):'na');
        badge.textContent=hasRating?'★ '+Number(rating).toFixed(1):'—';
      }
      const voteNode=el.querySelector('.meta-votes');
      if(voteNode){
        const count=record.imdb_votes&&record.imdb_votes!=='—'?votes(record.imdb_votes):0;
        voteNode.textContent=(count?fmtVotes(count):'—')+' صوت';
      }
    }
  }else{
    el.dataset.miss='1';delete el.dataset.q;retryLater(el);
  }
}
// Decode an image before revealing it, and free its scheduler slot only afterwards.
const posterImageQueue=new Map();
const posterImageActive=new Set();
const POSTER_IMAGE_START_GAP=5;
let posterImageTimer=0,posterImageNextAt=0;
function releasePosterImage(el,expectedUrl=null){
  const img=el?.querySelector('.poster img');
  const activeUrl=img?.dataset.posterActiveUrl||'';
  if(expectedUrl&&activeUrl&&activeUrl!==expectedUrl)return;
  if(posterImageActive.delete(el)){
    if(img)delete img.dataset.posterActiveUrl;
    pumpPosterImages();
  }
}
function preparePosterImage(el){
  const img=el?.querySelector('.poster img');
  if(!img||!img.getAttribute('src')||!img.complete)return;
  if(el.isConnected&&img.isConnected&&img.naturalWidth>40&&img.naturalHeight>60){
    img.classList.add('on');
    el.classList.add('has-poster');
    delete el.dataset.miss;
    posterFailures.delete(el.dataset.k);
    posterRetries.delete(el.dataset.k);
  }
  releasePosterImage(el,img.getAttribute('src'));
}

// During fast scrolling, stop distant in-flight card downloads from occupying
// the image slots needed by the new viewport. Their URLs return to the queue.
function rebalancePosterImages(){
  const budget=posterNetworkBudget();
  if(Date.now()>=posterScrollUntil||posterImageActive.size<budget.cardImages-4)return;
  const farLimit=Math.max(900,innerHeight*1.1);
  const far=[...posterImageActive]
    .map(el=>({el,d:dist(el)}))
    .filter(x=>x.d>farLimit)
    .sort((a,b)=>b.d-a.d);
  // Keep at most two distant requests alive; return the rest so a new
  // viewport can use the freed slots immediately, even during a long scroll.
  const keepFar=Math.min(2,budget.backgroundCardImages);
  for(let i=keepFar;i<far.length;i++){
    const el=far[i].el,img=el?.querySelector('.poster img');
    const src=img?.dataset.posterActiveUrl||img?.getAttribute('src')||'';
    if(!img||!src)continue;
    posterImageActive.delete(el);
    delete img.dataset.posterActiveUrl;
    img.onload=img.onerror=null;
    img.dataset.posterCanceling='1';
    img.removeAttribute('src');
    setTimeout(()=>{
      if(!el.isConnected){delete img.dataset.posterCanceling;return}
      const current=img.getAttribute('src')||img.dataset.posterSrc||'';
      const queued=posterImageQueue.get(el);
      delete img.dataset.posterCanceling;
      if((current&&current!==src)||(queued&&queued!==src))return;
      posterImageQueue.set(el,src);
      pumpPosterImages();
    },140);
  }
}

// Native image requests let the browser and Service Worker share one cache-first path.
function schedulePosterImage(el,src=null,bypassCdn=false){
  const img=el?.querySelector('.poster img');
  if(!img)return;
  const raw=typeof src==='string'&&src?src:(img.getAttribute('src')||img.dataset.posterSrc||'');
  if(!raw)return;
  const requested=bypassCdn?raw:posterDeliveryUrl(raw,'card');
  img.dataset.posterRequestedUrl=requested;

  const current=img.getAttribute('src')||'';
  if(current===requested&&img.complete){
    if(img.naturalWidth>40&&img.naturalHeight>60){preparePosterImage(el);return}
    posterImageActive.delete(el);
    if(img.dataset.posterActiveUrl===requested)delete img.dataset.posterActiveUrl;
    img.removeAttribute('src');
  }
  const distance=dist(el),backgroundThreshold=Math.max(700,innerHeight*.9);
  img.decoding='async';
  const knownPoster=img.dataset.posterKnown==='1';
  img.loading=knownPoster||distance<=backgroundThreshold?'eager':'lazy';
  if('fetchPriority' in img)img.fetchPriority=distance<=Math.max(80,innerHeight*.3)?'high':distance<=backgroundThreshold?'auto':'low';
  if(posterImageActive.has(el)&&img.dataset.posterActiveUrl===requested)return;

  posterImageQueue.delete(el);
  posterImageActive.add(el);
  img.dataset.posterActiveUrl=requested;
  delete img.dataset.posterCanceling;
  delete img.dataset.posterPausedUrl;
  if(isImageWorkerUrl(requested))img.crossOrigin='anonymous';
  else img.removeAttribute('crossorigin');
  if(current!==requested)img.src=requested;
  else if(img.complete&&img.naturalWidth<=40){img.removeAttribute('src');img.src=requested}
  if(img.dataset.posterSrc===requested)delete img.dataset.posterSrc;
}
function pumpPosterImages(){
  if(posterImageTimer||!posterImageQueue.size||posterImageActive.size>=posterNetworkBudget().cardImages)return;
  const wait=Math.max(0,posterImageNextAt-Date.now());
  posterImageTimer=setTimeout(()=>{
    posterImageTimer=0;
    rebalancePosterImages();
    if(posterImageActive.size>=posterNetworkBudget().cardImages)return;
    let best=null,bestDistance=Infinity;
    for(const [el,src] of posterImageQueue){
      const img=el?.querySelector('.poster img');
      if(!el?.isConnected||!img||!src){posterImageQueue.delete(el);continue}
      const current=img.getAttribute('src')||'';
      if(current===src&&img.complete){
        posterImageQueue.delete(el);
        if(img.naturalWidth>40&&img.naturalHeight>60)preparePosterImage(el);
        else releasePosterImage(el,src);
        continue;
      }
      if(posterImageActive.has(el)&&img.dataset.posterActiveUrl===src){posterImageQueue.delete(el);continue}
      const d=dist(el);
      if(d<bestDistance){best=el;bestDistance=d}
    }
    let backgroundImages=0;
    const backgroundThreshold=Math.max(700,innerHeight*.9);
    for(const activeEl of posterImageActive){
      if(dist(activeEl)>backgroundThreshold)backgroundImages++;
    }
    const bestIsBackground=bestDistance>backgroundThreshold;
    if(bestIsBackground&&backgroundImages>=posterNetworkBudget().backgroundCardImages)return;
    if(best&&posterImageActive.size<posterNetworkBudget().cardImages){
      const src=posterImageQueue.get(best);
      posterImageQueue.delete(best);
      const img=best.querySelector('.poster img');
      if(img){
        posterImageActive.add(best);
        img.dataset.posterActiveUrl=src;
        img.decoding='async';
        img.loading='eager';
        if('fetchPriority' in img)img.fetchPriority=bestDistance<=Math.max(80,innerHeight*.3)?'high':bestDistance<=backgroundThreshold?'auto':'low';
        delete img.dataset.posterCanceling;
        delete img.dataset.posterPausedUrl;
            if(isImageWorkerUrl(src))img.crossOrigin='anonymous';
        else img.removeAttribute('crossorigin');
        if(img.getAttribute('src')!==src)img.src=src;
        else if(img.complete&&img.naturalWidth<=40){img.removeAttribute('src');img.src=src}
        if(img.dataset.posterSrc===src)delete img.dataset.posterSrc;
      }
      posterImageNextAt=Date.now()+POSTER_IMAGE_START_GAP;
    }
    pumpPosterImages();
  },wait);
}
let posterScrollRaf=0,posterBackgroundResumeTimer=0;
function schedulePosterBackgroundResume(){
  if(posterBackgroundResumeTimer)return;
  posterBackgroundResumeTimer=setTimeout(()=>{
    posterBackgroundResumeTimer=0;
    if(Date.now()<posterScrollUntil){schedulePosterBackgroundResume();return}
    pump();
    pumpPosterAssets();pumpSynopsisWarm();
  },Math.max(60,posterScrollUntil-Date.now()+10));
}
function onPosterScroll(){
  posterScrollUntil=Date.now()+850;
  schedulePosterBackgroundResume();
  if(posterScrollRaf)return;
  posterScrollRaf=requestAnimationFrame(()=>{
    posterScrollRaf=0;
    rebalancePosterImages();
    pumpPosterImages();
    pumpPosterAssets();
  });
}
window.addEventListener('scroll',onPosterScroll,{passive:true});
document.addEventListener('visibilitychange',()=>{
  if(!document.hidden){pump();pumpPosterImages();pumpPosterAssets();pumpIMDbMetadata();pumpSynopsisWarm()}
});
posterCacheControlReady.then(()=>{pumpPosterImages();pumpPosterAssets()}).catch(()=>{pumpPosterImages();pumpPosterAssets()});
const posterConnection=navigator.connection||navigator.mozConnection||navigator.webkitConnection;
posterConnection?.addEventListener?.('change',()=>{pump();pumpPosterImages();pumpPosterAssets();pumpIMDbMetadata();pumpSynopsisWarm()});
const posterRootMargin=matchMedia('(max-width:680px)').matches?'1600px 0px':'1900px 0px';
const posterNearRootMargin='1100px 0px';
const posterMetadataRootMargin='520px 0px';
function warmKnownPoster(el,k){
  const img=el?.querySelector('.poster img');
  const known=img?.dataset.posterSrc||img?.getAttribute('src')||'';
  if(known){schedulePosterImage(el,known);return true}
  if(el?.dataset.d==='1'&&posterDiscoveryDone.has(k)){schedulePosterImage(el);return true}
  return false;
}
// Wide discovery fills the background queue; the near observer promotes cards
// before they reach the screen, and the viewport observer has the top priority.
const io='IntersectionObserver' in window?new IntersectionObserver(es=>{
  for(const e of es){
    const el=e.target,k=el.dataset.k;
    if(e.isIntersecting){
      warmKnownPoster(el,k);
      const record=BYKEY.get(k);
      if(el.dataset.d!=='1'&&!el.dataset.q){el.dataset.q='1';if(record)enqueuePosterDiscovery(record,el,3)}
    }else{
      delete el.dataset.q;
    }
  }
  pump();
},{rootMargin:posterRootMargin}):null;
const posterNearIO='IntersectionObserver' in window?new IntersectionObserver(es=>{
  for(const e of es){
    const el=e.target,k=el.dataset.k;
    if(e.isIntersecting){
      if(!warmKnownPoster(el,k)){
        const record=BYKEY.get(k);
        if(record)enqueuePosterDiscovery(record,el,1);
      }
    }else{
      const pending=queue.get(k);if(pending?.priority===1)pending.priority=3;
      const active=posterDiscoveryActive.get(k);if(active?.priority===1)active.priority=3;
    }
  }
  pump();
},{rootMargin:posterNearRootMargin}):null;
const posterViewportIO='IntersectionObserver' in window?new IntersectionObserver(es=>{
  for(const e of es){
    const el=e.target,k=el.dataset.k;
    if(e.isIntersecting){
      if(!warmKnownPoster(el,k)){
        const record=BYKEY.get(k);
        if(record)enqueuePosterDiscovery(record,el,0);
      }
    }else{
      const pending=queue.get(k);if(pending?.priority===0)pending.priority=1;
      const active=posterDiscoveryActive.get(k);if(active?.priority===0)active.priority=1;
    }
  }
  pump();
},{rootMargin:'0px'}):null;
const posterMetaIO='IntersectionObserver' in window?new IntersectionObserver(es=>{
  for(const e of es){
    if(!e.isIntersecting)continue;
    const record=BYKEY.get(e.target.dataset.k);
    if(record)scheduleIMDbMetadata(record,true);
  }
},{rootMargin:posterMetadataRootMargin}):null;
const synopsisWarmQueue=new Map(),synopsisWarmActive=new Set(),synopsisWarmDone=new Set();
let synopsisWarmTimer=0,synopsisWarmNextAt=0;
const SYNOPSIS_WARM_LIMIT=2,SYNOPSIS_WARM_BACKGROUND_GAP=1200;
let synopsisWarmupEnabled=false;
function enqueueSynopsisWarm(record,el=null,priority=1,order=Number.MAX_SAFE_INTEGER){
  if(!record)return;
  const key=KEY(record);
  if(synopsisWarmDone.has(key)||synopsisWarmActive.has(key))return;
  const distance=el?.isConnected?dist(el):Number.POSITIVE_INFINITY,old=synopsisWarmQueue.get(key);
  if(old){
    old.distance=Math.min(old.distance,distance);
    old.priority=Math.min(old.priority,priority);
    old.order=Math.min(old.order,order);
    return;
  }
  synopsisWarmQueue.set(key,{record,distance,priority,order});
  if(synopsisWarmupEnabled)pumpSynopsisWarm();
}
// Seed every record in the active archive list, not only cards near the viewport.
// The queue advances from top to bottom; cards entering the near zone are promoted.
function startSynopsisCatalogWarmup(list){
  synopsisWarmupEnabled=true;
  // Keep already queued and active synopsis work when changing archive sections.
  // Only seed unseen records, so switching back does not restart the same stories.
  for(let index=0;index<list.length;index++){
    const record=list[index];if(!record)continue;
    const key=KEY(record);
    if(synopsisWarmDone.has(key)||synopsisWarmActive.has(key)||synopsisWarmQueue.has(key))continue;
    synopsisWarmQueue.set(key,{record,distance:Number.POSITIVE_INFINITY,priority:3,order:index});
  }
  pumpSynopsisWarm();
}
function scheduleSynopsisWarmResume(delay){
  if(synopsisWarmTimer)return;
  synopsisWarmTimer=setTimeout(()=>{synopsisWarmTimer=0;pumpSynopsisWarm()},Math.max(80,delay));
}
function pumpSynopsisWarm(){
  if(!synopsisWarmupEnabled||document.hidden||!synopsisWarmQueue.size)return;
  const connection=navigator.connection||navigator.mozConnection||navigator.webkitConnection;
  const type=String(connection?.effectiveType||'').toLowerCase(),downlink=Number(connection?.downlink)||0;
  const constrained=!!connection?.saveData||['slow-2g','2g'].includes(type)||
    (downlink>0&&downlink<1.5)||(Number(navigator.deviceMemory)>0&&Number(navigator.deviceMemory)<=2);
  const budget=constrained?1:SYNOPSIS_WARM_LIMIT;
  while(synopsisWarmActive.size<budget&&synopsisWarmQueue.size){
    let bestKey=null,best=null,bestPriority=Infinity,bestScore=Infinity;
    for(const [key,item] of synopsisWarmQueue){
      const score=item.priority<=1?item.distance:item.order;
      if(item.priority<bestPriority||(item.priority===bestPriority&&score<bestScore)){
        bestKey=key;best=item;bestPriority=item.priority;bestScore=score;
      }
    }
    if(!best)break;
    const now=Date.now();
    // Background story/detail requests yield to active scrolling and poster work.
    if(best.priority>=3&&now<posterScrollUntil){
      scheduleSynopsisWarmResume(posterScrollUntil-now+25);return;
    }
    const wait=synopsisWarmNextAt-now;
    if(best.priority>=3&&wait>0){scheduleSynopsisWarmResume(wait);return}
    synopsisWarmQueue.delete(bestKey);synopsisWarmActive.add(bestKey);
    synopsisWarmNextAt=Date.now()+(best.priority>=3?SYNOPSIS_WARM_BACKGROUND_GAP:250);
    const saved=readSynopsisDetailCache(best.record);
    const detailJob=saved&&Date.now()-saved.savedAt<SYNOPSIS_DETAIL_REFRESH_TTL
      ?Promise.resolve(saved.fields):getSynopsisDetails(best.record,!!saved);
    Promise.all([fetchPlot(best.record).catch(()=>null),detailJob.catch(()=>null)])
      .finally(()=>{synopsisWarmActive.delete(bestKey);synopsisWarmDone.add(bestKey);pumpSynopsisWarm()});
    if(best.priority>=3)return;
  }
}
const synopsisWarmIO='IntersectionObserver' in window?new IntersectionObserver(entries=>{
  for(const entry of entries){
    if(!entry.isIntersecting)continue;
    const record=BYKEY.get(entry.target.dataset.k);
    if(record)enqueueSynopsisWarm(record,entry.target,1);
  }
},{rootMargin:'1800px 0px'}):null;

/* ================= rendering ================= */
const view=$('#view'),rail=$('#rail');
const derivedResultCache=new Map();
let derivedResultRevision=0;
function invalidateDerivedResults(){
  derivedResultRevision++;
  derivedResultCache.clear();
}
function resultCacheKey(globalSearch){
  return JSON.stringify([
    media,popularityMedia,popularityCategory,globalSearch?query.trim():'',favMode,year,
    sortMode,sortDir,viewMode,[...genres].sort(),minRating,nfOnly,hideWatched,onlyWatched,
    derivedResultRevision
  ]);
}
// A tiny detached-DOM cache makes repeated Series / Movies switches reuse the
// already-built cards instead of parsing and creating hundreds of nodes again.
const sectionViewCache=new Map();
// Retain one lightweight first-screen snapshot for each primary archive section,
// including Netflix, Popularity categories and Favorites.
const SECTION_VIEW_CACHE_LIMIT=13;
const GRID_VIEW_CACHE_CARD_LIMIT=72;
const SHELF_VIEW_CACHE_CARD_LIMIT=120;
const INITIAL_GRID_BATCH_SIZE=48;
let lastRenderedViewKey=null;
function sectionViewCacheKey(globalSearch){
  return JSON.stringify([
    media,popularityMedia,popularityCategory,globalSearch?query.trim():'',favMode,year,
    sortMode,sortDir,viewMode,[...genres].sort(),minRating,nfOnly,hideWatched,onlyWatched,
    derivedResultRevision
  ]);
}

let posterReusePool=null;
function capturePosterReuse(){
  posterReusePool=new Map();
  view.querySelectorAll('.card[data-k]').forEach(card=>{
    const img=card.querySelector('.poster img');
    if(img)posterReusePool.set(card.dataset.k,img);
  });
}
function restorePosterReuse(root){
  if(!posterReusePool?.size||!root?.querySelectorAll)return;
  const cards=root.matches?.('.card[data-k]')?[root,...root.querySelectorAll('.card[data-k]')]:[...root.querySelectorAll('.card[data-k]')];
  for(const card of cards){
    const key=card.dataset.k,previous=posterReusePool.get(key);
    if(!previous)continue;
    const next=card.querySelector('.poster img');
    if(!next)continue;
    const oldUrl=previous.getAttribute('src')||'',nextUrl=next.getAttribute('src')||'';
    const oldSource=previous.dataset.posterSourceUrl||oldUrl,nextSource=next.dataset.posterSourceUrl||nextUrl;
    const sameSource=!!oldUrl&&!!nextUrl&&oldUrl===nextUrl||!!oldSource&&!!nextSource&&oldSource===nextSource;
    const loaded=!!oldUrl&&previous.complete&&previous.naturalWidth>40&&previous.naturalHeight>60;
    const pending=!!oldUrl&&!previous.complete&&sameSource;
    if(!sameSource||(!loaded&&!pending))continue;
    next.replaceWith(previous);
    card.dataset.d='1';
    delete card.dataset.miss;
    if(loaded){
      previous.classList.add('on');
      card.classList.add('has-poster');
    }else{
      previous.onload=()=>{
        const loadedUrl=previous.getAttribute('src')||'';
        if(!card.isConnected||!loadedUrl)return;
        cachePosterAfterLoad(loadedUrl);
        preparePosterImage(card);
        delete card.dataset.miss;
        posterFailures.delete(key);posterRetries.delete(key);
      };
    }
    posterReusePool.delete(key);
  }
}
function insertCardsMarkup(target,html,position='beforeend'){
  const template=document.createElement('template');
  template.innerHTML=html;
  restorePosterReuse(template.content);
  if(position==='beforebegin')target.parentNode?.insertBefore(template.content,target);
  else target.append(template.content);
}
function stashSectionView(key,list){
  if(!key)return false;
  const grid=view.querySelector('#grid.grid');
  const cardCount=view.querySelectorAll('.card[data-k]').length;
  // Year shelves can contain many rows. Cache compact shelf views only; larger
  // ones keep the existing poster-node reuse path to avoid retaining huge DOM trees.
  if(!grid&&(!cardCount||cardCount>SHELF_VIEW_CACHE_CARD_LIMIT))return false;
  if(grid&&!cardCount)return false;
  const railStates=[...railChunkStates.entries()];
  const fragment=document.createDocumentFragment();
  while(view.firstChild)fragment.appendChild(view.firstChild);
  const cachedGrid=fragment.querySelector('#grid');
  if(cachedGrid)while(cachedGrid.children.length>GRID_VIEW_CACHE_CARD_LIMIT)cachedGrid.lastElementChild.remove();
  const shown=cachedGrid?.children.length||0;
  sectionViewCache.delete(key);
  // The exact result-array reference is stable while its derived-result revision
  // is valid. Keep it instead of mapping/comparing the full list on each switch.
  sectionViewCache.set(key,{fragment,list,shown,mode:viewMode,railStates});
  while(sectionViewCache.size>SECTION_VIEW_CACHE_LIMIT)sectionViewCache.delete(sectionViewCache.keys().next().value);
  return true;
}
function takeSectionView(key,list){
  const entry=sectionViewCache.get(key);
  if(!entry)return null;
  sectionViewCache.delete(key);
  return entry.list===list?entry:null;
}
function syncCachedViewCards(){
  for(const cardEl of view.querySelectorAll('.card[data-k]')){
    const key=cardEl.dataset.k,record=BYKEY.get(key);
    if(!record)continue;
    const rating=Number(record.imdb_rating),known=Number.isFinite(rating)&&rating>0&&rating<=10;
    const ratingClass=known?(rating>=8?'g':rating>=6.5?'m':'l'):'na';
    const badge=cardEl.querySelector('.poster .rt');
    if(badge){badge.className='rt '+ratingClass;badge.textContent=known?'★ '+rating.toFixed(1):'—';}
    const voteCount=votes(record.imdb_votes),voteText=voteCount>0?fmtVotes(voteCount):'—';
    const votesNode=cardEl.querySelector('.meta-votes');
    if(votesNode){votesNode.textContent=voteText+' صوت';votesNode.classList.toggle('na-votes',voteText==='—');}
    const favorite=favorites.has(key),watchedMark=watched.has(key);
    const favoriteButton=cardEl.querySelector('[data-fav]');
    if(favoriteButton){
      favoriteButton.classList.toggle('saved',favorite);
      favoriteButton.textContent=favorite?'♥':'♡';
      favoriteButton.setAttribute('aria-pressed',String(favorite));
      favoriteButton.setAttribute('aria-label',`${favorite?'إزالة من':'إضافة إلى'} المفضلة: ${record.title}`);
    }
    const watchedButton=cardEl.querySelector('[data-watch]');
    if(watchedButton){
      watchedButton.classList.toggle('saved',watchedMark);
      watchedButton.textContent=watchedMark?'✓':'○';
      watchedButton.setAttribute('aria-pressed',String(watchedMark));
      watchedButton.setAttribute('aria-label',`${watchedMark?'إزالة من':'تمييز كـ'} المشاهَد: ${record.title}`);
    }
    cardEl.classList.toggle('is-watched',watchedMark);
    const img=cardEl.querySelector('.poster img');
    if(img?.complete&&img.naturalWidth>40&&img.naturalHeight>60){
      img.classList.add('on');cardEl.classList.add('has-poster');
    }
  }
}

function setCardImdbId(cardOrLink,id){
  if(!/^tt\d{5,12}$/.test(String(id||'')))return;
  const card=cardOrLink?.matches?.('.card')?cardOrLink:cardOrLink?.closest?.('.card')||cardOrLink?.querySelector?.('.card');
  if(!card)return;
  // Keep the verified IMDb ID as metadata only. Poster navigation stays on the site search URL.
  card.dataset.imdbId=id;card.dataset.imdbResolved='1';
}
function showImdbNotice(message){
  let n=document.getElementById('imdbNotice');
  if(!n){n=document.createElement('div');n.id='imdbNotice';n.setAttribute('role','status');n.setAttribute('aria-live','polite');n.style.cssText='position:fixed;z-index:100;right:50%;bottom:22px;transform:translateX(50%);max-width:calc(100vw - 28px);padding:11px 15px;border:1px solid #6a3035;border-radius:10px;background:#191116;color:#fff;font:700 12px/1.6 Segoe UI,Tahoma,sans-serif;text-align:center;box-shadow:0 8px 25px #0008';document.body.appendChild(n)}
  n.textContent=message;n.hidden=false;clearTimeout(showImdbNotice.timer);showImdbNotice.timer=setTimeout(()=>{n.hidden=true},3600);
}
const plotMemo=new Map();
// v36 intentionally ignores all older synopsis caches: several older records were only title-similar, not identity-verified.
const PLOT_CACHE_PREFIX='cinema-plot-ar-v36-identity-verified:';
const plotJobs=new Map();
const plotIdentityMemo=new Map(),wikidataIdentityMemo=new Map();
// One published JSON pack serves every archive tab. Cache Storage keeps the pack on this device;
// it is checked for freshness weekly instead of rebuilding stories from remote providers on every visit.
const SYNOPSIS_CATALOG_CACHE_NAME='cinema-synopsis-catalog-v1';
const SYNOPSIS_CATALOG_CACHE_TTL=7*864e5;
function yieldToMainThread(){
  return new Promise(resolve=>{
    if(typeof window.scheduler?.yield==='function'){
      try{
        window.scheduler.yield().then(resolve,resolve);
        return;
      }catch(e){}
    }
    setTimeout(resolve,0);
  });
}
async function loadSynopsisCatalog(){
  const url=new URL('assets/data/synopsis-catalog.json',document.baseURI).href;
  let cache=null,cachedPayload=null,payload=null;
  try{
    if('caches' in window){
      cache=await caches.open(SYNOPSIS_CATALOG_CACHE_NAME);
      const response=await cache.match(url);
      if(response)cachedPayload=await response.json().catch(()=>null);
    }
  }catch(e){}
  const generatedAt=Date.parse(cachedPayload?.generatedAt||'');
  const cachedAge=Date.now()-generatedAt;
  const cachedFresh=!!cachedPayload&&cachedPayload.schemaVersion===1&&cachedPayload.records&&Number(cachedPayload.recordCount)>0&&
    Number.isFinite(generatedAt)&&cachedAge>=0&&cachedAge<SYNOPSIS_CATALOG_CACHE_TTL;
  if(cachedFresh)payload=cachedPayload;
  else{
    try{
      const response=await fetch(url,{cache:'no-cache'});
      if(response.ok){
        const next=await response.clone().json();
        if(next?.schemaVersion===1&&next.records&&typeof next.records==='object'&&Number(next.recordCount)>0){
          payload=next;
          if(cache)cache.put(url,response.clone()).catch(()=>{});
        }
      }
    }catch(e){}
    if(!payload&&cachedPayload?.schemaVersion===1&&cachedPayload.records)payload=cachedPayload;
  }
  if(!payload)return{loaded:0,stories:0,details:0};
  let loaded=0,stories=0,details=0;
  const entries=Object.entries(payload.records);
  for(let offset=0;offset<entries.length;offset+=120){
    const end=Math.min(entries.length,offset+120);
    for(let index=offset;index<end;index++){
      const [key,entry]=entries[index];
      const record=BYKEY.get(key);
      if(!record||!entry||entry.title!==norm(record.title)||Number(entry.year)!==Number(record.year)||entry.kind!==record.kind)continue;
      const saved=entry.details;
      if(saved&&saved.title===norm(record.title)&&Number(saved.year)===Number(record.year)&&saved.kind===record.kind&&
        Array.isArray(saved.fields)&&saved.fields.length>0&&
        saved.fields.every(field=>field&&typeof field.label==='string'&&typeof field.value==='string')){
        synopsisDetailMemo.set(key,{title:saved.title,year:saved.year,kind:saved.kind,
          savedAt:Number(saved.savedAt)||Date.parse(payload.generatedAt)||Date.now(),fields:saved.fields});
        details++;
      }
      const plot=entry.plot;
      if(plot?.verified===true&&plot.spoilerFree===true&&typeof plot.text==='string'&&plot.text.length>=90&&
        plot.workTitle===norm(record.title)&&Number(plot.workYear)===Number(record.year)&&plot.workKind===record.kind&&
        /^tt\d{5,12}$/.test(String(plot.workId||''))&&/^https:\/\//i.test(String(plot.sourceUrl||''))){
        plotMemo.set(key,plot);
        stories++;
      }
      if(plotMemo.has(key)&&synopsisDetailMemo.has(key)){
        synopsisWarmDone.add(key);
        synopsisWarmQueue.delete(key);
      }
      loaded++;
    }
    if(end<entries.length)await yieldToMainThread();
  }
  if(typeof pumpSynopsisWarm==='function')pumpSynopsisWarm();
  return{loaded,stories,details,generatedAt:payload.generatedAt||null};
}
let synopsisCatalogReady=null;
function ensureSynopsisCatalogReady(){
  if(!synopsisCatalogReady)synopsisCatalogReady=loadSynopsisCatalog().catch(()=>({loaded:0,stories:0,details:0}));
  return synopsisCatalogReady;
}
function exactSynopsisTitle(candidate,list){
  const clean=value=>norm(String(value||'').replace(/\s*\((?:19|20)\d{2}[^)]*\)\s*$/,'').replace(/[’‘]/g,"'"));
  const title=clean(candidate);
  return !!title&&list.some(value=>clean(value)===title);
}
function firstYear(value){const m=String(value||'').match(/(?:19|20)\d{2}/);return m?Number(m[0]):null}
function splitTranslationText(text,maxChars=780){
  const words=String(text||'').replace(/\s+/g,' ').trim().split(' ').filter(Boolean);
  const chunks=[];let current='';
  for(const word of words){const next=current?current+' '+word:word;if(next.length>maxChars&&current){chunks.push(current);current=word}else current=next}
  if(current)chunks.push(current);return chunks;
}
async function translateChunkToArabic(text){
  const params=new URLSearchParams({client:'gtx',sl:'auto',tl:'ar',dt:'t',q:text});
  const translated=await jget('https://translate.googleapis.com/translate_a/single?'+params.toString(),7000);
  if(!Array.isArray(translated?.[0]))return null;
  const out=translated[0].map(part=>Array.isArray(part)?String(part[0]||''):'').join('').trim();
  return out&&/[\u0600-\u06FF]/.test(out)?out:null;
}
async function translatePlotToArabic(text){
  const value=String(text||'').replace(/\s+/g,' ').trim();if(!value)return null;
  const chunks=splitTranslationText(value,1200).slice(0,2);
  const translated=await Promise.all(chunks.map(chunk=>translateChunkToArabic(chunk).catch(()=>null)));
  const joined=translated.filter(Boolean).join(' ').replace(/\s+/g,' ').trim();
  if(translated.some(x=>!x)||!joined||!/[\u0600-\u06FF]/.test(joined))return null;
  return joined;
}
// Provider HTML is parsed in a detached document: nothing in it can load or run.
const inertBody=html=>new DOMParser().parseFromString(String(html||''),'text/html').body;
function cleanSummaryMarkup(html){
  const box=inertBody(html);
  box.querySelectorAll('script,style,sup,.reference,.mw-editsection,.navbox,.vertical-navbox,table,.toc,.infobox,.reflist,.references,.hatnote,.shortdescription,figure,.thumb,.sidebar,.metadata').forEach(n=>n.remove());
  return String(box.textContent||box.innerText||'').replace(/\[[0-9]+\]/g,' ').replace(/\s+/g,' ').trim();
}
function cleanPlotMarkup(html){
  const box=inertBody(html);
  box.querySelectorAll('script,style,sup,.reference,.mw-editsection,.navbox,.vertical-navbox,table,.toc,.infobox,.reflist,.references,.hatnote,.shortdescription,figure,.thumb,.sidebar,.metadata,ul,ol,dl').forEach(n=>n.remove());
  const paragraphs=[...box.querySelectorAll('p')].map(p=>String(p.textContent||'').replace(/\[[0-9]+\]/g,' ').replace(/\s+/g,' ').trim()).filter(Boolean);
  return (paragraphs.length?paragraphs.join(' '):String(box.textContent||box.innerText||'')).replace(/\s+/g,' ').trim();
}
// Remove production/music facts even when a provider accidentally puts them in its synopsis field.
const NON_PLOT_SENTENCE=/\b(soundtrack|film score|original score|musical score|theme song|track listing|music supervisor|orchestral score|sound design)\b|\b(?:music|score) (?:for|in) the (?:film|movie|series)\b|\b(?:music|score|soundtrack) (?:was|is|has been) (?:composed|written|recorded|produced|released|performed|created|featured)\b|\b(?:composed|written|recorded|performed|produced) by [A-Z]\b|\b(album|soundtrack) (?:was|is|has been) released\b|\b(?:music|score) by [A-Z][\w-]+\b|\b(?:songs?) (?:were|are|was|is) (?:written|performed|recorded|released)\b/i;
const EN_STORY_SIGNAL=/\b(follows?|cent(?:er|re)s? on|focuses? on|tells? the story|story of|is forced to|must\s+\w+|tries? to|attempts? to|sets? out to|embarks? on|struggles? to|seeks? to|investigates?|uncovers?|finds? (?:himself|herself|themselves)|becomes? involved|is drawn into|is caught up|after|when|while|as soon as|returns? to|escapes?|survives?|journey|mission|mystery|quest|family|alongside|in order to|set in)\b/i;
const EN_SPOILER_CUES=/\b(eventually|ultimately|in the end|by the end|in the finale|series finale|final battle|final confrontation|it is revealed|is revealed to be|reveals that|turns out to be|it turns out|discovers that|finds out that|learns that|uncovers (?:a|the) secret|the truth about|the killer is|the murderer is|the identity of the|is actually|secretly working|secretly|dies|is killed|gets killed|is murdered|is betrayed|sacrifices himself|sacrifices herself|ends with|ending with|the twist is|plot twist|is responsible for|following the murder of|after killing|his true identity|her true identity)\b/i;
const AR_SPOILER_CUES=/(في النهاية|في نهاية المطاف|في الختام|في الحلقة الأخيرة|في الموسم الأخير|المعركة الأخيرة|المواجهة الأخيرة|النهاية الصادمة|يكشف في النهاية|تكشف في النهاية|يتضح أن|يتبين أن|تكشف الحقيقة|يُكشف أن|يتم الكشف عن|ثم يكتشف|ثم تكتشف|يكتشف(?:ون|ان|ت)?\s+(?:أن|ان|سرًا|سر|حقيقة|مفاجأة|خيانة|هويته|هويتها)|تكتشف(?:ون|ان|ت)?\s+(?:أن|ان|سرًا|سر|حقيقة|مفاجأة|خيانة|هويته|هويتها)|يموت|تَموت|يُقتل|تُقتل|يُغتال|تُغتال|يخون|تخون|ينتهي الأمر|تنتهي القصة|في الحقيقة هو|في الحقيقة هي|يتضح لاحقًا|يتبين لاحقًا|لاحقًا يكتشف|لاحقاً يكتشف)/i;
function removeNonPlotSentences(text){
  const sentences=String(text||'').match(/[^.!?؟]+[.!?؟]+|[^.!?؟]+$/g)||[String(text||'')];
  return sentences.map(s=>s.trim()).filter(s=>s&&!NON_PLOT_SENTENCE.test(s)).join(' ').replace(/\s+/g,' ').trim();
}
function premiseOnly(text,max=1900,cue=EN_SPOILER_CUES){
  const value=String(text||'').replace(/\s+/g,' ').replace(/\[[0-9]+\]/g,'').trim();if(!value)return '';
  const sentences=value.match(/[^.!?؟]+[.!?؟]+|[^.!?؟]+$/g)||[value];
  const safe=[];let used=0;
  for(const raw of sentences){
    const sentence=raw.trim();if(!sentence)continue;
    const hit=cue.exec(sentence);cue.lastIndex=0;
    if(hit){const lead=sentence.slice(0,hit.index).replace(/[,:;–—-]+$/,'').trim();if(!safe.length&&lead.length>=75){safe.push(lead);used+=lead.length}break}
    if(safe.length>=7||used>=max)break;
    const remaining=max-used;
    if(sentence.length>remaining){const part=sentence.slice(0,Math.max(0,remaining-1));const cut=part.lastIndexOf(' ');if(cut>Math.min(100,remaining*.58))safe.push(part.slice(0,cut).replace(/[,:;–—-]+$/,'')+'…');break}
    safe.push(sentence);used+=sentence.length+1;if(safe.length>=7)break;
  }
  return safe.join(' ').replace(/\s+/g,' ').trim();
}
function looksLikeCastOrBiography(text){
  const t=String(text||'').slice(0,600).toLowerCase();
  return /\b(created by|developed by|written by|directed by|starring|featuring|cast includes|the cast includes|is an american actor|is a british actor|is an american filmmaker|based on the life of|biographical film about|is a television series created by|was composed by|soundtrack was|film score was)\b/.test(t);
}
function isNarrativePlot(text){
  const t=String(text||'').trim(),words=t.split(/\s+/).filter(Boolean).length;
  if(t.length<125||words<22||looksLikeCastOrBiography(t))return false;
  if(NON_PLOT_SENTENCE.test(t)&&!EN_STORY_SIGNAL.test(t))return false;
  return EN_STORY_SIGNAL.test(t);
}
/* A synopsis is allowed only after the exact title, premiere year and media type have been tied to one IMDb identity. */
function exactCinemetaIdentity(meta,r,type){
  if(!meta||!exactSynopsisTitle(meta.name||meta.title,names(r)))return false;
  const y=firstYear(meta.releaseInfo||meta.released||meta.year);if(y!==Number(r.year))return false;
  const mt=String(meta.type||'').toLowerCase();
  return !mt||(r.kind==='movie'?mt==='movie':['series','tvseries','tvminiseries'].includes(mt));
}
function exactImdbSuggestion(item,r){
  if(!item||!/^tt\d{5,12}$/.test(String(item.id||'')))return false;
  if(!exactSynopsisTitle(item.l,names(r))||Number(item.y)!==Number(r.year))return false;
  const q=String(item.qid||'').toLowerCase().replace(/[^a-z]/g,'');
  if(!q)return false;
  return r.kind==='movie'?['movie','feature','tvmovie'].includes(q):['tvseries','tvminiseries'].includes(q);
}
async function verifiedPlotIdentity(r){
  const k=KEY(r);if(plotIdentityMemo.has(k))return plotIdentityMemo.get(k);
  const job=(async()=>{
    const type=r.kind==='movie'?'movie':'series';
    const [cm,suggestions]=await Promise.all([
      cinemetaLookup(r).catch(()=>null),
      imdbMatches(r).catch(()=>[])
    ]);
    const strictSuggestions=(suggestions||[]).filter(item=>exactImdbSuggestion(item,r));
    const ids=[...new Set([savedImdbId(k),cm?.id,...strictSuggestions.map(x=>x.id)].filter(id=>/^tt\d{5,12}$/.test(String(id||''))))];
    const rejected=new Set();
    for(const id of ids){
      const record=await cinemetaMetaById(id,type).catch(()=>null);
      if(!record)continue;
      if(exactCinemetaIdentity(record.meta,r,type)){saveImdbId(k,id);return{id,meta:record.meta,metaUrl:record.url,verifiedBy:'Cinemeta'}};
      rejected.add(id);
    }
    const usable=strictSuggestions.filter(item=>!rejected.has(item.id));
    const unique=[...new Set(usable.map(item=>item.id))];
    // Without matching provider metadata, only one exact IMDb search result is safe enough to try against Wikidata.
    if(unique.length===1){saveImdbId(k,unique[0]);return{id:unique[0],meta:null,metaUrl:null,verifiedBy:'IMDb'}};
    return null;
  })().finally(()=>{});
  plotIdentityMemo.set(k,job);
  const result=await job;if(result)plotIdentityMemo.set(k,result);else plotIdentityMemo.delete(k);return result;
}
const cinemetaJobs=new Map();
async function cinemetaMetaById(id,type='movie'){
  if(!/^tt\d{5,12}$/.test(String(id||'')))return null;
  const cacheKey=type+':'+id;if(cinemetaJobs.has(cacheKey))return cinemetaJobs.get(cacheKey);
  const job=(async()=>{
    const url=CINEMETA_BASE+'/meta/'+type+'/'+encodeURIComponent(id)+'.json';
    const data=await jget(url,5200),meta=data?.meta;if(!meta||typeof meta!=='object')return null;
    const returnedId=String(meta.id||meta.imdb_id||meta.imdbId||'');
    if(returnedId&&/^tt\d{5,12}$/.test(returnedId)&&returnedId!==id)return null;
    return{meta,url,id};
  })().finally(()=>cinemetaJobs.delete(cacheKey));
  cinemetaJobs.set(cacheKey,job);return job;
}
async function cinemetaSynopsis(r,identity){
  if(!identity?.id)return null;
  const type=r.kind==='movie'?'movie':'series';
  const record=identity.meta?{meta:identity.meta,url:identity.metaUrl}:await cinemetaMetaById(identity.id,type);
  if(!record||!exactCinemetaIdentity(record.meta,r,type))return null;
  let text=removeNonPlotSentences(cleanSummaryMarkup(record.meta.description||''));
  text=premiseOnly(text,1900,EN_SPOILER_CUES);
  if(!isNarrativePlot(text))return null;
  return{text,url:record.url||(CINEMETA_BASE+'/meta/'+type+'/'+identity.id+'.json'),source:'Cinemeta'};
}
function wikiCleanTitle(title){return String(title||'').replace(/\s*\([^()]*\)\s*$/,'').replace(/\s+/g,' ').trim()}
function wikiArticleUrl(title){return 'https://en.wikipedia.org/wiki/'+encodeURIComponent(String(title||'').replace(/ /g,'_'))}
function claimValues(entity,property){return (entity?.claims?.[property]||[]).map(claim=>claim?.mainsnak?.datavalue?.value).filter(v=>v!==undefined&&v!==null)}
async function wikidataMatchesIMDb(qid,imdbId,r){
  if(!/^Q\d+$/.test(String(qid||'')))return false;
  const key=String(qid);let entity=wikidataIdentityMemo.get(key);
  if(!entity){
    const params=new URLSearchParams({action:'wbgetentities',format:'json',formatversion:'2',origin:'*',ids:key,props:'claims'});
    const data=await jget('https://www.wikidata.org/w/api.php?'+params.toString(),6500);
    entity=data?.entities?.[key]||null;if(entity)wikidataIdentityMemo.set(key,entity);
  }
  // The exact IMDb title ID is the cross-reference; release dates in Wikidata can be territorial.
  return !!entity&&claimValues(entity,'P345').some(value=>String(value)===String(imdbId));
}
async function wikipediaSynopsis(r,identity){
  if(!identity?.id)return null;
  const typeTerm=r.kind==='movie'?'film':'television series';
  for(const name of names(r).slice(0,2)){
    const searchParams=new URLSearchParams({action:'query',format:'json',formatversion:'2',origin:'*',list:'search',srnamespace:'0',srlimit:'8',srsearch:'"'+name+'" '+r.year+' '+typeTerm});
    const search=await jget('https://en.wikipedia.org/w/api.php?'+searchParams.toString(),6500);
    const hits=(search?.query?.search||[]).filter(hit=>exactSynopsisTitle(wikiCleanTitle(hit.title),names(r)));
    for(const hit of hits.slice(0,4)){
      const title=String(hit.title||'');
      const pageParams=new URLSearchParams({action:'query',format:'json',formatversion:'2',origin:'*',prop:'pageprops',ppprop:'wikibase_item',titles:title});
      const pageData=await jget('https://en.wikipedia.org/w/api.php?'+pageParams.toString(),6000);
      const pages=pageData?.query?.pages||[],page=Array.isArray(pages)?pages[0]:Object.values(pages)[0];
      if(!page||page.missing!==undefined||!exactSynopsisTitle(wikiCleanTitle(page.title),names(r)))continue;
      const qid=page.pageprops?.wikibase_item;
      // The article must point to the exact IMDb title ID, not merely share a similar title.
      if(!await wikidataMatchesIMDb(qid,identity.id,r))continue;
      const secParams=new URLSearchParams({action:'parse',format:'json',formatversion:'2',origin:'*',page:String(page.title||title),prop:'sections'});
      const sections=await jget('https://en.wikipedia.org/w/api.php?'+secParams.toString(),6000);
      const plotSection=(sections?.parse?.sections||[]).find(section=>/^(plot|plot summary|premise|synopsis|story)$/i.test(String(section?.line||'').trim()));
      // Never substitute an article introduction, soundtrack, review, or production section for a plot section.
      if(!plotSection)continue;
      const plotParams=new URLSearchParams({action:'parse',format:'json',formatversion:'2',origin:'*',page:String(page.title||title),section:String(plotSection.index),prop:'text'});
      const detail=await jget('https://en.wikipedia.org/w/api.php?'+plotParams.toString(),6500);
      let text=removeNonPlotSentences(cleanPlotMarkup(detail?.parse?.text||''));
      text=premiseOnly(text,1900,EN_SPOILER_CUES);
      if(!isNarrativePlot(text))continue;
      return{text,url:wikiArticleUrl(page.title||title),source:'Wikipedia'};
    }
  }
  return null;
}
function plotCandidateScore(text,source){
  const n=String(text||'').length,count=(String(text||'').match(/[.!?؟]+/g)||[]).length;
  const sourceBonus=source==='Wikipedia'?210:source==='Cinemeta'?150:110;
  return sourceBonus+Math.min(n,1800)+Math.min(count,7)*65+(EN_STORY_SIGNAL.test(String(text||''))?100:0);
}
function fetchPlot(r){
  const k=KEY(r);if(plotMemo.has(k))return Promise.resolve(plotMemo.get(k));if(plotJobs.has(k))return plotJobs.get(k);
  const job=(async()=>{
    await ensureSynopsisCatalogReady();
    if(plotMemo.has(k))return plotMemo.get(k);
    try{
      const raw=localStorage.getItem(PLOT_CACHE_PREFIX+k);
      if(raw){
        const v=JSON.parse(raw),age=Date.now()-Number(v?.t||0);
        const cacheMatches=v?.verified===true&&/^tt\d{5,12}$/.test(String(v.workId||''))&&
          ['Wikipedia','Cinemeta','TVmaze'].includes(v.source)&&v.workTitle===norm(r.title)&&
          Number(v.workYear)===Number(r.year)&&v.workKind===r.kind&&v.text&&/[\u0600-\u06FF]/.test(v.text);
        if(cacheMatches&&age>=0&&age<30*864e5){plotMemo.set(k,v);return v}
      }
    }catch(e){}
    const identity=await verifiedPlotIdentity(r);if(!identity?.id)return null;
    const providers=[()=>cinemetaSynopsis(r,identity),()=>wikipediaSynopsis(r,identity)];
    if(r.kind==='series')providers.push(async()=>{
      const show=await tvmazeShow(r);
      if(!show||!exactSynopsisTitle(show.name,names(r))||firstYear(show.premiered)!==Number(r.year))return null;
      let text=removeNonPlotSentences(cleanSummaryMarkup(show.summary||''));
      text=premiseOnly(text,1900,EN_SPOILER_CUES);
      return isNarrativePlot(text)?{text,url:show.url||('https://www.tvmaze.com/shows/'+show.id),source:'TVmaze'}:null;
    });
    const candidate=await first(providers.map(fn=>Promise.resolve().then(fn).catch(()=>null).then(record=>{
      if(!record?.text)return null;
      const english=premiseOnly(removeNonPlotSentences(record.text),1900,EN_SPOILER_CUES);
      return isNarrativePlot(english)?{...record,english}:null;
    })));
    if(!candidate)return null;
    const translated=await translatePlotToArabic(candidate.english);
    if(!translated)return null;
    const safeArabic=premiseOnly(translated,2450,AR_SPOILER_CUES);
    if(safeArabic.length<90)return null;
    const result={text:safeArabic,sourceUrl:candidate.url,source:candidate.source,t:Date.now(),spoilerFree:true,quality:'identity-verified-editorial',verified:true,workTitle:norm(r.title),workYear:Number(r.year),workKind:r.kind,workId:identity.id};
    plotMemo.set(k,result);try{localStorage.setItem(PLOT_CACHE_PREFIX+k,JSON.stringify(result))}catch(e){}
    return result;
  })().finally(()=>plotJobs.delete(k));
  plotJobs.set(k,job);return job;
}
const synopsisDialog=$('#synopsisDialog');
function renderSynopsisCopy(node,value){
  const text=String(value||'').replace(/\s+/g,' ').trim();
  node.replaceChildren();
  if(!text)return;
  const sentences=text.match(/[^.!?؟]+[.!?؟]+|[^.!?؟]+$/g)||[text];
  for(let i=0;i<sentences.length;i+=2){
    const p=document.createElement('p');
    p.textContent=sentences.slice(i,i+2).join(' ').trim();
    node.appendChild(p);
  }
}
const genreList=r=>String(r.genres||'').split(/\s*[،,]\s*/).filter(Boolean);
function similarOf(r){
  const mine=new Set(genreList(r));
  if(!mine.size)return [];
  const need=Math.min(3,mine.size);
  const basePool=r.netflix?(r.kind==='movie'?NETFLIX_MOVIES:NETFLIX_SERIES):(r.kind==='movie'?MOVIES:SERIES);
  const pool=r.collectionKey==='popularity'
    ?[...POPULARITY_RECORDS.filter(x=>x.kind===r.kind),...ALL.filter(x=>x.kind===r.kind)]
    :basePool;
  const seenTitles=new Set();
  return pool.filter(x=>{
    if(x.kind!==r.kind||KEY(x)===KEY(r))return false;
    const titleKey=norm(x.title);if(!titleKey||seenTitles.has(titleKey))return false;seenTitles.add(titleKey);return true;
  }).map(x=>{
    const g=genreList(x),shared=g.filter(v=>mine.has(v)).length,union=new Set([...mine,...g]).size;
    return{x,shared,score:shared/union*10+(Math.abs(x.year-r.year)<=1?1:0)+Math.min(votes(x.imdb_votes)/2e6,1)+(+x.imdb_rating||0)/10};
  }).filter(o=>o.shared>=need&&o.score>=3.5).sort((a,b)=>b.score-a.score).slice(0,6).map(o=>o.x);
}
function renderSimilar(r){
  const box=$('#synopsisSimilar'),list=$('#simList'),items=similarOf(r);
  list.replaceChildren();box.hidden=!items.length;
  for(const x of items){
    const k=KEY(x),b=document.createElement('button');
    b.type='button';b.className='sim';b.dataset.simKey=k;b.setAttribute('aria-label','عرض تفاصيل '+x.title);
    const ini=(String(x.title).match(/[A-Za-z0-9]/)||['▶'])[0].toUpperCase();
    b.innerHTML=`<span class="sim-poster"><b>${ini}</b><img alt="" width="92" height="138" loading="lazy" decoding="async"></span><span class="sim-t" dir="auto" translate="no">${esc(x.title)}</span><span class="sim-r">${x.imdb_rating===null||x.imdb_rating===undefined?'—':'★&nbsp;'+(+x.imdb_rating).toFixed(1)} · ${x.year}</span>`;
    const img=b.querySelector('img');
    img.addEventListener('load',()=>img.classList.add('on'));
    const c=cached(k);
    if(c?.u)img.src=posterDeliveryUrl(c.u,'card');
    else fetchPoster(x).then(res=>{if(res?.u&&img.isConnected)img.src=posterDeliveryUrl(res.u,'card')}).catch(()=>{});
    list.appendChild(b);
  }
}
function openSynopsisKey(k,triggerButton=null){
  if(!BYKEY.has(k))return;
  const live=view.querySelector(`.card[data-k="${k}"]`);
  openSynopsis(live||{dataset:{k},querySelector:()=>null},triggerButton);
  synopsisDialog.scrollTop=0;
}
let activeSynopsisButton=null,activeSynopsisKey=null;
function closeSynopsis(){
  if(synopsisDialog?.open)synopsisDialog.close();
}
async function openSynopsis(card,button){
  const r=card&&BYKEY.get(card.dataset.k);if(!r||!synopsisDialog)return;
  synopsisExtraExpanded=false;
  synopsisDialog.scrollTop=0;
  if(button)activeSynopsisButton=button;activeSynopsisKey=card.dataset.k;
  const title=$('#synopsisTitle'),meta=$('#synopsisMeta'),genresNode=$('#synopsisGenres');
  const textNode=$('#synopsisText'),poster=$('#synopsisPoster'),posterWrap=$('#synopsisPosterWrap');
  const posterFallback=$('#synopsisPosterFallback');
  const source=$('#synopsisSource');
  const watchLink=$('#synopsisWatch');
  title.textContent=r.title;
  posterWrap.href=egydeadSearchUrl(r);
  posterWrap.setAttribute('aria-label','فتح بحث '+r.title+' في الموقع في تبويب جديد');
  meta.innerHTML=synopsisMetaMarkup(r);
  genresNode.innerHTML=(r.genres||'').split(/[،,]/).map(x=>x.trim()).filter(Boolean).map(x=>`<span>${esc(x)}</span>`).join('');
  const communitySource=$('#synopsisCommunitySource');
  if(communitySource){communitySource.hidden=true;communitySource.removeAttribute('href');}
  const cardImage=card.querySelector('.poster img');
  // HTMLImageElement.src falls back to the document URL when the src attribute is absent;
  // use the actual attribute/cache only so the dialog never tries to display the page as a poster.
  // Cache-fast cards may use a short-lived Blob URL that is revoked after load.
  // Never reuse currentSrc blindly: prefer a stable source/Worker URL and reject blob: URLs.
  const posterCandidates=[
    cardImage?.dataset.posterSourceUrl,
    cardImage?.dataset.posterSrc,
    cardImage?.dataset.posterRequestedUrl,
    cardImage?.getAttribute('src'),
    cached(activeSynopsisKey)?.u
  ];
  const imageUrl=posterCandidates.find(safeImageUrl)||'';
  posterWrap.hidden=false;
  const showPosterFallback=()=>{
    poster.hidden=true;posterFallback.hidden=false;
    const initial=(String(r.title).match(/[A-Za-z0-9؀-ۿ]/)||['▶'])[0].toUpperCase();
    $('#synopsisPosterInitial').textContent=initial;$('#synopsisPosterFallbackTitle').textContent=r.title;
  };
  poster.onerror=null;
  if(imageUrl){
    poster.hidden=false;poster.alt='بوستر '+r.title;posterFallback.hidden=true;
    const deliveredImageUrl=posterDeliveryUrl(imageUrl,'card');
    const requestedSrc=new URL(deliveredImageUrl,location.href).href;
    poster.src=deliveredImageUrl;
    poster.onerror=()=>{if(poster.src===requestedSrc)showPosterFallback()};
  }else{
    poster.removeAttribute('src');poster.alt='';showPosterFallback();
    fetchPoster(r).then(res=>{if(res?.u&&synopsisDialog.open&&activeSynopsisKey===KEY(r)){poster.hidden=false;posterFallback.hidden=true;poster.alt='بوستر '+r.title;poster.src=posterDeliveryUrl(res.u,'card')}}).catch(()=>{});
  }
  textNode.classList.add('loading');textNode.innerHTML='<span class="synopsis-spinner" aria-hidden="true"></span><span>جارٍ التحقق من هوية العمل ومطابقة ملخص القصة…</span>';
  source.hidden=true;source.removeAttribute('href');
  if(communitySource){
    communitySource.hidden=true;communitySource.removeAttribute('href');
    if(r.collectionKey==='popularity'&&r.popSourceUrl){
      communitySource.href=r.popSourceUrl;
      communitySource.textContent='نقاش الجمهور · '+(r.popSourceName||'المصدر')+' ↗';
      communitySource.hidden=false;
    }
  }
  renderSimilar(r);
  const knownId=savedImdbId(KEY(r));
  if(watchLink){
    watchLink.href=imdbWorkUrl(r);
    watchLink.textContent=r.imdb_url?'الموسم الأول على IMDb ↗':knownId?'صفحة IMDb ↗':'بحث IMDb ↗';
    watchLink.setAttribute('aria-label',knownId?'فتح صفحة IMDb لـ '+r.title:'البحث عن '+r.title+' في IMDb');
    watchLink.hidden=false;
  }
  if(!knownId&&!r.imdb_url)resolveImdbId(r).then(id=>{
    if(id&&activeSynopsisKey===KEY(r)&&watchLink){
      watchLink.href=directImdbUrl(id);
      watchLink.textContent='صفحة IMDb ↗';
      watchLink.setAttribute('aria-label','فتح صفحة IMDb لـ '+r.title);
    }
  }).catch(()=>{});
  const extraPanel=$('#synopsisExtra');
  extraPanel.hidden=false;
  const loadingFields=['تاريخ العرض الأول','نوع العمل','المدة / متوسط مدة الحلقة','عدد المواسم','حالة العرض','المخرجون','أبرز الممثلين','بلد الإنتاج / المنشأ','اللغة الأصلية','الشبكة / منصة العرض','وضع Netflix','معرّف IMDb','مصدر التقييم والأصوات','تاريخ تدقيق التقييم','تنبيه جودة البيانات','مصادر التفاصيل'].map(label=>({label,value:'جارٍ التحميل…'}));
  extraPanel.innerHTML=extraMarkup(loadingFields,r);
  loadSupplementalMetadata(r).catch(()=>{});
  if(button){button.setAttribute('aria-expanded','true');button.setAttribute('aria-label','إغلاق القصة '+r.title)}
  if(!synopsisDialog.open){synopsisDialog.showModal();document.body.classList.add('synopsis-lock')}
  $('#synopsisClose')?.focus({preventScroll:true});
  try{
    const result=await fetchPlot(r);
    if(!synopsisDialog.open||activeSynopsisKey!==KEY(r))return;
    textNode.classList.remove('loading');
    if(result?.text)renderSynopsisCopy(textNode,result.text);
    else textNode.textContent=r.kind==='movie'
      ?'لم نعثر على ملخص قصصي موثوق ومطابق لهذا الفيلم حاليًا. لم نضف تفاصيل من عندنا حتى لا نعرض قصة عمل مختلف.'
      :'لم نعثر على ملخص قصصي موثوق وكافٍ لهذا المسلسل حاليًا. لم نضف أحداثًا غير مؤكدة.';
    if(/^https:\/\//i.test(result?.sourceUrl||'')){
      source.href=result.sourceUrl;
      const sourceNames={Cinemeta:'Cinemeta',TVmaze:'TVmaze',Wikipedia:'Wikipedia'};
      source.textContent='مصدر قصة مطابق للعمل: '+(sourceNames[result.source]||'المصدر')+' ↗';
      source.hidden=false;
    }
  }catch(e){
    if(!synopsisDialog.open||activeSynopsisKey!==KEY(r))return;
    textNode.classList.remove('loading');textNode.textContent='تعذّر تحميل ملخص القصة الآن. تحقّق من اتصال الإنترنت ثم حاول مرة أخرى.';
  }
}
synopsisDialog?.addEventListener('close',()=>{
  document.body.classList.remove('synopsis-lock');
  if(activeSynopsisButton?.isConnected){activeSynopsisButton.setAttribute('aria-expanded','false');activeSynopsisButton.setAttribute('aria-label','عرض قصة '+(BYKEY.get(activeSynopsisButton.dataset.details)?.title||'العمل'));activeSynopsisButton.focus({preventScroll:true})}
  activeSynopsisButton=null;activeSynopsisKey=null;
});
synopsisDialog?.addEventListener('click',e=>{
  const similar=e.target.closest('[data-sim-key]');
  if(similar){e.preventDefault();e.stopPropagation();openSynopsisKey(similar.dataset.simKey);return;}
  if(e.target===synopsisDialog)closeSynopsis();
});
$('#synopsisClose')?.addEventListener('click',closeSynopsis);
$('#synopsisExtra')?.addEventListener('click',e=>{
  const button=e.target.closest('[data-extra-toggle]');if(!button)return;
  synopsisExtraExpanded=!synopsisExtraExpanded;
  const secondary=$('#synopsisSecondary');
  if(!secondary){synopsisExtraExpanded=false;return}
  secondary.hidden=!synopsisExtraExpanded;
  button.setAttribute('aria-expanded',String(synopsisExtraExpanded));
  button.innerHTML=`<span>${synopsisExtraExpanded?'عرض أقل':'مزيد من المعلومات'}</span><b aria-hidden="true">${synopsisExtraExpanded?'⌃':'⌄'}</b>`;
});
// Synopsis opens only inside the dedicated dialog after the user presses the compact button.
function card(r,rank,i,prioritize=false){
  const k=KEY(r),c=cached(k),knownPoster=!!safeImageUrl(c?.u),u=knownPoster?c.u:safeImageUrl(r.poster_url)?r.poster_url:'';
  // Static record IDs are validated against title, type and premiere year before becoming direct links.
  const href=egydeadSearchUrl(r);
  const popularityRecord=r.collectionKey==='popularity';
  const ratingKnown=r.imdb_rating!==null&&r.imdb_rating!==undefined&&r.imdb_rating!==''&&Number.isFinite(Number(r.imdb_rating));
  const rt=ratingKnown?Number(r.imdb_rating):null,cls=ratingKnown?(rt>=8?'g':rt>=6.5?'m':'l'):'na';
  const votesKnown=!!r.imdb_votes&&r.imdb_votes!=='—'&&votes(r.imdb_votes)>0;
  const nv=votesKnown?fmtVotes(votes(r.imdb_votes)):'—',saved=favorites.has(k),isW=watched.has(k);
  const ini=(String(r.title).match(/[A-Za-z0-9]/)||['▶'])[0].toUpperCase();
  const displayYear=monthYear(r);
  const rankMarkup=r.popUnranked?'':`<span class="rk">${String(rank).padStart(2,'0')}</span>`;
  // Community cards intentionally use the exact same poster-first card layout as the
  // regular Movies / Series archive. Community evidence stays inside the details dialog.
  const metricMarkup='';
  return `<article class="card${popularityRecord?' popularity-card':''}${isW?' is-watched':''}" data-k="${k}" ${u?'data-d="1"':''}>
<a class="card-link" href="${esc(href)}" target="_blank" rel="noopener noreferrer" referrerpolicy="no-referrer" aria-label="فتح بحث ${esc(r.title)} في الموقع في تبويب جديد">
<div class="poster"><div class="ph" aria-hidden="true"><b>${ini}</b><span>${esc(r.title)}</span></div><img alt="بوستر ${esc(r.title)}" width="342" height="513" loading="${knownPoster||prioritize&&i<2?'eager':'lazy'}" decoding="async" ${knownPoster?'data-poster-known="1"':''} ${prioritize&&i<2?'fetchpriority="high"':knownPoster?'fetchpriority="low"':''} ${u?`src="${esc(posterDeliveryUrl(u,'card'))}" ${isImageWorkerUrl(posterDeliveryUrl(u,'card'))?'crossorigin="anonymous"':''} data-poster-source-url="${esc(u)}" data-poster-src="${esc(u)}"`:''}>
<span class="rt ${cls}">${ratingKnown?'★&nbsp;'+rt.toFixed(1):'—'}</span>${rankMarkup}</div></a>
<div class="cap"><h4 dir="auto" translate="no">${esc(r.title)}</h4><div class="meta-row"><span class="meta-kind">${r.kind==='movie'?'فيلم':'مسلسل'} · ${displayYear}</span><span class="meta-votes${votesKnown?'':' na-votes'}" title="عدد أصوات IMDb">${nv}&nbsp;صوت</span></div>${r.genres?`<p class="gn" title="${esc(r.genres)}">${esc(String(r.genres).replace(/\s*،\s*/g,' · '))}</p>`:''}${metricMarkup}</div>
<div class="acts"><button class="details-toggle" type="button" data-details="${k}" aria-label="${esc('عرض قصة '+r.title)}" aria-expanded="false" aria-controls="synopsisDialog">القصة</button>
<button class="fav-toggle ${saved?'saved':''}" type="button" data-fav="${k}" aria-label="${saved?'إزالة من':'إضافة إلى'} المفضلة: ${esc(r.title)}" aria-pressed="${saved}">${saved?'♥':'♡'}</button>
<button class="fav-toggle watch-toggle ${isW?'saved':''}" type="button" data-watch="${k}" aria-label="${isW?'إزالة من':'تمييز كـ'} المشاهَد: ${esc(r.title)}" aria-pressed="${isW}" title="شاهدته">${isW?'✓':'○'}</button></div>
</article>`;
}
const WATCH_KEY='cinema-archive-watched-v1';
function readWatched(){try{const a=JSON.parse(localStorage.getItem(WATCH_KEY)||'[]');return new Set(Array.isArray(a)?a.filter(x=>typeof x==='string'):[])}catch(e){return new Set()}}
const HIDEW_KEY='cinema-archive-hide-watched-v1';
const ONLYW_KEY='cinema-archive-only-watched-v1';
let onlyWatched=(()=>{try{return localStorage.getItem(ONLYW_KEY)==='1'}catch(e){return false}})();
let watched=readWatched(),hideWatched=(()=>{try{return localStorage.getItem(HIDEW_KEY)==='1'}catch(e){return false}})(),nfOnly=false;
// The same work can be listed in several catalogs; its marks are shared between those copies.
const workKey=r=>r.kind+'|'+norm(r.title)+'|'+r.year;
const twinsOf=(()=>{let groups=null;return k=>{
  if(!groups){groups=new Map();for(const [key,r] of BYKEY){const w=workKey(r);if(!groups.has(w))groups.set(w,[]);groups.get(w).push(key)}}
  const r=BYKEY.get(k);return r?groups.get(workKey(r)):[];
}})();
function setMark(set,k,on){for(const t of twinsOf(k)){if(on)set.add(t);else set.delete(t)}}
// Marks saved before copies were linked are spread to every copy.
function linkSavedMarks(){for(const set of [favorites,watched])for(const k of [...set])setMark(set,k,true)}
// Marks are the only data that cannot be fetched again: when storage is full, drop caches to make room.
function saveMarks(key,set){
  const value=JSON.stringify([...set]);
  try{localStorage.setItem(key,value);return}catch(e){}
  try{
    const caches=[LS,META_CACHE_PREFIX,AGREGARR_CACHE_PREFIX,PLOT_CACHE_PREFIX,IMDB_ID_PREFIX];
    for(const k of Object.keys(localStorage))if(caches.some(p=>k.startsWith(p)))localStorage.removeItem(k);
    localStorage.setItem(key,value);
  }catch(e){showImdbNotice('تعذر الحفظ: تخزين المتصفح ممتلئ أو محظور')}
}
// Another open tab changed the marks: adopt them, so this tab does not overwrite them with its older copy.
addEventListener('storage',e=>{
  if(e.key!==null&&e.key!==FAV_KEY&&e.key!==WATCH_KEY)return;
  favorites=readFavorites();watched=readWatched();linkSavedMarks();
  if(favMode||hideWatched||onlyWatched){render();return}
  view.querySelectorAll('.card[data-k]').forEach(c=>{
    const k=c.dataset.k;
    paintMark(c.querySelector('[data-fav]'),favorites.has(k),'♥','♡','المفضلة',k);
    paintMark(c.querySelector('[data-watch]'),watched.has(k),'✓','○','المشاهَد',k);
    c.classList.toggle('is-watched',watched.has(k));
  });
  updateFavoriteUi();syncExtraFilters();
});
function paintMark(b,on,yes,no,list,k){
  if(!b)return;
  b.classList.toggle('saved',on);b.textContent=on?yes:no;b.setAttribute('aria-pressed',String(on));
  const add=list==='المشاهَد'?'تمييز كـ':'إضافة إلى';
  b.setAttribute('aria-label',`${on?'إزالة من':add} ${list}: ${BYKEY.get(k)?.title||'العمل'}`);
}
function toggleWatched(k,button){
  if(!BYKEY.has(k))return;
  const on=!watched.has(k);setMark(watched,k,on);
  invalidateDerivedResults();
  saveMarks(WATCH_KEY,watched);
  syncExtraFilters();
  [...view.querySelectorAll('[data-watch]')].filter(b=>b.dataset.watch===k).forEach(b=>{
    b.classList.toggle('saved',on);b.textContent=on?'✓':'○';b.setAttribute('aria-pressed',String(on));
    b.setAttribute('aria-label',`${on?'إزالة من':'تمييز كـ'} المشاهَد: ${BYKEY.get(k)?.title||'العمل'}`);
    b.closest('.card')?.classList.toggle('is-watched',on);
  });
  // Instant, render-free: just drop the card in the same frame (no re-layout, no poster reload).
  if(!query.trim()&&((hideWatched&&on)||(onlyWatched&&!on))){
    view.querySelectorAll('.card[data-k]').forEach(c=>{if(c.dataset.k===k)c.remove()});
    if(!view.querySelector('.card'))render();
  }
}
const NFT=(()=>{let s=null;return r=>{if(!s)s=new Set([...NETFLIX_SERIES,...NETFLIX_MOVIES].map(x=>x.kind+'|'+norm(x.title)));return s.has(r.kind+'|'+norm(r.title))}})();
function toggleFavorite(k,button){
  if(!BYKEY.has(k))return;
  const saved=!favorites.has(k);setMark(favorites,k,saved);
  invalidateDerivedResults();
  saveMarks(FAV_KEY,favorites);
  // Outside the favorites view, update only the clicked heart; keep the shelf and scroll position untouched.
  if(!favMode){
    const buttons=[...view.querySelectorAll('[data-fav]')].filter(b=>b.dataset.fav===k);
    (buttons.length?buttons:[button].filter(Boolean)).forEach(b=>{
      b.classList.toggle('saved',saved);
      b.textContent=saved?'♥':'♡';
      b.setAttribute('aria-pressed',String(saved));
      b.setAttribute('aria-label',`${saved?'إزالة من':'إضافة إلى'} المفضلة: ${BYKEY.get(k)?.title||'العمل'}`);
    });
    updateFavoriteUi();
    return;
  }
  // In favorites view the row itself must be refreshed so a removed item disappears.
  render();
}
const secOf=r=>r.collectionKey==='popularity'?'popularity-'+r.kind:r.netflix?'netflix-'+r.kind:r.kind;
const curSection=()=>media==='popularity'?'popularity-'+(popularityMedia==='series'?'series':'movie'):(media==='series'||media==='movie'||media==='netflix-series'||media==='netflix-movie'?media:'series');
const SEC_LABEL={series:'المسلسلات',movie:'الأفلام','netflix-series':'مسلسلات Netflix','netflix-movie':'أفلام Netflix','popularity-series':'مسلسلات الشعبية','popularity-movie':'أفلام الشعبية'};
const watchedKeys=()=>{const c=curSection();return [...watched].filter(k=>{const r=BYKEY.get(k);return r&&secOf(r)===c})};
// What an armed "clear watched" button is about to delete; any change disarms it.
const clearSignature=()=>curSection()+'|'+watchedKeys().join(',');
function disarmClearWatched(){const b=$('#clearWatched');if(!b)return;clearTimeout(b._t);delete b.dataset.armed;b.classList.remove('on')}
function syncExtraFilters(){
  if(onlyWatched&&hideWatched)hideWatched=false;
  const n=$('#nfOnly'),h=$('#hideWatched');
  if(n){n.hidden=favMode||!(media==='series'||media==='movie');n.classList.toggle('on',nfOnly);n.setAttribute('aria-pressed',String(nfOnly));}
  const sectionWatched=watchedKeys().length,cw=$('#clearWatched');
  if(cw?.dataset.armed&&(favMode||cw.dataset.armed!==clearSignature()))disarmClearWatched();
  if(cw&&!cw.dataset.armed){cw.hidden=favMode||!sectionWatched;cw.textContent='✕ إلغاء مشاهدات '+SEC_LABEL[curSection()];}
  // The counters describe the list on screen: the current section, or "my list".
  const wn=favMode?favoriteSource().filter(r=>watched.has(KEY(r))).length:sectionWatched;
  const wc=$('#watchedCount');if(wc)wc.textContent=String(wn);
  const wc2=$('#watchedCount2');if(wc2)wc2.textContent=String(wn);
  const ow=$('#onlyWatched');if(ow){ow.classList.toggle('on',onlyWatched);ow.setAttribute('aria-pressed',String(onlyWatched));}
  if(h){h.classList.toggle('on',hideWatched);h.setAttribute('aria-pressed',String(hideWatched));}
}
function updateFavoriteUi(){
  const b=$('#favoritesToggle');if(!b)return;
  const count=b.querySelector('#favCount');
  if(count)count.textContent=String(new Set([...favorites].filter(k=>BYKEY.has(k)).map(k=>workKey(BYKEY.get(k)))).size);
  b.classList.toggle('on',favMode);
  b.setAttribute('aria-pressed',String(favMode));
}
const RAIL_BATCH_SIZE=18,railChunkStates=new Map();
function rowMarkup(title,items,subtitle=''){
  if(!items.length)return '';
  const id='row-'+Math.random().toString(36).slice(2,9),initialCount=Math.min(items.length,RAIL_BATCH_SIZE);
  if(items.length>initialCount)railChunkStates.set(id,{items,next:initialCount});
  // Horizontal shelves mount the next batch only as the user approaches their end.
  const initial=items.slice(0,initialCount).map((r,i)=>card(r,i+1,i)).join('');
  const sentinel=items.length>initialCount?'<span class="rail-chunk-sentinel" aria-hidden="true"></span>':'';
  // In RTL layout the rightmost control moves back to the right; the left control advances left.
  return `<section class="rail-section"><div class="rail-head"><div><h3>${esc(title)}</h3>${subtitle?`<p>${esc(subtitle)}</p>`:''}</div><div class="rail-controls"><button type="button" data-scroll="1" data-track="${id}" aria-label="تمرير لليمين">›</button><button type="button" data-scroll="-1" data-track="${id}" aria-label="تمرير لليسار">‹</button></div></div><div class="rail-track" id="${id}">${initial}${sentinel}</div></section>`;
}
function mountRailChunk(track){
  const state=railChunkStates.get(track?.id);
  if(!state)return;
  const sentinel=track.querySelector('.rail-chunk-sentinel');
  if(!sentinel){railChunkStates.delete(track.id);return;}
  const from=state.next,end=Math.min(state.items.length,from+RAIL_BATCH_SIZE);
  let html='';
  for(let i=from;i<end;i++)html+=card(state.items[i],i+1,i);
  if(html)insertCardsMarkup(sentinel,html,'beforebegin');
  state.next=end;
  observePosterCards(track.querySelectorAll('.card:not([data-o])'));
  if(end>=state.items.length){sentinel.remove();railChunkStates.delete(track.id);}
  syncRailControls(track.closest('.rail-section'));
}
function yearShelves(list,years){
  // Group once by premiere year, then render each shelf from its own bucket.
  const grouped=new Map();
  for(const record of list){
    if(!grouped.has(record.year))grouped.set(record.year,[]);
    grouped.get(record.year).push(record);
  }
  return years.slice().sort((a,b)=>sortDir==='desc'?b-a:a-b).map(y=>{
    const items=grouped.get(y);
    if(!items?.length)return '';
    items.sort(cmp);
    if(media==='popularity')return rowMarkup(`${isSeriesMedia(media)?'مسلسلات':'أفلام'} ${y}`,items,`${items.length} عمل`);
    const rated=items.filter(r=>r.imdb_rating!==null&&r.imdb_rating!==undefined&&r.imdb_rating!=='');
    const average=rated.length?rated.reduce((sum,r)=>sum+(+r.imdb_rating||0),0)/rated.length:null;
    return rowMarkup(`${isNetflixMedia(media)?'نتفليكس · ':''}${isSeriesMedia(media)?'مسلسلات':'أفلام'} ${y}`,items,`${items.length} عمل · ${average===null?'لا تتوفر تقييمات لكل العناصر':`متوسط التقييم ${average.toFixed(1)}`} · مرتبة حسب ${sortLabel()}`);
  }).join('');
}
function sortLabel(){
  if(media==='popularity'&&sortMode==='votes')return 'ترتيب الإشارة المجتمعية '+(sortDir==='desc'?'تنازليًا':'تصاعديًا');
  const name=sortMode==='community'?'ترشيحات الجمهور':sortMode==='views'?'عدد المشاهدات العالمية':sortMode==='rating'?'تقييم IMDb':sortMode==='date'?'الأحدث':'عدد الأصوات';
  return `${name} ${sortDir==='desc'?'تنازليًا':'تصاعديًا'}`;
}
function popularityToolbarMarkup(){
  const cats=[['all','الكل'],['talked','نقاشات جماهيرية'],['rec','ترشيحات متكررة'],['cult','جمهور وفيّ']];
  return `<div class="pop-control-row" role="group" aria-label="فئات الشعبية العالمية">
    <div class="pop-control-set pop-category-set" role="group" aria-label="نوع الحضور الجماهيري">
      ${cats.map(([key,label])=>`<button type="button" data-pop-category="${key}" class="${popularityCategory===key?'on':''}" aria-pressed="${popularityCategory===key}">${label}</button>`).join('')}
    </div>
  </div>`;
}
function activateGridContent(grid,list,shown){
  const state={grid,list,shown,scheduled:false};
  gridWarmState=state;
  const sentinel=grid.parentElement?.querySelector('#sent');
  if(state.shown<list.length&&'IntersectionObserver' in window&&sentinel){
    chunkIO=new IntersectionObserver(es=>{
      if(es.some(e=>e.isIntersecting)&&state.shown<state.list.length){
        state.shown=mount(grid,state.list,state.shown,limit);
        scheduleGridWarmFill(state);
      }
      if(state.shown>=state.list.length)chunkIO.disconnect();
    },{rootMargin:Math.max(9000,Math.round(innerHeight*10))+'px 0px'});
    chunkIO.observe(sentinel);
  }
  if(state.shown<list.length)scheduleGridWarmFill(state);
  return state;
}
function observeExistingPosterCards(cards){
  for(const cardEl of cards){
    const img=cardEl.querySelector('.poster img');
    if(img?.complete&&img.naturalWidth>40&&img.naturalHeight>60)preparePosterImage(cardEl);
    if(io||posterNearIO||posterViewportIO||posterMetaIO||synopsisWarmIO){
      io?.observe(cardEl);posterNearIO?.observe(cardEl);posterViewportIO?.observe(cardEl);
      posterMetaIO?.observe(cardEl);synopsisWarmIO?.observe(cardEl);
    }else{
      const record=BYKEY.get(cardEl.dataset.k);
      if(record){
        scheduleIMDbMetadata(record,true);
        if(!cardEl.dataset.d)enqueuePosterDiscovery(record,cardEl,0);
        else if(posterDiscoveryDone.has(cardEl.dataset.k))schedulePosterImage(cardEl);
      }
    }
  }
}
function gridContent(list){
  view.insertAdjacentHTML('beforeend','<div class="grid" id="grid"></div><div class="sentinel" id="sent"></div>');
  const grid=$('#grid');
  // Mount only the first screen synchronously. The shared poster/synopsis warmers
  // still process the full list; the remaining card DOM is appended during idle time.
  const shown=mount(grid,list,0,INITIAL_GRID_BATCH_SIZE);
  activateGridContent(grid,list,shown);
}

view.addEventListener('load',e=>{
  if(e.target.tagName!=='IMG')return;
  const card=e.target.closest('.card');
  if(card){
    preparePosterImage(card);
    delete e.target.dataset.posterPausedUrl;delete e.target.dataset.posterCanceling;
    const k=card.dataset.k;
    posterFailures.delete(k);posterRetries.delete(k);
    delete card.dataset.err;delete card.dataset.miss;
  }
},true);
view.addEventListener('error',async e=>{
  const img=e.target;if(img.tagName!=='IMG')return;
  if(img.dataset.posterCanceling==='1'&&!img.getAttribute('src'))return;
  const el=img.closest('.card');if(!el)return;
  const k=el.dataset.k,r=BYKEY.get(k),n=+(el.dataset.err||0);
  el.classList.remove('has-poster');img.classList.remove('on');
  const failedUrl=img.dataset.posterActiveUrl||img.dataset.posterRequestedUrl||img.getAttribute('src')||img.currentSrc||'';
  releasePosterImage(el,failedUrl);

  // A Worker failure does not mean the poster itself is broken. Retry the
  // original allowlisted source directly before trying other poster providers.
  if(isImageWorkerUrl(failedUrl)){
    const original=img.dataset.posterSourceUrl||'';
    if(safeImageUrl(original)){
      invalidatePosterResource(failedUrl);
      img.classList.remove('on');
      schedulePosterImage(el,original,true);
      return;
    }
  }

  // Do not poison a URL or burn retry attempts while the browser is offline.
  if(!navigator.onLine){
    el.dataset.miss='1';delete el.dataset.d;delete el.dataset.q;
    retryLater(el);
    return;
  }
  rememberPosterFailure(k,failedUrl);
  el.dataset.err=n+1;

  // A record-specific fallback gets first chance, but a broken supplied URL must
  // never prevent the resolver from trying other trusted poster providers.
  if(r&&safeImageUrl(r.poster_url)){
    const fallbacks=Array.isArray(r.poster_fallbacks)?r.poster_fallbacks.filter(safeImageUrl):[];
    const next=fallbacks[n];
    if(next&&!failedPosterSet(k).has(next)){
      remember(k,{u:next,f:next,id:null,src:'Verified poster fallback'});
      img.dataset.posterSourceUrl=next;
      img.classList.remove('on');schedulePosterImage(el,next);return;
    }
  }

  const c=cached(k);
  if(n===0&&c?.f&&c.f!==failedUrl&&!failedPosterSet(k).has(c.f)){
    img.dataset.posterSourceUrl=c.f;
    schedulePosterImage(el,c.f);return;
  }
  if(n<=2){
    let alt=null;
    try{alt=await altPoster(r,failedPosterSet(k))}catch(x){}
    if(!img.isConnected)return;
    if(alt?.u&&!failedPosterSet(k).has(alt.u)){
      remember(k,alt);img.dataset.posterSourceUrl=alt.u;
      img.classList.remove('on');schedulePosterImage(el,alt.u);return;
    }
  }
  img.classList.remove('on');img.removeAttribute('src');el.dataset.miss='1';remember(k,null);retryLater(el);
},true);

function retryMissingPosters(){
  posterFailures.clear();
  for(const el of view.querySelectorAll('.card[data-miss="1"]')){
    if(!el.isConnected)continue;
    const key=el.dataset.k,record=BYKEY.get(key);
    if(!record)continue;
    posterRetries.delete(key);
    delete el.dataset.miss;delete el.dataset.d;delete el.dataset.q;delete el.dataset.err;
    if(io){io.unobserve(el);io.observe(el)}
    else enqueuePosterDiscovery(record,el,0);
  }
  pump();
}
window.addEventListener('online',()=>setTimeout(retryMissingPosters,250));

function observePosterCards(cards){
  for(const cardEl of cards){
    if(cardEl.dataset.o==='1')continue;
    cardEl.dataset.o='1';
    const record=BYKEY.get(cardEl.dataset.k);
    if(io||posterNearIO||posterViewportIO||posterMetaIO||synopsisWarmIO){
      io?.observe(cardEl);posterNearIO?.observe(cardEl);posterViewportIO?.observe(cardEl);posterMetaIO?.observe(cardEl);synopsisWarmIO?.observe(cardEl);
    }else if(record){
      scheduleIMDbMetadata(record,true);
      if(!cardEl.dataset.d)enqueuePosterDiscovery(record,cardEl,0);
      else if(posterDiscoveryDone.has(cardEl.dataset.k))schedulePosterImage(cardEl);
    }
  }
}
function mount(grid,list,from,batchSize=limit){
  const end=Math.min(list.length,from+batchSize),firstNew=grid.children.length;
  let html='';for(let i=from;i<end;i++)html+=card(list[i],i+1,i,true);
  insertCardsMarkup(grid,html);
  const added=[];
  for(let i=firstNew;i<grid.children.length;i++){
    const el=grid.children[i];
    if(el.matches('.card:not([data-o])'))added.push(el);
  }
  observePosterCards(added);
  return end;
}
function resetPosters(){
  cancelGridWarmFill();
  // Detach viewport observers, but do not throw away background catalog work.
  // The poster and synopsis queues are keyed by stable work IDs and remain useful
  // when the user moves between Series, Movies, Netflix and Popularity.
  synopsisWarmIO?.disconnect();
  if(io)io.disconnect();
  if(posterNearIO)posterNearIO.disconnect();
  if(posterViewportIO)posterViewportIO.disconnect();
  if(posterMetaIO)posterMetaIO.disconnect();
  railChunkStates.clear();
  // Only DOM-bound image slots are reset. Background poster assets and discovery
  // requests continue and can populate the shared cache while another tab is visible.
  posterImageQueue.clear();
  posterImageActive.clear();
  if(posterImageTimer){clearTimeout(posterImageTimer);posterImageTimer=0}
  posterImageNextAt=0;
}
let chunkIO=null,gridWarmState=null,gridWarmIdleId=0,gridWarmTimer=0;
const GRID_WARM_BATCH_SIZE=90;
function cancelGridWarmFill(){
  if(gridWarmIdleId&&'cancelIdleCallback' in window)cancelIdleCallback(gridWarmIdleId);
  if(gridWarmTimer)clearTimeout(gridWarmTimer);
  gridWarmIdleId=0;gridWarmTimer=0;gridWarmState=null;
}
function scheduleGridWarmFill(state=gridWarmState){
  if(!state||state!==gridWarmState||state.scheduled||state.shown>=state.list.length)return;
  state.scheduled=true;
  const run=deadline=>{
    gridWarmIdleId=0;gridWarmTimer=0;state.scheduled=false;
    if(state!==gridWarmState||!state.grid.isConnected)return;
    let chunks=0;
    do{
      state.shown=mount(state.grid,state.list,state.shown,GRID_WARM_BATCH_SIZE);
      chunks++;
    }while(state.shown<state.list.length&&chunks<2&&(deadline?.didTimeout||deadline?.timeRemaining?.()>10));
    if(state.shown>=state.list.length){
      if(chunkIO)chunkIO.disconnect();
      return;
    }
    scheduleGridWarmFill(state);
  };
  if('requestIdleCallback' in window)gridWarmIdleId=requestIdleCallback(run,{timeout:260});
  else gridWarmTimer=setTimeout(()=>run({didTimeout:true,timeRemaining:()=>0}),40);
}
function stateHash(){
  const p=new URLSearchParams();
  if(media!=='series')p.set('t',media);
  if(media==='popularity'&&popularityMedia!=='movie')p.set('pm',popularityMedia);
  if(media==='popularity'&&popularityCategory!=='all')p.set('pc',popularityCategory);
  const linkYear=favMode?yearBeforeFavorites:year;
  if(linkYear!=='all')p.set('y',String(linkYear));
  if(sortMode!=='votes')p.set('s',sortMode);
  if(viewMode!=='grid')p.set('v',viewMode);
  if(sortDir!=='desc')p.set('d',sortDir);
  if(genres.size)p.set('g',[...genres].join(','));
  if(query.trim())p.set('q',query.trim());
  if(minRating)p.set('r',String(minRating));
  if(nfOnly)p.set('n','1');
  return p.toString();
}
function saveHash(){
  const h=stateHash();
  try{history.replaceState(null,'',h?'#'+h:location.pathname+location.search)}catch(e){}
}
function readHash(){
  const p=new URLSearchParams(location.hash.slice(1));
  if(['movie','netflix-series','netflix-movie','popularity'].includes(p.get('t')))media=p.get('t');
  if(['movie','series'].includes(p.get('pm')))popularityMedia=p.get('pm');
  if(['all','talked','rec','cult'].includes(p.get('pc')))popularityCategory=p.get('pc');
  if(p.get('y')==='all')year='all';else{
    const y=+p.get('y');
    const yearExists=[SERIES,MOVIES,NETFLIX_SERIES,NETFLIX_MOVIES,POPULARITY_RECORDS].some(list=>list.some(item=>item.year===y));
    if(Number.isInteger(y)&&yearExists)year=y;
  }
  if(['votes','rating','date'].includes(p.get('s')))sortMode=p.get('s');
  else if(['views','community'].includes(p.get('s')))sortMode='votes';
  if(p.get('v')==='shelves')viewMode='shelves';
  if(p.get('d')==='asc')sortDir='asc';
  const allowedGenres=new Set(GEN.map(([label])=>label));
  (p.get('g')||'').split(',').filter(g=>allowedGenres.has(g)).forEach(g=>genres.add(g));
  const rr=+p.get('r');if([6,7,8,9].includes(rr))minRating=rr;
  if(media==='popularity'&&!['votes','rating','date'].includes(sortMode))sortMode='votes';
  nfOnly=p.get('n')==='1';
  query=p.get('q')||'';
}
const nfOnlyApplies=()=>nfOnly&&!favMode&&(media==='series'||media==='movie');
// Everything that can hide titles, listed above the results with a way to switch it off.
function activeFilters(){
  const list=[...genres].map(g=>({label:g,off:()=>genres.delete(g)}));
  if(media==='popularity'&&!favMode&&popularityCategory!=='all')list.push({label:COMMUNITY_CATEGORY_LABELS[popularityCategory],off:()=>{popularityCategory='all'}});
  if(minRating)list.push({label:`IMDb ${minRating}+`,off:()=>{minRating=0}});
  if(nfOnlyApplies())list.push({label:'المتاح على Netflix فقط',off:()=>{nfOnly=false}});
  if(hideWatched)list.push({label:'إخفاء ما شاهدته',off:()=>{hideWatched=false;saveWF()}});
  if(onlyWatched)list.push({label:'المشاهَد فقط',off:()=>{onlyWatched=false;saveWF()}});
  return list;
}
function renderActiveFilters(){
  const box=$('#activeFilters'),list=query.trim()?[]:activeFilters();
  box.hidden=!list.length;
  if(!list.length){box.replaceChildren();return}
  const button=(text,className,label,run)=>{
    const b=document.createElement('button');b.type='button';b.className=className;b.textContent=text;b.setAttribute('aria-label',label);
    b.onclick=()=>{run();syncChips();syncRating();render();(box.querySelector('button')||$('#q')).focus({preventScroll:true})};
    return b;
  };
  const title=document.createElement('b');title.textContent='فلاتر مفعّلة:';
  box.replaceChildren(title,
    ...list.map(f=>button(f.label+' ✕','af-chip','إلغاء الفلتر: '+f.label,f.off)),
    button('مسح الكل','af-clear','مسح كل الفلاتر',()=>activeFilters().forEach(f=>f.off())));
}
// A chip matches a whole genre or its sub-genres ("رعب" includes "رعب نفسي"), never part of
// another name: "علمي" and "خيال" are not "خيال علمي".
const hasGenre=(r,g)=>virtualGenres(r).includes(g)||String(r.genres||'').split(/[،,]/).some(part=>{
  const name=part.trim();return name===g||(g!=='خيال'&&name.startsWith(g+' '));
});
/* Keep keyboard focus on the selected year while render() rebuilds the rail.
   Hold the results height across consecutive year changes and use one measured
   document scroll after the replacement heading has been laid out. */
let yearScrollSequence=0,yearScrollTimer=0,yearScrollFinish=null;
function selectYear(y){
  const sequence=++yearScrollSequence;
  const keepHeightReservation=Boolean(yearScrollFinish||yearScrollTimer);
  if(yearScrollTimer){clearTimeout(yearScrollTimer);yearScrollTimer=0;}
  if(yearScrollFinish){window.removeEventListener('scrollend',yearScrollFinish);yearScrollFinish=null;}
  if(!keepHeightReservation)view.style.minHeight='';

  const pinned=parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--bar-h'))||0;
  const rect=view.getBoundingClientRect();
  // Keep the previous results footprint while replacing cards below the header.
  if(rect.top<pinned+8&&!view.style.minHeight)view.style.minHeight=view.offsetHeight+'px';

  const restoreYearFocus=rail.contains(document.activeElement);
  // The focused button is replaced by render(), so move focus to its stable parent.
  if(restoreYearFocus)rail.focus({preventScroll:true});

  year=y;
  render(true);

  // Restore keyboard focus to the newly-created selected button without scrolling.
  if(restoreYearFocus)rail.querySelector('.yr.on')?.focus({preventScroll:true});

  // Wait for layout to commit, then measure the new heading rather than stale DOM.
  requestAnimationFrame(()=>requestAnimationFrame(()=>{
    if(sequence!==yearScrollSequence)return;
    const resultsStart=view.querySelector('.yhead')||view;
    const headerOffset=parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--bar-h'))||0;
    const targetTop=Math.max(0,window.scrollY+resultsStart.getBoundingClientRect().top-headerOffset-12);
    const reduce=matchMedia('(prefers-reduced-motion: reduce)').matches;
    let done=false;
    const finish=()=>{
      if(done||sequence!==yearScrollSequence)return;
      done=true;
      window.removeEventListener('scrollend',finish);
      if(yearScrollFinish===finish)yearScrollFinish=null;
      if(yearScrollTimer){clearTimeout(yearScrollTimer);yearScrollTimer=0;}
      view.style.minHeight='';
    };
    yearScrollFinish=finish;
    window.addEventListener('scrollend',finish);
    yearScrollTimer=setTimeout(finish,3500);
    window.scrollTo({top:targetTop,behavior:reduce?'instant':'smooth'});
    if(Math.abs(window.scrollY-targetTop)<2)requestAnimationFrame(finish);
  }));
}
function render(skipSectionViewCache=false){
  const globalSearch=query.trim().length>0;
  const selectedGenres=[...genres];
  const resultKey=resultCacheKey(globalSearch);
  const viewKey=sectionViewCacheKey(globalSearch);
  // Year changes bypass detached view snapshots to rebuild from current filters;
  // section navigation continues to reuse cached views for fast switching.
  const cachedCurrentView=!skipSectionViewCache&&lastRenderedViewKey&&lastRenderedViewKey!==viewKey
    ?stashSectionView(lastRenderedViewKey,activeList):false;
  if(!cachedCurrentView)capturePosterReuse();
  resetPosters();if(chunkIO){chunkIO.disconnect();chunkIO=null}
  $('#main').classList.remove('popularity-layout');
  $('.year-nav').hidden=globalSearch;$('.filter-sidebar').hidden=false;$('#zip').hidden=false;$('.archive-data-note').hidden=false;$('#pager').hidden=false;
  const searching=globalSearch||genres.size>0||minRating>0;
  let resultData=derivedResultCache.get(resultKey);
  if(resultData){
    derivedResultCache.delete(resultKey);
    derivedResultCache.set(resultKey,resultData);
  }else{
    const src=globalSearch?globalSearchSource():favMode?favoriteSource():sourceForMedia(media);
    // Keep a zero-result selected year visible instead of silently jumping to All.
    const baseYears=favMode&&!globalSearch?src.map(r=>r.year):yearsOf(media);
    const years=[...new Set([...baseYears,...(year==='all'?[]:[year])])]
      .sort((a,b)=>sortDir==='desc'?b-a:a-b);
    const terms=norm(query).split(' ').filter(Boolean);
    const filteredAcrossYears=src.filter(r=>{
      if(!globalSearch&&nfOnlyApplies()&&!NFT(r))return false;
      if(!globalSearch&&hideWatched&&watched.has(KEY(r)))return false;
      if(!globalSearch&&onlyWatched&&!watched.has(KEY(r)))return false;
      if(!globalSearch&&minRating&&(+r.imdb_rating||0)<minRating)return false;
      if(!globalSearch&&selectedGenres.length&&!selectedGenres.every(g=>hasGenre(r,g)))return false;
      if(terms.length){const h=haystack(r);if(!terms.every(t=>h.includes(t)))return false;}
      return true;
    });
    const list=filteredAcrossYears
      .filter(r=>globalSearch||year==='all'||r.year===year)
      .sort(cmp);
    const yearCounts=new Map();
    for(const record of filteredAcrossYears)yearCounts.set(record.year,(yearCounts.get(record.year)||0)+1);
    const availableYears=[...yearCounts.keys()].sort((a,b)=>a-b);
    resultData={years,filteredAcrossYears,list,yearCounts,availableYears,warmupsQueued:false};
    derivedResultCache.set(resultKey,resultData);
    if(derivedResultCache.size>20)derivedResultCache.delete(derivedResultCache.keys().next().value);
  }
  const {years,filteredAcrossYears,list,yearCounts,availableYears}=resultData;
  activeList=list;
  currentAvailableYears=availableYears;
  saveHash();
  syncExtraFilters();
  renderActiveFilters();

  // Keep the year selector available while genre/search filters are active,
  // so users can combine (for example) 2013 + Action.
  rail.style.display='flex';
  $('#pager').style.display=(globalSearch||favMode||year==='all')?'none':'flex';

  let head='';
  const filterSummary=[
    globalSearch?'كل السنوات وكل الأقسام':(year==='all'?'كل السنوات':String(year)),
    !globalSearch&&selectedGenres.length?selectedGenres.join(' + '):'',
    !globalSearch&&minRating?`★ ${minRating}+`:'',
    query.trim()?`بحث: ${query.trim()}`:''
  ].filter(Boolean).join(' · ');
  const mediaLabel=globalSearch?'كل المكتبة (أفلام ومسلسلات وNetflix والشعبية)':media==='popularity'?(isSeriesMedia(media)?'المسلسلات ذات الشعبية العالمية':'الأفلام ذات الشعبية العالمية'):isNetflixMedia(media)?(isSeriesMedia(media)?'مسلسلات نتفليكس':'أفلام نتفليكس'):(isSeriesMedia(media)?'المسلسلات':'الأفلام');
  // The average is only displayed for one selected year. Do not scan the
  // complete archive again while switching sections in the all-years view.
  let avg=null;
  if(year!=='all'){
    let ratingTotal=0,ratingCount=0;
    for(const record of list){
      if(record.imdb_rating===null||record.imdb_rating===undefined||record.imdb_rating==='')continue;
      ratingTotal+=Number(record.imdb_rating)||0;ratingCount++;
    }
    if(ratingCount)avg=ratingTotal/ratingCount;
  }

  const showingFavorites=favMode&&!globalSearch;
  if(showingFavorites){
    $('#count').textContent=`${list.length} عمل في المفضلة`;
    head=`<div class="yhead"><div><h2>قائمة المفضلة</h2><p>${esc(filterSummary)} · كل الأقسام · ${sortLabel()}</p></div></div>`;
  }else if(searching||query.trim()){
    const title=globalSearch?'نتائج البحث في كل المكتبة':(year==='all'?'نتائج التصفية':`نتائج ${year}`);
    $('#count').textContent=`${list.length} نتيجة · ${mediaLabel}`;
    head=`<div class="yhead">${!globalSearch&&year!=='all'?`<span class="big" aria-hidden="true">${year}</span>`:''}<div><h2>${title}</h2><p>${mediaLabel} · ${esc(filterSummary)} · ${sortLabel()}</p></div></div>`;
  }else{
    $('#count').textContent=year==='all'?`${list.length} عمل ${media==='popularity'?'في الشعبية العالمية':isNetflixMedia(media)?'في نتفليكس':'في الأرشيف'}`:`${list.length} ${isSeriesMedia(media)?'مسلسلًا':'فيلمًا'} في ${year}`;
    head=year==='all'
      ? `<div class="yhead"><div><h2>${media==='popularity'?'الشعبية العالمية':isNetflixMedia(media)?'دليل مكتبة Netflix':'الأرشيف الكامل'}</h2><p>${mediaLabel} حسب سنة العرض الأولى · ${sortLabel()}</p></div></div>`
      : `<div class="yhead"><span class="big" aria-hidden="true">${year}</span><div><h2>${mediaLabel} ${year}</h2><p>${sortLabel()}${year===new Date().getFullYear()?' · العام الجاري — تتحدّث القائمة مع صدور الأعمال':''}</p></div>${avg===null?'':`<div class="avg"><b>★ ${avg.toFixed(1)}</b><span>متوسط التقييم</span></div>`}</div>`;
  }

  if(media==='popularity'&&!globalSearch&&!favMode)head+=popularityToolbarMarkup();
  const allButton=document.createElement('button');
  allButton.type='button';allButton.className='yr yr-all'+(year==='all'?' on':'');
  if(year==='all')allButton.setAttribute('aria-current','true');
  const filteredTotal=filteredAcrossYears.length;
  allButton.innerHTML=`<b>الكل</b><small>${filteredTotal} عمل</small>`;
  allButton.onclick=()=>selectYear('all');
  const railLeft=rail.scrollLeft;
  rail.replaceChildren(allButton,...years.map(y=>{
    const b=document.createElement('button');b.type='button';b.className='yr'+(y===year?' on':'');
    if(y===year)b.setAttribute('aria-current','true');
    const count=yearCounts.get(y)||0;
    b.innerHTML=`<b>${y}</b><small>${count} عمل</small>`;
    // A selected year remains selectable/visible across media switches, even when
    // the target collection has no records for that year.
    b.disabled=count===0&&y!==year;
    b.onclick=()=>selectYear(y);
    return b;
  }));
  rail.scrollLeft=railLeft;
  const active=rail.querySelector('.on');
  if(active){
    const a=active.getBoundingClientRect(),c=rail.getBoundingClientRect();
    rail.scrollBy({left:(a.left+a.width/2)-(c.left+c.width/2),behavior:(railReady&&!matchMedia('(prefers-reduced-motion: reduce)').matches)?'smooth':'auto'});
  }
  railReady=true;
  // The pager mirrors the year strip: the right button goes to the year on the right of the
  // current one in the strip, the left button to the one on its left (RTL, strip order = sort order).
  pagerRight=null;pagerLeft=null;
  const yi=years.indexOf(year),avail=y=>currentAvailableYears.includes(y);
  if(year!=='all'&&yi>=0){
    for(let i=yi-1;i>=0;i--)if(avail(years[i])){pagerRight=years[i];break}
    for(let i=yi+1;i<years.length;i++)if(avail(years[i])){pagerLeft=years[i];break}
  }
  const prevYear=pagerRight,nextYear=pagerLeft;
  $('#pPrev').disabled=!pagerRight;$('#pNext').disabled=!pagerLeft;
  $('#pPrevL').textContent=pagerRight??'—';$('#pNextL').textContent=pagerLeft??'—';
  $('#pPrevS').textContent=sortDir==='desc'?'→ السنة الأحدث':'→ السنة الأقدم';
  $('#pNextS').textContent=sortDir==='desc'?'السنة الأقدم ←':'السنة الأحدث ←';
  if(media==='movie'&&year!=='all'){
    const warmMovieYears=()=>[prevYear,nextYear].forEach(y=>y&&movieYear(y));
    if(typeof window.requestIdleCallback==='function')window.requestIdleCallback(warmMovieYears,{timeout:3000});
    else setTimeout(warmMovieYears,250);
  }

  if(!list.length){
    const emptyTitle=showingFavorites?'لا توجد أعمال محفوظة تطابق الاختيارات':onlyWatched?'لم تعلّم أي عمل كمشاهَد في هذا القسم بعد':hideWatched?'شاهدت كل الأعمال المطابقة':'لا توجد نتائج مطابقة';
    view.innerHTML=head+`<div class="empty"><b>${emptyTitle}</b>${showingFavorites?'اضغط ♡ على أي كارت لإضافته، أو غيّر السنة وامسح الفلاتر.':onlyWatched?'اضغط ○ على أي كارت لتعليمه، أو أوقف «المشاهَد فقط».':hideWatched?'أوقف «إخفاء ما شاهدته» لرؤيتها مجددًا.':'جرّب اختيار سنة أخرى أو امسح أحد فلاتر النوع أو البحث.'}</div>`;
    posterReusePool=null;
    lastRenderedViewKey=viewKey;
    updateFavoriteUi();return;
  }

  const cachedSectionView=skipSectionViewCache?null:takeSectionView(viewKey,list);
  if(cachedSectionView){
    view.replaceChildren(cachedSectionView.fragment);
    railChunkStates.clear();
    for(const [id,state] of cachedSectionView.railStates||[])railChunkStates.set(id,state);
    syncCachedViewCards();
    observeExistingPosterCards(view.querySelectorAll('.card[data-k]'));
    if(cachedSectionView.mode==='grid')activateGridContent($('#grid'),list,cachedSectionView.shown);
  }else{
    view.innerHTML=head;
    if(viewMode==='grid'){
      gridContent(list);
    }else if(year==='all'&&!favMode){
      // In all-years mode, the filtered results are regrouped into their
      // original premiere-year shelves. Each title still appears only once.
      insertCardsMarkup(view,yearShelves(list,years));
    }else if(favMode){
      insertCardsMarkup(view,rowMarkup('أعمالك المحفوظة',list,`${list.length} عمل · ${filterSummary} · ${sortLabel()}`));
    }else{
      insertCardsMarkup(view,rowMarkup(`${mediaLabel} ${year}`,list,`${list.length} عمل · ${filterSummary} · ${sortLabel()}`));
    }
  }

  if(!resultData.warmupsQueued){
    resultData.warmupsQueued=true;
    // Let the browser paint the newly selected section before seeding the
    // session-wide background queues across the entire catalog.
    const queuePosterWarmup=()=>startPosterCatalogWarmup(list);
    const queueSynopsisWarmup=()=>startSynopsisCatalogWarmup(list);
    requestAnimationFrame(()=>{
      if('requestIdleCallback' in window){
        requestIdleCallback(queuePosterWarmup,{timeout:1200});
        // Story hydration is intentionally lower priority than poster discovery and first interaction.
        setTimeout(()=>requestIdleCallback(queueSynopsisWarmup,{timeout:3000}),1200);
      }else{
        setTimeout(queuePosterWarmup,0);
        setTimeout(queueSynopsisWarmup,1800);
      }
    });
  }
  observePosterCards(view.querySelectorAll('.card:not([data-o])'));
  posterReusePool=null;
  lastRenderedViewKey=viewKey;
  syncRailControls(view);
  updateFavoriteUi();
}
/* ================= controls ================= */
function syncMediaTabs(){
  for(const [id,mode] of [['mS','series'],['mM','movie'],['mN','netflix']]){
    const b=$('#'+id),on=mode==='netflix'?isNetflixMedia(media):media===mode;
    b.classList.toggle('on',on);b.setAttribute('aria-pressed',String(on));
  }
  const popularity=media==='popularity',popButton=$('#mP');
  popButton.classList.toggle('on',popularity);popButton.setAttribute('aria-pressed',String(popularity));
  const n=isNetflixMedia(media),pop=media==='popularity';$('#netflixMode').hidden=!n;$('#popularityMode').hidden=!pop;
  $('#nfSeries').classList.toggle('on',media==='netflix-series');$('#nfMovies').classList.toggle('on',media==='netflix-movie');
  $('#nfSeries').setAttribute('aria-pressed',String(media==='netflix-series'));$('#nfMovies').setAttribute('aria-pressed',String(media==='netflix-movie'));
  $('#pmMovies').classList.toggle('on',pop&&popularityMedia==='movie');$('#pmSeries').classList.toggle('on',pop&&popularityMedia==='series');
  $('#pmMovies').setAttribute('aria-pressed',String(pop&&popularityMedia==='movie'));$('#pmSeries').setAttribute('aria-pressed',String(pop&&popularityMedia==='series'));
  $('.year-nav').hidden=query.trim().length>0;$('#main').classList.remove('popularity-layout');
  $('.filter-sidebar').hidden=false;$('#zip').hidden=false;$('.archive-data-note').hidden=false;$('#pager').hidden=false;
  const note=$('.archive-data-note');
  if(note)note.innerHTML=popularity?'<b>منهجية الشعبية الجماهيرية:</b> هذا القسم مكمل للأرشيف ولا يعيد الأعمال الموجودة فيه. الاختيار لا يعتمد على تقييم IMDb أو عدد الأصوات أو مشاهدات منصة واحدة؛ بل على حضور العمل في نقاشات مجتمعات السينما والمسلسلات، وتكرار ترشيحه، ووجود جمهور وفيّ له، مع تنويع الدول واللغات. الترتيب الافتراضي تحريري بحسب فئة الإشارة: النقاشات الجماهيرية (3)، ثم الترشيحات المتكررة (2)، ثم الجمهور الوفي (1)، ثم ترتيب الإدراج داخل الفئة؛ وهذه أوزان تصنيفية وليست إحصاءً لعدد مرات الذكر. روابط المصادر على البطاقات تقود إلى نقاشات المجتمع المستخدمة كإشارات اختيار؛ وهي عينة وليست إحصاءً شاملًا لكل الإنترنت.':archiveNoteMarkup;
  syncSortControls();
  $('#q').placeholder='ابحث عن فيلم أو مسلسل…';
}
function setMedia(m){
  const leavingFavorites=favMode;setFavMode(false);
  if(m===media){if(leavingFavorites)render();return}
  if(m==='popularity'){
    archiveReturnState={year,sortMode,minRating,sortDir,viewMode};
    media='popularity';popularityMedia='movie';popularityCategory='all';
    year='all';sortMode='votes';minRating=0;sortDir='desc';viewMode='grid';
  }else{
    if(media==='popularity'&&archiveReturnState){
      year=archiveReturnState.year;sortMode=archiveReturnState.sortMode;minRating=archiveReturnState.minRating;
      sortDir=archiveReturnState.sortDir;viewMode=archiveReturnState.viewMode;archiveReturnState=null;
    }
    media=m;
    if(sortMode==='views'||sortMode==='community')sortMode='votes';
  }
  syncMediaTabs();
  render();
  if(media==='popularity')scheduleAllPopularityMeta();
}
function setPopularityKind(kind){
  if(media!=='popularity'||!['movie','series'].includes(kind))return;
  const leavingFavorites=favMode;setFavMode(false);
  if(kind===popularityMedia){if(leavingFavorites)render();return}
  popularityMedia=kind;year='all';syncMediaTabs();render();scheduleAllPopularityMeta();
}
function syncSortControls(){
  const buttons=[...document.querySelectorAll('.sbtn')];
  // Same sorting, direction, view and IMDb controls as the main archive.
  if(!['votes','rating','date'].includes(sortMode))sortMode='votes';
  buttons.forEach(b=>{
    b.hidden=false;
    const on=b.dataset.s===sortMode;
    b.classList.toggle('on',on);b.setAttribute('aria-pressed',String(on));
  });
  const voteButton=document.querySelector('.sbtn[data-s="votes"]');
  if(voteButton)voteButton.textContent=media==='popularity'?'الإشارة':'الأصوات';
  const ratingGroup=$('.filter-split .tgroup:last-child');if(ratingGroup)ratingGroup.hidden=false;
  document.querySelectorAll('.view-btn').forEach(b=>{
    b.hidden=false;
    const on=b.dataset.view===viewMode;
    b.classList.toggle('on',on);b.setAttribute('aria-pressed',String(on));
  });
  if(typeof syncRating==='function')syncRating();
}
$('#mS').onclick=()=>setMedia('series');$('#mM').onclick=()=>setMedia('movie');$('#mN').onclick=()=>setMedia('netflix-series');$('#mP').onclick=()=>setMedia('popularity');
$('#nfSeries').onclick=()=>setMedia('netflix-series');$('#nfMovies').onclick=()=>setMedia('netflix-movie');
$('#pmMovies').onclick=()=>setPopularityKind('movie');$('#pmSeries').onclick=()=>setPopularityKind('series');
$('#nfOnly').onclick=()=>{nfOnly=!nfOnly;render();};
$('#clearWatched').onclick=function(){
  const b=this;
  if(b.dataset.armed!==clearSignature()){
    clearTimeout(b._t);b.dataset.armed=clearSignature();b.textContent='تأكيد المسح؟ ('+watchedKeys().length+')';b.classList.add('on');
    b._t=setTimeout(()=>{disarmClearWatched();syncExtraFilters()},3500);
    return;
  }
  disarmClearWatched();
  watchedKeys().forEach(k=>setMark(watched,k,false));saveMarks(WATCH_KEY,watched);
  invalidateDerivedResults();
  showImdbNotice('تم إلغاء مشاهدات '+SEC_LABEL[curSection()]);
  render();
};
const saveWF=()=>{try{localStorage.setItem(HIDEW_KEY,hideWatched?'1':'0');localStorage.setItem(ONLYW_KEY,onlyWatched?'1':'0')}catch(e){}};
$('#hideWatched').onclick=()=>{hideWatched=!hideWatched;if(hideWatched)onlyWatched=false;saveWF();render();};
$('#onlyWatched').onclick=()=>{onlyWatched=!onlyWatched;if(onlyWatched)hideWatched=false;saveWF();render();};
$('#favoritesToggle').onclick=()=>{setFavMode(!favMode);render();};
document.querySelectorAll('.view-btn').forEach(b=>b.onclick=()=>{
  viewMode=b.dataset.view;
  document.querySelectorAll('.view-btn').forEach(x=>{const on=x===b;x.classList.toggle('on',on);x.setAttribute('aria-pressed',String(on))});
  render();
});
document.addEventListener('click',e=>{
  const wt=e.target.closest('[data-watch]');
  if(wt){e.preventDefault();e.stopPropagation();toggleWatched(wt.dataset.watch,wt);return;}
  const fav=e.target.closest('[data-fav]');
  if(fav){e.preventDefault();e.stopPropagation();toggleFavorite(fav.dataset.fav,fav);return;}
});
view.addEventListener('click',e=>{
  const popKind=e.target.closest('[data-pop-kind]');
  if(popKind){popularityMedia=popKind.dataset.popKind;year='all';render();return;}
  const popCategory=e.target.closest('[data-pop-category]');
  if(popCategory){popularityCategory=popCategory.dataset.popCategory;year='all';render();return;}
  const detail=e.target.closest('[data-details]');
  if(detail){
    e.preventDefault();e.stopPropagation();
    const card=detail.closest('.card');if(!card)return;
    openSynopsis(card,detail);
    return;
  }
  const link=e.target.closest('.card-link');
  if(link){
    const card=link.closest('.card'),r=card&&BYKEY.get(card.dataset.k);
    if(r)link.href=egydeadSearchUrl(r);
    return;
  }
  const b=e.target.closest('[data-scroll]');if(!b)return;
  const track=document.getElementById(b.dataset.track);if(!track)return;
  track.scrollBy({left:Number(b.dataset.scroll)*Math.max(260,track.clientWidth*.72),behavior:'smooth'});
  requestAnimationFrame(()=>syncRailControls(track.closest('.rail-section')));
});
function syncRailControls(root){
  const sections=root?.matches?.('.rail-section')?[root]:[...(root?.querySelectorAll?.('.rail-section')||[])];
  sections.forEach(section=>{
    const track=section.querySelector('.rail-track');if(!track)return;
    const max=Math.max(0,track.scrollWidth-track.clientWidth);
    const rtl=getComputedStyle(track).direction==='rtl';
    const pos=Math.max(0,Math.min(max,rtl?-track.scrollLeft:track.scrollLeft));
    const right=section.querySelector('[data-scroll="1"]');
    const left=section.querySelector('[data-scroll="-1"]');
    if(right){right.disabled=max<3||pos<3;right.setAttribute('aria-label','تمرير الصف إلى اليمين')}
    if(left){left.disabled=max<3||pos>max-3;left.setAttribute('aria-label','تمرير الصف إلى اليسار')}
  });
}
let railRaf=0;
view.addEventListener('scroll',e=>{
  const track=e.target;
  if(!track?.classList?.contains('rail-track'))return;
  const rtl=getComputedStyle(track).direction==='rtl';
  const pos=Math.max(0,Math.min(Math.max(0,track.scrollWidth-track.clientWidth),rtl?-track.scrollLeft:track.scrollLeft));
  const remaining=Math.max(0,track.scrollWidth-track.clientWidth-pos);
  if(railChunkStates.has(track.id)&&remaining<Math.max(480,track.clientWidth*.6))mountRailChunk(track);
  if(railRaf)return;
  railRaf=requestAnimationFrame(()=>{railRaf=0;syncRailControls(track.closest('.rail-section'))});
},{capture:true,passive:true});

$('#pPrev').onclick=()=>{if(pagerRight!==null)selectYear(pagerRight)};
$('#pNext').onclick=()=>{if(pagerLeft!==null)selectYear(pagerLeft)};
document.querySelectorAll('.sbtn').forEach(b=>b.onclick=()=>{
  sortMode=b.dataset.s;sortDir='desc';
  document.querySelectorAll('.sbtn').forEach(x=>{x.classList.toggle('on',x===b);x.setAttribute('aria-pressed',String(x===b))});
  $('#dir').textContent='↓ تنازلي';render();
});
$('#dir').onclick=()=>{sortDir=sortDir==='desc'?'asc':'desc';$('#dir').textContent=sortDir==='desc'?'↓ تنازلي':'↑ تصاعدي';render()};
let st;
$('#q').addEventListener('input',e=>{
  clearTimeout(st);
  st=setTimeout(()=>{query=e.target.value;
    render()},160);
});
const chipBox=$('#chips'),clearBtn=$('#clear');
function syncChips(){
  chipBox.querySelectorAll('.chip').forEach(c=>{const on=genres.has(c.dataset.g);c.classList.toggle('on',on);c.setAttribute('aria-pressed',String(on))});
  clearBtn.classList.toggle('show',genres.size>0);
}
GEN.map(([label])=>label).forEach(g=>{
  const b=document.createElement('button');b.type='button';b.className='chip';b.dataset.g=g;b.title='تصفية حسب '+g;
  b.innerHTML=`<span>${g}</span><span class="x" aria-hidden="true">✕</span>`;
  b.setAttribute('aria-pressed','false');
  b.onclick=()=>{
    if(genres.has(g))genres.delete(g);else genres.add(g);
    b.setAttribute('aria-pressed',String(genres.has(g)));
    syncChips();render();
  };
  chipBox.appendChild(b);
});
const moreBtn=$('#chipsMore');
let chipsOpen=false;
function setChipsOpen(open){
  chipsOpen=open;
  chipBox.classList.add('collapsed');
  const overflow=chipBox.scrollHeight>chipBox.clientHeight+2;
  chipBox.classList.toggle('collapsed',overflow&&!open);
  moreBtn.hidden=!overflow;
  moreBtn.setAttribute('aria-expanded',String(open));
  moreBtn.textContent=open?'عرض أقل ▴':'عرض المزيد ▾';
}
moreBtn.onclick=()=>setChipsOpen(!chipsOpen);
chipBox.addEventListener('focusin',e=>{if(!chipsOpen&&e.target.matches&&e.target.matches(':focus-visible'))setChipsOpen(true)});
let chipsRaf=0;addEventListener('resize',()=>{cancelAnimationFrame(chipsRaf);chipsRaf=requestAnimationFrame(()=>setChipsOpen(chipsOpen))});
if(document.fonts&&document.fonts.ready)document.fonts.ready.then(()=>setChipsOpen(chipsOpen));
clearBtn.onclick=()=>{genres.clear();chipBox.querySelectorAll('.chip').forEach(c=>c.setAttribute('aria-pressed','false'));syncChips();render()};
$('#reload').onclick=()=>{
  const list=[...document.querySelectorAll('.card[data-miss]')];
  list.forEach(el=>{const k=el.dataset.k;mem.delete(k);try{localStorage.removeItem(LS+k)}catch(e){}
    delete el.dataset.miss;delete el.dataset.d;delete el.dataset.q;delete el.dataset.err;
    delete el.dataset.imdbWarm;delete el.dataset.imdbRetryAfter;
    if(io){io.unobserve(el);io.observe(el)}else queue.set(k,el)});
  pump();
  $('#reload').textContent=list.length?`↻ أُعيدت محاولة ${list.length}`:'✓ لا توجد صور فاشلة ظاهرة';
  setTimeout(()=>$('#reload').textContent='↻ إعادة الصور',2200);
};
const topBtn=$('#top');let raf=0;
addEventListener('scroll',()=>{if(raf)return;raf=requestAnimationFrame(()=>{raf=0;topBtn.classList.toggle('on',scrollY>700)})},{passive:true});
topBtn.onclick=()=>window.scrollTo({top:0,behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'auto':'smooth'});

(()=>{const bar=document.querySelector('.bar');if(!bar||!('ResizeObserver' in window))return;
  const row=bar.querySelector('.bar-row'),mq=matchMedia('(max-width:760px), (max-height:500px)'),root=document.documentElement.style;
  const set=()=>{
    const h=Math.ceil(bar.getBoundingClientRect().height),rh=Math.ceil(row.getBoundingClientRect().height);
    // On phones the controls row scrolls away; only the year strip stays pinned.
    root.setProperty('--row-h',(mq.matches?rh:0)+'px');
    root.setProperty('--bar-h',(mq.matches?h-rh:h)+'px');
  };
  new ResizeObserver(set).observe(bar);mq.addEventListener('change',set);set()})();
(()=>{const d=document.querySelector('.filter-drawer');if(!d)return;
  const mq=matchMedia('(min-width:761px)'),sync=()=>{d.open=mq.matches};
  sync();mq.addEventListener('change',sync)})();
$('#cS').textContent=SERIES.length;
$('#cM').textContent=MOVIES.length;
$('#nfSeriesCount').textContent=NETFLIX_SERIES.length;
$('#nfMoviesCount').textContent=NETFLIX_MOVIES.length;
// Restore all previously verified popularity ratings/vote totals before the first card is built.
// This gives the section the same stable first-paint behavior as Movies, Series and Netflix.
for(const record of POPULARITY_RECORDS)restoreIMDbMetadata(record);
readHash();
if(media==='popularity'&&!['votes','rating','date'].includes(sortMode)){sortMode='votes';}
linkSavedMarks();
syncAllControls();
render();
if(media==='popularity')scheduleAllPopularityMeta();

function syncRating(){document.querySelectorAll('.rbtn').forEach(x=>{const on=+x.dataset.r===minRating;x.classList.toggle('on',on);x.setAttribute('aria-pressed',String(on))})}
document.querySelectorAll('.rbtn').forEach(b=>b.onclick=()=>{minRating=+b.dataset.r;syncRating();if(media==='popularity'&&minRating>0)scheduleAllPopularityMeta();render()});
function resetViewState(){
  media='series';popularityMedia='movie';popularityCategory='all';archiveReturnState=null;
  year='all';query='';genres.clear();sortMode='votes';sortDir='desc';viewMode='grid';
  favMode=false;minRating=0;nfOnly=false;
}
function syncAllControls(){
  $('#q').value=query;
  syncMediaTabs();
  syncSortControls();
  syncExtraFilters();
  $('#dir').textContent=sortDir==='desc'?'↓ تنازلي':'↑ تصاعدي';
  syncChips();
  setChipsOpen(genres.size>0);
  syncRating();
  updateFavoriteUi();
}
// A hand-edited or followed link applies without reloading. Plain anchors such as #main are ignored.
addEventListener('hashchange',()=>{
  const hash=location.hash.slice(1);
  // Plain anchors, and going back to the view already on screen, change nothing.
  if((hash&&!hash.includes('='))||hash===stateHash())return;
  clearTimeout(st);
  if(synopsisDialog?.open)closeSynopsis();
  resetViewState();readHash();syncAllControls();render();
  if(media==='popularity')scheduleAllPopularityMeta();
});
function goHome(){
  // Always perform a complete home reset, even when the Series tab is already active.
  // Do not call setMedia('series') here: setMedia intentionally exits early when
  // the requested tab is already selected, which previously skipped the render.
  clearTimeout(st);
  if(synopsisDialog?.open)closeSynopsis();

  disarmClearWatched();
  resetViewState();
  hideWatched=false;onlyWatched=false;saveWF();

  syncAllControls();
  render();

  // Keep the logo behaving as a home control from every section and filter state.
  window.scrollTo({top:0,behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'auto':'smooth'});
}
const homeBrand=$('#home');
if(homeBrand){
  homeBrand.setAttribute('role','link');
  homeBrand.setAttribute('aria-label','العودة إلى الصفحة الرئيسية — المسلسلات');
  homeBrand.setAttribute('title','العودة إلى الرئيسية');
  homeBrand.addEventListener('click',e=>{
    // Preserve native open-in-new-tab/window behavior for modified clicks.
    if(e.defaultPrevented||e.metaKey||e.ctrlKey||e.shiftKey||e.altKey||e.button!==0)return;
    e.preventDefault();
    goHome();
  });
}

/* ================= ZIP export ================= */
(()=>{
  const btn=$('#zipBtn'),panel=$('#zip');
  const safe=v=>String(v||'').normalize('NFKD').replace(/[^a-zA-Z0-9]+/g,'_').replace(/^_+|_+$/g,'').slice(0,60)||'poster';
  const csv=(h,rows)=>'\uFEFF'+[h,...rows].map(r=>r.map(v=>'"'+String(v??'').replace(/"/g,'""')+'"').join(',')).join('\r\n');
  // The browser refuses the file if it differs from the published jszip@3.10.1 build.
  const JSZIP_HASH='sha512-XMVd28F1oH/O71fzwBnV7HucLxVwtxf26XV8P4wPk26EDxuGZ91N8bsOttmnomcCD3CS5ZMRL50H0GgOHvegtg==';
  let libP=null;
  const lib=()=>window.JSZip?Promise.resolve():libP||(libP=new Promise((ok,no)=>{
    const srcs=['https://cdnjs.cloudflare.com/ajax/libs/jszip/3.10.1/jszip.min.js','https://cdn.jsdelivr.net/npm/jszip@3.10.1/dist/jszip.min.js'];
    let i=0;(function next(){if(i>=srcs.length)return no(new Error('تعذر تحميل مكتبة ZIP'));
      const s=document.createElement('script');s.integrity=JSZIP_HASH;s.crossOrigin='anonymous';s.src=srcs[i++];s.onload=()=>window.JSZip?ok():next();s.onerror=()=>{s.remove();next()};document.head.appendChild(s)})();
  }).catch(e=>{libP=null;throw e}));
  async function blobOf(urls){
    const originals=[...new Set(urls.filter(safeImageUrl))],candidates=[...originals];
    // The image relay is only used for known poster CDNs; never turn it into an open fetch proxy.
    for(const u of originals)try{
      const x=new URL(u);
      candidates.push('https://images.weserv.nl/?url='+encodeURIComponent(x.host+x.pathname+x.search));
    }catch(e){}
    const mimeExt={'image/jpeg':'jpg','image/jpg':'jpg','image/png':'png','image/webp':'webp','image/avif':'avif','image/gif':'gif'};
    for(const u of [...new Set(candidates)]){
      const isRelay=u.startsWith('https://images.weserv.nl/');
      const c=new AbortController(),t=setTimeout(()=>c.abort(),12000);
      try{
        const r=await fetch(u,{mode:'cors',credentials:'omit',signal:c.signal});
        if(!r.ok)continue;
        const finalUrl=r.url||u;
        if(isRelay?!finalUrl.startsWith('https://images.weserv.nl/'):!safeImageUrl(finalUrl))continue;
        const mime=(r.headers.get('content-type')||'').split(';')[0].trim().toLowerCase();
        const ext=mimeExt[mime];
        if(!ext)continue;
        const length=Number(r.headers.get('content-length')||0);
        if(length>8*1024*1024)continue;
        const b=await r.blob();
        if(b.size<1500||b.size>8*1024*1024)continue;
        return{b,ext};
      }catch(e){}finally{clearTimeout(t)}
    }
    throw new Error('تعذر تنزيل الصورة');
  }
  btn.onclick=async()=>{
    if(btn.disabled)return;btn.disabled=true;panel.classList.add('show');
    const T=$('#zT'),C=$('#zC'),F=$('#zF'),N=$('#zN'),R=$('#zR');R.textContent='';
    const total=ALL.length;let done=0,okN=0;const man=[];
    try{
      N.textContent='جارٍ تحميل أداة ZIP…';await lib();
      const zip=new JSZip();let cur=0;
      const work=async()=>{while(cur<total){const r=ALL[cur++],k=KEY(r);
        const row={uid:KEY(r),kind:r.kind,year:r.year,rank:r.rank,title:r.title,premiere_date:r.premiere_date,imdb_id:savedImdbId(KEY(r))||'',imdb_rating:r.imdb_rating??'',imdb_votes:r.imdb_votes??'',genres:r.genres||'',catalog_scope:r.netflix?netflixScope(r):'Main archive',source_url:savedImdbId(KEY(r))?directImdbUrl(savedImdbId(KEY(r))):(r.source_url||''),rating_source:r.rating_source||'IMDb snapshot (source version)',data_checked_on:r.data_checked_on||'',vote_status:r.vote_status||'',poster_file:'',source:'',status:'missing'};
        try{
          let p=cached(k);if(!p||!p.u)p=await fetchPoster(r);
          if(!p||!p.u)throw 0;
          row.imdb_id=savedImdbId(k)||'';
          const {b,ext}=await blobOf([p.f,p.u]);
          const f=`${r.kind}/${r.year}/${String(r.rank).padStart(2,'0')}_${safe(r.title)}.${ext}`;
          zip.file(f,b);row.poster_file=f;row.source=p.src||'';row.status='downloaded';okN++;
        }catch(e){}
        man.push(row);done++;
        const pc=Math.round(done/total*88);C.textContent=`${done} / ${total} · ${pc}%`;F.style.width=pc+'%';
        T.textContent=`تحميل الصور: ${okN} ناجحة`;N.textContent='اترك الصفحة مفتوحة حتى يكتمل الضغط.';
      }};
      await Promise.all([work(),work(),work(),work()]);
      const h=['uid','kind','year','rank','title','premiere_date','imdb_id','imdb_rating','imdb_votes','genres','catalog_scope','source_url','rating_source','data_checked_on','vote_status','poster_file','source','status'];
      zip.file('MANIFEST.csv',csv(h,man.map(m=>h.map(x=>m[x]))));
      zip.file('MANIFEST.json',JSON.stringify(man,null,2));
      zip.file('MISSING.csv',csv(h,man.filter(m=>m.status!=='downloaded').map(m=>h.map(x=>m[x]))));
      T.textContent='ضغط الأرشيف…';
      const blob=await zip.generateAsync({type:'blob',compression:'STORE'},m=>{const pc=88+Math.round(m.percent*.12);F.style.width=pc+'%';C.textContent=pc+'%'});
      const url=URL.createObjectURL(blob),a=document.createElement('a');
      a.href=url;a.download='Cinema_Archive_Posters_2013_2026.zip';a.textContent='اضغط هنا إن لم يبدأ التنزيل تلقائيًا';
      R.appendChild(a);a.click();F.style.width='100%';C.textContent='100%';
      T.textContent='اكتمل الأرشيف';N.textContent=`${okN} صورة من ${total} · الناقص مسجّل في MISSING.csv`;
      setTimeout(()=>URL.revokeObjectURL(url),6e5);
    }catch(e){T.textContent='تعذر إكمال الأرشيف';N.textContent=String(e&&e.message||e)+' — أعد المحاولة.'}
    finally{btn.disabled=false}
  };
})();
