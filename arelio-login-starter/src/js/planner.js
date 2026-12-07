import {auth,db} from './firebase.js';
import {onAuthStateChanged} from 'firebase/auth';
import {collection,doc,onSnapshot,setDoc,updateDoc,writeBatch,serverTimestamp,runTransaction} from 'firebase/firestore';
import {openMaterialViewer} from './material-viewer.js';
import {suggestPlan} from './planner-ai.js';
const $=id=>document.getElementById(id), root=$('plannerPage');
const node=(p,t,c='',s='')=>{const e=document.createElement(t);e.className=c;e.textContent=s;p.append(e);return e;};
const btn=(p,s,fn,c='sp-button')=>{const b=node(p,'button',c,s);b.type='button';b.onclick=fn;return b;};
const icon=(p,n)=>{const i=node(p,'i');i.dataset.lucide=n;return i;};
export const dateKey=d=>`${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;
const parse=s=>new Date(s+'T12:00:00');
const shift=(d,n)=>{const a=new Date(d);a.setDate(a.getDate()+n);return a;};
const monday=d=>shift(d,-((d.getDay()+6)%7));
const today=()=>dateKey(new Date());
const fmt=d=>d.toLocaleDateString('id-ID',{weekday:'long',day:'numeric',month:'long'});
const colors=['green','purple','blue','pink','yellow'];
let uid=null, generation=0, listeners=[], agendas=[], folders=[], materials=[], ready=false, selected=today(), monthly=false, busy=false, notice='', timer=null, draft=null, aiBusy=false;
// Riwayat sesi independen dari agenda.
let studySessions=[], sessionsReady=false, sessionsError=false;
const coll=()=>collection(db,'users',uid,'schedules');
const sessionCollection=u=>collection(db,'users',u,'studySessions');
const secondsValue=x=>Number.isFinite(Number(x))?Math.max(0,Math.floor(Number(x))):0;
const validDate=x=>typeof x==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(x);
export const studyStatsReady=()=>ready&&sessionsReady;
export const studyStatsError=()=>sessionsError;
export function studyActivityRows(){
  const rows=studySessions.filter(x=>validDate(x.date)&&secondsValue(x.seconds)>0);
  const totals=new Map();
  for(const x of rows) totals.set(x.agendaId,(totals.get(x.agendaId)||0)+secondsValue(x.seconds));
  // Data versi lama belum mempunyai tanggal sesi: gunakan tanggal agenda.
  // Kurangi durasi yang sudah dicatat agar tidak terhitung dua kali.
  for(const a of agendas){
    const remaining=Math.max(0,secondsValue(a.actualSeconds)-Math.max(secondsValue(a.loggedSeconds),totals.get(a.id)||0));
    if(remaining&&validDate(a.date))rows.push({agendaId:a.id,date:a.date,seconds:remaining,kind:'legacy-estimate'});
  }
  return rows;
}
function legacySeconds(a){return Math.max(0,secondsValue(a.actualSeconds)-secondsValue(a.loggedSeconds));}
function archiveLegacy(tx,u,a,id,archiveRef){
  const seconds=legacySeconds(a);
  if(seconds){
    if(!validDate(a.date))throw new Error('Tanggal agenda lama tidak valid.');
    tx.set(archiveRef,{agendaId:id,title:a.title||'Agenda belajar',date:a.date,seconds,kind:'legacy-estimate',createdAt:serverTimestamp()});
  }
  return seconds;
}
// Arsipkan durasi lama sebelum tanggal agenda diubah atau agenda dihapus.
async function changeAgendaPreservingHistory(u,id,data=null){
  const agendaRef=doc(db,'users',u,'schedules',id);
  const archiveRef=doc(sessionCollection(u));
  return runTransaction(db,async tx=>{
    const snap=await tx.get(agendaRef);
    if(!snap.exists())throw new Error('Agenda tidak ditemukan.');
    const a=snap.data();
    const archived=archiveLegacy(tx,u,a,id,archiveRef);
    if(data===null)tx.delete(agendaRef);
    else tx.update(agendaRef,{...data,loggedSeconds:secondsValue(a.loggedSeconds)+archived});
  });
}

const ref=id=>doc(coll(),id);
export const dayAgendas=key=>agendas.filter(a=>a.date===key).sort((a,b)=>a.time.localeCompare(b.time));
export const plannerReady=()=>ready;
export function upcomingMaterialAgenda(id){return agendas.filter(a=>!a.done&&a.materialId===id&&a.date+'T'+a.time>=dateKey(new Date())+'T'+new Date().toTimeString().slice(0,5)).sort((a,b)=>(a.date+a.time).localeCompare(b.date+b.time))[0]||null;}
export function scheduleMaterial(m){if(!ready||!uid){alert('Jadwal belum siap. Coba lagi.');return;}openPlanner(today());editAgenda(null,today(),m);}

function broadcast(){
  const total=studyActivityRows().reduce((n,a)=>n+secondsValue(a.seconds),0);
  const minutes=Math.floor(total/60);
  const stat=$('totalStudyTime');
  if(stat)stat.textContent=!studyStatsReady()?'…':minutes>=60?`${Math.floor(minutes/60)} jam ${minutes%60} mnt`:`${minutes} menit`;
  render();window.dispatchEvent(new Event('arelioSchedulesChanged'));
}
function field(p,label,type,value='',attrs={}){const l=node(p,'label','sp-field');node(l,'span','',label);const input=node(l,type==='select'?'select':type==='textarea'?'textarea':'input');if(!['select','textarea'].includes(type))input.type=type;Object.assign(input,attrs);input.value=value;return input;}
function opt(s,v,t){const o=node(s,'option','',t);o.value=v;}
function dialog(title){const d=node(document.body,'dialog','sp-dialog');const head=node(d,'div','sp-head');node(head,'h2','',title);btn(head,'×',()=>d.close(),'sp-icon');d.addEventListener('close',()=>d.remove());return d;}
function errorText(p,s){p.textContent=s;}
async function action(fn){if(!uid||!ready||busy)return;const v=generation;busy=true;try{await fn();if(v===generation)notice='Perubahan tersimpan.';}catch(e){if(v===generation)notice=e.message||'Gagal menyimpan.';}finally{if(v===generation){busy=false;broadcast();}}}
export function editAgenda(a=null,key=selected,preset=null){if(!uid||!ready)return;const u=uid,v=generation,d=dialog(a?'Edit agenda':'Tambah agenda'),f=node(d,'form','sp-form');const title=field(f,'Judul agenda','text',a?.title||(preset?'Pelajari '+preset.name:''),{required:true,maxLength:100});const date=field(f,'Tanggal','date',a?.date||key,{required:true});const time=field(f,'Jam mulai','time',a?.time||'16:00',{required:true});const mins=field(f,'Durasi (menit)','number',String(a?.minutes||30),{required:true,min:5,max:480,step:1});const folder=field(f,'Folder (opsional)','select');opt(folder,'','Tanpa folder');folders.forEach(x=>opt(folder,x.id,x.name));folder.value=a?.folderId||preset?.folderId||'';const material=field(f,'Materi (opsional)','select');function fill(){material.replaceChildren();opt(material,'','Tanpa materi');materials.filter(m=>m.folderId===folder.value).forEach(m=>opt(material,m.id,m.name));}fill();material.value=a?.materialId||preset?.id||'';folder.onchange=fill;const description=field(f,'Catatan','textarea',a?.description||'',{maxLength:200,rows:2});const color=field(f,'Warna','select');colors.forEach((x,i)=>opt(color,x,['Hijau','Ungu','Biru','Pink','Kuning'][i]));color.value=a?.color||'green';const msg=node(f,'p','sp-status');const save=node(f,'button','sp-primary','Simpan agenda');save.type='submit';f.onsubmit=async e=>{e.preventDefault();if(v!==generation||u!==uid)return d.close();if(!title.value.trim())return errorText(msg,'Judul tidak boleh kosong.');save.disabled=true;try{const data={title:title.value.trim(),date:date.value,time:time.value,minutes:Number(mins.value),folderId:folder.value,materialId:material.value,description:description.value.trim(),color:color.value,updatedAt:serverTimestamp()};if(a)await changeAgendaPreservingHistory(u,a.id,data);else await setDoc(doc(collection(db,'users',u,'schedules')),{...data,done:false,actualSeconds:0,createdAt:serverTimestamp()});if(v===generation){selected=data.date;d.close();broadcast();}}catch(e){errorText(msg,e.message);save.disabled=false;}};d.showModal();}
export function openPlanner(key,add=false){selected=key||today();document.querySelector('.nav-item[data-page="Study Planner"]')?.click();broadcast();if(add)editAgenda(null,selected);}
function elapsed(t=timer){return t?Math.max(0,t.elapsed+(t.state==='running'?Date.now()-t.start:0)):0;}
function startTimer(a){if(timer){notice='Selesaikan timer aktif terlebih dahulu.';render();return;}timer={id:a.id,title:a.title,start:Date.now(),elapsed:0,state:'running',uid,sessionId:doc(sessionCollection(uid)).id};render();}
function pauseTimer(state){if(!timer||busy)return;timer.elapsed=elapsed();timer.state=state;if(state==='stopped')timer.studyDate=today();render();}
function resumeTimer(){if(!timer||busy)return;timer.start=Date.now();timer.state='running';render();}
async function saveTimer(){
  if(!timer||busy||timer.state!=='stopped'||timer.uid!==uid)return;
  const t=timer,u=uid,seconds=Math.floor(elapsed(t)/1000);
  if(!seconds){notice='Sesi kurang dari satu detik. Lanjutkan atau buang sesi.';render();return;}
  const agendaRef=doc(db,'users',u,'schedules',t.id);
  const sessionRef=doc(sessionCollection(u),t.sessionId);
  const archiveRef=doc(sessionCollection(u));
  await action(async()=>{
    await runTransaction(db,async tx=>{
      const existing=await tx.get(sessionRef);
      if(existing.exists())return; // Retry tidak menggandakan sesi.
      const snap=await tx.get(agendaRef);
      if(!snap.exists())throw new Error('Agenda sudah dihapus. Sesi belum tersimpan.');
      const a=snap.data();
      const archived=archiveLegacy(tx,u,a,t.id,archiveRef);
      tx.set(sessionRef,{agendaId:t.id,title:t.title,date:t.studyDate||today(),seconds,kind:'timer',createdAt:serverTimestamp()});
      tx.update(agendaRef,{actualSeconds:secondsValue(a.actualSeconds)+seconds,loggedSeconds:secondsValue(a.loggedSeconds)+archived+seconds,updatedAt:serverTimestamp()});
    });
    if(timer===t)timer=null;
  });
}
function timerPanel(){const t=node(root,'div','sp-panel sp-timer');const h=node(t,'div','sp-head');const x=node(h,'div');node(x,'small','',timer.state==='running'?'SEDANG BELAJAR':timer.state==='paused'?'SESI DIJEDA':'SESI DIHENTIKAN');node(x,'strong','sp-timer-title',timer.title);const clock=node(h,'p','sp-clock');clock.id='spClock';tick();const row=node(t,'div','sp-timer-actions');if(timer.state==='running'){btn(row,'Jeda',()=>pauseTimer('paused'));btn(row,'Stop',()=>pauseTimer('stopped'),'sp-stop');}else if(timer.state==='paused'){btn(row,'Lanjutkan',resumeTimer,'sp-primary');btn(row,'Stop',()=>pauseTimer('stopped'),'sp-stop');}else{node(t,'p','sp-status','Simpan durasi belajar atau lanjutkan sesi.');btn(row,'Simpan & keluar',saveTimer,'sp-primary').disabled=busy;btn(row,'Lanjutkan',resumeTimer).disabled=busy;btn(row,'Buang sesi',()=>{if(!busy&&confirm('Buang durasi sesi ini?')){timer=null;render();}},'sp-stop').disabled=busy;}}
export function agendaRow(parent,a,compact=false){const r=node(parent,'article',`sp-agenda sp-${colors.includes(a.color)?a.color:'green'}${a.done?' sp-done':''}`);node(r,'time','sp-time',a.time.replace(':','.'));const info=node(r,'div','sp-agenda-info');node(info,'strong','',a.title);const folder=folders.find(f=>f.id===a.folderId);node(info,'small','',[folder?.name,`${a.minutes} menit`,a.done?'Selesai':''].filter(Boolean).join(' · '));if(!compact&&a.description)node(info,'p','',a.description);if(compact)return;const actions=node(r,'div','sp-agenda-actions');const menu=node(actions,'details','sp-menu');const sum=node(menu,'summary','sp-icon');sum.setAttribute('aria-label','Opsi agenda');icon(sum,'ellipsis-vertical');const drop=node(menu,'div','sp-dropdown');btn(drop,'Ubah agenda',()=>{menu.open=false;editAgenda(a);});btn(drop,'Hapus',()=>{menu.open=false;if(timer?.id===a.id){notice='Hentikan timer dahulu.';render();return;}if(confirm('Hapus agenda ini?'))action(()=>changeAgendaPreservingHistory(uid,a.id));});const linked=materials.find(m=>m.id===a.materialId);if(linked){const read=btn(actions,'Buka materi',()=>openMaterialViewer(linked),'sp-action');icon(read,'book-open');}const check=btn(actions,a.done?'Selesai':'Selesaikan',()=>action(()=>updateDoc(ref(a.id),{done:!a.done,updatedAt:serverTimestamp()})),'sp-action');check.setAttribute('aria-label',a.done?'Batalkan selesai':'Tandai selesai');check.setAttribute('aria-pressed',String(!!a.done));icon(check,'check-circle');if(!a.done){const play=btn(actions,'Mulai belajar',()=>startTimer(a),'sp-action');icon(play,'play');}}
function render(){root.replaceChildren();const intro=node(root,'div','sp-intro');node(intro,'p','','Atur waktumu, belajar dengan ritmemu sendiri.');if(!uid||!ready){node(root,'p','sp-status',notice||'Memuat jadwal belajar…');return;}const stats=node(root,'div','sp-stats');const td=dayAgendas(today());for(const [n,label] of [[td.length,'Agenda hari ini'],[td.reduce((s,a)=>s+a.minutes,0)+' menit','Target belajar hari ini'],[td.filter(a=>a.done).length,'Agenda selesai']]){const c=node(stats,'div','sp-panel');node(c,'strong','sp-stat',String(n));node(c,'small','',label);}if(timer)timerPanel();const grid=node(root,'div','sp-grid');const cal=node(grid,'div','sp-panel');const head=node(cal,'div','sp-head');const d=parse(selected);node(head,'h2','',d.toLocaleDateString('id-ID',{month:'long',year:'numeric'}));const controls=node(head,'div','sp-controls');btn(controls,'‹',()=>move(-1));btn(controls,monthly?'Bulan':'Minggu',()=>{monthly=!monthly;render();});btn(controls,'›',()=>move(1));const days=node(cal,'div','sp-calendar');['Sen','Sel','Rab','Kam','Jum','Sab','Min'].forEach(n=>node(days,'span','sp-weekday',n));const first=monthly?monday(new Date(d.getFullYear(),d.getMonth(),1,12)):monday(d);const last=monthly?new Date(d.getFullYear(),d.getMonth()+1,0,12):shift(first,6);const count=monthly?Math.ceil((Math.round((last-first)/86400000)+1)/7)*7:7;for(let i=0;i<count;i++){const day=shift(first,i),key=dateKey(day);const b=btn(days,String(day.getDate()),()=>{selected=key;render();},'sp-day');b.classList.toggle('selected',key===selected);b.classList.toggle('outside',monthly&&day.getMonth()!==d.getMonth());b.setAttribute('aria-pressed',String(key===selected));b.setAttribute('aria-label',fmt(day));if(dayAgendas(key).length)node(b,'span','sp-dot');}const listPanel=node(grid,'div','sp-panel');const lh=node(listPanel,'div','sp-head');node(lh,'h2','',fmt(d));btn(lh,'+ Tambah',()=>editAgenda(),'sp-primary');const list=node(listPanel,'div','sp-list');const items=dayAgendas(selected);if(!items.length)node(list,'p','sp-empty','Belum ada agenda. Tambahkan jadwal belajarmu.');items.forEach(a=>agendaRow(list,a));const ai=node(root,'div','sp-panel sp-ai');node(ai,'h2','','Susun jadwal dengan AI');node(ai,'p','','Gemini menyusun agenda berdasarkan topik folder pilihanmu.');btn(ai,'✦ Generate AI Study Plan',openAI,'sp-primary');if(notice)node(root,'p','sp-status',notice);window.lucide?.createIcons();}
function move(n){const d=parse(selected);if(monthly)d.setMonth(d.getMonth()+n,1);else d.setDate(d.getDate()+7*n);selected=dateKey(d);render();}
function tick(){const e=$('spClock');if(e&&timer){const s=Math.floor(elapsed()/1000);e.textContent=`${String(Math.floor(s/3600)).padStart(2,'0')}:${String(Math.floor(s/60)%60).padStart(2,'0')}:${String(s%60).padStart(2,'0')}`;}}
setInterval(tick,1000);
function openAI(){if(aiBusy)return;const u=uid,v=generation,d=dialog('AI Study Plan'),f=node(d,'form','sp-form');const folder=field(f,'Topik / folder','select');folders.forEach(x=>opt(folder,x.id,x.name));folder.required=true;const date=field(f,'Mulai tanggal','date',selected,{required:true});const days=field(f,'Jumlah hari','number','3',{min:1,max:7,required:true});const time=field(f,'Jam belajar','time','19:00',{required:true});const mins=field(f,'Menit per hari','number','30',{min:5,max:180,required:true});const label=node(f,'label','sp-consent');const consent=node(label,'input');consent.type='checkbox';consent.required=true;node(label,'span','','Saya setuju nama folder dan judul materi dikirim ke Gemini. Jangan gunakan judul yang berisi data rahasia.');const msg=node(f,'p','sp-status');const preview=node(f,'div','sp-list');const go=node(f,'button','sp-primary','Buat rekomendasi');go.type='submit';let plans=null;f.onsubmit=async e=>{e.preventDefault();if(aiBusy||v!==generation||!folder.value)return;aiBusy=true;go.disabled=true;try{if(plans){const batch=writeBatch(db);for(const a of plans)batch.set(doc(collection(db,'users',u,'schedules')),{...a,done:false,actualSeconds:0,createdAt:serverTimestamp(),updatedAt:serverTimestamp()});await batch.commit();if(v===generation){selected=plans[0].date;d.close();broadcast();}return;}msg.textContent='Gemini sedang menyusun jadwal…';const id=folder.value,topics=[folders.find(x=>x.id===id)?.name,...materials.filter(x=>x.folderId===id).map(x=>x.name)].filter(Boolean).slice(0,40);const start=date.value,n=Number(days.value),clock=time.value,duration=Number(mins.value);const suggestions=await suggestPlan({topics,start,days:n,time:clock,minutes:duration});if(v!==generation||!d.open)return;plans=suggestions.map((x,i)=>({...x,date:dateKey(shift(parse(start),i)),time:clock,minutes:duration,folderId:id,materialId:'',color:colors[i%colors.length]}));preview.replaceChildren();plans.forEach(a=>{const r=node(preview,'div','sp-preview');node(r,'strong','',a.date+' · '+a.title);node(r,'p','',a.description);const pick=field(r,'Materi terkait (opsional)','select');opt(pick,'','Tanpa materi');materials.filter(m=>m.folderId===id).forEach(m=>opt(pick,m.id,m.name));pick.onchange=()=>{a.materialId=pick.value;};});for(const x of [folder,date,days,time,mins,consent])x.disabled=true;go.textContent='Simpan semua agenda';msg.textContent='Periksa rekomendasi sebelum menyimpan. Tidak ada jadwal yang diubah.';}catch(e){msg.textContent=e.message||'Gagal membuat jadwal.';}finally{if(v===generation){aiBusy=false;go.disabled=false;}}};d.showModal();}
onAuthStateChanged(auth,user=>{generation++;listeners.forEach(f=>f());listeners=[];uid=user?.uid||null;agendas=[];folders=[];materials=[];studySessions=[];sessionsReady=false;sessionsError=false;ready=false;busy=false;aiBusy=false;timer=null;notice='';selected=today();document.querySelectorAll('.sp-dialog').forEach(d=>d.close());broadcast();if(!uid)return;const v=generation;for(const name of ['schedules','folders','materials','studySessions'])listeners.push(onSnapshot(collection(db,'users',uid,name),snap=>{if(v!==generation)return;const data=snap.docs.map(d=>({...d.data(),id:d.id}));if(name==='schedules'){agendas=data.filter(a=>typeof a.date==='string'&&typeof a.time==='string'&&Number.isFinite(a.minutes));ready=true;}else if(name==='folders')folders=data;else if(name==='studySessions'){studySessions=data;sessionsReady=true;sessionsError=false;}else materials=data;broadcast();},e=>{if(v===generation){if(name==='studySessions'){sessionsReady=false;sessionsError=true;}if(name==='schedules')ready=false;notice='Gagal memuat '+name+': '+e.message;broadcast();}}));});
render();
