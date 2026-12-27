# Plainly: case files for confusing letters

[Live demo](https://plainlychecks.netlify.app/) · [Devpost](https://devpost.com/software/plainly-i1xskl)

Paste or photograph a scary official letter (eviction warning, benefits renewal, medical bill, "final notice"). Plainly turns it into a **case file**: what it really asks, how much is at stake, whether it smells like a scam, and a ready-to-send reply. It runs entirely in the browser, so nothing you paste or photograph is uploaded.

Built for the *Code for Change* hackathon.

## Run it

No build step, no accounts, no API keys.

```powershell
python -m http.server 8000   # run inside this folder, then open http://localhost:8000
```

Click a sample case to try it (the dates in the samples are generated relative to today). Tests: `node test.js`.

## What you get for each letter

| Case-file section | What it does |
|---|---|
| **Stakes gauge + clock** | A 0–100 stakes score with the reasons ("mentions losing your home", "deadline in 5 days") and a days-left ring |
| **Your move** | A checklist of what the letter asks, plus "if nothing happens" consequences, money and contacts |
| **The clock** | A timeline of every date. "Within 30 days" is converted to a real date once you enter the letter's date. One click saves calendar reminders (.ics) |
| **Write back** | Pre-filled reply drafts: ask for a payment plan or more time, appeal/dispute, ask for an explanation, confirm or reschedule, send documents and get a receipt |
| **Is this letter real?** | Scam-signal check (gift-card/crypto payment, arrest threats, secrecy, requests for codes, shortened links, pressure) with verification tips |
| **Plain words** | The letter rewritten in everyday language, with dates and money highlighted and ~45 hard terms explained on tap |
| **Access** | Photo input (on-device OCR), read aloud, text size, easy-read font, high contrast, print, phone-friendly |

## Why it is not "just ask a chatbot"

- **Private.** The analysis is deterministic JavaScript that runs locally. Photos are read with on-device OCR (Tesseract.js). The engine is downloaded once, but your image never leaves your device.
- **It ends in action, not a paragraph.** The outputs are a checklist, real dates, calendar reminders and a drafted reply.
- **Explainable.** Every flag and score comes from a visible rule ("+30: the soonest deadline is in 5 days"), so people can judge it.
- **Free and offline-friendly.** No account, no API cost, so it can run in a library or community center.

## Honest limits

- English, US-style letters. Rule-based, so unusual phrasing can be missed. OCR can misread digits (the app asks you to check the text before opening the case).
- The scam check cannot prove a letter is real or fake. The stakes score is a prioritizing guide, not a prediction.
- Reply drafts are templates, not legal advice. The app tells users to verify with the sender and to seek legal aid for eviction or court papers.

## Next steps

Multilingual output (language is often the biggest barrier); an optional on-device language model for rewriting; a local-help finder (legal aid, benefits navigators) by letter type; testing with housing and benefits advocates.

## Files

`index.html`, `styles.css`, `app.js` (interface) · `core.js` (explain engine) · `case.js` (stakes, scam signals, timeline, drafts, calendar) · `samples.js` (fictional letters) · `test.js` (tests)
