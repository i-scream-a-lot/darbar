/**
 * DARBAR (दरबार) — On-Device Voice Commands via Telegram TinyASR (WASM)
 * Uses dkaraush/tinyasr single-threaded WebAssembly (~885 KB) + TelegramMessenger/TinyASR
 * INT4 model pack (en-ru-uk.tzf.gz, ~31 MB) + silero_vad.onnx.gz (~1.9 MB),
 * downloaded strictly on opt-in click and persisted in Cache Storage.
 * Falls back gracefully to Web Speech API if model download or DecompressionStream fails.
 */

const CACHE_NAME = "darbar-tinyasr-v1";
const WASM_URL = "https://dkaraush.github.io/tinyasr/web/tinyasr.wasm";
const VAD_URL = "https://huggingface.co/TelegramMessenger/TinyASR/resolve/main/models/silero_vad.onnx.gz";
const MODEL_URL = "https://huggingface.co/TelegramMessenger/TinyASR/resolve/main/models/en-ru-uk.tzf.gz";
const MODEL_MB = 31.8;

const WORKER_CODE = `
let x = null, MEM = null, S = 0, M = 0, vad = null;
const mem = () => new Uint8Array(MEM.buffer);
function str(p) {
  if (!p) return "";
  const m = mem();
  let e = p;
  while (m[e]) e++;
  return new TextDecoder().decode(m.slice(p, e));
}
function put(b) {
  const p = x.tinyasr_alloc(b.length);
  mem().set(b, p);
  return [p, b.length];
}
function cstr(s) { return put(new TextEncoder().encode(s + "\\0")); }
function free([p, n]) { x.tinyasr_dealloc(p, n); }
function withPcm(a, f) {
  const p = x.tinyasr_alloc(a.length * 4);
  new Float32Array(MEM.buffer, p, a.length).set(a);
  try { return f(p); } finally { x.tinyasr_dealloc(p, a.length * 4); }
}
function stopSession() {
  if (!S) return;
  try {
    const out = JSON.parse(str(x.tinyasr_session_finish(S)) || "[]");
    postMessage({ type: "events", ev: out });
  } catch {}
  x.tinyasr_session_free(S);
  S = 0;
}
onmessage = async (ev) => {
  const m = ev.data;
  try {
    if (m.type === "init") {
      vad = new Uint8Array(m.vad);
      const now = () => performance.now() / 1000;
      const mod = new WebAssembly.Module(m.wasm);
      x = new WebAssembly.Instance(mod, { env: { now } }).exports;
      MEM = x.memory;
      const a = put(new Uint8Array(m.model));
      const v = put(vad);
      const err = x.tinyasr_alloc(256);
      M = x.tinyasr_load(a[0], a[1], v[0], v[1], err, 256);
      free(a); free(v);
      const loadErr = str(err);
      x.tinyasr_dealloc(err, 256);
      if (!M) throw new Error(loadErr || "Failed to load TinyASR model.");
      postMessage({ type: "ready" });
    } else if (m.type === "start") {
      stopSession();
      const l = cstr("en");
      const err = x.tinyasr_alloc(512);
      mem()[err] = 0;
      S = x.tinyasr_session_new(M, l[0], x.tinyasr_clock(), 1, 0, err, 512);
      const sErr = str(err);
      free(l); x.tinyasr_dealloc(err, 512);
      if (!S) throw new Error(sErr || "Could not start TinyASR session.");
      postMessage({ type: "listening" });
    } else if (m.type === "audio" && S) {
      const raw = str(withPcm(m.x, (p) => x.tinyasr_session_push(S, p, m.x.length)));
      if (raw) {
        postMessage({ type: "events", ev: JSON.parse(raw) });
      }
    } else if (m.type === "stop") {
      stopSession();
      postMessage({ type: "stopped" });
    }
  } catch (err) {
    postMessage({ type: "error", text: err?.message || String(err) });
  }
};
`;

