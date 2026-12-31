import {createRequire} from 'node:module';
import {runtime} from '../scripts/runtime.mjs';
import assert from 'node:assert/strict';

export const {JSDOM}=createRequire(import.meta.url)(process.env.HARMONIA_JSDOM || 'jsdom');
export async function host(app, options={}) {
  const messages=[], errors=[];
  const origin='http://127.0.0.1:8732';
  const parent=options.parent || {Harmonia:options.shell,postMessage(message,target){
    assert.equal(target,origin);
    messages.push(structuredClone(message));
  }};
  const dom=new JSDOM(runtime(app),{url:options.url||origin+'/editors/'+app+'.html#instance',pretendToBeVisual:true,
    runScripts:'dangerously',beforeParse(w) {
      w.parent=parent;
      w.addEventListener('error',e=>errors.push(e.error));
      Object.assign(w,{TextEncoder,TextDecoder,structuredClone,confirm:()=>true,alert:()=>{}});
      w.HTMLCanvasElement.prototype.getContext=function(){
        const gradient={addColorStop(){}};
        return new Proxy({canvas:this,measureText:()=>({width:50}),createLinearGradient:()=>gradient,
          createRadialGradient:()=>gradient,fillText:(...args)=>options.drawText?.(this.id,...args)},
        {get:(t,k)=>t[k]??(()=>{})});
      };
      if(options.AudioContext) w.AudioContext=options.AudioContext;
      w.ResizeObserver=class {observe(){} disconnect(){}};
      w.matchMedia=()=>({matches:false,addEventListener(){}});
    }});
  const w=dom.window;
  await new Promise(resolve=>w.addEventListener('load',resolve));
  let seq=0;
  function dispatch(op,payload={},overrides={}) {
    const id=++seq;
    const data={app,id,protocol:'harmonia/1',instance:'instance',type:'request',op,payload};
    w.dispatchEvent(new w.MessageEvent('message',{origin,source:parent,data,...overrides}));
    return messages.find(m=>m.id===id);
  }
  function call(op,payload) {
    const message=dispatch(op,payload);
    if (message?.type!=='result') throw Error(message?.error||'Request ignored: '+op);
    return message.value;
  }
  return {w,errors,messages,call,dispatch,close:()=>w.close(),click:selector=>{
    const node=w.document.querySelector(selector);
    assert.ok(node,selector);
    node.click();
    if(errors.length) throw errors[0];
  }};
}
