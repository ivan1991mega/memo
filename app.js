// ============ util ============
const pad=n=>String(n).padStart(2,'0');
const $=s=>document.querySelector(s);
const EMOJI={urgente:'🔴',medio:'🟠',calmo:'🟢'};
const REPLBL={none:'',daily:'ogni giorno',weekly:'ogni settimana',monthly:'ogni mese'};
const toast=m=>{const t=$('#toast');t.textContent=m;t.classList.add('show');clearTimeout(t._h);t._h=setTimeout(()=>t.classList.remove('show'),2200);};
const startOfDay=d=>{const x=new Date(d);x.setHours(0,0,0,0);return x;};
function startOfWeek(d){const x=startOfDay(d);const g=(x.getDay()+6)%7;x.setDate(x.getDate()-g);return x;}
function sameDay(a,b){return a.getFullYear()===b.getFullYear()&&a.getMonth()===b.getMonth()&&a.getDate()===b.getDate();}
const DOW=['Lunedì','Martedì','Mercoledì','Giovedì','Venerdì','Sabato','Domenica'];
const MON=['Gennaio','Febbraio','Marzo','Aprile','Maggio','Giugno','Luglio','Agosto','Settembre','Ottobre','Novembre','Dicembre'];
const fmtTime=d=>`${pad(d.getHours())}:${pad(d.getMinutes())}`;
function dayLabel(d){const t=new Date(),y=new Date(Date.now()-86400000),tm=new Date(Date.now()+86400000);
  if(sameDay(d,t))return'oggi';if(sameDay(d,tm))return'domani';if(sameDay(d,y))return'ieri';
  return `${d.getDate()} ${MON[d.getMonth()].slice(0,3).toLowerCase()}`;}

// ============ stato ============
let reminders=[];
let currentPage='list', filter='todo';
let weekAnchor=startOfWeek(new Date());
let monthAnchor=new Date(); monthAnchor.setDate(1);
let selectedDay=null;
let lists=JSON.parse(localStorage.getItem('nota_lists')||'["Generale","Lavoro","Casa","Spesa"]');
let newList='Generale', newTag='urgente';
let editId=null, editTag='medio';

// ============ API ============
async function api(path,opts){
  const r=await fetch('/api'+path,{headers:{'Content-Type':'application/json'},...opts});
  if(r.status===204)return null;
  if(!r.ok)throw new Error((await r.json().catch(()=>({}))).error||'Errore');
  return r.json();
}
async function loadAll(){reminders=await api('/reminders',{method:'GET'});renderCurrent();}

// ============ liste ============
function renderLists(){
  const wrap=$('#lists'); wrap.innerHTML='';
  lists.forEach(l=>{
    const b=document.createElement('button');
    b.className='listchip'+(l===newList?' on':''); b.textContent=l;
    b.onclick=()=>{newList=l;renderLists();};
    wrap.appendChild(b);
  });
  const add=document.createElement('button');
  add.className='listchip add'; add.textContent='+ Lista';
  add.onclick=()=>{const n=prompt('Nome della nuova lista:');if(n&&n.trim()){lists.push(n.trim());localStorage.setItem('nota_lists',JSON.stringify(lists));newList=n.trim();renderLists();}};
  wrap.appendChild(add);
}

