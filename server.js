import express from 'express';
import { DatabaseSync } from 'node:sqlite';
import webpush from 'web-push';
import { fileURLToPath } from 'url';
import { dirname, join } from 'path';
import fs from 'fs';

const __dirname = dirname(fileURLToPath(import.meta.url));
const app = express();
app.use(express.json({ limit: '2mb' }));

// --- Database ---
const DATA_DIR = fs.existsSync('/data') ? '/data' : join(__dirname, 'data');
if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
const db = new DatabaseSync(join(DATA_DIR, 'nota.db'));

db.exec(`
  CREATE TABLE IF NOT EXISTS reminders (
    id         INTEGER PRIMARY KEY AUTOINCREMENT,
    text       TEXT NOT NULL,
    note       TEXT DEFAULT '',
    list       TEXT DEFAULT 'Generale',
    due        TEXT NOT NULL,
    priority   TEXT NOT NULL DEFAULT 'medio',
    repeat     TEXT NOT NULL DEFAULT 'none',   -- none|daily|weekly|monthly
    done       INTEGER NOT NULL DEFAULT 0,
    done_at    TEXT,
    notified   INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS subs (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    endpoint TEXT UNIQUE NOT NULL,
    data TEXT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS meta (k TEXT PRIMARY KEY, v TEXT);
`);

// migrazione morbida per db già esistenti (v1 -> v2)
for (const [col, def] of [
  ['note',"TEXT DEFAULT ''"], ['list',"TEXT DEFAULT 'Generale'"],
  ['repeat',"TEXT NOT NULL DEFAULT 'none'"], ['notified',"INTEGER NOT NULL DEFAULT 0"]
]) {
  try { db.exec(`ALTER TABLE reminders ADD COLUMN ${col} ${def}`); } catch {}
}

// --- VAPID (push) ---
function getKeys() {
  let pub = process.env.VAPID_PUBLIC, priv = process.env.VAPID_PRIVATE;
  if (!pub || !priv) {
    const row = db.prepare('SELECT v FROM meta WHERE k=?').get('vapid');
    if (row) { const k = JSON.parse(row.v); pub = k.publicKey; priv = k.privateKey; }
    else {
      const k = webpush.generateVAPIDKeys();
      db.prepare('INSERT OR REPLACE INTO meta (k,v) VALUES (?,?)').run('vapid', JSON.stringify(k));
      pub = k.publicKey; priv = k.privateKey;
    }
  }
  return { pub, priv };
}
const KEYS = getKeys();
const PUSH_ON = !!(KEYS.pub && KEYS.priv);
if (PUSH_ON) webpush.setVapidDetails('mailto:nota@example.com', KEYS.pub, KEYS.priv);

// --- helpers ---
const V = ['urgente','medio','calmo'];
const R = ['none','daily','weekly','monthly'];
function serialize(r){
  return { id:r.id, text:r.text, note:r.note||'', list:r.list||'Generale',
    due:r.due, priority:r.priority, repeat:r.repeat||'none',
    done:!!r.done, doneAt:r.done_at, createdAt:r.created_at };
}
function nextDue(iso, repeat){
  const d = new Date(iso);
  if (repeat==='daily') d.setDate(d.getDate()+1);
  else if (repeat==='weekly') d.setDate(d.getDate()+7);
  else if (repeat==='monthly') d.setMonth(d.getMonth()+1);
  else return null;
  return d.toISOString();
}

// --- API reminders ---
app.get('/api/reminders', (req,res)=>{
  res.json(db.prepare('SELECT * FROM reminders ORDER BY due ASC').all().map(serialize));
});

app.post('/api/reminders', (req,res)=>{
  const b = req.body||{};
  if(!b.text || !b.due) return res.status(400).json({error:'Servono testo e data.'});
  const info = db.prepare(`INSERT INTO reminders
    (text,note,list,due,priority,repeat,created_at) VALUES (?,?,?,?,?,?,?)`).run(
    String(b.text).trim(), b.note?String(b.note).trim():'', b.list?String(b.list).trim():'Generale',
    b.due, V.includes(b.priority)?b.priority:'medio', R.includes(b.repeat)?b.repeat:'none',
    new Date().toISOString());
  res.status(201).json(serialize(db.prepare('SELECT * FROM reminders WHERE id=?').get(Number(info.lastInsertRowid))));
});

