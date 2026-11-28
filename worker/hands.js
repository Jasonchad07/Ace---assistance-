/**
 * Real actions ACE can take without a paid service.
 * Click and type run only when the Workers Free browser binding is attached.
 * A daily counter stops browser use well inside the free 10 minutes.
 */

export const BROWSER_DAY_CAP_MS = 6 * 60 * 1000;
export const BROWSER_SESSION_MS = 12000;

const BANK_HOSTS = [
  "fnb.co.za",
  "standardbank.co.za",
  "absa.co.za",
  "capitecbank.co.za",
  "nedbank.co.za",
  "tymebank.co.za",
  "africanbank.co.za",
  "investec.com",
  "paypal.com",
  "stripe.com",
  "payfast.co.za",
  "ozow.com",
  "peachpayments.com",
  "paygate.co.za",
  "yoco.com",
  "visa.com",
  "mastercard.com",
];

const DOCS_KEY = "ace:docs";

export function isBlockedUrl(raw) {
  let url;
  try {
    url = new URL(String(raw || ""));
  } catch (error) {
    return true;
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") return true;
  const host = url.hostname.toLowerCase().replace(/^www\./, "");
  if (BANK_HOSTS.some((item) => host === item || host.endsWith("." + item))) return true;
  if (/(^|\.)bank(s|ing)?(\.|$)/.test(host) || host.includes("banking")) return true;
  if (/(paypal|payfast|paygate|checkout|payment)/.test(host)) return true;
  return false;
}

export function isSecretInput(text) {
  return /\b(passwords?|passcodes?|pins?|cvv|cvc|otp|one-time code|card numbers?|account numbers?|verification codes?)\b/i.test(String(text || ""));
}

export function planFromMessage(message) {
  const text = String(message || "").trim();
  if (!text) return null;
  if (/^(yes|yes please|approve|go ahead|confirmed)$/i.test(text)) return { type: "confirm" };
  if (/^(resume|continue|where did we stop|continue the task)$/i.test(text)) return { type: "resume" };

  const doc = text.match(/^(?:save|create|write) (?:a )?(?:document|note|file)(?: called| named)?\s+([^:\n]{1,80})\s*:\s*([\s\S]+)$/i);
  if (doc) {
    return { steps: [{ type: "document", title: doc[1].trim(), text: doc[2].trim() }] };
  }

  const search = text.match(/^(?:search|look up|research)\s+(?:for\s+)?(.+)$/i);
  if (search && !/https?:\/\//i.test(search[1])) {
    return { steps: [{ type: "search", query: search[1].trim().slice(0, 200) }] };
  }

  const open = text.match(/^(open|go to|visit|read|browse)\s+(https?:\/\/\S+)/i);
  if (open) {
    const type = /^read\b/i.test(open[1]) ? "read" : "open";
    return { steps: [{ type, url: open[2].replace(/[).,]+$/, "") }] };
  }

  const click = text.match(/^click\s+(?:on\s+)?(.+)$/i);
  if (click) return { steps: [{ type: "click", target: click[1].trim().slice(0, 120) }] };

  const typed = text.match(/^type\s+(.+?)\s+into\s+(.+)$/i);
  if (typed) {
    return {
      steps: [{
        type: "type",
        text: typed[1].replace(/^["']|["']$/g, "").trim(),
        field: typed[2].trim().slice(0, 80),
      }],
    };
  }

  if (/^(submit|pay|purchase|buy|place the order|check out|checkout)\b/i.test(text)) {
    return { steps: [{ type: "submit", label: text.slice(0, 160) }], needsApproval: true };
  }
  return null;
}

export async function executePlan(env, plan, deps) {
  const steps = plan.steps || [];
  if (plan.needsApproval && !plan.confirmed) {
    return {
      pending: true,
      results: steps.map((step) => ({
        ok: false,
        action: labelOf(step),
        error: "Waiting for an explicit yes. Nothing was submitted or paid.",
      })),
    };
  }
  const results = [];
  for (const step of steps) {
    results.push(await executeStep(env, step, deps));
  }
  return { pending: false, results };
}

export function reportResults(results) {
  if (!results.length) return "I did not take an action.";
  return results.map((item) => {
    if (item.ok) return "Done: " + item.action + ". " + item.detail;
    return "Not done: " + item.action + ". " + item.error;
  }).join("\n");
}

export async function saveDocument(kv, title, text) {
  const docs = await readDocs(kv);
  const doc = {
    id: "doc_" + crypto.randomUUID(),
    title: String(title || "Note").slice(0, 80),
    text: String(text || "").slice(0, 8000),
    createdAt: new Date().toISOString(),
  };
  docs.push(doc);
  await kv.put(DOCS_KEY, JSON.stringify(docs.slice(-20)));
  return doc;
}

export async function getDocument(kv, id) {
  const docs = await readDocs(kv);
  return docs.find((item) => item.id === id) || null;
}

async function executeStep(env, step, deps) {
  const action = labelOf(step);
  if (step.url && isBlockedUrl(step.url)) {
    return { ok: false, action, error: "I will not open a banking or payment site." };
  }
  if (step.type === "type" && isSecretInput(step.text + " " + step.field)) {
    return { ok: false, action, error: "I will not type a password, PIN, or card number." };
  }
  if (step.type === "submit") {
    return { ok: false, action, error: "A final submit needs an explicit yes, and this one was not run." };
  }
  if (step.type === "document") {
    if (!deps.allowWrite) return { ok: false, action, error: "Saving a document needs the memory token. I did not save it." };
    if (!env.ACE_MEMORY) return { ok: false, action, error: "The memory store is not attached, so I did not save the document." };
    const doc = await saveDocument(env.ACE_MEMORY, step.title, step.text);
    return { ok: true, action, detail: "Saved \"" + doc.title + "\" as " + doc.id + ".", doc };
  }
  if (step.type === "search") return searchWeb(step.query, deps);
  if (step.type === "open" || step.type === "read") return openPage(env, step, deps);
  if (step.type === "click" || step.type === "type") return driveBrowser(env, step, deps);
  return { ok: false, action, error: "I do not know how to do that action." };
}

async function openPage(env, step, deps) {
  const action = labelOf(step);
  if (env.BROWSER) return driveBrowser(env, step, deps);
  try {
    const response = await (deps.fetch || fetch)(step.url, {
      redirect: "follow",
      headers: { "User-Agent": "ACE-hands/1.4" },
      signal: AbortSignal.timeout(8000),
    });
    const html = await response.text();
    const title = decode((html.match(/<title[^>]*>([\s\S]*?)<\/title>/i) || [, ""])[1] || "").replace(/\s+/g, " ").trim();
    const text = stripTags(html).slice(0, 700);
    if (!response.ok) {
      return { ok: false, action, error: "The page returned HTTP " + response.status + ". I did not pretend to read it." };
    }
    return { ok: true, action, detail: "Title: " + (title || "(no title)") + ". " + text };
  } catch (error) {
    return { ok: false, action, error: "I could not read that page. " + (error && error.name === "TimeoutError" ? "It took too long." : "The request failed.") };
  }
}

async function searchWeb(query, deps) {
  const action = "Search for " + query;
  const fetchImpl = deps.fetch || fetch;
  const attempts = [
    () => searchDuckHtml(query, fetchImpl),
    () => searchDuckLite(query, fetchImpl),
    () => isFactualQuery(query) ? searchWikipedia(query, fetchImpl) : Promise.resolve([]),
    () => searchMojeek(query, fetchImpl),
    () => searchBing(query, fetchImpl),
  ];
  for (const attempt of attempts) {
    try {
      const found = await attempt();
      if (found && found.length >= 2) return { ok: true, action, detail: found.slice(0, 5).join("\n") };
    } catch (error) {
      continue;
    }
  }
  return { ok: false, action, error: "Search ran but returned no ordinary results. I am not inventing any." };
}

function isFactualQuery(query) {
  return !/\b(buy|price|shop|sale|download|near me|coupon)\b/i.test(query);
}

async function searchDuckHtml(query, fetchImpl) {
  const html = await getText(fetchImpl, "https://html.duckduckgo.com/html/?q=" + encodeURIComponent(query));
  return linksFrom(html, /<a[^>]*class="result__a"[^>]*href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/gi, unescapeDuck);
}

async function searchDuckLite(query, fetchImpl) {
  const html = await getText(fetchImpl, "https://lite.duckduckgo.com/lite/?q=" + encodeURIComponent(query));
  return linksFrom(html, /<a[^>]*href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/gi, unescapeDuck);
}

async function searchWikipedia(query, fetchImpl) {
  const url = "https://en.wikipedia.org/w/api.php?action=opensearch&limit=5&namespace=0&format=json&search=" + encodeURIComponent(query);
  const response = await fetchImpl(url, { headers: { "User-Agent": "ACE-hands/1.4" }, signal: AbortSignal.timeout(8000) });
  if (!response.ok) return [];
  const data = await response.json();
  const titles = Array.isArray(data[1]) ? data[1] : [];
  const links = Array.isArray(data[3]) ? data[3] : [];
  const found = [];
  for (let i = 0; i < titles.length && found.length < 5; i++) {
    const link = links[i];
    if (!link || isBlockedUrl(link) || isSearchEngineUrl(link) || !isRealTitle(titles[i])) continue;
    found.push(titles[i] + " — " + link);
  }
  return found;
}

async function searchMojeek(query, fetchImpl) {
  const html = await getText(fetchImpl, "https://www.mojeek.com/search?q=" + encodeURIComponent(query));
  return linksFrom(html, /<a[^>]*class="title"[^>]*href="(https?:[^"]+)"[^>]*>([\s\S]*?)<\/a>/gi, (href) => href);
}

async function searchBing(query, fetchImpl) {
  const html = await getText(fetchImpl, "https://www.bing.com/search?q=" + encodeURIComponent(query));
  return linksFrom(html, /<h2[^>]*>\s*<a[^>]*href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/gi, bingTarget);
}

async function getText(fetchImpl, url) {
  const response = await fetchImpl(url, {
    headers: { "User-Agent": "ACE-hands/1.4" },
    signal: AbortSignal.timeout(8000),
  });
  if (!response.ok) throw new Error("HTTP " + response.status);
  return response.text();
}

function linksFrom(html, pattern, toUrl) {
  const found = [];
  let match;
  while ((match = pattern.exec(html)) && found.length < 5) {
    const link = toUrl(match[1]);
    const title = stripTags(match[2]);
    if (!link || !isRealTitle(title) || isBlockedUrl(link) || isSearchEngineUrl(link)) continue;
    found.push(title + " — " + link);
  }
  return found;
}

async function driveBrowser(env, step, deps) {
  const action = labelOf(step);
  if (!env.BROWSER && !env.browserRunner) {
    return { ok: false, action, error: "Click and type need the free browser binding, which is not attached. I have not done it." };
  }
  if (!deps.allowWrite) {
    return { ok: false, action, error: "The free browser is counted in memory, which needs the memory token. I did not open a browser." };
  }
  const cap = await reserveBrowserTime(env.ACE_MEMORY);
  if (!cap.ok) return { ok: false, action, error: cap.error };
  try {
    if (typeof env.browserRunner === "function") return await env.browserRunner(step);
    const puppeteer = (await import("@cloudflare/puppeteer")).default;
    const browser = await puppeteer.launch(env.BROWSER);
    try {
      const page = await browser.newPage();
      page.setDefaultTimeout(8000);
      if (!step.url) return { ok: false, action, error: "There is no page open to click or type on." };
      await page.goto(step.url, { waitUntil: "domcontentloaded", timeout: 8000 });
      if (step.type === "click") {
        const clicked = await page.evaluate((target) => {
          const node = [...document.querySelectorAll("a, button")].find((item) => (item.innerText || "").trim().toLowerCase().includes(target.toLowerCase()));
          if (!node) return false;
          node.click();
          return true;
        }, step.target);
        if (!clicked) return { ok: false, action, error: "I could not find \"" + step.target + "\" to click." };
      }
      if (step.type === "type") {
        const handle = await page.$(step.field.startsWith("#") || step.field.startsWith(".") ? step.field : "input[name='" + step.field.replace(/'/g, "") + "']");
        if (!handle) return { ok: false, action, error: "I could not find the field \"" + step.field + "\"." };
        await handle.type(step.text);
      }
      const title = await page.title();
      return { ok: true, action, detail: "Title now: " + title + "." };
    } finally {
      await browser.close();
    }
  } catch (error) {
    return { ok: false, action, error: "The browser did not finish that step. I have not counted it as done." };
  }
}

export async function reserveBrowserTime(kv) {
  if (!kv || typeof kv.get !== "function") {
    return { ok: false, error: "Browser time is capped and the memory store is needed to count it. I did not open a browser." };
  }
  const key = "ace:browser-ms:" + new Date().toISOString().slice(0, 10);
  const used = Number(await kv.get(key) || 0);
  if (!Number.isFinite(used) || used + BROWSER_SESSION_MS > BROWSER_DAY_CAP_MS) {
    return { ok: false, error: "Today's free browser minutes are used up. I did not open a browser." };
  }
  await kv.put(key, String(used + BROWSER_SESSION_MS));
  return { ok: true };
}

function labelOf(step) {
  if (step.type === "search") return "Search for " + step.query;
  if (step.type === "document") return "Save document " + step.title;
  if (step.type === "click") return "Click " + step.target;
  if (step.type === "type") return "Type into " + step.field;
  if (step.type === "submit") return "Submit " + step.label;
  return (step.type === "read" ? "Read " : "Open ") + step.url;
}

function stripTags(html) {
  return decode(String(html || "").replace(/<script[\s\S]*?<\/script>/gi, " ").replace(/<style[\s\S]*?<\/style>/gi, " ").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim());
}

function decode(text) {
  return String(text || "").replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, "\"").replace(/&#39;/g, "'");
}

function isSearchEngineUrl(raw) {
  let url;
  try {
    url = new URL(String(raw || ""));
  } catch (error) {
    return true;
  }
  const host = url.hostname.toLowerCase().replace(/^www\./, "");
  return ["duckduckgo.com", "bing.com", "mojeek.com"].some((item) => host === item || host.endsWith("." + item));
}

function isRealTitle(title) {
  const text = String(title || "").replace(/\s+/g, " ").trim();
  if (text.length < 3) return false;
  return !/^(here|link|click|click here|more|result|results|search)$/i.test(text);
}

function unescapeDuck(href) {
  const value = decode(href);
  const wrapped = value.match(/[?&]uddg=([^&]+)/);
  if (wrapped) {
    try { return decodeURIComponent(wrapped[1]); } catch (error) { return ""; }
  }
  if (/^https?:\/\//i.test(value)) return value;
  return "";
}

function bingTarget(href) {
  const value = decode(href);
  const match = value.match(/[?&]u=a1([A-Za-z0-9_-]+)/);
  if (!match) return "";
  try {
    const body = match[1].replace(/-/g, "+").replace(/_/g, "/");
    const padded = body + "=".repeat((4 - (body.length % 4)) % 4);
    const text = atob(padded);
    return /^https?:\/\//i.test(text) ? text : "";
  } catch (error) {
    return "";
  }
}

async function readDocs(kv) {
  const raw = await kv.get(DOCS_KEY);
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch (error) {
    return [];
  }
}