const WORKLET_CODE = `
class DarbarPcmProc extends AudioWorkletProcessor {
  constructor() {
    super();
    this.r = sampleRate / 16000;
    this.t = 0; this.p = 0; this.q = 0; this.o = [];
  }
  process(inputs) {
    const c = inputs[0]?.[0];
    if (!c) return true;
    const r = this.r, n = c.length, x = new Float32Array(n);
    for (let j = 0; j < n; j++) {
      const a = j > 0 ? c[j - 1] : this.p;
      const b = c[j];
      const d = j + 1 < n ? c[j + 1] : c[j];
      x[j] = r >= 2 ? (a + b + d) / 3 : b;
    }
    let t = this.t;
    while (t < n - 1) {
      const k = Math.floor(t), f = t - k;
      const a = k < 0 ? this.q : x[k];
      this.o.push(a + (x[k + 1] - a) * f);
      t += r;
    }
    this.t = t - n; this.p = c[n - 1]; this.q = x[n - 1];
    if (this.o.length >= 640) {
      const out = Float32Array.from(this.o);
      this.o = [];
      this.port.postMessage(out, [out.buffer]);
    }
    return true;
  }
}
registerProcessor("darbar-pcm", DarbarPcmProc);
`;

async function fetchCached(url, onProgress) {
  let cache = null;
  try { cache = await caches.open(CACHE_NAME); } catch {}
  if (cache) {
    const hit = await cache.match(url);
    if (hit) {
      if (onProgress) onProgress(1);
      return await hit.arrayBuffer();
    }
  }
  const res = await fetch(url, { mode: "cors" });
  if (!res.ok) throw new Error(`HTTP ${res.status} loading ${url}`);
  const total = Number(res.headers.get("content-length")) || MODEL_MB * 1e6;
  if (!res.body || !onProgress) {
    const buf = await res.arrayBuffer();
    if (cache) {
      try { await cache.put(url, new Response(buf.slice(0))); } catch {}
    }
    return buf;
  }
  const reader = res.body.getReader();
  const chunks = [];
  let got = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    chunks.push(value);
    got += value.length;
    onProgress(Math.min(0.99, got / total));
  }
  const merged = new Blob(chunks);
  const buf = await merged.arrayBuffer();
  if (cache) {
    try { await cache.put(url, new Response(buf.slice(0))); } catch {}
  }
  onProgress(1);
  return buf;
}

async function gunzipBuffer(gzBuf) {
  if (typeof DecompressionStream === "undefined") {
    throw new Error("This browser lacks DecompressionStream('gzip').");
  }
  const ds = new DecompressionStream("gzip");
  const stream = new Blob([gzBuf]).stream().pipeThrough(ds);
  return await new Response(stream).arrayBuffer();
}

function normalizeWords(ev) {
  if (Array.isArray(ev?.words)) return ev.words.map((w) => w.text || w.word || String(w)).join(" ");
  if (Array.isArray(ev?.open)) return ev.open.map((w) => w.text || w.word || String(w)).join(" ");
  return "";
}

