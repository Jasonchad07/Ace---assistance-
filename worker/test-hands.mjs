import worker from "./ace-brain.js";
import { isBlockedUrl, isSecretInput, planFromMessage, executePlan, reportResults, reserveBrowserTime, BROWSER_DAY_CAP_MS } from "./hands.js";

let passed = 0;
let failed = 0;
function assert(condition, label) {
  if (condition) {
    passed += 1;
    console.log("PASS " + label);
  } else {
    failed += 1;
    console.error("FAIL " + label);
  }
}

function kv(seed = {}) {
  const data = new Map(Object.entries(seed));
  return {
    async get(key) { return data.has(key) ? data.get(key) : null; },
    async put(key, value) { data.set(key, String(value)); },
    dump: data,
  };
}

const TOKEN = "phone-token-not-a-key";
const original = globalThis.fetch;

try {
  assert(isBlockedUrl("https://www.fnb.co.za/login"), "FNB is blocked");
  assert(isBlockedUrl("https://payfast.co.za/pay"), "PayFast is blocked");
  assert(isBlockedUrl("https://payments.example.com/"), "a payments host is blocked");
  assert(!isBlockedUrl("https://example.com/docs"), "an ordinary site is allowed");
  assert(isSecretInput("type my password into the box"), "password typing is secret");
  assert(!isSecretInput("type hello into the search box"), "ordinary typing is not secret");

  const bank = await executePlan({}, planFromMessage("open https://www.fnb.co.za"), { fetch: async () => { throw new Error("should not fetch a bank"); } });
  assert(bank.results[0].ok === false && /banking or payment/.test(bank.results[0].error), "opening a bank does not run");
  assert(/Not done/.test(reportResults(bank.results)), "a blocked action is reported as not done");

  let fetched = 0;
  const page = await executePlan({}, planFromMessage("read https://example.com/guide"), {
    fetch: async () => {
      fetched += 1;
      return new Response("<html><title>Example Guide</title><body><p>The battery is 5000 mAh.</p></body></html>", { status: 200 });
    },
  });
  assert(fetched === 1 && page.results[0].ok && /Example Guide/.test(page.results[0].detail) && /5000 mAh/.test(page.results[0].detail), "read reports the real title and text");

  const click = await executePlan({}, planFromMessage("click Buy now"), {});
  assert(click.results[0].ok === false && /not attached/.test(click.results[0].error), "click without a browser is not claimed as done");

  const secret = await executePlan({ BROWSER: {}, browserRunner: async () => ({ ok: true, action: "no", detail: "should not run" }) }, planFromMessage("type my PIN into the password field"), {});
  assert(secret.results[0].ok === false && /will not type/.test(secret.results[0].error), "secret typing is refused before the browser");

  const submit = planFromMessage("submit the form");
  assert(submit.needsApproval === true, "submit needs approval");
  const held = await executePlan({}, submit, { fetch: async () => { throw new Error("should not run"); } });
  assert(held.pending === true && held.results[0].ok === false, "submit is held");

  const store = kv();
  const env = { GEMINI_API_KEY: "gemini-test-key", ACE_MEMORY_TOKEN: TOKEN, ACE_MEMORY: store, GEMINI_MODELS: "gemini-3.5-flash-lite", GEMINI_RETRY_MS: "0" };
  globalThis.fetch = async () => new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: "Noted." }] } }] }), { status: 200 });

  const asked = await post(env, { message: "pay the invoice" });
  assert(asked.status === 200 && asked.body.pending && asked.body.pending.id && /have not submitted or paid/.test(asked.body.reply), "pay asks for yes and does not run");
  const no = await post(env, { message: "hello", confirm: "act_wrong" });
  assert(/nothing waiting/.test(no.body.reply), "a wrong yes does not run an action");

  const doc = await post(env, { message: "save a document called Shopping list: milk and tea" });
  assert(doc.body.results && doc.body.results[0].ok === true && doc.body.doc && doc.body.doc.id, "a document is saved only when the store accepts it");
  assert(/Done:/.test(doc.body.reply), "a saved document is reported as done");

  const task = await post(env, { message: "resume" });
  assert(/Shopping list|stopped/i.test(task.body.reply) && task.body.task && task.body.task.stepsDone.length === 1, "resume names the stored task");

  const history = await post(env, { message: "What did I just ask?", history: [{ role: "user", text: "Earlier I asked about tea." }] });
  assert(history.status === 200, "chat with history still answers");

  const capped = kv({ ["ace:browser-ms:" + new Date().toISOString().slice(0, 10)]: String(BROWSER_DAY_CAP_MS) });
  const reserve = await reserveBrowserTime(capped);
  assert(reserve.ok === false && /used up/.test(reserve.error), "the daily browser cap refuses another session");
} finally {
  globalThis.fetch = original;
}

async function post(env, body) {
  const response = await worker.fetch(new Request("https://ace.test/", {
    method: "POST",
    headers: { Origin: "https://jasonchad07.github.io", "Content-Type": "application/json", "X-ACE-Memory-Token": TOKEN },
    body: JSON.stringify(body),
  }), env);
  const raw = await response.text();
  return { status: response.status, body: raw ? JSON.parse(raw) : null };
}

console.log(passed + " passed, " + failed + " failed");
if (failed) process.exit(1);
