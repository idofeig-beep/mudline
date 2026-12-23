// The battlefields. Every module asks MAP for what differs between them; what a map leaves out is as it is in the swamp.
import { SWAMP } from './map-swamp.js';
import { CANYON } from './map-canyon.js';
import { CITY } from './map-city.js';
export const MAPS = { swamp: SWAMP, canyon: CANYON, city: CITY }, MAPLIST = [SWAMP, CANYON, CITY].filter(m => !m.hidden);
const ask = () => { try { const u = new URLSearchParams(location.search || '').get('map'); if (u) return u; } catch {} try { const s = sessionStorage.getItem('mudline.map'); if (s) return s; } catch {} try { const l = localStorage.getItem('mudline.map'); if (l) return l; } catch {} try { const m = document.cookie.match(/(?:^|; )mudline=([^;]*)/); if (m) return JSON.parse(decodeURIComponent(m[1])).map; } catch {} return null; };
/** the map this page was opened with. Another one is chosen by storing its name and loading the page again */
export const MAP = MAPS[globalThis.MUDMAP || ask()] || SWAMP;
const own = new Set(MAP.own || []);
/** address of a file in assets/world, or of this map's own version of it */
export const asset = f => new URL(`../assets/${own.has(f) ? MAP.dir : 'world'}/${f}`, import.meta.url).href;