// ============ NUOVO ============
(function initNew(){
  const d=new Date(Date.now()+3600000);d.setMinutes(0,0,0);
  $('#date').value=`${d.getFullYear()}-${pad(d.getMonth()+1)}-${pad(d.getDate())}`;
  $('#time').value=`${pad(d.getHours())}:${pad(d.getMinutes())}`;
  renderLists();
  document.querySelectorAll('#page-new .tag').forEach(b=>b.addEventListener('click',()=>{
    document.querySelectorAll('#page-new .tag').forEach(x=>x.classList.remove('on'));
    b.classList.add('on');newTag=b.dataset.k;
  }));
  const SR=window.SpeechRecognition||window.webkitSpeechRecognition;
  const mic=$('#mic'),note=$('#note');
  if(SR){const rec=new SR();rec.lang='it-IT';rec.interimResults=true;let on=false,base='';
    rec.onstart=()=>{on=true;mic.classList.add('rec');base=note.value?note.value+' ':'';};
    rec.onresult=e=>{let t='';for(const r of e.results)t+=r[0].transcript;note.value=base+t;};
    rec.onend=()=>{on=false;mic.classList.remove('rec');};rec.onerror=()=>{on=false;mic.classList.remove('rec');};
    mic.addEventListener('click',()=>on?rec.stop():rec.start());
  }else mic.style.display='none';
  $('#save').addEventListener('click',async()=>{
    const text=note.value.trim(),dv=$('#date').value,tv=$('#time').value;
    if(!text){toast('Scrivi prima il promemoria.');note.focus();return;}
    if(!dv||!tv){toast('Scegli data e ora.');return;}
    const due=new Date(`${dv}T${tv}`).toISOString();
    try{
      await api('/reminders',{method:'POST',body:JSON.stringify({
        text, note:$('#detail').value.trim(), list:newList,
        due, priority:newTag, repeat:$('#repeat').value })});
      note.value='';$('#detail').value='';$('#repeat').value='none';
      toast('Salvato in archivio.'); await loadAll(); go('list');
    }catch(e){toast(e.message);}
  });
})();

// ============ card ============
function itemCard(r){
  const due=new Date(r.due);
  const overdue=!r.done && due<new Date();
  const el=document.createElement('div');
  el.className=`item ${r.priority}${r.done?' done':''}`;
  el.innerHTML=`
    <button class="check" data-act="toggle" data-id="${r.id}">✓</button>
    <div class="body tap" data-act="edit" data-id="${r.id}">
      <div class="txt"></div>
      ${r.note?`<div class="note-sub"></div>`:''}
      <div class="meta">
        <span class="${overdue?'overdue':''}">${dayLabel(due)} · ${fmtTime(due)}</span>
        ${r.repeat&&r.repeat!=='none'?`<span class="rep">↻ ${REPLBL[r.repeat]}</span>`:''}
        ${r.list&&r.list!=='Generale'?`<span class="badge"></span>`:''}
        ${r.done&&r.doneAt?`<span>fatto ${dayLabel(new Date(r.doneAt))}</span>`:''}
      </div>
      <div class="rowbtns">
        <button class="mini" data-act="ics" data-id="${r.id}">↗ Calendario</button>
        <button class="mini danger" data-act="del" data-id="${r.id}">Elimina</button>
      </div>
    </div>`;
  el.querySelector('.txt').textContent=r.text;
  if(r.note) el.querySelector('.note-sub').textContent=r.note;
  const badge=el.querySelector('.badge'); if(badge) badge.textContent=r.list;
  return el;
}

// delegation
document.body.addEventListener('click',async e=>{
  const b=e.target.closest('[data-act]'); if(!b)return;
  const id=Number(b.dataset.id), r=reminders.find(x=>x.id===id);
  const act=b.dataset.act;
  if(act==='toggle'){e.stopPropagation();try{await api('/reminders/'+id,{method:'PATCH',body:JSON.stringify({done:!r.done})});await loadAll();if(!r.done&&r.repeat&&r.repeat!=='none')toast('Fatto. Prossima occorrenza creata.');}catch(err){toast(err.message);}}
  else if(act==='del'){e.stopPropagation();try{await api('/reminders/'+id,{method:'DELETE'});await loadAll();toast('Eliminato.');}catch(err){toast(err.message);}}
  else if(act==='ics'){e.stopPropagation();exportICS(r);}
  else if(act==='edit'){openEdit(r);}
});

