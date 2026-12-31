(() => {
  const $ = id => document.getElementById(id);
  const session = Harmonia.createSession('cube','tonnetz');
  const element = (tag,text,cls) => {
    const el=document.createElement(tag);
    if (text!=null) el.textContent=text;
    if (cls) el.className=cls;
    return el;
  };
  const label = app => app.name+' · v'+app.version;
  $('source').textContent=label(session.source);
  $('target').textContent=label(session.target);
  const spell=m=>['C','C♯','D','E♭','E','F','F♯','G','A♭','A','B♭','B'][m%12]+(Math.floor(m/12)-1);
  const pitch=m=>spell(m)+' ('+m+')';
  const timing=e=>e.startTick+' + '+e.durationTicks+' ticks';
  const showNote=n=>pitch(n.midi)+' · velocity '+n.velocity+'\n'+timing(n)+'\n'+n.trackId+' · ch '+(n.channel??'—');
  const showChord=c=>[c.symbol+' · root '+(c.rootPitchClass??'—')+' · '+c.quality,
    c.resolvedMidiNotes?.map(pitch).join(' ') || 'No literal voicing',timing(c),
    c.inversion!=null?'Inversion '+c.inversion+' · '+(c.voicingMode??'—'):'Bass class '+(c.bassPc??'implicit')].join('\n');
  const showValue=v=>typeof v==='object'?JSON.stringify(v):String(v);
  const views={
    Chords:['chords',showChord,'Expand each step for both records. Root and bass use pitch classes, C = 0. Destination labels are reconstructed.'],
    Notes:['notes',showNote,'Explicit notes only. Start + duration in each document’s ticks. MIDI 60 = C4. Channels are zero-based.'],
    'Maps & metadata':['checks',showValue,'Inspect source fields against the actual parser output. A dash means no corresponding field.'],
    Geometry:['geometry',g=>'q '+g.q+' · r '+g.r,'Lattice coordinates are visual placement, independent of the note performance.']
  };
  let result, page=0, view='Chords', revision=0;
  const size=40;
  function summary(id,v) {
    const stats=element('div',null,'stats');
    for (const [text,value] of [['Sections',v.sections.length],['Chords',v.chords.length],['Notes',v.notes.length],['PPQ',v.ppq]]) {
      const span=element('span',text);
      span.prepend(element('strong',value));
      stats.append(span);
    }
    $(id).replaceChildren(element('div',v.title || 'Untitled'),stats,
      element('p',v.sections.map(s=>s.name).join(' → ') || 'No declared sections'),
      element('p','MSE '+v.schema+' · '+Harmonia.duration(v)+' ticks · '+v.tracks.length+' track(s)'));
  }
  function renderTable() {
    const [key,format,caption]=views[view], list=result.report[key];
    $('caption').textContent=caption;
    for (const button of $('views').children) button.setAttribute('aria-pressed',String(button.textContent===view));
    $('rows').replaceChildren();
    list.slice(page*size,page*size+size).forEach((row,i)=>{
      const {a,b,status,detail}=row;
      const tr=element('tr'), first=element('td'), details=element('details');
      details.append(element('summary',row.name || (page*size+i+1)+' · '+(row.id??a?.id??b?.id??'Step')),
        element('pre',JSON.stringify({source:a,destination:b},null,2)));
      first.append(details);
      const finding=element('td',detail);
      finding.prepend(element('span',status,'badge '+status));
      const cell=value=>{
        const text=value==null?'—':format(value);
        return element('td',text.length>170?text.slice(0,167)+'…':text);
      };
      tr.append(first,cell(a),cell(b),finding);
      $('rows').append(tr);
    });
    $('pages').hidden=list.length<=size;
    $('prev').disabled=page===0;
    $('next').disabled=(page+1)*size>=list.length;
    $('range').textContent=(page*size+1)+'–'+Math.min(list.length,(page+1)*size)+' of '+list.length;
  }
  function render({left,right,report}) {
    summary('left',left);
    summary('right',right);
    $('integrity').replaceChildren();
    const problems=report.checks.filter(c=>c.status!=='preserved');
    for (const [group,rows] of [['Performance',report.notes],['Harmony',report.chords],['Metadata',[]]]) {
      const box=element('div'), counts=new Map();
      const fields=report.checks.filter(c=>c.group===group);
      for (const row of rows.length?rows:fields)
        counts.set(row.status,(counts.get(row.status)||0)+1);
      box.append(element('strong',group),element('p',rows.length?rows.length+(group==='Harmony'?' step rows':' note rows'):'Project and extension fields'));
      for (const [status,n] of counts) box.append(element('span',n+' '+status,'badge '+status));
      if (rows.length) {
        const exceptions=fields.filter(c=>c.status!=='preserved').length;
        box.append(element('p',exceptions?exceptions+' other fields to review':'All other checked fields match'));
      }
      $('integrity').append(box);
    }
    const issues=[...report.notes,...report.chords].filter(r=>['altered','missing','duplicated'].includes(r.status));
    $('warnings').replaceChildren(...[...report.warnings,
      ...problems.map(c=>c.name+' · '+c.status+' in the destination representation.'),
      ...issues.slice(0,10).map(r=>(r.a?.id??r.b?.id)+' · '+r.detail),
      ...(issues.length>10?['See comparison for all '+issues.length+' differences.']:[])
    ].map(text=>element('li',text)));
    view=report.chords.length?'Chords':'Notes';
    page=0;
    renderTable();
    $('results').hidden=false;
    $('empty').hidden=true;
  }
  for (const name of Object.keys(views)) {
    const button=element('button',name);
    button.onclick=()=>{view=name;page=0;renderTable()};
    $('views').append(button);
  }
  $('prev').onclick=()=>{page--;renderTable()};
  $('next').onclick=()=>{page++;renderTable()};
  function reset(message) {
    Harmonia.onPreview?.(null);
    revision++;
    session.cancel();
    result=null;
    $('file').value='';
    for (const id of ['rows','warnings','integrity','caption','range']) $(id).replaceChildren();
    $('left').textContent='Waiting for a performance export';
    $('right').textContent='Waiting for source data';
    $('results').hidden=true;
    $('empty').hidden=false;
    $('message').className='';
    $('message').textContent=message;
  }
  async function load(file) {
    reset('Reading performance…');
    const token=revision;
    try {
      const loaded=await session.load(file);
      if (!loaded || token!==revision) return;
      result=loaded;
      render(result);
      const m=result.left.metadata;
      $('message').textContent=(file?.name??'Reference example')+' · '+(m.sourceApplication??m.sourceApp)+' v'+(m.sourceVersion??'unknown')+' · Preview only';
      Harmonia.onPreview?.({result,bytes:session.originalBytes()});
    } catch(error) {
      if (token!==revision) return;
      reset('Unable to preview. '+error.message);
      $('message').className='error';
    }
  }
  $('reference').onclick=()=>load();
  $('import').onclick=()=>$('file').click();
  $('file').onchange=()=>{const file=$('file').files[0];if(file) load(file)};
  $('clear').onclick=()=>reset('Cleared. Choose another performance.');
  $('cancel').onclick=()=>reset('Preview cancelled. No project was changed.');
  document.addEventListener('keydown',e=>{if(e.key==='Escape') $('cancel').click()});
  reset($('message').textContent);
  Harmonia.preview={load,reset};
})();
