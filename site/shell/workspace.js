(() => {
  if (!new URLSearchParams(location.search).has('workspace')) return;
  const $=id=>document.getElementById(id);
  const main=document.querySelector('main');
  const status=message=>$('transferStatus').textContent=message;
  const destinations=[];
  let source, destination, active, pending, sending, busy=false;
  const channels=()=>[source,...destinations].filter(Boolean);
  $('workspace').hidden=false;
  document.body.classList.add('hosted');
  document.title='Harmonia Studio · Cube Dance → Tonnetz';
  if (!window.isSecureContext || !['https:','http:'].includes(location.protocol)) {
    status('Use Start Workspace.command and open the localhost URL for editing.');
    $('workspace').querySelectorAll('button').forEach(b=>b.disabled=true);
    return;
  }

  function update() {
    const s=active?.status;
    $('current').textContent=s ? s.title+(s.playing?' · Playing':'') : 'Cube Dance → Tonnetz';
    $('dirty').textContent=s?.dirty?'Unsaved · download a copy':'';
    for(const id of ['cube','tonnetz','preview'])
      $(id).setAttribute('aria-pressed',String((active?.app??'preview')===id));
    $('send').hidden=active!==source;
    $('back').hidden=active===source;
    $('documents').hidden=destinations.length<2;
    $('native').hidden=$('export').hidden=!active;
    $('original').hidden=!active?.receipt;
    $('revision').hidden=!active?.receipt?.transfer.source;
    $('approval').hidden=!!active || !pending;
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
  async function show(channel) {
    if(active===channel) return;
    if(active) {
      await active.call('deactivate');
      active.frame.hidden=true;
    }
    active=channel;
    main.hidden=!!active;
    $('editors').hidden=!active;
    if(active) {
      active.frame.hidden=false;
      active.status=await active.call('activate');
      active.frame.focus();
    }
    update();
  }
  async function open(app) {
    const channel=Harmonia.connect(app,$('editors'),update);
    try {return await channel.ready}
    catch(e) {channel.dispose();throw e}
  }
  function keep(channel) {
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
    sending={project:source.instance,version:source.identity.version,revision:before.revision,
      title:before.title,profile:mse.metadata.exportProfile,native};
    try {
      await show(null);
      await Harmonia.preview.load(new File([JSON.stringify(mse)],before.title+'.mse.json',{type:'application/json'}));
    } finally {sending=null}
  }
  async function approve() {
    if(!pending || pending.failures.length || !$('ack').checked || active) return;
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
  $('cube').onclick=$('back').onclick=()=>run(()=>show(source));
  $('preview').onclick=()=>run(()=>show(null));
  $('tonnetz').onclick=()=>run(async()=>{
    if(!destination) keep(await open('tonnetz'));
    await show(destination);
  });
  $('documents').onchange=()=>run(async()=>{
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
    await show(source);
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
    $('expand').textContent=expanded?'Restore':'Expand';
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
  run(async()=>{
    status('Starting Cube Dance…');
    source=await open('cube');
    await show(source);
    status('Cube Dance → Tonnetz · session only');
  });
})();
