// The four looks: sky photo, sun, haze, exposure and colour grade.
import { small } from './textures.js';
import { getBin } from './bin.js';
import * as THREE from 'three';
import { MAP } from './maps.js';
import { U, W, ATMO_PARS, atmoUniforms } from './atmo.js';
const base = new URL('../assets/world/', import.meta.url).href;
// sun: colour*intensity, az: compass angle the light comes from (x=sin,z=cos), env: strength of the sky light, haze per metre
export const LOOKS = {
  golden: { az: -1.05, sun: [7.6, 4.9, 2.6], env: 2.0, sky: 1.05, haze: 1 / 4300, hazeH: 230, mist: 1 / 420, mistH: 4.5, exp: 1.02, near: [.86, .62, .40], away: [.50, .52, .53], wet: .12, wind: .35, grade: { lift: [.004, .006, .010], gain: [1.03, 1, .955], sat: 1.02, con: 1.05 } },
  day: { az: -.7, sun: [10.5, 9.9, 8.7], env: 2.5, sky: 2.4, haze: 1 / 5200, hazeH: 420, mist: 1 / 900, mistH: 5, exp: .54, near: [1.05, 1.08, 1.12], away: [.78, .90, 1.06], wet: .04, wind: .4, grade: { lift: [.003, .004, .006], gain: [1, 1, 1], sat: 1.0, con: 1.06 } },
  storm: { az: .5, sun: [.55, .6, .66], env: 1.5, sky: 1.5, haze: 1 / 1150, hazeH: 160, mist: 1 / 620, mistH: 8, exp: 1.5, near: [.38, .42, .455], away: [.34, .385, .425], wet: 1, wind: 1.6, rain: 1, grade: { lift: [.003, .006, .009], gain: [.97, 1, 1.03], sat: .90, con: 1.08 } },
  night: { az: -2.2, sun: [.52, .64, .86], env: .15, sky: .07, haze: 1 / 2600, hazeH: 240, mist: 1 / 260, mistH: 5, exp: 2.9, near: [.040, .052, .074], away: [.020, .028, .041], wet: .2, wind: .3, night: 1, grade: { lift: [.001, .003, .007], gain: [.92, .98, 1.1], sat: .82, con: 1.08 } },
};
for (const k in MAP.looks || {}) Object.assign(LOOKS[k], MAP.looks[k]);
export function createSky(R) {
  const mat = new THREE.ShaderMaterial({ depthWrite: false, depthTest: true, side: THREE.BackSide, fog: false,
    uniforms: { ...atmoUniforms(), map: { value: null }, p: { value: new THREE.Vector4() }, night: { value: 0 }, map2: { value: null }, p2: { value: new THREE.Vector4() }, mx: { value: 0 }, orb: { value: new THREE.Vector4(0, 1, 0, 1) }, moon: { value: new THREE.Vector4(0, 1, 0, 0) } },
    vertexShader: `varying vec3 vD; void main(){ vD=position; vec4 q=projectionMatrix*mat4(mat3(viewMatrix))*vec4(position,1.); gl_Position=q.xyww; gl_Position.z=q.w*.9999995; }`,
    fragmentShader: `${ATMO_PARS} varying vec3 vD; uniform sampler2D map,map2; uniform vec4 p,p2,orb,moon; uniform float night,mx;
      float h21(vec2 q){ return fract(sin(dot(q,vec2(12.9898,78.233)))*43758.5453); }
      void main(){ vec3 d=normalize(vD); float el=asin(clamp(d.y,-1.,1.))/1.5707963; float a0=atan(d.x,d.z), dn=(h21(gl_FragCoord.xy)-.5)/255.; vec2 uv=vec2(.5-(a0-p.x)/6.2831853,clamp(el,.004,.998));
        vec2 dx=dFdx(uv),dy=dFdy(uv); dx.x-=floor(dx.x+.5); dy.x-=floor(dy.x+.5);
        vec3 c=textureGrad(map,uv,dx,dy).rgb; c+=dn; c=pow(max(c,0.),vec3(2.4))*p.y*p.z; if(mx>.001){ uv.x=.5-(a0-p2.x)/6.2831853; vec3 e=textureGrad(map2,uv,dx,dy).rgb+dn; c=mix(c,pow(max(e,0.),vec3(2.4))*p2.y*p2.z,mx); }
        float s=dot(d,moon.xyz); if(night>.01){ vec3 q=d-moon.xyz*s; float r=length(q)/.0125; if(s>0.&&r<1.){ float sh=.82+.18*sin(q.x*900.+sin(q.y*700.)*2.)*sin(q.y*800.); c=mix(c,vec3(.85,.9,1.)*2.6*sh*(1.-.3*r*r),smoothstep(1.,.88,r)*night); } }
        s=dot(d,orb.xyz); c+=SUN_COL*(smoothstep(.999925,.99997,s)*22.+pow(max(s,0.),2600.)*.35)*orb.w;
        c+=vec3(.75,.85,1.)*wU[6].w*(.25+.75*smoothstep(.0,.5,el))*1.3;
        // melt into the haze at the horizon so far water and islands join it seamlessly
        float hz=layerDepth(9000.,1.,max(d.y,0.)*9000.,wU[3].w)*wU[2].w; float k=1.-exp(-hz*.55); k=max(k,smoothstep(.012,-.01,d.y)); c=mix(c,hazeColor(vec3(d.x,max(d.y,.0),d.z)),k);
        gl_FragColor=vec4(c,1.); }` });
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(1, 48, 24), mat); mesh.frustumCulled = false; mesh.renderOrder = 900; mesh.name = 'sky'; mesh.userData.mirror = 1; R.scene.add(mesh); // drawn last among opaque: only where nothing covers it
  let info = null; const cache = {}, pm = new THREE.PMREMGenerator(R.renderer);
  async function load(k) {
    if (cache[k]) return cache[k]; info ||= await fetch(base + 'sky.json').then(r => r.json());
    const [bmp, env] = await Promise.all([fetch(base + `sky_${k}.webp`).then(r => r.blob()).then(b => createImageBitmap(b, { imageOrientation: 'flipY', colorSpaceConversion: 'none' })).then(small), getBin(base + `env_${k}.bin`)]);
    const t = new THREE.Texture(bmp); t.flipY = false; t.wrapS = THREE.RepeatWrapping; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.anisotropy = 4; t.needsUpdate = true;
    const rgb = new Uint16Array(env), px = new Uint16Array(256 * 128 * 4), L = LOOKS[k], el = info[k].el * Math.PI / 180, one = THREE.DataUtils.toHalfFloat(1);
    // rotate the environment so its sun matches ours; rows are stored top-down
    const shift = Math.round((L.az / (2 * Math.PI)) * 256); for (let y = 0; y < 128; y++) for (let x = 0; x < 256; x++) { const s = (y * 256 + x) * 3, dst = ((127 - y) * 256 + ((x + 64 - shift + 512) % 256)) * 4; px[dst] = rgb[s]; px[dst + 1] = rgb[s + 1]; px[dst + 2] = rgb[s + 2]; px[dst + 3] = one; }
    if (MAP.bounce) { // bright ground throws the light of sun and sky back up: everything below the horizon glows
      const f = THREE.DataUtils.fromHalfFloat, h = THREE.DataUtils.toHalfFloat, S = [0, 0, 0]; let ws = 0; for (let y = 66; y < 128; y += 2) for (let x = 0; x < 256; x += 4) { const ph = (y + .5) / 128 * Math.PI - Math.PI / 2, w = Math.cos(ph) * Math.sin(ph), o = (y * 256 + x) * 4; ws += w; for (let c = 0; c < 3; c++) S[c] += Math.min(30, f(px[o + c])) * w; }
      const G = MAP.bounce.map((a, c) => a * (S[c] / ws + L.sun[c] * Math.max(0, Math.sin(el)) / (Math.PI * L.env))); for (let y = 0; y < 66; y++) { const k = Math.min(1, (66 - y) / 5); for (let x = 0; x < 256; x++) { const o = (y * 256 + x) * 4; for (let c = 0; c < 3; c++) px[o + c] = h(f(px[o + c]) * (1 - k) + G[c] * k); } } }
    const e = new THREE.DataTexture(px, 256, 128, THREE.RGBAFormat, THREE.HalfFloatType); e.mapping = THREE.EquirectangularReflectionMapping; e.magFilter = e.minFilter = THREE.LinearFilter; e.needsUpdate = true; const envRT = pm.fromEquirectangular(e); e.dispose();
    // the same sky as 9 numbers per colour (cosine-blurred), for everything that is matt
    const sh = Array.from({ length: 9 }, () => [0, 0, 0]), fh = THREE.DataUtils.fromHalfFloat; for (let y = 0; y < 128; y += 2) for (let x = 0; x < 256; x += 2) { const ph = (y + 1) / 128 * Math.PI - Math.PI / 2, th = ((x + 1) / 256 - .5) * 2 * Math.PI, cp = Math.cos(ph), n = [Math.cos(th) * cp, Math.sin(ph), Math.sin(th) * cp], w = cp * (Math.PI / 64) * (2 * Math.PI / 128), o = (y * 256 + x) * 4, B = [.282095, .488603 * n[1], .488603 * n[2], .488603 * n[0], 1.092548 * n[0] * n[1], 1.092548 * n[1] * n[2], .315392 * (3 * n[2] * n[2] - 1), 1.092548 * n[0] * n[2], .546274 * (n[0] * n[0] - n[1] * n[1])]; for (let c = 0; c < 3; c++) { const v = Math.min(40, fh(px[o + c])) * w; for (let i = 0; i < 9; i++) sh[i][c] += v * B[i]; } }
    const K = [.282095, .488603 * 2 / 3, .488603 * 2 / 3, .488603 * 2 / 3, 1.092548 / 4, 1.092548 / 4, .315392 / 4, 1.092548 / 4, .546274 / 4]; for (let i = 0; i < 9; i++) for (let c = 0; c < 3; c++) sh[i][c] *= K[i];
    const hd = new Float32Array(128 * 64 * 3); for (let y = 0; y < 64; y++) for (let x = 0; x < 128; x++) for (let c = 0; c < 3; c++) hd[(y * 128 + x) * 3 + c] = Math.min(60, (fh(px[(y * 2 * 256 + x * 2) * 4 + c]) + fh(px[((y * 2 + 1) * 256 + x * 2 + 1) * 4 + c])) / 2); // half size copy, for mixing two skies
    return cache[k] = { tex: t, env: envRT.texture, el, info: info[k], sh, hd, az: L.az };
  }
  return { mesh, mat, load, pm, async set(k) {
    const L = LOOKS[k], c = await load(k), dir = new THREE.Vector3(Math.sin(L.az) * Math.cos(c.el), Math.sin(c.el), Math.cos(L.az) * Math.cos(c.el));
    mat.uniforms.map.value = c.tex; mat.uniforms.p.value.set(L.az, c.info.range, L.sky, k === 'storm' ? 0 : 1); mat.uniforms.night.value = L.night || 0; mat.uniforms.mx.value = 0; mat.uniforms.orb.value.set(dir.x, dir.y, dir.z, k === 'storm' || L.night ? 0 : 1); mat.uniforms.moon.value.set(dir.x, dir.y, dir.z, 0); R.scene.environmentRotation.y = 0; R.scene.environment = c.env; R.scene.environmentIntensity = L.env; c.sh.forEach((v, i) => U.sh.value[i].set(...v, 0));
    W[0].x = dir.x; W[0].y = dir.y; W[0].z = dir.z; W[1].set(...L.sun, L.wet); W[2].set(...L.away, L.haze); W[3].set(...L.near, L.hazeH); W[4].x = L.mist; W[4].y = L.mistH; W[7].set(L.env * .9, L.env * .95, L.env, L.env); W[8].set(L.rain || 0, L.night || 0, L.exp, 0); W[9].set(.8, .6, L.wind, 0);
    R.sun.position.copy(dir).multiplyScalar(500); R.sun.color.setRGB(...L.sun); R.sun.intensity = 1; R.sun.updateMatrixWorld(); R.look = L; R.time = k; return L;
  } };
}
