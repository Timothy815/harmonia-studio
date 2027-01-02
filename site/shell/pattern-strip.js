/* Workspace pattern strip: chord cards plus a pattern editor for the selected chord, shared by every editor. */
(function () {
  const H = (globalThis.Harmonia ||= {});
  const clone = o => JSON.parse(JSON.stringify(o));
  const LABEL = {D: '↓', U: '↑', B: 'B', H: 'H', '1': '1', '2': '2', '3': '3', '4': '4', T: 'Top', N: 'Next ↑', X: '×', '-': '—', '.': '·'};
  const PAINT = [['D', '↓ Down'], ['U', '↑ Up'], ['B', 'B Bass'], ['H', 'H High'], ['1', '1'], ['2', '2'], ['3', '3'], ['4', '4'],
    ['T', 'Top'], ['N', 'Next ↑'], ['X', '× Mute'], ['-', '— Hold'], ['.', '· Rest']];
  const METERS = [['4/4', '4/4'], ['3/4', '3/4']];
  const SUBDIV = [['4', 'Quarter'], ['8', '8th'], ['16', '16th'], ['3', 'Triplet']];
  const BARS = [[0.5, '½'], [1, '1'], [2, '2'], [4, '4']];
  const ACCENT = ['soft', 'normal', 'accent'];

  function mount(root, {store, call, getMeter = () => store.meter, onMeter, onLength, metronome = {click: false, count: false}, onMetronome, onDock}) {
    const doc = root.ownerDocument;
    const el = (tag, attrs, ...kids) => {
      const n = doc.createElement(tag);
      for (const k in attrs || {}) {
        if (k === 'class') n.className = attrs[k]; else n.setAttribute(k, attrs[k]);
      }
      kids.forEach(x => n.append(x));
      return n;
    };
    const button = (text, cls, title) => {
      const b = el('button', {type: 'button', class: cls || ''}, text);
      if (title) { b.title = title; b.setAttribute('aria-label', title); }
      return b;
    };
    let chords = [], selected = null, paint = 'D', collapsed = false, note = '', dragging = false, viaPointer = false;

    root.classList.add('pstrip');
    root.replaceChildren();
    const toggle = button('Collapse', 'ptoggle');
    toggle.setAttribute('aria-expanded', 'true');
    // Stands in for the editor's own dock toggle, beside the drawer's; hidden for editors without a dock.
    const dockBtn = button('Dock', 'pdock', 'Show or hide the editor dock');
    dockBtn.hidden = true;
    dockBtn.onclick = () => onDock?.(dockBtn.getAttribute('aria-expanded') !== 'true');
    const swing = el('input', {type: 'range', min: '0', max: '100', step: '1', value: String(store.swing), 'aria-label': 'Swing'});
    const swingValue = el('span', {class: 'pswingv'}, String(store.swing));
    // Click and Count follow the editor's transport and the piece's meter; both start off.
    const clickBtn = button('Click', 'chip', 'Click'), countBtn = button('Count', 'chip', 'Count beats');
    const counter = el('span', {class: 'pcount', 'aria-live': 'off'});
    const head = el('div', {class: 'phead'}, el('strong', {}, 'Patterns'), toggle, dockBtn, clickBtn, countBtn, counter,
      el('label', {class: 'pswing'}, 'Swing ', swing, ' ', swingValue));
    const cards = el('div', {class: 'pcards', role: 'list'});
    const editor = el('div', {class: 'peditor'});
    const body = el('div', {class: 'pbody'}, cards, editor);
    root.append(head, body);

    toggle.onclick = () => {
      collapsed = !collapsed;
      body.hidden = collapsed;
      toggle.textContent = collapsed ? 'Expand' : 'Collapse';
      toggle.setAttribute('aria-expanded', String(!collapsed));
    };
    const met = {click: !!metronome.click, count: !!metronome.count};
    function renderMetronome() {
      clickBtn.setAttribute('aria-pressed', String(met.click));
      countBtn.setAttribute('aria-pressed', String(met.count));
      counter.hidden = !met.count;
      const n = getMeter()[0];
      if (counter.children.length !== n) counter.replaceChildren(...Array.from({length: n}, (_, i) => el('span', {}, String(i + 1))));
    }
    const flip = key => { met[key] = !met[key]; renderMetronome(); if (key === 'count' && !met.count) beat(0); onMetronome?.({...met}); };
    clickBtn.onclick = () => flip('click');
    countBtn.onclick = () => flip('count');
    // beat 0 clears the highlight.
    function beat(n) { [...counter.children].forEach((s, i) => s.classList.toggle('on', i + 1 === n)); }
    renderMetronome();
    swing.oninput = () => {
      store.swing = swing.value;
      swingValue.textContent = String(store.swing);
    };

    const entry = () => selected && store.entry(selected);
    const nameOf = e => e.asPlayed ? 'As played' : (e.pattern.name || 'Custom') + (e.pattern.cut ? ' (cut)' : '');
    const options = () => {
      const groups = [];
      H.patterns.presetsFor(getMeter()).forEach(p => {
        let g = groups.find(x => x.name === p.group);
        if (!g) groups.push(g = {name: p.group, items: []});
        g.items.push({id: p.id, name: p.name, pattern: p.pattern});
      });
      const mine = store.library().map(p => ({id: p.id, name: p.name, pattern: p.pattern}));
      if (mine.length) groups.push({name: 'My presets', items: mine});
      return groups;
    };
    const custom = id => store.library().some(p => p.id === id);

    // Painting a step or accent locks the chord; presets and grid changes keep the existing lock.
    // An as-played chord keeps its recorded notes; the strip does not convert it.
    function edit(mutate, lock) {
      const e = entry();
      if (!e || e.asPlayed) return;
      const p = clone(e.pattern);
      mutate(p);
      p.presetId = null; p.name = 'Custom';
      store.setPattern(selected, p, {lock: lock || (!e.asPlayed && e.locked)});
      render();
    }
    function choose(pattern) {
      const e = entry();
      if (!e || e.asPlayed || !pattern) return;
      store.setPattern(selected, pattern, {lock: !e.asPlayed && e.locked});
      render();
    }
    function resize(change) {
      const e = entry();
      if (!e || e.asPlayed) return;
      const p = H.patterns.resize(e.pattern, change);
      if (p.presetId === null) p.name = 'Custom';
      // A coarser grid keeps only the strikes that land on it; say how many went.
      if (change.subdiv) {
        const struck = steps => steps.filter(a => a !== '-').length;
        const dropped = struck(e.pattern.steps) - struck(p.steps);
        note = dropped > 0 ? dropped + (dropped === 1 ? ' step' : ' steps') + ' between the new grid\'s steps dropped' : '';
      }
      store.setPattern(selected, p, {lock: !e.asPlayed && e.locked});
      render();
    }

    function renderCards() {
      cards.replaceChildren(...chords.map((c, i) => {
        const e = store.entry(c.id);
        const lock = button(e && e.locked ? 'Locked' : 'Lock', 'plock');
        lock.setAttribute('aria-pressed', String(!!(e && e.locked)));
        lock.title = 'Protect this chord from Apply All';
        lock.onclick = ev => { ev.stopPropagation(); store.toggleLock(c.id); render(); };
        if (e && e.asPlayed) { lock.disabled = true; lock.title = 'As played chords keep their recorded notes'; }
        const pick = el('button', {type: 'button', class: 'ppick'},
          el('b', {}, c.symbol || 'Chord ' + (i + 1)), el('small', {}, e ? nameOf(e) : ''));
        pick.onclick = () => select(c.id);
        const card = el('div', {class: 'pcard', role: 'listitem'}, pick, lock);
        card.dataset.id = c.id;
        card.classList.toggle('sel', c.id === selected);
        pick.setAttribute('aria-pressed', String(c.id === selected));
        return card;
      }));
    }

    function renderEditor() {
      const e = entry();
      editor.replaceChildren();
      if (!e) { editor.append(el('p', {class: 'pempty'}, 'Select a chord to edit its pattern.')); return; }
      const idx = chords.findIndex(c => c.id === selected);
      const groups = options();
      const flat = groups.flatMap(g => g.items);
      const sel = el('select', {'aria-label': 'Pattern'});
      if (!flat.some(x => x.id === e.pattern.presetId))
        sel.append(el('option', {value: ''}, nameOf(e)));
      groups.forEach(g => sel.append(el('optgroup', {label: g.name}, ...g.items.map(x => el('option', {value: x.id}, x.name)))));
      sel.value = flat.some(x => x.id === e.pattern.presetId) ? e.pattern.presetId : '';
      sel.onchange = () => { const f = flat.find(x => x.id === sel.value); if (f) choose(clone(f.pattern)); };
      const step = d => {
        const at = flat.findIndex(x => x.id === e.pattern.presetId);
        const f = flat[(at + d + flat.length) % flat.length];
        choose(clone(f.pattern));
      };
      // The black triangle glyphs render as emoji on some platforms, so draw them as SVG.
      const arrow = (title, d) => {
        const b = button('', 'parrow', title);
        const NS = 'http://www.w3.org/2000/svg';
        const svg = doc.createElementNS(NS, 'svg');
        svg.setAttribute('viewBox', '0 0 10 10'); svg.setAttribute('width', '10'); svg.setAttribute('height', '10');
        svg.setAttribute('aria-hidden', 'true');
        const path = doc.createElementNS(NS, 'path');
        path.setAttribute('d', d); path.setAttribute('fill', 'currentColor');
        svg.append(path); b.append(svg);
        return b;
      };
      const prev = arrow('Previous pattern', 'M8 1 L8 9 L2 5 Z'), next = arrow('Next pattern', 'M2 1 L2 9 L8 5 Z');
      prev.onclick = () => step(-1);
      next.onclick = () => step(1);
      const save = button('+ Save as…');
      save.onclick = () => {
        const name = (doc.defaultView.prompt('Preset name') || '').trim();
        if (!name) return;
        const id = store.savePreset(name, e.pattern);
        const f = store.library().find(x => x.id === id);
        choose(clone(f.pattern));
      };
      const row1 = el('div', {class: 'prow'}, el('b', {}, 'Chord ' + (idx + 1) + (chords[idx]?.symbol ? ' · ' + chords[idx].symbol : '')),
        prev, sel, next, save);
      if (custom(e.pattern.presetId)) {
        const rename = button('Rename'), del = button('Delete');
        rename.onclick = () => {
          const name = (doc.defaultView.prompt('Preset name', e.pattern.name) || '').trim();
          if (!name) return;
          store.renamePreset(e.pattern.presetId, name);
          const f = store.library().find(x => x.id === e.pattern.presetId);
          choose(clone(f.pattern));
        };
        del.onclick = () => { store.deletePreset(e.pattern.presetId); render(); };
        row1.append(rename, del);
      }
      const chip = (list, cur, fn, label) => list.map(([v, t]) => {
        const b = button(t, 'chip');
        b.setAttribute('aria-pressed', String(String(cur) === String(v)));
        b.title = label + ' ' + t;
        b.onclick = () => fn(v);
        return b;
      });
      if (onMeter) row1.append(...chip(METERS, getMeter().join('/'), v => onMeter(v.split('/').map(Number)), 'Time signature'));
      row1.append(...chip(SUBDIV, e.pattern.subdiv, v => resize({subdiv: v}), 'Subdivision'),
        ...(onLength
          // The chord's own length; its pattern repeats or stops to fill it and keeps its name.
          ? chip(BARS, (chords[idx]?.durationTicks || 0) / (H.patterns.PPQ * H.patterns.beatsPerBar(getMeter())),
            v => onLength(selected, Number(v)), 'Length in bars')
          : chip(BARS, e.pattern.bars, v => resize({bars: Number(v)}), 'Length in bars')));
      const copy = button('Copy'), paste = button('Paste'), all = button('Apply All'), play = button('Play chord');
      copy.onclick = () => store.copy(selected);
      paste.onclick = () => { if (!entry()?.asPlayed) { store.paste(selected); render(); } };
      all.onclick = () => {
        if (entry()?.asPlayed) return;
        const r = store.applyAll(selected);
        note = 'Applied to ' + r.applied + ' chords · ' + r.kept + ' locked chords kept';
        render();
      };
      play.onclick = () => { Promise.resolve(call('auditionChord', {id: selected})).catch(() => {}); };
      row1.append(copy, paste, all, play);

      const row2 = el('div', {class: 'prow'}, el('span', {}, 'Paint'), ...PAINT.map(([v, t]) => {
        const b = button(t, 'chip');
        b.setAttribute('aria-pressed', String(paint === v));
        b.dataset.paint = v;
        b.onclick = () => { paint = v; row2.querySelectorAll('[data-paint]').forEach(x => x.setAttribute('aria-pressed', String(x.dataset.paint === paint))); };
        return b;
      }));
      const grid = el('div', {class: 'pgrid'}), acc = el('div', {class: 'pgrid pacc'});
      const n = e.pattern.steps.length;
      grid.style.gridTemplateColumns = acc.style.gridTemplateColumns = 'repeat(' + Math.min(n, 16) + ',1fr)';
      const apply = i => edit(p => { p.steps[i] = paint; }, true);
      e.pattern.steps.forEach((a, i) => {
        const b = button(LABEL[a] || a, 'pstep');
        b.dataset.step = String(i);
        b.dataset.action = a;
        b.title = 'Step ' + (i + 1) + ' ' + a;
        b.onpointerdown = () => { if (e.asPlayed) return; dragging = viaPointer = true; apply(i); };
        b.onpointerenter = ev => { if (dragging && ev.buttons === 1) apply(i); };
        b.onclick = () => { if (!viaPointer) apply(i); };
        grid.append(b);
        const c = button(ACCENT[e.pattern.accents[i]] || 'normal', 'pacc-cell');
        c.dataset.accent = String(e.pattern.accents[i]);
        c.title = 'Accent ' + (i + 1);
        c.onclick = () => edit(p => { p.accents[i] = (p.accents[i] + 2) % 3; }, true);
        acc.append(c);
      });
      editor.append(row1, row2, grid, acc, el('p', {class: 'pnote', role: 'status'}, note));
      if (e.asPlayed) {
        editor.querySelectorAll('button, select').forEach(x => { if (x !== play) x.disabled = true; });
        row1.insertBefore(el('span', {class: 'pasplayed'}, 'As played'), row1.children[1]);
      }
    }

    function render() { renderCards(); renderEditor(); }
    doc.addEventListener('pointerup', () => { dragging = false; setTimeout(() => { viaPointer = false; }, 0); });

    function select(id) {
      if (!chords.some(c => c.id === id)) return;
      selected = id;
      note = '';
      render();
    }
    let sig = '';
    function refresh(list) {
      const next = JSON.stringify([list.map(c => [c.id, c.symbol, c.durationTicks]), store.swing, getMeter(), store.library(),
        list.map(c => store.entry(c.id))]);
      if (next === sig && chords.length === list.length) return;
      sig = next;
      chords = list.slice();
      if (!chords.some(c => c.id === selected)) selected = chords[0]?.id ?? null;
      swing.value = String(store.swing);
      swingValue.textContent = String(store.swing);
      renderMetronome();
      render();
    }
    render();
    // null hides the Dock button; true or false shows whether the editor's dock is open.
    function dock(open) {
      dockBtn.hidden = open == null;
      if (open != null) dockBtn.setAttribute('aria-expanded', String(!!open));
    }
    return {refresh, select, beat, dock, get selected() { return selected; }};
  }

  H.patternStrip = {mount};
})();
