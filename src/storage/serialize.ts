/**
 * Export/import of simulation states as portable files. Typed arrays are encoded as
 * base64 with a type tag; the JSON is gzip-compressed when CompressionStream is available.
 */
const TA: Record<string, any> = { Float32Array, Float64Array, Int32Array, Int16Array, Uint8Array, Uint16Array, Uint32Array, Int8Array, Uint8ClampedArray };

function toB64(u8: Uint8Array): string {
  let s = '';
  const CH = 0x8000;
  for (let i = 0; i < u8.length; i += CH) s += String.fromCharCode.apply(null, u8.subarray(i, i + CH) as unknown as number[]);
  return btoa(s);
}
function fromB64(b: string): Uint8Array {
  const s = atob(b);
  const u = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) u[i] = s.charCodeAt(i);
  return u;
}
export function encodeJSON(value: unknown): string {
  return JSON.stringify(value, (_k, v) => {
    if (ArrayBuffer.isView(v) && !(v instanceof DataView)) {
      const u8 = new Uint8Array(v.buffer, v.byteOffset, v.byteLength);
      return { __ta: v.constructor.name, b64: toB64(u8) };
    }
    if (v instanceof Map) return { __map: [...v.entries()] };
    return v;
  });
}
export function decodeJSON<T>(text: string): T {
  return JSON.parse(text, (_k, v) => {
    if (v && typeof v === 'object' && v.__ta) {
      const u8 = fromB64(v.b64);
      const C = TA[v.__ta];
      const buf = u8.buffer.slice(u8.byteOffset, u8.byteOffset + u8.byteLength);
      return new C(buf);
    }
    if (v && typeof v === 'object' && v.__map) return new Map(v.__map);
    return v;
  }) as T;
}
export async function compress(text: string): Promise<Blob> {
  if (typeof CompressionStream === 'undefined') return new Blob([text], { type: 'application/json' });
  const cs = new Blob([text]).stream().pipeThrough(new CompressionStream('gzip'));
  return new Response(cs).blob();
}
export async function decompress(file: Blob): Promise<string> {
  const head = new Uint8Array(await file.slice(0, 2).arrayBuffer());
  if (head[0] === 0x1f && head[1] === 0x8b && typeof DecompressionStream !== 'undefined') {
    const ds = file.stream().pipeThrough(new DecompressionStream('gzip'));
    return new Response(ds).text();
  }
  return file.text();
}
