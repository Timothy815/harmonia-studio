(() => {
  if (!new URLSearchParams(location.search).has('workspace')) return;
  const $=id=>document.getElementById(id);
  const main=document.querySelector('main');
  let notice;
  function status(message) {
    $('detailStatus').textContent=$('transferStatus').title=$('transferStatus').textContent=message;
    clearTimeout(notice);
    $('transferStatus').hidden=/^(Independent|Planned|No pending|Exchange Preview|Shared progression)/.test(message);
    if(!/^(Stopped|Blocked|Use Start)/.test(message))
      notice=setTimeout(()=>$('transferStatus').hidden=true,4500);
  }
  const destinations=[];
  let source, circle, tabEditor, linked, destination, active, pending, sending, queuedEditor, busy=false;
  const channels=()=>[source,circle,tabEditor,...destinations].filter(Boolean);
  // Cube Dance, the linked Tonnetz, Circle of Fifths and Tablature share one progression; transferred copies stay independent.
  const synced=c=>!!c && (c===source || c===linked || c===circle || c===tabEditor);
  $('workspace').hidden=false;
  document.body.classList.add('hosted');
  main.hidden=true;
  document.title='Harmonia Studio';
  if (!window.isSecureContext || !['https:','http:'].includes(location.protocol)) {
    status('Use Start Workspace.command and open the localhost URL for editing.');
    $('workspace').querySelectorAll('button').forEach(b=>b.disabled=true);
    return;
  }

  const {registry}=Harmonia;
  const project=Harmonia.project=Harmonia.createProject();
  let storage;
  try {storage=sessionStorage} catch {}
  let quiet=false, flushTimer, editDirty=false;
  // Pattern edits reach the editor, the head and the saved file; restores from the head do not echo back.
  const patternStore=Harmonia.patternStore=Harmonia.patternState.create({onChange:()=>{
    if(quiet) return;
    editDirty=true;
    clearTimeout(flushTimer);
    flushTimer=setTimeout(flush,400);
  }});
  const chordsFrom=mse=>(mse?.chords||[]).map(c=>({id:c.id,cid:Harmonia.chordIds.of(c),startTick:c.startTick,asPlayed:!!c.asPlayed}));
  // An editor without a capo carries the head's, even 0, so a Cube or Tonnetz edit does not drop it
  // and a track capo of its own does not become the shared one.
  const carryCapo=mse=>{const head=Harmonia.sync?.head();
    return mse.extensions?.harmonia?.capo===undefined && head ? Harmonia.fingering.withCapo(mse,Harmonia.fingering.capoOf(head.mse)) : mse};
  const decorate=mse=>(mse=carryCapo(mse),{...mse,extensions:{...mse.extensions,harmonia:{...mse.extensions?.harmonia,patterns:patternStore.toMse(chordsFrom(mse))}}});
  const sync=Harmonia.sync=Harmonia.harmonySync.create({storage,decorate,owned:['tab']});
  async function push(channel,silent) {
    const payload={byChord:patternStore.byChord(),swing:patternStore.swing};
    const signature=JSON.stringify(payload);
    if(channel.pushed===signature && silent) return;
    channel.pushed=signature;
    await channel.call('setPatterns',{...payload,silent});
  }
  // Re-key the store to the editor's chords (from the head's patterns when it just loaded one), then give it the patterns.
  async function rekey(channel,ext) {
    const list=await channel.call('chords');
    quiet=true;
    try {ext?patternStore.fromMse(ext,list):patternStore.reconcile(list)} finally {quiet=false}
    await push(channel,true);
    return list;
  }
  // The meter of the content being loaded wins; it is already in that meter, so no lengths are sent.
  const restorer=channel=>async head=>{
    const meter=Harmonia.meter.fromExchange(head.mse);
    const list=await rekey(channel,head.mse?.extensions?.harmonia?.patterns);
    if(!Harmonia.meter.same(patternStore.meter,meter)) {
      quiet=true;
      try {patternStore.adoptMeter(meter)} finally {quiet=false}
      await push(channel,true);
    }
    await channel.call('setMeter',{meter,lengths:null});
    strip.refresh(list);
    return list;
  };
  async function flush() {
    if(busy) {flushTimer=setTimeout(flush,200);return}
    const channel=active;
    if(!synced(channel)) return;
    editDirty=false;
    busy=true;
    try {
      await push(channel,false);
      await sync.leave(channel.app,channel.call);
    } catch(e) {status('Stopped · '+e.message)}
    finally {
      busy=false;
      if(queuedEditor) {
        const [editor,resume]=queuedEditor;
        queuedEditor=null;
        navigate(editor,resume);
      }
      update();
    }
  }
  // The piece's meter: the store cuts or restores each chord's pattern and length, and the active editor takes the new lengths.
  async function applyMeter(meter) {
    const channel=active;
    if(!synced(channel) || Harmonia.meter.same(patternStore.meter,meter)) return;
    await channel.call('stop');
    const {lengths}=patternStore.setMeter(meter,await channel.call('chords'));
    await channel.call('setMeter',{meter,lengths});
    strip.refresh(await rekey(channel,null));
  }
  Harmonia.applyMeter=applyMeter;
  // A chord's length from the drawer's Bars chips, in the piece's meter; the chords after it move along.
  async function applyLength(id,bars) {
    const channel=active;
    if(!synced(channel)) return;
    await channel.call('stop');
    const meter=patternStore.meter;
    await channel.call('setMeter',{meter,lengths:[{id,beats:bars*Harmonia.patterns.beatsPerBar(meter)}]});
    patternStore.lengthEdited(id);
    strip.refresh(await rekey(channel,null));
  }
  // The click and beat counter are per-browser preferences, off until turned on.
  const metronome={click:false,count:false};
  try {metronome.click=localStorage.getItem('harmonia.click')==='1';metronome.count=localStorage.getItem('harmonia.count')==='1'} catch {}
  const sendClick=async channel=>{try {await channel.call('setClick',{...metronome})} catch {}};
  const strip=Harmonia.patternStrip.mount($('patterns'),{store:patternStore,call:(op,payload)=>active.call(op,payload),
    onMeter:meter=>applyMeter(meter).catch(e=>status('Stopped · '+e.message)),
    onLength:(id,bars)=>applyLength(id,bars).catch(e=>status('Stopped · '+e.message)),
    onDock:open=>active.call('dock',{open}).then(reserveDrawer,e=>status(e.message)),
    metronome, onMetronome:next=>{
      Object.assign(metronome,next);
      try {localStorage.setItem('harmonia.click',next.click?'1':'0');localStorage.setItem('harmonia.count',next.count?'1':'0')} catch {}
      for(const channel of channels()) sendClick(channel);
    }});
  // Loop is a workspace choice that both editors honor; it defaults to on.
  let loop=true;
  try {loop=localStorage.getItem('harmonia.loop')!=='0'} catch {}
  $('loop').setAttribute('aria-pressed',String(loop));
  const sendLoop=async channel=>{try {await channel.call('setLoop',{loop})} catch {}};
  let stripKey='', lastEditorSel;
  async function syncStrip() {
    const channel=active;
    $('patterns').hidden=!synced(channel);
    if(!synced(channel)) {stripKey='';return}
    if(editDirty && !busy) {clearTimeout(flushTimer);flushTimer=setTimeout(flush,400)}
    if(busy || !channel.status) return;
    const key=channel.instance+'|'+channel.status.revision;
    if(key!==stripKey) {
      stripKey=key;
      try {
        const list=await rekey(channel,null);
        if(active!==channel) return;
        strip.refresh(list);
      } catch(e) {stripKey='';return}
    }
    const selected=channel.status.selected;
    if(selected && selected!==lastEditorSel) {lastEditorSel=selected;strip.select(selected)}
  }
  // The drawer stacks on the editor's dock: the layout op makes room in the editor and reports the dock's height.
  async function reserveDrawer() {
    const channel=active, root=$('patterns'), body=root.querySelector('.pbody');
    if(!synced(channel)) return;
    let reserve, dock;
    try {({reserve,dock}=await channel.call('layout',{drawer:body && !body.hidden ? body.offsetHeight : 0}))} catch {return}
    if(active!==channel) return;
    strip.dock(dock);
    const frame=channel.frame, box=root.getBoundingClientRect();
    // In the shell the dock's top is the frame's top plus (editor viewport height - reserve); the drawer ends there.
    // The body is positioned from inside the strip's top border, so measure from there.
    const dockTop=frame.getBoundingClientRect().top+frame.clientHeight-reserve;
    const shell=reserve ? Math.max(0,Math.ceil(box.top+root.clientTop-dockTop)) : 0;
    root.style.setProperty('--drawer-reserve',shell+'px');
    // Everything from the viewport's bottom up to the editor's top, less the reserve, stays off limits.
    root.style.setProperty('--drawer-above',Math.ceil(innerHeight-box.top+frame.getBoundingClientRect().top)+'px');
  }
  let reserveTimer;
  const remeasure=()=>{clearTimeout(reserveTimer);reserveTimer=setTimeout(reserveDrawer,100)};
  window.addEventListener('resize',remeasure);
  $('patterns').addEventListener('click',event=>{if(event.target.closest('.ptoggle')) reserveDrawer()});
  // Cards and the editor change the drawer's height; the editor's room follows.
  if(window.ResizeObserver) new ResizeObserver(remeasure).observe($('patterns').querySelector('.pbody'));
  const icons={
    Compose:'M3 7h8M3 12h8M3 17h6M19 16V4l3 3M19 16a4 3 0 1 1-8 0 4 3 0 1 1 8 0',
    Harmony:'M12 2 3 7v10l9 5 9-5V7zM3 7l9 5 9-5M12 12v10M7 5l10 5',
    Rhythm:'M12 3v5m6-2-2 3m5 3h-5m2 6-2-2m-4 5v-5m-6 2 2-2m-5-4h5M6 6l2 2',
    Sound:'M3 10v4m4-8v12m5-15v18m5-14v10m4-7v4',
    Explore:'M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0M16 7l-2 7-6 3 2-7z'
  };
  for(const group of registry.groups) {
    const button=document.createElement('button');
    button.id='group-'+group;
    button.dataset.group=group;
    button.title=group;
    button.setAttribute('aria-label',group);
    button.innerHTML='<svg aria-hidden="true" viewBox="0 0 24 24"><path d="'+icons[group]+'"/></svg><span>'+group+'</span>';
    if(!registry.tools.some(t=>t.group===group && t.runtime)) {
      button.insertAdjacentHTML('beforeend','<small>Planned</small>');
      button.setAttribute('aria-label',group+' (planned)');
    }
    button.onclick=()=>navigate(project.resume(group),true);
    $('groups').append(button);
  }
  for(const tool of registry.tools) {
    const button=document.createElement('button');
    button.id=tool.id;
    button.title=tool.name+(tool.runtime?'':' · Planned');
    button.setAttribute('aria-label',tool.label+(tool.runtime?'':' (planned)'));
    button.textContent=tool.label;
    if(!tool.runtime) button.className='future';
    button.onclick=()=>navigate(tool.id);
    $('tools').append(button);
  }
  $('projectId').textContent=project.identity.id;
  $('projectName').value=project.identity.title;
  $('projectName').oninput=()=>{
    project.rename($('projectName').value);
    update();
  };
  const names={cube:'Cube Dance',tonnetz:'Tonnetz',fifths:'Circle of Fifths',tab:'Tablature',file:'file'};
  function versions() {
    const history=sync.history(), picker=$('versions');
    const label=h=>'Revision '+h.revision+' · '+(names[h.origin]||h.origin)+' · '+new Date(h.at).toLocaleTimeString();
    if(picker.length!==history.length || picker.options[0]?.value!==String(history[0]?.revision))
      picker.replaceChildren(...history.map(h=>new Option(label(h),h.revision)));
    picker.value=String(history[0]?.revision??'');
    picker.disabled=history.length<2 || !synced(active);
    $('recoveryStatus').textContent=history.length?label(history[0])+' · kept for refresh in this tab':'Nothing shared yet';
  }
  const triggers=['fileMenu','workspaceMenu','editorMenu','more'].map($);
  const panel=button=>$(button.getAttribute('aria-controls'));
  let opened=null;
  function layout() {
    const group=project.view?.group || 'Harmony';
    const single=registry.tools.filter(t=>t.group===group).length===1;
    $('single').hidden=!single;
    $('single').textContent=single?registry.get(project.view.editor).label+(innerWidth<360?'':' · Planned'):'';
    $('editorMenu').hidden=single || innerWidth>=720;
    $('more').hidden=group!=='Harmony' || innerWidth>=980;
    for(const button of triggers) {
      const list=panel(button);
      const inline=button.hidden;
      list.classList.toggle('popup',!inline);
      list.hidden=inline ? (list.id==='tools'?single:group!=='Harmony') : opened!==button;
      button.setAttribute('aria-expanded',String(opened===button));
    }
  }
  function menu(button=null,focus=false) {
    opened=button || null;
    layout();
    if(!button) return;
    if(button===$('fileMenu')) $('projectName').value=project.identity.title;
    const list=panel(button);
    const left=Math.max(4,Math.min(button.getBoundingClientRect().left,innerWidth-list.offsetWidth-4));
    list.style.left=left+'px';
    if(focus) (list.querySelector('button[aria-pressed=true]:not([hidden])') ||
      list.querySelector('input,button:not([hidden])'))?.focus();
  }
  function dismiss() {
    const previous=opened;
    menu();
    previous?.focus();
  }
  for(const button of triggers) {
    button.onclick=e=>menu(opened===button?null:button,e.detail===0);
    panel(button).addEventListener('click',e=>{if(opened && e.target.closest('button')) dismiss()});
  }
  function shortcut(e) {
    if(!e.ctrlKey || !e.shiftKey || e.metaKey || e.altKey || e.isComposing || e.defaultPrevented ||
       !/^Digit[0-9]$/.test(e.code) || e.target.isContentEditable ||
       e.target.closest?.('input,textarea,select,[role=textbox],[contenteditable]')) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    if(e.repeat) return;
    const n=Number(e.code.slice(-1));
    if(n===0) return $('panic').click();
    if(busy) return;
    if(n===9) return $('expand').click();
    if(document.body.classList.contains('expanded')) $('expand').click();
    dismiss();
    if(n===6) return menu($('workspaceMenu'),true);
    if(n<=5) return navigate(project.resume(registry.groups[n-1]),true);
    const tools=registry.tools.filter(t=>t.group===project.view?.group);
    if(tools.length<2) return;
    const i=tools.findIndex(t=>t.id===project.view.editor);
    navigate(tools[(i+tools.length+(n===7?-1:1))%tools.length].id);
  }
  window.addEventListener('keydown',shortcut,true);
  document.addEventListener('keydown',e=>{
    if(e.key==='Escape' && opened) {e.preventDefault();dismiss();return}
    if(!['ArrowUp','ArrowDown','Home','End'].includes(e.key) ||
       e.target.matches?.('input,select,textarea')) return;
    if(triggers.includes(e.target) && !opened) {
      e.preventDefault();menu(e.target,true);return;
    }
    if(!opened) return;
    const items=[...panel(opened).querySelectorAll('button:not([hidden]),input,select:not([hidden]),summary')];
    const i=items.indexOf(e.target);
    e.preventDefault();
    items[e.key==='Home'?0:e.key==='End'?items.length-1:
      (i+items.length+(e.key==='ArrowUp'?-1:1))%items.length]?.focus();
  });
  function outside(e) {
    if(opened && !panel(opened).contains(e.target) && !opened.contains(e.target)) menu();
  }
  document.addEventListener('pointerdown',outside);
  document.addEventListener('focusin',outside);
  window.addEventListener('blur',()=>menu());
  window.addEventListener('resize',()=>menu());

  function update() {
    const {group,editor}=project.view || {group:'Harmony',editor:'cube'};
    for(const c of channels()) {
      const doc=project.read(c.documentId);
      if(doc && c.status.revision>=doc.revision) project.observe(doc.id,doc.revision,c.status);
    }
    document.body.dataset.group=group;
    const selector=$('workspaceMenu');
    if(selector.dataset.group!==group) {
      selector.dataset.group=group;
      selector.replaceChildren(...[...$('group-'+group).children].slice(0,2).map(el=>el.cloneNode(true)));
      selector.setAttribute('aria-label','Workspace · '+group);
    }
    $('editorMenu').textContent=registry.get(editor)?.label || 'Preview';
    $('editorMenu').setAttribute('aria-label','Editor · '+$('editorMenu').textContent);
    layout();
    for(const name of registry.groups)
      $('group-'+name).setAttribute('aria-pressed',String(name===group));
    for(const tool of registry.tools) {
      $(tool.id).hidden=tool.group!==group;
      $(tool.id).setAttribute('aria-pressed',String(tool.id===editor));
    }
    $('projectTitle').textContent=project.identity.title;
    $('projectTitle').title=project.identity.title;
    const origin=active?.receipt?.transfer.source || (editor==='preview' && pending?.source);
    $('provenance').textContent=origin?'Cube Dance '+origin.version+' · '+origin.title+' · revision '+origin.revision:'';
    const s=active?.status;
    $('current').textContent=s ? s.title+(s.playing?' · Playing':'') : registry.get(editor)?.name || 'Exchange Preview';
    document.title=$('current').textContent+' · '+project.identity.title+' · Harmonia Studio';
    const dirty=channels().filter(c=>c.status.dirty).map(c=>c.status.title);
    $('dirty').textContent=dirty.length?'●':'';
    $('dirty').hidden=!$('dirty').textContent;
    $('dirty').title=dirty.map(title=>'Unsaved · '+title).join('\n');
    $('dirty').setAttribute('aria-label',$('dirty').title);
    $('preview').setAttribute('aria-pressed',String(editor==='preview'));
    $('preview').hidden=group!=='Harmony';
    $('send').hidden=editor!=='cube' || !source;
    $('back').hidden=editor!=='preview'&&editor!=='tonnetz';
    $('fileSend').hidden=active?.app!=='cube';
    $('documents').hidden=destinations.length<2;
    $('native').hidden=$('export').hidden=!active;
    $('original').hidden=!active?.receipt;
    $('revision').hidden=!active?.receipt?.transfer.source;
    $('approval').hidden=editor!=='preview' || !pending;
    $('accept').disabled=!pending || !!pending.failures.length || !$('ack').checked || busy;
    destinations.forEach((d,i)=>{
      $('documents').options[i].textContent=(i+1)+' · '+d.status.title+(d.status.dirty?' *':'');
    });
    $('documents').selectedIndex=destinations.indexOf(destination);
    versions();
    syncStrip();
  }
  async function run(action) {
    if(busy) return;
    clearTimeout(flushTimer);
    busy=true;
    main.inert=true;
    $('editors').inert=true;
    $('workspace').classList.add('busy');
    try {
      if(editDirty && synced(active)) {editDirty=false;await push(active,false)}
      await action();
    } catch(e) {status('Stopped · '+e.message)}
    finally {
      busy=false;
      main.inert=false;
      $('editors').inert=false;
      $('workspace').classList.remove('busy');
      update();
      if(queuedEditor) {
        const [editor,resume]=queuedEditor;
        queuedEditor=null;
        navigate(editor,resume);
      }
    }
  }
  async function show(channel,id=channel?.app || 'preview') {
    if(active===channel && project.view?.editor===id) return;
    const previous=active;
    if(previous) {
      previous.status=await previous.call('deactivate');
      if(synced(previous)) await sync.leave(previous.app,previous.call);
    }
    try {
      if(channel) {
        if(synced(channel)) {
          const entered=await sync.enter(channel.app,channel.call,restorer(channel));
          if(entered.loaded==='none') await rekey(channel,null);
        }
        await sendLoop(channel);
        await sendClick(channel);
        channel.status=await channel.call('activate');
      }
      project.select(id,channel?.documentId);
    } catch(error) {
      if(channel) await channel.call('deactivate').catch(()=>{});
      if(previous) previous.status=await previous.call('activate');
      throw error;
    }
    if(previous) previous.frame.hidden=true;
    active=channel;
    main.hidden=id!=='preview';
    $('planned').hidden=!!active || !main.hidden;
    $('plannedName').textContent=registry.get(id)?.name || '';
    $('editors').hidden=!active;
    if(active) {
      active.frame.hidden=false;
      // Hidden candidate canvases need one visible layout pass.
      active.frame.contentWindow.dispatchEvent(new active.frame.contentWindow.Event('resize'));
    }
    reserveDrawer();
    status(synced(active)?'Shared progression · revision '+(sync.head()?.revision||0):id==='preview'?(pending?.failures.length?'Blocked · '+pending.failures.join(', '):'Exchange Preview · independent copy'):
      active?(pending?'Preview pending':'Independent · session only'):'Planned · standalone only');
    update();
  }
  async function open(app) {
    // A stopped editor clears the highlighted beat.
    const channel=Harmonia.connect(app,$('editors'),c=>{if(c===active && !c.status.playing) strip.beat(0);update(c)},undefined,(c,{beat})=>{if(c===active) strip.beat(beat)},c=>{if(c===active) remeasure()});
    try {
      await channel.ready;
      channel.frame.contentWindow.addEventListener('keydown',shortcut,true);
      return channel;
    }
    catch(e) {channel.dispose();throw e}
  }
  function keep(channel) {
    const transfer=channel.receipt?.transfer;
    channel.documentId=project.register(channel.app,transfer?{
      transaction:transfer.transaction,documentId:transfer.source?.documentId,
      revision:transfer.source?.revision,version:transfer.source?.version
    }:null);
    destinations.push(channel);
    $('documents').add(new Option(channel.status.title,channel.instance));
    destination=channel;
  }
  Harmonia.onPreview=loaded=>{
    $('ack').checked=false;
    pending=null;
    if(loaded) {
      const failures=Harmonia.transfer.preflight(loaded.result);
      pending={bytes:loaded.bytes,transaction:crypto.randomUUID(),failures,source:sending};
      const m=loaded.result.left.metadata;
      const origin=sending?'Cube Dance r'+sending.revision:'External / example';
      status(failures.length?'Blocked · '+failures.join(', '):
        origin+' · '+m.exportProfile+' · Review before opening a new copy');
    } else status('No pending transfer');
    update();
  };
  async function send() {
    await source.call('stop');
    const before=await source.call('summary');
    const native=await source.call('snapshot');
    const mse=await source.call('export');
    if ((await source.call('summary')).revision!==before.revision) throw Error('Source changed. Please send again.');
    const observed=project.read(source.documentId).revision;
    if(observed>before.revision) throw Error('Source changed. Please send again.');
    project.observe(source.documentId,observed,before);
    sending={project:project.identity.id,documentId:source.documentId,version:source.identity.version,revision:before.revision,
      title:before.title,profile:mse.metadata.exportProfile,native};
    try {
      await show(null);
      await Harmonia.preview.load(new File([JSON.stringify(mse)],before.title+'.mse.json',{type:'application/json'}));
    } finally {sending=null}
  }
  async function approve() {
    if(!pending || pending.failures.length || !$('ack').checked || project.view.editor!=='preview') return;
    const transfer=pending;
    status('Checking a fresh Tonnetz document…');
    const candidate=await open('tonnetz');
    const {verified,snapshot}=await Harmonia.transfer.stage(candidate,transfer);
    candidate.receipt={transfer,verified,snapshot};
    keep(candidate);
    Harmonia.preview.reset('Transfer completed. The original remains independent.');
    await show(candidate);
    status('Committed and verified · '+verified.sections+' sections · '+verified.chords+' chords · '+verified.notes+' notes');
  }
  async function download(kind) {
    const channel=active;
    const receipt=channel.receipt?.transfer;
    const archived=kind==='original' || kind==='revision';
    const data=kind==='original' ? receipt.bytes :
      JSON.stringify(kind==='revision'?receipt.source.native:await channel.call(kind),null,2);
    const title=archived?'Original-'+(receipt.source?.title||'Cube Dance'):channel.status.title;
    saveFile(data,title,kind==='export'||kind==='original'?'mse':channel===source||kind==='revision'?'cubedance':channel===circle?'fifths':channel===tabEditor?'tab':'tonnetz');
  }
  function saveFile(data,title,suffix) {
    const url=URL.createObjectURL(new Blob([data],{type:'application/json'}));
    const link=document.createElement('a');
    link.href=url;
    link.download=title.replace(/[^a-z0-9_-]+/gi,'-')+'.'+suffix+'.json';
    link.click();
    setTimeout(()=>URL.revokeObjectURL(url),30000);
    status('Download requested · verify the file before closing');
  }
  // The Tonnetz tab opens the linked editor; resuming a workspace returns to the last Tonnetz shown.
  async function navigateTo(id,resume) {
      if(id==='cube' && !source) {
        source=await open('cube');
        source.documentId=project.register('cube');
      }
      // Circle of Fifths joins the shared progression; show() imports the head on entry.
      if(id==='fifths' && !circle) {
        circle=await open('fifths');
        circle.documentId=project.register('fifths');
      }
      // Tablature joins the shared progression on its linked chord track; show() imports the head on entry.
      if(id==='tab' && !tabEditor) {
        tabEditor=await open('tab');
        tabEditor.documentId=project.register('tab');
      }
      if(id==='tonnetz' && !(resume && destination)) {
        if(!linked) keep(linked=await open('tonnetz'));
        destination=linked;
      }
      await show(id==='cube'?source:id==='fifths'?circle:id==='tab'?tabEditor:id==='tonnetz'?destination:null,id);
  }
  function navigate(id,resume=false) {
    if(busy) {
      queuedEditor=[id,resume];
      return;
    }
    return run(()=>navigateTo(id,resume));
  }
  // A File-menu change to the head: keep the active editor's edits as a revision first.
  function revise(change) {
    return run(async()=>{
      if(!synced(active)) throw Error('Open Cube Dance, Tonnetz, Circle of Fifths or Tablature first');
      await sync.leave(active.app,active.call);
      await change(active);
    });
  }
  $('versions').onchange=()=>revise(c=>sync.restore(Number($('versions').value),c.app,c.call,restorer(c)));
  $('saveHarmony').onclick=()=>run(async()=>{
    if(synced(active)) await sync.leave(active.app,active.call);
    if(!sync.head()) throw Error('No shared progression yet');
    saveFile(JSON.stringify({format:'harmonia-harmony/1',head:sync.head(),history:sync.history()},null,2),project.identity.title,'harmony');
  });
  $('openHarmony').onclick=()=>$('harmonyFile').click();
  $('harmonyFile').onchange=()=>{
    const file=$('harmonyFile').files[0];
    $('harmonyFile').value='';
    if(!file) return;
    revise(async c=>{
      if(file.size>32*1024*1024) throw Error('Shared file exceeds 32 MiB');
      const data=JSON.parse(await file.text());
      if(data?.format!=='harmonia-harmony/1' || !data.head?.mse) throw Error('Not a Harmonia shared progression');
      await sync.adopt(data.head.mse,c.app,c.call,restorer(c),data.head.natives);
    });
  };
  $('resume').onclick=$('back').onclick=()=>navigate('cube');
  $('preview').onclick=()=>navigate('preview');
  $('documents').onchange=()=>run(async()=>{
    menu();
    destination=destinations[$('documents').selectedIndex];
    await show(destination);
  });
  $('send').onclick=()=>run(send);
  $('fileSend').onclick=$('send').onclick;
  $('filePreview').onclick=$('preview').onclick;
  $('ack').onchange=update;
  $('accept').onclick=()=>run(approve);
  $('differences').onclick=()=>{
    $('views').children[2].click();
    $('views').scrollIntoView({block:'center'});
  };
  $('reject').onclick=()=>run(async()=>{
    Harmonia.preview.reset('Transfer cancelled.');
    if(source) await show(source);
    status('Cancelled · original retained');
  });
  $('native').onclick=()=>run(()=>download('snapshot'));
  $('export').onclick=()=>run(()=>download('export'));
  $('original').onclick=()=>run(()=>download('original'));
  $('revision').onclick=()=>run(()=>download('revision'));
  $('loop').onclick=()=>{
    loop=!loop;
    $('loop').setAttribute('aria-pressed',String(loop));
    try {localStorage.setItem('harmonia.loop',loop?'1':'0')} catch {}
    for(const channel of channels()) sendLoop(channel);
  };
  $('panic').onclick=async()=>{
    const results=await Promise.allSettled(channels().map(c=>c.call('panic')));
    status(results.some(r=>r.status==='rejected')?'An editor did not confirm stop':'All editors stopped');
  };
  $('expand').onclick=()=>{
    menu();
    const expanded=document.body.classList.toggle('expanded');
    $('expand').setAttribute('aria-pressed',String(expanded));
    active?.call('activate').then(reserveDrawer,e=>status(e.message));
  };
  window.addEventListener('beforeunload',event=>{
    if(pending || channels().some(c=>c.status.dirty)) {
      event.preventDefault();
      event.returnValue=true;
    }
  });
  document.addEventListener('visibilitychange',()=>{
    if(document.hidden) active?.call('panic').catch(e=>status(e.message));
  });
  update();
  status('Starting Cube Dance…');
  navigate('cube');
})();
