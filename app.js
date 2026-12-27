(function () {
  'use strict';
  const { analyze, esc, fmtDate } = window.Plainly;
  const C = window.PlainlyCase;
  const $ = (id) => document.getElementById(id);
  const letter = $('letter'), caseEl = $('case'), intake = $('intake'), scan = $('scan'), tip = $('tip'), toast = $('toast');
  const reduceMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
  let S = null; // current case
  // Hosted preview mode: the viewer frame blocks downloads, printing, mail links and the OCR engine's downloads.
  const DEMO = !!window.PLAINLY_DEMO;

  /* ================= preferences ================= */
  const store = {
    get(k) { try { return localStorage.getItem(k); } catch (e) { return null; } },
    set(k, v) { try { localStorage.setItem(k, v); } catch (e) { /* storage may be blocked */ } },
  };
  let size = +(store.get('plainly.size') || 0);
  function applyPrefs() {
    document.documentElement.style.setProperty('--size', [100, 115, 130, 150][size] + '%');
    const dys = store.get('plainly.dys') === '1', hc = store.get('plainly.hc') === '1';
    document.body.classList.toggle('dys', dys);
    $('dysBtn').setAttribute('aria-pressed', dys);
    if (hc) document.documentElement.setAttribute('data-contrast', 'high'); else document.documentElement.removeAttribute('data-contrast');
    $('contrastBtn').setAttribute('aria-pressed', hc);
  }
  $('sizeUp').onclick = () => { size = Math.min(3, size + 1); store.set('plainly.size', size); applyPrefs(); };
  $('sizeDown').onclick = () => { size = Math.max(0, size - 1); store.set('plainly.size', size); applyPrefs(); };
  $('dysBtn').onclick = () => { store.set('plainly.dys', store.get('plainly.dys') === '1' ? '0' : '1'); applyPrefs(); };
  $('contrastBtn').onclick = () => { store.set('plainly.hc', store.get('plainly.hc') === '1' ? '0' : '1'); applyPrefs(); };
  applyPrefs();

  function say(msg) {
    toast.textContent = msg;
    toast.classList.add('show');
    clearTimeout(say.t);
    say.t = setTimeout(() => toast.classList.remove('show'), 2400);
  }
  const trunc = (s, n) => (s.length > n ? s.slice(0, n - 1).trim() + '…' : s);
  const plural = (n, w) => n + ' ' + w + (n === 1 ? '' : 's');
  const cap = (s) => (s ? s[0].toUpperCase() + s.slice(1) : s);
  const pad = (n) => String(n).padStart(2, '0');
  const toInputDate = (d) => d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());

  /* ================= intake: tabs, samples ================= */
  function switchTab(which) {
    const photo = which === 'photo';
    $('tabPaste').setAttribute('aria-selected', !photo);
    $('tabPhoto').setAttribute('aria-selected', photo);
    $('panePaste').hidden = photo;
    $('panePhoto').hidden = !photo;
  }
  $('tabPaste').onclick = () => switchTab('paste');
  $('tabPhoto').onclick = () => switchTab('photo');

  const updateCount = () => {
    const n = (letter.value.match(/\S+/g) || []).length;
    $('count').textContent = n ? n + ' words' : '';
  };
  letter.addEventListener('input', updateCount);
  $('clear').onclick = () => { letter.value = ''; updateCount(); switchTab('paste'); letter.focus(); };
  $('explain').onclick = run;
  letter.addEventListener('keydown', (e) => { if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') run(); });
  document.querySelectorAll('[data-sample]').forEach((b) => {
    b.onclick = () => {
      const s = window.PlainlySamples.find((x) => x.id === b.dataset.sample);
      switchTab('paste');
      letter.value = s.build();
      updateCount();
      run();
    };
  });

  /* ================= photo -> text, on device ================= */
  let tessPromise = null;
  function loadTesseract() {
    if (window.Tesseract) return Promise.resolve();
    if (!tessPromise) {
      tessPromise = new Promise((resolve, reject) => {
        const s = document.createElement('script');
        s.src = 'https://cdn.jsdelivr.net/npm/tesseract.js@5.1.1/dist/tesseract.min.js';
        s.onload = resolve;
        s.onerror = () => { tessPromise = null; reject(new Error('Could not load the text reader')); };
        document.head.appendChild(s);
      });
    }
    return tessPromise;
  }
  async function toCanvas(file) {
    let src, w, h;
    if (window.createImageBitmap) {
      try { src = await createImageBitmap(file, { imageOrientation: 'from-image' }); w = src.width; h = src.height; } catch (e) { src = null; }
    }
    if (!src) {
      src = await new Promise((res, rej) => { const im = new Image(); im.onload = () => res(im); im.onerror = rej; im.src = URL.createObjectURL(file); });
      w = src.naturalWidth; h = src.naturalHeight;
    }
    const big = Math.max(w, h);
    const scale = big > 2200 ? 2200 / big : big < 1400 ? 2 : 1; // shrink huge photos, enlarge small ones
    const cv = document.createElement('canvas');
    cv.width = Math.round(w * scale); cv.height = Math.round(h * scale);
    const g = cv.getContext('2d');
    g.fillStyle = '#fff'; g.fillRect(0, 0, cv.width, cv.height);
    g.drawImage(src, 0, 0, cv.width, cv.height);
    return cv;
  }
  async function readPhoto(file) {
    if (!file || !/^image\//.test(file.type)) { say('Please choose an image file.'); return; }
    switchTab('photo');
    if (DEMO) { $('ocrStatus').hidden = false; $('ocrMsg').textContent = 'Photo reading works in the full version. This hosted preview blocks the text-reading engine, so paste the text or open a sample case.'; return; }
    const st = $('ocrStatus'), msg = $('ocrMsg'), bar = $('ocrBar');
    st.hidden = false;
    $('ocrThumb').src = URL.createObjectURL(file);
    bar.style.width = '4%';
    msg.textContent = 'Loading the text reader (first time only)…';
    let worker;
    try {
      await loadTesseract();
      const cv = await toCanvas(file);
      worker = await window.Tesseract.createWorker('eng', 1, {
        logger: (m) => {
          if (m.status === 'recognizing text') { bar.style.width = Math.max(8, Math.round(m.progress * 100)) + '%'; msg.textContent = 'Reading the letter… ' + Math.round(m.progress * 100) + '%'; }
          else if (m.status && /load|init/.test(m.status)) msg.textContent = 'Getting ready… (' + m.status.replace(/_/g, ' ') + ')';
        },
      });
      const { data } = await worker.recognize(cv);
      const text = (data.text || '').replace(/[ \t]+/g, ' ').replace(/\n{3,}/g, '\n\n').trim();
      if (text.split(/\s+/).length < 5) throw new Error('empty');
      letter.value = text;
      updateCount();
      bar.style.width = '100%';
      msg.textContent = 'Done. The text is in the Paste tab. Check it for mistakes, then open the case file.';
      switchTab('paste');
      say('Read from your photo. Please check the text.');
      letter.focus();
    } catch (e) {
      bar.style.width = '0';
      msg.textContent = e.message === 'empty'
        ? 'Could not find readable text. Try a brighter, flatter, closer photo, or paste the text.'
        : 'The photo reader could not start (it needs an internet connection the first time). You can paste the text instead.';
    } finally {
      if (worker) { try { await worker.terminate(); } catch (e) { /* ignore */ } }
    }
  }
  $('photo').addEventListener('change', (e) => { const f = e.target.files[0]; e.target.value = ''; readPhoto(f); });
  const drop = $('drop');
  ['dragenter', 'dragover'].forEach((ev) => drop.addEventListener(ev, (e) => { e.preventDefault(); drop.classList.add('over'); }));
  ['dragleave', 'drop'].forEach((ev) => drop.addEventListener(ev, (e) => { e.preventDefault(); drop.classList.remove('over'); }));
  drop.addEventListener('drop', (e) => readPhoto(e.dataTransfer.files[0]));
  document.addEventListener('paste', (e) => {
    if (intake.hidden) return;
    const f = [...((e.clipboardData && e.clipboardData.files) || [])].find((x) => /^image\//.test(x.type));
    if (f) { e.preventDefault(); readPhoto(f); }
  });

  /* ================= open a case ================= */
  const STEPS = ['Reading the letter', 'Finding dates and amounts', 'Checking for scam signs', 'Weighing the stakes', 'Building your plan'];
  async function run() {
    stopSpeech();
    const text = letter.value.trim();
    if (!text) { say('Paste a letter, add a photo, or open a sample case.'); letter.focus(); return; }
    const now = new Date();
    const r = analyze(text, now);
    const info = C.caseInfo(text, now);
    S = {
      text, now, r, info,
      stakes: C.stakes(r, text),
      trust: C.redFlags(text),
      no: C.caseNumber(text),
      letterDate: info.letterDate,
      vals: { name: '', phone: '', sender: info.sender, ref: (info.refs[0] && info.refs[0].value) || '' },
      di: 0, dirty: false,
    };

    intake.hidden = true;
    caseEl.hidden = true;
    scan.hidden = false;
    scan.scrollIntoView({ block: 'start' });
    const ul = $('scanSteps');
    ul.innerHTML = STEPS.map((s) => '<li>' + s + '</li>').join('');
    const lis = [...ul.children];
    if (reduceMotion()) lis.forEach((li) => li.classList.add('on'));
    else for (const li of lis) { await new Promise((ok) => setTimeout(ok, 240)); li.classList.add('on'); }
    if (!reduceMotion()) await new Promise((ok) => setTimeout(ok, 180));

    scan.hidden = true;
    caseEl.innerHTML = render();
    caseEl.hidden = false;
    wire();
    window.scrollTo({ top: 0, behavior: 'auto' });
    caseEl.focus({ preventScroll: true });
  }

  /* ================= rendering ================= */
  function ring() {
    const { r } = S;
    const up = r.deadlines.filter((d) => d.days >= 0)[0];
    const c = 2 * Math.PI * 52;
    let num = '?', sub = 'no date found', prog = 0, color = 'var(--paper-muted)';
    if (up) {
      num = up.days; sub = up.days === 1 ? 'day left' : 'days left';
      if (up.days === 0) { num = '0'; sub = 'due today'; }
      prog = Math.max(0.06, Math.min(1, 1 - up.days / 30));
      color = up.days <= 2 ? 'var(--red)' : up.days <= 7 ? 'var(--orange)' : 'var(--teal)';
    } else if (r.deadlines.length) { num = '!'; sub = 'date passed'; prog = 1; color = 'var(--orange)'; }
    else if (r.relDeadlines.length) {
      const n = Math.min(...r.relDeadlines.map(C.relDays));
      num = n; sub = 'day window'; prog = 0.5; color = 'var(--orange)';
    }
    return '<div class="ring"><svg width="130" height="130" viewBox="0 0 130 130" role="img" aria-label="' + esc(num + ' ' + sub) + '">' +
      '<circle class="trk" cx="65" cy="65" r="52" stroke-width="12"/>' +
      '<circle class="val" cx="65" cy="65" r="52" stroke-width="12" stroke="' + color + '" transform="rotate(-90 65 65)" stroke-dasharray="' + c.toFixed(1) + '" style="stroke-dashoffset:' + c.toFixed(1) + '" data-off="' + (c * (1 - prog)).toFixed(1) + '"/>' +
      '<text class="num" x="65" y="72">' + esc(num) + '</text><text class="sub" x="65" y="90">' + esc(sub) + '</text></svg>Clock</div>';
  }
  function gauge() {
    const { stakes: st, trust } = S;
    const len = Math.PI * 80;
    const color = trust.verdict === 'warning' ? 'var(--paper-muted)' : { Low: 'var(--teal)', Moderate: '#c58a00', High: 'var(--orange)', Critical: 'var(--red)' }[st.level];
    return '<div class="gauge"><svg width="170" height="112" viewBox="0 0 200 124" role="img" aria-label="Stakes: ' + st.score + ' out of 100, ' + st.level + '">' +
      '<path class="trk" d="M20 100 A80 80 0 0 1 180 100" stroke-width="16"/>' +
      '<path class="val" d="M20 100 A80 80 0 0 1 180 100" stroke-width="16" stroke="' + color + '" stroke-dasharray="' + len.toFixed(1) + '" style="stroke-dashoffset:' + len.toFixed(1) + '" data-off="' + (len * (1 - st.score / 100)).toFixed(1) + '"/>' +
      '<text class="num" x="100" y="96">' + st.score + '</text><text class="sub" x="100" y="116">' + (trust.verdict === 'warning' ? 'if it were real' : st.level + ' stakes') + '</text></svg>Stakes</div>';
  }

  function timelineBody() {
    const items = C.buildTimeline(S.r, S.letterDate, S.now);
    const real = items.filter((i) => i.kind !== 'today');
    let h = '';
    if (real.length) {
      h += '<ol class="rail" style="--h:' + (items.length > 2 ? '20rem' : '11rem') + '" aria-label="Timeline of dates in your letter">' + items.map((it, i) => {
        const past = it.kind !== 'today' && it.days < 0;
        const edge = it.pct < 15 ? ' edge-l' : it.pct > 85 ? ' edge-r' : '';
        const kind = it.kind === 'today' ? 'Today' : it.kind === 'estimate' ? 'Estimated' : past ? 'Passed' : 'Deadline';
        const when = it.kind === 'today' ? '' : window.Plainly.daysText(it.days) + (it.text ? ' · ' + trunc(it.text.replace(/^Estimated: /, ''), 44) : '');
        return '<li class="pin ' + it.kind + (past ? ' past' : '') + ' l' + it.lane + edge + '" style="--p:' + it.pct.toFixed(1) + '%;--n:' + i + '"><span class="dot"></span>' +
          '<div class="tag"><em>' + kind + '</em><b>' + esc(it.kind === 'today' ? fmtDate(it.date) : it.label) + '</b>' + (when ? '<span>' + esc(when) + '</span>' : '') + '</div></li>';
      }).join('') + '</ol>';
    } else {
      h += '<p class="tl-empty">No calendar dates found in this letter.' + (S.r.relDeadlines.length ? '' : ' Check the original to be sure.') + '</p>';
    }
    if (S.r.relDeadlines.length) {
      const rels = S.r.relDeadlines.map((x) => '“' + x.raw + '”').join(', ');
      h += '<div class="letterdate"><label for="letterDate"><b>The letter says ' + esc(rels) + '.</b> Date on the letter or the day you got it:</label>' +
        '<input type="date" id="letterDate" value="' + (S.letterDate ? toInputDate(S.letterDate) : '') + '"></div>';
    }
    const ev = events();
    h += '<div class="letterdate"><button type="button" class="btn small primary" id="ics"' + (ev.length ? '' : ' disabled') + '>📅 Add to my calendar</button>' +
      '<span>' + (ev.length ? 'Saves ' + plural(ev.length, 'reminder') + ' (3 days before, the day before, and the morning of). Works with Google, Apple and Outlook calendars.' : 'No upcoming date to remind you about yet.') + '</span></div>';
    return h;
  }
  function events() {
    return C.buildTimeline(S.r, S.letterDate, S.now).filter((i) => i.kind !== 'today' && i.days >= 0).map((i) => ({
      date: i.date,
      title: (i.kind === 'estimate' ? 'Estimated deadline: ' : 'Deadline: ') + trunc((i.text || 'see your letter').replace(/^Estimated: /, ''), 70),
      description: 'From your Plainly case file ' + S.no + '. Check the original letter to be sure.',
    }));
  }

  function render() {
    const { r, info, stakes: st, trust, no } = S;
    const type = r.type ? cap(r.type) + ' letter' : 'Your letter';
    const scam = trust.verdict === 'warning';
    const who = [info.sender && 'From ' + info.sender, info.recipient && 'To ' + info.recipient, info.refs[0] && info.refs[0].label + ' ' + info.refs[0].value].filter(Boolean).map(esc).join(' · ');
    const stampTxt = scam ? 'Likely scam' : st.level + ' stakes';
    const advice = scam ? 'This looks like a scam. Do not pay or share any details. Find the real organization’s number yourself and ask them.' : st.advice;
    let i = 0;
    const rv = () => ' reveal" style="--i:' + i++ + '"';
    let h = '';

    h += '<div class="paper casehead' + rv() + '><div class="casemeta"><span class="stamp ' + (scam ? '' : st.level.toLowerCase()) + '">' + esc(stampTxt) + '</span>' +
      '<div class="no">Case ' + esc(no) + ' · opened ' + esc(fmtDate(S.now)) + '</div><h2>' + esc(type) + '</h2>' + (who ? '<p class="who">' + who + '</p>' : '') + '</div>' +
      ring() + gauge() + '<p class="advice">' + esc(advice) + '</p>' +
      '<div class="tools no-print"><button class="btn small ghost" id="listen">🔊 Read aloud</button><button class="btn small ghost" id="copy">📋 Copy summary</button><button class="btn small ghost" id="print">🖨 Print</button><button class="btn small ghost" id="newcase">+ New case</button></div></div>';

    if (r.nonEnglish) {
      h += '<div class="paper notice' + rv() + '><b>This letter does not look like English.</b> Plainly reads English only for now, so dates, amounts and advice below may be missing or wrong. Ask someone you trust, or a local help line, to read the original with you.</div>';
    }

    h += '<nav class="nav no-print" aria-label="Sections of this case"><a href="#sec-move">Your move</a><a href="#sec-time">The clock</a><a href="#sec-reply">Reply</a><a href="#sec-trust">Scam check</a><a href="#sec-words">Plain words</a></nav>';

    /* your move + clues */
    h += '<section class="sec' + rv() + ' id="sec-move"><p class="label">Step 1</p><h3>Your move</h3><div class="cols"><div class="stack">';
    h += '<div class="paper todo"><h4>What you need to do</h4>';
    if (r.actions.length) {
      h += '<p class="progress" id="progress"></p><ul class="plain">' + r.actions.map((a, k) => '<li><input type="checkbox" id="a' + k + '"><label for="a' + k + '">' + esc(a) + '</label></li>').join('') + '</ul>';
    } else h += '<p class="empty">No clear action found. This may be information only. Check the original to be sure.</p>';
    h += '</div>';
    if (r.consequences.length) {
      h += '<div class="paper threat"><h4>If nothing happens</h4><ul class="plain">' + r.consequences.map((c) => '<li>' + esc(c) + '</li>').join('') + '</ul><p class="note">These are things the letter says could happen, not things that already have.</p></div>';
    }
    h += '</div><div class="stack"><div class="paper"><h4>Why this score?</h4><ul class="plain because">' +
      st.factors.map((f) => '<li><b>+' + f.pts + '</b><span>' + esc(f.why) + '</span></li>').join('') + '</ul><p class="note">A rough guide to help you decide what to do first. It is not a prediction.</p></div>';
    h += '<div class="paper"><h4>Money mentioned</h4>';
    h += r.amounts.length ? '<ul class="plain">' + r.amounts.slice(0, 8).map((a) => '<li><span class="amt">' + esc(a.amount) + '</span><span class="ctx">' + esc(trunc(a.context, 110)) + '</span></li>').join('') + '</ul>' : '<p class="empty">No amounts found.</p>';
    h += '</div>';
    const c = r.contacts;
    if (c.phones.length || c.emails.length || c.urls.length) {
      h += '<div class="paper"><h4>Contact details in the letter</h4><ul class="plain">' +
        c.phones.map((p) => '<li>📞 <a href="tel:' + esc(p.digits) + '">' + esc(p.label) + '</a></li>').join('') +
        c.emails.map((m) => '<li>✉️ <a href="mailto:' + esc(m.label) + '">' + esc(m.label) + '</a></li>').join('') +
        c.urls.map((u) => '<li>🌐 <a href="' + esc(u.href) + '" target="_blank" rel="noopener noreferrer">' + esc(u.label) + '</a></li>').join('') +
        '</ul><p class="note">' + (trust.verdict === 'clear' ? 'Before you call, make sure the number matches one on the organization’s real website or your own records.' : 'Do not use these until you have checked the scam signs below.') + '</p></div>';
    }
    h += '</div></div></section>';

    /* clock */
    h += '<section class="sec' + rv() + ' id="sec-time"><p class="label">Step 2</p><h3>The clock</h3><div class="paper" id="clockBody">' + timelineBody() + '</div></section>';

    /* reply */
    h += '<section class="sec' + rv() + ' id="sec-reply"><p class="label">Step 3</p><h3>Write back</h3><div class="paper"><p class="why" id="draftWhy"></p>' +
      '<div class="dtabs" role="tablist" aria-label="Kinds of reply" id="dtabs"></div>' +
      '<div class="fields"><div class="field"><label for="fName">Your name</label><input id="fName" autocomplete="name"></div>' +
      '<div class="field"><label for="fPhone">Your phone</label><input id="fPhone" autocomplete="tel"></div>' +
      '<div class="field"><label for="fSender">Writing to</label><input id="fSender" value="' + esc(S.vals.sender) + '"></div>' +
      '<div class="field"><label for="fRef">Reference no.</label><input id="fRef" value="' + esc(S.vals.ref) + '"></div></div>' +
      '<p class="subject" id="draftSubject"></p><label for="draftBody" class="sr">Draft reply</label><textarea id="draftBody" spellcheck="true"></textarea>' +
      '<div class="row"><button class="btn small primary" id="dCopy">📋 Copy</button><button class="btn small ghost" id="dMail">✉️ Open in my email</button><button class="btn small ghost" id="dDown">⬇ Save as text</button><button class="btn small ghost" id="dReset" hidden>↺ Reset text</button><span class="blanks" id="blanks"></span></div>' +
      '<p class="note">Text in [square brackets] is for you to fill in. Send it in writing and keep a copy. For eviction, court or immigration papers, a legal aid service can review it first.</p></div></section>';

    /* trust */
    const ico = { clear: '✅', check: '🔎', warning: '🚨' }[trust.verdict];
    h += '<section class="sec' + rv() + ' id="sec-trust"><p class="label">Step 4</p><h3>Is this letter real?</h3><div class="paper"><div class="verdict ' + trust.verdict + '"><span class="ico" aria-hidden="true">' + ico + '</span><div><b>' + esc(trust.headline) + '</b>' + esc(trust.detail) + '</div></div>';
    if (trust.flags.length) {
      h += '<ul class="plain">' + trust.flags.map((f) => '<li class="flag"><span class="lvl ' + f.level + '">' + ({ high: 'High', med: 'Medium', low: 'Low' }[f.level]) + '</span><div><b>' + esc(f.title) + '</b><span>' + esc(f.why) + '</span> <code>' + esc(trunc(f.match, 40)) + '</code></div></li>').join('') + '</ul>';
    }
    h += '<ul class="tips"><li>Look up the organization’s phone number yourself (its website, your bill, your card). Do not use numbers or links from the letter.</li>' +
      '<li>Never settle a notice with gift cards, crypto or a wire transfer.</li><li>Real organizations give you time to check. Pressure is a warning sign.</li><li>Show it to someone you trust, or a local help line, before you pay.</li></ul></div></section>';

    /* words */
    h += '<section class="sec' + rv() + ' id="sec-words"><p class="label">Step 5</p><h3>The letter in plain words</h3><div class="paper"><div class="legend"><span><i class="sw act"></i>Something to do</span><span><i class="sw warn"></i>What could happen</span><span><i class="sw date"></i>Date</span><span><i class="sw money"></i>Money</span><span>Dotted words: tap for the meaning</span></div><div class="doc">';
    for (const p of r.paragraphs) {
      h += '<p>' + p.map((s, k) => (k && s.br ? '<br>' : k ? ' ' : '') + '<span class="s' + (s.kind ? ' ' + s.kind : '') + '">' + s.html + '</span>').join('') + '</p>';
    }
    h += '</div><details><summary>Show the original text</summary><pre class="orig">' + esc(S.text) + '</pre></details></div>';
    if (r.glossary.length) h += '<div class="paper" style="margin-top:1rem"><h4>Words explained</h4><dl class="gloss">' + r.glossary.map((t) => '<dt>' + esc(t.label) + '</dt><dd>' + esc(t.def) + '</dd>').join('') + '</dl></div>';
    const a = r.readability.before, b = r.readability.after;
    h += '<div class="paper" style="margin-top:1rem"><h4>How much simpler is it?</h4><div class="stats">' +
      '<div class="stat"><b>' + a.grade + ' → ' + b.grade + '</b><span>US reading grade (lower is easier)</span></div>' +
      '<div class="stat"><b>' + a.avg + ' → ' + b.avg + '</b><span>words per sentence</span></div>' +
      '<div class="stat"><b>' + r.swapsMade + '</b><span>formal phrases swapped</span></div>' +
      '<div class="stat"><b>' + r.glossary.length + '</b><span>hard terms explained in place</span></div></div>' +
      '<p class="note">Reading grade only measures word and sentence length. Legal words can be hard even when short, which is why Plainly also explains them.</p></div></section>';
    return h;
  }

  /* ================= behaviour ================= */
  function wire() {
    if (DEMO) ['print', 'dDown', 'dMail'].forEach((id) => { const b = $(id); if (b) b.hidden = true; });
    // animate gauges
    requestAnimationFrame(() => requestAnimationFrame(() => caseEl.querySelectorAll('.val').forEach((v) => { v.style.strokeDashoffset = v.dataset.off; })));

    // checklist progress
    const boxes = caseEl.querySelectorAll('.todo input'), prog = $('progress');
    const upd = () => { if (prog) prog.textContent = [...boxes].filter((b) => b.checked).length + ' of ' + boxes.length + ' done'; };
    boxes.forEach((b) => b.addEventListener('change', upd)); upd();

    $('listen').onclick = toggleSpeech;
    $('copy').onclick = () => copyText(summaryText(), 'Summary copied');
    $('print').onclick = () => window.print();
    $('newcase').onclick = () => { stopSpeech(); caseEl.hidden = true; intake.hidden = false; window.scrollTo({ top: 0 }); letter.focus(); };
    wireClock();
    wireDrafts();

    // highlight the section you are reading
    const links = [...caseEl.querySelectorAll('.nav a')];
    if ('IntersectionObserver' in window) {
      const io = new IntersectionObserver((es) => es.forEach((e) => { if (e.isIntersecting) links.forEach((l) => l.classList.toggle('on', l.getAttribute('href') === '#' + e.target.id)); }), { rootMargin: '-30% 0px -60% 0px' });
      caseEl.querySelectorAll('.sec').forEach((s) => io.observe(s));
    }
  }

  function wireClock() {
    const ld = $('letterDate');
    if (ld) ld.onchange = () => {
      const m = ld.value.match(/^(\d{4})-(\d{2})-(\d{2})$/);
      S.letterDate = m ? new Date(+m[1], +m[2] - 1, +m[3]) : null;
      $('clockBody').innerHTML = timelineBody();
      wireClock();
      const again = $('letterDate'); if (again) again.focus();
    };
    const ics = $('ics');
    if (ics) ics.onclick = () => {
      const text = C.toICS(events(), new Date());
      if (DEMO) { copyText(text, 'Preview blocks downloads, so the calendar text was copied. The full version saves a .ics file.'); return; }
      download(text, 'plainly-' + S.no + '-reminders.ics', 'text/calendar');
      say('Calendar file saved. Open it to add the reminders.');
    };
  }

  /* reply drafter */
  function currentDraft() { return S.drafts[S.di]; }
  function regen() { S.drafts = C.drafts(S.r, S.info, S.text, S.vals); }
  function showDraft(resetText) {
    const d = currentDraft(), body = $('draftBody');
    $('draftWhy').textContent = d.why;
    $('draftSubject').textContent = 'Subject: ' + d.subject;
    if (resetText) { body.value = d.body; S.dirty = false; $('dReset').hidden = true; }
    const n = (body.value.match(/\[[^\]\n]+\]/g) || []).length;
    const bl = $('blanks');
    bl.textContent = n ? n + (n === 1 ? ' blank' : ' blanks') + ' left to fill in' : '✓ No blanks left';
    bl.classList.toggle('done', !n);
  }
  function wireDrafts() {
    regen();
    const tabs = $('dtabs');
    const drawTabs = () => {
      tabs.innerHTML = S.drafts.map((d, i) => '<button type="button" role="tab" aria-selected="' + (i === S.di) + '" data-i="' + i + '">' + esc(d.title) + '</button>').join('');
    };
    drawTabs();
    tabs.onclick = (e) => {
      const b = e.target.closest('button'); if (!b) return;
      S.di = +b.dataset.i; drawTabs(); showDraft(true);
    };
    const bind = (id, key) => $(id).addEventListener('input', (e) => {
      S.vals[key] = e.target.value;
      if (!S.dirty) { regen(); showDraft(true); } else showDraft(false);
    });
    bind('fName', 'name'); bind('fPhone', 'phone'); bind('fSender', 'sender'); bind('fRef', 'ref');
    $('draftBody').addEventListener('input', () => { S.dirty = true; $('dReset').hidden = false; showDraft(false); });
    $('dReset').onclick = () => { regen(); showDraft(true); };
    $('dCopy').onclick = () => copyText($('draftBody').value, 'Reply copied');
    $('dMail').onclick = () => { location.href = 'mailto:?subject=' + encodeURIComponent(currentDraft().subject) + '&body=' + encodeURIComponent($('draftBody').value); };
    $('dDown').onclick = () => download('Subject: ' + currentDraft().subject + '\n\n' + $('draftBody').value + '\n', 'reply-' + S.no + '.txt', 'text/plain');
    showDraft(true);
  }

  /* summary, clipboard, files, speech */
  function summaryText() {
    const { r, stakes: st, trust, no } = S;
    const L = ['PLAINLY CASE ' + no, '', (trust.verdict === 'warning' ? 'LIKELY SCAM. ' : '') + 'Stakes: ' + st.level + ' (' + st.score + '/100). ' + (trust.verdict === 'warning' ? 'Do not pay or share details; check with the real organization using a number you find yourself.' : st.advice), ''];
    if (r.deadlines.length) { L.push('Dates:'); r.deadlines.forEach((d) => L.push('- ' + d.label + ' (' + d.when + ')')); L.push(''); }
    if (r.relDeadlines.length) { L.push('Time limits: ' + r.relDeadlines.map((d) => d.raw).join('; '), ''); }
    if (r.actions.length) { L.push('What to do:'); r.actions.forEach((a) => L.push('- ' + a)); L.push(''); }
    if (r.consequences.length) { L.push('If nothing happens:'); r.consequences.forEach((a) => L.push('- ' + a)); L.push(''); }
    if (r.amounts.length) L.push('Amounts: ' + [...new Set(r.amounts.map((a) => a.amount))].join(', '), '');
    L.push('Plainly is a reading aid, not legal advice. Check the original letter.');
    return L.join('\n');
  }
  async function copyText(text, okMsg) {
    try { await navigator.clipboard.writeText(text); say(okMsg); }
    catch (e) {
      const ta = document.createElement('textarea');
      ta.value = text; document.body.appendChild(ta); ta.select();
      try { document.execCommand('copy'); say(okMsg); } catch (e2) { say('Could not copy'); }
      ta.remove();
    }
  }
  function download(text, name, type) {
    const url = URL.createObjectURL(new Blob([text], { type: type + ';charset=utf-8' }));
    const a = document.createElement('a');
    a.href = url; a.download = name; document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
  }
  function stopSpeech() { if ('speechSynthesis' in window) speechSynthesis.cancel(); const b = $('listen'); if (b) b.textContent = '🔊 Read aloud'; }
  function toggleSpeech() {
    if (!('speechSynthesis' in window)) { say('Read aloud is not supported in this browser'); return; }
    if (speechSynthesis.speaking) { stopSpeech(); return; }
    const u = new SpeechSynthesisUtterance(summaryText().replace(/^- /gm, '').replace(/\n+/g, '. '));
    u.rate = 0.95;
    u.onend = u.onerror = () => { const b = $('listen'); if (b) b.textContent = '🔊 Read aloud'; };
    $('listen').textContent = '⏹ Stop';
    speechSynthesis.speak(u);
  }

  /* term tooltips */
  function showTip(el) {
    tip.textContent = el.dataset.def; tip.hidden = false;
    const r = el.getBoundingClientRect(), t = tip.getBoundingClientRect();
    tip.style.left = Math.min(Math.max(8, r.left + r.width / 2 - t.width / 2), innerWidth - t.width - 8) + 'px';
    let top = r.bottom + 8; if (top + t.height > innerHeight - 8) top = r.top - t.height - 8;
    tip.style.top = top + 'px';
  }
  const hideTip = () => { tip.hidden = true; };
  caseEl.addEventListener('mouseover', (e) => { const t = e.target.closest('.term'); if (t) showTip(t); });
  caseEl.addEventListener('mouseout', (e) => { if (e.target.closest('.term')) hideTip(); });
  caseEl.addEventListener('focusin', (e) => { const t = e.target.closest('.term'); if (t) showTip(t); });
  caseEl.addEventListener('focusout', hideTip);
  caseEl.addEventListener('click', (e) => { const t = e.target.closest('.term'); if (t) showTip(t); else hideTip(); });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') hideTip(); });
  window.addEventListener('scroll', hideTip, { passive: true });
})();
