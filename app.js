'use strict';
const GROUPS={live:['Існуючі','#1f5c4a'],dev:['В розробці','#2d4696'],plan:['Заплановані','#8a6400']};
const STATUS={'':'Не визначено',ok:'Реалізовано',wip:'У розробці',pl:'Заплановано'};
const PRI=['Високий','Середній','Низький','Не вказано'];
const view=document.getElementById('view'),net=document.getElementById('net');
const get=k=>{try{return JSON.parse(localStorage.getItem(k))}catch(e){return null}};
const set=(k,v)=>localStorage.setItem(k,JSON.stringify(v));
const URL_='https://ggupnkhuzgpzdrhjpgyu.supabase.co',KEY='sb_publishable_p3i3EYymhsI8fucLMBETag_f3pCpCXi';
let code=get('code'),db=get('db'),busy=false,msg='',form=null,polling=false,shots={};
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const canSave=()=>navigator.onLine&&!busy&&!!code&&!!db;
const isNew=f=>f.added&&Date.now()-Date.parse(f.added)<14*864e5;
async function rpc(fn,args={}){
  const r=await fetch(URL_+'/rest/v1/rpc/'+fn,{method:'POST',headers:{apikey:KEY,'Content-Type':'application/json'},body:JSON.stringify({code,...args})});
  const t=await r.text(),j=t?JSON.parse(t):null;
  if(!r.ok)throw new Error(j?.message||r.status);
  return j;
}
// Кожні 3 секунди питаємо, чи хтось щось змінив.
async function load(){
  if(!code||!navigator.onLine||polling)return;
  polling=true;
  try{
    const j=await rpc('get_state',{since:db?.rev||0});
    const had=msg;msg='';
    if(j.apps){db={rev:j.rev,apps:j.apps.map(a=>({...a.data,id:a.id,ver:a.ver}))};shots={};try{set('db',db)}catch(e){}if(!form)render()}
    else if(had&&!form)render();
  }catch(e){
    if(e.message==='bad_code'){code=db=null;localStorage.clear();form=null;msg='Невірний код.'}
    else msg='Немає зв’язку з базою.';
    if(!form)render();
  }finally{polling=false}
}
async function send(fn,args,done){
  if(!canSave())return alert('Щоб зберегти, потрібен інтернет.');
  busy=true;
  try{
    await rpc(fn,args);form=null;busy=false;
    while(polling)await new Promise(r=>setTimeout(r,100));
    await load();done&&done();render();
  }catch(e){
    busy=false;
    if(e.message==='conflict'){form=null;await load();render();alert('Хтось щойно змінив цей додаток. Я оновив дані, повторіть свою зміну.')}
    else alert('Не збережено ('+e.message+').');
  }
}
function save(id,change,done){
  const old=db.apps.find(a=>a.id===id),app=old?structuredClone(old):{fns:[]};
  change(app);const expected=old?old.ver:0;delete app.id;delete app.ver;
  return send('save_app',{app_id:id,app,expected},done);
}
const field=(n,l,v='',type='input')=>`<label>${l}<${type} name="${n}" ${type==='input'?`value="${esc(v)}"`:''}>${type==='textarea'?esc(v)+'</textarea>':''}</label>`;
const select=(n,l,opts,v)=>`<label>${l}<select name="${n}">${opts.map(([k,t])=>`<option value="${esc(k)}" ${k===v?'selected':''}>${esc(t)}</option>`).join('')}</select></label>`;
function openForm(title,html,submit){
  form=true;
  view.innerHTML=`<form class="card"><h3>${title}</h3>${html}<div class="row"><button>Зберегти</button><button type="button" class="light" id="cancel">Скасувати</button></div></form>`;
  view.querySelector('#cancel').onclick=()=>{form=null;render()};
  view.querySelector('form').onsubmit=e=>{e.preventDefault();submit(Object.fromEntries(new FormData(e.target)))};
  scrollTo(0,0);
}
function editApp(a={group:'plan',pri:'Не вказано'}){
  openForm(a.id?'Редагувати додаток':'Новий додаток',
    field('name','Назва',a.name)+select('group','Розділ',Object.entries(GROUPS).map(([k,v])=>[k,v[0]]),a.group)+select('pri','Пріоритет',PRI.map(p=>[p,p]),a.pri)+
    field('desc','Опис',a.desc,'textarea')+field('who','Для кого',a.who)+field('git','GitHub (посилання)',a.git)+field('deadline','Дедлайн',a.deadline)+field('notes','Примітки',a.notes,'textarea')+field('updates','Оновлення (з датою)',a.updates,'textarea'),
    v=>{if(!v.name.trim())return alert('Напишіть назву.');const id=a.id||'a'+crypto.randomUUID();
      save(id,x=>Object.assign(x,v),()=>location.hash=id)});
}
function editFn(id,i){
  const f=db.apps.find(a=>a.id===id).fns[i]||{name:'',status:'pl'};
  openForm(i<0?'Нова функція':'Редагувати функцію',field('name','Функція',f.name,'textarea')+select('status','Статус',Object.entries(STATUS),f.status),
    v=>{if(!v.name.trim())return alert('Напишіть функцію.');save(id,a=>{i<0?a.fns.push({...v,added:new Date().toISOString().slice(0,10)}):Object.assign(a.fns[i],v)})});
}
function settings(){
  openForm('Церковний код',field('code','Код доступу',''),v=>{code=v.code.trim().toLowerCase();set('code',code);db=null;msg='';form=null;render();load()});
}
function addShot(id,file){
  const img=new Image(),url=URL.createObjectURL(file);
  img.onload=()=>{const draw=(max,q)=>{const k=Math.min(1,max/Math.max(img.width,img.height)),c=document.createElement('canvas');
    c.width=img.width*k;c.height=img.height*k;const x=c.getContext('2d');x.fillStyle='#fff';x.fillRect(0,0,c.width,c.height);x.drawImage(img,0,0,c.width,c.height);return c.toDataURL('image/jpeg',q)};
    let max=2400,data=draw(max,.85);while(data.length>880000){max*=.85;data=draw(max,.8)}
    URL.revokeObjectURL(url);send('add_shot',{app:id,img:data})};
  img.onerror=()=>alert('Не вдалося відкрити картинку.');img.src=url;
}
async function showShots(id){
  const box=view.querySelector('#shots');if(!box)return;
  if(!shots[id]){
    let list=get('shots:'+id);
    if(navigator.onLine)try{list=await rpc('get_shots',{app:id});try{set('shots:'+id,list)}catch(e){}}catch(e){}
    if(!list)return;shots[id]=list;
  }
  if(!box.isConnected)return;
  box.innerHTML=shots[id].map(p=>`<figure><img src="${esc(p.img)}" alt="Скріншот"><button class="red" data-s="${+p.id}" ${canSave()?'':'disabled'}>Видалити</button></figure>`).join('')||'<small>Ще немає</small>';
  box.querySelectorAll('[data-s]').forEach(b=>b.onclick=()=>confirm('Видалити скріншот?')&&send('delete_shot',{shot:+b.dataset.s}));
}
function render(){
  net.hidden=navigator.onLine;if(form)return;
  const dis=canSave()?'':'disabled';
  const warn=msg?`<div class="card">${esc(msg)}</div>`:'';
  if(!db){view.innerHTML=`<header><h1>Додатки для церкви</h1></header>${warn}<div class="card">${code?'Завантаження даних…':'Введіть церковний код, щоб побачити дані.'}<div class="row" style="margin-top:12px"><button id="cfg">Код</button></div></div>`;view.querySelector('#cfg').onclick=settings;return}
  const a=db.apps.find(x=>'#'+x.id===location.hash);
  if(!a){
    view.innerHTML=`<header><h1>Додатки для церкви</h1></header>${warn}<div class="row"><button id="add" ${dis}>+ Додаток</button></div>`+
    Object.entries(GROUPS).map(([g,[t,c]])=>{const l=db.apps.filter(x=>x.group===g);return `<section class="col"><h2 style="background:${c}">${t}<span>${l.length}</span></h2>${l.map(x=>`<a class="app" href="#${esc(x.id)}"><span><b>${esc(x.name)}</b><small>Пріоритет: ${esc(x.pri)}</small></span><span>›</span></a>`).join('')||'<div class="none">Поки немає</div>'}</section>`}).join('')+'<p style="text-align:center"><button class="light" id="cfg">Змінити код</button><br><small>Версія 6</small></p>';
    view.querySelector('#add').onclick=()=>editApp();view.querySelector('#cfg').onclick=settings;return;
  }
  const na=v=>esc(v||'Не вказано');
  view.innerHTML=`<div class="row"><a class="btn light" href="#">‹ Усі додатки</a><button id="edit" ${dis}>Редагувати</button></div>${warn}
  <div class="card"><h2>${esc(a.name)}</h2><span class="s">${GROUPS[a.group][0]}</span> <span class="s pl">Пріоритет: ${esc(a.pri)}</span><p>${na(a.desc)}</p><p><b>Для кого:</b> ${na(a.who)}</p></div>
  <div class="card"><h3>Функції</h3>${a.fns.map((f,i)=>`<div class="fn"><span>${isNew(f)?'🆕 ':''}${esc(f.name)}</span><span class="s ${esc(f.status)}">${STATUS[f.status]||STATUS['']}</span><button class="light" data-e="${i}" ${dis} aria-label="Редагувати">✎</button><button class="red" data-d="${i}" ${dis} aria-label="Видалити">✕</button></div>`).join('')}<p><button id="addfn" ${dis}>+ Функція</button></p></div>
  <div class="card"><h3>Скріншоти</h3><div id="shots"></div><p><label class="btn light">+ Скріншот<input type="file" id="file" accept="image/*" hidden ${dis}></label></p></div>
  <div class="card"><h3>Оновлення</h3><p>${na(a.updates)}</p></div>
  <div class="card"><p><b>GitHub:</b> ${/^https:\/\//.test(a.git)?`<a href="${esc(a.git)}">${esc(a.git)}</a>`:na(a.git)}</p><p><b>Дедлайн:</b> ${na(a.deadline)}</p><p><b>Примітки:</b> ${na(a.notes)}</p></div>
  <div class="row"><button class="red" id="del" ${dis}>Видалити додаток</button></div><p style="text-align:center"><small>Версія 6</small></p>`;
  view.querySelector('#file').onchange=e=>e.target.files[0]&&addShot(a.id,e.target.files[0]);showShots(a.id);
  const on=(s,f)=>view.querySelectorAll(s).forEach(e=>e.onclick=()=>f(e));
  on('#edit',()=>editApp(a));on('#addfn',()=>editFn(a.id,-1));on('[data-e]',e=>editFn(a.id,+e.dataset.e));
  on('[data-d]',e=>confirm('Видалити функцію?')&&save(a.id,x=>x.fns.splice(+e.dataset.d,1)));
  on('#del',()=>confirm('Видалити «'+a.name+'»?')&&send('delete_app',{app_id:a.id,expected:a.ver},()=>location.hash=''));
}
addEventListener('hashchange',()=>{document.getElementById('viewer')?.remove();form=null;render();scrollTo(0,0)});
addEventListener('online',()=>{render();load()});addEventListener('offline',()=>{net.hidden=false;if(!form)render()});
if('serviceWorker' in navigator)navigator.serviceWorker.register('sw.js');
render();load();
setInterval(()=>{if(!document.hidden&&!busy)load()},3000);
// Без збільшення двома пальцями й подвійним дотиком (iOS ігнорує налаштування viewport).
['gesturestart','gesturechange','dblclick'].forEach(t=>document.addEventListener(t,e=>e.preventDefault(),{passive:false}));
document.addEventListener('touchmove',e=>{if(e.touches.length>1)e.preventDefault()},{passive:false});
// Просимо телефон не очищати збережений код.
navigator.storage?.persist?.().catch(()=>{});

