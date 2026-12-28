// Fake project pages on loopback only. /slow/ paths answer late to mimic heavy sites.
import http from 'node:http';
http.createServer((q,r)=>{const u=decodeURIComponent(q.url.split('?')[0]);const t=u.split('/').filter(Boolean).join(' – ')||'Home';
 if(u.startsWith('/go/')){r.writeHead(302,{location:'/login/'+u.slice(4)});return r.end()}
 const go=()=>{r.setHeader('content-type','text/html; charset=utf-8');r.end(`<title>${t}</title><body style="font:28px system-ui;padding:60px"><h1>${t}</h1><p>Made-up test page</p>${u.startsWith('/drift/')?'<script>let i=0;setInterval(()=>history.replaceState(null,"","?n="+ ++i),700)</script>':''}${u.startsWith('/jump/')?'<script>setTimeout(()=>{location.href="/landing"},1500)</script>':''}${u.startsWith('/spa/')&&!u.endsWith('/landed')?'<script>setTimeout(()=>history.replaceState(null,"",location.pathname+"/landed"),1500)</script>':''}`)};
 u.includes('slow')?setTimeout(go,2500):go()}).listen(8799,'127.0.0.1');