/** Parse spoken English/Hinglish phrases into Darbar table commands */
export function parseVoiceCommand(rawText) {
  const t = String(rawText || "").toLowerCase().replace(/[^a-z\s-]/g, " ").replace(/\s+/g, " ").trim();
  if (!t) return null;

  // Counteractions / Responses first
  if (/\b(chunauti|challenge|bluff|liar|doubt|call it|bull)\b/.test(t)) return { kind: "challenge" };
  if (/\b(allow|pass|okay|ok|accept|fine|let it|go ahead)\b/.test(t)) return { kind: "allow" };
  if (/\b(escape|pay five|dodge)\b/.test(t)) return { kind: "escape" };
  if (/\b(discard|drop|surrender)\b/.test(t)) return { kind: "discard" };
  if (/\b(none|absent|don'?t have|no card|nope)\b/.test(t)) return { kind: "absent" };

  // Role extraction
  let role = null;
  if (/\b(yuvaraj|prince|heir|contessa)\b/.test(t)) role = "Yuvaraj";
  else if (/\b(senapati|commander|general)\b/.test(t)) role = "Senapati";
  else if (/\b(jasoos|spy|whisperer|ambassador)\b/.test(t)) role = "Jasoos";
  else if (/\b(mantri|minister|captain)\b/.test(t)) role = "Mantri";
  else if (/\b(tahsildar|tehsildar|collector|duke)\b/.test(t)) role = "Tahsildar";
  else if (/\b(vetal|betal|ghost|spirit)\b/.test(t)) role = "Vetal";

  if (/\b(block|counter|stop)\b/.test(t)) {
    return { kind: "block", role };
  }

  // Turn actions
  if (/\b(loot all|table loot|everyone)\b/.test(t)) return { kind: "action", action: "loot_table" };
  if (/\b(loot|double steal)\b/.test(t)) return { kind: "action", action: "loot_single" };
  if (/\b(maarkaat|markaat|mar kat|purge)\b/.test(t)) return { kind: "action", action: "maarkaat", role };
  if (/\b(balidhaan|balidan|sacrifice)\b/.test(t)) return { kind: "action", action: "balidhaan" };
  if (/\b(hathya|hatya|coup|execute|eliminate)\b/.test(t)) return { kind: "action", action: "hathya" };
  if (/\b(vadh|wadh|assassinate|kill|blade|strike)\b/.test(t)) return { kind: "action", action: "vadh" };
  if (/\b(adal|badal|swap|exchange)\b/.test(t)) return { kind: "action", action: "adal_badal" };
  if (/\b(chori|steal|rob|snatch)\b/.test(t)) return { kind: "action", action: "chori" };
  if (/\b(tax|three coins|collect three)\b/.test(t)) return { kind: "action", action: "tax" };
  if (/\b(qarz|karz|foreign aid|aid|two coins|loan)\b/.test(t)) return { kind: "action", action: "qarz" };
  if (/\b(kamaai|kamai|income|one coin)\b/.test(t)) return { kind: "action", action: "kamaai" };
  return null;
}

export class TinyAsrVoiceController {
  constructor({ onStatus, onCommand, onTranscript }) {
    this.onStatus = onStatus || (() => {});
    this.onCommand = onCommand || (() => {});
    this.onTranscript = onTranscript || (() => {});
    this.engine = "idle"; // idle | loading | ready | listening | fallback | error
    this.backend = "tinyasr"; // tinyasr | webspeech
    this.progress = 0;
    this.lastTranscript = "";
    this._worker = null;
    this._stream = null;
    this._ctx = null;
    this._recognition = null;
    this._lastFireAt = 0;
    this._lastCmdKey = "";
  }

  get active() {
    return this.engine === "listening";
  }

  _emitTranscript(text, isFinal) {
    this.lastTranscript = text;
    this.onTranscript(text, isFinal);
    const cmd = parseVoiceCommand(text);
    if (!cmd) return;
    const key = `${cmd.kind}:${cmd.action || ""}:${cmd.role || ""}`;
    const now = Date.now();
    // Require final commit or debounce repeated partial matches cleanly
    if (!isFinal && now - this._lastFireAt < 1800) return;
    if (key === this._lastCmdKey && now - this._lastFireAt < 1600) return;
    this._lastCmdKey = key;
    this._lastFireAt = now;
    this.onCommand(cmd, text);
  }

  async _ensureTinyAsr() {
    if (this._worker && (this.engine === "ready" || this.engine === "listening")) return true;
    this.engine = "loading";
    this.progress = 0.02;
    this.onStatus({ engine: "loading", progress: 0.02, text: "Loading TinyASR WASM…" });

    const [wasm, vadGz, modelGz] = await Promise.all([
      fetchCached(WASM_URL),
      fetchCached(VAD_URL),
      fetchCached(MODEL_URL, (p) => {
        this.progress = p;
        const pct = Math.round(p * 100);
        this.onStatus({
          engine: "loading",
          progress: p,
          text: pct < 100 ? `Downloading TinyASR (${pct}%)…` : "Initializing TinyASR…",
        });
      }),
    ]);

    const [vad, model] = await Promise.all([gunzipBuffer(vadGz), gunzipBuffer(modelGz)]);
    const src = URL.createObjectURL(new Blob([WORKER_CODE], { type: "text/javascript" }));
    const worker = new Worker(src);
    this._worker = worker;

    try {
      await new Promise((resolve, reject) => {
        worker.onmessage = (ev) => {
          const m = ev.data;
          if (m.type === "ready") {
            URL.revokeObjectURL(src);
            this.backend = "tinyasr";
            this.engine = "ready";
            resolve();
          } else if (m.type === "listening") {
            this.engine = "listening";
            this.onStatus({ engine: "listening", backend: "tinyasr", text: "TinyASR listening…" });
          } else if (m.type === "events" && Array.isArray(m.ev)) {
            for (const item of m.ev) {
              if (item.type === "commit" || item.type === "replace") {
                const txt = normalizeWords(item);
                if (txt) this._emitTranscript(txt, true);
              } else if (item.type === "partial") {
                const txt = normalizeWords(item);
                if (txt) this._emitTranscript(txt, false);
              }
            }
          } else if (m.type === "stopped") {
            if (this.engine !== "error") {
              this.engine = "ready";
              this.onStatus({ engine: "ready", backend: "tinyasr", text: "TinyASR ready" });
            }
          } else if (m.type === "error") {
            reject(new Error(m.text));
          }
        };
        worker.onerror = (e) => reject(new Error(e?.message || "TinyASR worker failed."));
        worker.postMessage({ type: "init", wasm, vad, model }, [wasm, vad, model]);
      });
    } catch (err) {
      URL.revokeObjectURL(src);
      worker.terminate();
      this._worker = null;
      throw err;
    }
    return true;
  }

  async _startMicTinyAsr() {
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    const ctx = new AudioContext();
    const wUrl = URL.createObjectURL(new Blob([WORKLET_CODE], { type: "text/javascript" }));
    await ctx.audioWorklet.addModule(wUrl);
    URL.revokeObjectURL(wUrl);
    const src = ctx.createMediaStreamSource(stream);
    const node = new AudioWorkletNode(ctx, "darbar-pcm");
    node.port.onmessage = (ev) => {
      if (this._worker && this.engine === "listening") {
        this._worker.postMessage({ type: "audio", x: ev.data }, [ev.data.buffer]);
      }
    };
    src.connect(node);
    if (ctx.state === "suspended") await ctx.resume();
    this._stream = stream;
    this._ctx = ctx;
    this._worker.postMessage({ type: "start" });
  }

  _startFallbackWebSpeech() {
    const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SR) throw new Error("No speech recognition engine available in this browser.");
    const rec = new SR();
    rec.lang = "en-IN";
    rec.continuous = true;
    rec.interimResults = true;
    rec.onresult = (ev) => {
      const last = ev.results[ev.results.length - 1];
      if (!last) return;
      const txt = last[0]?.transcript || "";
      if (txt) this._emitTranscript(txt, Boolean(last.isFinal));
    };
    rec.onend = () => {
      if (this.engine === "listening" && this.backend === "webspeech") {
        try { rec.start(); } catch {}
      }
    };
    rec.onerror = () => {};
    rec.start();
    this._recognition = rec;
    this.backend = "webspeech";
    this.engine = "listening";
    this.onStatus({ engine: "listening", backend: "webspeech", text: "Mic listening (browser fallback)…" });
  }

  async toggle() {
    if (this.engine === "loading") return;
    if (this.engine === "listening") {
      this.stop();
      return;
    }
    try {
      await this._ensureTinyAsr();
      await this._startMicTinyAsr();
    } catch (err) {
      console.warn("TinyASR unavailable, falling back to browser SpeechRecognition:", err);
      try {
        this._startFallbackWebSpeech();
      } catch (fbErr) {
        this.engine = "error";
        this.onStatus({ engine: "error", text: fbErr?.message || err?.message || "Mic unavailable" });
      }
    }
  }

  stop() {
    if (this._worker) {
      try { this._worker.postMessage({ type: "stop" }); } catch {}
    }
    if (this._stream) {
      this._stream.getTracks().forEach((t) => t.stop());
      this._stream = null;
    }
    if (this._ctx) {
      try { this._ctx.close(); } catch {}
      this._ctx = null;
    }
    if (this._recognition) {
      try { this._recognition.onend = null; this._recognition.stop(); } catch {}
      this._recognition = null;
    }
    this.engine = this._worker ? "ready" : "idle";
    this.onStatus({ engine: this.engine, backend: this.backend, text: "Mic off" });
  }
}