view.addEventListener('click',e=>{const im=e.target.closest('#shots img');if(im){e.preventDefault();openShot(im.src)}});
// Перегляд скріншота: збільшення двома пальцями або подвійним дотиком, перетягування, завантаження.
function openShot(src){
  const v=document.createElement('div');v.id='viewer';
  v.innerHTML='<div class="stage"><img alt="Скріншот"></div><div class="bar"><button id="vclose">✕ Закрити</button><button id="vsave">⬇ Завантажити</button></div>';
  const stage=v.querySelector('.stage'),img=v.querySelector('img');img.src=src;document.body.append(v);
  let k=1,x=0,y=0,last=0,moved=false;const pts=new Map();
  const apply=()=>{const mx=stage.clientWidth*(k-1)/2,my=stage.clientHeight*(k-1)/2;x=Math.max(-mx,Math.min(mx,x));y=Math.max(-my,Math.min(my,y));img.style.transform=`translate(${x}px,${y}px) scale(${k})`};
  // збільшуємо навколо точки (px,py), рахуючи від центру
  const zoom=(n,px,py)=>{n=Math.max(1,Math.min(6,n));x=px-(px-x)*n/k;y=py-(py-y)*n/k;k=n;apply()};
  const rel=e=>{const r=stage.getBoundingClientRect();return{x:e.clientX-r.left-r.width/2,y:e.clientY-r.top-r.height/2}};
  stage.onpointerdown=e=>{stage.setPointerCapture(e.pointerId);if(!pts.size)moved=false;pts.set(e.pointerId,rel(e))};
  stage.onpointermove=e=>{const old=pts.get(e.pointerId);if(!old)return;const p=rel(e),o=[...pts].find(([id])=>id!==e.pointerId)?.[1];
    if(Math.hypot(p.x-old.x,p.y-old.y)>2)moved=true;
    if(o){const d0=Math.hypot(old.x-o.x,old.y-o.y),d1=Math.hypot(p.x-o.x,p.y-o.y);x+=(p.x-old.x)/2;y+=(p.y-old.y)/2;if(d0)zoom(k*d1/d0,(p.x+o.x)/2,(p.y+o.y)/2)}
    else{x+=p.x-old.x;y+=p.y-old.y;apply()}
    pts.set(e.pointerId,p)};
  stage.onpointerup=e=>{pts.delete(e.pointerId);if(pts.size||moved)return;const now=Date.now(),p=rel(e);
    if(now-last<300){zoom(k>1?1:2.5,p.x,p.y);last=0}else last=now};
  stage.onpointercancel=e=>pts.delete(e.pointerId);
  v.querySelector('#vclose').onclick=()=>v.remove();
  v.querySelector('#vsave').onclick=async()=>{
    const bytes=Uint8Array.from(atob(src.split(',')[1]),c=>c.charCodeAt(0));
    const type=src.slice(5,src.indexOf(';')),file=new File([bytes],'screenshot-'+Date.now()+(type==='image/png'?'.png':'.jpg'),{type});
    // На iPhone відкривається меню «Поділитися» → «Зберегти зображення».
    if(navigator.canShare?.({files:[file]})){try{await navigator.share({files:[file]})}catch(e){}return}
    const a=document.createElement('a');a.href=URL.createObjectURL(file);a.download=file.name;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(a.href),1000);
  };
}