// ============ ARCHIVIO ============
document.querySelectorAll('#filters .chip').forEach(c=>c.addEventListener('click',()=>{
  document.querySelectorAll('#filters .chip').forEach(x=>x.classList.remove('on'));
  c.classList.add('on');filter=c.dataset.f;renderList();
}));
function renderList(){
  const wrap=$('#listWrap');wrap.innerHTML='';
  const now=new Date(),wStart=startOfWeek(now),wEnd=new Date(wStart);wEnd.setDate(wEnd.getDate()+7);
  let list=[...reminders];
  if(filter==='todo')list=list.filter(r=>!r.done);
  else if(filter==='done')list=list.filter(r=>r.done);
  else if(filter==='today')list=list.filter(r=>!r.done&&sameDay(new Date(r.due),now));
  else if(filter==='week')list=list.filter(r=>!r.done&&new Date(r.due)>=wStart&&new Date(r.due)<wEnd);
  const rank={urgente:0,medio:1,calmo:2};
  list.sort((a,b)=>a.done!==b.done?a.done-b.done:(rank[a.priority]-rank[b.priority])||(new Date(a.due)-new Date(b.due)));
  if(!list.length){wrap.innerHTML=`<div class="empty">Niente qui.<br>Crea un promemoria dalla scheda Nuovo.</div>`;return;}
  list.forEach(r=>wrap.appendChild(itemCard(r)));
}

// ============ SETTIMANA ============
$('#weekPrev').onclick=()=>{weekAnchor.setDate(weekAnchor.getDate()-7);renderWeek();};
$('#weekNext').onclick=()=>{weekAnchor.setDate(weekAnchor.getDate()+7);renderWeek();};
$('#weekToday').onclick=()=>{weekAnchor=startOfWeek(new Date());renderWeek();};
function renderWeek(){
  const wrap=$('#weekWrap');wrap.innerHTML='';
  const start=new Date(weekAnchor),end=new Date(start);end.setDate(end.getDate()+6);
  $('#weekLabel').textContent=`${start.getDate()} ${MON[start.getMonth()].toLowerCase()} – ${end.getDate()} ${MON[end.getMonth()].toLowerCase()} ${end.getFullYear()}`;
  const today=new Date();
  for(let i=0;i<7;i++){
    const day=new Date(start);day.setDate(day.getDate()+i);
    const items=reminders.filter(r=>sameDay(new Date(r.due),day)).sort((a,b)=>new Date(a.due)-new Date(b.due));
    const sec=document.createElement('div');sec.className='wday';
    sec.innerHTML=`<div class="wday-head ${sameDay(day,today)?'istoday':''}"><span class="d">${day.getDate()}</span><span class="n">${DOW[i]}</span></div>`;
    if(!items.length){const e=document.createElement('div');e.className='empty-day';e.textContent='—';sec.appendChild(e);}
    else items.forEach(r=>sec.appendChild(itemCard(r)));
    wrap.appendChild(sec);
  }
}

// ============ MESE ============
$('#monthPrev').onclick=()=>{monthAnchor.setMonth(monthAnchor.getMonth()-1);selectedDay=null;renderMonth();};
$('#monthNext').onclick=()=>{monthAnchor.setMonth(monthAnchor.getMonth()+1);selectedDay=null;renderMonth();};
$('#monthToday').onclick=()=>{monthAnchor=new Date();monthAnchor.setDate(1);selectedDay=new Date();renderMonth();};
function renderMonth(){
  const grid=$('#monthGrid');grid.innerHTML='';
  const y=monthAnchor.getFullYear(),m=monthAnchor.getMonth();
  $('#monthLabel').textContent=`${MON[m]} ${y}`;
  const first=new Date(y,m,1),gridStart=startOfWeek(first),today=new Date();
  for(let i=0;i<42;i++){
    const day=new Date(gridStart);day.setDate(day.getDate()+i);
    const out=day.getMonth()!==m;
    const items=reminders.filter(r=>sameDay(new Date(r.due),day));
    const cell=document.createElement('div');
    cell.className=`cell${out?' out':''}${sameDay(day,today)?' istoday':''}${selectedDay&&sameDay(day,selectedDay)?' sel':''}`;
    const present=[...new Set(items.map(r=>r.priority))];
    cell.innerHTML=`<span class="num">${day.getDate()}</span><div class="dots">${present.map(p=>`<span class="pdot ${p}"></span>`).join('')}</div>`;
    cell.onclick=()=>{selectedDay=new Date(day);renderMonth();};
    grid.appendChild(cell);
  }
  const det=$('#dayDetail');det.innerHTML='';
  if(selectedDay){
    const items=reminders.filter(r=>sameDay(new Date(r.due),selectedDay)).sort((a,b)=>new Date(a.due)-new Date(b.due));
    const h=document.createElement('h3');
    h.textContent=`${DOW[(selectedDay.getDay()+6)%7]} ${selectedDay.getDate()} ${MON[selectedDay.getMonth()].toLowerCase()}`;
    det.appendChild(h);
    if(!items.length){const e=document.createElement('div');e.className='empty-day';e.textContent='Nessun promemoria.';det.appendChild(e);}
    else items.forEach(r=>det.appendChild(itemCard(r)));
  }
}

