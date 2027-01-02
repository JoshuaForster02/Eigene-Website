/* Spots ohne Netz: Seite und Daten zuerst aus dem Netz, Kartenkacheln zuerst aus dem Speicher */
const V='spots-seite-5',KARTE='spots-karte-1',LAUF='spots-lauf-1';
const SCHALE=['./','style.css','app.js','gelaende.js','jetzt.js','plan.js','tour.js','gemein.js','lawine.js','offline.js','gemein.json','spots.json','cams.json','wege.json','orte.json','manifest.webmanifest','icon.svg','icon-180.png','icon-512.png','vendor/maplibre-gl.js','vendor/maplibre-gl.css'];
const KACHEL=/^https:\/\/(tiles\.maps\.eox\.at|tiles\.mapterhorn\.com\/\d|tiles\.openfreemap\.org\/(planet\/.+|fonts\/)|wmtsod1\.bayernwolke\.de|tile\.waymarkedtrails\.org|gibs\.earthdata\.nasa\.gov\/wmts\/epsg3857\/best\/BlueMarble)/;
const DATEN=/^https:\/\/(api\.met\.no|tiles\.mapterhorn\.com\/tilejson|tiles\.openfreemap\.org\/planet$|brouter\.de|routing\.openstreetmap\.de|hiking\.waymarkedtrails\.org\/api|static\.avalanche\.report\/)/;
/* Die Kartenversion im Pfad wechselt wöchentlich, gespeicherte Kacheln sollen weiter passen */
const name=u=>u.replace(/(openfreemap\.org\/planet\/)[^/]+\//,'$1v/');
self.addEventListener('install',e=>e.waitUntil((async()=>{const c=await caches.open(V);await c.addAll(SCHALE.map(u=>new Request(u,{cache:'reload'})));const d=await(await fetch('vendor/dateien.json',{cache:'reload'})).json().catch(()=>[]);await Promise.allSettled(d.map(u=>c.add(u)));await self.skipWaiting()})()));
self.addEventListener('activate',e=>e.waitUntil((async()=>{for(const k of await caches.keys())if(k.startsWith('spots-')&&![V,KARTE,LAUF].includes(k))await caches.delete(k);await self.clients.claim()})()));
const aus=async k=>(await caches.match(k,{ignoreVary:true}));
let n=0;async function merk(cache,k,r){try{const c=await caches.open(cache);await c.put(k,r);if(cache===LAUF&&++n%150===0){const l=await c.keys();for(const q of l.slice(0,Math.max(0,l.length-1500)))await c.delete(q)}}catch{}}
/* Netz mit kurzer Geduld, sonst der gespeicherte Stand */
async function netz(req,k,cache,ms){const ab=new AbortController(),alt=await aus(k);const t=alt&&setTimeout(()=>ab.abort(),ms);try{const r=await fetch(req,alt?{signal:ab.signal}:undefined);clearTimeout(t);if(r.ok){merk(cache,k,r.clone());return r}return alt||r}catch(e){clearTimeout(t);if(alt)return alt;throw e}}
self.addEventListener('fetch',e=>{const r=e.request;if(r.method!=='GET')return;const u=new URL(r.url);
 if(u.origin===location.origin){if(!u.pathname.startsWith('/spots/')||u.pathname.endsWith('.mjs'))return;const k=u.origin+u.pathname.replace(/index\.html$/,'');e.respondWith(u.pathname.includes('/bild/')?aus(k).then(x=>x||netz(r,k,LAUF,1)):netz(r,k,V,4000));return}
 if(KACHEL.test(r.url)){const k=name(r.url);e.respondWith((async()=>{const a=await aus(k);if(a)return a;const x=await fetch(r);if(x.ok&&x.type!=='opaque')e.waitUntil(merk(LAUF,k,x.clone()));return x})());return}
 if(DATEN.test(r.url))e.respondWith(netz(r,r.url,LAUF,6000))});
