/*
 * Plainly "case file" layer: everything that goes beyond explaining a letter.
 *   stakes()      how much is riding on this letter, with the reasons
 *   redFlags()    common scam signals
 *   caseInfo()    sender / reference / recipient guesses
 *   buildTimeline() dates laid out on a rail
 *   drafts()      reply letters pre-filled from the letter
 *   toICS()       calendar reminders
 * Pure functions, no DOM, no network.
 */
(function (root) {
  'use strict';
  const P = root.Plainly || (typeof require !== 'undefined' ? require('./core.js') : null);

  const money = (s) => parseFloat(String(s).replace(/[$,\s]/g, '')) || 0;
  const fmtMoney = (n) => '$' + n.toLocaleString('en-US', { minimumFractionDigits: n % 1 ? 2 : 0, maximumFractionDigits: 2 });
  const startOfDay = (d) => new Date(d.getFullYear(), d.getMonth(), d.getDate());

  /* ---------- relative deadlines ---------- */
  function relDays(rel) {
    return rel.unit === 'week' ? rel.n * 7 : rel.unit === 'month' ? rel.n * 30 : rel.n;
  }
  function addRel(date, rel) {
    const d = startOfDay(date);
    if (rel.unit === 'day') {
      if (rel.kind === 'business' || rel.kind === 'working') {
        let n = rel.n;
        while (n > 0) { d.setDate(d.getDate() + 1); const w = d.getDay(); if (w !== 0 && w !== 6) n--; }
      } else d.setDate(d.getDate() + rel.n);
    } else if (rel.unit === 'week') d.setDate(d.getDate() + rel.n * 7);
    else d.setMonth(d.getMonth() + rel.n);
    return d;
  }

  /* ---------- stakes ---------- */
  function stakes(r, text) {
    const factors = [];
    let score = 0;
    const add = (pts, why) => { score += pts; factors.push({ pts, why }); };
    const up = r.deadlines.filter((d) => d.days >= 0);
    if (up.length) {
      const d = up[0].days;
      add(d <= 2 ? 38 : d <= 7 ? 30 : d <= 14 ? 18 : 8, d === 0 ? 'A deadline is today' : 'The soonest deadline is ' + P.daysText(d));
    } else if (r.deadlines.length) add(22, 'A date in the letter has already passed');
    else if (r.relDeadlines.length) {
      const n = Math.min(...r.relDeadlines.map(relDays));
      add(n <= 10 ? 24 : n <= 30 ? 14 : 8, 'You have a limited window (' + r.relDeadlines[0].raw.replace(/^within /i, '') + ')');
    }
    if (/\b(evict\w*|sheriff|removal|lock-?out|foreclos\w*)\b/i.test(text)) add(24, 'It mentions losing your home');
    if (/\b(court|lawsuit|judgment|summons|legal action|garnish\w*|lien|arrest\w*|warrant)\b/i.test(text)) add(16, 'Legal action is mentioned');
    if (/\b(terminat\w*|discontinu\w*|ineligib\w*|denied|suspend\w*|forfeit\w*|lose|loss of|disconnect\w*)\b/i.test(text)) add(16, 'You could lose a benefit or service');
    if (/\b(collections?|late fees?|penalt\w*|interest|overdue)\b/i.test(text)) add(8, 'Fees or collections are mentioned');
    const biggest = r.amounts.reduce((m, a) => Math.max(m, money(a.amount)), 0);
    if (biggest >= 1000) add(12, 'Over ' + fmtMoney(1000) + ' is involved (' + fmtMoney(biggest) + ')');
    else if (biggest >= 250) add(8, fmtMoney(biggest) + ' is involved');
    else if (biggest > 0) add(3, 'A small amount is involved (' + fmtMoney(biggest) + ')');
    score = Math.max(5, Math.min(100, score));
    const level = score < 25 ? 'Low' : score < 50 ? 'Moderate' : score < 75 ? 'High' : 'Critical';
    const advice = {
      Low: 'Nothing here looks urgent. Read it, note the dates, and file it.',
      Moderate: 'Worth dealing with this week. Start with the first item on your list.',
      High: 'Act soon. Do the first step today and get help if anything is unclear.',
      Critical: 'Act now. Call the sender today, and consider a local legal aid or community help line.',
    }[level];
    return { score, level, advice, factors };
  }

  /* ---------- scam signals ---------- */
  const FLAG_RULES = [
    ['high', /\b(gift ?cards?|itunes|google play card|prepaid (?:debit )?cards?|crypto(?:currency)?|bitcoin|western union|moneygram)\b/i, 'Asks for an unusual way to pay', 'Real agencies, landlords and insurers do not demand gift cards, crypto or money-transfer services.'],
    ['med', /\b(wire (?:transfer|the money)|cash ?app|zelle|venmo)\b/i, 'Asks you to pay by a transfer app', 'Some real businesses accept these, but scammers love them because payments cannot be reversed. Check first.'],
    ['high', /\b(arrest(?:ed)?|warrant|jail|prison|deport(?:ed|ation)?)\b/i, 'Threatens arrest or deportation', 'Bills and benefit letters do not threaten arrest. (A real court document might mention a warrant, so check it with the court.)'],
    ['high', /\b(do not (?:tell|share|discuss)|keep (?:this )?(?:confidential|secret)|don'?t tell anyone)\b/i, 'Tells you to keep it secret', 'Scammers isolate people. A real notice never asks you to hide it from family or advisors.'],
    ['high', /\b(social security number|ssn|password|pin(?: number)?|one[- ]time (?:code|password)|otp|verification code|full card number|cvv|bank login)\b/i, 'Mentions private codes or numbers', 'If it asks you to send these, do not. Real organizations do not ask for passwords or codes in a letter or text.'],
    ['high', /\b(you(?:'ve| have) (?:won|been selected)|lottery|claim your (?:prize|reward))\b/i, 'Promises a prize', 'Unexpected prizes are a classic scam.'],
    ['med', /\b(act now|immediately|within (?:24|48) hours|final notice|last warning|right away|urgent(?:ly)?)\b/i, 'Pressure to act very fast', 'Urgency stops you from checking. Real notices can be urgent too, so verify before you pay.'],
    ['med', /\b(click (?:the |this |on )?link|verify your (?:account|identity)|confirm your (?:account|identity|details)|update your (?:payment|billing|account))\b/i, 'Asks you to click and confirm details', 'Go to the organization’s website by typing its address yourself, not through a link.'],
    ['med', /@(?:gmail|yahoo|hotmail|outlook|aol|proton)\.(?:com|me)\b/i, 'Contact email is a free personal address', 'Agencies and companies normally use their own domain.'],
    ['low', /\bdear (?:customer|user|member|account holder|valued)\b/i, 'Does not use your name', 'Generic greetings are common in mass scams (and in some real mailings).'],
  ];
  function redFlags(text) {
    const flags = [];
    for (const [level, re, title, why] of FLAG_RULES) {
      const m = text.match(re);
      if (m) flags.push({ level, title, why, match: m[0] });
    }
    const urls = text.match(/\b(?:https?:\/\/|www\.)[^\s<>"']+/gi) || [];
    for (const u of urls) {
      if (/(?:bit\.ly|tinyurl\.com|t\.co|goo\.gl|cutt\.ly|rb\.gy|is\.gd)\//i.test(u) || /^(?:https?:\/\/)?\d{1,3}(?:\.\d{1,3}){3}/.test(u)) {
        flags.push({ level: 'med', title: 'A link hides where it goes', why: 'Shortened links and raw numbers can hide a fake site.', match: u });
        break;
      }
    }
    if (/\bhttp:\/\//i.test(text)) flags.push({ level: 'low', title: 'A link is not secure', why: 'Real payment pages use https.', match: 'http://' });
    const pts = flags.reduce((n, f) => n + (f.level === 'high' ? 3 : f.level === 'med' ? 2 : 1), 0);
    const payFlag = flags.some((f) => f.title === 'Asks for an unusual way to pay');
    const verdict = pts === 0 ? 'clear' : pts >= 4 || payFlag ? 'warning' : 'check';
    const headline = {
      clear: 'No common scam signs found',
      check: 'A few things to double-check',
      warning: 'Several scam warning signs',
    }[verdict];
    const detail = {
      clear: 'That does not prove the letter is real. Confirm it with a phone number you look up yourself.',
      check: 'Verify the sender before you pay or share anything.',
      warning: 'Do not pay or share any details yet. Contact the organization using a number you find yourself.',
    }[verdict];
    return { verdict, headline, detail, flags };
  }

  /* ---------- who / what ---------- */
  const GENERIC_NAMES = /^(tenant|customer|sir|madam|resident|member|applicant|patient|occupant|occupants|friend|user|sir\/madam)$/i;
  function caseInfo(text, now) {
    const lines = text.split(/\r?\n/).map((s) => s.trim()).filter(Boolean);
    const refs = [];
    const refRe = /\b(case|account|reference|ref|claim|file|member|policy|invoice)\s*(?:number|no\.?|#|id)\s*[:#]?\s*([A-Z0-9][A-Z0-9-]{3,})/gi;
    let m;
    while ((m = refRe.exec(text))) refs.push({ label: m[1][0].toUpperCase() + m[1].slice(1).toLowerCase(), value: m[2] });

    let recipient = '';
    const lab = text.match(/^(?:to|patient|name|tenant|resident|attn|attention)\s*:\s*(.+)$/im);
    if (lab) recipient = lab[1].split(/\s+and\s+|,/i)[0].trim();
    if (!recipient) {
      const dear = text.match(/^dear\s+((?:mr\.?|mrs\.?|ms\.?|dr\.?)?\s*[A-Z][a-z]+(?:\s+[A-Z][a-z]+)?)\s*[,:]/m);
      if (dear && !GENERIC_NAMES.test(dear[1].trim())) recipient = dear[1].trim();
    }

    let sender = '';
    const from = text.match(/^(?:from|provider|sender|issued by)\s*:\s*(.+)$/im);
    if (from) sender = from[1].replace(/\(.*?\)/g, '').trim();
    if (!sender) {
      const sig = lines.findIndex((l) => /^(sincerely|regards|best regards|respectfully|yours (?:truly|sincerely)),?$/i.test(l));
      if (sig >= 0 && lines[sig + 1]) sender = lines[sig + 1];
    }
    if (!sender) {
      const org = lines.slice(0, 6).find((l) => /\b(county|department|services|management|insurance|bank|center|hospital|agency|authority|office|company|council|utility|electric|water|gas)\b/i.test(l) && l.length < 70);
      if (org) sender = org.replace(/\b([A-Z])([A-Z]+)\b/g, (_, a, b) => a + b.toLowerCase());
    }

    let letterDate = null, letterDateRaw = '';
    const dl = lines.find((l) => /^date\s*:/i.test(l));
    if (dl) {
      const d = P.findDates(dl.replace(/^date\s*:/i, ''), now || new Date())[0];
      if (d) { letterDate = d.date; letterDateRaw = d.raw; }
    }
    return { sender, recipient, refs, letterDate, letterDateRaw };
  }

  function caseNumber(text) {
    let h = 7;
    for (let i = 0; i < text.length; i++) h = (h * 31 + text.charCodeAt(i)) >>> 0;
    return 'PL-' + String(1000 + (h % 9000));
  }

  /* ---------- timeline ---------- */
  function buildTimeline(r, letterDate, now) {
    now = startOfDay(now || new Date());
    const items = [{ kind: 'today', date: now, days: 0, label: 'Today', text: '' }];
    for (const d of r.deadlines) items.push({ kind: 'deadline', date: startOfDay(d.date), days: d.days, label: d.label, text: d.context });
    if (letterDate) {
      for (const rel of r.relDeadlines) {
        const due = addRel(letterDate, rel);
        items.push({ kind: 'estimate', date: due, days: Math.round((due - now) / 864e5), label: P.fmtDate(due), text: 'Estimated: ' + rel.raw + ' counted from ' + P.fmtDate(letterDate) });
      }
    }
    items.sort((a, b) => a.date - b.date);
    const min = items[0].date.getTime(), max = items[items.length - 1].date.getTime();
    const span = Math.max(1, max - min);
    items.forEach((it, i) => {
      it.pct = items.length === 1 ? 50 : 4 + ((it.date.getTime() - min) / span) * 92;
      it.lane = i % 3;
    });
    return items;
  }

  /* ---------- reply drafts ---------- */
  function amountDue(r) {
    let best = 0;
    for (const a of r.amounts) if (/\b(balance|owe|owed|due|pay|payment)\b/i.test(a.context)) best = Math.max(best, money(a.amount));
    return best;
  }

  function drafts(r, info, text, v) {
    v = v || {};
    const name = v.name || '[your name]';
    const phone = v.phone || '[your phone number]';
    const to = v.sender || info.sender || '[name of the sender]';
    const ref = v.ref || (info.refs[0] && info.refs[0].value) || '';
    const noticeDate = v.noticeDate || info.letterDateRaw || '[date on the letter]';
    const soon = r.deadlines.find((d) => d.days >= 0) || r.deadlines[0];
    const deadline = soon ? soon.label : '';
    const amt = amountDue(r);
    const refTxt = ref ? ' (reference ' + ref + ')' : '';
    const subjRef = ref ? 'Reference ' + ref : 'Your letter dated ' + noticeDate;
    const open = 'Dear ' + to + ',\n\n';
    const close = '\n\nYou can reach me at ' + phone + '.\n\nThank you,\n' + name;
    const refWin = r.relDeadlines[0] ? r.relDeadlines[0].raw.replace(/^within /i, '') : '';
    const D = [];

    D.push({
      id: 'time',
      title: amt ? 'Ask for a payment plan' : 'Ask for more time',
      why: amt ? 'You cannot pay all ' + fmtMoney(amt) + ' by the deadline, and want to agree a plan.' : 'You need extra time to respond or gather what they asked for.',
      subject: (amt ? 'Request for a payment arrangement' : 'Request for more time') + ' – ' + subjRef,
      body: open +
        'I am writing about your letter dated ' + noticeDate + refTxt + '. I received it, and I want to sort this out.\n\n' +
        (amt
          ? 'I am not able to pay ' + fmtMoney(amt) + ' in full by ' + (deadline || 'the date in your letter') + '. I am asking to set up a payment plan. I can pay [amount you can pay] by [date], and then [amount] every [week / month] until it is paid.\n\n'
          : 'I need more time to respond' + (deadline ? ' to the ' + deadline + ' deadline' : '') + '. I am asking for an extension until [date you need].\n\n') +
        'Please confirm in writing that you received this request, whether it is accepted, and that no further action will be taken while we agree on this.' + close,
    });

    D.push({
      id: 'appeal',
      title: 'Appeal or dispute it',
      why: 'You think the decision or the amount is wrong and want it reviewed.',
      subject: 'Formal request for review – ' + subjRef,
      body: open +
        'I am writing to formally appeal / dispute the decision described in your letter dated ' + noticeDate + refTxt + '. I disagree because [explain briefly in your own words].\n\n' +
        'Please treat this as my request for a review' + (refWin ? ', made within the ' + refWin + ' the letter allows' : '') + '. I ask that you:\n' +
        '1. Confirm in writing that you received this, and the date you received it.\n' +
        '2. Send me the information and the rules you used to make this decision.\n' +
        '3. Tell me the date, time and place of any hearing, and what I should bring.\n' +
        '4. Pause any action (such as ending benefits, charging fees or sending this to collections) until the review is finished.' + close,
    });

    D.push({
      id: 'explain',
      title: 'Ask them to explain it',
      why: 'You are not sure what is being asked, what you owe, or why.',
      subject: 'Request for a clear explanation – ' + subjRef,
      body: open +
        'I received your letter dated ' + noticeDate + refTxt + ' and I do not fully understand it. Could you please send me, in plain language:\n' +
        '1. What exactly is being asked of me, and by what date.\n' +
        '2. A line-by-line breakdown of every amount' + (amt ? ' (including how you reached ' + fmtMoney(amt) + ')' : '') + '.\n' +
        '3. What happens if I need more time, and what help or hardship options exist.\n' +
        '4. The name and direct number of a person I can talk to.' + close,
    });

    if (/\b(interview|appointment|hearing|scheduled|appear|attend)\b/i.test(text)) {
      D.push({
        id: 'confirm',
        title: 'Confirm or reschedule the appointment',
        why: 'The letter has an interview, hearing or appointment.',
        subject: 'Appointment ' + (ref ? 'for reference ' + ref : 'in your letter dated ' + noticeDate),
        body: open +
          'I am writing about the appointment in your letter dated ' + noticeDate + refTxt + '.\n\n' +
          '[Choose one] I will attend on ' + (deadline || '[date and time]') + ' – please confirm you have me down.\nOR: I cannot attend then. Please move it to one of these times: [options].\n\n' +
          'Please confirm in writing, and tell me whether I need to bring anything.' + close,
      });
    }

    if (/\b(submit|provide|upload|documents?|proof|verification|enclosed form)\b/i.test(text)) {
      D.push({
        id: 'docs',
        title: 'Send documents and get a receipt',
        why: 'The letter asks for papers or proof. Make sure you can prove you sent them.',
        subject: 'Documents submitted – ' + subjRef,
        body: open +
          'In response to your letter dated ' + noticeDate + refTxt + ', I am sending the following on [date], by [mail / upload / in person]:\n' +
          '- [document 1]\n- [document 2]\n- [document 3]\n\n' +
          'Please confirm in writing that you received everything and tell me right away if anything is missing. I am keeping copies.' + close,
      });
    }

    const order = (r.type || '').startsWith('benefits') ? ['docs', 'confirm', 'appeal', 'explain', 'time']
      : (r.type || '').startsWith('court') ? ['explain', 'appeal', 'time', 'confirm', 'docs']
      : ['time', 'explain', 'appeal', 'confirm', 'docs'];
    D.sort((a, b) => order.indexOf(a.id) - order.indexOf(b.id));
    return D;
  }

  /* ---------- calendar file ---------- */
  const icsEsc = (s) => String(s).replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n');
  function fold(line) {
    const out = [];
    while (line.length > 73) { out.push(line.slice(0, 73)); line = ' ' + line.slice(73); }
    out.push(line);
    return out;
  }
  function toICS(events, now) {
    now = now || new Date();
    const p = (n) => String(n).padStart(2, '0');
    const d8 = (d) => d.getFullYear() + p(d.getMonth() + 1) + p(d.getDate());
    const stamp = now.getUTCFullYear() + p(now.getUTCMonth() + 1) + p(now.getUTCDate()) + 'T' + p(now.getUTCHours()) + p(now.getUTCMinutes()) + p(now.getUTCSeconds()) + 'Z';
    const L = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Plainly//Case file//EN', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH'];
    events.forEach((e, i) => {
      const end = new Date(e.date.getFullYear(), e.date.getMonth(), e.date.getDate() + 1);
      L.push('BEGIN:VEVENT', 'UID:plainly-' + stamp + '-' + i + '@plainly.local', 'DTSTAMP:' + stamp,
        'DTSTART;VALUE=DATE:' + d8(e.date), 'DTEND;VALUE=DATE:' + d8(end),
        'SUMMARY:' + icsEsc(e.title), 'DESCRIPTION:' + icsEsc(e.description || ''));
      for (const trig of ['-P3D', '-P1D', 'PT9H']) {
        L.push('BEGIN:VALARM', 'ACTION:DISPLAY', 'DESCRIPTION:' + icsEsc(e.title), 'TRIGGER:' + trig, 'END:VALARM');
      }
      L.push('END:VEVENT');
    });
    L.push('END:VCALENDAR');
    return L.flatMap(fold).join('\r\n') + '\r\n';
  }

  const api = { stakes, redFlags, caseInfo, caseNumber, buildTimeline, drafts, toICS, addRel, relDays, amountDue, fmtMoney };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.PlainlyCase = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
