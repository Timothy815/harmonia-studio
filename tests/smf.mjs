import assert from 'node:assert/strict';
// Small SMF reader: returns sorted [startBeat, durBeat, midi, velocity] for every note.
export function readMidi(bytes) {
  const u16=o=>bytes[o]<<8|bytes[o+1], u32=o=>(bytes[o]*16777216)+(bytes[o+1]<<16|bytes[o+2]<<8|bytes[o+3]);
  assert.equal(String.fromCharCode(...bytes.slice(0,4)),'MThd');
  const ppq=u16(12), tracks=u16(10), notes=[];
  let p=14;
  for(let t=0;t<tracks;t++) {
    assert.equal(String.fromCharCode(...bytes.slice(p,p+4)),'MTrk');
    const end=p+8+u32(p+4); p+=8;
    let tick=0, running=0;
    const open=new Map();
    const vlq=()=>{let v=0,b;do{b=bytes[p++];v=v*128+(b&127)}while(b&128);return v};
    while(p<end) {
      tick+=vlq();
      let st=bytes[p];
      if(st===0xFF) {p+=2;const n=vlq();p+=n;continue}
      if(st===0xF0||st===0xF7) {p++;const n=vlq();p+=n;continue}
      if(st&128) {running=st;p++} else st=running;
      const kind=st&0xF0, ch=st&15;
      const a=bytes[p++], b=kind===0xC0||kind===0xD0?0:bytes[p++];
      if(kind===0x90&&b>0) {const k=ch+':'+a;(open.get(k)||open.set(k,[]).get(k)).push([tick,b])}
      else if(kind===0x80||(kind===0x90&&b===0)) {
        const q=open.get(ch+':'+a);
        if(q&&q.length) {const [s,v]=q.shift();notes.push([s/ppq,(tick-s)/ppq,a,v])}
      }
    }
    p=end;
  }
  return notes.sort((x,y)=>x[0]-y[0]||x[2]-y[2]||x[1]-y[1]||x[3]-y[3]);
}
