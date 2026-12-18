// Binary DPI metadata injectors & high-resolution PNG strip encoder (exact 300 DPI PNG + 72 DPI JPEG)

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(bytes: Uint8Array): number {
  let crc = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) {
    crc = CRC_TABLE[(crc ^ bytes[i]) & 0xff] ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function makePngChunk(type: string, data: Uint8Array): Uint8Array {
  const chunk = new Uint8Array(12 + data.length);
  const view = new DataView(chunk.buffer);
  view.setUint32(0, data.length, false);
  chunk[4] = type.charCodeAt(0);
  chunk[5] = type.charCodeAt(1);
  chunk[6] = type.charCodeAt(2);
  chunk[7] = type.charCodeAt(3);
  chunk.set(data, 8);
  const crc = crc32(chunk.subarray(4, 8 + data.length));
  view.setUint32(8 + data.length, crc, false);
  return chunk;
}

function makePhysChunk(dpiX: number, dpiY: number): Uint8Array {
  const pxPerMeterX = Math.round(dpiX / 0.0254);
  const pxPerMeterY = Math.round(dpiY / 0.0254);
  const data = new Uint8Array(9);
  const view = new DataView(data.buffer);
  view.setUint32(0, pxPerMeterX, false);
  view.setUint32(4, pxPerMeterY, false);
  data[8] = 1; // meter unit
  return makePngChunk('pHYs', data);
}

/**
 * Inserts (or replaces) the pHYs DPI chunk right after IHDR in a PNG Blob.
 */
export async function injectPngDpi(pngBlob: Blob, dpi: number): Promise<Blob> {
  const buf = new Uint8Array(await pngBlob.arrayBuffer());
  // PNG signature (8 bytes) + IHDR chunk (25 bytes) = 33 bytes
  if (buf.length < 33) return pngBlob;

  const physChunk = makePhysChunk(dpi, dpi);
  const before = buf.subarray(0, 33);
  const after = buf.subarray(33);

  // Strip existing pHYs if present at byte 33
  let restOffset = 0;
  if (
    after.length >= 21 &&
    after[4] === 0x70 &&
    after[5] === 0x48 &&
    after[6] === 0x59 &&
    after[7] === 0x73
  ) {
    const existingLen = new DataView(after.buffer, after.byteOffset).getUint32(0, false);
    restOffset = 12 + existingLen;
  }

  const out = new Uint8Array(before.length + physChunk.length + (after.length - restOffset));
  out.set(before, 0);
  out.set(physChunk, before.length);
  out.set(after.subarray(restOffset), before.length + physChunk.length);
  return new Blob([out], { type: 'image/png' });
}

/**
 * Sets JFIF APP0 DPI density (e.g. 72 DPI) in a JPEG Blob.
 */
export async function injectJpegDpi(jpegBlob: Blob, dpi: number): Promise<Blob> {
  const buf = new Uint8Array(await jpegBlob.arrayBuffer());
  if (buf.length < 20 || buf[0] !== 0xff || buf[1] !== 0xd8) return jpegBlob;

  // Check if APP0 JFIF header exists right after SOI
  if (
    buf[2] === 0xff &&
    buf[3] === 0xe0 &&
    buf[6] === 0x4a &&
    buf[7] === 0x46 &&
    buf[8] === 0x49 &&
    buf[9] === 0x46 &&
    buf[10] === 0x00
  ) {
    const copy = buf.slice();
    copy[13] = 1; // units: dots per inch
    copy[14] = (dpi >> 8) & 0xff;
    copy[15] = dpi & 0xff;
    copy[16] = (dpi >> 8) & 0xff;
    copy[17] = dpi & 0xff;
    return new Blob([copy], { type: 'image/jpeg' });
  }

  const app0 = new Uint8Array([
    0xff, 0xe0, 0x00, 0x10,
    0x4a, 0x46, 0x49, 0x46, 0x00,
    0x01, 0x01, 0x01,
    (dpi >> 8) & 0xff, dpi & 0xff,
    (dpi >> 8) & 0xff, dpi & 0xff,
    0x00, 0x00,
  ]);
  const out = new Uint8Array(2 + app0.length + (buf.length - 2));
  out.set(buf.subarray(0, 2), 0);
  out.set(app0, 2);
  out.set(buf.subarray(2), 2 + app0.length);
  return new Blob([out], { type: 'image/jpeg' });
}

/**
 * Streams horizontal rendered canvas strips into a genuine lossless 300 DPI PNG Blob
 * even when width or height exceeds Chromium's single-canvas 16,384 px limit (e.g., 40×60" @ 300 DPI = 12000×18000 px).
 */
export async function encodeStrippedPng(
  width: number,
  height: number,
  dpi: number,
  renderStrip: (stripY: number, stripH: number) => ImageData
): Promise<Blob> {
  const ihdrData = new Uint8Array(13);
  const ihdrView = new DataView(ihdrData.buffer);
  ihdrView.setUint32(0, width, false);
  ihdrView.setUint32(4, height, false);
  ihdrData[8] = 8; // bit depth
  ihdrData[9] = 6; // color type RGBA
  ihdrData[10] = 0;
  ihdrData[11] = 0;
  ihdrData[12] = 0;

  const signature = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]);
  const ihdrChunk = makePngChunk('IHDR', ihdrData);
  const physChunk = makePhysChunk(dpi, dpi);

  const compression = new CompressionStream('deflate');
  const writer = compression.writable.getWriter();

  const compressedPromise = new Response(compression.readable).arrayBuffer();

  const stripHeight = Math.min(height, 1024);
  const rowStride = width * 4 + 1;
  const rowBuf = new Uint8Array(rowStride * stripHeight);

  for (let y = 0; y < height; y += stripHeight) {
    const curH = Math.min(stripHeight, height - y);
    const imgData = renderStrip(y, curH);
    const rgba = imgData.data;

    const neededBytes = curH * rowStride;
    const chunkSlice = curH === stripHeight ? rowBuf : rowBuf.subarray(0, neededBytes);
    for (let r = 0; r < curH; r++) {
      const dstOff = r * rowStride;
      chunkSlice[dstOff] = 0; // PNG filter type 0 (None)
      chunkSlice.set(rgba.subarray(r * width * 4, (r + 1) * width * 4), dstOff + 1);
    }
    await writer.write(chunkSlice.slice());
  }
  await writer.close();

  const compressedBytes = new Uint8Array(await compressedPromise);
  const idatChunks: Uint8Array[] = [];
  const maxIdat = 1024 * 1024;
  for (let offset = 0; offset < compressedBytes.length; offset += maxIdat) {
    idatChunks.push(makePngChunk('IDAT', compressedBytes.subarray(offset, offset + maxIdat)));
  }
  const iendChunk = makePngChunk('IEND', new Uint8Array(0));

  const parts: BlobPart[] = [
    signature.buffer as ArrayBuffer,
    ihdrChunk.buffer as ArrayBuffer,
    physChunk.buffer as ArrayBuffer,
    ...idatChunks.map((c) => c.buffer as ArrayBuffer),
    iendChunk.buffer as ArrayBuffer,
  ];
  return new Blob(parts, { type: 'image/png' });
}
