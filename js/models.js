// models.js: loads the compact .bin models and builds the one shared "military paint" material.
//
// A .bin holds one vertex buffer with all levels of detail in the index buffer (LOD0|LOD1|LOD2).
// A unit is ONE skinned mesh (moving parts are bones), so a tank or a soldier is a single draw call,
// and switching detail is only a change of the draw range (see lodMesh).
import { small } from './textures.js';
import * as T from 'three';
import { getBin } from './bin.js';
import { breathe } from './work.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';

const ROOT = new URL('../assets/units/', import.meta.url);
const cache = new Map();
export let anisotropy = 4;
export const setAnisotropy = n => { anisotropy = n; };

async function image(bytes, srgb) {
  const bmp = await small(await createImageBitmap(new Blob([bytes], { type: 'image/webp' }), { colorSpaceConversion: 'none', premultiplyAlpha: 'none' }));
  const t = new T.Texture(bmp);
  t.flipY = false; t.generateMipmaps = true; t.minFilter = T.LinearMipmapLinearFilter; t.anisotropy = anisotropy;
  t.colorSpace = srgb ? T.SRGBColorSpace : T.NoColorSpace; t.needsUpdate = true;
  return t;
}
export async function loadTexture(name, srgb, repeat) {
  if (!cache.has(name)) cache.set(name, (async () => {
    const t = await image(await (await fetch(new URL(name, ROOT))).arrayBuffer(), srgb);
    if (repeat) t.wrapS = t.wrapT = T.RepeatWrapping;
    return t;
  })());
  return cache.get(name);
}

// -> {name, head, geo:{position,normal,uv,aCol,aMat,skinIndex,skinWeight}, index:Uint32Array, lods:[[start,count]..], tex:{map,nrm,orm,..}, meta}
const REV = { citadel: '?3' }; // count up when a model file changes together with the code that moves it
export function loadBin(name) {
  if (!cache.has(name)) cache.set(name, (async () => {
    await MeshoptDecoder.ready;
    const buf = await getBin(new URL(name + '.bin' + (REV[name] || ''), ROOT).href), n = new DataView(buf).getUint32(0, true);
    const h = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 4, n))), base = 4 + n;
    const dec = (a, mode, Type) => {
      const out = new Uint8Array(a.count * a.size);
      MeshoptDecoder.decodeGltfBuffer(out, a.count, a.size, new Uint8Array(buf, base + a.off, a.len), mode, 'NONE');
      return new Type(out.buffer);
    };
    const V = h.verts, B8 = (a, T_, n, norm) => new T.BufferAttribute(dec(a, 'ATTRIBUTES', T_), n, norm); await breathe(true);
    const q = dec(h.attr.P, 'ATTRIBUTES', Uint16Array), P = new Float32Array(V * 3), k = h.ext / 65535;
    for (let i = 0; i < V; i++) for (let j = 0; j < 3; j++) P[i * 3 + j] = q[i * 4 + j] * k + h.min[j];
    const geo = { position: new T.BufferAttribute(P, 3) }; await breathe();
    geo.normal = B8(h.attr.N, Int8Array, 4, true); await breathe(); geo.uv = B8(h.attr.U, Uint16Array, 2, true); await breathe(); geo.aCol = B8(h.attr.C, Uint8Array, 4, true); geo.aMat = B8(h.attr.M, Uint8Array, 4, true); await breathe();
    if (h.attr.J) { geo.skinIndex = B8(h.attr.J, Uint8Array, 4); geo.skinWeight = B8(h.attr.W, Uint8Array, 4, true); }
    else { geo.skinIndex = B8(h.attr.B, Uint8Array, 4); const w = new Uint8Array(V * 4); for (let i = 0; i < V; i++) w[i * 4] = 255; geo.skinWeight = new T.BufferAttribute(w, 4, true); }
    await breathe();
    const tex = {};
    await Promise.all(Object.entries(h.images).map(async ([key, r]) => { tex[key] = await image(new Uint8Array(buf, base + r.off, r.len), key === 'map' || key === 'camo'); }));
    return { name, head: h, geo, index: dec(h.index, 'TRIANGLES', Uint32Array), lods: h.lods, tex, meta: h.meta };
  })());
  return cache.get(name);
}

// index buffer for a chosen set of groups, all detail levels one after another
export function groupIndex(bin, names) {
  const lods = [], parts = [], G = bin.meta.groups; let total = 0;
  const levels = Math.max(...names.map(n => G[n].length));
  for (let l = 0; l < levels; l++) {
    const start = total;
    for (const n of names) { const [s, c] = bin.lods[G[n][Math.min(l, G[n].length - 1)]]; parts.push(bin.index.subarray(s, s + c)); total += c; }
    lods.push([start, total - start]);
  }
  const Type = bin.head.verts > 65535 ? Uint32Array : Uint16Array, ix = new Type(total); let o = 0;
  for (const p of parts) { ix.set(p, o); o += p.length; }
  return { index: new T.BufferAttribute(ix, 1), lods };
}
export function geometry(bin, index, lods, radius, cy = 0) {
  const g = new T.BufferGeometry();
  for (const k in bin.geo) g.setAttribute(k, bin.geo[k]);
  g.setIndex(index); g.userData.lods = lods;
  g.boundingSphere = new T.Sphere(new T.Vector3(0, cy, 0), radius);
  g.boundingBox = new T.Box3(new T.Vector3(-radius, cy - radius, -radius), new T.Vector3(radius, cy + radius, radius));
  return g;
}
// Detail by draw range. `mesh.lod` is set by war.js from the distance; shadows use one level less.
export function lodMesh(mesh) {
  mesh.lod = 0;
  const set = (l) => { const L = mesh.geometry.userData.lods, r = L[Math.min(l, L.length - 1)]; mesh.geometry.setDrawRange(r[0], r[1]); };
  mesh.onBeforeRender = () => set(mesh.lod);
  mesh.onBeforeShadow = () => set(mesh.shadowLod ?? mesh.lod + 1);
  mesh.onAfterRender = mesh.onAfterShadow = () => {};
  return mesh;
}

