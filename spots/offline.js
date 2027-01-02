/* Touren für unterwegs laden: Karte entlang der Route, Höhenmodell, Wetter */
const KARTE='spots-karte-1',name=u=>u.replace(/(openfreemap\.org\/planet\/)[^/]+\//,'$1v/');
export const geht=()=>'serviceWorker'in navigator&&'caches'in self&&isSecureContext;
export const bereit=()=>{if(geht())navigator.serviceWorker.register('sw.js').catch(()=>{})};
const X=(lo,n)=>(lo+180)/360*n,Y=(la,n)=>(1-Math.asinh(Math.tan(la*Math.PI/180))/Math.PI)/2*n;
/* Alle Kacheln, die ein Streifen von r Kilometern um die Punkte berührt */
function kacheln(P,z,r){const n=2**z,S=new Set();for(const[la,lo]of P){const a=r/111.32,b=a/Math.cos(la*Math.PI/180);for(let x=Math.floor(X(lo-b,n));x<=X(lo+b,n);x++)for(let y=Math.floor(Y(la+a,n));y<=Y(la-a,n);y++)S.add(x+'/'+y)}return[...S].map(s=>s.split('/').map(Number))}
const bayern=(la,lo)=>la>47.26&&la<50.57&&lo>8.97&&lo<13.85;
/* routen: [[[la,lo],…],…] */
export async function laden(routen,fort){if(!geht())throw Error('Dieser Browser kann keine Karten speichern');await navigator.serviceWorker.register('sw.js');await navigator.serviceWorker.ready;navigator.storage?.persist?.().catch(()=>{});
 const U=new Set(),T=await(await fetch('https://tiles.openfreemap.org/planet')).json(),vt=T.tiles[0];
 for(const P0 of routen){const P=P0.filter((_,i)=>i%2===0||i===P0.length-1);
  for(let z=5;z<=14;z++)for(const[x,y]of kacheln(P,z,z<10?6:z<13?2.5:1.3)){U.add(`https://tiles.maps.eox.at/wmts/1.0.0/s2cloudless_3857/default/g/${z}/${y}/${x}.jpg`);U.add(vt.replace('{z}',z).replace('{x}',x).replace('{y}',y));if(z<14)U.add(`https://tiles.mapterhorn.com/${z}/${x}/${y}.webp`)}
  if(P.some(p=>bayern(...p)))for(let z=11;z<=16;z++)for(const[x,y]of kacheln(P,z,z<14?2.5:z<16?1:.5))U.add(`https://wmtsod1.bayernwolke.de/wmts/by_amtl_karte/smerc/${z}/${x}/${y}`);
  for(let z=11;z<=15;z++)for(const[x,y]of kacheln(P,z,z<14?2:.7))U.add(`https://tile.waymarkedtrails.org/hiking/${z}/${x}/${y}.png`)}
 for(let z=0;z<5;z++)for(const[x,y]of kacheln([routen[0][0]],z,z<3?1500:500))U.add(vt.replace('{z}',z).replace('{x}',x).replace('{y}',y));
 for(const b of['0-255','256-511','8192-8447'])U.add(`https://tiles.openfreemap.org/fonts/Noto%20Sans%20Regular/${b}.pbf`);
 const c=await caches.open(KARTE),L=[...U];let i=0,ok=0,fehl=0,by=0;
 const eins=async u=>{const k=name(u);if(await c.match(k,{ignoreVary:true}))return;const r=await fetch(u,{signal:AbortSignal.timeout(25e3),cache:'reload'});if(r.status===404||r.status===204)return;if(!r.ok)throw Error(r.status);const b=await r.blob();by+=b.size;await c.put(k,new Response(b,{headers:{'content-type':b.type}}))};
 await Promise.all(Array.from({length:6},async()=>{while(i<L.length){const u=L[i++];try{await eins(u);ok++}catch(e){if(e.name==='QuotaExceededError')throw Error('Zu wenig Speicher auf dem Gerät');try{await new Promise(r=>setTimeout(r,700));await eins(u);ok++}catch{fehl++}}fort?.(ok+fehl,L.length)}}));
 return{zahl:L.length,fehl,mb:by/1e6}}
