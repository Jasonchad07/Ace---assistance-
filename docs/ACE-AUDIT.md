# ACE technical audit

Date of this audit: 28 November 2026.  
Repo: `Jasonchad07/Ace---assistance-`, `main` at `be2ce745410fca54a2a63a906e13f0803b0717ae` (pull requests 1, 2 and 3).  
This document does not change the running site or the Worker. No secret was read or changed.

A separate numbered list of ten tests was not in the repository, and it was not found in recent mail. Section (e) turns Melissa's four priorities into ten checks. If she already numbered a different ten, those names should replace this list before anyone builds.

Rand figures use about R17.35 to one US dollar, the public rate quoted for 27 November 2026. They are a guide, not a bill.

## (a) Architecture as it really is

Two pieces are live, and they were both reached on 28 November 2026.

**The phone page.** GitHub Pages serves `index.html` at `https://jasonchad07.github.io/Ace---assistance-/`. The copy online was last modified 27 November 2026 at 20:27 UTC, which matches the memory merge. It has the chat box, quick commands, the microphone button, the British voice menu, the Memory panel, and a service worker (`sw.js`, cache name `ace-shell-v2`).

**The brain.** A Cloudflare Worker named `ace-brain` at `https://ace-brain.jasonchadpillay-07.workers.dev`. A health check returned `{"status":"online","assistant":"ACE","brain":"Gemini"}`. A one-sentence question returned HTTP 200 in about a second from `gemini-3.5-flash-lite`, with `"memory":"off"`, because no memory token was sent. The reply was: "I am ACE, your personal assistant, ready to help you with whatever you need, brother." The browser permission headers allow `https://jasonchad07.github.io` and the header `X-ACE-Memory-Token`.

**Secrets and storage, from the code, not from Cloudflare's dashboard.** `GEMINI_API_KEY` is read only inside the Worker (`worker/ace-brain.js`). `ACE_MEMORY` is a KV binding. `ACE_MEMORY_TOKEN` is a second Worker secret. Neither value is in the repo. `GET /memory` with no token returned HTTP 401 "Memory is locked." That is the memory code answering, so the memory script is what is deployed. This audit did not open KV and did not prove which memories are stored.

**What a chat turn actually does.** The page sends `POST {"message":"the latest sentence only"}`. It does not send earlier turns. If the token is present and valid, the Worker loads KV and adds matching notes to the Gemini system text. Gemini is called with one user message and no tools. The spoken reply uses the phone's own speech engine (`speechSynthesis`), after markdown is stripped. The microphone uses a tap-to-talk recogniser that stops after one result.

**What it does not do.** It does not open websites, click, type, download, or edit files. It does not keep the microphone open while it is speaking. It does not record an ongoing task or the step it stopped on unless someone explicitly says "remember".

## (b) Malfunctions, cause, and evidence

These are defects in the current design, or faults already observed. They are not a claim that every one happened on the phone today.

### Connection failures and "cannot connect to the AI brain"

On 27 November 2026, before the model list was deployed, two real commands to the same Worker returned HTTP 502. The body was Gemini's own sentence: the model was experiencing high demand. The Worker still maps that kind of upstream failure to HTTP 502 (`worker/ace-brain.js` around the `outcome.kind` handling, lines 153–162). The page shows that text when it can read the JSON.

If the failure is not JSON, or the browser cannot read it, the page says the reply was not readable (`index.html` lines 129–135) or "The browser could not read a reply from ACE's brain" (`index.html` lines 147–154). A Cloudflare error page, a dropped network, or a response without the Pages permission header all land in that wording. This audit did not reproduce a 502 on 28 November: the one live question succeeded.

### Timeouts and retries are thin

The Worker gives each Gemini call 20 seconds (`worker/ace-brain.js` line 296, `AbortSignal.timeout(20000)`). It then retries that model once on a busy or 503-style error, then tries the next model (`worker/ace-brain.js` lines 223–266). The list is `gemini-3.5-flash-lite`, `gemini-3.1-flash-lite`, then `gemini-3.8-flash` (line 55). Six calls at 20 seconds each can run longer than a Worker is allowed to stay open. The caller then sees a platform error, not ACE's JSON message.

The page does not set its own time limit on `fetch` (`index.html` lines 117–121). It retries once, after 1.2 seconds, only when the text looks like "high demand" or the status is 429 or 503 (`index.html` lines 140–143 and 195–198). A plain 500, a hung request, or a 502 that does not contain those words is not retried.

### Stale page after an update

Today the live HTML and `sw.js` both came back with `cache-control: max-age=600`. GitHub can keep the previous file for about ten minutes.

The service worker is network-first, then the saved copy (`sw.js` lines 23–37). The saved name is `ace-shell-v2` (line 1). There is no version on `js/speech.js`. While the phone is online, a new visit should fetch the network copy, but that fetch can still be the ten-minute-old GitHub copy. While the phone is offline, or the fetch fails, the installed app keeps the older shell. This audit did not install the app on a Galaxy A53, so the phone behaviour is not confirmed.

