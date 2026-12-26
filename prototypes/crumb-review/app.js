'use strict'
// Crumb review page. It draws the graph in data.js with the evidence and the review record.
// It inserts all data as text, never as markup.
;(() => {
  const B = window.CRUMB_REVIEW
  const Crumb = window.Crumb
  const el = (id) => document.getElementById(id)
  if (!B || !Crumb) {
    el('stage').textContent = B
      ? 'crumb.js is missing. Keep the crumb-language folder beside this folder.'
      : 'data.js is missing. Run ./build.sh with the path of a Milknado clone.'
    return
  }

  // data.js keeps three things apart: the graph that a reader took from the code, the reasons
  // that a person wrote, and what belongs to this review. The language binds the reasons to
  // the graph. This page adds the evidence and the review record.
  const G = B.graph
  const model = Crumb.bind(G, Crumb.parse(B.reasons))
  if (model.errors.length) {
    el('stage').textContent = 'The reasons do not match the code. ' + model.errors.join(' ')
    return
  }
  const Q = Crumb.query(G, model)
  // The text of one line after the change, when the diff shows that line.
  function lineText(path, number) {
    for (const hunk of B.evidence.hunks[path] || []) {
      let n = hunk.n
      for (const [mark, text] of hunk.lines) {
        if (mark === '-') continue
        if (n === number) return text.trim()
        n += 1
      }
    }
    return ''
  }
  for (const node of G.nodes) node.purpose = model.purposes[node.name] || node.doc
  for (const file of G.files) file.hunks = B.evidence.hunks[file.path] || []
  for (const def of G.defs) def.threads = model.onThread[def.id] || []
  const stepOf = (item, mark) =>
    model.threads.find((t) => t.id === item.thread).steps.find((s) => s.id === mark.step)
  const D = {
    meta: { ...G.source, totals: G.totals, ...B.review },
    nodes: G.nodes,
    links: G.links,
    files: G.files,
    defs: G.defs,
    surface: G.surface,
    rest: G.rest,
    notes: G.notes,
    terms: model.terms,
    threads: model.threads,
    cases: model.cases.map((item) => ({
      ...item,
      risk: B.review.risks[item.id] || '',
      marks: item.marks.map((mark) =>
        mark.kind === 'at' ? { ...mark, text: lineText(stepOf(item, mark).path, mark.at) } : mark,
      ),
    })),
  }

  // ---------------------------------------------------------------- helpers
  function h(tag, props, ...kids) {
    const node = document.createElement(tag)
    for (const [key, value] of Object.entries(props || {})) {
      if (value == null || value === false) continue
      if (key === 'class') node.className = value
      else if (key.startsWith('on')) node.addEventListener(key.slice(2), value)
      else node.setAttribute(key, value === true ? '' : value)
    }
    for (const kid of kids.flat(Infinity)) if (kid != null && kid !== false) node.append(kid)
    return node
  }
  const SVG = 'http://www.w3.org/2000/svg'
  function s(tag, attrs, ...kids) {
    const node = document.createElementNS(SVG, tag)
    for (const [key, value] of Object.entries(attrs || {})) {
      if (value != null) node.setAttribute(key, value)
    }
    for (const kid of kids) if (kid != null) node.append(kid)
    return node
  }
  const group = (items, key) => {
    const out = new Map()
    for (const item of items) {
      const k = key(item)
      if (!out.has(k)) out.set(k, [])
      out.get(k).push(item)
    }
    return out
  }
  const sum = (items, f) => items.reduce((n, item) => n + f(item), 0)
  const count = (n, one, many) => `${n} ${n === 1 ? one : many || one + 's'}`
  const base = (path) => path.slice(path.lastIndexOf('/') + 1)

  // ---------------------------------------------------------------- indexes
  const defs = D.defs
  const byId = new Map(defs.map((d) => [d.id, d]))
  const src = defs.filter((d) => !d.test)
  const fileBy = new Map(D.files.map((f) => [f.path, f]))
  const fileByOld = new Map(D.files.map((f) => [f.old || f.path, f]))
  const nodeBy = new Map(D.nodes.map((n) => [n.name, n]))
  const defsOfFile = group(defs, (d) => d.path)
  const threadBy = new Map(D.threads.map((t) => [t.id, t]))
  const caseBy = new Map(D.cases.map((c) => [c.id, c]))
  // The language owns the vocabulary and the questions about the graph.
  const { MINOR, COVER, CHANGE } = Crumb
  const { stepDefs, cover, depth } = Q
  const lines = (d) => d.added + d.removed
  const covered = group(src, cover)
  const unexplained = (covered.get('none') || []).sort((a, b) => lines(b) - lines(a))
  const leaks = Q.pastCrust
  const models = src.filter((d) => d.model && !MINOR.has(d.change))
  const bodyOnly = src
    .filter((d) => d.change === 'body' && !d.public)
    .sort((a, b) => lines(b) - lines(a))
  const isTest = (d) => d.test && d.qual.slice(d.qual.lastIndexOf('.') + 1).startsWith('test_')
  const tests = defs.filter(isTest)
  const srcFiles = D.files.filter((f) => !f.test)
  const totalLines = sum(srcFiles, (f) => f.added + f.removed)
  function badge(change, edited) {
    const [mark, word] = CHANGE[change] || ['', change]
    const text = change === 'moved' && edited ? `moved, ${edited} changed` : word
    return h('span', { class: `badge c-${change}` }, h('b', {}, mark), text)
  }
  const mk = (change) =>
    h(
      'b',
      { class: `mk c-${change}`, title: (CHANGE[change] || ['', change])[1] },
      (CHANGE[change] || ['?'])[0],
    )
  function bar(added, removed, max, width = 90) {
    const scale = width / Math.max(1, max)
    return h(
      'span',
      { class: 'bar', title: `+${added} −${removed}` },
      h('i', { style: `width:${Math.max(added ? 2 : 0, added * scale)}px` }),
      h('i', { style: `width:${Math.max(removed ? 2 : 0, removed * scale)}px` }),
    )
  }
  const delta = (added, removed) => [
    h('span', { class: 'plus' }, `+${added}`),
    ' ',
    h('span', { class: 'minus' }, `−${removed}`),
  ]
  function stateChip(end) {
    if (end === '?') return h('span', { class: 'state s-unknown' }, 'not traced')
    return h('span', { class: `state s-${end}` }, end)
  }
  function url(path, rev, from, to) {
    const file = fileBy.get(path) || fileByOld.get(path)
    const full =
      file && rev === D.meta.head
        ? file.full
        : path.startsWith('tests/')
          ? path
          : D.meta.strip + path
    return (
      `${D.meta.url}/blob/${rev}/${full}` +
      (from ? `#L${from}${to && to !== from ? `-L${to}` : ''}` : '')
    )
  }
  const out = (href, text) => h('a', { href, target: '_blank', rel: 'noopener' }, text)

  // ---------------------------------------------------------------- state
  const S = {
    view: 'map',
    node: null,
    thread: null,
    case: null,
    sel: null,
    q: '',
    open: new Set(['threads', 'crusts', 'slices']),
    all: new Set(),
  }
  const KEY = `crumb-review:${D.meta.repo}#${D.meta.number}:${D.meta.head.slice(0, 8)}`
  let marks = {}
  try {
    marks = JSON.parse(localStorage.getItem(KEY) || '{}')
  } catch {
    marks = {}
  }
  function save() {
    try {
      localStorage.setItem(KEY, JSON.stringify(marks))
    } catch {
      // The review still works for this visit when storage is not available.
    }
  }
  function setMark(key, state) {
    const note = (marks[key] || {}).note || ''
    if (!state && !note) delete marks[key]
    else marks[key] = { state: state || '', note }
    save()
    render()
  }
  function setNote(key, note) {
    const state = (marks[key] || {}).state || ''
    if (!state && !note) delete marks[key]
    else marks[key] = { state, note }
    save()
  }
  const stateOf = (key) => (marks[key] || {}).state || ''

  function readHash() {
    const p = new URLSearchParams(location.hash.slice(1))
    S.view = p.get('v') || 'map'
    S.node = p.get('n')
    S.thread = p.get('t')
    S.case = p.get('c')
    const sel = p.get('s')
    S.sel = sel ? { t: sel.slice(0, sel.indexOf(':')), id: sel.slice(sel.indexOf(':') + 1) } : null
  }
  function hashOf() {
    const p = new URLSearchParams()
    if (S.view !== 'map') p.set('v', S.view)
    if (S.view === 'slice' && S.node) p.set('n', S.node)
    if (S.view === 'thread' && S.thread) p.set('t', S.thread)
    if (S.view === 'thread' && S.case) p.set('c', S.case)
    if (S.sel) p.set('s', `${S.sel.t}:${S.sel.id}`)
    return p.toString()
  }
  function go(patch) {
    const before = `${S.view}|${S.node}|${S.thread}`
    const selBefore = S.sel && S.sel.t + S.sel.id
    Object.assign(S, patch)
    if (before !== `${S.view}|${S.node}|${S.thread}`) window.scrollTo(0, 0)
    if (selBefore !== (S.sel && S.sel.t + S.sel.id)) el('side').scrollTop = 0
    const next = hashOf()
    if (location.hash.slice(1) !== next) history.replaceState(null, '', '#' + next)
    render()
  }
  const isSel = (t, id) => !!S.sel && S.sel.t === t && S.sel.id === id
  function pickDef(id) {
    const d = byId.get(id)
    if (!d) return
    const thread = S.view === 'thread' && threadBy.get(S.thread)
    if (thread && thread.steps.some((st) => st.def === id)) go({ sel: { t: 'def', id } })
    else go({ view: 'slice', node: d.node, sel: { t: 'def', id } })
  }
  const openThread = (thread, caseId) =>
    go({
      view: 'thread',
      thread,
      case: caseId || (D.cases.find((c) => c.thread === thread) || {}).id,
      sel: null,
    })

  // ---------------------------------------------------------------- top bar
  function looked() {
    let n = 0
    for (const d of src) if (stateOf('def:' + d.id)) n += lines(d)
    for (const f of srcFiles) if (stateOf('file:' + f.path)) n += f.outside[0] + f.outside[1]
    return n
  }
  function renderTop() {
    const m = D.meta
    const done = looked()
    const questions = Object.values(marks).filter((x) => x.state === 'q').length
    el('top').replaceChildren(
      h(
        'button',
        {
          class: 'brand',
          onclick: () => go({ view: 'map', sel: null }),
          title: 'Back to the system',
        },
        (() => {
          const icon = s('svg', {
            width: 22,
            height: 22,
            viewBox: '0 0 24 24',
            'aria-hidden': 'true',
          })
          icon.append(
            s('path', {
              d: 'M4 7.5 12 3l8 4.5v9L12 21l-8-4.5z',
              fill: 'none',
              stroke: 'currentColor',
              'stroke-width': 2,
            }),
            s('circle', { cx: 12, cy: 12, r: 2.6, fill: 'currentColor' }),
          )
          return icon
        })(),
        'Crumb',
      ),
      h(
        'div',
        { class: 'pr' },
        out(`${m.url}/pull/${m.number}`, `${m.repo} #${m.number}`),
        h('strong', {}, m.title),
        h('code', { class: 'sub' }, `${m.base.slice(0, 8)} → ${m.head.slice(0, 8)}`),
      ),
      h('div', { class: 'spacer' }),
      h(
        'div',
        { class: 'meter', id: 'meter' },
        h('i', {}, h('b', { style: `width:${(100 * done) / Math.max(1, totalLines)}%` })),
        `${Math.round((100 * done) / Math.max(1, totalLines))}% of ${totalLines} changed source lines looked at` +
          (questions ? ` · ${count(questions, 'question')}` : ''),
      ),
      h('button', { class: 'btn', id: 'export-open', onclick: openExport }, 'Export review'),
    )
    document.documentElement.style.setProperty('--top', el('top').offsetHeight + 'px')
  }

  // ---------------------------------------------------------------- rail
  function section(id, title, total, body, hint) {
    const open = S.open.has(id)
    return h(
      'section',
      { class: 'sec', id: 'sec-' + id },
      h(
        'button',
        {
          class: 'sec-h',
          'aria-expanded': String(open),
          onclick: () => {
            if (open) S.open.delete(id)
            else S.open.add(id)
            render()
          },
        },
        h('span', { class: 'tw' }, open ? '▾' : '▸'),
        h('span', {}, title),
        h('span', { class: 'count' }, String(total)),
      ),
      open
        ? h('div', { class: 'sec-b' }, hint ? h('p', { class: 'hint' }, hint) : null, body())
        : null,
    )
  }
  function capped(id, items, draw, limit = 14) {
    const all = S.all.has(id) || items.length <= limit
    return [
      (all ? items : items.slice(0, limit)).map(draw),
      all
        ? null
        : h(
            'button',
            {
              class: 'more',
              onclick: () => {
                S.all.add(id)
                render()
              },
            },
            `Show all ${items.length}`,
          ),
    ]
  }
  function review(key) {
    const state = stateOf(key)
    return state
      ? h(
          'b',
          { class: 'rv', title: state === 'q' ? 'Question' : 'Looked at' },
          state === 'q' ? '?' : '✓',
        )
      : null
  }
  function defItem(d, label) {
    return h(
      'button',
      {
        class: 'it' + (isSel('def', d.id) ? ' sel' : ''),
        onclick: () => pickDef(d.id),
        title: d.id,
      },
      mk(d.change),
      h('span', { class: 'nm mono' }, label || d.qual),
      review('def:' + d.id),
      h('span', { class: 'rt' }, `${lines(d)}`),
    )
  }
  function renderRail() {
    const rail = el('rail')
    const find = h('input', {
      class: 'find',
      id: 'find',
      type: 'search',
      placeholder: 'Find a definition or a file',
      'aria-label': 'Find a definition or a file',
      value: S.q,
      oninput: (event) => {
        S.q = event.target.value
        renderRail()
        const again = el('find')
        again.focus()
        again.setSelectionRange(S.q.length, S.q.length)
      },
    })
    if (S.q.trim().length >= 2) {
      const q = S.q.trim().toLowerCase()
      const hits = defs.filter((d) => d.id.toLowerCase().includes(q))
      const fileHits = D.files.filter((f) => f.path.toLowerCase().includes(q))
      rail.replaceChildren(
        find,
        h(
          'p',
          { class: 'hint', id: 'hits' },
          `${count(fileHits.length, 'file')} and ${count(hits.length, 'changed definition')} match.`,
        ),
        h(
          'div',
          {},
          fileHits.slice(0, 60).map((f) => fileItem(f)),
          hits.slice(0, 60).map((d) => defItem(d, `${base(d.path)} · ${d.qual}`)),
        ),
      )
      return
    }
    const n = (k) => (covered.get(k) || []).length
    const need = n('thread') + n('reach') + n('test') + n('none')
    const coverBox = h(
      'div',
      { class: 'cover', id: 'cover' },
      h('b', {}, `${need} changed source definitions`),
      h(
        'div',
        { class: 'strip' },
        ['thread', 'reach', 'test', 'none'].map((k) =>
          h('span', { style: `width:${(100 * n(k)) / Math.max(1, need)}%` }),
        ),
      ),
      h(
        'div',
        { class: 'key' },
        [
          ['thread', 'var(--ink)'],
          ['reach', '#6f7f79'],
          ['test', '#aab5b0'],
          ['none', 'var(--del)'],
        ].map(([k, color]) => [
          h('i', { style: `background:${color}` }),
          h('span', {}, COVER[k]),
          h('span', { class: 'mono' }, String(n(k))),
        ]),
      ),
    )
    const changed = D.nodes.filter((x) => x.changed && x.kind !== 'tests')
    const most = Math.max(...changed.map((x) => x.added + x.removed))
    const surfaceBy = group(D.surface, (x) => x.node)
    const entryFiles = srcFiles.filter((f) => ['cli', 'mcp', 'web'].includes(f.node))
    const testFiles = D.files
      .filter((f) => f.test)
      .sort((a, b) => b.added + b.removed - (a.added + a.removed))
    rail.replaceChildren(
      find,
      coverBox,
      section(
        'threads',
        'Threads',
        D.threads.length,
        () =>
          D.threads.map((t) => [
            h(
              'button',
              {
                class: 'it' + (S.view === 'thread' && S.thread === t.id ? ' sel' : ''),
                onclick: () => openThread(t.id),
              },
              h('span', { class: 'nm' }, t.name),
              h('span', { class: 'rt' }, `${t.steps.length} steps`),
            ),
            D.cases
              .filter((c) => c.thread === t.id)
              .map((c) =>
                h(
                  'button',
                  {
                    class: 'it case' + (S.view === 'thread' && S.case === c.id ? ' sel' : ''),
                    onclick: () => openThread(t.id, c.id),
                    title: c.name,
                  },
                  h('span', { class: 'nm' }, c.name),
                  review('case:' + c.id),
                  h('span', { class: 'rt' }, (c.risk ? '! ' : '') + (c.after ? c.after.end : '')),
                ),
              ),
          ]),
        'A person wrote each thread. Crumb checked that each step, line and test is in the code.',
      ),
      section(
        'crusts',
        'Crusts and entry points',
        D.surface.length + leaks.length + entryFiles.length,
        () => [
          [...surfaceBy].map(([node, items]) => [
            h('div', { class: 'grp' }, `${node} crust`),
            items.map((item) => {
              const target = item.def || item.members[0]
              return h(
                'button',
                {
                  class: 'it' + (target && isSel('def', target) ? ' sel' : ''),
                  onclick: () => target && pickDef(target),
                  disabled: !target,
                },
                mk(item.state === 'same' ? 'body' : item.state),
                h('span', { class: 'nm mono' }, item.name),
                h(
                  'span',
                  { class: 'rt' },
                  item.state === 'same'
                    ? count(item.members.length, 'method')
                    : CHANGE[item.state][1],
                ),
              )
            }),
          ]),
          leaks.length
            ? h('div', { class: 'grp' }, 'Called across a boundary, not in a crust')
            : null,
          capped('leaks', leaks, (d) => defItem(d)),
          entryFiles.length ? h('div', { class: 'grp' }, 'Entry points') : null,
          entryFiles.map((f) => fileItem(f)),
        ],
        'What another slice can use. A crust is the public interface of a slice.',
      ),
      section('slices', 'Slices', `${changed.length} of ${D.nodes.length - 1}`, () =>
        changed
          .sort((a, b) => b.added + b.removed - (a.added + a.removed))
          .map((x) =>
            h(
              'button',
              {
                class: 'it' + (S.view === 'slice' && S.node === x.name ? ' sel' : ''),
                onclick: () => go({ view: 'slice', node: x.name, sel: null }),
              },
              h('span', { class: 'nm' }, x.name),
              h('span', { class: 'rt' }, bar(x.added, x.removed, most, 70), ` ${x.changed}`),
            ),
          ),
      ),
      section(
        'models',
        'Models',
        models.length,
        () => capped('models', models, (d) => defItem(d)),
        'Records, enums and ports that the change adds or alters.',
      ),
      section(
        'none',
        'Not explained',
        unexplained.length,
        () => capped('none', unexplained, (d) => defItem(d, `${base(d.path)} · ${d.qual}`)),
        'No thread reaches these definitions and no test names them directly.',
      ),
      section(
        'body',
        'Body only',
        bodyOnly.length,
        () => capped('body', bodyOnly, (d) => defItem(d, `${base(d.path)} · ${d.qual}`)),
        'The signature is the same and no crust exports them. The number is the changed line count.',
      ),
      section('tests', 'Tests', tests.length, () => [
        h(
          'p',
          { class: 'hint' },
          `${tests.filter((d) => d.change === 'added').length} new, ${tests.filter((d) => !['added', 'removed'].includes(d.change)).length} changed, ${tests.filter((d) => d.change === 'removed').length} removed, in ${testFiles.length} files. Crumb did not run them.`,
        ),
        capped('tests', testFiles, (f) => fileItem(f)),
      ]),
    )
  }
  function fileItem(f) {
    return h(
      'button',
      {
        class: 'it' + (isSel('file', f.path) ? ' sel' : ''),
        onclick: () => go({ view: 'slice', node: f.node, sel: { t: 'file', id: f.path } }),
        title: f.path,
      },
      h('span', { class: 'nm mono' }, f.test ? base(f.path) : f.path),
      review('file:' + f.path),
      h('span', { class: 'rt' }, `+${f.added} −${f.removed}`),
    )
  }

  // ---------------------------------------------------------------- stage: the system
  function openSection(id) {
    S.open.add(id)
    render()
    const target = el('sec-' + id)
    if (target) target.scrollIntoView({ block: 'start' })
  }
  function viewMap() {
    const real = D.nodes.filter((x) => x.kind !== 'tests')
    const changed = real
      .filter((x) => x.changed)
      .sort((a, b) => depth(b.name) - depth(a.name) || a.name.localeCompare(b.name))
    const most = Math.max(...changed.map((x) => x.added + x.removed))
    const t = D.meta.totals
    const surf = D.surface
    const sAdded = surf.filter((x) => x.state === 'added').length
    const sRemoved = surf.filter((x) => x.state === 'removed').length
    const sSig = surf.filter((x) => x.state === 'signature').length
    const newPairs = D.links.filter((l) => l.before === 0 && l.after > 0)
    const bad = D.links.filter((l) => !l.allowed && l.after > 0)
    const deepMore = sum(D.links, (l) => Math.max(0, l.deep[1] - l.deep[0]))
    const tile = (id, n, label, detail, warn) =>
      h(
        'button',
        { class: 'tile' + (warn ? ' warn' : ''), 'data-tile': id, onclick: () => openSection(id) },
        h('div', { class: 'n' }, String(n)),
        h('div', { class: 'l' }, label),
        h('div', { class: 'd' }, detail),
      )
    const srcOf = (name) => src.filter((d) => d.node === name)
    const bands = changed.map((x) => {
      const mine = srcOf(x.name)
      const by = group(mine, (d) =>
        MINOR.has(d.change)
          ? 'minor'
          : ['signature', 'body'].includes(d.change)
            ? 'changed'
            : d.change,
      )
      const size = (k) => (by.get(k) || []).length
      const names = surf.filter((item) => item.node === x.name)
      const mineLeaks = leaks.filter((d) => d.node === x.name)
      const none = unexplained.filter((d) => d.node === x.name)
      const hot = (on) => () => heat(x.name, on)
      return h(
        'button',
        {
          class: 'band',
          'data-node': x.name,
          onclick: () => go({ view: 'slice', node: x.name, sel: null }),
          onmouseenter: hot(true),
          onmouseleave: hot(false),
          onfocus: hot(true),
          onblur: hot(false),
        },
        h(
          'div',
          {},
          h('span', { class: 'nm' }, x.name),
          h('span', { class: 'kind' }, x.kind === 'slice' ? 'slice' : 'spine, no crust'),
        ),
        h(
          'div',
          { class: 'nums' },
          bar(x.added, x.removed, most, 120),
          ' ',
          delta(x.added, x.removed),
        ),
        h('div', { class: 'purpose' }, x.purpose || 'No purpose is recorded for this slice.'),
        h(
          'div',
          { class: 'facts' },
          h('span', { class: 'tag' }, `${x.changed} of ${x.files[1]} files`),
          size('added')
            ? h('span', { class: 'badge c-added' }, h('b', {}, '+'), `${size('added')} new`)
            : null,
          size('changed')
            ? h('span', { class: 'badge c-body' }, h('b', {}, '~'), `${size('changed')} changed`)
            : null,
          size('moved')
            ? h('span', { class: 'badge c-moved' }, h('b', {}, '→'), `${size('moved')} moved`)
            : null,
          size('removed')
            ? h('span', { class: 'badge c-removed' }, h('b', {}, '−'), `${size('removed')} removed`)
            : null,
          x.public
            ? h(
                'span',
                { class: 'tag pub' },
                `crust ${x.public[0]} → ${x.public[1]} names` +
                  (names.length ? `, ${names.length} touched` : ''),
              )
            : null,
          mineLeaks.length
            ? h('span', { class: 'tag warn' }, `${mineLeaks.length} called past the crust`)
            : null,
          none.length ? h('span', { class: 'tag warn' }, `${none.length} not explained`) : null,
        ),
      )
    })
    const untouched = real.filter((x) => !x.changed).map((x) => x.name)
    return [
      h('h2', {}, 'What this change does to the system'),
      h(
        'p',
        { class: 'lede' },
        `Crumb read ${D.meta.repo} before and after the change. It found ${t.src[0]} source files (+${t.src[1]} −${t.src[2]}) and ${t.tests[0]} test files (+${t.tests[1]} −${t.tests[2]}). Start with a thread, or open a slice.`,
      ),
      h(
        'div',
        { class: 'tiles', id: 'tiles' },
        tile(
          'slices',
          `${changed.length} of ${real.length}`,
          'slices touched',
          `${t.src[0]} source files`,
        ),
        tile(
          'crusts',
          surf.length,
          'public names touched',
          `${sAdded} new · ${sSig} with a new signature · ${sRemoved} removed`,
          sSig + sRemoved > 0,
        ),
        tile(
          'crusts',
          leaks.length,
          'called past a crust',
          'Another slice calls them, but no crust exports them.',
          leaks.length > 0,
        ),
        tile(
          'slices',
          newPairs.length,
          'new slice dependencies',
          (newPairs.length ? newPairs.map((l) => `${l.from} → ${l.to}`).join(', ') + '. ' : '') +
            (bad.length
              ? `${bad.length} not allowed by the slice map. `
              : 'All allowed by the slice map. ') +
            (deepMore ? `${deepMore} more imports go past a crust file.` : ''),
          bad.length > 0,
        ),
        tile('models', models.length, 'models added or altered', 'Records, enums and ports.'),
        tile(
          'none',
          unexplained.length,
          'definitions not explained',
          'No thread reaches them. No test names them.',
          unexplained.length > 0,
        ),
      ),
      h('h3', { class: 'h' }, 'Slices, from entry points down to shared code'),
      h('div', { class: 'ladder', id: 'ladder' }, bands, s('svg', { 'aria-hidden': 'true' })),
      h(
        'p',
        { class: 'rest' },
        'Each arc is a set of imports that the change added or removed. A slice imports from the slices below it. Point at a slice to read the numbers, or select an arc to list the imports. ',
        untouched.length ? `Not touched: ${untouched.join(', ')}.` : '',
      ),
    ]
  }
  function heat(name, on) {
    const ladder = el('ladder')
    if (!ladder) return
    ladder.classList.toggle('dim', on)
    for (const node of ladder.querySelectorAll('[data-from]')) {
      const mine = node.dataset.from === name || node.dataset.to === name
      node.classList.toggle('hot', (on && mine) || node.dataset.sel === '1')
    }
  }

  // ---------------------------------------------------------------- stage: one slice
  function chip(d) {
    const state = stateOf('def:' + d.id)
    return h(
      'button',
      {
        class: `chip c-${d.change}` + (isSel('def', d.id) ? ' sel' : ''),
        'data-def': d.id,
        onclick: () => go({ sel: { t: 'def', id: d.id } }),
        title: `${CHANGE[d.change][1]} · ${COVER[cover(d)] || ''}${d.public ? ' · in the crust' : ''}`,
      },
      h('b', {}, CHANGE[d.change][0]),
      h('span', {}, d.qual),
      d.public ? h('i', { class: 'dot', title: 'In the crust' }) : null,
      stepDefs.has(d.id) ? h('b', { title: 'A step on a thread' }, '◆') : null,
      state ? h('b', { class: 'rv' }, state === 'q' ? '?' : '✓') : null,
    )
  }
  function viewSlice() {
    const x = nodeBy.get(S.node)
    const files = D.files
      .filter((f) => f.node === x.name)
      .sort(
        (a, b) => Number(b.crust) - Number(a.crust) || b.added + b.removed - (a.added + a.removed),
      )
    const most = Math.max(1, ...files.map((f) => f.added + f.removed))
    const names = D.surface.filter((item) => item.node === x.name)
    const mineLeaks = leaks.filter((d) => d.node === x.name)
    const links = D.links.filter(
      (l) => (l.from === x.name || l.to === x.name) && (l.new.length || l.gone.length),
    )
    const STATUS = { A: 'added', D: 'removed', R: 'moved', M: 'body' }
    const linkRow = (l) =>
      h(
        'button',
        {
          class: 'row' + (isSel('link', `${l.from}>${l.to}`) ? ' sel' : ''),
          onclick: () => go({ sel: { t: 'link', id: `${l.from}>${l.to}` } }),
        },
        h(
          'span',
          { class: 'nm' },
          l.from === x.name ? `imports from ${l.to}` : `${l.from} imports from here`,
        ),
        h('span', { class: 'rt' }, `${l.before} → ${l.after}`),
      )
    return [
      h(
        'div',
        { class: 'crumbs' },
        h('button', { onclick: () => go({ view: 'map', sel: null }) }, 'System'),
        '/',
        h('span', {}, x.name),
      ),
      h(
        'h2',
        {},
        x.name,
        ' ',
        h(
          'span',
          { class: 'tag' },
          x.kind === 'slice' ? 'slice' : x.kind === 'tests' ? 'tests' : 'spine, no crust',
        ),
      ),
      h('p', { class: 'lede' }, x.purpose || 'No purpose is recorded for this slice.'),
      h(
        'div',
        { class: 'cols' },
        x.public
          ? h(
              'div',
              { class: 'box', id: 'crust-box' },
              h('h4', {}, `Crust: ${x.public[0]} → ${x.public[1]} public names`),
              names.length ? null : h('p', { class: 'sub' }, 'The change touches no public name.'),
              names.map((item) => {
                const target = item.def || item.members[0]
                return h(
                  'button',
                  {
                    class: 'row' + (target && isSel('def', target) ? ' sel' : ''),
                    disabled: !target,
                    onclick: () => target && go({ sel: { t: 'def', id: target } }),
                  },
                  mk(item.state === 'same' ? 'body' : item.state),
                  h('span', { class: 'nm mono' }, item.name),
                  h(
                    'span',
                    { class: 'rt sub' },
                    item.state === 'same'
                      ? count(item.members.length, 'method') + ' changed'
                      : CHANGE[item.state][1],
                  ),
                )
              }),
              mineLeaks.length
                ? [
                    h(
                      'h4',
                      { style: 'margin-top:10px' },
                      h(
                        'span',
                        { class: 'tag warn' },
                        'Called from another slice, not in the crust',
                      ),
                    ),
                    mineLeaks.map((d) =>
                      h(
                        'button',
                        {
                          class: 'row two' + (isSel('def', d.id) ? ' sel' : ''),
                          onclick: () => go({ sel: { t: 'def', id: d.id } }),
                        },
                        h('span', { class: 'nm mono' }, d.qual),
                        h(
                          'span',
                          { class: 'rt sub' },
                          'called from ' +
                            [
                              ...new Set(
                                d.callers
                                  .filter((c) => c.call && c.node !== d.node)
                                  .map((c) => c.node),
                              ),
                            ].join(', '),
                        ),
                      ),
                    ),
                  ]
                : null,
            )
          : null,
        h(
          'div',
          { class: 'box' },
          h('h4', {}, 'Imports that the change added or removed'),
          links.length
            ? links.map(linkRow)
            : h('p', { class: 'sub' }, 'No import between this slice and another one changed.'),
          x.may.length
            ? h(
                'p',
                { class: 'sub', style: 'margin-top:8px;font-size:12px' },
                `The slice map lets it import from: ${x.may.join(', ')}.`,
              )
            : null,
        ),
      ),
      h(
        'h3',
        { class: 'h' },
        `${count(files.length, 'changed file')} · select a definition to read its diff`,
      ),
      files.map((f) => {
        const mine = (defsOfFile.get(f.path) || [])
          .slice()
          .sort((a, b) => (a.h || a.b).line - (b.h || b.b).line)
        return h(
          'div',
          { class: 'file' },
          h(
            'button',
            {
              class: 'file-h' + (isSel('file', f.path) ? ' sel' : ''),
              onclick: () => go({ sel: { t: 'file', id: f.path } }),
            },
            mk(STATUS[f.status]),
            h('span', { class: 'nm' }, base(f.path)),
            f.crust ? h('span', { class: 'tag pub' }, 'crust') : null,
            h('span', { class: 'doc sub' }, f.doc),
            review('file:' + f.path),
            h(
              'span',
              { class: 'rt' },
              bar(f.added, f.removed, most, 70),
              ' ',
              delta(f.added, f.removed),
            ),
          ),
          mine.length ? h('div', { class: 'chips' }, mine.map(chip)) : null,
        )
      }),
    ]
  }

  // ---------------------------------------------------------------- stage: one thread
  function viewThread() {
    const t = threadBy.get(S.thread)
    const cases = D.cases.filter((c) => c.thread === t.id)
    const c =
      caseBy.get(S.case) && caseBy.get(S.case).thread === t.id ? caseBy.get(S.case) : cases[0]
    const lanes = [...new Set(t.steps.map((st) => st.node))]
    const steps = t.steps.map((st, index) => {
      const d = st.def && byId.get(st.def)
      const mine = c ? c.marks.filter((m) => m.step === st.id) : []
      const skip = mine.find((m) => m.kind === 'skip')
      const pins = mine.filter((m) => m.kind === 'at')
      const effects = mine.filter((m) => m.kind === 'set' || m.kind === 'keep')
      const sel = d ? isSel('def', d.id) : isSel('step', `${t.id}/${st.id}`)
      return h(
        'button',
        {
          class:
            'step' +
            (skip ? ' skipped' : '') +
            (pins.length ? ' decides' : '') +
            (sel ? ' sel' : ''),
          'data-step': st.id,
          'data-lane': st.node,
          style: `grid-column:${lanes.indexOf(st.node) + 1};grid-row:${index + 2}`,
          onclick: () =>
            go({ sel: d ? { t: 'def', id: d.id } : { t: 'step', id: `${t.id}/${st.id}` } }),
        },
        h(
          'div',
          { class: 'hd' },
          h('span', { class: 'no' }, String(index + 1)),
          h('span', { class: 'nm' }, st.qual),
          h('span', { class: 'tag lane-tag' }, st.node),
          badge(d ? d.change : 'same', d && d.edited),
        ),
        h('div', { class: 'at' }, `${st.path}:${st.at[0]}–${st.at[1]}`),
        h('div', { class: 'says' }, st.says),
        skip ? h('div', { class: 'skipnote' }, `Not reached in this case. ${skip.says}`) : null,
        pins.map((m) =>
          h('div', { class: 'pin' }, h('code', {}, `${m.at}  ${m.text}`), h('div', {}, m.says)),
        ),
        effects.map((m) =>
          m.kind === 'set'
            ? h(
                'div',
                { class: 'effect writes' },
                h('span', { class: 'verb' }, 'writes'),
                h('b', {}, m.term),
                stateChip(m.from),
                '→',
                stateChip(m.to),
              )
            : h(
                'div',
                { class: 'effect' },
                h('span', { class: 'verb' }, 'keeps'),
                h('b', {}, m.term),
                stateChip(m.from),
                h('span', { class: 'sub' }, 'no write'),
              ),
        ),
      )
    })
    const caseKey = c ? 'case:' + c.id : ''
    return [
      h(
        'div',
        { class: 'crumbs' },
        h('button', { onclick: () => go({ view: 'map', sel: null }) }, 'System'),
        '/',
        h('span', {}, 'Thread'),
      ),
      h('h2', {}, t.name),
      h(
        'div',
        { class: 'cases', id: 'cases', role: 'tablist' },
        cases.map((k) =>
          h(
            'button',
            {
              class: 'case-tab' + (c && k.id === c.id ? ' on' : ''),
              role: 'tab',
              'aria-selected': String(!!c && k.id === c.id),
              'data-case': k.id,
              onclick: () => go({ case: k.id }),
            },
            h('span', {}, k.risk ? h('span', { class: 'risk' }, '! ') : null, k.name),
            h('span', { class: 'mini' }, stateChip(k.before.end), '→', stateChip(k.after.end)),
          ),
        ),
      ),
      c
        ? [
            h('p', { class: 'sub', style: 'margin-bottom:8px' }, h('b', {}, 'Given: '), c.given),
            h(
              'div',
              { class: 'outcome', id: 'outcome' },
              h(
                'div',
                { class: 'box' },
                h('div', { class: 'k' }, 'Before the change, the task ends'),
                stateChip(c.before.end),
                h('p', { class: 'sub', style: 'margin-top:5px' }, c.before.says),
              ),
              h(
                'div',
                { class: 'box after' },
                h('div', { class: 'k' }, 'After the change, the task ends'),
                stateChip(c.after.end),
                h('p', { style: 'margin-top:5px' }, c.after.says),
              ),
              h(
                'div',
                { class: 'box' },
                h('div', { class: 'k' }, `${count(c.tests.length, 'test')} named for this case`),
                c.tests.map((test) => {
                  const label = [
                    h('span', { class: 'nm mono' }, test.ref.slice(test.ref.indexOf('::') + 2)),
                    h(
                      'span',
                      { class: 'rt sub' },
                      test.new ? 'new' : test.changed ? 'changed' : 'exists',
                    ),
                  ]
                  // A test that did not change has no definition on the page, so it gets a link to the source.
                  return byId.has(test.ref)
                    ? h(
                        'button',
                        {
                          class: 'row' + (isSel('def', test.ref) ? ' sel' : ''),
                          onclick: () => go({ sel: { t: 'def', id: test.ref } }),
                          title: test.ref,
                        },
                        label,
                      )
                    : h(
                        'div',
                        { class: 'row', title: test.ref },
                        label,
                        out(url(test.ref.split('::')[0], D.meta.head, test.at), 'open'),
                      )
                }),
                h(
                  'p',
                  { class: 'sub', style: 'font-size:12px;margin-top:4px' },
                  'Crumb checked that each test exists. It did not run them.',
                ),
              ),
            ),
            c.risk
              ? h('div', { class: 'riskbox', id: 'risk' }, h('b', {}, 'Ask the author. '), c.risk)
              : null,
          ]
        : null,
      h(
        'div',
        {
          class: 'lanes',
          id: 'lanes',
          style: `grid-template-columns:repeat(${lanes.length},minmax(0,1fr))`,
        },
        lanes.map((name, index) =>
          h(
            'div',
            { class: 'lane-h', style: `grid-column:${index + 1};grid-row:1` },
            name,
            h('small', {}, (nodeBy.get(name) || {}).purpose || ''),
          ),
        ),
        steps,
        s('svg', { 'aria-hidden': 'true' }),
      ),
      h(
        'p',
        { class: 'rest' },
        'A thick line crosses from one slice into another. A dashed step is not reached in this case. The order is what the source shows. It is not a recorded run.',
      ),
      c ? reviewBox(caseKey, 'this case') : null,
    ]
  }

  // ---------------------------------------------------------------- wires and arcs
  function drawWires() {
    const ladder = el('ladder')
    if (ladder) {
      const svg = ladder.querySelector('svg')
      const bands = [...ladder.querySelectorAll('.band')]
      const order = new Map(bands.map((b, i) => [b.dataset.node, i]))
      const mid = new Map(bands.map((b) => [b.dataset.node, b.offsetTop + b.offsetHeight / 2]))
      const marker = (id, color) =>
        s(
          'marker',
          {
            id,
            viewBox: '0 0 8 8',
            refX: 7,
            refY: 4,
            markerUnits: 'userSpaceOnUse',
            markerWidth: 9,
            markerHeight: 9,
            orient: 'auto',
          },
          s('path', { d: 'M0 0 8 4 0 8z', fill: color }),
        )
      svg.replaceChildren(s('defs', {}, marker('ah', '#6f7f79'), marker('ah-warn', '#c23d12')))
      for (const l of D.links) {
        if (!(l.new.length || l.gone.length) || !order.has(l.from) || !order.has(l.to)) continue
        const id = `${l.from}>${l.to}`
        const up = order.get(l.to) < order.get(l.from)
        const warn = up || !l.allowed || l.deep[1] > l.deep[0]
        const y1 = mid.get(l.from) + (up ? -7 : 7)
        const y2 = mid.get(l.to) + (up ? 7 : -7)
        const r = 30 + Math.abs(order.get(l.to) - order.get(l.from)) * 19
        const d = `M2 ${y1} C${r} ${y1} ${r} ${y2} 9 ${y2}`
        const selected = isSel('link', id)
        const attrs = { 'data-from': l.from, 'data-to': l.to, 'data-sel': selected ? '1' : '0' }
        const width = 1 + Math.min(3.5, (l.new.length + l.gone.length) / 3)
        svg.append(
          s('path', {
            ...attrs,
            d,
            class: 'arc' + (warn ? ' warn' : '') + (selected ? ' hot' : ''),
            'stroke-width': width,
            'marker-end': `url(#${warn ? 'ah-warn' : 'ah'})`,
          }),
          s(
            'text',
            {
              ...attrs,
              class: 'arc-l' + (selected ? ' hot' : ''),
              x: r * 0.75 + 5,
              y: (y1 + y2) / 2 + 4,
            },
            `+${l.new.length}` + (l.gone.length ? ` −${l.gone.length}` : ''),
          ),
        )
        const hit = s('path', { d, class: 'arc-hit', 'data-link': id })
        hit.append(
          s('title', {}, `${l.from} imports from ${l.to}: ${l.before} before, ${l.after} after`),
        )
        hit.addEventListener('click', () => go({ sel: { t: 'link', id } }))
        svg.append(hit)
      }
    }
    const lanes = el('lanes')
    if (lanes) {
      const svg = lanes.querySelector('svg')
      const box = lanes.getBoundingClientRect()
      const cards = [...lanes.querySelectorAll('.step')]
      svg.replaceChildren(
        s(
          'defs',
          {},
          s(
            'marker',
            {
              id: 'wh',
              viewBox: '0 0 8 8',
              refX: 4,
              refY: 7,
              markerWidth: 7,
              markerHeight: 7,
              orient: 'auto-start-reverse',
            },
            s('path', { d: 'M0 0 4 8 8 0z', fill: '#1b2925' }),
          ),
        ),
      )
      for (let i = 1; i < cards.length; i += 1) {
        const a = cards[i - 1].getBoundingClientRect()
        const b = cards[i].getBoundingClientRect()
        const x1 = a.left + a.width / 2 - box.left
        const x2 = b.left + b.width / 2 - box.left
        const y1 = a.bottom - box.top
        const y2 = b.top - box.top
        const cross = cards[i - 1].dataset.lane !== cards[i].dataset.lane
        const off =
          cards[i - 1].classList.contains('skipped') || cards[i].classList.contains('skipped')
        const half = (y1 + y2) / 2
        const d = cross ? `M${x1} ${y1} V${half} H${x2} V${y2}` : `M${x1} ${y1} V${y2}`
        svg.append(s('path', { d, class: 'wire' + (cross ? ' cross' : '') + (off ? ' off' : '') }))
      }
    }
  }

  // ---------------------------------------------------------------- side: evidence
  function reviewBox(key, what) {
    const mark = marks[key] || {}
    const button = (state, label) =>
      h(
        'button',
        {
          class: 'btn quiet' + (mark.state === state ? ' on' : ''),
          'data-mark': state,
          onclick: () => setMarkFor(key, mark.state === state ? '' : state),
        },
        label,
      )
    return h(
      'div',
      { class: 'review', 'data-review': key },
      h(
        'div',
        { class: 'acts' },
        h('b', {}, 'Your review'),
        button('ok', '✓ Looked at'),
        button('q', '? Question'),
      ),
      h(
        'textarea',
        {
          placeholder: `A note or a question about ${what}`,
          'aria-label': `Note about ${what}`,
          oninput: (event) => setNote(key, event.target.value),
        },
        mark.note || '',
      ),
    )
  }
  function setMarkFor(key, state) {
    if (key.startsWith('file:')) {
      for (const d of defsOfFile.get(key.slice(5)) || []) {
        const note = (marks['def:' + d.id] || {}).note || ''
        if (!state && !note) delete marks['def:' + d.id]
        else marks['def:' + d.id] = { state: state || '', note }
      }
    }
    setMark(key, state)
  }
  function diffLines(rows, pins) {
    if (!rows.length) return h('p', { class: 'sub' }, 'No changed line.')
    return h(
      'div',
      { class: 'diff' },
      rows.map((row) =>
        row.gap
          ? h('div', { class: 'ln gap' }, row.gap)
          : h(
              'div',
              {
                class:
                  'ln' +
                  (row.mark === '+' ? ' add' : row.mark === '-' ? ' del' : '') +
                  (pins && row.mark !== '-' && pins.has(row.no) ? ' pinned' : ''),
              },
              h('span', { class: 'no' }, String(row.no)),
              h('span', { class: 'tx' }, `${row.mark} ${row.text}`),
            ),
      ),
    )
  }
  function rowsOf(file, keep) {
    const rows = []
    for (const hunk of file ? file.hunks : []) {
      let o = hunk.o
      let n = hunk.n
      let last = rows.length
      for (const [mark, text] of hunk.lines) {
        if (keep(mark, o, n)) rows.push({ mark, text, no: mark === '-' ? o : n })
        if (mark !== '+') o += 1
        if (mark !== '-') n += 1
      }
      if (rows.length > last && last > 0) rows.splice(last, 0, { gap: '⋯' })
    }
    return rows
  }
  function defRows(d) {
    // A class shows its own lines. Each method is a separate definition.
    const members =
      d.kind === 'class'
        ? (defsOfFile.get(d.path) || []).filter((m) => m.qual.startsWith(d.qual + '.'))
        : []
    const inMember = (line, side) =>
      members.some((m) => m[side] && line >= m[side].line && line <= m[side].end)
    const inHead = (n) => d.h && n >= d.h.line && n <= d.h.end && !inMember(n, 'h')
    const inBase = (o) => d.b && o >= d.b.line && o <= d.b.end && !inMember(o, 'b')
    if (d.h && d.b && d.b.path !== d.h.path) {
      const now = rowsOf(fileBy.get(d.h.path), (mark, o, n) => mark !== '-' && inHead(n))
      const was = rowsOf(fileByOld.get(d.b.path), (mark, o) => mark === '-' && inBase(o))
      return [...now, ...(was.length ? [{ gap: `Removed from ${d.b.path}` }, ...was] : [])]
    }
    const file = d.h ? fileBy.get(d.h.path) : fileByOld.get(d.b.path)
    return rowsOf(file, (mark, o, n) =>
      mark === '-' ? inBase(o) : mark === '+' ? inHead(n) : inHead(n) || (!d.h && inBase(o)),
    )
  }
  function capRows(id, rows, pins, limit = 260) {
    if (S.all.has(id) || rows.length <= limit) return diffLines(rows, pins)
    return [
      diffLines(rows.slice(0, limit), pins),
      h(
        'button',
        {
          class: 'more',
          style: 'padding-left:0',
          onclick: () => {
            S.all.add(id)
            render()
          },
        },
        `Show all ${rows.length} lines`,
      ),
    ]
  }
  function refRow(c) {
    const target = c.def && byId.get(c.def)
    const label = h('span', { class: 'nm mono' }, `${base(c.path)} · ${c.qual}`)
    const tail = [
      c.call ? null : h('span', { class: 'tag' }, 'names it'),
      c.conf === 'name' ? h('span', { class: 'tag' }, 'matched by name') : null,
      h('span', { class: 'rt sub' }, `:${c.line}`),
    ]
    return target
      ? h('button', { class: 'row', onclick: () => pickDef(target.id), title: c.path }, label, tail)
      : h(
          'div',
          { class: 'row', title: c.path },
          label,
          tail,
          out(url(c.path, D.meta.head, c.line), 'open'),
        )
  }
  function sideDef(d) {
    const where = d.h || d.b
    const rev = d.h ? D.meta.head : D.meta.base
    const c = S.view === 'thread' ? caseBy.get(S.case) : null
    const thread = S.view === 'thread' ? threadBy.get(S.thread) : null
    const pins = new Set()
    if (c && thread) {
      for (const m of c.marks) {
        const st = thread.steps.find((x) => x.id === m.step)
        if (m.kind === 'at' && st && st.def === d.id) pins.add(m.at)
      }
    }
    const outside = d.callers.filter((x) => x.node !== d.node)
    const inside = d.callers.filter((x) => x.node === d.node)
    const onThreads = D.threads.filter((t) => t.steps.some((st) => st.def === d.id))
    return [
      h('div', { class: 'kicker' }, `${d.test ? 'test' : d.kind} in ${d.node}`),
      h('h3', { id: 'side-title' }, d.qual),
      h(
        'div',
        { class: 'tags' },
        badge(d.change, d.edited),
        d.test
          ? null
          : h(
              'span',
              { class: 'tag' + (d.public ? ' pub' : '') },
              d.public ? 'in the crust' : 'not in a crust',
            ),
        d.model ? h('span', { class: 'tag' }, d.model) : null,
        d.test
          ? null
          : h('span', { class: 'tag' + (cover(d) === 'none' ? ' warn' : '') }, COVER[cover(d)]),
      ),
      d.doc ? h('p', { class: 'sub' }, d.doc) : null,
      h(
        'p',
        { class: 'mono', style: 'margin-top:6px' },
        out(
          url(where.path, rev, where.line, where.end),
          `${where.path}:${where.line}–${where.end}`,
        ),
        ' ',
        delta(d.added, d.removed),
      ),
      d.change === 'moved'
        ? h(
            'p',
            { class: 'sub mono' },
            `Moved from ${d.b.path}:${d.b.line}. ${d.edited ? `The ${d.edited} changed.` : 'The body is the same.'}`,
          )
        : null,
      reviewBox('def:' + d.id, d.qual),
      onThreads.length
        ? [
            h('h4', {}, 'On a thread'),
            onThreads.map((t) =>
              h(
                'button',
                { class: 'row', onclick: () => openThread(t.id) },
                h('span', { class: 'nm' }, t.name),
              ),
            ),
          ]
        : null,
      h('h4', {}, 'Signature'),
      d.b && d.h && d.b.sig !== d.h.sig ? h('div', { class: 'sig was' }, d.b.sig) : null,
      h('div', { class: 'sig' }, where.sig),
      d.fields
        ? [
            h('h4', {}, 'Fields'),
            d.fields.added.map((f) => h('div', { class: 'mono plus' }, `+ ${f}`)),
            d.fields.removed.map((f) => h('div', { class: 'mono minus' }, `− ${f}`)),
            d.fields.changed.map((f) => h('div', { class: 'mono' }, `~ ${f}`)),
          ]
        : null,
      h('h4', {}, 'Diff', pins.size ? h('span', {}, 'The marked line decides this case.') : null),
      capRows('diff:' + d.id, defRows(d), pins),
      d.test
        ? null
        : [
            h('h4', {}, 'Named from another slice', h('span', {}, String(outside.length))),
            outside.length
              ? capped('out:' + d.id, outside, refRow, 10)
              : h('p', { class: 'sub' }, 'No other slice names it in the source.'),
            h('h4', {}, 'Named in its own slice', h('span', {}, String(inside.length))),
            inside.length
              ? capped('in:' + d.id, inside, refRow, 8)
              : h('p', { class: 'sub' }, 'Nothing in the slice names it in the source.'),
            d.uses.length
              ? [
                  h(
                    'h4',
                    {},
                    'Changed definitions that it calls',
                    h('span', {}, String(d.uses.length)),
                  ),
                  capped(
                    'uses:' + d.id,
                    d.uses.map((id) => byId.get(id)).filter(Boolean),
                    (u) =>
                      h(
                        'button',
                        { class: 'row', onclick: () => pickDef(u.id) },
                        mk(u.change),
                        h('span', { class: 'nm mono' }, `${base(u.path)} · ${u.qual}`),
                      ),
                    8,
                  ),
                ]
              : null,
            h(
              'h4',
              {},
              'Tests that name it',
              h('span', {}, `${d.testCount[1]}, ${d.testCount[0]} new or changed`),
            ),
            d.tests.length
              ? capped('tests:' + d.id, d.tests, refRow, 8)
              : h(
                  'p',
                  { class: 'sub' },
                  'No test names it directly. A test can still reach it through another call.',
                ),
          ],
    ]
  }
  function sideFile(f) {
    const rows = rowsOf(f, () => true)
    return [
      h('div', { class: 'kicker' }, `file in ${f.node}`),
      h('h3', { id: 'side-title' }, f.path),
      h(
        'div',
        { class: 'tags' },
        badge({ A: 'added', D: 'removed', R: 'moved', M: 'body' }[f.status]),
        f.crust ? h('span', { class: 'tag pub' }, 'crust file') : null,
      ),
      f.doc ? h('p', { class: 'sub' }, f.doc) : null,
      f.old ? h('p', { class: 'sub mono' }, `Renamed from ${f.old}`) : null,
      h(
        'p',
        { class: 'mono', style: 'margin-top:6px' },
        out(url(f.path, f.status === 'D' ? D.meta.base : D.meta.head), 'Open the file'),
        ' ',
        delta(f.added, f.removed),
      ),
      reviewBox('file:' + f.path, 'this file and its definitions'),
      h(
        'h4',
        {},
        'Diff',
        h('span', {}, `${f.outside[0] + f.outside[1]} changed lines are outside a definition`),
      ),
      capRows('diff:' + f.path, rows),
    ]
  }
  function sideLink(id) {
    const [from, to] = id.split('>')
    const l = D.links.find((x) => x.from === from && x.to === to)
    if (!l) return sideHome()
    const site = (x) =>
      h(
        'div',
        { class: 'row', title: x.file },
        h('span', { class: 'nm mono' }, `${base(x.file)} · ${x.name}`),
        x.deep ? h('span', { class: 'tag warn' }, 'past the crust') : null,
        x.typing ? h('span', { class: 'tag' }, 'types only') : null,
        h('span', { class: 'rt sub' }, `:${x.line}`),
      )
    return [
      h('div', { class: 'kicker' }, 'imports between two slices'),
      h('h3', { id: 'side-title' }, `${from} → ${to}`),
      h(
        'div',
        { class: 'tags' },
        h(
          'span',
          { class: 'tag' + (l.allowed ? '' : ' warn') },
          l.allowed ? 'allowed by the slice map' : 'not allowed by the slice map',
        ),
        h('span', { class: 'tag' }, `${l.before} → ${l.after} imports`),
        l.deep[1]
          ? h('span', { class: 'tag warn' }, `${l.deep[0]} → ${l.deep[1]} go past the crust file`)
          : null,
      ),
      h('h4', {}, 'New imports', h('span', {}, String(l.new.length))),
      l.new.length ? capped('new:' + id, l.new, site, 20) : h('p', { class: 'sub' }, 'None.'),
      h('h4', {}, 'Removed imports', h('span', {}, String(l.gone.length))),
      l.gone.length ? capped('gone:' + id, l.gone, site, 20) : h('p', { class: 'sub' }, 'None.'),
    ]
  }
  function sideStep(id) {
    const [threadId, stepId] = id.split('/')
    const st = ((threadBy.get(threadId) || {}).steps || []).find((x) => x.id === stepId)
    if (!st) return sideHome()
    return [
      h('div', { class: 'kicker' }, `step in ${st.node}`),
      h('h3', { id: 'side-title' }, st.qual),
      h('div', { class: 'tags' }, badge('same')),
      h(
        'p',
        { class: 'sub' },
        'The change does not touch this definition. It is on the thread because the path passes through it.',
      ),
      h(
        'p',
        { class: 'mono', style: 'margin-top:6px' },
        out(url(st.path, D.meta.head, st.at[0], st.at[1]), `${st.path}:${st.at[0]}–${st.at[1]}`),
      ),
      h('h4', {}, 'Signature'),
      h('div', { class: 'sig' }, st.sig),
    ]
  }
  function sideHome() {
    return [
      h('div', { class: 'kicker' }, 'How to read this page'),
      h(
        'h3',
        { id: 'side-title', style: 'font-family:var(--serif);font-size:19px' },
        'Three kinds of fact',
      ),
      h(
        'dl',
        { class: 'legend' },
        h('dt', {}, 'Read from the code'),
        h(
          'dd',
          {},
          'Slices, public names, definitions, signatures, diffs and imports. Crumb parses both revisions. These facts cannot go out of date.',
        ),
        h('dt', {}, 'Named in the source'),
        h(
          'dd',
          {},
          'Who names a definition, and which tests name it. A name in the source is not a recorded call. “Matched by name” means that Crumb found the method by its unique name only.',
        ),
        h('dt', {}, 'Written by a person, then checked'),
        h(
          'dd',
          {},
          'Threads, cases, terms and purposes. Crumb rejects the file when a step, a line or a test is not in the code. Crumb cannot check that the sentence is true.',
        ),
        h('dt', {}, 'Not known'),
        h('dd', {}, 'What ran. Crumb did not run the code or the tests.'),
      ),
      h('h4', {}, 'Marks'),
      h(
        'div',
        { class: 'tags' },
        ['added', 'signature', 'body', 'moved', 'removed', 'same'].map((k) => badge(k)),
      ),
      h(
        'div',
        { class: 'tags' },
        h('span', { class: 'tag pub' }, 'in the crust'),
        h('span', { class: 'tag warn' }, 'needs a look'),
        h('span', { class: 'chip c-body' }, h('span', {}, 'name'), h('b', {}, '◆')),
        h('span', { class: 'sub' }, 'a step on a thread'),
      ),
      h('h4', {}, 'Terms', h('span', {}, 'written by a person')),
      D.terms.map((term) =>
        h(
          'div',
          { style: 'margin-bottom:8px' },
          h('b', {}, term.name),
          ' ',
          h('span', { class: 'tag' }, term.owner),
          term.def
            ? h(
                'button',
                { class: 'more', style: 'padding:0 0 0 6px', onclick: () => pickDef(term.def) },
                'open',
              )
            : null,
          h('div', { class: 'sub' }, term.says),
          term.fields && Object.keys(term.fields).length && term.model
            ? h(
                'div',
                { class: 'mono faint', style: 'overflow-wrap:anywhere' },
                Object.keys(term.fields).join(' · '),
              )
            : null,
        ),
      ),
      h('h4', {}, 'Source'),
      h(
        'p',
        { class: 'sub', style: 'font-size:13px' },
        `Slice map: ${D.meta.sliceMap}. `,
        D.notes.length
          ? `${count(D.notes.length, 'note')}: ${D.notes.join(' ')}`
          : 'Each changed file is in one slice.',
      ),
    ]
  }
  function renderSide() {
    const sel = S.sel
    let body
    if (sel && sel.t === 'def' && byId.has(sel.id)) body = sideDef(byId.get(sel.id))
    else if (sel && sel.t === 'file' && fileBy.has(sel.id)) body = sideFile(fileBy.get(sel.id))
    else if (sel && sel.t === 'link') body = sideLink(sel.id)
    else if (sel && sel.t === 'step') body = sideStep(sel.id)
    else body = sideHome()
    el('side').replaceChildren(h('div', {}, body))
  }

  // ---------------------------------------------------------------- export
  function exportText() {
    const m = D.meta
    const done = looked()
    const name = (key) => {
      if (key.startsWith('case:'))
        return `Case “${(caseBy.get(key.slice(5)) || {}).name || key.slice(5)}”`
      return '`' + key.slice(key.indexOf(':') + 1) + '`'
    }
    const entries = Object.entries(marks)
    const questions = entries.filter(([, v]) => v.state === 'q')
    const notes = entries.filter(([, v]) => v.state !== 'q' && v.note)
    const text = [
      `## Review of ${m.repo} #${m.number} with Crumb`,
      '',
      `${m.title}. Revisions ${m.base.slice(0, 8)} to ${m.head.slice(0, 8)}.`,
      `Looked at ${Math.round((100 * done) / Math.max(1, totalLines))}% of the changed source lines (${done} of ${totalLines}).`,
      '',
      `### Questions (${questions.length})`,
      ...(questions.length
        ? questions.map(([k, v]) => `- ${name(k)}${v.note ? ': ' + v.note : ''}`)
        : ['- None.']),
      '',
      `### Notes (${notes.length})`,
      ...(notes.length ? notes.map(([k, v]) => `- ${name(k)}: ${v.note}`) : ['- None.']),
      '',
      `### Not explained and not looked at (${unexplained.filter((d) => !stateOf('def:' + d.id)).length})`,
      ...unexplained
        .filter((d) => !stateOf('def:' + d.id))
        .slice(0, 30)
        .map((d) => `- \`${d.id}\` (${lines(d)} lines)`),
      '',
      'Crumb read the source. It did not run the code or the tests.',
    ]
    return text.join('\n')
  }
  function openExport() {
    const dialog = el('export')
    const area = h(
      'textarea',
      { readonly: true, id: 'export-text', 'aria-label': 'Review as Markdown' },
      exportText(),
    )
    dialog.replaceChildren(
      h('h3', { style: 'font:600 19px var(--serif)' }, 'Your review as Markdown'),
      area,
      h(
        'div',
        { style: 'display:flex;gap:8px;justify-content:flex-end' },
        h(
          'button',
          {
            class: 'btn quiet',
            onclick: () => {
              area.select()
              document.execCommand('copy')
            },
          },
          'Copy',
        ),
        h('button', { class: 'btn', onclick: () => dialog.close() }, 'Close'),
      ),
    )
    dialog.showModal()
  }

  // ---------------------------------------------------------------- render
  function render() {
    renderTop()
    renderRail()
    const stage = el('stage')
    const view =
      S.view === 'thread' && threadBy.has(S.thread)
        ? viewThread()
        : S.view === 'slice' && nodeBy.has(S.node)
          ? viewSlice()
          : viewMap()
    stage.replaceChildren(h('div', {}, view))
    renderSide()
    requestAnimationFrame(drawWires)
  }
  window.addEventListener('hashchange', () => {
    readHash()
    render()
  })
  let timer = 0
  window.addEventListener('resize', () => {
    clearTimeout(timer)
    timer = setTimeout(() => {
      renderTop()
      drawWires()
    }, 80)
  })
  readHash()
  render()
  window.CRUMB_STATE = { S, D, cover, unexplained, leaks, looked, totalLines }
})()