// ============ MODALE MODIFICA ============
function openEdit(r){
  editId=r.id; editTag=r.priority;
  $('#eNote').value=r.text; $('#eDetail').value=r.note||'';
  const d=new Date(r.due);
  $('#eDate').value=`${d.getFullYear()}-${pad(d.getMonth()+1)}-${pad(d.getDate())}`;
  $('#eTime').value=`${pad(d.getHours())}:${pad(d.getMinutes())}`;
  $('#eRepeat').value=r.repeat||'none';
  document.querySelectorAll('#ePriority .tag').forEach(b=>b.classList.toggle('on',b.dataset.k===r.priority));
  $('#editModal').classList.remove('hidden');
}
function closeEdit(){$('#editModal').classList.add('hidden');editId=null;}
document.querySelectorAll('#ePriority .tag').forEach(b=>b.addEventListener('click',()=>{
  document.querySelectorAll('#ePriority .tag').forEach(x=>x.classList.remove('on'));
  b.classList.add('on');editTag=b.dataset.k;
}));
document.querySelectorAll('[data-snooze]').forEach(b=>b.addEventListener('click',()=>{
  const cur=new Date(`${$('#eDate').value}T${$('#eTime').value}`);
  let d=new Date(cur);
  if(b.dataset.snooze==='1h')d=new Date(Date.now()+3600000);
  else if(b.dataset.snooze==='tom'){d.setDate(d.getDate()+1);}
  else if(b.dataset.snooze==='week'){d.setDate(d.getDate()+7);}
  $('#eDate').value=`${d.getFullYear()}-${pad(d.getMonth()+1)}-${pad(d.getDate())}`;
  $('#eTime').value=`${pad(d.getHours())}:${pad(d.getMinutes())}`;
}));
$('#eCancel').onclick=closeEdit;
$('#editModal').addEventListener('click',e=>{if(e.target.id==='editModal')closeEdit();});
$('#eSave').onclick=async()=>{
  const text=$('#eNote').value.trim();
  if(!text){toast('Il testo non può essere vuoto.');return;}
  const due=new Date(`${$('#eDate').value}T${$('#eTime').value}`).toISOString();
  try{
    await api('/reminders/'+editId,{method:'PATCH',body:JSON.stringify({
      text, note:$('#eDetail').value.trim(), due, priority:editTag, repeat:$('#eRepeat').value })});
    closeEdit(); await loadAll(); toast('Aggiornato.');
  }catch(e){toast(e.message);}
};

