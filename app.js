"use strict";

const byId = (id) => document.getElementById(id);
const sessions = [];
const pending = [];
let sessionNumber = 0;
let processing = false;
let zipping = false;
let worker;
const typeByExtension = { png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg" };

function button(label, action, { disabled = false, className = "" } = {}) {
  const element = document.createElement("button");
  element.type = "button";
  element.textContent = label;
  element.disabled = disabled;
  element.className = className;
  element.addEventListener("click", action);
  return element;
}

function notice(message) {
  byId("notice").textContent = message;
}

function settings() {
  const fields = ["quality", "model", "size", "dpi", "format", "compression", "naming", "prefix"];
  const values = Object.fromEntries(fields.map((id) => [id, byId(id).value]));
  values.size = Number(values.size);
  values.dpi = Number(values.dpi);
  return values;
}

function updateHint() {
  const { quality, model, compression, format, naming } = settings();
  byId("prefix-field").hidden = naming !== "number";
  const qualityNote = {
    fast: "Cepat memakai satu tahap resampling.",
    balanced: "Seimbang menambahkan penajaman ringan.",
    detail: "Detail memakai penajaman lebih kuat dan dua tahap resampling untuk perubahan ukuran besar.",
  };
  const notes = [model === "pixel" ? "Pixel art memakai nearest-neighbor di semua level." : qualityNote[quality]];
  if (compression !== "none" && format !== "jpeg") notes.push("Kompresi PNG mengurangi variasi warna dan mempertahankan transparansi.");
  if (format === "jpeg") notes.push("Area transparan menjadi putih pada JPG.");
  byId("hint").textContent = notes.join(" ");
}

function newSession() {
  const number = ++sessionNumber;
  sessions.push({ number, name: "Produk " + number, items: [], nextNumber: 1 });
  render();
}

function addFiles(session, files) {
  let rejected = 0;
  let accepted = 0;
  for (const file of files) {
    const inputType = typeByExtension[file.name.split(".").pop().toLowerCase()];
    if (!inputType || !file.size) {
      rejected++;
      continue;
    }
    session.items.push({
      file, inputType, number: session.nextNumber++, status: "waiting",
      preview: URL.createObjectURL(file),
    });
    accepted++;
  }
  notice(accepted + " gambar ditambahkan." + (rejected ? " " + rejected + " file dilewati. Pilih PNG atau JPG yang berisi gambar." : ""));
  render();
}

function safeName(name, fallback) {
  const clean = name.replace(/[<>:"/\\|?*\u0000-\u001f]/g, "_").trim().replace(/[. ]+$/g, "");
  return clean || fallback;
}

function outputName(item, options, blob) {
  const original = item.file.name.replace(/\.[^.]+$/, "");
  const oldExtension = item.file.name.split(".").pop();
  const sameType = blob.type === item.inputType;
  const extension = options.format === "original" && sameType ? oldExtension
    : (blob.type === "image/png" ? "png" : "jpg");
  const stem = options.naming === "number" ? options.prefix.trim() + item.number : original;
  return safeName(stem, "gambar-" + item.number) + "." + extension;
}

function download(blob, filename) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 30000);
}

function uniqueName(name, used) {
  let chosen = name;
  let suffix = 2;
  const dot = name.lastIndexOf(".");
  const stem = dot > 0 ? name.slice(0, dot) : name;
  const extension = dot > 0 ? name.slice(dot) : "";
  while (used.has(chosen.toLowerCase())) chosen = stem + " (" + suffix++ + ")" + extension;
  used.add(chosen.toLowerCase());
  return chosen;
}

async function downloadZip(selected, all) {
  zipping = true;
  const folders = new Set();
  const entries = [];
  for (const session of selected) {
    const folder = uniqueName(safeName(session.name, "Produk " + session.number), folders);
    const filenames = new Set();
    for (const item of session.items) {
      if (!item.result) continue;
      const name = uniqueName(item.result.name, filenames);
      entries.push({ path: all ? folder + "/" + name : name, blob: item.result.blob });
    }
  }
  notice("Menyiapkan ZIP berisi " + entries.length + " hasil…");
  render();
  try {
    download(await makeZip(entries), all ? "Kanvas-Besar.zip" : safeName(selected[0].name, "Produk") + ".zip");
    notice("ZIP berisi " + entries.length + " hasil siap diunduh.");
  } catch (error) {
    notice(error.message);
  } finally {
    zipping = false;
    render();
  }
}

function processImage(item, options) {
  return new Promise((resolve, reject) => {
    worker ||= createImageWorker();
    worker.onmessage = ({ data }) => {
      if (data.error) reject(new Error(data.error));
      else resolve(data);
    };
    worker.onerror = (event) => {
      worker.terminate();
      worker = null;
      reject(new Error(event.message || "Proses gambar berhenti."));
    };
    worker.postMessage({ file: item.file, inputType: item.inputType, settings: options });
  });
}

function enqueue(items, redo = false) {
  for (const item of items) {
    if (item.status === "queued" || item.status === "working" || (item.result && !redo)) continue;
    item.status = "queued";
    pending.push(item);
  }
  if (processing) render();
  else void runQueue();
}

async function runQueue() {
  processing = true;
  notice("");
  let passed = 0;
  let failed = 0;
  while (pending.length) {
    const item = pending.shift();
    item.status = "working";
    render();
    try {
      const options = settings();
      const result = await processImage(item, options);
      item.result = { ...result, name: outputName(item, options, result.blob) };
      item.status = "done";
      passed++;
    } catch (error) {
      item.status = "failed";
      item.error = error.message || "Gagal membaca gambar.";
      failed++;
    }
  }
  processing = false;
  if (worker) worker.terminate();
  worker = null;
  notice(passed + " gambar selesai." + (failed ? " " + failed + " gagal. Lihat detail pada antrean." : ""));
  render();
}

function removeItem(session, item) {
  URL.revokeObjectURL(item.preview);
  const index = pending.indexOf(item);
  if (index >= 0) pending.splice(index, 1);
  session.items.splice(session.items.indexOf(item), 1);
}

const statusLabel = { waiting: "Menunggu", queued: "Dalam antrean", working: "Memproses…", done: "Selesai", failed: "Gagal" };

function formatBytes(bytes) {
  if (bytes >= 1024 * 1024) return (bytes / (1024 * 1024)).toFixed(1) + " MB";
  return Math.max(1, Math.round(bytes / 1024)) + " KB";
}

function fileRow(session, item) {
  const row = document.createElement("div");
  row.className = "file";
  const info = document.createElement("div");
  info.className = "file-info";
  const preview = new Image();
  preview.alt = "";
  preview.loading = "lazy";
  preview.src = item.preview;
  const label = document.createElement("div");
  label.className = "file-text";
  const title = document.createElement("strong");
  title.textContent = item.file.name;
  const detail = document.createElement("small");
  const result = item.result;
  const parts = [statusLabel[item.status]];
  if (item.status === "failed") parts.push(item.error);
  if (result) parts.push(result.name, result.width + " × " + result.height + " px", formatBytes(result.blob.size));
  else parts.push(formatBytes(item.file.size));
  detail.textContent = parts.join(" · ");
  label.append(title, detail);
  info.append(preview, label);
  const actions = document.createElement("div");
  actions.className = "actions";
  if (result) actions.append(button("Unduh", () => download(result.blob, result.name)));
  if (result || item.status === "failed") {
    actions.append(button("Proses ulang", () => enqueue([item], true), {
      disabled: item.status === "queued" || item.status === "working",
    }));
  }
  actions.append(button("Hapus", () => { removeItem(session, item); render(); },
    { className: "danger", disabled: item.status === "working" }));
  row.append(info, actions);
  return row;
}

function sessionCard(session) {
  const card = document.createElement("article");
  card.className = "session";
  const head = document.createElement("div");
  head.className = "session-head";
  const name = document.createElement("input");
  name.value = session.name;
  name.setAttribute("aria-label", "Nama sesi " + session.number);
  name.dataset.session = session.number;
  name.maxLength = 100;
  name.addEventListener("input", () => { session.name = name.value; });
  const actions = document.createElement("div");
  actions.className = "actions";
  const hasResult = session.items.some((item) => item.result);
  const canQueue = session.items.some((item) => ["waiting", "failed"].includes(item.status) && !item.result);
  actions.append(
    button("Proses sesi", () => enqueue(session.items), { disabled: !canQueue }),
    button("ZIP sesi", () => downloadZip([session], false), { disabled: !hasResult || zipping }),
    button("Hapus sesi", () => {
      if (session.items.length && !confirm("Hapus sesi beserta semua gambar dan hasilnya?")) return;
      for (const item of [...session.items]) removeItem(session, item);
      sessions.splice(sessions.indexOf(session), 1);
      if (!sessions.length) newSession();
      else render();
    }, { className: "danger", disabled: session.items.some((item) => item.status === "working") }),
  );
  head.append(name, actions);
  const input = document.createElement("input");
  input.type = "file";
  input.accept = ".png,.jpg,.jpeg,image/png,image/jpeg";
  input.multiple = true;
  input.hidden = true;
  input.addEventListener("change", () => addFiles(session, input.files));
  const drop = button("＋ Pilih atau seret PNG / JPG ke sini", () => input.click(), { className: "drop" });
  drop.addEventListener("dragover", (event) => { event.preventDefault(); drop.classList.add("drag"); });
  drop.addEventListener("dragleave", () => drop.classList.remove("drag"));
  drop.addEventListener("drop", (event) => { event.preventDefault(); addFiles(session, event.dataTransfer.files); });
  const list = document.createElement("div");
  list.className = "files";
  list.append(...session.items.map((item) => fileRow(session, item)));
  card.append(head, input, drop, list);
  return card;
}

function render() {
  const active = document.activeElement;
  const activeSession = active?.dataset.session;
  const items = sessions.flatMap((session) => session.items);
  const complete = items.filter((item) => item.result).length;
  byId("stats").textContent = sessions.length + "/10 sesi · " + items.length + " gambar · " + complete + " hasil";
  byId("add").disabled = sessions.length >= 10;
  byId("clear").disabled = processing || (!items.length && sessions.length === 1);
  byId("zip").disabled = !complete || zipping;
  byId("run").disabled = !items.some((item) => ["waiting", "failed"].includes(item.status) && !item.result);
  const list = byId("sessions");
  list.replaceChildren(...sessions.map(sessionCard));
  if (activeSession) {
    const replacement = list.querySelector('[data-session="' + activeSession + '"]');
    replacement?.focus({ preventScroll: true });
    replacement?.setSelectionRange(active.selectionStart, active.selectionEnd);
  }
}

byId("add").addEventListener("click", newSession);
byId("run").addEventListener("click", () => enqueue(sessions.flatMap((session) => session.items)));
byId("zip").addEventListener("click", () => downloadZip(sessions, true));
byId("clear").addEventListener("click", () => {
  if (!confirm("Hapus semua sesi, gambar, dan hasil?")) return;
  for (const session of sessions) for (const item of [...session.items]) removeItem(session, item);
  sessions.length = 0;
  sessionNumber = 0;
  notice("Semua antrean dihapus.");
  newSession();
});
document.querySelector(".settings").addEventListener("change", updateHint);
updateHint();
newSession();
