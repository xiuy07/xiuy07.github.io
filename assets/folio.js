// Scroll position remains the source of truth for touch, mouse, history and keyboard.
(() => {
  const root = document.documentElement;
  const body = document.body;
  const en = root.lang === 'en';
  const motion = matchMedia('(prefers-reduced-motion: reduce)');
  const pages = Array.from(document.querySelectorAll('.folio-page'));
  const rail = Array.from(document.querySelectorAll('.folio-rail a'));
  const header = Array.from(document.querySelectorAll('.site-nav a'));
  const next = document.querySelector('.folio-next');
  const switcher = document.querySelector('[data-snap]');
  const language = document.querySelector('.language-link');
  const alternate = language.getAttribute('href');
  const pref = 'xiu-snap-v1';
  let active = -1, pending = 0, feedbackTimer, preference;
  try { preference = localStorage.getItem(pref); } catch {}
  function applyMode() {
    const enabled = preference == null ? !motion.matches : preference === 'true';
    root.dataset.folioSnap = String(enabled);
    switcher.setAttribute('aria-pressed',String(enabled));
    switcher.querySelector('span').textContent = enabled
      ? (en ? 'Page snap on' : '整屏吸附已开启') : (en ? 'Free scroll' : '自由滚动已开启');
  }
  switcher.hidden = false;
  switcher.addEventListener('click', () => {
    preference = String(root.dataset.folioSnap !== 'true');
    try {localStorage.setItem(pref,preference);} catch {}
    applyMode();
    switcher.setAttribute('data-explain','');
    clearTimeout(feedbackTimer);
    feedbackTimer = setTimeout(() => switcher.removeAttribute('data-explain'),1600);
  });
  applyMode();
  function activate(i) {
    active = i;
    const hash = '#' + pages[i].id;
    for (const a of [...rail,...header]) {
      if (a.hash === hash) a.setAttribute('aria-current','location');
      else if (a.hasAttribute('aria-current')) a.removeAttribute('aria-current');
    }
    if(i>1) header.find(a=>a.getAttribute('href')==='/journal/')?.setAttribute('aria-current','location');
    document.querySelector('.folio-counter b').textContent = String(i+1).padStart(2,'0');
    language.href = alternate + (i ? hash : '');
    const j=(i+1)%pages.length;
    next.href=rail[j].hash;
    next.setAttribute('aria-label', j ? (en?'Next, ':'下一屏，') + rail[j].getAttribute('aria-label') : en?'Back to top':'回到封面');
  }
  function sync() {
    pending = 0;
    const h = innerHeight;
    const rects = pages.map(p=>p.getBoundingClientRect());
    function at(y) {
      const i=rects.findIndex(r=>r.bottom>y);
      return i<0 ? pages.length-1 : i;
    }
    const index=at(h*.5);
    if(active!==index) activate(index);
    const top=pages[at(44)].id, bottom=pages[at(h-50)].id;
    if(body.dataset.top!==top) body.dataset.top=top;
    if(body.dataset.bottom!==bottom) body.dataset.bottom=bottom;
    pages.forEach((page, i) => {
      const rect = rects[i];
      if (motion.matches) {
        for(const prop of ['--drift','--lift','--reveal']) page.style.removeProperty(prop);
        return;
      }
      if (rect.bottom < -4 || rect.top > h+4) return;
      const distance = rect.top > 0 ? rect.top : Math.min(0, rect.bottom-h);
      const amount = Math.min(1,Math.abs(distance)/h);
      page.style.setProperty('--drift',(-distance*.15).toFixed(2)+'px');
      page.style.setProperty('--lift',(distance*.055).toFixed(2)+'px');
      page.style.setProperty('--reveal',String(1-amount**2*.77));
    });
  }
  function schedule() {
    if (!pending) pending=requestAnimationFrame(sync);
  }
  for (const event of ['pageshow','resize','scroll','hashchange']) addEventListener(event,schedule,{passive:true});
  motion.addEventListener('change',()=>{applyMode();schedule();});
  if('ResizeObserver' in window) {
    const sizes = new ResizeObserver(schedule);
    pages.forEach(page=>sizes.observe(page));
  }
  sync();

  // Preview adjacent miniatures with a horizontal drag. Native vertical pans pass through.
  const strip = document.querySelector('.folio-rail');
  let scrub, blockTap;
  strip.addEventListener('pointerdown', event=>{
    if(event.button!==0||!event.isPrimary||!event.target.closest('a'))return;
    blockTap=false;
    scrub={x:event.clientX, y:event.clientY, id:event.pointerId};
  });
  strip.addEventListener('dragstart',event=>event.preventDefault());
  strip.addEventListener('pointermove',event=>{
    if(scrub?.id!==event.pointerId||!event.buttons)return;
    const x=event.clientX-scrub.x;
    if(!scrub.target && (Math.abs(x)<9||Math.abs(x)<Math.abs(event.clientY-scrub.y)))return;
    if(!strip.hasPointerCapture(event.pointerId))strip.setPointerCapture(event.pointerId);
    const nearest=rail.reduce((best,a)=>{
      const box=a.getBoundingClientRect();
      const dx=Math.abs(box.left+box.width/2-event.clientX);
      return dx<best.dx?{dx,a}:best;
    },{dx:Infinity}).a;
    if(scrub.target===nearest)return;
    scrub.target?.removeAttribute('data-preview');
    nearest.setAttribute('data-preview','');
    scrub.target=nearest;
  });
  function endDrag(event) {
    if(event.pointerId!==scrub?.id||(event.type==='lostpointercapture'&&event.target!==strip))return;
    const target=scrub.target;
    scrub=null;
    if(!target)return;
    target.removeAttribute('data-preview');
    if(event.type==='pointerup') {
      blockTap=true;
      document.querySelector(target.hash).scrollIntoView({block:'start'});
    }
  }
  for(const action of ['pointerup','lostpointercapture','pointercancel'])strip.addEventListener(action,endDrag);
  strip.addEventListener('pointerleave',event=>{
    if(!strip.hasPointerCapture(event.pointerId))endDrag(event);
  });
  strip.addEventListener('click',event=>{
    if(blockTap&&event.detail>0){event.preventDefault();blockTap=false;}
  },true);

  // A single notched mouse step can fall below the native snap threshold.
  // Only handle discrete steps at a page boundary. Preserve touchpad momentum and zoom.
  let lastStep = -Infinity;
  addEventListener('wheel',event=>{
    if(event.defaultPrevented || !event.cancelable || event.ctrlKey || event.shiftKey || event.metaKey || event.altKey ||
      root.dataset.folioSnap!=='true' || event.deltaX || !event.deltaY || document.querySelector('dialog[open],.site-nav.is-open') ||
      event.target.closest('input,textarea,select,dialog,[contenteditable]')) return;
    const amount=Math.abs(event.deltaY);
    const detent=event.deltaMode===1 ? amount>=3 : [100,120,125,150].includes(amount);
    if(!detent)return;
    const clock=performance.now();
    if(clock-lastStep<480){event.preventDefault();return;}
    const step=Math.sign(event.deltaY);
    const box=pages[active].getBoundingClientRect();
    if(step>0?Math.abs(box.bottom-innerHeight)>2:Math.abs(box.top)>2)return;
    const dest=pages[active+step];
    if(!dest)return;
    event.preventDefault();
    lastStep=clock;
    dest.scrollIntoView({block:'start'});
  },{passive:false});
  // Keep range inputs, dialogs and form controls in charge of their own arrow keys.
  document.addEventListener('keydown',event=>{
    if(event.defaultPrevented||root.dataset.folioSnap!=='true'||event.ctrlKey||event.altKey||event.metaKey||event.shiftKey||
       event.target.closest('dialog,input,textarea,select,summary,[contenteditable],.site-nav.is-open')||
       document.querySelector('dialog[open],.site-nav.is-open'))return;
    if(event.code==='Space'&&event.target.closest('button,a'))return;
    const dir=({ArrowDown:1,ArrowUp:-1,PageDown:1,PageUp:-1,' ':1})[event.key];
    if(!dir)return;
    const rect=pages[active].getBoundingClientRect();
    if(dir>0?rect.bottom>innerHeight+2:rect.top<-2)return;
    const target=pages[active+dir];
    if(!target)return;
    event.preventDefault();
    if(event.repeat)return;
    target.focus({preventScroll:true});
    target.scrollIntoView({block:'start'});
  });

  // The same bookmark id opens the same note in the journal, in either language.
  const card = document.querySelector('[data-notes]');
  const notes = JSON.parse(card.dataset.notes);
  const message = card.querySelector('[data-letter]');
  const count = card.querySelector('[data-count]');
  const turn = card.querySelector('[data-turn]');
  const keep = card.querySelector('[data-keep]');
  const status = card.querySelector('[data-save-status]');
  const key = 'xiu-journal-kept-note-v1';
  const today = new Date();
  let note = Math.floor(Date.UTC(today.getFullYear(),today.getMonth(),today.getDate())/86400000)%notes.length;
  let savedId, changing;
  function updateSave() {
    const saved=savedId===notes[note][0];
    keep.setAttribute('aria-pressed',String(saved));
    keep.querySelector('span').textContent = saved ? (en?'Saved':'已收藏') : (en?'Save':'收藏');
  }
  function readNote() {
    try {savedId=JSON.parse(localStorage.getItem(key)||'null');} catch {}
    const previous=notes.findIndex(row=>row[0]===savedId);
    if (previous!==-1) note=previous;
    showNote(0);
  }
  function showNote(step) {
    note=(note+step+notes.length)%notes.length;
    message.textContent=notes[note][1];
    count.textContent=[note+1,notes.length].map(n=>String(n).padStart(2,'0')).join(' / ');
    updateSave();
    changing?.cancel();
    if(step&&!motion.matches&&message.animate) {
      changing=message.animate([{opacity:0,transform:'translateX('+step*25+'px)'},{opacity:1,transform:'none'}],{duration:300,easing:'ease-out'});
    }
  }
  turn.hidden=keep.hidden=false;
  readNote();
  addEventListener('pageshow',event=>{if(event.persisted) readNote();});
  addEventListener('storage',event=>{if(event.key===key)readNote();});
  keep.addEventListener('click',()=>{
    const value=savedId===notes[note][0]?null:notes[note][0];
    try {
      localStorage.setItem(key,JSON.stringify(value));
      savedId=value;
      updateSave();
      status.textContent = value ? (en?'Saved in your journal':'已同步到日记页') : (en?'Removed from saved notes':'已取消收藏');
    } catch {status.textContent=en?'Storage unavailable':'浏览器无法保存便笺';}
  });
  turn.addEventListener('click',()=>showNote(1));
  const paper = card.querySelector('.letter');
  let start;
  paper.addEventListener('pointerdown',event=>{
    if(!event.isPrimary||event.button!==0)return;
    start={x:event.clientX,y:event.clientY,id:event.pointerId};
    paper.setPointerCapture(event.pointerId);
  });
  paper.addEventListener('pointermove',event=>{
    if(start?.id!==event.pointerId||motion.matches)return;
    const delta=event.clientX-start.x;
    if(Math.abs(delta)>Math.abs(event.clientY-start.y)){
      changing?.cancel();
      message.style.transform='translateX('+Math.max(-26,Math.min(26,delta*.25))+'px)';
    }
  });
  paper.addEventListener('pointerup',event=>{
    if(start?.id!==event.pointerId)return;
    const delta=event.clientX-start.x;
    if(Math.abs(delta)>32&&Math.abs(delta)>Math.abs(event.clientY-start.y)*1.3)showNote(delta<0?1:-1);
  });
  paper.addEventListener('lostpointercapture',()=>{start=null;message.style.removeProperty('transform');});
})();
