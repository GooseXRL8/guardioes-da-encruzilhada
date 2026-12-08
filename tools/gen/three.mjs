// three.js do projeto + o mínimo que o GLTFExporter/GLTFLoader r170 precisam no Node para gravar e reler texturas.
import { deflateSync } from 'node:zlib';
import assert from 'node:assert';
import * as THREE from 'three';
import { GLTFExporter } from 'three/addons/exporters/GLTFExporter.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

export { THREE, GLTFExporter, GLTFLoader, mergeGeometries };
export const V = (x, y, z = 0) => new THREE.Vector3(x, y, z);
export const UP = V(0, 1, 0), FWD = V(0, 0, 1);
export const PI = Math.PI;

// shortcut: PNG RGBA com filtro 0 (maior que Up/Paeth); trocar se os .glb pesarem.
const CRC = Uint32Array.from({ length: 256 }, (_, n) => { for (let k = 0; k < 8; k++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1; return n >>> 0; });
const crc32 = (b) => { let c = ~0; for (const x of b) c = CRC[(c ^ x) & 255] ^ (c >>> 8); return ~c >>> 0; };
assert.equal(crc32(Buffer.from('IEND')), 0xae426082);
export function encodePNG(w, h, rgba) {
  const row = w * 4 + 1, raw = Buffer.alloc(row * h);
  for (let y = 0; y < h; y++) raw.set(rgba.subarray(y * w * 4, (y + 1) * w * 4), y * row + 1);
  const chunk = (type, data) => { const c = Buffer.alloc(12 + data.length); c.writeUInt32BE(data.length, 0); c.write(type, 4, 'latin1'); c.set(data, 8); c.writeUInt32BE(crc32(c.subarray(4, 8 + data.length)), 8 + data.length); return c; };
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = 6;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', deflateSync(raw, { level: 9 })), chunk('IEND', Buffer.alloc(0))]);
}

// shortcut: imita só o que GLTFExporter/GLTFLoader r170 usam com DataTexture; refazer as conferências de releitura se o three mudar.
globalThis.FileReader = class { readAsArrayBuffer(b) { b.arrayBuffer().then((r) => { this.result = r; this.onloadend?.(); }); } };
globalThis.ImageData = class { constructor(data, width, height) { Object.assign(this, { data, width, height }); } };
globalThis.OffscreenCanvas = class {
  constructor(w, h) { this.width = w; this.height = h; }
  getContext() { return { translate() {}, scale() {}, putImageData: (img) => { this.img = img; } }; }
  async convertToBlob({ type }) { if (type !== 'image/png') throw new Error('só PNG: ' + type); return new Blob([encodePNG(this.img.width, this.img.height, this.img.data)], { type }); }
};
globalThis.self ??= globalThis; // GLTFLoader.loadImageSource lê self.URL
globalThis.createImageBitmap = async (blob) => { const b = Buffer.from(await blob.arrayBuffer()); return { width: b.readUInt32BE(16), height: b.readUInt32BE(20), close() {} }; }; // só o IHDR