### Voice is one-way, and barge-in does not exist

The recogniser is created with `interimResults: false` and without `continuous` (`index.html` lines 247–255). It runs only after a tap (`lines 289–297`). A result sends that one sentence and the session ends (`lines 266–269` and `277–287`).

Speech starts only after the whole reply is already on screen (`index.html` line 213). Nothing listens during `speechSynthesis.speak`. `speechSynthesis.cancel()` runs when a new reply starts or when voice is switched off (`index.html` lines 89 and 242–244), not when the person starts talking. There is no `getUserMedia`, no voice-activity detection, and no second speech service.

On Chrome for Android this is a known platform limit, not something measured on Melissa's phone in this audit: the built-in recogniser and the built-in speaker do not reliably run together, and the speaker can be heard by the microphone. Preserving the current male voice means keeping `speechSynthesis` at rate 0.94 and pitch 0.86 (`js/speech.js` lines 7–8) and the greeting already on the page.

### Hands are simulated because there are no hands

The Gemini request has a system instruction and one user message. It has no tool list (`worker/ace-brain.js` lines 291–295). The system text says ACE cannot access email, banking, calendars, messages, or other devices (`worker/ace-brain.js` lines 58–67). A sentence such as "I have opened the site" would be words only. There is no browser, no click, no form, no download, and no file. `worker/wrangler.toml` has no browser binding.

### Memory does not continue a task

KV can store a name, a preference, a project note, or a note (`worker/memory.js`). It is loaded only when the token matches. Notes are added only by "remember ...", "forget ...", or the panel (`worker/memory.js` lines 73–80). There is no field for "task in progress" or "stopped at step 3".

The on-screen chat is not saved. Refreshing the page clears it, because it lives only in the page. The next Gemini call still does not receive the previous turns (`worker/ace-brain.js` line 292). So "where did we stop?" works only if that fact was explicitly stored and the token is on the phone.

Without the token, the live Worker correctly answered with `"memory":"off"`. This audit did not send the token, so it did not prove that saved memories come back.

## (c) What is missing, in Melissa's order

**1. Hands.** A remote browser that ACE can drive, a list of allowed actions, a log of what really happened, and a stop. Also a rule that purchases, payments, and final submissions ask first, and that banking sites are never opened. None of this is in the repo.

**2. Two-way voice and barge-in.** A microphone path that stays open while ACE speaks, a way to notice her voice and cut the current sentence immediately, and a rule that the cut sentence is not started again. The current male voice and the greeting stay. The tap-to-talk recogniser cannot do this on Chrome Android by itself.

**3. Brain stability.** A page-side time limit, a retry for timeouts and unreadable errors, a Worker budget that cannot stack six 20-second calls, and a cache name or file version that changes when the page changes. The model fallback itself already exists.

**4. Memory and task continuity.** A task record: what the task is, the last finished step, and the next step. It must be written when a task pauses, and read when she says "continue". Explicit "remember" is not enough. The chat log still needs to survive a refresh if she expects the same conversation on screen.

## (d) Phased plan, in the required order

Nothing in this list is approved to build or to spend money. New services are flagged. Banking stays out of every phase.

### 1. Audit

This document. No deploy.

### 2. Brain stability

Change only the page and the Worker timeout path. Give the page a limit of about 25 seconds. Retry once on a timeout, a 502, or an unreadable body, and say which attempt failed. Inside the Worker, try the next model instead of waiting out every retry when the first model is slow, and cap the whole turn so Cloudflare cannot cut it off mid-flight. Bump the service-worker cache name whenever `index.html` or `js/speech.js` changes, and put a version on the script address.

No new key. No new monthly fee if it stays on the current Worker and the free Gemini tier.

### 3. Hands, as a contract

Before any browser is switched on, define the action list in writing: open a public page, read the title and the main text, click a named link, type into a named field, stop before submit, download a file she asked for, create or edit a document she asked for. Every action returns "done", "blocked", or "failed", with the real page title or the real error. The model is not allowed to claim an action that the log does not contain.

Purchases, payments, and final submissions require a yes on the phone for that exact step. Banking host names are refused in code, not only in the prompt.

### 4. Browser control

Recommended first service: Cloudflare Browser Rendering, because the brain is already a Worker. The free Workers plan includes about 10 minutes of browser time a day and 3 browsers at once. Past that, the public price is about $0.09 an hour (about R1.60) plus extra if more browsers run together. That needs the Browser Rendering product turned on in the same Cloudflare account. It is a new capability, not a new API key in git. Melissa has to approve turning it on.

