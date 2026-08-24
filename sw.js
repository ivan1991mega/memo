const CACHE='nota-v2';
const ASSETS=['./','./index.html','./styles.css','./app.js','./manifest.json','./icon-180.png','./icon-512.png'];
self.addEventListener('install',e=>{e.waitUntil(caches.open(CACHE).then(c=>c.addAll(ASSETS)).catch(()=>{}));self.skipWaiting();});
self.addEventListener('activate',e=>{e.waitUntil(caches.keys().then(ks=>Promise.all(ks.filter(k=>k!==CACHE).map(k=>caches.delete(k)))));self.clients.claim();});
self.addEventListener('fetch',e=>{
  const u=new URL(e.request.url);
  if(u.pathname.startsWith('/api/'))return;
  e.respondWith(caches.match(e.request).then(r=>r||fetch(e.request)));
});
self.addEventListener('push',e=>{
  let d={title:'Nota',body:'Promemoria'};
  try{d=e.data.json();}catch{}
  e.waitUntil(self.registration.showNotification(d.title||'Nota',{
    body:d.body||'', icon:'./icon-180.png', badge:'./icon-180.png', tag:'nota-'+(d.id||''), renotify:true
  }));
});
self.addEventListener('notificationclick',e=>{
  e.notification.close();
  e.waitUntil(clients.matchAll({type:'window'}).then(ws=>{for(const w of ws)if('focus'in w)return w.focus();return clients.openWindow('./');}));
});
