# ACE free plan (R0)

Checked 28 November 2026. Melissa's rule is zero spend: free tiers, open source, and what we already have. No paid plan, no subscription, no trial that asks for a card, and nothing that can quietly start billing after a free quota.

Prices below are only there to explain what was rejected. They are not a suggestion to buy them.

## Best free tool for each job

| Job | Tool we will use | What is free | Hard limit | Workaround |
|---|---|---|---|---|
| Chat | Gemini through the existing `GEMINI_API_KEY` | The free tier of the models already in the Worker: `gemini-3.5-flash-lite`, then `gemini-3.1-flash-lite`, then `gemini-3.8-flash` | Google can refuse when the free daily allowance or the model is busy. That does not charge the card. | One short retry, then the next model. Stop after about 22 seconds so a stuck call cannot pile up. No new key. |
| Memory and tasks | Cloudflare KV binding `ACE_MEMORY`, already in use | Workers free KV (reads and writes per day). A personal assistant will not get near that ceiling. | If the account were on a paid Workers plan, extra KV is billed. We do not add another namespace. | Same binding, new keys inside it: transcript, one task, saved documents, and a browser-minute counter. |
| Read a page | The Worker's own `fetch` | Included with the Worker. No third-party account. | Some sites block datacentres, or the page is mostly JavaScript and the text is empty. | Say that clearly. Do not invent the page contents. |
| Search | DuckDuckGo HTML, then DuckDuckGo lite, then the Wikipedia search API for factual questions, then Mojeek, then Bing's public HTML | No key and no account. | Cloudflare's addresses often get an empty page from DuckDuckGo HTML. The others are tried only if the one before them returns nothing. | If every source fails, say there were no results. Do not invent links. Gemini Google Search grounding is not used: on the free tier it is unavailable for the Gemini 3 models ACE calls, and on a paid project it can bill. |
| Click, type, multi-step browsing | Cloudflare Browser Rendering, only if the binding `BROWSER` is added on the **Workers Free** plan | Free plan: 10 minutes a day and 3 browsers at once. The free column on Cloudflare's price page does not list a rand or dollar overage. The **Paid** plan does: after 10 hours a month it is about $0.09 an hour, and extra browsers are about $2. | ACE will not rely on Cloudflare to stop. The code stops at 6 minutes a day and 12 seconds a session, and it will not open a second browser. If the binding is missing, click and type are reported as not done. | Do not attach `BROWSER` on a Paid Workers plan. That plan can bill. GitHub Actions was considered and not used for live requests: a runner cannot answer the phone in the moment, and a loop of workflows could burn the account's free minutes. |
| Research without a browser | DuckDuckGo HTML, then `fetch` the first ordinary result | Same as search and read. | No clicking and no logged-in sites. | Enough for "look this up". Not enough for "fill in this form". |
| Jina Reader | Not used | The public reader can be free at low volume, but it is a third-party service with a paid tier and an API key. | A key or a higher plan can start costing money. | Worker `fetch` instead. |
| Spoken voice | Web Speech API already in the page | Free. Keeps the British male voice, the rate, the pitch, and the greeting. | The phone must have a British voice installed. Quality is the phone's voice, not a studio voice. | No cloud voice. Those bill. |
| Hearing her while ACE speaks | `getUserMedia` with echo cancellation, plus an in-page energy check, and `@ricky0123/vad-web` (open source, MIT) when its free model file loads | No account. The Silero model is loaded from a public CDN. If that file fails, the energy check still cuts the voice off. | Chrome on a Samsung phone may still hear ACE through the speaker, or may refuse the microphone while the recogniser runs. This was not proven on the Galaxy A53. | Cancel speech the moment sound crosses the line. Do not restart the old sentence. Then use the existing recogniser for her words. |
| Deepgram, Gemini Live audio, Browserbase | Not used | Gemini Live has a free tier on Google's price page, but a paid rate sits behind it and this project already saw free Gemini return "too busy". Deepgram and Browserbase need accounts that take a card or a paid plan. | Any of them can cost money. | Left out on purpose. |

## What the code will refuse even though it is free

- Banking and payment sites, in a fixed list and by host name, before any browser or fetch.
- Typing a password, PIN, card number, or one-time code.
- A purchase, payment, or final submit, until she taps Yes for that exact step. The step is stored in KV and is not run from a model sentence.
- Saying an action worked unless the tool result says `ok: true`.

## Deploy note, still not done from here

The Worker is not deployed by this change. Secrets `GEMINI_API_KEY` and `ACE_MEMORY_TOKEN` stay as they are. The only new binding, and only on the Workers Free plan, is:

```toml
[browser]
binding = "BROWSER"
```

Leave that block commented out in `worker/wrangler.toml` until the account is confirmed to be the Free plan. The rest of ACE works without it: chat, memory, search, reading a public page, and saving a document.
