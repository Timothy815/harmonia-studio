(() => {
  // Only entries with a runtime can create a bridge.
  const tools = [
    ['notation','Compose','Notation','Notation Composer Studio','2.0.0'],
    ['tonnetz','Harmony','Tonnetz','Tonnetz Composer Studio','3.0.1','./editors/tonnetz.html'],
    ['cube','Harmony','Cube Dance','Cube Dance Composer Studio','1.2.1','./editors/cube.html'],
    ['fifths','Harmony','Circle of Fifths','Circle of Fifths Studio','5.1.3','./editors/fifths.html'],
    ['tab','Compose','Tablature','Tablature Studio','3.3.0','./editors/tab.html'],
    ['euclidean','Rhythm','Euclidean Rhythm','Euclidean Rhythm Studio','2.0.1'],
    ['forge','Sound','Signal Forge','Signal Forge Modular Studio','1.4.1'],
    ['intervals','Explore','Circle of Intervals','Circle of Intervals Studio','1.2.1']
  ].map(([id,group,label,name,version,runtime])=>Object.freeze({id,group,label,name,version,runtime}));
  Harmonia.registry=Object.freeze({
    tools:Object.freeze(tools),
    groups:Object.freeze([...new Set(tools.map(t=>t.group))]),
    get:id=>tools.find(t=>t.id===id)
  });

  // Session metadata only. Musical values live in each native editor.
  Harmonia.createProject=(uuid=()=>crypto.randomUUID(),recovery=null)=>{
    const created=new Date().toISOString();
    const records=new Map(), last=new Map();
    let project=Object.freeze({id:recovery?.projectId??uuid(),title:recovery?.title??'Untitled project',
      format:'session/1',created,modified:created,revision:0});
    let view=null;
    function commit(fields={}) {
      project=Object.freeze({...project,...fields,revision:project.revision+1,modified:new Date().toISOString()});
    }
    function register(app,origin=null) {
      if(!Harmonia.registry.get(app)?.runtime) throw Error('Unavailable editor');
      if(origin && (typeof origin.transaction!=='string' || !origin.transaction ||
          [...records.values()].some(d=>d.origin?.transaction===origin.transaction) || (origin.documentId!==undefined &&
          (!records.has(origin.documentId) || !Number.isSafeInteger(origin.revision) ||
           origin.revision<0 || origin.revision>records.get(origin.documentId).revision)))) throw Error('Invalid source revision');
      const id=uuid();
      if(!id || id===project.id || records.has(id)) throw Error('Duplicate document');
      records.set(id,Object.freeze({id,app,kind:'native',revision:0,dirty:false,title:'',
        origin:origin?Object.freeze({...origin,relationship:'independent'}):null}));
      commit();
      return id;
    }
    function observe(id,expected,{revision,title,dirty}) {
      const doc=records.get(id);
      if(!doc || expected!==doc.revision || !Number.isSafeInteger(revision) || revision<expected ||
         typeof title!=='string' || typeof dirty!=='boolean') throw Error('Invalid or stale document update');
      if(doc.revision===revision && doc.title===title && doc.dirty===dirty) return;
      records.set(id,Object.freeze({...doc,revision,title,dirty}));
      commit();
    }
    function select(editor,documentId=null,sharedDocument=null) {
      const tool=Harmonia.registry.get(editor);
      const group=editor==='preview'?'Harmony':tool?.group;
      if(!group || (tool?.runtime ? (sharedDocument ? sharedDocument.id!==documentId ||
          sharedDocument.projectId!==project.id : records.get(documentId)?.app!==editor) : documentId!==null))
        throw Error('Invalid workspace selection');
      view=Object.freeze({group,editor,documentId});
      last.set(group,view);
    }
    return Object.freeze({
      register,observe,select,
      get identity(){return project},get view(){return view},
      documents:()=>[...records.values()],read:id=>records.get(id),
      resume:group=>last.get(group)?.editor || (tools.find(t=>t.group===group && t.runtime) || tools.find(t=>t.group===group))?.id,
      rename(title){
        const name=title.trim();
        if(name && name!==project.title) commit({title:name});
      }
    });
  };
})();
