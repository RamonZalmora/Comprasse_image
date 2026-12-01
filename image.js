"use strict";

function binaryTools() {
  const table = Uint32Array.from({ length: 256 }, (_, i) => {
    for (let bit = 0; bit < 8; bit++) i = (i >>> 1) ^ ((i & 1) ? 0xedb88320 : 0);
    return i >>> 0;
  });
  function crc32(bytes) {
    let crc = 0xffffffff;
    for (const byte of bytes) crc = (crc >>> 8) ^ table[(crc ^ byte) & 255];
    return (crc ^ 0xffffffff) >>> 0;
  }

  async function withPrintDensity(blob, type, dpi) {
    const bytes = new Uint8Array(await blob.arrayBuffer());
    if (type === "image/jpeg") {
      if (bytes[2] === 0xff && bytes[3] === 0xe0 &&
          String.fromCharCode(...bytes.subarray(6, 11)) === "JFIF\0") {
        bytes.set([1, dpi >> 8, dpi & 255, dpi >> 8, dpi & 255], 13);
        return new Blob([bytes], { type });
      }
      const jfif = new Uint8Array([255, 224, 0, 16, 74, 70, 73, 70, 0, 1, 1, 1,
        dpi >> 8, dpi & 255, dpi >> 8, dpi & 255, 0, 0]);
      return new Blob([bytes.subarray(0, 2), jfif, bytes.subarray(2)], { type });
    }
    const density = new Uint8Array(21);
    const view = new DataView(density.buffer);
    view.setUint32(0, 9);
    density.set([112, 72, 89, 115], 4);
    view.setUint32(8, Math.round(dpi / 0.0254));
    view.setUint32(12, Math.round(dpi / 0.0254));
    density[16] = 1;
    view.setUint32(17, crc32(density.subarray(4, 17)));
    const parts = [bytes.subarray(0, 33), density];
    const source = new DataView(bytes.buffer);
    for (let offset = 33; offset < bytes.length;) {
      const end = offset + source.getUint32(offset) + 12;
      if (source.getUint32(offset + 4) !== 0x70485973) parts.push(bytes.subarray(offset, end));
      offset = end;
    }
    return new Blob(parts, { type });
  }
  return { crc32, withPrintDensity };
}

function imageWorker() {
  const { withPrintDensity } = binaryTools();

  function resize(source, width, height, smoothing) {
    const canvas = new OffscreenCanvas(width, height);
    const ctx = canvas.getContext("2d");
    ctx.imageSmoothingEnabled = smoothing;
    if (smoothing) ctx.imageSmoothingQuality = "high";
    ctx.drawImage(source, 0, 0, width, height);
    return canvas;
  }

  function finishPixels(canvas, sharpness, step) {
    const { width, height } = canvas;
    const ctx = canvas.getContext("2d");
    const stride = width * 4;
    let previous;
    for (let top = 0; top < height; top += 64) {
      const rows = Math.min(64, height - top);
      const strip = ctx.getImageData(0, top, width, Math.min(rows + 1, height - top));
      const input = new Uint8ClampedArray(strip.data);
      for (let y = 0; y < rows; y++) {
        const above = y ? input.subarray((y - 1) * stride, y * stride) : previous;
        for (let x = 0; x < width; x++) {
          const base = y * stride + x * 4;
          if (!input[base + 3]) continue;
          const left = x ? base - 4 : base;
          const right = x + 1 < width ? base + 4 : base;
          const below = y + top + 1 < height ? base + stride : base;
          const up = x * 4;
          const wa = above ? above[up + 3] : input[base + 3];
          const wl = input[left + 3], wr = input[right + 3], wb = input[below + 3];
          const weight = wa + wl + wr + wb;
          for (let c = 0; c < 3; c++) {
            let value = input[base + c];
            if (sharpness && weight) {
              const av = above ? above[up + c] : value;
              const blur = (av * wa + input[left + c] * wl + input[right + c] * wr +
                input[below + c] * wb) / weight;
              value += sharpness * (value - blur);
            }
            strip.data[base + c] = step ? Math.round(value / step) * step : value;
          }
        }
      }
      previous = input.slice((rows - 1) * stride, rows * stride);
      ctx.putImageData(strip, 0, top, 0, 0, width, rows);
    }
  }

  self.onmessage = async ({ data: { file, settings, inputType } }) => {
    let bitmap;
    let intermediate;
    let canvas;
    try {
      bitmap = await createImageBitmap(file);
      const factor = settings.size / Math.max(bitmap.width, bitmap.height);
      const width = Math.max(1, Math.round(bitmap.width * factor));
      const height = Math.max(1, Math.round(bitmap.height * factor));
      const smooth = settings.model !== "pixel";
      if (smooth && settings.quality === "detail" && (factor >= 2 || factor <= 0.5)) {
        const scale = Math.sqrt(factor);
        intermediate = resize(bitmap, Math.max(1, Math.round(bitmap.width * scale)),
          Math.max(1, Math.round(bitmap.height * scale)), true);
      }
      canvas = resize(intermediate || bitmap, width, height, smooth);
      bitmap.close();
      if (intermediate) intermediate.width = 1;
      const type = settings.format === "original" ? inputType : "image/" + settings.format;
      const sharpness = smooth && settings.quality !== "fast"
        ? (settings.quality === "detail" ? 0.65 : 0.32) * (settings.model === "smooth" ? 0.35 : 1)
        : 0;
      const step = type === "image/png" ? ({ none: 0, medium: 8, extreme: 32 })[settings.compression] : 0;
      if (sharpness || step) finishPixels(canvas, sharpness, step);
      if (type === "image/jpeg") {
        const ctx = canvas.getContext("2d");
        ctx.globalCompositeOperation = "destination-over";
        ctx.fillStyle = "white";
        ctx.fillRect(0, 0, width, height);
      }
      let blob = await canvas.convertToBlob({
        type, quality: ({ none: 1, medium: 0.86, extreme: 0.55 })[settings.compression],
      });
      if (settings.dpi) blob = await withPrintDensity(blob, type, settings.dpi);
      self.postMessage({ blob, width, height });
    } catch (error) {
      self.postMessage({ error: error.message || "Gambar gagal diproses." });
    } finally {
      bitmap?.close();
      if (canvas) canvas.width = 1;
      if (intermediate) intermediate.width = 1;
    }
  };
}

