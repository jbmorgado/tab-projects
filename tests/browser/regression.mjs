import{start,sleep}from'./lib.mjs';import{evalIn}from'./cdp.mjs';const L=await start();let bad=0;
const ck=(n,ok,x)=>{if(!ok)bad++;console.log(ok?'PASS':'FAIL',n,ok?'':JSON.stringify(x))};
const tree=()=>L.h(async()=>{const f=(await chrome.bookmarks.getChildren('2')).find(b=>b.title==='Projects');if(!f)return{};const o={};for(const a of(await chrome.bookmarks.getSubTree(f.id))[0].children)if(a.title==='_Removed')o._=a.children.map(b=>b.url.replace(/.*8799\//,''));else for(const p of a.children)if(p.children)o[a.title+'/'+p.title]=p.children.map(b=>b.url?b.url.replace(/.*8799\//,''):'[FOLDER]');return o});
const pop=await L.c.send('Target.createTarget',{url:`chrome-extension://${L.tgm}/popup.html`,background:true});await sleep(2000);
const cmd=(c,id)=>evalIn(L.c,pop.targetId,`chrome.runtime.sendMessage(${JSON.stringify({cmd:c,args:{id}})})`);
const pid=async n=>(d=>d.projects.find(p=>d.spaces.find(s=>s.id===p.spaceId).name+'/'+p.name===n)?.id)(await cmd('list'));
const G=async t=>Object.entries(await L.groups()).filter(([k])=>k.startsWith(t+'|')).map(([k,v])=>[k.split('|')[1],...v]);
const eq=(a,b)=>JSON.stringify(a)===JSON.stringify(b);const S=s=>s.split(' ');
const make=async(title,color,paths)=>{const r=await L.mk(title,color,paths);await sleep(4000);return r};
let A=await make('Work/Apollo','blue',S('apollo/ticket apollo/board apollo/docs'));let t=await tree();
ck('naming a group saves it, under its area',eq(t['Work/Apollo'],S('apollo/ticket apollo/board apollo/docs')),t);
await L.h(async g=>{const t=await chrome.tabs.create({url:'http://localhost:8799/apollo/logs',active:false});await chrome.tabs.group({groupId:g,tabIds:t.id})},A.g);await sleep(3000);t=await tree();ck('adding a tab saves it',t['Work/Apollo'].length===4,t);
await L.h(id=>chrome.tabs.update(id,{url:'http://127.0.0.1:8799/apollo/othersite'}).then(()=>1),A.ids[1]);await sleep(3000);t=await tree();ck('browsing on (even to another site) updates the link in place',eq(t['Work/Apollo'],S('apollo/ticket apollo/othersite apollo/docs apollo/logs')),t);
await L.h(id=>chrome.tabs.remove(id).then(()=>1),A.ids[0]);await sleep(3000);t=await tree();ck('closing one tab removes it, recoverable in _Removed',eq(t['Work/Apollo'],S('apollo/othersite apollo/docs apollo/logs'))&&t._?.includes('apollo/ticket'),t);
await L.h(async id=>{const t=await chrome.tabs.get(id);await chrome.tabs.move(id,{index:t.index+1})},A.ids[1]);await sleep(3000);t=await tree();let g=await G('Work · Apollo');ck('reordering is saved',eq(t['Work/Apollo'],g[0].slice(1).map(x=>x.replace(/.*8799\//,'')))&&t['Work/Apollo'][0]==='apollo/docs',[t,g]);
const want=t['Work/Apollo'];const ap=await pid('Work/Apollo');
for(let i=1;i<=6;i++){await cmd('store',ap);await sleep(1800);g=await G('Work · Apollo');t=await tree();const c=g.length===0&&eq(t['Work/Apollo'],want);await cmd('open',ap);await sleep(3000);g=await G('Work · Apollo');t=await tree();ck(`store + reopen #${i}: same tabs, same colour, no duplicates`,c&&g.length===1&&g[0][0]==='blue'&&g[0].length===want.length+1&&eq(t['Work/Apollo'],want)&&Object.keys(t).length===2,[g,t])}
await L.h(async()=>{const g=(await chrome.tabGroups.query({}))[0];await chrome.tabs.remove((await chrome.tabs.query({groupId:g.id})).map(t=>t.id))});await sleep(3000);t=await tree();ck('closing all its tabs at once also just stores it',eq(t['Work/Apollo'],want),t);
await make('AI/Big','red',Array.from({length:25},(_,i)=>'big/p'+(i+1)));await sleep(3000);t=await tree();ck('25-tab project saved',t['AI/Big']?.length===25,t['AI/Big']);
const big=await pid('AI/Big');await cmd('store',big);await sleep(2500);await cmd('open',big);await sleep(200);await cmd('store',big);await sleep(4000);t=await tree();ck('25 tabs: open then store straight away loses nothing',t['AI/Big']?.length===25&&!Object.values(t['AI/Big']).includes('[FOLDER]'),t['AI/Big']);
await cmd('open',big);await sleep(400);await L.h(async()=>{const g=(await chrome.tabGroups.query({}))[0];for(let ts;(ts=await chrome.tabs.query({groupId:g.id})).length;)await Promise.all(ts.map(t=>chrome.tabs.remove(t.id).catch(()=>{})))});await sleep(4000);t=await tree();ck('25 tabs: open then close by hand loses nothing',t['AI/Big']?.length===25,t['AI/Big']);
await make('Work/Slow','orange',Array.from({length:8},(_,i)=>'slow/p'+(i+1)));await sleep(3000);const sl=await pid('Work/Slow');await cmd('store',sl);await sleep(2000);await cmd('open',sl);await sleep(1300);t=await tree();const mid=t['Work/Slow'].length;await sleep(5000);t=await tree();ck('slow pages: never fewer links while loading',mid===8&&t['Work/Slow'].length===8,[mid,t]);
const H=await make('Home/Garden','green',S('garden/plan garden/shop garden/soil'));
await L.h(async id=>{const g=(await chrome.tabGroups.query({})).find(x=>x.title==='Work · Slow');await chrome.tabs.group({groupId:g.id,tabIds:id})},H.ids[1]);await sleep(3500);t=await tree();ck('dragging a tab to another project moves the link',t['Home/Garden'].length===2&&t['Work/Slow'].includes('garden/shop'),t);
await L.h(g=>chrome.tabGroups.update(g,{title:'Home/Garden 2027'}).then(()=>1),H.g);await sleep(3000);t=await tree();ck('renaming the group renames the folder',!!t['Home/Garden 2027']&&!t['Home/Garden'],t);
await L.h(async()=>{const t=await chrome.tabs.create({url:'http://localhost:8799/x/1',active:false});await chrome.tabs.group({tabIds:t.id})});await sleep(2500);const t2=await tree();ck('an unnamed group is left alone',Object.keys(t2).length===Object.keys(t).length,t2);
await L.c.send('Target.closeTarget',{targetId:pop.targetId});
console.log('waiting for the extension to go to sleep…');let n=0;while(await L.swAlive()&&n++<30)await sleep(5000);console.log('asleep:',!await L.swAlive());
await L.h(id=>chrome.tabs.remove(id).then(()=>1),H.ids[2]);await sleep(4000);t=await tree();ck('closing a tab while the extension sleeps is still noticed',t['Home/Garden 2027'].length===1,t['Home/Garden 2027']);
{ // Each change puts the save off by a second. A page that keeps changing its own address must not put it off forever.
  const m = await L.mk('Work/Restless', 'blue', ['drift/r', 'calm/1']);
  await L.h((id) => chrome.tabs.update(id, { active: true }).then(() => 1), m.ids[0]);
  await sleep(2000);
  await L.h(async (g) => { const t = await chrome.tabs.create({ url: 'http://localhost:8799/calm/2', active: false }); await chrome.tabs.group({ groupId: g, tabIds: t.id }); }, m.g);
  await sleep(6000);
  const n = await L.h(async () => { const f = (await chrome.bookmarks.search({ title: 'Restless' })).find((b) => !b.url); return f ? (await chrome.bookmarks.getChildren(f.id)).map((b) => b.url) : null; });
  ck('a page that keeps changing its address does not hold up saving', n?.some((u) => u.endsWith('calm/2')), n);
}
console.log(bad?`\n${bad} FAILED`:'\nALL PASSED');L.c.close()