// ------------------------------------------------------------------ material
// Vertex data: aCol = sqrt(tint) + baked occlusion; aMat = roughness, metalness, paintable (camouflage), flags.
// Recognition colours are painted by the shader inside a few oriented boxes ("bands") in model space, so they
// stay crisp, follow the surface and wear off at the edges. One uniform `uTeam` changes the team.
export const MAX_BANDS = 8, MAX_HIT = 14;
let shared = null;
export async function initMaterials() {
  if (shared) return shared;
  const [detail, camo] = await Promise.all([loadTexture('detail.webp', false, true), loadTexture('camo.webp', false, true)]);
  return shared = { uDetail: { value: detail }, uCamo: { value: camo }, uMarks: { value: marks() } };
}
// stencil sheet: digits, chevron, roundel, bars, triangle, cross-hatched panel (2 rows of 8)
export const MARK = { chevron: 11, roundel: 12, bars: 13, tri: 14, slab: 15, arrow: 16, number: 99 };
function marks() {
  const S = 128, c = document.createElement('canvas'); c.width = S * 8; c.height = S * 2; const g = c.getContext('2d'); g.fillStyle = '#000'; g.fillRect(0, 0, c.width, c.height); g.fillStyle = g.strokeStyle = '#fff'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = '900 122px "Arial Narrow",Impact,Arial,sans-serif'; g.lineJoin = 'miter';
  const at = (n, f) => { g.save(); g.beginPath(); g.rect(n % 8 * S, (n >> 3) * S, S, S); g.clip(); g.translate(n % 8 * S + S / 2, (n >> 3) * S + S / 2); g.scale(.86, .86); f(); g.restore(); };
  for (let d = 0; d < 10; d++) at(d, () => { g.scale(1.25, 1.12); g.fillText(d, 0, 6); g.fillStyle = '#000'; if (/[04689]/.test(d)) g.fillRect(-4, -60, 7, 120); g.fillStyle = '#fff'; });
  const poly = p => { g.beginPath(); p.forEach(([x, y], i) => i ? g.lineTo(x, y) : g.moveTo(x, y)); g.closePath(); g.fill(); };
  at(10, () => { poly([[-58, 50], [0, -52], [58, 50], [30, 50], [0, -4], [-30, 50]]); });
  at(11, () => { g.lineWidth = 17; g.beginPath(); g.arc(0, 0, 48, 0, 7); g.stroke(); g.beginPath(); g.arc(0, 0, 24, 0, 7); g.fill(); });
  at(12, () => { for (const x of [-42, 0, 42]) poly([[x - 13, -56], [x + 13, -56], [x + 13, 56], [x - 13, 56]]); });
  at(13, () => poly([[-56, 48], [0, -52], [56, 48]])); at(14, () => poly([[-60, -58], [60, -58], [60, 58], [-60, 58]])); at(15, () => { poly([[-60, -28], [6, -28], [6, -56], [60, 0], [6, 56], [6, 28], [-60, 28]]); });
  { const im = g.getImageData(0, 0, c.width, c.height), a = im.data, w = c.width, h = c.height, src = new Uint8Array(w * h); for (let i = 0; i < src.length; i++) src[i] = a[i * 4]; for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { let m = 0; const X = x & ~127, Y = y & ~127; for (let k = 0; k < 16; k++) { const q = X + Math.min(127, Math.max(0, x - X + Math.round(Math.cos(k * .3927) * 7))), r = Y + Math.min(127, Math.max(0, y - Y + Math.round(Math.sin(k * .3927) * 7))); m = Math.max(m, src[r * w + q]); } const i = (y * w + x) * 4; a[i + 1] = m; a[i + 2] = 0; } g.putImageData(im, 0, 0); }
  const t = new T.CanvasTexture(c); t.flipY = false; t.colorSpace = T.NoColorSpace; t.generateMipmaps = true; t.minFilter = T.LinearMipmapLinearFilter; t.needsUpdate = true; return t;
}
const VERT_HEAD = `
attribute vec4 aCol; attribute vec4 aMat; attribute vec4 aTrk; uniform vec2 uScroll; varying vec4 vTint; varying vec4 vMat; varying vec3 vObj; varying vec3 vObjN;
`;
const FRAG_HEAD = `
#define MAX_HIT ${MAX_HIT}
varying vec4 vTint; varying vec4 vMat; varying vec3 vObj; varying vec3 vObjN;
uniform sampler2D uDetail, uCamo; uniform vec3 uTeam, uTint, uGear, uPalA, uPalB, uPalC; uniform float uBurn, uSeed, uCamoScale, uCamoOn, uDirtH, uDirt, uDetailScale, uBandWear, uAge;
uniform float uKnee, uSplat, uPanel, uFar; uniform vec4 uMud, uMuz, uHit[MAX_HIT], uHitD[MAX_HIT]; uniform vec3 uVar, uWet; uniform int uHitN; float gWet, gBare, gH, gStow, gSoot, gMud0;
uniform mat4 uBand[${MAX_BANDS}]; uniform float uBandG[${MAX_BANDS}]; uniform float uBandS[${MAX_BANDS}]; uniform int uBands; uniform sampler2D uMarks; uniform float uGain, uNum, uCloth;
#define CLOTH (uCloth>.01?.07+min(.95,dot(base,vec3(.4,.45,.15))*uCloth*.85):.8)

vec3 gTri; vec3 gDet; float gBand;
float ss(float a,float b,float x){ x=clamp((x-a)/(b-a),0.,1.); return x*x*(3.-2.*x); }
// one lookup from the main side; far away nobody sees the difference
vec4 uniTex(sampler2D s, vec3 p, float px){ vec2 q=gTri.x>.5?p.zy:gTri.y>.5?p.xz:p.xy; return textureLod(s,q,log2(max(px*512.,1.))); }
float gAcid=0.;
#define HITA(i) uHit[i]
#define HITD(i) uHitD[i]
// ---- acid: how much of a plate is gone at a point. Marks with d.w > 3.5 are acid, the rest above 4 says how fresh it is
float eh(vec3 p){ p=fract(p*.3183099+.1); p*=17.; return fract(p.x*p.y*p.z*(p.x+p.y+p.z)); }
float en(vec3 x){ vec3 i=floor(x),f=fract(x); f=f*f*(3.-2.*f); return mix(mix(mix(eh(i),eh(i+vec3(1,0,0)),f.x),mix(eh(i+vec3(0,1,0)),eh(i+vec3(1,1,0)),f.x),f.y),mix(mix(eh(i+vec3(0,0,1)),eh(i+vec3(1,0,1)),f.x),mix(eh(i+vec3(0,1,1)),eh(i+vec3(1,1,1)),f.x),f.y),f.z); }
float ef(vec3 p){ return en(p)*.5+en(p*2.07+3.)*.27+en(p*4.3+7.)*.15+en(p*9.1+1.)*.08; }
/* x: >0 inside a spot, y: what runs down below it, z: how fresh */
vec3 eaten(vec3 p){ float m=-2.,run=0.,fr=0.; vec3 w=vec3(en(p*3.1)-.5,en(p*3.1+9.)-.5,en(p*3.1+21.)-.5); for(int i=0;i<MAX_HIT;i++){ if(i>=uHitN)break; vec4 h=HITA(i); float a=HITD(i).w; if(a<3.5)continue; vec3 q=p+w*min(.34,h.w*.62)-h.xyz; float l=1.-length(q)/h.w; if(l<-3.)continue; a-=4.; if(l>-.8)fr=max(fr,a*ss(-.8,.2,l)); m=max(m,l); float dn=-q.y; if(dn>0.&&a>.01){ float sd=length(q.xz),L=h.w*(1.5+1.4*eh(floor(vec3(p.z*13.,float(i),2.)))); run=max(run,(1.-ss(h.w*.35,h.w*.95,sd))*(1.-ss(L*.55,L,dn))*ss(0.,.25,a)); } } return vec3(m,run,fr); }
vec4 triTex(sampler2D s, vec3 p){ return texture2D(s,p.zy)*gTri.x+texture2D(s,p.xz)*gTri.y+texture2D(s,p.xy)*gTri.z; }
`;
const COLOR = `
{
  vec3 on=abs(normalize(vObjN))+1e-3; on=pow(on,vec3(4.0)); gTri=on/(on.x+on.y+on.z);
  bool NEAR=uFar<.5; float PX=NEAR?0.:length(fwidth(vObj)); vec3 big;
  if(NEAR){ gDet=triTex(uDetail,vObj*uDetailScale+uSeed*.137).rgb; big=triTex(uDetail,vObj*uDetailScale*.23+uSeed*.31).rgb; } else { gDet=uniTex(uDetail,vObj*uDetailScale+uSeed*.137,PX*uDetailScale).rgb; big=uniTex(uDetail,vObj*uDetailScale*.23+uSeed*.31,PX*uDetailScale*.23).rgb; }
  vec3 base=diffuseColor.rgb*vTint.rgb*vTint.rgb; float cloth=step(.9,vMat.b), gear=step(.3,vMat.b)*(1.-cloth);
  gStow=0.; gWet=0.; gBare=0.; gH=0.; gSoot=0.; gMud0=0.;
  #ifdef SOLDIER
    if(abs(vMat.a-.102)<.02){ float e=normalize(vObjN+vec3(0.,.04,0.)).z; vec3 ir=mix(vec3(.055,.030,.014),vec3(.035,.060,.075),step(.72,fract(uSeed*3.7))); base=mix(vec3(.30,.27,.25)*ss(.1,.75,e),ir*(1.3-ss(.90,.985,e)*.7),ss(.872,.890,e)); base=mix(base,vec3(.004),ss(.972,.980,e)); base/=uGain; }
    if(abs(vMat.a-.2)<.02){ float tn=fract(uSeed*5.13); base*=mix(vec3(.30,.215,.17),vec3(.80,.76,.72),ss(.0,.55,tn))*(1.-.45*ss(.52,.75,big.b*.6+gDet.r*.4)); }
    if(abs(vMat.a-.149)<.02){ gStow=1.; base=vTint.rgb*vTint.rgb*(.85+.3*big.b); }
    if(vMat.a>.47&&vMat.a<.53) base=uTeam*CLOTH/uGain; // painted in the colour of the side
    base*=mix(vec3(1.),uTint,cloth); base*=mix(vec3(1.),uGear,gear);
  #else
    if(vMat.a>.125&&vMat.a<.175){ gStow=1.; base=vTint.rgb*vTint.rgb/uGain*(.55+.75*big.r+.25*gDet.b)*uVar; } else if(vMat.a>.47&&vMat.a<.53){ gStow=1.; base=uTeam*CLOTH/uGain; }
    else if(uCamoOn>.5){ vec3 cq=vObj*uCamoScale+uSeed*.07, cm=NEAR?triTex(uCamo,cq).rgb:uniTex(uCamo,cq,PX*uCamoScale).rgb; vec3 pc=mix(uPalA,uPalB,cm.r); pc=mix(pc,uPalC,cm.g*(1.-cm.b)); float lum=clamp(dot(base,vec3(.3,.5,.2))*5.2*uTint.x,.4,1.5); base=mix(base,pc*lum,vMat.b); }
    else base=mix(base,base*uTint,vMat.b);
  #endif
  base*=uGain; base*=mix(vec3(1.),uVar,max(cloth,max(gear,vMat.b)));
  base*=.74+.44*big.b;                                    // blotchy sun-bleached paint
  // years outside: colours go grey and nothing stays bright (white ends as a dull grey, dark paint keeps its tone)
  { float l0=dot(base,vec3(.3,.55,.15));
  #ifdef SOLDIER
    base=mix(base,vec3(l0)*vec3(1.05,1.,.88),.24)*1.36/(1.+l0*2.7);
  #else
    base=mix(base,vec3(l0)*vec3(1.05,1.,.88),.32)*1.48/(1.+l0*4.2);
  #endif
  }
  // recognition colours
  gBand=0.; float rim=0.;
  for(int i=0;i<${MAX_BANDS};i++){ if(i>=uBands)break; vec3 q=(uBand[i]*vec4(vObj,1.)).xyz; q=abs(q); float m=max(q.x,max(q.y,q.z)); if(m>1.02) continue; float w=fwidth(m)+.012, a=1.-ss(1.-w,1.+w*.2,m), sh=uBandS[i];
    if(sh>.5){ // stencilled mark, projected along the local z axis of the box
      vec2 t=(uBand[i]*vec4(vObj,1.)).xy*.5+.5; float n=sh-1.; if(sh>90.){ t.x=t.x*2.; float d=step(1.,t.x); t.x=fract(t.x); n=d>.5?mod(uNum,10.):floor(uNum/10.); } t=clamp(t,.02,.98);
      vec2 mk=textureLod(uMarks,vec2((mod(n,8.)+t.x)/8.,(floor(n/8.)+1.-t.y)/2.),max(0.,log2(max(length(dFdx(vObj)),length(dFdy(vObj)))*90.))).rg; rim=max(rim,a*mk.g*step(abs(vMat.a-uBandG[i]),.17)); a*=mk.r; }
    gBand=max(gBand,a*step(abs(vMat.a-uBandG[i]),.17)); }
  float worn=clamp(ss(.44,.60,big.b*.55+gDet.b*.45)*uBandWear+.10,0.,1.); gBand=ss(.34,.62,gBand-(.5-abs(gBand-.5))*(gDet.b-.45)*1.5);
  float lum0=dot(base,vec3(.33)); vec3 tc=uTeam*(.72+.4*big.b)*mix(1.,clamp(lum0*6.+.2,.35,1.3),.6);
  tc=mix(tc,vec3(dot(tc,vec3(.3,.55,.15)))*vec3(1.06,1.,.88),.34)*.88; rim=ss(.4,.6,rim-(gDet.b-.45)*.7); base=mix(base,vec3(.27,.26,.23)*(.7+.5*big.b),rim*(1.-gBand)*.62*(1.-worn)); base=mix(base,tc,gBand*(1.-worn*.8));
  vec3 N0=normalize(vObjN); float up=N0.y;
  float nz=NEAR?triTex(uDetail,vObj*vec3(1.5,1.9,.8)*uSplat+uSeed*.21).b*.62+triTex(uDetail,vObj*vec3(5.1,5.6,3.6)*uSplat+uSeed*.13).b*.38:uniTex(uDetail,vObj*vec3(1.5,1.9,.8)*uSplat+uSeed*.21,PX*1.6*uSplat).b; nz=clamp((nz-.5)*2.1+.5,0.,1.);
  #ifndef SOLDIER
  // skin plates with seams and rivets on aircraft and ships
  if(NEAR&&uPanel>0.&&vMat.a>.5&&vMat.r>.2&&gStow<.5){ vec3 an=abs(N0); vec2 g2=an.y>an.x&&an.y>an.z?vObj.xz:(an.x>an.z?vObj.zy:vObj.xy), sz=uPanel*vec2(1.7,1.); g2/=sz; float row=floor(g2.y); g2.x+=fract(sin(row*12.9+3.)*4375.85); vec2 ce=floor(g2), f=fract(g2), d2=min(f,1.-f)*sz; float hs=fract(sin(dot(ce,vec2(12.9898,78.233)))*4375.85), w=length(fwidth(vObj)), far=1.-ss(.012,.06,w); base*=.94+.12*hs;
    float ln=1.-ss(.0025,.006+w*.8,min(d2.x,d2.y)); base*=1.-.42*ln*far; gH-=.0012*ln*far; base*=1.-.10*ss(.12,.0,min(d2.x,d2.y))*ss(.4,.7,nz);
    float pt=uPanel*.075, e1=length(vec2(mod(f.x*sz.x,pt)-pt*.5,d2.y-uPanel*.028)), e2=length(vec2(d2.x-uPanel*.028,mod(f.y*sz.y,pt)-pt*.5)), rr=uPanel*.0062, rv=(1.-ss(rr,rr*1.35+w*.5,min(e1,e2)))*(1.-ss(.004,.014,w)); base*=1.-.22*rv; gH+=.0010*rv; }
  // age: chipped paint on edges down to primer and steel, rust in patches and in the corners
  if(uFar<1.5){ float cur=length(fwidth(N0))/max(length(fwidth(vObj)),1e-4), px=length(fwidth(vObj)); float edge=ss(5.,24.,cur)*ss(.05,.008,px)*step(.2,vMat.b+vMat.g+step(.9,vMat.a)); float paint=step(.9,vMat.a)*(1.-gStow);
    float chip=edge*ss(.60-.32*uAge,.72-.25*uAge,nz); gBare=chip*(.25+.65*uAge);
    float ru=ss(.80-.24*uAge,.93-.16*uAge,big.b*.52+nz*.32+(1.-vTint.a)*.30)*ss(.12,.6,uAge)*paint; vec3 rust=mix(vec3(.060,.022,.010),vec3(.155,.062,.022),gDet.b);
    base=mix(base,rust,ru*.82); gBare*=1.-ru; base=mix(base,mix(vec3(.10,.07,.055),vec3(.34,.33,.31),ss(.35,.7,nz)),gBare); gH+=(ru*.0012*(gDet.b-.3)-gBare*.0006); }
  #endif
  #ifndef SOLDIER
  // rain has washed dirt down the sides for years; hulls carry rust runs and a slimy belt at the waterline
  if(uFar<1.5&&gStow<.5){ float sd=gTri.x>gTri.z?vObj.z:vObj.x, k=uPanel>1.2?.45:1.; float st=texture2D(uDetail,vec2(sd*1.25*k+uSeed,vObj.y*.10*k+uSeed*.3)).b*.7+big.b*.3; float run=ss(.50,.72,st)*(1.-abs(up))*step(.2,vMat.r); base=mix(base,base*vec3(.50,.45,.38)+vec3(.004,.002,.0),run*.75); if(uPanel>1.2) base=mix(base,vec3(.115,.052,.022),ss(.62,.80,st)*(1.-abs(up))*.55); }
  if(uPanel>1.2) base=mix(base,vec3(.040,.043,.026)*(.7+.7*gDet.b),.82*ss(1.15,-.1,vObj.y+(nz-.5)*1.3));
  #endif
  // bullet holes, dents and penetrations; on people the same list holds blood stains
  float hole=0., soot=0., bh=0., sore=0.;
  for(int i=0;i<MAX_HIT;i++){ if(i>=uHitN||uFar>1.5)break; vec4 h=uHit[i], d=uHitD[i]; vec3 q=vObj-h.xyz;
  #ifdef SOLDIER
    float r=length(q)/h.w; if(r>1.6)continue; if(d.w>3.5){ float fr=d.w-4., e=1.-r+(nz-.5)*.9+(gDet.b-.5)*.4, on=step(.02,vMat.a+.03); base=mix(base,base*vec3(.34,.32,.22)+vec3(.012,.012,.002),ss(-.25,.25,e)*.85*on); base=mix(base,mix(vec3(.105,.030,.018),vec3(.020,.012,.008),ss(.45,.6,gDet.b)),ss(.30,.52,e)*.92*on); float rim=ss(.10,.26,e)*ss(.55,.34,e)*fr*on; base=mix(base,vec3(.20,.235,.022),rim*.7); gAcid=max(gAcid,rim*.35); gWet=max(gWet,ss(.2,.5,e)*(.35+.65*fr)*on); continue; } float b=ss(1.02,.72,r+(nz-.5)*.75)*step(.02,vMat.a+.03); base=mix(base,mix(vec3(.050,.004,.003),base*vec3(.55,.05,.04),.35),b*.84); gWet=max(gWet,b*.6);
  #else
    if(d.w>3.5){ sore=1.; continue; } float a=dot(q,d.xyz); if(a<-.7||a>2.2)continue; vec3 pr=q-d.xyz*a; float r=length(pr)/h.w; if(r>10.)continue; float f=ss(.05,.2,-dot(N0,d.xyz)); if(f<=0.)continue; float n1=nz-.5;
    if(vMat.r<.2&&vMat.b<.3&&vMat.a<.12){ vec2 e=vec2(dot(pr,normalize(cross(d.xyz,vec3(0.,1.,.01)))),pr.y); float an=atan(e.y,e.x)*(9.+floor(d.w*2.))/6.2832, cr=ss(.10*r*.25+.05,.0,abs(fract(an+n1*.5)-.5)*min(r,2.)*.5)*ss(8.,2.,r); cr=max(cr,ss(1.3,.8,r)); base=mix(base,vec3(.62,.66,.68),cr*.75*f); gMud0=max(gMud0,cr*f); continue; }
    if(d.w<.5){ hole=max(hole,f*ss(.62,.45,r+n1*.2)); bh=max(bh,f*ss(1.25,1.,r+n1*.5)); soot=max(soot,f*.45*ss(3.4,.8,r+n1)); gH+=f*h.w*.35*(ss(1.5,1.,r)-ss(.95,.5,r)*1.8); }
    else if(d.w<1.5){ hole=max(hole,f*ss(.8,.55,r+n1*.35)); bh=max(bh,f*ss(1.7,1.25,r+n1*.7)); soot=max(soot,f*ss(9.5,1.,r+n1*5.)); gH+=f*h.w*.3*(ss(1.9,1.2,r)-ss(1.1,.5,r)*1.8); }
    else if(d.w<2.5){ float k=length(vec2(pr.y*1.0,pr.x+pr.z))/h.w; bh=max(bh,f*ss(1.,.55,r+n1*1.1)); soot=max(soot,f*.5*ss(4.,.8,r+n1*2.)); gH-=f*h.w*.25*ss(1.3,.3,r); }
    else soot=max(soot,f*.9*ss(1.,.15,r+n1*.55));
  #endif
  }
  #ifndef SOLDIER
  // acid has eaten here: paint blisters, bare metal, rust, a melted lip, then a hole with the thickness of the plate and darkness behind it
  if(sore>.5){ vec3 P=vObj, e0=eaten(P); if(e0.x>-.95||e0.y>.01){ float n=ef(P*7.+uSeed*1.7), fine=ef(P*31.), e=e0.x+(n-.5)*.95-.30, fr=e0.z;
    vec3 ox=dFdx(vObj),oy=dFdy(vObj),vx=dFdx(-vViewPosition),vy=dFdy(-vViewPosition),on3=normalize(cross(ox,oy)+N0*1e-12+vec3(0.,1e-20,0.)),vn=normalize(cross(vx,vy)+vec3(0.,0.,1e-12)),ve=normalize(-vViewPosition); float vc=dot(ve,vn); vec3 vt=ve-vn*vc; float g1=dot(vx,vx),g2=dot(vx,vy),g3=dot(vy,vy),dd=max(g1*g3-g2*g2,1e-20),b1=dot(vt,vx),b2=dot(vt,vy); vec3 V=ox*((b1*g3-b2*g2)/dd)+oy*((b2*g1-b1*g2)/dd)+on3*vc; { float vl=length(V); V=vl<8.&&vl>0.?V:-N0; /* nearly edge-on: no usable direction into the plate */ }
    float halo=ss(-.62,-.10,e), cut=ss(-.012,.012,e)*step(.2,vMat.r), bd=clamp(uBurn,0.,1.);
    vec3 steelC=mix(vec3(.115,.108,.092),vec3(.235,.222,.19),fine), rustC=mix(vec3(.050,.021,.009),vec3(.125,.055,.019),fine);
    float blis=ss(.52,.60,en(P*46.)+halo*.10); base=mix(base,base*.45+vec3(.030,.030,.010),halo*.75); gH+=blis*halo*(1.-ss(-.20,-.03,e))*.0013;
    float bare=ss(-.34,-.16,e+(fine-.5)*.22)*(1.-cut); base=mix(base,mix(steelC,rustC,ss(.36,.62,n)),bare); bh=max(bh,bare*.55); gH-=ss(-.24,.0,e)*(.011+.0035*n)*(1.-cut); gBand*=1.-max(bare,cut); soot*=1.-bare*.7;
    if(cut>0.){ float edge=2., th=.06; for(int k=1;k<=5;k++){ vec3 q=P+V*th*float(k)/5./max(.25,abs(vc)); float t=eaten(q).x+(ef(q*7.+uSeed*1.7)-.5)*.95-.30; if(t<0.){ edge=float(k)/5.; break; } }
      vec3 wall=mix(steelC*1.1,rustC*1.3,ss(.35,.7,fine)), q=P+V*.42; float rib=ss(.03,.0,abs(fract(q.z*1.7)-.5)*.6)+.6*ss(.02,.0,abs(fract(q.y*2.6)-.5)*.4); vec3 in_=vec3(.006,.005,.004)+vec3(.030,.020,.012)*rib*en(q*9.);
      base=mix(base,edge<1.5?wall*mix(1.,.35,edge):in_,cut); hole=max(hole,edge<1.5?0.:cut*.9); bh*=1.-cut; }
    float strand=ss(.60,.74,en(vec3(P.z*15.+P.x*15.,P.y*1.15,3.))*.75+en(vec3(P.z*37.+P.x*37.,P.y*2.,8.))*.25), runs=strand*e0.y*(1.-cut)*(1.-abs(N0.y)), film=max(ss(-.17,-.05,e)*(1.-cut)*ss(.40,.62,en(P*9.+4.)),runs)*ss(0.,.35,fr);
    base=mix(base,vec3(.20,.235,.022),film*.85); gWet=max(gWet,film); gH+=film*.0022; bh*=1.-film; soot*=1.-film; gAcid=(film*(.20+.55*ss(-.09,-.02,e))+ss(.030,.0,abs(e+.012))*.55*ss(.35,.6,n))*fr*(1.-bd); } }
  #endif
  #ifndef SOLDIER
    soot=max(soot,uMuz.w*ss(1.,.0,length(vObj-uMuz.xyz)/1.5+(nz-.5)*.4));
    base=mix(base,mix(vec3(.085,.075,.065),vec3(.30,.295,.285),ss(.25,.75,gDet.b*.6+nz*.4)),bh); base=mix(base,vec3(.010,.009,.008),clamp(soot,0.,.94)*(1.-bh*.75)); base=mix(base,vec3(.002),hole); gBare=max(gBare,bh)*(1.-hole); gSoot=max(soot,hole);
  #endif
  // dust and mud: from the ground up, and in corners
  float mud=clamp((uDirtH-vObj.y)/max(uDirtH,.01),0.,1.); mud=ss(.25,.95,mud+(big.b-.5)*.9)*uDirt; float dust=(1.-vTint.a)*.45*uDirt+ss(.5,1.,up)*.12*uDirt; dust+=uMud.z*(.20+.42*clamp(up,0.,1.)+.35*(1.-vTint.a)+.25*(big.b-.5))*(1.-uMud.y*.7);
  vec3 dryC=vec3(.178,.143,.102)*(.72+.5*gDet.b), wetC=vec3(.052,.036,.022)*(.7+.6*gDet.b);
  base=mix(base,mix(vec3(.105,.078,.050),dryC*1.15,uMud.z)*(.7+.6*gDet.b),clamp(mud*.82+dust*.55,0.,.9));
  // fresh mud thrown up by wheels, tracks or boots: a solid coat low down, drops and streaks higher up and at the back
  { float hk=1.-clamp(vObj.y/max(uMud.w,.05),0.,1.); 
    #ifdef SOLDIER
      float fr=ss(-.1,.5,N0.z), el=.72*ss(.24,.03,abs(vObj.y-.49))*fr, bd=fr*ss(1.52,1.38,vObj.y)*ss(.86,1.0,vObj.y); float far0=ss(.26,.34,abs(vObj.x));
      float cov=uMud.x*hk*1.25+uKnee*max(max(el,bd*.62),far0*.5);
    #else
      float cov=uMud.x*(hk*hk*.95+hk*1.0+ss(-.35,-.9,N0.z)*.30*step(.01,hk)); cov*=.72+.5*(1.-abs(up));
    #endif
    float fl=NEAR?triTex(uDetail,vObj*vec3(11.,11.,8.)*uSplat+uSeed).b:nz; float m2=max(ss(1.02-cov,1.13-cov,nz),.85*ss(1.10-cov,1.16-cov,fl*.75+nz*.32))*step(.01,cov); m2=max(m2,ss(.95,1.35,cov)*.9); float wetm=clamp(uMud.y*1.15-(big.b-.5)*.5,0.,1.); base=mix(base,mix(dryC,wetC,wetm),m2*.94); gWet=max(gWet*(1.-m2),m2*wetm); gBare*=1.-m2; mud=max(mud,m2); gH+=m2*.004*(.4+nz); gSoot*=1.-m2; }
  // water line: soaked cloth and wet paint
  { float w=uWet.x*ss(uWet.y+.05,uWet.y-.05,vObj.y+(nz-.5)*.12); w=max(w,uWet.z); base*=1.-w*(.30+.32*max(cloth,gear)); gWet=max(gWet,w*(.9-.45*max(cloth,gear))); }
  // burnt out
  float bn=ss(0.,1.,uBurn*1.7-big.b*.7); { vec3 bc=mix(vec3(.030,.028,.026),vec3(.135,.125,.113),ss(.42,.72,big.b*.7+gDet.b*.3)); bc=mix(bc,vec3(.170,.070,.028),ss(.50,.68,nz)*.75*step(.2,vMat.b+vMat.g+step(.9,vMat.a))); bc=mix(bc,vec3(.22,.205,.19),ss(.55,.95,up)*ss(.45,.7,gDet.b)*.6); base=mix(base,bc,bn); gBand*=1.-bn*.8; gWet*=1.-bn; }
  if(!(dot(base,vec3(1.))<1e3)) base=vec3(.05); base=max(base,vec3(0.)); diffuseColor.rgb=base; gMud=max(mud,bn); gBurn=bn;
}
`;
const px1 = (r, g, b, srgb) => { const t = new T.DataTexture(new Uint8Array([r, g, b, 255]), 1, 1); if (srgb) t.colorSpace = T.SRGBColorSpace; t.wrapS = t.wrapT = T.RepeatWrapping; t.needsUpdate = true; return t; };
const WHITE = px1(255, 255, 255, true), FLAT = px1(128, 128, 255), PLAIN = px1(255, 255, 255);
export const blankTextures = [WHITE, FLAT, PLAIN];
// The look of a unit type: everything its material needs. All units share two shader programs (people and machines);
// textures that a model does not have are replaced by one-pixel ones, so there is never a special version to compile.
export function look({ tex = {}, soldier = false, bands = [], tint = [1, 1, 1], gear = [1, 1, 1], palette = null, camoScale = .16, dirtH = 1.1, dirt = 1, detailScale = .9, detailAmp = .35, camoMap = false, bandWear = 1, gain = 1, panel = 0, splat = 1, gloss = 0 } = {}) {
  const C = (c, d) => new T.Color(c || d); return { soldier, gloss, map: (camoMap ? tex.camo : tex.map) || WHITE, nrm: tex.nrm || FLAT, orm: tex.orm || PLAIN, tint: new T.Color().setRGB(...tint), gear: new T.Color().setRGB(...gear), pal: [C(palette?.[0], '#4a5038'), C(palette?.[1], '#2c3324'), C(palette?.[2], '#4b3f2e')], camoOn: palette ? 1 : 0, camoScale, dirtH, dirt, detailScale, detailAmp, bandWear, gain, panel, splat, n: bands.length,
    M: Array.from({ length: MAX_BANDS }, (_, i) => bands[i] ? bandMatrix(bands[i]) : new T.Matrix4()), S: Array.from({ length: MAX_BANDS }, (_, i) => bands[i]?.s || 0), G: Array.from({ length: MAX_BANDS }, (_, i) => bands[i] ? bands[i].g ?? 1 : -9) };
}
const keyS = () => 'unit-s', keyV = () => 'unit-v';
/** a fresh material; `wear(m, look)` dresses it. Materials are pooled, never thrown away. */
export function material(soldier, o = {}) {
  const m = new T.MeshStandardMaterial({ map: WHITE, normalMap: FLAT, ...o }), v = x => ({ value: x }), V4 = (...a) => new T.Vector4(...a), c = () => ({ value: new T.Color(1, 1, 1) });
  m.userData.u = { ...shared, uTeam: c(), uTint: c(), uGear: c(), uVar: c(), uPalA: c(), uPalB: c(), uPalC: c(), uBurn: v(0), uSeed: v(0), uCamoOn: v(0), uCamoScale: v(.16), uDirtH: v(1), uDirt: v(1), uDetailScale: v(.9), uDetailAmp: v(.3), uBandWear: v(1), uBand: v(Array.from({ length: MAX_BANDS }, () => new T.Matrix4())), uBandS: v(new Array(MAX_BANDS).fill(0)), uBandG: v(new Array(MAX_BANDS).fill(-9)), uBands: v(0), uGain: v(1), uNum: v(11), uOrm: v(PLAIN), uGlow: v(new T.Vector4(0, 0, 0, 0)), uGloss: v(0), uCloth: v(0),
    uMud: v(V4(0, 0, 0, 1.6)), uWet: v(new T.Vector3()), uMuz: v(V4(0, -99, 0, 0)), uHit: v(Array.from({ length: MAX_HIT }, () => V4(0, -99, 0, .01))), uHitD: v(Array.from({ length: MAX_HIT }, () => V4(0, 0, 1, 0))), uHitN: v(0), uAge: v(.3), uKnee: v(0), uSplat: v(1), uPanel: v(0), uFar: v(0), uScroll: v(new T.Vector2()) };
  if (soldier) m.defines = { ...m.defines, SOLDIER: '' }; m.defaultAttributeValues = { aTrk: [0, 0, 0, 1] }; m.customProgramCacheKey = soldier ? keyS : keyV; m.onBeforeCompile = patch; return m;
}
export function dress(m, L) {
  const u = m.userData.u; m.map = L.map; m.normalMap = L.nrm; u.uOrm.value = L.orm; u.uGloss.value = L.gloss || 0; u.uCloth.value = L.cloth || 0; u.uGlow.value.set(0, 0, 0, 0); u.uTint.value.copy(L.tint); u.uGear.value.copy(L.gear); u.uPalA.value.copy(L.pal[0]); u.uPalB.value.copy(L.pal[1]); u.uPalC.value.copy(L.pal[2]); u.uCamoOn.value = L.camoOn; u.uCamoScale.value = L.camoScale; u.uDirtH.value = L.dirtH; u.uDirt.value = L.dirt; u.uDetailScale.value = L.detailScale; u.uDetailAmp.value = L.detailAmp; u.uBandWear.value = L.bandWear; u.uBand.value = L.M; u.uBandS.value = L.S; u.uBandG.value = L.G; u.uBands.value = L.n; u.uGain.value = L.gain; u.uPanel.value = L.panel; u.uSplat.value = L.splat;
  u.uVar.value.setRGB(1, 1, 1); u.uBurn.value = 0; u.uSeed.value = Math.random() * 10; u.uNum.value = 11 + Math.floor(Math.random() * 88); u.uMud.value.set(0, 0, 0, 1.6); u.uWet.value.set(0, 0, 0); u.uMuz.value.set(0, -99, 0, 0); u.uHitN.value = 0; u.next = 0; u.uAge.value = .3; u.uKnee.value = 0; u.uFar.value = 0; u.uScroll.value.set(0, 0); return m;
}
// remember a hit (model space): kind 0 bullet, 1 penetration, 2 glancing dent, 3 scorch; on people: blood stain
export function addHit(m, x, y, z, dx, dy, dz, r, kind) {
  const u = m.userData.u, n = u.uHitN.value; let i = n < MAX_HIT ? n : -1; if (i < 0) { let w = 1e9; for (let k = 0; k < MAX_HIT; k++) { const v = u.uHitD.value[k].w % 10 * 40 + u.uHit.value[k].w * 200 + ((k - (u.next || 0) + MAX_HIT) % MAX_HIT) * 3; if (v < w) { w = v; i = k; } } u.next = i + 1; }
  u.uHit.value[i].set(x, y, z, r); u.uHitD.value[i].set(dx, dy, dz, kind); u.uHitN.value = Math.max(n, i + 1); return i;
}
export function patch(s) {
  Object.assign(s.uniforms, this.userData.u);
  s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\n' + VERT_HEAD)
    .replace('#include <begin_vertex>', '#include <begin_vertex>\nvTint=aCol; vMat=aMat; vObj=position; vObjN=normal; transformed+=aTrk.xyz*.2*(aTrk.w>0.?uScroll.x:uScroll.y);');
  s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nfloat gMud,gBurn; uniform sampler2D uOrm; uniform vec4 uGlow; uniform float uGloss; uniform float uDetailAmp;\n' + FRAG_HEAD)
    .replace('#include <color_fragment>', '#include <color_fragment>\n' + COLOR)
    .replace('#include <roughnessmap_fragment>', `float roughnessFactor=vMat.r; float metalTex=1.;
 vec4 orm=mix(texture2D(uOrm,vMapUv),vec4(1.),gStow); roughnessFactor*=orm.g; metalTex=orm.b;
 #ifdef SOLDIER
 roughnessFactor=mix(roughnessFactor,max(roughnessFactor,.84),step(.3,vMat.b));
#endif
 roughnessFactor=mix(roughnessFactor,.7,gBand*.4); roughnessFactor=mix(roughnessFactor,.93,gMud*.85); roughnessFactor=mix(roughnessFactor,.36,gBare*.8); roughnessFactor=mix(roughnessFactor,.95,gSoot*.9); roughnessFactor=max(roughnessFactor,gMud0*.6); roughnessFactor=clamp(roughnessFactor*(.86+.28*gDet.b),.05,1.); roughnessFactor=max(roughnessFactor,step(.2,vMat.r)*.56*(1.-gBare)*(1.-uGloss)); roughnessFactor=mix(roughnessFactor,.16+.2*gDet.b,gWet*.85);`)
    .replace('#include <metalnessmap_fragment>', 'float metalnessFactor=vMat.g*.7*metalTex*(1.-gBand)*(1.-gMud*.9); metalnessFactor=mix(metalnessFactor,.8,gBare*.8)*(1.-gSoot*.95);')
    .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
if(uFar<.5){ vec2 dn=(gDet.rg-.5)*uDetailAmp*(1.-.3*gBand)*mix(.08,1.,ss(.1,.3,vMat.r)); vec3 up=abs(normal.y)<.95?vec3(0.,1.,0.):vec3(1.,0.,0.); vec3 tt=normalize(cross(up,normal)), bt=cross(normal,tt); normal=normalize(normal+tt*dn.x*(1.-gWet*.6)+bt*dn.y*(1.-gWet*.6)); vec3 sx=dFdx(-vViewPosition), sy=dFdy(-vViewPosition), r1=cross(sy,normal), r2=cross(normal,sx); float dt=dot(sx,r1)*faceDirection; vec3 gr=sign(dt)*(dFdx(gH)*r1+dFdy(gH)*r2); normal=normalize(abs(dt)*normal-clamp(gr,-abs(dt)*1.2,abs(dt)*1.2)); }`)
    .replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance+=uGlow.rgb*(uGlow.a*ss(.15,.75,1.-orm.r)*(1.-gBurn)*(1.-gSoot*.9)); // light from inside living machines\n totalEmissiveRadiance+=vec3(.31,.38,.035)*gAcid;')
    .replace('#include <aomap_fragment>', `float vAo=vTint.a; reflectedLight.indirectDiffuse*=vAo; reflectedLight.indirectSpecular*=vAo*vAo; reflectedLight.directDiffuse*=mix(1.,vAo,.45); reflectedLight.directSpecular*=mix(1.,vAo,.6);`);
}
// band: {g: which surfaces take it (1 = arms / vehicle paint, .67 = helmet, .33 = torso and pack), c:[x,y,z] centre, h:[x,y,z] half size, r:[rx,ry,rz] euler, dir:[x,y,z] optional: local y axis follows this direction}
const _m = new T.Matrix4(), _q = new T.Quaternion(), _e = new T.Euler();
export function bandMatrix(b) {
  if (b.dir) _q.setFromUnitVectors(new T.Vector3(0, 1, 0), new T.Vector3(...b.dir).normalize()); else _q.setFromEuler(_e.set(...(b.r || [0, 0, 0])));
  return _m.compose(new T.Vector3(...b.c), _q, new T.Vector3(...b.h)).clone().invert();
}
