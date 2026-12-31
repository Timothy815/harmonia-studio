(() => {
  if (!new URLSearchParams(location.search).has('workspace')) return;
  const $=id=>document.getElementById(id);
  const main=document.querySelector('main');
  function status(message) {
    $('detailStatus').textContent=$('transferStatus').title=$('transferStatus').textContent=message;
  }
  const destinations=[];
  let source, destination, active, pending, sending, busy=false;
  const channels=()=>[source,...destinations].filter(Boolean);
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
    button.title=group;
    button.setAttribute('aria-label',group);
    button.innerHTML='<svg aria-hidden="true" viewBox="0 0 24 24"><path d="'+icons[group]+'"/></svg><span>'+group+'</span>';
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
    update();
  };
  function menu(open) {
    $('info').hidden=!open;
    $('fileMenu').setAttribute('aria-expanded',String(open));
    if(open) $('projectName').value=project.identity.title;
  }
  $('fileMenu').onclick=()=>menu($('info').hidden);
  document.addEventListener('keydown',e=>{
    if(e.key==='Escape' && !$('info').hidden) {menu(false);$('fileMenu').focus()}
  });
  function outside(e) {
    if(!$('info').contains(e.target) && e.target!==$('fileMenu')) menu(false);
  }
  document.addEventListener('pointerdown',outside);
  document.addEventListener('focusin',outside);
  window.addEventListener('blur',()=>menu(false));
  $('info').addEventListener('click',e=>{if(e.target.closest('button')) menu(false)});

  function update() {
    const {group,editor}=project.view || {group:'Harmony',editor:'cube'};
    for(const c of channels()) {
      const doc=project.read(c.documentId);
      if(doc && c.status.revision>=doc.revision) project.observe(doc.id,doc.revision,c.status);
    }
    document.body.dataset.group=group;
    for(const name of registry.groups)
      $('group-'+name).setAttribute('aria-pressed',String(name===group));
    for(const tool of registry.tools) {
      $(tool.id).hidden=tool.group!==group;
      $(tool.id).setAttribute('aria-pressed',String(tool.id===editor));
    }
    $('projectTitle').textContent=project.identity.title;
    const s=active?.status;
    $('current').textContent=s ? s.title+(s.playing?' · Playing':'') : registry.get(editor)?.name || 'Exchange Preview';
    document.title=$('current').textContent+' · '+project.identity.title+' · Harmonia Studio';
    $('dirty').textContent=channels().some(c=>c.status.dirty)?'●':'';
    $('dirty').hidden=!$('dirty').textContent;
    $('dirty').title=channels().filter(c=>c.status.dirty).map(c=>'Unsaved · '+c.status.title).join('\n');
    $('dirty').setAttribute('aria-label',$('dirty').title);
    $('preview').setAttribute('aria-pressed',String(editor==='preview'));
    $('preview').hidden=group!=='Harmony';
    $('send').hidden=editor!=='cube' || !source;
    $('back').hidden=!['tonnetz','preview'].includes(editor);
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
      update();
    }
  }
  async function show(channel,id=channel?.app || 'preview') {
    if(active===channel && project.view?.editor===id) return;
    if(active) {
      active.status=await active.call('deactivate');
      active.frame.hidden=true;
    }
    active=channel;
    project.select(id,channel?.documentId);
    main.hidden=id!=='preview';
    $('planned').hidden=!!active || !main.hidden;
    $('plannedName').textContent=registry.get(id)?.name || '';
    $('editors').hidden=!active;
    if(active) {
      active.frame.hidden=false;
      active.status=await active.call('activate');
    }
    status(id==='preview'?(pending?.failures.length?'Blocked · '+pending.failures.join(', '):'Exchange Preview · independent copy'):
      active?(pending?'Preview pending':'Independent · session only'):'Planned · standalone only');
    update();
  }
  async function open(app) {
    const channel=Harmonia.connect(app,$('editors'),update);
    try {return await channel.ready}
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
    const url=URL.createObjectURL(new Blob([data],{type:'application/json'}));
    const link=document.createElement('a');
    link.href=url;
    const title=archived?'Original-'+(receipt.source?.title||'Cube Dance'):channel.status.title;
    link.download=title.replace(/[^a-z0-9_-]+/gi,'-')+'.'+
      (kind==='export'||kind==='original'?'mse':channel===source||kind==='revision'?'cubedance':'tonnetz')+'.json';
    link.click();
    setTimeout(()=>URL.revokeObjectURL(url),30000);
    status('Download requested · verify the file before closing');
  }
  function navigate(id) {
    return run(async()=>{
      if(id==='cube' && !source) {
        source=await open('cube');
        source.documentId=project.register('cube');
      }
      if(id==='tonnetz' && !destination) keep(await open('tonnetz'));
      await show(id==='cube'?source:id==='tonnetz'?destination:null,id);
    });
  }
  $('resume').onclick=$('back').onclick=()=>navigate('cube');
  $('preview').onclick=()=>navigate('preview');
  $('documents').onchange=()=>run(async()=>{
    menu(false);
    destination=destinations[$('documents').selectedIndex];
    await show(destination);
  });
  $('send').onclick=()=>run(send);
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
    const expanded=document.body.classList.toggle('expanded');
    $('expand').setAttribute('aria-pressed',String(expanded));
    active?.call('activate').catch(e=>status(e.message));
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
