// Classic scripts allow the same preview to run on file: and HTTP.
globalThis.Harmonia = (() => {
  const registry = new Map();
  const maxBytes = 8 * 1024 * 1024;
  function register(id, adapter) {
    if (registry.has(id)) throw Error('Duplicate application ID');
    registry.set(id, Object.freeze(adapter));
  }

  function createSession(sourceId, targetId) {
    const source = registry.get(sourceId), target = registry.get(targetId);
    let generation = 0, snapshot = null;
    function cancel() {
      generation++;
      snapshot = null;
    }
    async function load(file) {
      cancel();
      const ticket = generation;
      if (file?.size > maxBytes) throw Error('File exceeds the 8 MiB preview limit.');
      const bytes = file ? new Uint8Array(await file.arrayBuffer()).slice()
        : new TextEncoder().encode(JSON.stringify(source.reference()));
      if (ticket !== generation) return null;
      const text = new TextDecoder('utf-8', {fatal:true}).decode(bytes);
      const original = JSON.parse(text);
      Harmonia.validate(original);
      const left = source.read(original);
      const right = target.interpret(text);
      const report = Harmonia.compare(left, right);
      snapshot = bytes;
      return {left, right, report};
    }
    return {source, target, load, cancel, originalBytes: () => snapshot?.slice()};
  }
  return {register, createSession};
})();
