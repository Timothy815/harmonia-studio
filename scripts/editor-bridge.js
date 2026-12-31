  // Executed inside the editor IIFE, after its original listeners are installed.
  const hostAudio={
    active:false, allowed:false, buses:new Map(), timers:new Set(),
    schedule(callback,delay) {
      const timer=setTimeout(()=>{
        this.timers.delete(timer);
        if(this.allowed) callback();
      },delay);
      this.timers.add(timer);
      return timer;
    },
    output(ctx) {
      if (!this.buses.has(ctx)) {
        const gain=ctx.createGain();
        gain.connect(ctx.destination);
        this.buses.set(ctx,gain);
      }
      return this.buses.get(ctx);
    },
    stop() {
      this.allowed=false;
      if(harmonic) harmonic.playing=false;
      for(const timer of this.timers) clearTimeout(timer);
      this.timers.clear();
      editor.stop();
      for (const gain of this.buses.values()) gain.disconnect();
      this.buses.clear();
    }
  };
  for (const type of ['pointerdown','keydown','click']) {
    window.addEventListener(type,()=>{
      if (hostAudio.active && !hostAudio.allowed) {
        hostAudio.allowed=true;
        editor.arm();
      }
    },true);
  }
  window.addEventListener('pagehide',()=>hostAudio.stop());
  window.addEventListener('load',()=>{
    const origin=location.origin, instance=location.hash.slice(1);
    if (parent===window || origin==='null' || !instance) return;
    const envelope={protocol:'harmonia/1',app:editor.id,instance};
    const send=body=>parent.postMessage({...envelope,...body},origin);
    let revision=0, pending=null, accepted=false, dirty=false;
    const summary=()=>({title:harmonic?.plan.mse.metadata.title||editor.title()||'Untitled',
      playing:harmonic?.playing??!!editor.playing(),revision,dirty,
      ...(harmonic?{selection:harmonic.selection}:{})});
    let previous='';
    function notify() {
      const value=summary(), next=JSON.stringify(value);
      if (previous!==next) {
        previous=next;
        send({type:'status',value});
      }
    }
    function changed() {
      dirty=true;
      revision++;
      notify();
    }
    notifyHarmonic=notify;
    submitHarmonic=intent=>{
      if(!hostAudio.active || !harmonic?.plan.editing) return;
      const {id,revision}=harmonic.plan;
      send({type:'harmonicIntent',value:{id,baseRevision:revision,intent}});
    };
    // Conservative: even changes to editor preferences might be part of a native save.
    for (const type of ['input','change','click','drop','keydown']) {
      document.addEventListener(type,()=>{
        if (hostAudio.active && !harmonic) changed();
      },true);
    }
    const heartbeat=setInterval(()=>{if(hostAudio.active) notify()},500);
    window.addEventListener('pagehide',()=>clearInterval(heartbeat),{once:true});
    const operations={
      summary, snapshot:editor.snapshot, export:editor.performance,
      activate() {
        hostAudio.active=true;
        if(harmonic) editor.harmonicAudioStatus?.();
        window.dispatchEvent(new Event('resize'));
        return summary();
      },
      deactivate() {hostAudio.active=false;hostAudio.stop();return summary()},
      stop() {hostAudio.stop();return summary()},
      panic() {hostAudio.stop();return summary()}
    };
    Object.assign(operations,{
      harmonicLoad({plan}) {
        if(hostAudio.active || dirty || accepted || harmonic || !plan?.mse ||
           !Array.isArray(plan.performance)) throw Error('Expected a fresh harmonic frame');
        loadHarmonic(plan);
        return summary();
      },
      harmonicRead() {
        if(!harmonic) throw Error('No shared projection');
        return {...harmonic.plan,geometry:harmonic.geometry,warnings:harmonic.warnings};
      },
      harmonicSelect({selection}) {
        if(!harmonic || !selection || typeof selection.sectionId!=='string') throw Error('Invalid harmonic selection');
        harmonic.select(selection);
        return summary();
      },
      harmonicStatus() {
        if(!harmonic) throw Error('No shared projection');
        return {selection:harmonic.selection,timers:hostAudio.timers.size,events:harmonic.schedule,
          playing:harmonic.playing,camera:editor.harmonicCamera()};
      },
      harmonicCamera({camera}) {
        if(!harmonic) throw Error('No shared projection');
        return editor.harmonicCamera(camera);
      }
    });
    if (editor.parse) Object.assign(operations,{
      preview({transaction,text}) {
        if (hostAudio.active || accepted || dirty || harmonic || typeof text!=='string' || text.length>8388608 ||
            typeof transaction!=='string' || !transaction) throw Error('Invalid staging request');
        const parsed=editor.parse(text);
        if (parsed.kind!=='mse') throw Error('Expected a performance exchange document');
        pending={transaction,parsed};
        return {transaction,summary:parsed.summary};
      },
      cancel() { pending=null; return summary() },
      accept({transaction}) {
        if (!pending || pending.transaction!==transaction || hostAudio.active || dirty || accepted)
          throw Error('No matching fresh preview');
        const {parsed}=pending;
        pending=null;
        editor.commit(parsed);
        accepted=true;
        changed();
        return {transaction,completed:true};
      }
    });
    const capabilities=Object.keys(operations);
    const identity={version:editor.version,capabilities,...summary()};
    let last=0;
    window.addEventListener('message',event=>{
      const m=event.data;
      if (event.origin!==origin || event.source!==parent || m?.protocol!==envelope.protocol ||
          m.instance!==instance || m.app!==editor.id || m.type!=='request' ||
          !Number.isSafeInteger(m.id) || m.id<=last || !capabilities.includes(m.op)) return;
      last=m.id;
      try {
        const payload=m.payload;
        if (!payload || typeof payload!=='object' || Array.isArray(payload) ||
            Object.keys(payload).sort().join()!==({preview:'text,transaction',accept:'transaction',
              harmonicLoad:'plan',harmonicSelect:'selection',harmonicCamera:'camera'}[m.op]||''))
          throw Error('Invalid bridge payload');
        const value=operations[m.op](payload);
        send({type:'result',id:m.id,value});
        notify();
      } catch(e) { send({type:'error',id:m.id,error:String(e.message)}) }
    });
    send({type:'ready',value:identity});
  });
