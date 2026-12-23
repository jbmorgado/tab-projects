// Minimal CDP client using Node's built-in WebSocket.
export const PORT=+(process.env.PORT||9377); export const sleep=ms=>new Promise(r=>setTimeout(r,ms*(process.env.SLOW||1))); // SLOW=2 doubles every wait, for a busy machine
export async function connect(){const v=await (await fetch(`http://127.0.0.1:${PORT}/json/version`)).json();
 const ws=new WebSocket(v.webSocketDebuggerUrl);await new Promise((a,b)=>{ws.onopen=a;ws.onerror=b});let n=0;const p=new Map();
 ws.onmessage=e=>{const m=JSON.parse(e.data);if(m.id&&p.has(m.id)){const[a,b]=p.get(m.id);p.delete(m.id);m.error?b(new Error(JSON.stringify(m.error))):a(m.result)}};
 const send=(method,params={},sessionId)=>new Promise((a,b)=>{const id=++n;p.set(id,[a,b]);ws.send(JSON.stringify({id,method,params,sessionId}))});
 return{send,close:()=>ws.close(),version:v}}
export async function targets(c){return (await c.send('Target.getTargets',{filter:[{}]})).targetInfos}
export async function evalIn(c,targetId,expr){const{sessionId}=await c.send('Target.attachToTarget',{targetId,flatten:true});
 try{const r=await c.send('Runtime.evaluate',{expression:expr,awaitPromise:true,returnByValue:true},sessionId);
 if(r.exceptionDetails)throw new Error(r.exceptionDetails.exception?.description||r.exceptionDetails.text);return r.result.value}finally{await c.send('Target.detachFromTarget',{sessionId}).catch(()=>{})}}
