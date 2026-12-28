import{connect,targets,evalIn,sleep,PORT}from'./cdp.mjs';export{sleep};
// Wait until the extension has nothing left to do and every page has loaded: usually well under the time given, and on a
// busy machine up to four times as long. For less than half a second, or when the extension isn't running, just that time.
let now;
export async function quiet(ms){if(ms<500||!now)return sleep(ms);const T=Date.now(),end=T+4*ms,why={};await sleep(ms<1000?150:400);
 for(let calm=0;calm<(ms<1000?2:3)&&Date.now()<end;){const w=(await targets(now.c)).find(t=>t.type==='service_worker'&&t.url.includes(now.tgm));if(!w)return sleep(ms);
  const busy=await evalIn(now.c,w.targetId,'chrome.tabs.query({}).then(t=>busy()||(t.some(x=>x.status==="loading")?"loading":""))').catch((e)=>e.message);if(busy&&process.env.WAITS)why[busy]=(why[busy]||0)+1;calm=busy?0:calm+1;await sleep(100)}
 if(process.env.WAITS)console.log('  wait',ms,'took',Date.now()-T,JSON.stringify(why))}
export async function start(){const c=await connect();const L={c};
 // helper id is path-derived; find it through its page
 const {createHash}=await import('node:crypto');const {realpathSync}=await import('node:fs');
 const id=d=>[...createHash('sha256').update(realpathSync(d)).digest('hex').slice(0,32)].map(h=>String.fromCharCode(97+parseInt(h,16))).join('');
 L.tgm=id(import.meta.dirname+'/../../dist');L.hid=id(import.meta.dirname+'/helper');
 const url=`chrome-extension://${L.hid}/o.html`;
 let t=(await targets(c)).find(t=>t.type==='page'&&t.url===url);
 if(!t){const r=await c.send('Target.createTarget',{url,background:true});await sleep(1500);t={targetId:r.targetId}}
 // Ready when both extensions are: that takes from one second to ten on a busy machine.
 for(let i=0;i<100;i++){if(await evalIn(c,t.targetId,'!!(globalThis.chrome?.tabs?.create&&chrome.bookmarks)').catch(()=>0)&&(await targets(c)).some(x=>x.type==='service_worker'&&x.url.includes(L.tgm)))break;
  if(i%10===9)await evalIn(c,t.targetId,`location.href='${url}'`).catch(()=>{});await sleep(200)}
 L.h=async(f,...a)=>evalIn(c,t.targetId,`(${f})(...${JSON.stringify(a)})`);
 L.folders=()=>L.h(async()=>{const r=(await chrome.bookmarks.getSubTree('2'))[0].children.find(x=>x.title==='Tab Group Manager');const w=(n)=>Object.fromEntries((n.children||[]).filter(x=>x.children).map((x,i)=>[x.title+(i&&n.children.slice(0,i).some(y=>y.title===x.title)?'#dup'+i:''),x.children.map(b=>b.url?b.url.replace('http://localhost:8799/',''):'['+b.title+':'+b.children.length+']')]));return r?w(r):null});
 L.groups=()=>L.h(async()=>{const g=await chrome.tabGroups.query({});const o={};for(const x of g)o[x.title+'|'+x.color+'|'+x.id]=(await chrome.tabs.query({groupId:x.id})).map(t=>(t.url||t.pendingUrl).replace('http://localhost:8799/','').replace(/chrome-extension.*url=([^&]*).*/,(m,u)=>'LAZY '+decodeURIComponent(decodeURIComponent(u)).replace('http://localhost:8799/','')));return o});
 L.mk=(title,color,paths)=>L.h(async(title,color,paths)=>{const ids=[];for(const p of paths)ids.push((await chrome.tabs.create({url:'http://localhost:8799/'+p,active:false})).id);const g=await chrome.tabs.group({tabIds:ids});await chrome.tabGroups.update(g,{title,color});return{g,ids}},title,color,paths);
 // same messages the extension's own popup sends
 L.popup=async(command,detail={})=>{const r=await c.send('Target.createTarget',{url:`chrome-extension://${L.tgm}/app.html`,background:true});await sleep(1500);try{return await evalIn(c,r.targetId,`new Promise(a=>chrome.runtime.sendMessage(${JSON.stringify({command,detail})},x=>a(x??chrome.runtime.lastError?.message)))`)}finally{await c.send('Target.closeTarget',{targetId:r.targetId})}};
 L.fid=t=>L.h(async t=>(await chrome.bookmarks.search({title:t})).find(b=>!b.url)?.id,t);
 // Pretend someone is at the computer ('active') or not ('idle'), whoever is really there. Staying attached keeps the worker awake, and so the pretence.
 L.presence=async state=>{const w=(await targets(c)).find(t=>t.type==='service_worker'&&t.url.includes(L.tgm));if(!w)throw new Error('the extension is asleep');
  L.sw??=(await c.send('Target.attachToTarget',{targetId:w.targetId,flatten:true})).sessionId;
  const r=await c.send('Runtime.evaluate',{expression:`chrome.idle.queryState=async()=>'${state}';chrome.idle.queryState(300)`,awaitPromise:true,returnByValue:true},L.sw);
  if(r.result.value!==state)throw new Error('could not pretend')};
 // Without a window the browser never reports sound, so say it for one page.
 L.sounding=async url=>{const r=await c.send('Runtime.evaluate',{expression:`{const q=chrome.tabs.query.bind(chrome.tabs);chrome.tabs.query=async x=>(await q(x)).map(t=>t.url==='${url}'?{...t,audible:true}:t);chrome.tabs.query({url:'${url}'}).then(t=>t[0].audible)}`,awaitPromise:true,returnByValue:true},L.sw);
  if(r.result.value!==true)throw new Error('could not pretend')};
 // The extension keeps itself awake. Stop that, to see what happens when the browser puts it to sleep all the same.
 L.letSleep=async()=>{const w=(await targets(c)).find(t=>t.type==='service_worker'&&t.url.includes(L.tgm));if(w)await evalIn(c,w.targetId,'clearInterval(awake)')};
 L.swAlive=async()=>(await targets(c)).some(t=>t.type==='service_worker'&&t.url.includes(L.tgm));
 now=L;return L}
export const show=(l,x)=>console.log('\n## '+l+'\n'+JSON.stringify(x,null,1).replace(/\n\s{2,}/g,' ').replace(/\n \]/g,' ]'));
