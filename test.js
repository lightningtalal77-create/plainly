// Engine tests: node test.js
const assert = require('assert');
const P = require('./core.js');
const C = require('./case.js');
const SAMPLES = require('./samples.js');

const day = (n) => { const d = new Date(); d.setDate(d.getDate() + n); return d.toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' }); };
const now = new Date(2026, 10, 27);

// ---- explaining layer ----
assert.strictEqual(P.simplify('Pursuant to the lease, you shall remit payment prior to Friday.'), 'Under the lease, you must pay payment before Friday.');
assert.strictEqual(P.simplify('The lessor hereby notifies you.'), 'The lessor tells you.');

assert.strictEqual(P.findDates('Pay by December 2, 2026.', now)[0].days, 5);
assert.strictEqual(P.findDates('Call on 02/30/2027.', now).length, 0);
assert.strictEqual(P.findDates('Come on Jan 5.', now)[0].date.getFullYear(), 2027);
assert.strictEqual(P.findRelative('You may appeal within thirty (30) days.')[0].n, 30);
assert.strictEqual(P.findDates('You may 30 days later.', now).length, 0);

const rent = P.analyze(SAMPLES[0].build(), now);
assert.strictEqual(rent.type, 'housing / rent');
assert.ok(rent.deadlines.some((d) => d.raw.includes(day(5).split(' ')[0])), 'deadline found');
assert.ok(rent.amounts.some((a) => a.amount === '$1,525.00'), 'amount found');
assert.ok(rent.consequences.some((c) => /eviction/i.test(c)), 'consequence found');
assert.ok(rent.actions.some((a) => /You must pay/.test(a)), 'action found');
assert.ok(!rent.actions.includes('NOTICE TO PAY RENT OR QUIT'), 'headings are not actions');
assert.strictEqual(rent.contacts.phones[0].digits, '5550142290');
assert.ok(rent.glossary.some((g) => g.label === 'arrears'));
assert.ok(/class="m-money"/.test(rent.paragraphs.flat().map((s) => s.html).join('')), 'money is highlighted');

const evil = P.analyze('<img src=x onerror=alert(1)> Visit javascript:alert(1) or http://ok.example/a', now);
assert.ok(!/<img/.test(evil.paragraphs[0][0].html));
assert.deepStrictEqual(evil.contacts.urls.map((u) => u.href), ['http://ok.example/a']);
assert.strictEqual(P.analyze('   ').empty, true);

// ---- case-file layer ----
const rentText = SAMPLES[0].build();
const stakes = C.stakes(rent, rentText);
assert.strictEqual(stakes.level, 'Critical');
assert.ok(stakes.factors.some((f) => /home/.test(f.why)));
const calm = P.analyze('Thank you for your payment. No action is needed.', now);
assert.strictEqual(C.stakes(calm, 'Thank you for your payment.').level, 'Low');

const scam = C.redFlags(SAMPLES[3].build());
assert.strictEqual(scam.verdict, 'warning');
assert.ok(scam.flags.some((f) => /unusual way to pay/.test(f.title)));
assert.strictEqual(C.redFlags(SAMPLES[2].build()).verdict, 'clear');

const info = C.caseInfo(SAMPLES[1].build(), now);
assert.strictEqual(info.refs[0].value, '00-482913');
assert.strictEqual(info.sender, 'Maple County Human Services');
assert.strictEqual(C.caseInfo(rentText, now).recipient, 'Jordan Rivera');

// relative deadlines: calendar days, business days, months
assert.strictEqual(C.addRel(new Date(2026, 10, 21), { n: 30, unit: 'day', kind: '' }).getDate(), 21); // Nov 21 + 30 days = Dec 21
assert.strictEqual(C.addRel(new Date(2026, 10, 27), { n: 5, unit: 'day', kind: 'business' }).getDate(), 4); // Fri Nov 27 + 5 business days = Fri Dec 4
assert.ok(C.addRel(new Date(2026, 0, 31), { n: 1, unit: 'month', kind: '' }).getMonth() >= 1);

// reply drafts adapt to the letter
const drafts = C.drafts(rent, C.caseInfo(rentText, now), rentText, { name: 'Alex Doe', phone: '555-0100' });
assert.strictEqual(drafts[0].id, 'time');
assert.ok(/Alex Doe/.test(drafts[0].body) && /\$1,525/.test(drafts[0].body));
const ben = P.analyze(SAMPLES[1].build(), now);
assert.strictEqual(C.drafts(ben, info, SAMPLES[1].build())[0].id, 'docs');

// calendar file: iCalendar with CRLF, escaped text, 3 alarms, folded lines
const ics = C.toICS([{ date: new Date(2026, 11, 2), title: 'Pay, now; ok', description: 'a\nb' }], now);
assert.ok(ics.startsWith('BEGIN:VCALENDAR\r\n') && ics.endsWith('END:VCALENDAR\r\n'));
assert.ok(ics.includes('DTSTART;VALUE=DATE:20261202') && ics.includes('SUMMARY:Pay\\, now\\; ok'));
assert.strictEqual((ics.match(/BEGIN:VALARM/g) || []).length, 3);
assert.ok(ics.split('\r\n').every((l) => l.length <= 75));

// timeline: estimates only when the letter date is known
assert.strictEqual(C.buildTimeline(ben, null, now).filter((i) => i.kind === 'estimate').length, 0);
assert.strictEqual(C.buildTimeline(ben, info.letterDate, now).filter((i) => i.kind === 'estimate').length, 1);

// ---- regression tests from manual testing ----
assert.strictEqual(P.findDates('Please pay by 5 December 2026.', now)[0].days, 8);   // day-first dates
assert.strictEqual(P.findDates('Due 2nd of January 2027', now)[0].date.getDate(), 2);
assert.strictEqual(P.findDates('Due 25/12/2026', now)[0].date.getMonth(), 11);      // 25/12 can only be day/month
assert.strictEqual(P.findDates('Due 12/05/2026', now)[0].date.getMonth(), 11);      // ambiguous: US month/day
assert.strictEqual(P.analyze('عزيزي العميل يجب عليك الدفع قبل خمسة أيام من الآن', now).nonEnglish, true);
assert.strictEqual(P.analyze('You must pay the rent by December 5, 2026 please.', now).nonEnglish, false);
// one soft flag (a court "warrant" mention) is "check", not "scam"
assert.strictEqual(C.redFlags('Failure to appear may result in a warrant.').verdict, 'check');
assert.strictEqual(C.redFlags('Please pay with gift cards.').verdict, 'warning');
// big pasted text stays fast
const t0 = Date.now();
P.analyze('You must pay $100 by December 5, 2026. '.repeat(2000), now);
assert.ok(Date.now() - t0 < 1500, 'large input analysed quickly');

console.log('all tests passed');
