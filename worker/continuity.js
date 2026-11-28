const TRANSCRIPT_KEY = "ace:transcript";
const TASK_KEY = "ace:task";
const PENDING_KEY = "ace:pending";

export async function loadTranscript(kv) {
  return read(kv, TRANSCRIPT_KEY, []);
}

export async function appendTranscript(kv, turns) {
  const current = await loadTranscript(kv);
  const next = current.concat(turns).slice(-16).map((item) => ({
    role: item.role === "model" || item.role === "ace" ? "model" : "user",
    text: String(item.text || "").slice(0, 800),
  })).filter((item) => item.text);
  await kv.put(TRANSCRIPT_KEY, JSON.stringify(next));
  return next;
}

export function contentsFrom(message, history) {
  const turns = (Array.isArray(history) ? history : []).slice(-8).filter((item) => item && item.text).map((item) => ({
    role: item.role === "model" || item.role === "ace" ? "model" : "user",
    parts: [{ text: String(item.text).slice(0, 800) }],
  }));
  while (turns.length && turns[0].role === "model") turns.shift();
  const last = turns[turns.length - 1];
  if (last && last.role === "user" && last.parts[0].text === message) turns.pop();
  turns.push({ role: "user", parts: [{ text: message }] });
  return turns;
}

export async function loadTask(kv) {
  return read(kv, TASK_KEY, null);
}

export async function saveTask(kv, task) {
  const stored = {
    title: String(task.title || "Task").slice(0, 140),
    status: task.status === "done" ? "done" : "paused",
    stepsDone: (task.stepsDone || []).slice(-12).map((item) => String(item).slice(0, 240)),
    nextStep: String(task.nextStep || "").slice(0, 240),
    updatedAt: new Date().toISOString(),
  };
  await kv.put(TASK_KEY, JSON.stringify(stored));
  return stored;
}

export function resumeReply(task) {
  if (!task) return "I do not have an unfinished task stored.";
  const done = task.stepsDone && task.stepsDone.length ? task.stepsDone.join("; ") : "nothing yet";
  return "We stopped on \"" + task.title + "\". Done: " + done + ". Next: " + (task.nextStep || "you tell me the next step") + ".";
}

export async function storePending(kv, pending) {
  await kv.put(PENDING_KEY, JSON.stringify(pending));
}

export async function takePending(kv, id) {
  const pending = await read(kv, PENDING_KEY, null);
  if (!pending || pending.id !== id) return null;
  await kv.put(PENDING_KEY, "");
  return pending;
}

async function read(kv, key, fallback) {
  const raw = await kv.get(key);
  if (!raw) return fallback;
  try {
    return JSON.parse(raw);
  } catch (error) {
    return fallback;
  }
}