// ============ EXPORT .ics ============
function icsDate(d){return d.getUTCFullYear()+pad(d.getUTCMonth()+1)+pad(d.getUTCDate())+'T'+pad(d.getUTCHours())+pad(d.getUTCMinutes())+pad(d.getUTCSeconds())+'Z';}
const esc=s=>s.replace(/\\/g,'\\\\').replace(/;/g,'\\;').replace(/,/g,'\\,').replace(/\n/g,'\\n');
const RRULE={daily:'FREQ=DAILY',weekly:'FREQ=WEEKLY',monthly:'FREQ=MONTHLY'};
function exportICS(r){
  const start=new Date(r.due),end=new Date(start.getTime()+1800000);
  const lines=['BEGIN:VCALENDAR','VERSION:2.0','PRODID:-//Nota//IT','BEGIN:VEVENT',
    'UID:nota-'+r.id+'@nota','DTSTAMP:'+icsDate(new Date()),
    'DTSTART:'+icsDate(start),'DTEND:'+icsDate(end),
    'SUMMARY:'+esc(EMOJI[r.priority]+' '+r.text)];
  if(r.note)lines.push('DESCRIPTION:'+esc(r.note));
  if(r.repeat&&RRULE[r.repeat])lines.push('RRULE:'+RRULE[r.repeat]);
  lines.push('BEGIN:VALARM','ACTION:DISPLAY','DESCRIPTION:'+esc(r.text),'TRIGGER:-PT0M','END:VALARM','END:VEVENT','END:VCALENDAR');
  const url=URL.createObjectURL(new Blob([lines.join('\r\n')],{type:'text/calendar'}));
  const a=document.createElement('a');a.href=url;a.download='promemoria.ics';
  document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),4000);
  toast('Apri per aggiungerlo al Calendario.');
}

// ============ IMPOSTAZIONI: push + backup ============
function urlB64ToUint8(base64){
  const p='='.repeat((4-base64.length%4)%4);
  const b=(base64+p).replace(/-/g,'+').replace(/_/g,'/');
  const raw=atob(b);return Uint8Array.from([...raw].map(c=>c.charCodeAt(0)));
}
async function initPush(){
  const state=$('#pushState'),btn=$('#pushBtn');
  let info; try{info=await api('/push/key',{method:'GET'});}catch{ btn.style.display='none'; return; }
  if(!info.enabled){state.textContent='Non configurate sul server (vedi guida). Puoi usare l\'export nel Calendario.';btn.style.display='none';return;}
  if(Notification.permission==='granted'){state.textContent='Attive su questo dispositivo.';btn.textContent='OK';}
  btn.onclick=async()=>{
    try{
      const perm=await Notification.requestPermission();
      if(perm!=='granted'){toast('Permesso negato.');return;}
      const reg=await navigator.serviceWorker.ready;
      const sub=await reg.pushManager.subscribe({userVisibleOnly:true,applicationServerKey:urlB64ToUint8(info.key)});
      await api('/push/subscribe',{method:'POST',body:JSON.stringify({subscription:sub})});
      state.textContent='Attive su questo dispositivo.';btn.textContent='OK';toast('Notifiche attivate.');
    }catch(e){toast('Non è stato possibile attivare.');}
  };
}
$('#exportBtn').onclick=()=>{window.location.href='/api/export';};
$('#importBtn').onclick=()=>$('#importFile').click();
$('#importFile').onchange=async e=>{
  const f=e.target.files[0];if(!f)return;
  try{const data=JSON.parse(await f.text());
    const res=await api('/import',{method:'POST',body:JSON.stringify(data)});
    await loadAll();toast(`Importati ${res.imported} promemoria.`);
  }catch(err){toast('File non valido.');}
  e.target.value='';
};

// ============ NAV ============
function go(page){
  currentPage=page;
  document.querySelectorAll('.page').forEach(p=>p.classList.toggle('hidden',p.dataset.page!==page));
  document.querySelectorAll('.tab').forEach(t=>t.classList.toggle('on',t.dataset.go===page));
  window.scrollTo(0,0);renderCurrent();
}
function renderCurrent(){
  if(currentPage==='list')renderList();
  else if(currentPage==='week')renderWeek();
  else if(currentPage==='month')renderMonth();
}
document.querySelectorAll('.tab').forEach(t=>t.addEventListener('click',()=>go(t.dataset.go)));

// ============ start ============
if('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').then(initPush).catch(()=>{});
loadAll().catch(()=>toast('Server non raggiungibile.'));
