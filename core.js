/*
 * Plainly core engine — pure functions, no DOM, no network.
 * Turns the text of an official letter into: a plain-language rewrite,
 * deadlines, amounts, contacts, a to-do list, consequences, a glossary
 * and before/after reading-level scores.
 */
(function (root) {
  'use strict';

  const esc = (s) =>
    String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const reEsc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const cap = (s) => (s ? s[0].toUpperCase() + s.slice(1) : s);
  const wordCount = (s) => (s.trim() ? s.trim().split(/\s+/).length : 0);

  /* ---------- 1. Word swaps: formal phrase -> everyday phrase ---------- */
  const SWAPS = [
    ['in order to', 'to'], ['prior to', 'before'], ['subsequent to', 'after'], ['pursuant to', 'under'],
    ['in the event that', 'if'], ['in the event of', 'if there is'], ['with regard to', 'about'],
    ['with respect to', 'about'], ['regarding', 'about'], ['concerning', 'about'], ['commence', 'start'],
    ['terminate', 'end'], ['terminated', 'ended'], ['utilize', 'use'], ['obtain', 'get'],
    ['additional', 'more'], ['approximately', 'about'], ['sufficient', 'enough'],
    ['demonstrate', 'show'], ['notify', 'tell'], ['notifies', 'tells'], ['reside', 'live'],
    ['purchase', 'buy'], ['endeavor', 'try'], ['remit', 'pay'], ['remittance', 'payment'], ['forthwith', 'right away'],
    ['hereby', ''], ['aforementioned', 'earlier-mentioned'], ['at your earliest convenience', 'as soon as you can'],
    ['is required to', 'must'], ['are required to', 'must'], ['shall', 'must'], ['a number of', 'several'],
    ['in excess of', 'above'], ['is unable to', 'cannot'], ['are unable to', 'cannot'],
    ['due to the fact that', 'because'], ['for the purpose of', 'to'], ['at this time', 'now'],
    ['currently', 'now'], ['in accordance with', 'following'], ['subsequently', 'later'],
    ['thereafter', 'after that'], ['via', 'by'], ['furnish', 'give'], ['inquire', 'ask'], ['inquiries', 'questions'],
    ['modify', 'change'], ['reimburse', 'pay back'], ['expedite', 'speed up'], ['ascertain', 'find out'],
    ['disclose', 'share'], ['rendered', 'done'], ['verification of', 'proof of'], ['documentation of', 'documents showing'], ['documentation', 'documents'],
    ['discontinuation', 'end'], ['commencement', 'start'], ['may be directed to', 'can be sent to'],
    ['you are advised to', 'you should'], ['is hereby', 'is'], ['upon receipt of', 'when you get'],
    ['in lieu of', 'instead of'], ['each and every', 'every'], ['null and void', 'no longer valid'],
  ];
  const SWAP_RES = SWAPS.slice()
    .sort((a, b) => b[0].length - a[0].length)
    .map(([t, r]) => [new RegExp('\\b' + reEsc(t) + '\\b', 'gi'), r]);

  function matchCase(found, rep) {
    if (!rep) return '';
    if (found.length > 3 && found === found.toUpperCase()) return rep.toUpperCase();
    return found[0] === found[0].toUpperCase() ? cap(rep) : rep;
  }

  /* Split very long sentences at natural joints. */
  function splitLong(t) {
    if (wordCount(t) <= 26) return t;
    const joint = /(;\s+|,\s+and\s+|,\s+but\s+|,\s+which\s+)/g;
    let m;
    while ((m = joint.exec(t))) {
      const left = t.slice(0, m.index);
      const right = t.slice(m.index + m[0].length);
      if (wordCount(left) < 7 || wordCount(right) < 7) continue;
      const sep = m[0].trim().replace(/^,\s*/, '');
      let next;
      if (sep === ';' || sep === 'and') {
        if (sep === 'and' && !/^(you|your|we|the|this|these|it|if|any|failure|payment|a|an|all|our|they|a)\b/i.test(right)) continue;
        next = cap(right);
      } else if (sep === 'but') next = 'But ' + right;
      else next = 'This ' + right;
      return left.replace(/[;,]\s*$/, '') + '. ' + splitLong(next);
    }
    return t;
  }

  function countSwaps(text) {
    let n = 0;
    for (const [re] of SWAP_RES) n += (text.match(re) || []).length;
    return n;
  }

  function simplify(sentence) {
    let t = sentence;
    for (const [re, rep] of SWAP_RES) t = t.replace(re, (m) => matchCase(m, rep));
    t = t.replace(/\s{2,}/g, ' ').replace(/\s+([,.;:])/g, '$1').replace(/^[,;\s]+/, '').trim();
    return splitLong(cap(t));
  }

  /* ---------- 2. Terms we keep but explain ---------- */
  const TERMS = [
    ['delinquen(?:t|cy)', 'Behind on payments.', 'delinquent'],
    ['arrears', 'Money you owe that is past its due date.', 'arrears'],
    ['pay or quit|notice to quit', 'A notice that says: pay what you owe, or move out.', 'pay or quit'],
    ['evict(?:ion|ed|ing)?(?: proceedings)?', 'A legal process to make you leave your home. A court is normally involved, so it does not happen instantly.', 'eviction'],
    ['liens?', 'A legal claim on your property until a debt is paid.', 'lien'],
    ['garnish(?:ment|ed)?', 'Taking money straight from your paycheck or bank account to pay a debt.', 'garnishment'],
    ['default', 'Not paying or not doing something an agreement requires.', 'default'],
    ['cure', 'Fix the problem, for example by paying what is owed.', 'cure'],
    ['vacate', 'Move out.', 'vacate'],
    ['lessor', 'The landlord (the person or company renting the place to you).', 'lessor'],
    ['lessee', 'The tenant (the person renting the place).', 'lessee'],
    ['tenancy', 'The time you rent a place.', 'tenancy'],
    ['premises', 'The home or property.', 'premises'],
    ['deductible', 'What you pay yourself before insurance starts paying.', 'deductible'],
    ['co-?pay(?:ment)?', 'A fixed fee you pay for a visit or a medicine.', 'copay'],
    ['co-?insurance', 'A share (a percentage) of the cost that you pay after the deductible.', 'coinsurance'],
    ['premium', 'The regular amount you pay to keep insurance.', 'premium'],
    ['explanation of benefits', 'A statement from your insurer showing what it covered. It is not a bill.', 'explanation of benefits'],
    ['out-of-network', 'A provider that has no deal with your insurer, so you may pay more.', 'out-of-network'],
    ['prior authorization', 'Approval your insurer must give before a service.', 'prior authorization'],
    ['adjudicat(?:ed|ion)', 'The insurer’s final decision on a claim.', 'adjudicated'],
    ['claims?', 'A request to your insurer to pay for care.', 'claim'],
    ['appeals?', 'A formal request to change a decision.', 'appeal'],
    ['recertification', 'Proving again that you still qualify.', 'recertification'],
    ['eligibility', 'Whether you qualify.', 'eligibility'],
    ['ineligib(?:le|ility)', 'Not qualifying for the benefit.', 'ineligible'],
    ['determination', 'An official decision.', 'determination'],
    ['sanctions?', 'A penalty, such as reduced or stopped benefits.', 'sanction'],
    ['overpayment', 'Money paid to you that the agency says you should not have received.', 'overpayment'],
    ['notwithstanding', 'Even though; in spite of.', 'notwithstanding'],
    ['hereinafter', 'From this point on.', 'hereinafter'],
    ['accrue[ds]?', 'Built up over time, for example interest or fees.', 'accrued'],
    ['principal', 'The original amount owed, before interest and fees.', 'principal'],
    ['waive[ds]?|waiver', 'Give up a right, or cancel a fee.', 'waive'],
    ['liable|liability', 'Legally responsible, so you may have to pay.', 'liable'],
    ['statute', 'A law.', 'statute'],
    ['jurisdiction', 'The area or court that has legal authority.', 'jurisdiction'],
    ['plaintiff', 'The person or company that starts a lawsuit.', 'plaintiff'],
    ['defendant', 'The person or company being sued.', 'defendant'],
    ['summons', 'An official notice that you must respond to a court case.', 'summons'],
    ['collections?', 'A company paid to collect debts. It can hurt your credit.', 'collections'],
    ['balance due', 'The amount you still owe.', 'balance due'],
    ['disconnection', 'Having a service (power, water, phone) turned off.', 'disconnection'],
    ['reinstatement', 'Getting something turned back on, like service or benefits.', 'reinstatement'],
  ].map(([src, def, label]) => ({ src, def, label, own: new RegExp('^(?:' + src + ')$', 'i') }));
  const TERM_RE = new RegExp(
    '\\b(?:' + TERMS.slice().sort((a, b) => b.src.length - a.src.length).map((t) => t.src).join('|') + ')\\b',
    'gi'
  );

  /** Escape a plain sentence and wrap known terms. `found` is a Map label->def. */
  function highlight(plain, found) {
    const stash = [];
    const hold = (html) => '\u0001' + (stash.push(html) - 1) + '\u0002';
    // pass 1: explained terms, parked behind placeholders so later passes cannot touch them
    let out = esc(plain).replace(TERM_RE, (m) => {
      const t = TERMS.find((x) => x.own.test(m));
      if (!t) return m;
      if (found) found.set(t.label, t.def);
      return hold('<span class="term" tabindex="0" role="button" data-def="' + esc(t.def) + '">' + m + '</span>');
    });
    // pass 2: money and dates get a highlighter mark
    out = out.replace(MONEY_RE, (m) => hold('<mark class="m-money">' + m + '</mark>'));
    out = out.replace(DATE_RE, (m) => hold('<mark class="m-date">' + m + '</mark>'));
    return out.replace(/\u0001(\d+)\u0002/g, (_, i) => stash[+i]);
  }

  /* ---------- 3. Sentences ---------- */
  function splitSentences(text) {
    const paragraphs = text.replace(/\r/g, '').split(/\n\s*\n/).map((p) => p.trim()).filter(Boolean);
    return paragraphs.map((p) => {
      // join soft-wrapped lines; keep real line breaks (labels, lists) as their own lines
      const joined = p.replace(/([^.!?:\n])\n(?=[a-z(])/g, '$1 ').replace(/,\n/g, ', ');
      const out = [];
      for (const line of joined.split('\n')) {
        const l = line.trim();
        if (!l) continue;
        l.split(/(?<=[.!?])\s+(?=[A-Z0-9"“(])/).forEach((s, i) => {
          if (s.trim()) out.push({ t: s.trim(), br: i === 0 });
        });
      }
      return out;
    });
  }

  /* ---------- 4. Dates ---------- */
  const MONTHS = { jan: 0, feb: 1, mar: 2, apr: 3, may: 4, jun: 5, jul: 6, aug: 7, sep: 8, oct: 9, nov: 10, dec: 11 };
  const MON = 'Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|June?|July?|Aug(?:ust)?|Sept?(?:ember)?|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?';
  // month-first ("December 2, 2026"), numeric ("12/02/2026"), day-first ("2 December 2026")
  const DATE_RE = new RegExp(
    '\\b(' + MON + ')\\.?\\s+(\\d{1,2})(?:st|nd|rd|th)?(?:,?\\s+(\\d{4}))?\\b' +
    '|\\b(\\d{1,2})\\/(\\d{1,2})\\/(\\d{2,4})\\b' +
    '|\\b(\\d{1,2})(?:st|nd|rd|th)?\\s+(?:of\\s+)?(' + MON + ')\\b\\.?(?:,?\\s+(\\d{4}))?', 'g');
  const NUMWORDS = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, ten: 10, fourteen: 14, fifteen: 15, twenty: 20, thirty: 30, sixty: 60, ninety: 90 };
  const REL_RE =
    /\bwithin\s+(?:(\d{1,3})|(one|two|three|four|five|six|seven|ten|fourteen|fifteen|twenty|thirty|sixty|ninety))\s*(?:\(\d+\)\s*)?(business\s+|calendar\s+|working\s+)?(days?|weeks?|months?)\b/gi;
  const DEADLINE_CUE = /\b(by|before|no later than|due|deadline|expire[sd]?|until|on or before|hearing|appointment|appear|scheduled|last day|ends?)\b/i;
  const startOfDay = (d) => new Date(d.getFullYear(), d.getMonth(), d.getDate());

  function findDates(s, now) {
    const today = startOfDay(now);
    const out = [];
    DATE_RE.lastIndex = 0;
    let m;
    while ((m = DATE_RE.exec(s))) {
      let y, mo, d;
      if (m[1]) {
        mo = MONTHS[m[1].slice(0, 3).toLowerCase()];
        d = +m[2];
        y = m[3] ? +m[3] : null;
      } else if (m[7]) {
        d = +m[7];
        mo = MONTHS[m[8].slice(0, 3).toLowerCase()];
        y = m[9] ? +m[9] : null;
      } else {
        mo = +m[4] - 1;
        d = +m[5];
        y = +m[6];
        if (y < 100) y += 2000;
        if (mo > 11 && d <= 12) { const t = mo + 1; mo = d - 1; d = t; } // 25/12/2026 is day/month
        if (mo > 11) continue;
      }
      if (d < 1 || d > 31) continue;
      let date;
      if (y == null) {
        date = new Date(today.getFullYear(), mo, d);
        if (date < new Date(today.getTime() - 60 * 864e5)) date = new Date(today.getFullYear() + 1, mo, d);
      } else date = new Date(y, mo, d);
      if (date.getMonth() !== mo) continue; // e.g. Feb 30
      out.push({ raw: m[0], date, days: Math.round((date - today) / 864e5) });
    }
    return out;
  }

  function findRelative(s) {
    const out = [];
    REL_RE.lastIndex = 0;
    let m;
    while ((m = REL_RE.exec(s))) {
      const n = m[1] ? +m[1] : NUMWORDS[m[2].toLowerCase()];
      const unit = m[4].toLowerCase().replace(/s$/, '');
      out.push({ raw: m[0], n, unit, kind: (m[3] || '').trim().toLowerCase() });
    }
    return out;
  }

  /* ---------- 5. Money & contacts ---------- */
  const MONEY_RE = /\$\s?\d[\d,]*(?:\.\d{2})?/g;
  const PHONE_RE = /(?:\+?1[\s.-]?)?\(?\d{3}\)?[\s.-]\d{3}[\s.-]\d{4}\b/g;
  const EMAIL_RE = /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g;
  const URL_RE = /\b(?:https?:\/\/|www\.)[^\s<>"']+/gi;

  function findContacts(text) {
    const phones = new Map(), emails = new Map(), urls = new Map();
    for (const m of text.match(PHONE_RE) || []) phones.set(m.replace(/\D/g, ''), m.trim());
    for (const m of text.match(EMAIL_RE) || []) emails.set(m.toLowerCase(), m);
    for (const raw of text.match(URL_RE) || []) {
      const clean = raw.replace(/[.,;:)]+$/, '');
      try {
        const u = new URL(/^https?:/i.test(clean) ? clean : 'https://' + clean);
        if (u.protocol === 'http:' || u.protocol === 'https:') urls.set(u.href, clean);
      } catch (e) { /* ignore malformed */ }
    }
    return {
      phones: [...phones].map(([digits, label]) => ({ digits, label })),
      emails: [...emails].map(([, label]) => ({ label })),
      urls: [...urls].map(([href, label]) => ({ href, label })),
    };
  }

  /* ---------- 6. Readability (Flesch–Kincaid grade) ---------- */
  function syllables(word) {
    let w = word.toLowerCase().replace(/[^a-z]/g, '');
    if (!w) return 0;
    if (w.length <= 3) return 1;
    w = w.replace(/(?:[^laeiouy]es|ed|[^laeiouy]e)$/, '').replace(/^y/, '');
    const m = w.match(/[aeiouy]{1,2}/g);
    return m ? m.length : 1;
  }
  function readability(text) {
    const words = text.match(/[A-Za-z][A-Za-z'’-]*/g) || [];
    const sentences = text.split(/(?<=[.!?])\s+|\n+/).filter((s) => /[A-Za-z]/.test(s)).length || 1;
    if (!words.length) return { grade: 0, words: 0, sentences: 0, avg: 0 };
    const syl = words.reduce((n, w) => n + syllables(w), 0);
    const grade = 0.39 * (words.length / sentences) + 11.8 * (syl / words.length) - 15.59;
    return { grade: Math.max(0, Math.round(grade * 10) / 10), words: words.length, sentences, avg: Math.round((words.length / sentences) * 10) / 10 };
  }
  function gradeLabel(g) {
    if (g <= 6) return 'Easy to read';
    if (g <= 9) return 'Fairly easy';
    if (g <= 12) return 'Hard';
    return 'Very hard';
  }

  /* ---------- 7. Document type ---------- */
  const DOC_TYPES = [
    ['housing / rent', /\b(tenant|landlord|lessor|lessee|rent|lease|evict\w*|premises|tenancy)\b/gi],
    ['benefits / government assistance', /\b(benefits|eligib\w*|recertif\w*|caseworker|case number|household|snap|medicaid|food assistance|county)\b/gi],
    ['medical / insurance', /\b(patient|provider|deductible|co-?pay|claim|insurance|explanation of benefits|out-of-network|plan paid)\b/gi],
    ['debt / taxes', /\b(creditor|collections?|tax|irs|balance due|garnish\w*|lien|debt)\b/gi],
    ['utility / service', /\b(utility|disconnection|kwh|meter|service address|account number)\b/gi],
    ['court / legal', /\b(court|plaintiff|defendant|summons|hearing|judgment|attorney)\b/gi],
  ];
  function detectType(text) {
    let best = null, bestN = 0;
    for (const [name, re] of DOC_TYPES) {
      const n = (text.match(re) || []).length;
      if (n > bestN) { best = name; bestN = n; }
    }
    return bestN >= 2 ? best : null;
  }

  /* ---------- 8. Classification ---------- */
  const ACTION_RE = /\b(must|required|need(?:s)? to|please|should|submit|provide|return|bring|call|contact|pay|send|mail|sign|respond|appear|complete|attend|upload|reply|visit)\b|\byou (?:may|can) (?:file|appeal|request|ask|call|apply|contact|dispute)\b/i;
  const CONSEQUENCE_RE = /\b(failure to|fail(?:s|ed)? to|if you do not|if you don't|will be (?:terminated|closed|denied|ended)|terminat\w*|evict\w*|forfeit\w*|penalt\w*|collections?|suspend\w*|lose|loss of|legal action|garnish\w*|lien|discontinu\w*|ineligib\w*|removal|sheriff|liable)\b/i;
  const HELP_RE = /\b(error|mistake|disagree|appeal|payment (?:plan|arrangement)|questions?)\b/i;

  const fmtDate = (d) => d.toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' });
  function daysText(n) {
    if (n < 0) return Math.abs(n) === 1 ? 'yesterday' : Math.abs(n) + ' days ago';
    if (n === 0) return 'today';
    if (n === 1) return 'tomorrow';
    return 'in ' + n + ' days';
  }

  /* ---------- 9. Main entry ---------- */
  function analyze(rawText, now) {
    now = now || new Date();
    const text = String(rawText || '').slice(0, 30000).trim();
    const paras = splitSentences(text);
    const found = new Map();
    const deadlines = [], otherDates = [], relDeadlines = [], amounts = [], actions = [], consequences = [];
    const seen = { dl: new Set(), od: new Set(), rel: new Set(), amt: new Set() };
    const paragraphs = [];
    const plainParts = [];

    for (const para of paras) {
      const out = [];
      const plainPara = [];
      for (const { t: orig, br } of para) {
        const plain = simplify(orig);
        plainPara.push(plain);
        const isConseq = CONSEQUENCE_RE.test(orig);
        const isHeading = orig === orig.toUpperCase() && /[A-Z]/.test(orig);
        const isAction = !isConseq && !isHeading && wordCount(orig) >= 4 && ACTION_RE.test(orig);
        const kind = isConseq ? 'warn' : isAction ? 'act' : '';
        const html = highlight(plain, found);
        out.push({ orig, plain, html, kind, br });

        if (isConseq && wordCount(orig) >= 4) consequences.push(plain);
        if (isAction) actions.push(plain);

        const cued = DEADLINE_CUE.test(orig);
        for (const d of findDates(orig, now)) {
          const key = d.date.getTime() + (cued ? 'c' : 'o');
          if (cued) { if (!seen.dl.has(d.date.getTime())) { seen.dl.add(d.date.getTime()); deadlines.push({ ...d, label: fmtDate(d.date), when: daysText(d.days), context: plain }); } }
          else if (!seen.od.has(key) && !seen.dl.has(d.date.getTime())) { seen.od.add(key); otherDates.push({ ...d, label: fmtDate(d.date), when: daysText(d.days), context: plain }); }
        }
        for (const r of findRelative(orig)) {
          const key = r.raw.toLowerCase();
          if (!seen.rel.has(key)) { seen.rel.add(key); relDeadlines.push({ ...r, context: plain }); }
        }
        for (const a of orig.match(MONEY_RE) || []) {
          const key = a.replace(/\s/g, '') + '|' + plain;
          if (!seen.amt.has(key)) { seen.amt.add(key); amounts.push({ amount: a.replace(/\s/g, ''), context: plain }); }
        }
      }
      paragraphs.push(out);
      plainParts.push(plainPara.join('\n'));
    }

    // Some dates in the letter are cued deadlines; remove from "other" if also a deadline
    const dl = deadlines.sort((a, b) => a.date - b.date);
    const od = otherDates.filter((o) => !dl.some((d) => d.date.getTime() === o.date.getTime()));
    const plainText = plainParts.join('\n\n');
    const before = readability(text);
    const after = readability(plainText);
    const upcoming = dl.filter((d) => d.days >= 0);

    return {
      empty: !text,
      type: detectType(text),
      paragraphs,
      deadlines: dl,
      otherDates: od,
      relDeadlines,
      amounts,
      actions,
      consequences,
      contacts: findContacts(text),
      glossary: [...found].map(([label, def]) => ({ label, def })),
      readability: { before, after, beforeLabel: gradeLabel(before.grade), afterLabel: gradeLabel(after.grade) },
      soonest: upcoming[0] || null,
      swapsMade: countSwaps(text) - countSwaps(plainText),
      hasHelpHint: HELP_RE.test(text),
      nonEnglish: (() => {
        const letters = (text.match(/\p{L}/gu) || []).length;
        return letters > 12 && (text.match(/[A-Za-z]/g) || []).length / letters < 0.6;
      })(),
      plainText,
    };
  }

  const api = { analyze, simplify, highlight, readability, syllables, findDates, findRelative, findContacts, splitSentences, splitLong, esc, fmtDate, daysText, gradeLabel };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.Plainly = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
