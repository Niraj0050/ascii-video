/* Same-origin Web Worker wrapping single-threaded @ffmpeg/core (v0.12.10).
 * Streams large local files directly from disk via WORKERFS — no RAM blowup
 * and no COOP/COEP headers required (works natively on Vercel).
 */

const CORE_BASE = "https://cdn.jsdelivr.net/npm/@ffmpeg/core@0.12.10/dist/umd";
let corePromise = null;
let coreInstance = null;

async function fetchWasmWithProgress(url) {
  const res = await fetch(url);
  if (!res.ok) {
    throw new Error(`Failed to download FFmpeg WASM (HTTP ${res.status})`);
  }
  const total = parseInt(res.headers.get("content-length") || "0", 10);
  if (!res.body || !total) {
    return new Uint8Array(await res.arrayBuffer());
  }

  const reader = res.body.getReader();
  const chunks = [];
  let received = 0;

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    chunks.push(value);
    received += value.byteLength;
    self.postMessage({
      type: "download-progress",
      ratio: Math.min(1, received / total),
      received,
      total,
    });
  }

  const merged = new Uint8Array(received);
  let offset = 0;
  for (const c of chunks) {
    merged.set(c, offset);
    offset += c.byteLength;
  }
  return merged;
}

async function getCore() {
  if (coreInstance) return coreInstance;
  if (!corePromise) {
    corePromise = (async () => {
      self.postMessage({ type: "status", text: "Loading converter engine (first time only)…" });
      importScripts(`${CORE_BASE}/ffmpeg-core.js`);
      const wasmBinary = await fetchWasmWithProgress(`${CORE_BASE}/ffmpeg-core.wasm`);
      self.postMessage({ type: "status", text: "Initializing FFmpeg…" });
      const core = await self.createFFmpegCore({
        wasmBinary,
        locateFile: (path) => `${CORE_BASE}/${path}`,
      });
      coreInstance = core;
      return core;
    })();
  }
  return corePromise;
}

self.onmessage = async (e) => {
  const { id, type, file, startSec, durationSec } = e.data || {};
  if (type !== "convert") return;

  const logs = [];
  let core = null;
  const inputDir = "/input";
  const outputPath = "/output.mp4";
  let mounted = false;

  try {
    core = await getCore();

    core.setLogger(({ message }) => {
      if (message) {
        logs.push(message);
        if (logs.length > 30) logs.shift();
      }
    });

    core.setProgress(({ progress }) => {
      if (Number.isFinite(progress)) {
        self.postMessage({
          type: "progress",
          id,
          ratio: Math.max(0, Math.min(1, progress)),
        });
      }
    });

    try {
      core.FS.unlink(outputPath);
    } catch {
      /* ignore */
    }
    try {
      core.FS.unmount(inputDir);
    } catch {
      /* ignore */
    }
    try {
      core.FS.mkdir(inputDir);
    } catch {
      /* ignore */
    }

    core.FS.mount(core.FS.filesystems.WORKERFS, { files: [file] }, inputDir);
    mounted = true;

    const inputPath = `${inputDir}/${file.name}`;
    const basePrefix = ["-y"];
    if (Number.isFinite(startSec) && startSec > 0) {
      basePrefix.push("-ss", String(startSec));
    }
    if (Number.isFinite(durationSec) && durationSec > 0) {
      basePrefix.push("-t", String(durationSec));
    }

    const commonVideoArgs = [
      "-i",
      inputPath,
      "-vf",
      "scale=640:-2",
      "-c:v",
      "libx264",
      "-preset",
      "ultrafast",
      "-crf",
      "26",
      "-pix_fmt",
      "yuv420p",
    ];

    // Keep original audio as AAC; if audio stream fails/missing, automatically retry video-only
    self.postMessage({ type: "status", text: "Converting clip (with audio) to H.264…" });
    let ret = core.exec(
      ...basePrefix,
      ...commonVideoArgs,
      "-c:a",
      "aac",
      "-b:a",
      "128k",
      "-movflags",
      "+faststart",
      outputPath
    );
    if (ret !== 0) {
      try {
        core.FS.unlink(outputPath);
      } catch {
        /* ignore */
      }
      self.postMessage({ type: "status", text: "Retrying clip conversion (video only)…" });
      ret = core.exec(
        ...basePrefix,
        ...commonVideoArgs,
        "-an",
        "-movflags",
        "+faststart",
        outputPath
      );
    }
    if (ret !== 0) {
      const tail = logs.slice(-4).join(" | ");
      throw new Error(`FFmpeg exited with code ${ret}${tail ? `: ${tail}` : ""}`);
    }

    const outData = core.FS.readFile(outputPath);
    const copy = new Uint8Array(outData);
    try {
      core.FS.unlink(outputPath);
    } catch {
      /* ignore */
    }

    self.postMessage({ type: "done", id, buffer: copy.buffer }, [copy.buffer]);
  } catch (err) {
    self.postMessage({
      type: "error",
      id,
      message: err && err.message ? err.message : String(err),
      logs: logs.slice(-5),
    });
  } finally {
    if (core && mounted) {
      try {
        core.FS.unmount(inputDir);
      } catch {
        /* ignore */
      }
    }
  }
};