function createImageWorker() {
  const source = 'const binaryTools = ' + binaryTools.toString() + '; (' + imageWorker.toString() + ')();';
  const url = URL.createObjectURL(new Blob([source], { type: "text/javascript" }));
  try {
    return new Worker(url);
  } finally {
    URL.revokeObjectURL(url);
  }
}

async function makeZip(entries) {
  if (entries.length > 65535) throw new Error("ZIP klasik mendukung maksimal 65.535 file.");
  const encoder = new TextEncoder();
  const { crc32 } = binaryTools();
  const parts = [], directory = [];
  let offset = 0;
  let directoryLength = 0;
  for (const { path, blob } of entries) {
    const name = encoder.encode(path);
    if (name.length > 65535 || offset + blob.size + 30 + name.length > 0xffffffff) {
      throw new Error("ZIP melebihi batas 4 GB. Unduh ZIP per sesi atau unduh satuan.");
    }
    const content = new Uint8Array(await blob.arrayBuffer());
    const checksum = crc32(content);
    const local = new DataView(new ArrayBuffer(30));
    const central = new DataView(new ArrayBuffer(46));
    local.setUint32(0, 0x04034b50, true);
    central.setUint32(0, 0x02014b50, true);
    central.setUint16(4, 20, true);
    for (const [header, start] of [[local, 4], [central, 6]]) {
      header.setUint16(start, 20, true);
      header.setUint16(start + 2, 0x0800, true);
      header.setUint16(start + 8, 33, true);
      header.setUint32(start + 10, checksum, true);
      header.setUint32(start + 14, blob.size, true);
      header.setUint32(start + 18, blob.size, true);
      header.setUint16(start + 22, name.length, true);
    }
    central.setUint32(42, offset, true);
    parts.push(local.buffer, name, blob);
    directory.push(central.buffer, name);
    offset += 30 + name.length + blob.size;
    directoryLength += 46 + name.length;
  }
  if (offset + directoryLength + 22 > 0xffffffff) throw new Error("ZIP melebihi batas 4 GB.");
  const end = new DataView(new ArrayBuffer(22));
  end.setUint32(0, 0x06054b50, true);
  end.setUint16(8, entries.length, true);
  end.setUint16(10, entries.length, true);
  end.setUint32(12, directoryLength, true);
  end.setUint32(16, offset, true);
  return new Blob([...parts, ...directory, end.buffer], { type: "application/zip" });
}