app.patch('/api/reminders/:id', (req,res)=>{
  const id=Number(req.params.id);
  const cur=db.prepare('SELECT * FROM reminders WHERE id=?').get(id);
  if(!cur) return res.status(404).json({error:'Non trovato.'});
  const b=req.body||{};
  const markingDone = b.done!==undefined && b.done && !cur.done;

  // se completo un ricorrente, creo la prossima occorrenza
  if(markingDone && (cur.repeat||'none')!=='none'){
    const nd = nextDue(cur.due, cur.repeat);
    if(nd) db.prepare(`INSERT INTO reminders (text,note,list,due,priority,repeat,created_at)
      VALUES (?,?,?,?,?,?,?)`).run(cur.text,cur.note,cur.list,nd,cur.priority,cur.repeat,new Date().toISOString());
  }

  const next={
    text: b.text!==undefined?String(b.text).trim():cur.text,
    note: b.note!==undefined?String(b.note).trim():cur.note,
    list: b.list!==undefined?String(b.list).trim():cur.list,
    due:  b.due!==undefined?b.due:cur.due,
    priority: V.includes(b.priority)?b.priority:cur.priority,
    repeat: R.includes(b.repeat)?b.repeat:cur.repeat,
    done: b.done!==undefined?(b.done?1:0):cur.done,
  };
  const done_at = next.done ? (cur.done?cur.done_at:new Date().toISOString()) : null;
  const notified = b.due!==undefined ? 0 : cur.notified; // se sposto la data, rinotifico
  db.prepare(`UPDATE reminders SET text=?,note=?,list=?,due=?,priority=?,repeat=?,done=?,done_at=?,notified=? WHERE id=?`)
    .run(next.text,next.note,next.list,next.due,next.priority,next.repeat,next.done,done_at,notified,id);
  res.json(serialize(db.prepare('SELECT * FROM reminders WHERE id=?').get(id)));
});

app.delete('/api/reminders/:id',(req,res)=>{
  db.prepare('DELETE FROM reminders WHERE id=?').run(Number(req.params.id));
  res.status(204).end();
});

// --- backup / import ---
app.get('/api/export',(req,res)=>{
  const rows=db.prepare('SELECT * FROM reminders').all().map(serialize);
  res.setHeader('Content-Disposition','attachment; filename="nota-backup.json"');
  res.json({ version:2, exportedAt:new Date().toISOString(), reminders:rows });
});
app.post('/api/import',(req,res)=>{
  const arr = req.body?.reminders;
  if(!Array.isArray(arr)) return res.status(400).json({error:'File non valido.'});
  const ins=db.prepare(`INSERT INTO reminders (text,note,list,due,priority,repeat,done,done_at,created_at)
    VALUES (?,?,?,?,?,?,?,?,?)`);
  let count=0;
  db.exec('BEGIN');
  try{
    for(const r of arr){
      if(!r.text||!r.due) continue;
      ins.run(String(r.text),r.note||'',r.list||'Generale',r.due,
        V.includes(r.priority)?r.priority:'medio', R.includes(r.repeat)?r.repeat:'none',
        r.done?1:0, r.doneAt||null, r.createdAt||new Date().toISOString());
      count++;
    }
    db.exec('COMMIT');
  }catch(e){ db.exec('ROLLBACK'); return res.status(500).json({error:'Import fallito.'}); }
  res.json({ imported:count });
});

// --- push ---
app.get('/api/push/key',(req,res)=> res.json({ enabled:PUSH_ON, key:PUSH_ON?KEYS.pub:null }));
app.post('/api/push/subscribe',(req,res)=>{
  const s=req.body?.subscription;
  if(!s?.endpoint) return res.status(400).json({error:'Subscription mancante.'});
  db.prepare('INSERT OR REPLACE INTO subs (endpoint,data) VALUES (?,?)').run(s.endpoint, JSON.stringify(s));
  res.json({ ok:true });
});

// controllo periodico: promemoria scaduti e non notificati
async function checkDue(){
  if(!PUSH_ON) return;
  const now=new Date().toISOString();
  const due=db.prepare('SELECT * FROM reminders WHERE done=0 AND notified=0 AND due<=?').all(now);
  if(!due.length) return;
  const subs=db.prepare('SELECT * FROM subs').all();
  for(const r of due){
    const payload=JSON.stringify({ title:'Nota', body:r.text, id:r.id });
    for(const s of subs){
      try{ await webpush.sendNotification(JSON.parse(s.data), payload); }
      catch(err){ if(err.statusCode===410||err.statusCode===404) db.prepare('DELETE FROM subs WHERE endpoint=?').run(JSON.parse(s.data).endpoint); }
    }
    db.prepare('UPDATE reminders SET notified=1 WHERE id=?').run(r.id);
  }
}
setInterval(checkDue, 60*1000);

// --- static ---
app.use(express.static(join(__dirname,'public')));
const PORT=process.env.PORT||3000;
app.listen(PORT, ()=>console.log(`Nota su http://localhost:${PORT} (push: ${PUSH_ON?'on':'off'})`));
