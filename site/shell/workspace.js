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
  const sharedFrames=new Map(), selections=new Map(), saved=new Map(), cameras=new Map();
  // Native editors until harmony-sync replaces shared views (NATIVE_SYNC.md).
  const independentStartup=true;
  let shared=null;
  let source, destination, active, pending, sending, queuedEditor, busy=false;
  const channels=()=>[source,...destinations,...sharedFrames.values()].filter(Boolean);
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
  const harmony=Harmonia.harmony;
  const recoveryKey='harmonia.shared-session.v1';
  let recovery, recoveryError, lastRecovery;
  const recoveredRevisions=new Map();
  try {
    lastRecovery=sessionStorage.getItem(recoveryKey);
    if(lastRecovery) {
      const data=JSON.parse(lastRecovery);
      if(data.version!==1 || typeof data.projectId!=='string' || !data.projectId ||
         typeof data.title!=='string' || !Array.isArray(data.documents)) throw Error('Invalid recovery data');
      const restored=harmony.store(data.projectId);
      for(const doc of data.documents) restored.add(doc);
      recovery={data,restored};
    }
  } catch(error) {recoveryError=error}
  const project=Harmonia.project=Harmonia.createProject(undefined,recovery?.data);
  const progressions=Harmonia.progressions=recovery?.restored??harmony.store(project.identity.id);
  for(const doc of progressions.list()) recoveredRevisions.set(doc.id,doc.revision);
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
    button.onclick=()=>navigate(project.resume(group));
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
    saveRecovery();
    update();
  };
  function saveRecovery() {
    const indicator=$('recoveryStatus');
    function recoveryWarning(message) {
      if(indicator.textContent!==message) status(message);
      indicator.textContent=message;
    }
    if(recoveryError) {
      recoveryWarning('Could not read shared recovery. Download your progression to safeguard changes.');
      return;
    }
    const documents=progressions.list();
    // Keep the last shared selection even while exploring an independent editor.
    const activeId=shared?.id ?? (progressions.read(recovery?.data.activeId)?.id||null);
    const editor=shared && active?.sharedDocument ? active.app : recovery?.data.editor;
    const snapshot={version:1,projectId:project.identity.id,title:project.identity.title,activeId,editor,documents};
    try {
      const encoded=JSON.stringify(snapshot);
      if(encoded!==lastRecovery) sessionStorage.setItem(recoveryKey,encoded);
      lastRecovery=encoded;
      recovery={data:snapshot};
      recoveredRevisions.clear();
      for(const doc of documents) recoveredRevisions.set(doc.id,doc.revision);
      indicator.textContent='Shared progressions saved for refresh in this tab.';
    } catch {
      recoveryWarning('Shared recovery could not be saved. Download your progression before refreshing.');
    }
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
    $('more').hidden=group!=='Harmony' || innerWidth>=980 || !!shared && project.view?.editor!=='preview';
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
    if(n<=5) return navigate(project.resume(registry.groups[n-1]));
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
    $('current').textContent=s ? s.title+(active.sharedDocument?' · Shared view':'')+
      (s.playing?' · Playing':'') : registry.get(editor)?.name || 'Exchange Preview';
    document.title=$('current').textContent+' · '+project.identity.title+' · Harmonia Studio';
    const dirty=[...channels().filter(c=>c.status.dirty).map(c=>c.status.title),
      ...progressions.list().filter(isUnsaved).map(d=>d.title)];
    $('dirty').textContent=dirty.length?'●':'';
    $('dirty').hidden=!$('dirty').textContent;
    $('dirty').title=dirty.map(title=>'Unsaved · '+title).join('\n');
    $('dirty').setAttribute('aria-label',$('dirty').title);
    $('preview').setAttribute('aria-pressed',String(editor==='preview'));
    $('preview').hidden=group!=='Harmony'||!!shared;
    $('send').hidden=editor!=='cube' || !source || !!active?.sharedDocument;
    $('back').hidden=editor!=='preview'&&(!!shared||editor!=='tonnetz');
    $('fileSend').hidden=active?.app!=='cube'||!!active?.sharedDocument;
    $('documents').hidden=destinations.length<2;
    $('native').hidden=$('export').hidden=!active || !!active.sharedDocument;
    $('original').hidden=!active?.receipt;
    $('revision').hidden=!active?.receipt?.transfer.source;
    $('approval').hidden=editor!=='preview' || !pending;
    $('accept').disabled=!pending || !!pending.failures.length || !$('ack').checked || busy;
    destinations.forEach((d,i)=>{
      $('documents').options[i].textContent=(i+1)+' · '+d.status.title+(d.status.dirty?' *':'');
    });
    $('documents').selectedIndex=destinations.indexOf(destination);
    const picker=$('progressions');
    const docs=progressions.list();
    if(docs.length+1!==picker.length || docs.some((d,i)=>picker.options[i+1]?.text!==d.title))
      picker.replaceChildren(new Option('Independent documents',''),...docs.map(d=>new Option(d.title,d.id)));
    picker.value=shared?.id??'';
    $('captureHarmony').disabled=!active || !!active.sharedDocument;
    for(const id of ['renameHarmony','duplicateHarmony','removeHarmony','saveHarmony','copyHarmony'])
      $(id).disabled=!shared;
  }
  async function run(action) {
    if(busy) return;
    busy=true;
    main.inert=true;
    $('editors').inert=true;
    $('workspace').classList.add('busy');
    try {await action()}
    catch(e) {status('Stopped · '+e.message)}
    finally {
      busy=false;
      main.inert=false;
      $('editors').inert=false;
      $('workspace').classList.remove('busy');
      saveRecovery();
      update();
      if(queuedEditor) {
        const editor=queuedEditor;
        queuedEditor=null;
        navigate(editor);
      }
    }
  }
  async function show(channel,id=channel?.app || 'preview') {
    if(active===channel && project.view?.editor===id) return;
    const previous=active;
    if(previous) {
      if(previous.sharedDocument) {
        const {selection,camera}=await previous.call('harmonicStatus');
        if(selection) selections.set(previous.sharedDocument.id,selection);
        cameras.set(previous.app,camera);
      }
      previous.status=await previous.call('deactivate');
    }
    try {
      if(channel) {
        const selection=channel.nextSelection||selections.get(channel.sharedDocument?.id);
        if(selection) await channel.call('harmonicSelect',{selection});
        if(channel.sharedDocument && !channel.cameraRestored && cameras.has(channel.app)) {
          await channel.call('harmonicCamera',{camera:cameras.get(channel.app)});
          channel.cameraRestored=true;
        }
        channel.status=await channel.call('activate');
      }
      project.select(id,channel?.documentId,channel?.sharedDocument);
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
    status(active?.sharedDocument?'Shared progression':id==='preview'?(pending?.failures.length?'Blocked · '+pending.failures.join(', '):'Exchange Preview · independent copy'):
      active?(pending?'Preview pending':'Independent · session only'):'Planned · standalone only');
    update();
  }
  async function open(app) {
    const channel=Harmonia.connect(app,$('editors'),update,receiveIntent);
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
    leaveShared();
    status('Committed and verified · '+verified.sections+' sections · '+verified.chords+' chords · '+verified.notes+' notes');
  }
  async function download(kind) {
    const channel=active;
    const receipt=channel.receipt?.transfer;
    const archived=kind==='original' || kind==='revision';
    const data=kind==='original' ? receipt.bytes :
      JSON.stringify(kind==='revision'?receipt.source.native:await channel.call(kind),null,2);
    const title=archived?'Original-'+(receipt.source?.title||'Cube Dance'):channel.status.title;
    saveFile(data,title,kind==='export'||kind==='original'?'mse':channel===source||kind==='revision'?'cubedance':'tonnetz');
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
  async function navigateTo(id,doc=shared) {
      if(doc && ['cube','tonnetz'].includes(id)) {
        await showShared(id,doc);
        return;
      }
      if(id==='cube' && !source) {
        source=await open('cube');
        source.documentId=project.register('cube');
      }
      if(id==='tonnetz' && !destination) keep(await open('tonnetz'));
      await show(id==='cube'?source:id==='tonnetz'?destination:null,id);
  }
  function navigate(id) {
    if(busy) {
      queuedEditor=id;
      return;
    }
    return run(()=>navigateTo(id));
  }
  async function showShared(app,doc,nextSelection,current=()=>progressions.read(doc.id)) {
    const cached=sharedFrames.get(app);
    if(cached?.sharedDocument===doc) {
      await show(cached);
      return;
    }
    const candidate=await open(app);
    const adapter=harmony.adapter(app);
    await adapter.stage(candidate,doc,current,true);
    candidate.documentId=doc.id;
    candidate.sharedDocument=doc;
    candidate.nextSelection=nextSelection;
    try {await show(candidate)}
    catch(e) {candidate.dispose();throw e}
    delete candidate.nextSelection;
    for(const [id,frame] of sharedFrames) {
      if(frame.sharedDocument!==doc) {
        frame.dispose();
        sharedFrames.delete(id);
      }
    }
    sharedFrames.set(app,candidate);
  }
  function receiveIntent(channel,message) {
    if(channel!==active||!shared||message?.id!==shared.id||!channel.sharedDocument) return;
    run(async()=>{
      const previous=shared;
      const change=message.intent;
      const prepared=progressions.prepare({id:previous.id,baseRevision:message.baseRevision,
        transaction:crypto.randomUUID(),editor:channel.app,change});
      const {next}=prepared;
      const added=change.type==='insert'?next.music.chords.find(c=>!previous.music.chords.some(p=>p.id===c.id)):null;
      const section=change.type==='sectionAdd'?next.music.sections.at(-1):null;
      const selection=added||section?{sectionId:added?.sectionId||section?.id||'',chordId:added?.id??null}:null;
      await showShared(channel.app,next,selection,()=>progressions.read(previous.id)===previous?next:null);
      shared=progressions.publish(prepared);
    });
  }
  function isUnsaved(doc) {
    return recoveredRevisions.get(doc.id)!==doc.revision && saved.get(doc.id)!==doc.revision &&
      !(doc.revision===0 && doc.source.provenance?.draft);
  }
  function harmonicEditor() {
    return ['cube','tonnetz'].includes(project.view?.editor)?project.view.editor:'cube';
  }
  function leaveShared() {
    shared=null;
    for(const frame of sharedFrames.values()) frame.dispose();
    sharedFrames.clear();
  }
  async function selectHarmony(doc) {
    await navigateTo(harmonicEditor(),doc);
    shared=doc;
    if(!doc) leaveShared();
  }
  async function addHarmony(doc) {
    const added=progressions.add(doc);
    try {await selectHarmony(added)}
    catch(e) {progressions.remove(added.id);throw e}
  }
  $('progressions').onchange=()=>run(()=>selectHarmony(progressions.read($('progressions').value)||null));
  $('referenceHarmony').onclick=()=>run(()=>addHarmony(harmony.create(project.identity.id,Harmonia.cube.reference(),{app:'cube',reference:true})));
  function blankProgression(name,draft=false) {
    const mse=Harmonia.cube.reference();
    for(const key of ['chords','noteEvents','tracks','markers','automation','keySignatureMap']) mse[key]=[];
    mse.sections=[{id:crypto.randomUUID(),name:'Section A',key:'A',startTick:0,durationTicks:0}];
    mse.metadata={title:name,ticksPerQuarter:960,totalDurationTicks:0,bpm:84};
    mse.extensions={};
    return harmony.create(project.identity.id,mse,{draft});
  }
  $('emptyHarmony').onclick=()=>run(()=>{
    const name=window.prompt('Progression name','New progression')?.trim();
    if(!name) return;
    return addHarmony(blankProgression(name));
  });
  $('captureHarmony').onclick=()=>run(async()=>{
    if(!active || active.sharedDocument) return;
    await addHarmony(await harmony.adapter(active.app).read(active,project.identity.id));
  });
  $('renameHarmony').onclick=()=>run(async()=>{
    const title=window.prompt('Progression title',shared.title)?.trim();
    if(!title || title===shared.title) return;
    const previous=shared;
    const prepared=progressions.prepare({id:shared.id,baseRevision:shared.revision,transaction:crypto.randomUUID(),
      editor:'workspace',change:{type:'rename',title}});
    await showShared(harmonicEditor(),prepared.next,null,
      ()=>progressions.read(previous.id)===previous?prepared.next:null);
    shared=progressions.publish(prepared);
  });
  $('duplicateHarmony').onclick=()=>run(()=>addHarmony(harmony.duplicate(shared)));
  $('removeHarmony').onclick=()=>run(async()=>{
    const doc=shared;
    if(!window.confirm('Remove “'+doc.title+'” from this session?')) return;
    await selectHarmony(null);
    progressions.remove(doc.id);
    selections.delete(doc.id);
    saved.delete(doc.id);
  });
  $('saveHarmony').onclick=()=>run(()=>{
    saveFile(JSON.stringify(shared,null,2),shared.title,'harmonic-v1');
    saved.set(shared.id,shared.revision);
  });
  $('openHarmony').onclick=()=>$('harmonyFile').click();
  $('harmonyFile').onchange=()=>run(async()=>{
    const file=$('harmonyFile').files[0];
    $('harmonyFile').value='';
    if(!file) return;
    if(file.size>32*1024*1024) throw Error('Shared file exceeds 32 MiB');
    const doc=progressions.reopen(JSON.parse(await file.text()));
    try {await selectHarmony(doc)}
    catch(e) {progressions.remove(doc.id);throw e}
  });
  $('copyHarmony').onclick=()=>run(async()=>{
    const transfer={transaction:crypto.randomUUID(),bytes:new TextEncoder().encode(JSON.stringify(harmony.exchange(shared)))};
    const candidate=await open('tonnetz');
    const {verified,snapshot}=await Harmonia.transfer.stage(candidate,transfer);
    candidate.receipt={transfer,verified,snapshot};
    keep(candidate);
    await show(candidate);
    leaveShared();
    status('Independent Tonnetz copy · shared source retained');
  });
  $('resume').onclick=$('back').onclick=()=>navigate('cube');
  $('preview').onclick=()=>navigate('preview');
  $('documents').onchange=()=>run(async()=>{
    menu();
    destination=destinations[$('documents').selectedIndex];
    await show(destination);
    leaveShared();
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
  $('panic').onclick=async()=>{
    const results=await Promise.allSettled(channels().map(c=>c.call('panic')));
    status(results.some(r=>r.status==='rejected')?'An editor did not confirm stop':'All editors stopped');
  };
  $('expand').onclick=()=>{
    menu();
    const expanded=document.body.classList.toggle('expanded');
    $('expand').setAttribute('aria-pressed',String(expanded));
    active?.call('activate').catch(e=>status(e.message));
  };
  window.addEventListener('beforeunload',event=>{
    if(pending || channels().some(c=>c.status.dirty) || progressions.list().some(isUnsaved)) {
      event.preventDefault();
      event.returnValue=true;
    }
  });
  document.addEventListener('visibilitychange',()=>{
    if(document.hidden) active?.call('panic').catch(e=>status(e.message));
  });
  update();
  status('Starting Cube Dance…');
  if(independentStartup) navigate('cube');
  else run(async()=>{
    const restored=progressions.read(recovery?.data.activeId)??progressions.list()[0];
    if(!restored) return addHarmony(blankProgression('Main Progression',true));
    const preferred=recovery?.data.editor==='tonnetz'?'tonnetz':'cube';
    await showShared(preferred,restored);
    shared=restored;
  });
})();
