// Loads binary assets. The sound pack is stored in two halves.
const get = async u => { const r = await fetch(u); if (!r.ok) throw new Error(u + ' ' + r.status); return r.arrayBuffer(); };
export async function getBin(url) {
  if (!url.endsWith('/snd.bin')) return get(url);
  const [a, b] = await Promise.all([get(url.replace('snd.bin', 'snd0.bin')), get(url.replace('snd.bin', 'snd1.bin'))]), o = new Uint8Array(a.byteLength + b.byteLength); o.set(new Uint8Array(a)); o.set(new Uint8Array(b), a.byteLength); return o.buffer;
}
