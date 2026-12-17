/* ---------- pure helpers ---------- */
var TOK=/^([^\p{L}\p{N}]*)(.*?)([^\p{L}\p{N}]*)$/u;
function norm(s){return String(s).normalize('NFD').replace(/[̀-ͯ]/g,'').toLowerCase().replace(/[^\p{L}\p{N}]/gu,'');}
function parseLyrics(text){
  var out=[],prevBlank=true,rows=String(text||'').replace(/\r/g,'').split('\n');
  for(var i=0;i<rows.length;i++){
    var t=rows[i].trim();
    if(!t){if(!prevBlank){out.push({kind:'blank'});prevBlank=true;}continue;}
    prevBlank=false;
    out.push(/^\[[^\]]+\]$/.test(t)?{kind:'label',t:t}:{kind:'line',t:t});
  }
  while(out.length&&out[out.length-1].kind==='blank')out.pop();
  return out;
}
function plainLines(text){return parseLyrics(text).filter(function(x){return x.kind==='line';}).map(function(x){return x.t;});}
function scoreLine(target,typed){
  var tt=target.split(/\s+/).filter(Boolean),pool={};
  typed.split(/\s+/).filter(Boolean).forEach(function(w){var n=norm(w);if(n)pool[n]=(pool[n]||0)+1;});
  var real=0,hit=0;
  var marks=tt.map(function(w){
    var n=norm(w);if(!n)return true;
    real++;
    if(pool[n]>0){pool[n]--;hit++;return true;}
    return false;
  });
  return {tt:tt,marks:marks,score:real?hit/real:1};
}
function shuffle(a){for(var i=a.length-1;i>0;i--){var j=Math.floor(Math.random()*(i+1));var t=a[i];a[i]=a[j];a[j]=t;}return a;}
function focusRange(s){
  var n=plainLines(s.lyrics).length,f=s.focus;
  if(!n)return {from:0,to:0,n:0};
  var a=0,b=n-1;
  if(f&&typeof f.from==='number'&&typeof f.to==='number'){a=Math.max(0,Math.min(n-1,f.from));b=Math.max(a,Math.min(n-1,f.to));}
  return {from:a,to:b,n:n};
}
function blocksOf(s){
  var blocks=[],cur=null,li=0;
  parseLyrics(s.lyrics).forEach(function(it){
    if(it.kind==='line'){if(!cur){cur={start:li,end:li};blocks.push(cur);}cur.end=li;li++;}
    else cur=null;
  });
  return blocks;
}
function pickItems(s,pred){
  var out=[],pending=[],li=0,prev=-2;
  parseLyrics(s.lyrics).forEach(function(it){
    if(it.kind!=='line'){pending.push(it);return;}
    var i=li++;
    if(!pred(i)){pending=[];return;}
    pending.forEach(function(p){if(out.length||p.kind==='label')out.push(p);});
    if(out.length&&prev!==i-1&&out[out.length-1].kind==='line')out.push({kind:'blank'});
    pending=[];out.push({kind:'line',t:it.t,idx:i});prev=i;
  });
  return out;
}
function focusItems(s){var fr=focusRange(s);return pickItems(s,function(i){return i>=fr.from&&i<=fr.to;});}
function wkey(line,j){return norm(line)+'#'+j;}
function wordWeak(st){if(!st)return 0;return Math.max(0,2*(st.miss||0)-0.5*(st.ok||0)+(st.last===0?3:0));}
function lineWeak(wst,line){
  var n=line.split(/\s+/).filter(Boolean).length,t=0;
  for(var j=0;j<n;j++)t+=wordWeak(wst[wkey(line,j)]);
  return t;
}
function weakestLines(s,count){
  var fr=focusRange(s),lines=plainLines(s.lyrics),w=(s.stats&&s.stats.words&&s.stats.words.w)||{},sc=[];
  for(var i=fr.from;i<=fr.to&&i<lines.length;i++){
    var r=lineWeak(w,lines[i]);
    if(r>0)sc.push({i:i,r:r,j:Math.random()});
  }
  sc.sort(function(a,b){return b.r-a.r||a.j-b.j;});
  return sc.slice(0,count).map(function(x){return x.i;}).sort(function(a,b){return a-b;});
}
/*UI*/
(function(){
'use strict';
var LS_KEY='verse.library.v1',LS_PREF='verse.prefs.v1';
var app=document.getElementById('app');
var reduceMotion=false;
try{reduceMotion=window.matchMedia('(prefers-reduced-motion: reduce)').matches;}catch(e){}

function h(tag,attrs){
  var e=document.createElement(tag);
  if(attrs)for(var k in attrs){
    var v=attrs[k];if(v==null||v===false)continue;
    if(k==='class')e.className=v;
    else if(k==='text')e.textContent=v;
    else if(k==='value')e.value=v;
    else if(k==='on'){for(var ev in v)e.addEventListener(ev,v[ev]);}
    else e.setAttribute(k,v===true?'':v);
  }
  var add=function(c){
    if(c==null||c===false)return;
    if(Array.isArray(c))c.forEach(add);else e.append(c);
  };
  for(var i=2;i<arguments.length;i++)add(arguments[i]);
  return e;
}
function uid(){return Math.random().toString(36).slice(2,9)+Date.now().toString(36);}

/* ---------- data ---------- */
var EXAMPLE='Twinkle, twinkle, little star,\nHow I wonder what you are!\nUp above the world so high,\nLike a diamond in the sky.\nTwinkle, twinkle, little star,\nHow I wonder what you are!\n\nWhen the blazing sun is gone,\nWhen he nothing shines upon,\nThen you show your little light,\nTwinkle, twinkle, all the night.';
function seedLib(){return {v:1,updatedAt:0,gone:{},songs:[{id:'example',title:'Twinkle, Twinkle, Little Star',artist:'Traditional',example:true,lyrics:EXAMPLE,stats:{lines:{},words:{best:{}}}}]};}
function fixSong(s){s.stats=s.stats||{};s.stats.lines=s.stats.lines||{};s.stats.words=s.stats.words||{};s.stats.words.best=s.stats.words.best||{};s.stats.words.w=s.stats.words.w||{};return s;}
function loadLocal(){
  try{var s=localStorage.getItem(LS_KEY);if(s){var o=JSON.parse(s);if(o&&Array.isArray(o.songs))return o;}}catch(e){}
  return null;
}
function saveLocal(){try{localStorage.setItem(LS_KEY,JSON.stringify(lib));}catch(e){}}
var prefs={pct:50,hint:false,lm:'order',lrn:'ladder',weak:false,ahs:false};
try{var p=JSON.parse(localStorage.getItem(LS_PREF)||'null');if(p)for(var k in prefs)if(p[k]!=null)prefs[k]=p[k];}catch(e){}
function savePrefs(){try{localStorage.setItem(LS_PREF,JSON.stringify(prefs));}catch(e){}}

var lib=loadLocal()||seedLib();
lib.songs.forEach(fixSong);
function getSong(id){for(var i=0;i<lib.songs.length;i++)if(lib.songs[i].id===id)return lib.songs[i];return null;}
function solidCount(s){
  var n=0;plainLines(s.lyrics).forEach(function(l){var st=s.stats.lines[norm(l)];if(st&&st.last===1)n++;});
  return n;
}

/* ---------- storage and sync ----------
 * Everything is saved on this device. With a token set, it is also merged with data.json in a private repository (sync.js). */
var LS_SYNC='verse.sync';
var syncCfg={token:'',repo:'tveulemans/verse-data',last:0};
try{var c=JSON.parse(localStorage.getItem(LS_SYNC)||'null');if(c)for(var ck in syncCfg)if(c[ck]!=null)syncCfg[ck]=c[ck];}catch(e){}
function saveSyncCfg(){try{localStorage.setItem(LS_SYNC,JSON.stringify(syncCfg));}catch(e){}}
function clock(t){return new Date(t).toLocaleTimeString([],{hour:'2-digit',minute:'2-digit'});}
var syncStatus=!syncCfg.token?'Sync is off.':syncCfg.last?'Last synced at '+clock(syncCfg.last)+'.':'Not synced yet.';
var syncing=false,syncAgain=false,syncTimer=0;
function footText(){return syncCfg.token?syncStatus:'Saved on this device. Turn on sync to share your songs between devices.';}
function showSync(t){
  syncStatus=t;
  var a=document.getElementById('sync-msg'),b=document.getElementById('sync');
  if(a)a.textContent=t;
  if(b)b.textContent=footText();
}
function touch(){lib.updatedAt=Date.now();saveLocal();scheduleSync();}
function scheduleSync(){
  if(!syncCfg.token)return;
  clearTimeout(syncTimer);
  syncTimer=setTimeout(syncNow,4000);
}
/* Update the songs in place: the open screen holds on to them. */
function applyMerged(m){
  var before=view.id?getSong(view.id):null,lyrics=before&&before.lyrics;
  var changed=!VerseSync.same(lib,m);
  if(!changed)return;
  var mine={};lib.songs.forEach(function(s){mine[s.id]=s;});
  lib.songs=m.songs.map(function(r){
    var s=mine[r.id]||{};
    Object.keys(s).forEach(function(k){if(!(k in r))delete s[k];});
    return fixSong(Object.assign(s,r));
  });
  lib.gone=m.gone;saveLocal();
  if(view.name==='library')render();
  else if(view.id&&!getSong(view.id))go({name:'library'});
  else if(view.name==='song'&&before&&before.lyrics!==lyrics)render();
}
async function syncNow(){
  if(!syncCfg.token||!syncCfg.repo)return;
  if(syncing){syncAgain=true;return;}
  syncing=true;showSync('Syncing…');
  try{
    var remote=VerseSync.remote(syncCfg);
    for(var attempt=0;attempt<3;attempt++){
      var rem=await remote.get();
      var merged=VerseSync.merge(lib,rem&&rem.data);
      applyMerged(merged);
      if(!rem||!VerseSync.same(merged,rem.data)){
        try{await remote.put(merged,rem&&rem.sha);}
        catch(e){if(e.conflict&&attempt<2)continue;throw e;}
      }
      break;
    }
    syncCfg.last=Date.now();saveSyncCfg();
    showSync('Synced at '+clock(syncCfg.last)+'.');
  }catch(e){
    showSync(e&&e.status?e.message:navigator.onLine===false?'You are offline. Syncing will resume when you are back online.':'Sync failed: '+((e&&e.message)||'unknown error'));
  }finally{
    syncing=false;
    if(syncAgain){syncAgain=false;scheduleSync();}
  }
}

/* ---------- navigation ---------- */
var view={name:'library'};
function go(v){view=v;render();window.scrollTo(0,0);}
function render(){
  app.replaceChildren();
  if(view.name==='edit')viewEdit();else if(view.name==='song')viewSong();else viewLibrary();
}
function confirmButton(label,sure,cls,fn){
  var timer=0;
  var b=h('button',{type:'button',class:'btn '+(cls||''),text:label});
  b.addEventListener('click',function(){
    if(b.dataset.armed){clearTimeout(timer);fn();return;}
    b.dataset.armed='1';b.textContent=sure;
    timer=setTimeout(function(){delete b.dataset.armed;b.textContent=label;},4000);
  });
  return b;
}

/* ---------- library ---------- */
function viewLibrary(){
  var wrap=h('div',{class:'app'});
  wrap.append(h('header',{class:'brandrow'},
    h('h1',{class:'brand',text:'Verse'}),
    h('div',{class:'bars','aria-hidden':'true'},h('i'),h('i'),h('i'),h('i')),
    h('p',{class:'sub',text:'Paste the lyrics you need to learn, then practise them from memory.'})));
  var list=h('div',{class:'list'});
  if(!lib.songs.length)list.append(h('p',{class:'empty',text:'No songs yet. Add the first one below.'}));
  lib.songs.forEach(function(s){
    var total=plainLines(s.lyrics).length,solid=solidCount(s);
    list.append(h('button',{type:'button',class:'song',on:{click:function(){go({name:'song',id:s.id,mode:'read'});}}},
      h('span',{class:'song-title',text:s.title}),
      s.example?h('span',{class:'tag',text:'Example'}):h('span'),
      s.artist?h('span',{class:'song-artist',text:s.artist}):null,
      h('span',{class:'meter'},h('i',{style:'width:'+(total?Math.round(solid/total*100):0)+'%'})),
      h('span',{class:'song-meta',text:solid+' of '+total+' lines solid'})));
  });
  wrap.append(list,h('button',{type:'button',class:'btn primary wide',text:'Add a song',on:{click:function(){go({name:'edit',id:null});}}}));
  wrap.append(backupBlock());
  wrap.append(syncBlock());
  wrap.append(h('p',{class:'small',id:'sync',text:footText(),hidden:syncOpen}));
  app.append(wrap);
}
function backupBlock(){
  var out=h('div',{class:'stack'});
  var msg=h('p',{class:'small'});
  var copyBtn=h('button',{type:'button',class:'btn',text:'Copy backup'});
  var box=h('textarea',{class:'line-input',id:'backup-box',rows:'4','aria-label':'Backup text',placeholder:'Paste a backup here to restore it',spellcheck:'false'});
  var restore=confirmButton('Restore from pasted backup','Tap again to replace all songs','danger',function(){
    try{
      var o=JSON.parse(box.value.trim());
      if(!o||!Array.isArray(o.songs))throw new Error('x');
      o.songs.forEach(fixSong);lib=VerseSync.restamp(o,lib,Date.now());touch();go({name:'library'});
    }catch(e){msg.className='err';msg.textContent='That is not a valid backup. Copy it again from the other device.';}
  });
  copyBtn.addEventListener('click',function(){
    var text=JSON.stringify(lib);
    var fallback=function(){box.value=text;box.focus();box.select();msg.className='small';msg.textContent='Select all and copy this text, then paste it where you restore.';};
    try{navigator.clipboard.writeText(text).then(function(){msg.className='small';msg.textContent='Backup copied. Paste it somewhere safe.';},fallback);}catch(e){fallback();}
  });
  out.append(h('p',{class:'small',text:'Coming from the old By Heart page? Open it, tap Copy backup, then paste here and restore.'}),copyBtn,box,restore,msg);
  return h('details',{class:'more'},h('summary',{text:'Backup and restore'}),out);
}

var syncOpen=false;
function syncBlock(){
  var repo=h('input',{id:'sync-repo',type:'text',value:syncCfg.repo,autocomplete:'off',autocapitalize:'off',spellcheck:'false'});
  var token=h('input',{id:'sync-token',type:'password',autocomplete:'off',placeholder:syncCfg.token?'(saved on this device)':'github_pat_…'});
  var msg=h('p',{class:'small',id:'sync-msg','aria-live':'polite',text:syncStatus});
  var save=h('button',{type:'button',class:'btn primary',text:'Save and sync',on:{click:function(){
    var r=repo.value.trim().replace(/^https?:\/\/github\.com\//,'').replace(/\.git$/,'').replace(/\/$/,'');
    var t=token.value.trim()||syncCfg.token;
    if(!/^[\w.-]+\/[\w.-]+$/.test(r)){showSync('Enter the repository as owner/name.');return;}
    if(!t){showSync('Paste the access token first.');return;}
    syncCfg.repo=r;syncCfg.token=t;saveSyncCfg();token.value='';token.placeholder='(saved on this device)';syncNow();
  }}});
  var now=h('button',{type:'button',class:'btn',text:'Sync now',on:{click:function(){if(syncCfg.token)syncNow();else showSync('Save the repository and token first.');}}});
  var off=h('button',{type:'button',class:'btn',text:'Turn off',on:{click:function(){
    syncCfg.token='';saveSyncCfg();clearTimeout(syncTimer);token.placeholder='github_pat_…';showSync('Sync is off. Your data stays on this device and in the repository.');
  }}});
  var box=h('details',{class:'more'},h('summary',{text:'Sync between devices'}),h('div',{class:'stack'},
    h('p',{class:'small',text:'Keeps your songs and progress in a private GitHub repository. Create a fine-grained access token for that one repository, with “Contents: read and write”, and paste it on each device.'}),
    h('div',{class:'field'},h('label',{for:'sync-repo',text:'Repository'}),repo),
    h('div',{class:'field'},h('label',{for:'sync-token',text:'Token'}),token),
    h('div',{class:'row'},save,now,off),msg));
  box.open=syncOpen;
  box.addEventListener('toggle',function(){syncOpen=box.open;var f=document.getElementById('sync');if(f)f.hidden=box.open;});
  return box;
}

/* ---------- editor ---------- */
function viewEdit(){
  var s=view.id?getSong(view.id):null;
  if(view.id&&!s){go({name:'library'});return;}
  var wrap=h('div',{class:'app'});
  var err=h('p',{class:'err',role:'alert'});
  wrap.append(
    h('div',{class:'top'},
      h('button',{type:'button',class:'link',text:'‹ Back',on:{click:function(){go(s?{name:'song',id:s.id,mode:'read'}:{name:'library'});}}}),
      h('span',{class:'small',text:s?'Edit song':'New song'})),
    h('div',{class:'field'},h('label',{for:'f-title',text:'Title'}),h('input',{id:'f-title',type:'text',value:s?s.title:'',autocomplete:'off'})),
    h('div',{class:'field'},h('label',{for:'f-artist',text:'Artist (optional)'}),h('input',{id:'f-artist',type:'text',value:s?s.artist:'',autocomplete:'off'})),
    h('div',{class:'field'},h('label',{for:'f-lyrics',text:'Lyrics'}),
      h('textarea',{id:'f-lyrics',value:s?s.lyrics:'',placeholder:'Paste the lyrics here, one line per line.',spellcheck:'false'}),
      h('p',{class:'help',text:'Blank lines separate verses. A line like [Chorus] is kept as a heading and not practised.'})),
    err);
  var save=h('button',{type:'button',class:'btn primary',text:'Save song',on:{click:function(){
    var title=document.getElementById('f-title').value.trim();
    var artist=document.getElementById('f-artist').value.trim();
    var lyrics=document.getElementById('f-lyrics').value.replace(/\r/g,'').trim();
    if(!title){err.textContent='Add a title.';document.getElementById('f-title').focus();return;}
    if(!plainLines(lyrics).length){err.textContent='Add at least one line of lyrics.';document.getElementById('f-lyrics').focus();return;}
    var id;
    if(s){id=s.id;if(s.title!==title||s.artist!==artist||s.lyrics!==lyrics){s.title=title;s.artist=artist;s.lyrics=lyrics;s.example=false;s.mod=Date.now();}}
    else{id=uid();lib.songs.unshift(fixSong({id:id,title:title,artist:artist,lyrics:lyrics,added:Date.now(),mod:Date.now()}));}
    touch();go({name:'song',id:id,mode:'read'});
  }}});
  var actions=h('div',{class:'row'},save);
  if(s){
    actions.append(confirmButton('Reset progress','Tap again to reset','',function(){s.stats={lines:{},words:{best:{}}};s.reset=Date.now();fixSong(s);touch();go({name:'song',id:s.id,mode:'read'});}));
    actions.append(confirmButton('Delete song','Tap again to delete','danger',function(){lib.songs=lib.songs.filter(function(x){return x.id!==s.id;});(lib.gone||(lib.gone={}))[s.id]=Date.now();touch();go({name:'library'});}));
  }
  wrap.append(actions);
  app.append(wrap);
}

/* ---------- song screen ---------- */
function viewSong(){
  var s=getSong(view.id);
  if(!s){go({name:'library'});return;}
  var wrap=h('div',{class:'app'});
  wrap.append(
    h('div',{class:'top'},
      h('button',{type:'button',class:'link',text:'‹ Songs',on:{click:function(){go({name:'library'});}}}),
      h('button',{type:'button',class:'link',text:'Edit',on:{click:function(){go({name:'edit',id:s.id});}}})),
    h('div',{},h('h2',{class:'title',text:s.title}),s.artist?h('p',{class:'artist',text:s.artist}):null));
  var tabs=h('div',{class:'seg',role:'tablist','aria-label':'Practice mode'});
  [['read','Read'],['learn','Learn'],['words','Words'],['lines','Lines']].forEach(function(m){
    tabs.append(h('button',{type:'button',role:'tab','aria-selected':String(view.mode===m[0]),text:m[1],on:{click:function(){if(view.mode!==m[0]){view.mode=m[0];render();}}}}));
  });
  var body=h('div',{});
  wrap.append(tabs,focusBar(s),body);
  app.append(wrap);
  if(view.mode==='words')mountWords(body,s);
  else if(view.mode==='lines')mountLines(body,s);
  else if(view.mode==='learn')mountLearn(body,s);
  else mountRead(body,s);
}
function setFocus(s,a,b){s.focus={from:a,to:b,t:Date.now()};touch();render();}
function snippet(t){return t.length>34?t.slice(0,32)+'…':t;}
function focusBar(s){
  var lines=plainLines(s.lyrics),n=lines.length;
  if(n<2)return document.createDocumentFragment();
  var fr=focusRange(s),a=fr.from,b=fr.to,blocks=blocksOf(s),starts={};
  blocks.forEach(function(k){starts[k.start]=1;});
  function blockAt(i){for(var k=0;k<blocks.length;k++)if(i>=blocks[k].start&&i<=blocks[k].end)return k;return 0;}
  var whole=a===0&&b===n-1;
  var label=whole?'Whole song, '+n+' lines':(a===b?'Line '+(a+1):'Lines '+(a+1)+'–'+(b+1))+' of '+n;
  var strip=h('div',{class:'strip','aria-hidden':'true'});
  for(var i=0;i<n;i++)strip.append(h('i',{class:((i>=a&&i<=b)?'on':'')+((starts[i]&&i>0)?' gl':'')}));
  function chip(text,disabled,fn){return h('button',{type:'button',class:'chip',text:text,disabled:disabled,on:{click:fn}});}
  var kb=blockAt(b),endOfVerse=blocks[kb].end;
  if(endOfVerse===b&&kb+1<blocks.length)endOfVerse=blocks[kb+1].end;
  var nextBlock=kb+1<blocks.length?blocks[kb+1]:null;
  var small=Math.min(1,n-1);
  var chips=h('div',{class:'wrow'},
    chip('Start small',a===0&&b===small,function(){setFocus(s,0,small);}),
    chip('+2 lines',b===n-1,function(){setFocus(s,a,Math.min(n-1,b+2));}),
    chip('To end of verse',endOfVerse===b,function(){setFocus(s,a,endOfVerse);}),
    chip('New verse',!nextBlock,function(){setFocus(s,nextBlock.start,Math.min(nextBlock.end,nextBlock.start+1));}),
    chip('From the start',a===0,function(){setFocus(s,0,b);}),
    chip('Whole song',whole,function(){setFocus(s,0,n-1);}));
  function stepRow(name,val,min,max,fn){
    function btn(sym,aria,d){return h('button',{type:'button',class:'btn','aria-label':aria,text:sym,disabled:val+d<min||val+d>max,on:{click:function(){fn(val+d);}}});}
    return h('div',{class:'step'},
      h('div',{class:'txt'},h('b',{text:name+' line '+(val+1)}),h('span',{text:snippet(lines[val])})),
      h('div',{class:'pair'},btn('‹',name+' line earlier',-1),btn('›',name+' line later',1)));
  }
  var fine=h('details',{class:'more'},h('summary',{text:'Fine tune'}),
    stepRow('From',a,0,b,function(v){setFocus(s,v,b);}),
    stepRow('To',b,a,n-1,function(v){setFocus(s,a,v);}));
  if(view.fine)fine.open=true;
  fine.addEventListener('toggle',function(){view.fine=fine.open;});
  var more=h('div',{style:'display:grid;gap:10px'},chips,fine);
  more.hidden=!view.focusOpen;
  var tog=h('button',{type:'button',class:'link',style:'margin-left:auto;padding-top:0;padding-bottom:0;min-height:0','aria-expanded':String(!!view.focusOpen),text:view.focusOpen?'Done':'Change'});
  tog.addEventListener('click',function(){
    view.focusOpen=!view.focusOpen;more.hidden=!view.focusOpen;
    tog.textContent=view.focusOpen?'Done':'Change';tog.setAttribute('aria-expanded',String(!!view.focusOpen));
  });
  var card=h('div',{class:'card focus'},
    h('div',{class:'focus-head'},h('span',{class:'label',text:'Focus'}),h('b',{text:label}),tog),
    strip);
  if(whole&&n>4)card.append(h('p',{class:'small',text:'Learning a new song? Start small, then add lines as they settle. Every tab practises only the focused lines.'}));
  card.append(more);
  return card;
}
function lyricsDOM(items,lineFn,cls){
  var box=h('div',{class:'lyrics '+(cls||'')});
  items.forEach(function(it){
    if(it.kind==='label')box.append(h('div',{class:'sec',text:it.t.replace(/^\[|\]$/g,'')}));
    else if(it.kind==='blank')box.append(h('div',{class:'brk'}));
    else box.append(lineFn(it));
  });
  return box;
}

/* ---------- read ---------- */
function mountRead(root,s){
  var total=plainLines(s.lyrics).length,solid=solidCount(s);
  var best=s.stats.words.best,chips=[];
  [25,50,75,100].forEach(function(p){if(best[p]!=null)chips.push((p===100?'All':p+'%')+' hidden: best '+best[p]+'%');});
  root.append(h('div',{class:'prog'},
    h('span',{class:'meter'},h('i',{style:'width:'+(total?Math.round(solid/total*100):0)+'%'})),
    h('p',{class:'small',text:solid+' of '+total+' lines solid in Lines practice.'}),
    chips.length?h('p',{class:'small',text:'Words: '+chips.join(' · ')}):null));
  var fr=focusRange(s),li=0,allIn=fr.from===0&&fr.to===total-1;
  root.append(lyricsDOM(parseLyrics(s.lyrics),function(it){
    var i=li++;
    return h('p',{class:'ln'+((allIn||(i>=fr.from&&i<=fr.to))?'':' dim'),text:it.t});
  },'read'));
}

/* ---------- learn ---------- */
function mountLearn(root,song){
  root.replaceChildren();
  var method=prefs.lrn;
  var HELP={
    ladder:'One line at a time, with less help at each step. A last step links the line to the one before it.',
    fade:'Read the song aloud. Each time, hide more of the words and say them from memory. Tap a gap to peek.',
    initials:'Read the song from the first letters only. Tap a line to check it.',
    rebuild:'The words of each line are mixed up. Tap them in the right order.'
  };
  var segWrap=h('div',{}),help=h('p',{class:'help'}),stage=h('div',{style:'margin-top:14px'});
  root.append(segWrap,help,stage);
  function tokenise(items){
    var all=[];
    items.forEach(function(it){
      if(it.kind!=='line')return;
      it.tokens=it.t.split(/\s+/).filter(Boolean).map(function(w){
        var m=w.match(TOK),t={pre:m[1],core:m[2],suf:m[3],n:norm(m[2]),peek:false,rank:-1};
        all.push(t);return t;
      });
    });
    return all;
  }
  function drawSeg(){
    segWrap.replaceChildren();
    var seg=h('div',{class:'seg',role:'group','aria-label':'Way to learn'});
    [['ladder','Ladder'],['fade','Fade out'],['initials','Initials'],['rebuild','Rebuild']].forEach(function(m){
      seg.append(h('button',{type:'button','aria-pressed':String(method===m[0]),text:m[1],on:{click:function(){show(m[0]);}}}));
    });
    segWrap.append(seg);
    help.textContent=HELP[method];
  }
  function show(m){
    method=m;prefs.lrn=m;savePrefs();drawSeg();stage.replaceChildren();
    if(m==='ladder')ladder();else if(m==='fade')fade();else if(m==='initials')initials();else rebuild();
  }

  /* Ladder: one line at a time, less help at each step */
  function ladder(){
    var plain=plainLines(song.lyrics),n=plain.length,fr=focusRange(song),lo=fr.from,hi=fr.to;
    var k=lo,r=0,flash='',gen=0;
    var sv=(getSong(song.id)||song).ladder;
    if(sv&&typeof sv.k==='number'&&sv.k>=lo&&sv.k<=hi){
      k=sv.k;r=Math.max(0,Math.min(sv.r||0,stepsFor(k).length-1));
      if(k>lo||r>0)flash='Picking up where you left off.';
    }
    function saveLadder(){
      var s=getSong(song.id);if(!s)return;
      if(s.ladder&&s.ladder.k===k&&s.ladder.r===r)return;
      s.ladder={k:k,r:r,t:Date.now()};touch();
    }
    var LABEL={read:'Read',half:'Half',letters:'Letters',memory:'Memory',link:'Link'};
    var TIP={read:'Read the line aloud, twice if you like.',half:'Fill in the missing words.',letters:'Every word shows its first letter.',memory:'The whole line from memory.',link:'Now the previous line and this one together.'};
    function stepsFor(i){var s=['read','half','letters','memory'];if(i>lo)s.push('link');return s;}
    function hasWords(i){return plain[i].split(/\s+/).some(function(w){return norm(w);});}
    function ctxOf(i){return h('div',{class:'ctx'},h('p',{text:i===0?'“'+song.title+'” begins…':plain[i-1]}));}
    function advance(clean){
      if(r+1>=stepsFor(k).length){k++;r=0;flash='Line done.';}
      else{r++;flash=clean?'Clean. Next step.':'';}
      draw();
    }
    function draw(){
      var myGen=++gen;
      stage.replaceChildren();
      while(k<=hi&&!hasWords(k)){k++;r=0;}
      saveLadder();
      if(k>hi){finished();return;}
      var steps=stepsFor(k),step=steps[r];
      var pills=h('div',{class:'rungs',role:'list'});
      steps.forEach(function(s,i){pills.append(h('span',{class:'rung'+(i<r?' done':i===r?' on':''),role:'listitem',text:LABEL[s]}));});
      stage.append(
        h('div',{class:'dock-top'},
          h('span',{class:'dock-count',text:'Line '+(k-lo+1)+' of '+(hi-lo+1)}),
          h('span',{style:'margin-left:auto;display:flex;gap:6px'},
            (k>lo||r>0)?h('button',{type:'button',class:'link',text:'Start over',on:{click:function(){k=lo;r=0;flash='';draw();}}}):null,
            h('button',{type:'button',class:'link',text:'Skip line',on:{click:function(){k++;r=0;flash='';draw();}}}))),
        h('span',{class:'meter',style:'margin:6px 0 12px'},h('i',{style:'width:'+Math.round((k-lo)/(hi-lo+1)*100)+'%'})),
        pills);
      if(flash)stage.append(h('p',{class:'flash',text:flash}));
      var card=h('div',{class:'card',style:'margin-top:12px'});
      stage.append(card);
      card.append(ctxOf(step==='link'?k-1:k),h('div',{class:'label',text:LABEL[step]}),h('p',{class:'help',style:'margin:0',text:TIP[step]}));
      if(step==='read'){
        card.append(h('p',{class:'truth',text:plain[k]}),
          h('div',{class:'row'},h('button',{type:'button',class:'btn primary',text:'Next step',on:{click:function(){advance(false);}}})));
        return;
      }
      gapRound(card,step==='link'?[k-1,k]:[k],step,function(slips){
        if(slips===0){setTimeout(function(){if(myGen===gen)advance(true);},450);return;}
        card.append(
          h('p',{class:'verdict',style:'color:var(--muted)',text:slips+(slips===1?' slip.':' slips.')+' Repeat the step until it comes clean.'}),
          h('div',{class:'row'},
            h('button',{type:'button',class:'btn primary',text:'Try this step again',on:{click:function(){flash='';draw();}}}),
            h('button',{type:'button',class:'btn',text:'Move on',on:{click:function(){advance(false);}}})));
      });
    }
    function finished(){
      var cnt=hi-lo+1,row=h('div',{class:'row'});
      if(hi<n-1)row.append(h('button',{type:'button',class:'btn primary',text:'Add 2 lines to focus',on:{click:function(){setFocus(song,lo,Math.min(n-1,hi+2));}}}));
      row.append(h('button',{type:'button',class:hi<n-1?'btn':'btn primary',text:'Climb again',on:{click:function(){k=lo;r=0;flash='';draw();}}}));
      stage.append(h('div',{class:'card'},
        h('div',{class:'label',text:'Focus climbed'}),
        h('div',{class:'bignum',text:cnt+(cnt===1?' line':' lines')}),
        h('p',{text:'Now say them in order in Words or Lines.'}),
        row));
    }
    function gapRound(card,idxs,mode,cb){
      var lineToks=idxs.map(function(li){
        return plain[li].split(/\s+/).filter(Boolean).map(function(w){
          var m=w.match(TOK);
          return {pre:m[1],core:m[2],suf:m[3],n:norm(m[2]),hidden:false,state:'idle',tries:0,hl:0,hinted:false,el:null};
        });
      });
      var all=[].concat.apply([],lineToks),elig=all.filter(function(t){return t.n;});
      var pick=mode==='half'?shuffle(elig.slice()).slice(0,Math.max(1,Math.ceil(elig.length/2))):elig;
      pick.forEach(function(t){t.hidden=true;if(mode==='letters'&&Array.from(t.core).length>1)t.hl=1;});
      var gaps=all.filter(function(t){return t.hidden;}),active=0,done=0,over=false;
      var box=h('div',{class:'lyrics ladder'});
      lineToks.forEach(function(ts){
        var ln=h('p',{class:'ln'});
        ts.forEach(function(t,i){
          if(t.hidden){
            t.el=h('button',{type:'button',class:'gap',style:'--n:'+Math.max(t.core.length,2),'aria-label':'Hidden word, '+t.core.length+' letters'});
            ln.append(h('span',{class:'tk'},t.pre,t.el,t.suf));
          }else ln.append(t.pre+t.core+t.suf);
          if(i<ts.length-1)ln.append(' ');
        });
        box.append(ln);
      });
      var count=h('span',{class:'dock-count',text:'0 of '+gaps.length}),msg=h('span',{class:'dock-msg',role:'status'});
      var hintB=h('button',{type:'button',class:'link',text:'Hint',on:{click:hint}});
      var revB=h('button',{type:'button',class:'link',text:'Reveal',on:{click:reveal}});
      var input=h('input',{id:'ladder-input',class:'dock-input',type:'text',autocomplete:'off',autocapitalize:'off',autocorrect:'off',spellcheck:'false',enterkeyhint:'next',placeholder:'Type the hidden word','aria-label':'Hidden word'});
      var bar=h('div',{style:'display:grid;gap:8px'},h('div',{class:'dock-top'},count,msg,hintB,revB),input);
      card.append(box,bar);
      function paint(t){
        var on=!over&&gaps[active]===t&&t.state==='idle';
        t.el.className='gap '+(t.state==='idle'?'':t.state)+(on?' on':'');
        t.el.disabled=t.state!=='idle';
        t.el.textContent=t.state==='idle'?(t.hl>0?Array.from(t.core).slice(0,t.hl).join(''):' '):t.core;
      }
      function setMsg(x,bad){msg.textContent=x;msg.className='dock-msg'+(bad?' bad':'');}
      function select(i){var p=gaps[active];active=i;paint(p);paint(gaps[i]);input.value='';setMsg('');}
      function settle(t){
        done++;count.textContent=done+' of '+gaps.length;paint(t);
        for(var q=1;q<=gaps.length;q++){var j=(active+q)%gaps.length;if(gaps[j].state==='idle'){select(j);return;}}
        over=true;gaps.forEach(paint);bar.hidden=true;
        cb(gaps.filter(function(g){return g.state!=='ok';}).length);
      }
      function accept(){var t=gaps[active];t.state=(t.tries===0&&!t.hinted)?'ok':'retry';settle(t);}
      function reveal(){if(over)return;var t=gaps[active];t.state='miss';settle(t);if(!over)input.focus();}
      function hint(){
        if(over)return;
        var t=gaps[active],ls=Array.from(t.core);
        if(t.hl+1>=ls.length){reveal();return;}
        t.hl++;t.hinted=true;paint(t);
        setMsg('Hint: '+ls.slice(0,t.hl).join('')+'…');
        input.focus();
      }
      function submit(){
        if(over)return;
        var t=gaps[active];
        if(!norm(input.value))return;
        if(norm(input.value)===t.n){accept();return;}
        t.tries++;
        input.classList.remove('shake');void input.offsetWidth;input.classList.add('shake');
        if(t.tries>=2&&t.hl<1){t.hl=1;t.hinted=true;paint(t);}
        setMsg(t.tries>=2?'Starts with “'+Array.from(t.core)[0]+'”':'Not quite. Try again.',true);
        input.select();
      }
      input.addEventListener('input',function(){
        if(over)return;
        var t=gaps[active];
        if(norm(input.value)&&norm(input.value)===t.n)accept();
      });
      input.addEventListener('keydown',function(e){if(e.key==='Enter'){e.preventDefault();submit();}});
      box.addEventListener('click',function(e){
        var b=e.target.closest&&e.target.closest('button.gap');
        if(!b||over)return;
        var i=gaps.findIndex(function(g){return g.el===b;});
        if(i>=0&&gaps[i].state==='idle'){select(i);input.focus();}
      });
      gaps.forEach(paint);select(0);
      try{input.focus({preventScroll:true});}catch(e){}
    }
    draw();
  }

  /* Fade out: hide more words each round */
  function fade(){
    var items=focusItems(song),all=tokenise(items),elig=all.filter(function(t){return t.n;});
    var level=0;
    function reshuffle(){shuffle(elig.slice()).forEach(function(t,i){t.rank=i;t.peek=false;});}
    reshuffle();
    var info=h('span',{class:'small'});
    var lessB=h('button',{type:'button',class:'btn',text:'Show more',on:{click:function(){if(level>0){level--;draw();}}}});
    var moreB=h('button',{type:'button',class:'btn primary',text:'Hide more',on:{click:function(){if(level<5){level++;draw();}}}});
    var newB=h('button',{type:'button',class:'chip',text:'New gaps',on:{click:function(){reshuffle();draw();}}});
    var dock=h('div',{class:'dock'},h('div',{class:'row'},lessB,moreB),h('div',{class:'wrow',style:'margin-top:0'},newB,info));
    var box=h('div',{});
    stage.append(dock,box);
    function draw(){
      var cut=Math.ceil(elig.length*level/5);
      info.textContent=level===0?'Nothing hidden yet':level===5?'All words hidden':(level*20)+'% hidden';
      lessB.disabled=level===0;moreB.disabled=level===5;
      box.replaceChildren(lyricsDOM(items,function(it){
        var ln=h('p',{class:'ln'});
        it.tokens.forEach(function(t,i){
          if(t.n&&t.rank<cut){
            var b=h('button',{type:'button',class:'gap'+(t.peek?' peek':''),style:'--n:'+Math.max(t.core.length,2),'aria-label':'Hidden word, '+t.core.length+' letters'},t.peek?t.core:' ');
            b.addEventListener('click',function(){
              t.peek=!t.peek;
              b.className='gap'+(t.peek?' peek':'');
              b.textContent=t.peek?t.core:' ';
            });
            ln.append(h('span',{class:'tk'},t.pre,b,t.suf));
          }else ln.append(t.pre+t.core+t.suf);
          if(i<it.tokens.length-1)ln.append(' ');
        });
        return ln;
      }));
    }
    draw();
  }

  /* Initials: first letters only */
  function initialsOf(line){
    return line.split(/\s+/).filter(Boolean).map(function(w){
      var m=w.match(TOK);
      if(!m[2])return w;
      var cs=Array.from(m[2]);
      return m[1]+cs[0]+'·'.repeat(Math.min(cs.length-1,5))+m[3];
    }).join(' ');
  }
  function initials(){
    var items=focusItems(song),open={},idx=0,paints=[];
    var lyr=lyricsDOM(items,function(it){
      var i=idx++;
      var b=h('button',{type:'button',class:'ln lnbtn','aria-pressed':'false'});
      function paint(){
        var o=!!open[i];
        b.className='ln lnbtn'+(o?' open':'');
        b.setAttribute('aria-pressed',String(o));
        b.textContent=o?it.t:initialsOf(it.t);
      }
      b.addEventListener('click',function(){open[i]=!open[i];paint();});
      paints.push(paint);paint();
      return b;
    });
    function setAll(v){for(var i=0;i<paints.length;i++)open[i]=v;paints.forEach(function(p){p();});}
    var dock=h('div',{class:'dock'},h('div',{class:'row'},
      h('button',{type:'button',class:'btn',text:'Hide all',on:{click:function(){setAll(false);}}}),
      h('button',{type:'button',class:'btn',text:'Show all',on:{click:function(){setAll(true);}}})));
    stage.append(dock,lyr);
  }

  /* Rebuild: put the words of each line back in order */
  function rebuild(){
    var plain=plainLines(song.lyrics),n=plain.length,fr=focusRange(song),lo=fr.from,hi=fr.to,pos=lo,clean=0;
    if(!n){stage.append(h('p',{class:'empty',text:'This song has no lines yet. Tap Edit to add lyrics.'}));return;}
    function same(a,b){var na=norm(a),nb=norm(b);return na&&nb?na===nb:a===b;}
    function draw(){
      stage.replaceChildren();
      if(pos>hi){summary();return;}
      var line=plain[pos],words=line.split(/\s+/).filter(Boolean),k=0,mist=0,helped=false,over=false;
      var order=words.map(function(_,i){return i;});
      if(words.length>1){var tries=0;do{shuffle(order);tries++;}while(tries<6&&order.every(function(v,i){return v===i;}));}
      var ctx=h('div',{class:'ctx'});
      if(pos===0)ctx.append(h('p',{text:'“'+song.title+'” begins…'}));
      else for(var c=Math.max(0,pos-2);c<pos;c++)ctx.append(h('p',{text:plain[c]}));
      var built=h('p',{class:'built','aria-live':'polite'});
      var bank=h('div',{class:'wrow'});
      var chips=order.map(function(wi){
        var b=h('button',{type:'button',class:'chip big',text:words[wi]});
        b.addEventListener('click',function(){
          if(over)return;
          if(same(words[wi],words[k])){b.disabled=true;k++;paint();if(k===words.length)finish();}
          else{
            mist++;
            b.classList.remove('shake');void b.offsetWidth;b.classList.add('shake');
          }
        });
        bank.append(b);return b;
      });
      var showB=h('button',{type:'button',class:'btn',text:'Show line',on:{click:function(){helped=true;k=words.length;chips.forEach(function(x){x.disabled=true;});paint();finish();}}});
      var nextB=h('button',{type:'button',class:'btn primary',text:'Next',on:{click:function(){pos++;draw();}}});
      nextB.hidden=true;
      var verdict=h('p',{class:'verdict'});
      function paint(){
        built.replaceChildren(words.slice(0,k).join(' ')+(k&&k<words.length?' ':''),k<words.length?h('span',{class:'rest',text:'…'}):'');
      }
      function finish(){
        over=true;showB.hidden=true;nextB.hidden=false;
        var ok=mist===0&&!helped;if(ok)clean++;
        verdict.textContent=helped?'Shown. Try this line again later.':ok?'In order, first time.':'Done with '+mist+(mist===1?' slip.':' slips.');
        verdict.style.color=ok?'var(--good)':'var(--muted)';
        nextB.focus();
      }
      paint();
      var head=h('div',{},
        h('div',{class:'dock-top'},h('span',{class:'dock-count',text:'Line '+(pos-lo+1)+' of '+(hi-lo+1)})),
        h('span',{class:'meter',style:'margin-top:8px'},h('i',{style:'width:'+Math.round((pos-lo)/(hi-lo+1)*100)+'%'})));
      stage.append(head,h('div',{style:'height:12px'}),h('div',{class:'card'},ctx,h('div',{class:'label',text:'Build the line'}),built,bank,verdict,h('div',{class:'row'},showB,nextB)));
    }
    function summary(){
      stage.append(h('div',{class:'card'},
        h('div',{class:'label',text:'Song rebuilt'}),
        h('div',{class:'bignum',text:clean+' of '+(hi-lo+1)}),
        h('p',{text:'lines in order on the first try.'}),
        h('div',{class:'row'},h('button',{type:'button',class:'btn primary',text:'Go again',on:{click:function(){pos=lo;clean=0;draw();}}}))));
    }
    draw();
  }
  drawSeg();
  show(method);
}

/* ---------- words ---------- */
function mountWords(root,song,opts){
  opts=opts||{};
  root.replaceChildren();
  var pct=prefs.pct,hintAll=prefs.hint;
  var lineSet=null,note='';
  if(opts.lines){lineSet={};opts.lines.forEach(function(i){lineSet[i]=1;});}
  else if(prefs.weak){
    var wl=weakestLines(song,5);
    if(wl.length){lineSet={};wl.forEach(function(i){lineSet[i]=1;});note='Weak lines: the '+wl.length+(wl.length===1?' line':' lines')+' in your focus that you miss most.';}
    else note='No weak lines yet, so this uses your whole focus.';
  }
  var items=lineSet?pickItems(song,function(i){return !!lineSet[i];}):focusItems(song),toks=[];
  items.forEach(function(it){
    if(it.kind!=='line')return;
    it.tokens=it.t.split(/\s+/).filter(Boolean).map(function(w,j){
      var m=w.match(TOK);
      var t={pre:m[1],core:m[2],suf:m[3],n:norm(m[2]),key:wkey(it.t,j),li:it.idx,hidden:false,state:'idle',tries:0,hl:0,hinted:false,el:null};
      toks.push(t);return t;
    });
  });
  var elig=toks.filter(function(t){return t.n;});
  shuffle(elig.slice()).slice(0,Math.max(1,Math.ceil(elig.length*pct/100))).forEach(function(t){t.hidden=true;});
  var gaps=toks.filter(function(t){return t.hidden;});
  var ws=(song.stats&&song.stats.words&&song.stats.words.w)||{},headN=0;
  if(prefs.ahs)gaps.forEach(function(t){if(Array.from(t.core).length>1&&wordWeak(ws[t.key])>=1){t.hl=1;headN++;}});
  var active=0,first=0,done=0,finished=false;
  function record(t,ok){
    var s=getSong(song.id);if(!s)return;
    var st=s.stats.words.w||(s.stats.words.w={}),r=st[t.key]||(st[t.key]={ok:0,miss:0,last:1});
    if(ok){r.ok++;r.last=1;}else{r.miss++;r.last=0;}
    r.t=Date.now();touch();
  }
  function shown(t){return Math.max(t.hl,hintAll?1:0);}

  var best=lineSet?null:song.stats.words.best[pct];
  var controls=h('div',{});
  var seg=h('div',{class:'seg',role:'group','aria-label':'Share of words hidden'});
  [25,50,75,100].forEach(function(p){
    seg.append(h('button',{type:'button','aria-pressed':String(p===pct),text:p===100?'All':p+'%',on:{click:function(){prefs.pct=p;savePrefs();mountWords(root,song,opts);}}}));
  });
  var firstBtn=h('button',{type:'button',class:'chip','aria-pressed':String(hintAll),text:'First letters'});
  firstBtn.addEventListener('click',function(){hintAll=!hintAll;prefs.hint=hintAll;savePrefs();firstBtn.setAttribute('aria-pressed',String(hintAll));gaps.forEach(paint);});
  var newBtn=h('button',{type:'button',class:'chip',text:'New gaps',on:{click:function(){mountWords(root,song,opts);}}});
  var weakBtn=h('button',{type:'button',class:'chip','aria-pressed':String(!!prefs.weak&&!opts.lines),text:'Weak lines',on:{click:function(){prefs.weak=!prefs.weak;savePrefs();mountWords(root,song);}}});
  var headBtn=h('button',{type:'button',class:'chip','aria-pressed':String(!!prefs.ahs),text:'Head start on weak words',on:{click:function(){prefs.ahs=!prefs.ahs;savePrefs();mountWords(root,song,opts);}}});
  var row2=h('div',{class:'wrow'},weakBtn,headBtn);
  if(opts.lines)row2.append(h('button',{type:'button',class:'chip',text:'Back to whole focus',on:{click:function(){mountWords(root,song);}}}));
  var notes=[];
  if(opts.lines)notes.push('Practising the '+opts.lines.length+(opts.lines.length===1?' line':' lines')+' you missed.');
  else if(note)notes.push(note);
  if(headN&&!hintAll)notes.push(headN+(headN===1?' weak word shows':' weak words show')+' its first letter.');
  controls.append(seg,
    h('div',{class:'wrow'},firstBtn,pct<100?newBtn:null,best!=null?h('span',{class:'small',text:'Best '+best+'%'}):null),
    row2);
  if(notes.length)controls.append(h('p',{class:'help',text:notes.join(' ')}));

  var count=h('span',{class:'dock-count'}),msg=h('span',{class:'dock-msg',role:'status'});
  var revealBtn=h('button',{type:'button',class:'link',text:'Reveal',on:{click:reveal}});
  var hintBtn=h('button',{type:'button',class:'link',text:'Hint',on:{click:hint}});
  var input=h('input',{id:'word-input',class:'dock-input',type:'text',autocomplete:'off',autocapitalize:'off',autocorrect:'off',spellcheck:'false',enterkeyhint:'next',placeholder:'Type the hidden word','aria-label':'Hidden word'});
  var fill=h('i'),bar=h('span',{class:'meter'},fill);
  var dock=h('div',{class:'dock'},h('div',{class:'dock-top'},count,msg,hintBtn,revealBtn),input,bar);

  var plainAll=plainLines(song.lyrics),inRound={};
  items.forEach(function(it){if(it.kind==='line')inRound[it.idx]=1;});
  var lyr=lyricsDOM(items,function(it){
    var ln=h('p',{class:'ln'});
    it.tokens.forEach(function(t,i){
      if(t.hidden){
        t.el=h('button',{type:'button',class:'gap',style:'--n:'+Math.max(t.core.length,2),'aria-label':'Hidden word, '+t.core.length+' letters'});
        ln.append(h('span',{class:'tk'},t.pre,t.el,t.suf));
      }else ln.append(t.pre+t.core+t.suf);
      if(i<it.tokens.length-1)ln.append(' ');
    });
    if(it.idx>0&&!inRound[it.idx-1])return h('div',{},h('p',{class:'ln ctxline','aria-label':'Previous line: '+plainAll[it.idx-1],text:plainAll[it.idx-1]}),ln);
    return ln;
  });
  var panel=h('div',{});
  panel.append(dock,lyr);
  root.append(controls,panel);

  function paint(t){
    if(!t.el)return;
    var on=!finished&&gaps[active]===t&&t.state==='idle';
    t.el.className='gap '+(t.state==='idle'?'':t.state)+(on?' on':'');
    t.el.disabled=t.state!=='idle';
    t.el.textContent=t.state==='idle'?(shown(t)>0?Array.from(t.core).slice(0,shown(t)).join(''):' '):t.core;
  }
  function refresh(){
    count.textContent=done+' of '+gaps.length+' filled';
    fill.style.width=Math.round(done/gaps.length*100)+'%';
  }
  function setMsg(text,bad){msg.textContent=text;msg.className='dock-msg'+(bad?' bad':'');}
  function select(i,scroll){
    var prev=gaps[active];active=i;
    if(prev)paint(prev);
    paint(gaps[active]);
    input.value='';setMsg('');
    if(scroll)gaps[active].el.scrollIntoView({block:'nearest',behavior:reduceMotion?'auto':'smooth'});
  }
  function nextIdle(from){
    for(var k=1;k<=gaps.length;k++){var j=(from+k)%gaps.length;if(gaps[j].state==='idle')return j;}
    return -1;
  }
  function settle(t){
    done++;paint(t);refresh();
    var nx=nextIdle(active);
    if(nx<0)finish();else select(nx,true);
  }
  function accept(){var t=gaps[active],clean=t.tries===0&&!t.hinted;t.state=clean?'ok':'retry';if(clean)first++;record(t,clean);settle(t);}
  function reveal(){if(finished)return;var t=gaps[active];t.state='miss';record(t,false);settle(t);input.focus();}
  function hint(){
    if(finished)return;
    var t=gaps[active],ls=Array.from(t.core),c=shown(t);
    if(c+1>=ls.length){reveal();return;}
    t.hl=c+1;t.hinted=true;paint(t);
    setMsg('Hint: '+ls.slice(0,t.hl).join('')+'…');
    input.focus();
  }
  function submit(){
    if(finished)return;
    var t=gaps[active],v=input.value;
    if(!norm(v))return;
    if(norm(v)===t.n){accept();return;}
    t.tries++;
    input.classList.remove('shake');void input.offsetWidth;input.classList.add('shake');
    if(t.tries>=2&&t.hl<1&&!hintAll){t.hl=1;t.hinted=true;paint(t);}
    setMsg(t.tries>=2?'Starts with “'+Array.from(t.core)[0]+'”':'Not quite. Try again.',true);
    input.select();
  }
  function finish(){
    finished=true;
    var score=Math.round(first/gaps.length*100);
    var s=getSong(song.id);
    if(s&&!lineSet){var b=s.stats.words.best;b[pct]=Math.max(b[pct]||0,score);touch();}
    var missed=gaps.filter(function(t){return t.state==='miss';}).length;
    var badMap={},bad=[];
    gaps.forEach(function(t){if(t.state!=='ok'&&!badMap[t.li]){badMap[t.li]=1;bad.push(t.li);}});
    bad.sort(function(a,b){return a-b;});
    var row=h('div',{class:'row'});
    if(bad.length)row.append(h('button',{type:'button',class:'btn primary',text:'Practise missed ('+bad.length+(bad.length===1?' line)':' lines)'),on:{click:function(){mountWords(root,song,{lines:bad});}}}));
    row.append(h('button',{type:'button',class:bad.length?'btn':'btn primary',text:pct<100?'New gaps':'Go again',on:{click:function(){mountWords(root,song,opts);}}}));
    if(opts.lines)row.append(h('button',{type:'button',class:'btn',text:'Whole focus',on:{click:function(){mountWords(root,song);}}}));
    if(pct<100)row.append(h('button',{type:'button',class:'btn',text:'Harder',on:{click:function(){prefs.pct=pct===25?50:pct===50?75:100;savePrefs();mountWords(root,song,opts);}}}));
    var res=h('div',{class:'card'},
      h('div',{class:'label',text:'Round done'}),
      h('div',{class:'bignum',text:score+'%'}),
      h('p',{text:first+' of '+gaps.length+' right first try'+(missed?', '+missed+' revealed.':'.')}),
      row);
    dock.replaceWith(res);
    gaps.forEach(paint);
    res.scrollIntoView({block:'center',behavior:reduceMotion?'auto':'smooth'});
  }

  input.addEventListener('input',function(){
    if(finished)return;
    var t=gaps[active];
    if(t&&norm(input.value)&&norm(input.value)===t.n)accept();
  });
  input.addEventListener('keydown',function(e){if(e.key==='Enter'){e.preventDefault();submit();}});
  lyr.addEventListener('click',function(e){
    var b=e.target.closest&&e.target.closest('button.gap');
    if(!b||finished)return;
    var i=gaps.findIndex(function(g){return g.el===b;});
    if(i>=0&&gaps[i].state==='idle'){select(i,true);input.focus();}
  });
  gaps.forEach(paint);refresh();select(0,false);
}

/* ---------- lines ---------- */
function mountLines(root,song){
  var id=song.id;
  root.replaceChildren();
  var plain=plainLines(song.lyrics),n=plain.length,fr=focusRange(song);
  var mode=prefs.lm,queue=[],pos=0,results=[];
  var HELP={order:'Goes through the song from the top.',shuffle:'Every line once, in random order.',weak:'Ten lines, weighted toward the ones you miss.'};
  var segWrap=h('div',{}),help=h('p',{class:'help'}),stage=h('div',{});
  root.append(segWrap,help,h('div',{style:'height:12px'}),stage);

  function weightOf(i){
    var s=getSong(id),st=s&&s.stats.lines[norm(plain[i])];
    if(!st)return 2;
    return Math.max(0.5,1+2*(st.miss||0)-0.5*(st.ok||0)+(st.last===0?3:0));
  }
  function buildQueue(m){
    var idx=[];for(var q=fr.from;q<=fr.to;q++)idx.push(q);
    if(m==='shuffle')return shuffle(idx);
    if(m==='weak'){
      var pool=idx.slice(),out=[],want=Math.min(10,idx.length);
      while(out.length<want&&pool.length){
        var tot=pool.reduce(function(a,i){return a+weightOf(i);},0),r=Math.random()*tot,pick=0;
        for(var k=0;k<pool.length;k++){r-=weightOf(pool[k]);if(r<=0){pick=k;break;}pick=k;}
        out.push(pool.splice(pick,1)[0]);
      }
      return out;
    }
    return idx;
  }
  function drawSeg(){
    segWrap.replaceChildren();
    var seg=h('div',{class:'seg',role:'group','aria-label':'Order of lines'});
    [['order','In order'],['shuffle','Shuffle'],['weak','Weak spots']].forEach(function(m){
      seg.append(h('button',{type:'button','aria-pressed':String(mode===m[0]),text:m[1],on:{click:function(){prefs.lm=m[0];savePrefs();start(m[0]);}}}));
    });
    segWrap.append(seg);
    help.textContent=HELP[mode];
  }
  function start(m,custom){mode=m;queue=custom||buildQueue(m);pos=0;results=[];drawSeg();draw();}
  function record(idx,ok){
    var s=getSong(id);
    if(s){
      var k=norm(plain[idx]),st=s.stats.lines[k]||(s.stats.lines[k]={ok:0,miss:0,last:0});
      if(ok)st.ok++;else st.miss++;
      st.last=ok?1:0;st.t=Date.now();touch();
    }
    results.push({idx:idx,ok:ok});pos++;draw();
  }
  function header(){
    return h('div',{},
      h('div',{class:'dock-top'},h('span',{class:'dock-count',text:'Line '+(pos+1)+' of '+queue.length})),
      h('span',{class:'meter',style:'margin-top:8px'},h('i',{style:'width:'+Math.round(pos/queue.length*100)+'%'})));
  }
  function context(idx){
    var c=h('div',{class:'ctx'});
    if(idx===0)c.append(h('p',{text:'“'+song.title+'” begins…'}));
    else for(var k=Math.max(0,idx-2);k<idx;k++)c.append(h('p',{text:plain[k]}));
    return c;
  }
  function draw(){
    stage.replaceChildren();
    if(pos>=queue.length)return summary();
    var idx=queue[pos],line=plain[idx];
    var ta=h('textarea',{id:'line-input',class:'line-input',rows:'3',placeholder:'Type the line from memory',autocapitalize:'off',autocorrect:'off',autocomplete:'off',spellcheck:'false','aria-label':'The next line'});
    var card=h('div',{class:'card'});
    card.append(context(idx),h('div',{class:'label',text:idx===0?'Opening line':'What comes next?'}),ta,
      h('div',{class:'row'},
        h('button',{type:'button',class:'btn primary',text:'Check',on:{click:function(){
          var typed=ta.value.trim();if(!typed){ta.focus();return;}
          review(idx,line,scoreLine(line,typed));
        }}}),
        h('button',{type:'button',class:'btn',text:'Show line',on:{click:function(){shown(idx,line);}}})));
    stage.append(header(),h('div',{style:'height:12px'}),card);
  }
  function truthDOM(line,r){
    var d=h('p',{class:'truth'});
    r.tt.forEach(function(w,i){d.append(h('span',{class:r.marks[i]?'good':'bad',text:w}));if(i<r.tt.length-1)d.append(' ');});
    return d;
  }
  function review(idx,line,r){
    var okNow=r.score>=0.85;
    var verdict=h('p',{class:'verdict'}),override=null;
    function setVerdict(){
      verdict.textContent=r.score===1?'Word for word.':okNow?'Close enough, counted as right.':'You had '+Math.round(r.score*100)+'% of the words.';
      verdict.style.color=okNow?'var(--good)':'var(--bad)';
    }
    setVerdict();
    var row=h('div',{class:'row'},h('button',{type:'button',class:'btn primary',text:'Next',on:{click:function(){record(idx,okNow);}}}));
    if(!okNow){
      override=h('button',{type:'button',class:'btn',text:'I had it',on:{click:function(){okNow=true;r={tt:r.tt,marks:r.marks,score:r.score};verdict.textContent='Counted as right.';verdict.style.color='var(--good)';override.remove();}}});
      row.append(override);
    }
    stage.replaceChildren(header(),h('div',{style:'height:12px'}),h('div',{class:'card'},context(idx),h('div',{class:'label',text:'The line'}),truthDOM(line,r),verdict,row));
  }
  function shown(idx,line){
    stage.replaceChildren(header(),h('div',{style:'height:12px'}),h('div',{class:'card'},context(idx),h('div',{class:'label',text:'The line'}),h('p',{class:'truth',text:line}),
      h('p',{class:'verdict',text:'Did you know it?'}),
      h('div',{class:'row'},
        h('button',{type:'button',class:'btn primary',text:'I knew it',on:{click:function(){record(idx,true);}}}),
        h('button',{type:'button',class:'btn',text:'Missed it',on:{click:function(){record(idx,false);}}}))));
  }
  function summary(){
    var okN=results.filter(function(r){return r.ok;}).length;
    var missed=results.filter(function(r){return !r.ok;}).map(function(r){return r.idx;});
    var card=h('div',{class:'card'},
      h('div',{class:'label',text:'Round done'}),
      h('div',{class:'bignum',text:okN+' of '+results.length}),
      h('p',{text:'lines right.'}));
    if(missed.length){
      var todo=h('div',{class:'todo'});missed.forEach(function(i){todo.append(h('p',{text:plain[i]}));});
      card.append(h('div',{class:'label',text:'To revisit'}),todo);
    }
    var row=h('div',{class:'row'});
    if(missed.length)row.append(h('button',{type:'button',class:'btn primary',text:'Practise missed ('+missed.length+')',on:{click:function(){start(mode,missed.slice());}}}));
    row.append(h('button',{type:'button',class:missed.length?'btn':'btn primary',text:'Go again',on:{click:function(){start(mode);}}}));
    card.append(row);
    stage.append(card);
  }
  if(!n){stage.append(h('p',{class:'empty',text:'This song has no lines yet. Tap Edit to add lyrics.'}));return;}
  start(mode);
}

render();
document.addEventListener('visibilitychange',function(){
  if(document.visibilityState==='visible'&&Date.now()-syncCfg.last>120000)syncNow();
});
window.addEventListener('online',scheduleSync);
syncNow();
})();