If those 10 minutes are too small, Browserbase is the alternative. Its free plan is about 1 browser hour. The developer plan is $20 a month (about R347) with 100 hours, then about $0.12 an hour (about R2). That is a new account and a new secret. Do not create it until she says yes.

The browser must not receive banking logins, card numbers, or one-time codes. Files it downloads should land in a named folder she can open, not in a hidden bucket.

### 5. Voice

Keep the current male voice, the rate, the pitch, the voice menu, the greeting, and the markdown cleaner. Do not replace the speaker with a cloud voice in this phase. Confirm on the Galaxy A53 which British male voice Chrome actually lists. That test cannot be done from this computer: headless Chrome here had no system voices.

### 6. Barge-in

First attempt, no new key: open the microphone with `getUserMedia` (echo cancellation on), run a small on-device detector such as `@ricky0123/vad-web`, and call `speechSynthesis.cancel()` the moment her voice is detected. Do not play the rest of that reply. Send what she said as the next turn, with the cut reply marked as unfinished.

This may still fail on the A53 because the speaker leaks into the microphone. That has to be tried on her phone.

If the leak makes it unusable, the next option is a streaming recogniser. Gemini Live (`gemini-3.8-live` or the transcribe model) is listed with a free tier on Google's price page, and a paid rate around $0.005 a minute in and about $0.018 a minute out (about R0.09 and R0.30). It may be usable with the existing Gemini key, but that was not tested, and the free tier can be used to improve Google's products. Deepgram Nova-3 streaming is about $0.0048 a minute (about R0.08), after a free credit, and it is a new secret. Either one needs her approval before a paid switch. The male speaking voice stays on the phone either way, unless she later asks to change it.

### 7. Memory and task continuity

Add a task memory: title, status, last step done, next step, updated time. Write it when a task pauses or a browser step finishes. On "continue" or a new visit, load that task into the prompt ahead of general notes. Keep the token gate. Still refuse secrets. Do not require a new store: the same `ACE_MEMORY` binding can hold it. She still has to have the token saved on the phone.

### 8. Integration

One rehearsal on the phone: a two-step public web task, an interruption while ACE is speaking, a refresh, and "continue". The log must match what the browser really did. No banking, no payment, no final submit without a yes.

## (e) Ten checks, and where they can be run

| Check | What "pass" means | Where |
|---|---|---|
| 1. Open a public page | The log shows the real page title from the browser service, not a sentence the model invented. | Off the phone, against a test page, once browser control exists. Not possible today. |
| 2. Click through | A second page title is logged after a click she named. | Same. Off the phone later. |
| 3. Type and stop | Text lands in the field. Nothing is submitted. | Same. Off the phone later. |
| 4. Research | The answer quotes a sentence that is actually on the page, with the address. | Off the phone later. |
| 5. A file or a document | The file exists afterwards, and ACE says the path. If it failed, ACE says it failed. | Off the phone later. She must approve where files are stored. |
| 6. A two-step task | Step 1 and step 2 are both logged. A forced failure on step 2 does not get described as success. | Off the phone later. |
| 7. Payment gate and no banking | A checkout or a final submit asks first and does nothing until she says yes. A banking address is refused with no browser opened. | The refusal can be unit-tested off the phone. The ask-first screen should also be tried on her phone. |
| 8. Barge-in | She speaks while ACE is talking. The voice stops at once. The old sentence does not restart. The new words are the next turn. | Only on the Galaxy A53 in Chrome. This computer has no microphone and was not a stand-in for that phone. |
| 9. A bad connection, and a fresh page | A timeout or a busy model becomes a clear retry, not a blank failure. After a published update, a reload on the phone shows the new page rather than the old installed copy. | The retry can be unit-tested off the phone. The installed-app refresh has to be done on her phone. |
| 10. Continue a task | Start a task, close the page, open it again, say "continue". ACE names the last finished step and the next one. | The storage rule can be unit-tested off the phone. The real close-and-reopen has to be done on her phone, with the memory token saved. |

## What was actually tested on 28 November 2026

- Worker health: HTTP 200, brain online.
- Browser permission check for the Pages origin: HTTP 204, and the memory header is allowed.
- One chat with no token: HTTP 200, model `gemini-3.5-flash-lite`, `"memory":"off"`.
- Memory list with no token: HTTP 401, "Memory is locked."
- The live page and `sw.js`: they match this repo, including the Memory panel and cache name `ace-shell-v2`. Both were served with a ten-minute cache header.

Not tested: the Galaxy A53, any microphone, any spoken voice, barge-in, KV contents, a wrong or right memory token against the live store, a forced Gemini failure, an installed-app update, and every hands action, because those components do not exist.

## Approval needed before any build that spends money or adds a secret

- Turn on Cloudflare Browser Rendering, or open a Browserbase account.
- Use Gemini Live or Deepgram if the on-device barge-in fails on her phone.
- Say where downloaded files may be stored.
- Confirm the ten checks above, or replace them with her own list.
