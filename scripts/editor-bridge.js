  // Executed inside the editor IIFE, after its original listeners are installed.
  var hostPatterns={enabled:false, byChord:{}, swing:0};
  // Loop is null until the workspace sets it; null keeps the standalone behaviour.
  var hostLoop={on:null};
  var hostMeter=[4,4];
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
    let clicker=null;
    const summary=()=>({title:editor.title()||'Untitled',playing:!!editor.playing(),revision,dirty,selected:editor.selected?editor.selected():null});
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
    // Conservative: even changes to editor preferences might be part of a native save.
    for (const type of ['input','change','click','drop','keydown']) {
      document.addEventListener(type,()=>{
        if (hostAudio.active) changed();
      },true);
    }
    const heartbeat=setInterval(()=>{if(hostAudio.active) notify()},500);
    window.addEventListener('pagehide',()=>clearInterval(heartbeat),{once:true});
    const operations={
      summary, snapshot:editor.snapshot,
      // Fingered chords, and where unfingered ones sit on the neck, travel on the shared chord (site/shell/fingering.js).
      export() {
        const mse=editor.fingerings ? Harmonia.fingering.attach(editor.performance(),editor.fingerings()) : editor.performance();
        return editor.shapes ? Harmonia.fingering.shape(mse,editor.shapes()) : mse;
      },
      activate() {
        hostAudio.active=true;
        window.dispatchEvent(new Event('resize'));
        return summary();
      },
      deactivate() {hostAudio.active=false;hostAudio.stop();return summary()},
      stop() {hostAudio.stop();return summary()},
      panic() {hostAudio.stop();return summary()},
      // Replace the progression through the editor's own importer (docs/NATIVE_SYNC.md).
      chords:()=>editor.chords(),
      // The shared drawer stacks on the editor's dock; a spacer before the dock makes its room, so content shrinks.
      // reserve is the dock's height in this editor's viewport; dock is whether it is open (null without one).
      layout({drawer}) {
        if (!Number.isFinite(drawer) || drawer<0) throw Error('Invalid layout');
        const dock=editor.dock?.(), height=Math.ceil(drawer);
        let space=document.getElementById('hostDrawerSpace');
        if (!height) space?.remove();
        else {
          if (!space) space=Object.assign(document.createElement('div'),{id:'hostDrawerSpace'});
          space.style.cssText='flex:none;height:'+height+'px';
          if (dock) {if (space.nextElementSibling!==dock) dock.before(space)}
          else if (document.body.lastElementChild!==space) document.body.append(space);
        }
        // Without a dock the page scrolls, so keep scrolled-to rows above the drawer.
        if (!dock) document.documentElement.style.scrollPaddingBottom=height ? height+'px' : '';
        return {reserve:dock ? Math.max(0,Math.ceil(innerHeight-dock.getBoundingClientRect().top)) : 0,
          dock:dock ? !dock.classList.contains('collapsed') : null};
      },
      // Open or close the dock through the editor's own toggle, which the shell's Dock button replaces.
      dock({open}) {
        const dock=editor.dock?.();
        if (!dock || typeof open!=='boolean') throw Error('Invalid dock');
        if (dock.classList.contains('collapsed')===open) editor.dockToggle().click();
        return {dock:!dock.classList.contains('collapsed')};
      },
      setPatterns({byChord,swing,silent}) {
        const plain=v=>v && typeof v==='object' && !Array.isArray(v);
        if (silent!==undefined && typeof silent!=='boolean') throw Error('Invalid patterns');
        if (!plain(byChord) || !Number.isFinite(swing) || swing<0 || swing>100 ||
            !Object.entries(byChord).every(([k,v])=>k && plain(v) && Array.isArray(v.steps)))
          throw Error('Invalid patterns');
        hostPatterns.byChord=JSON.parse(JSON.stringify(byChord));
        hostPatterns.swing=swing;
        hostPatterns.enabled=true;
        // Adapters that render patterns ahead of playback (Tablature) re-render now.
        editor.setPatterns?.();
        // A silent push restores stored patterns after a load; it is not an edit.
        if (!silent) changed();
        return summary();
      },
      setMeter({meter,lengths}) {
        if (!Array.isArray(meter) || meter.length!==2 || !meter.every(n=>Number.isInteger(n) && n>0) ||
            (lengths!==null && !(Array.isArray(lengths) && lengths.every(l=>l && typeof l.id==='string' && Number.isInteger(l.beats*2) && l.beats>0))))
          throw Error('Invalid meter');
        // Adapters without meter support yet keep their own lengths.
        hostMeter=[meter[0],meter[1]];
        editor.setMeter?.(meter,lengths);
        changed();
        return summary();
      },
      setLoop({loop}) {
        if (typeof loop!=='boolean') throw Error('Invalid loop');
        hostLoop.on=loop;
        return summary();
      },
      setClick({click,count}) {
        if (typeof click!=='boolean' || typeof count!=='boolean') throw Error('Invalid click');
        // The click routes through the host bus, so a stop or navigation silences it.
        clicker ||= Harmonia.click.create({position:editor.position,audio:editor.audio,meter:()=>hostMeter,
          onBeat:(bar,beat)=>send({type:'beat',value:{bar,beat}}),output:ctx=>hostAudio.output(ctx)});
        clicker.setEnabled(click);
        clicker.setCounting(count);
        return summary();
      },
      auditionChord({id}) {
        if (typeof id!=='string' || !id) throw Error('Invalid chord id');
        editor.audition(id);
        return summary();
      },
      importHarmony({text}) {
        if (typeof text!=='string' || text.length>8388608) throw Error('Invalid import');
        editor.load(text);
        editor.receiveFingerings?.(Harmonia.fingering.collect(JSON.parse(text)));
        changed();
        return summary();
      }
    };
    if (editor.parse) Object.assign(operations,{
      preview({transaction,text}) {
        if (hostAudio.active || accepted || dirty || typeof text!=='string' || text.length>8388608 ||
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
    const dockToggle=editor.dockToggle?.();
    if (dockToggle) dockToggle.style.display='none';
    // The dock accordions open and shut; tell the shell so the drawer follows it.
    if (editor.dock?.() && window.ResizeObserver) new ResizeObserver(()=>send({type:'layout'})).observe(editor.dock());
    // Editors size their drawings on a window resize only; the drawer and dock change a drawing's box without one.
    if (window.ResizeObserver) {
      let queued=false;
      const redraw=new ResizeObserver(()=>{
        if (queued) return;
        queued=true;
        requestAnimationFrame(()=>{queued=false;window.dispatchEvent(new Event('resize'))});
      });
      for (const canvas of document.querySelectorAll('canvas')) redraw.observe(canvas);
    }
    // An open dialog must sit above the shell's drawer, so report when one opens or closes.
    let dialog=false, checking=false;
    const shown=el=>el.getClientRects().length>0 && getComputedStyle(el).visibility!=='hidden';
    const checkDialog=()=>{
      checking=false;
      const open=[...document.querySelectorAll('.modal-backdrop,[aria-modal="true"],dialog[open]')].some(shown);
      if (open!==dialog) send({type:'dialog',value:{open:dialog=open}});
    };
    // Closing a window empties its document; a frame requested then would run on a window that is gone.
    new MutationObserver(()=>{if(!checking && window.document){checking=true;requestAnimationFrame(checkDialog)}})
      .observe(document.body,{subtree:true,childList:true,attributes:true,attributeFilter:['class','style','hidden','open']});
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
            Object.keys(payload).filter(k=>!(m.op==='setPatterns' && k==='silent')).sort().join()!==({preview:'text,transaction',accept:'transaction',importHarmony:'text',setPatterns:'byChord,swing',auditionChord:'id',setLoop:'loop',setMeter:'lengths,meter',setClick:'click,count',layout:'drawer',dock:'open'}[m.op]||''))
          throw Error('Invalid bridge payload');
        const value=operations[m.op](payload);
        send({type:'result',id:m.id,value});
        notify();
      } catch(e) { send({type:'error',id:m.id,error:String(e.message)}) }
    });
    send({type:'ready',value:identity});
  });
