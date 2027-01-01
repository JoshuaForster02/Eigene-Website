/* Gemeinsame Wertungen und Spots. Ohne Adresse in gemein.json oder ohne Verbindung bleibt alles lokal. */
const GK='spots-geraet',AK='spots-verwalten',lies=k=>{try{return localStorage.getItem(k)}catch{return null}},setz=(k,v)=>{try{v===null?localStorage.removeItem(k):localStorage.setItem(k,v)}catch{}};
export const G={an:false,w:{},s:[],u:''};
const geraet=()=>{let g=lies(GK);if(!/^[a-f0-9]{32}$/.test(g||'')){g=[...crypto.getRandomValues(new Uint8Array(16))].map(b=>b.toString(16).padStart(2,'0')).join('');setz(GK,g)}return g};
async function ruf(p,d,adm){const h={};if(d)h['content-type']='application/json';if(adm)h.authorization='Bearer '+lies(AK);let r;try{r=await fetch(G.u+'/v1/'+p,{method:d?'POST':'GET',headers:h,body:d&&JSON.stringify(d),signal:AbortSignal.timeout(12e3),credentials:'omit',referrerPolicy:'no-referrer'})}catch{throw Error('Der Server ist gerade nicht erreichbar')}const j=await r.json().catch(()=>({}));if(!r.ok)throw Object.assign(Error(j.fehler||'Das hat nicht geklappt'),{code:r.status});return j}
export async function laden(){if(!G.u)G.u=(await(await fetch('gemein.json',{cache:'no-cache',signal:AbortSignal.timeout(8e3)})).json()).u||'';if(!G.u)return false;const d=await ruf('alles');G.w=d.w||{};G.s=(d.s||[]).map(o=>({id:String(o.id),n:String(o.n),la:+o.la,lo:+o.lo,k:[].concat(o.k),t:String(o.t||''),l:'Aus der Community',gem:true}));return G.an=true}
export const schnitt=id=>{const x=G.w[id];return x?.[1]?{a:x[0],n:x[1],t:`${x[0].toFixed(1).replace('.',',')} aus ${x[1]} ${x[1]===1?'Wertung':'Wertungen'}`}:null};
export async function werte(id,w){const r=await ruf('wertung',{g:geraet(),s:id,w});if(r.w[1])G.w[id]=r.w;else delete G.w[id]}
export const teile=o=>ruf('spot',{g:geraet(),n:o.n,la:o.la,lo:o.lo,k:[].concat(o.k)[0],t:o.t||''}).then(r=>r.id);
export const zurueck=id=>ruf('vergessen',{g:geraet(),id});
export const vergessen=async()=>{await ruf('vergessen',{g:geraet()});setz(GK,null)};
export const verwalter=()=>!!lies(AK),anmelden=k=>setz(AK,k),offen=()=>ruf('offen',null,true),urteile=(id,ok)=>ruf('urteil',{id,ok},true);
