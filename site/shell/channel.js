(() => {
  const protocol='harmonia/1';
  const script=document.currentScript || document.querySelector('script[src*="shell/channel.js"]');
  const version=new URL(script.src).search;
  function connect(app,container,onStatus,onIntent,onBeat,onLayout) {
    const tool=Harmonia.registry.get(app);
    if (!tool?.runtime || location.origin==='null') throw Error('Unsupported host');
    const frame=document.createElement('iframe'), instance=crypto.randomUUID();
    const origin=location.origin, requests=new Map();
    frame.title=tool.name;
    frame.src=tool.runtime+version+'#'+instance;
    frame.hidden=true;
    let nextId=0, disposed=false, readyResolve, readyReject;
    const ready=new Promise((resolve,reject)=>{readyResolve=resolve;readyReject=reject});
    const timer=setTimeout(()=>readyReject(Error('Editor startup timed out. Run Start Workspace.command.')),20000);
    const channel={app,frame,instance,ready,call,dispose};
    function validStatus(s) {
      return typeof s?.title==='string' && typeof s.dirty==='boolean' &&
        typeof s.playing==='boolean' && Number.isSafeInteger(s.revision);
    }
    function receive(event) {
      const m=event.data;
      if (event.source!==frame.contentWindow || event.origin!==origin || m?.instance!==instance ||
          m.protocol!==protocol || m.app!==app) return;
      if (m.type==='ready' && !channel.identity && validStatus(m.value) &&
          m.value.version===tool.version && Array.isArray(m.value.capabilities)) {
        clearTimeout(timer);
        channel.identity=m.value;
        channel.status=m.value;
        readyResolve(channel);
      } else if (m.type==='status' && validStatus(m.value)) {
        channel.status=m.value;
        onStatus(channel);
      } else if(m.type==='harmonicIntent' && channel.identity) {
        onIntent?.(channel,m.value);
      } else if(m.type==='beat' && channel.identity && Number.isInteger(m.value?.bar) && Number.isInteger(m.value?.beat)) {
        onBeat?.(channel,m.value);
      } else if(m.type==='layout' && channel.identity) {
        onLayout?.(channel);
      } else if(m.type==='dialog' && channel.identity && typeof m.value?.open==='boolean') {
        // An editor dialog lifts the frame above the shell's drawer until it closes.
        frame.classList.toggle('dialog',m.value.open);
      } else if (requests.has(m.id) && ['result','error'].includes(m.type)) {
        const request=requests.get(m.id);
        requests.delete(m.id);
        clearTimeout(request.timeout);
        if(m.type==='error') request.reject(Error(String(m.error)));
        else request.resolve(m.value);
      }
    }
    async function call(op,payload={}) {
      await ready;
      if(disposed || !channel.identity.capabilities.includes(op)) throw Error('Unavailable editor operation '+op);
      return new Promise((resolve,reject)=>{
        const id=++nextId;
        const timeout=setTimeout(()=>{
          requests.delete(id);
          reject(Error(app+' did not confirm '+op));
        },20000);
        requests.set(id,{resolve,reject,timeout});
        frame.contentWindow.postMessage({protocol,instance,app,id,type:'request',op,payload},origin);
      });
    }
    function dispose() {
      disposed=true;
      clearTimeout(timer);
      window.removeEventListener('message',receive);
      for(const r of requests.values()) {
        clearTimeout(r.timeout);
        r.reject(Error('Closed staging workspace'));
      }
      requests.clear();
      frame.remove();
    }
    window.addEventListener('message',receive);
    container.append(frame);
    return channel;
  }
  Harmonia.connect=connect;
})();
