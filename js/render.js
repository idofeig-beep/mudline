// Frame pipeline: sun shadows -> water mirror -> opaque scene (MSAA) -> AO -> water + particles -> sun shafts -> motion blur / depth of field -> bloom -> film look + AA -> edge-aware upscale + sharpen.
// The scene is drawn with a fixed budget of pixels per quality level; the picture is then enlarged to the canvas, so window size hardly matters for speed.
import * as THREE from 'three';
import { turn } from './work.js';
import { patchChunks, U, W, ATMO_PARS, atmoUniforms } from './atmo.js';
import { createSky, LOOKS } from './sky.js';
patchChunks();

// ------------------------------------------------------------------ quality: six independent options, the presets are just combinations of them
const OPT = {
  resolution: null, // factor on the pixel budget (linear)
  shadows: [{ shadow: [16, 16, 1536], casc: 2, every: [1, 1] }, { shadow: [1024, 1024, 1536], casc: 0, every: [2, 4] }, { shadow: [2048, 1536, 3072], casc: 0, every: [1, 3] }, { shadow: [3072, 2048, 4096], casc: 0, every: [1, 2] }],
  grass: [{ grass: .16, grassR: 17 }, { grass: .38, grassR: 28 }, { grass: .8, grassR: 54 }, { grass: 1.2, grassR: 88 }],
  trees: [{ trees: .42 }, { trees: .60 }, { trees: 1 }, { trees: 1.7 }],
  water: [{ mirror: 0, mirrorEvery: 1 }, { mirror: .25, mirrorEvery: 3 }, { mirror: .34, mirrorEvery: 2 }, { mirror: .5, mirrorEvery: 1 }],
  effects: [{ msaa: 0, ao: 0, shafts: 0, fx: .45, bloom: 4 }, { msaa: 0, ao: 5, shafts: 7, fx: .7, bloom: 5 }, { msaa: 4, ao: 8, shafts: 10, fx: 1, bloom: 5 }, { msaa: 4, ao: 13, shafts: 18, fx: 1.25, bloom: 5 }],
};
const PRE = { low: [.64, 1, 1, 0, 0, 0], medium: [.80, 1, 1, 1, 1, 1], high: [1, 2, 2, 2, 2, 2], ultra: [1.37, 3, 3, 3, 3, 3] }, NAMES = ['resolution', 'shadows', 'grass', 'trees', 'water', 'effects'];
const PIXELS = 1.7e6, CANVAS = 2.6e6; // drawn pixels at resolution 1, and the most the canvas itself may have
const derive = o => Object.assign({ res: o.resolution, lights: 4 }, ...NAMES.slice(1).map(n => OPT[n][o[n]]));
const preset = q => Object.fromEntries(NAMES.map((n, i) => [n, (PRE[q] || PRE.high)[i]]));
export const CASC = [24, 104, 0, 1240]; // half size in metres of each cascade (2 is unused); the last one covers the whole map and is only redrawn when something fell down

const FSV = 'varying vec2 vUv; void main(){ vUv=uv; gl_Position=vec4(position.xy,0.,1.); }';
const DEPTH = /* glsl */`uniform mat4 invVP; uniform vec2 nf; float linZ(float d){ return nf.x*nf.y/(nf.y-d*(nf.y-nf.x)); } vec3 wpos(vec2 uv,float d){ vec4 p=invVP*vec4(uv*2.-1.,d*2.-1.,1.); return p.xyz/p.w; } float ign(vec2 p){ return fract(52.9829189*fract(dot(p,vec2(.06711056,.00583715)))); }`;

/** a sensible first preset from the name of the graphics chip */
export function guessQuality() { try { const g = document.createElement('canvas').getContext('webgl2'), e = g.getExtension('WEBGL_debug_renderer_info'), n = String(g.getParameter(e ? e.UNMASKED_RENDERER_WEBGL : g.RENDERER)); g.getExtension('WEBGL_lose_context')?.loseContext(); if (/swiftshader|llvmpipe|basic render/i.test(n)) return 'low'; if (/intel|uhd|iris|mali|adreno|vega (3|6|7|8)\b|radeon\(tm\) graphics|mx\d{3}|gt \d{3}/i.test(n) && !/arc/i.test(n)) return 'low'; if (/gtx (9|10[0-5]|16)|rtx (2050|3050)|rx (4|5[0-6]|6[34])|apple m1\b/i.test(n)) return 'medium'; if (/rtx (40[789]|50[789]|4090|3090|3080)|rx (7[89]|9)/i.test(n)) return 'ultra'; return 'high'; } catch { return 'high'; } }
export function createRender({ canvas, quality = 'high' }) {
  if (!PRE[quality]) quality = guessQuality();
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, alpha: false, depth: false, stencil: false, preserveDrawingBuffer: !!navigator.webdriver, powerPreference: 'high-performance' });
  renderer.debug.checkShaderErrors = !!navigator.webdriver; // asking for errors makes the page wait for every single shader
  renderer.toneMapping = THREE.NoToneMapping; renderer.outputColorSpace = THREE.SRGBColorSpace; renderer.autoClear = false; renderer.shadowMap.enabled = true; renderer.shadowMap.autoUpdate = true; renderer.info.autoReset = false;
  const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(50, 1, .12, 7000); scene.fog = new THREE.Fog('#999', 1, 10000); scene.matrixWorldAutoUpdate = false; camera.layers.enable(1); // layer 1: main view only (fx, grass), 10..13 shadow-only, 2: mirror-only
  const sun = new THREE.DirectionalLight('#fff', 1); scene.add(sun, sun.target);
  const gl = renderer.getContext(), white = new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1); white.needsUpdate = true;
  const R = { renderer, scene, camera, sun, quality, options: preset(quality), q: derive(preset(quality)), canvas, settings: { motionBlur: .55, dof: true, grain: 1, shake: 1 }, timeScale: 1, time: 'golden', look: LOOKS.golden, W, U, layers: { main: 1, mirror: 2, shadow: [10, 11, 13, 13] }, stats: {}, focus: null, subject: null, staticShadowDirty: true, onQuality: [], scale: 1 };

  // ---------------------------------------------------------------- shadows
  const SH = [0, 1, 3].map(i => {
    const cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1), view = new THREE.Camera(); view.layers.set(R.layers.shadow[i]); if (i < 3) view.layers.enable(0); cam.layers.mask = view.layers.mask;
    const light = new THREE.DirectionalLight(), fr = new THREE.Frustum(), sh = light.shadow; sh.camera = cam; sh.updateMatrices = () => {}; sh.getFrustum = () => fr; light.name = 'csm' + i; return { i, cam, view, light, fr, sh, map: null, tick: 0 };
  });
  // the island map exists twice: while one is shown, the other is redrawn in slices of an eighth per frame, then they change places
  const shadowRT = n => { const d = new THREE.DepthTexture(n, n, THREE.UnsignedIntType); d.compareFunction = THREE.LessEqualCompare; d.minFilter = d.magFilter = THREE.LinearFilter; return new THREE.WebGLRenderTarget(n, n, { depthTexture: d, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, format: THREE.RedFormat, generateMipmaps: false }); };
  const buildShadowMaps = () => SH.forEach((s, k) => { const i = s.i, n = R.q.shadow[k]; if (s.map && s.n === n) return; s.n = n; s.fresh = true; s.sh.mapSize.set(n, n); // the texture objects must stay the same: every material holds a reference to them
    if (s.map) { s.map.setSize(n, n); if (i === 3) { s.back.setSize(n, n); R.staticShadowDirty = true; slice = -1; } return; } s.map = s.sh.map = shadowRT(n); U.csmMap.value[i] = s.map.depthTexture; if (i === 3) { s.back = shadowRT(n); s.slot = 0; U.csmMap.value[2] = s.back.depthTexture; R.staticShadowDirty = true; } });
  let slice = -1; const SLICES = 8, clear0 = renderer.clear.bind(renderer);
  const _m = new THREE.Matrix4(), _v = new THREE.Vector3(), _r = new THREE.Vector3(), _u = new THREE.Vector3(), _d = new THREE.Vector3(), bias = new THREE.Matrix4().set(.5, 0, 0, .5, 0, .5, 0, .5, 0, 0, .5, .5, 0, 0, 0, 1);
  function fitCascade(s) { // sphere-free, texel-snapped, so shadows never crawl when the camera moves
    const h = CASC[s.i], n = s.map.width, tex = 2 * h / n; _d.set(W[0].x, W[0].y, W[0].z);
    if (s.i === 3) _v.set(0, 0, 0); else { camera.getWorldDirection(_v); const down = Math.max(0, -_v.y), H = Math.max(1, camera.position.y - Math.max(0, R.groundAt ? R.groundAt(camera.position.x, camera.position.z) : 0)); const reach = down > .05 ? Math.min(h * .72, Math.max(h * .3, H / Math.max(down, .15) * Math.sqrt(1 - down * down))) : h * .72; const l = Math.hypot(_v.x, _v.z) || 1; const gy = camera.position.y - H; _v.set(camera.position.x + _v.x / l * reach, gy, camera.position.z + _v.z / l * reach); }
    _r.set(_d.z, 0, -_d.x).normalize(); _u.crossVectors(_d, _r); const a = Math.round(_v.dot(_r) / tex) * tex, b = Math.round(_v.dot(_u) / tex) * tex, front = s.i === 3 ? 1430 : 30 / Math.max(.2, _d.y) + h * .9, far = s.i === 3 ? 2600 : front + h * 1.6 + 40, c = _v.dot(_d);
    const cx = _r.x * a + _u.x * b + _d.x * c, cy = _r.y * a + _u.y * b + _d.y * c, cz = _r.z * a + _u.z * b + _d.z * c; s.cam.left = -h; s.cam.right = h; s.cam.top = h; s.cam.bottom = -h; s.cam.near = 0; s.cam.far = far; s.cam.updateProjectionMatrix();
    s.cam.matrixAutoUpdate = false; s.cam.matrixWorldAutoUpdate = false; s.cam.matrixWorld.makeBasis(_r, _u, _d).setPosition(cx + _d.x * front, cy + _d.y * front, cz + _d.z * front); s.cam.matrixWorldInverse.copy(s.cam.matrixWorld).invert(); _m.multiplyMatrices(s.cam.projectionMatrix, s.cam.matrixWorldInverse); s.fr.setFromProjectionMatrix(_m); U.csmM.value[s.i].multiplyMatrices(bias, _m); W[5].setComponent(s.i, tex);
    s.view.matrixWorld.copy(camera.matrixWorld); s.center = { x: _v.x, z: _v.z, h };
  }
  // three only allows shadow rendering while a render() is running, so a dummy scene starts it
  const due = [], kick = new THREE.Scene(), km = new THREE.Mesh(new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0, 0, 0, 0, 0, 0, 0], 3)), new THREE.MeshBasicMaterial({ fog: false, depthTest: false, depthWrite: false })); km.frustumCulled = false; kick.add(km); km.onBeforeRender = () => { for (const s of due) { casc = s; const part = s.i === 3 && slice >= 0; s.sh.map = part ? (s.slot ? s.map : s.back) : s.i === 3 ? (s.slot ? s.back : s.map) : s.map; if (part && slice > 0) renderer.clear = () => {}; renderer.shadowMap.render([s.light], scene, s.view); renderer.clear = clear0; } };
  // units: no shadow into a cascade where it would be smaller than a few texels, or that is only used further away than its shadow reaches
  let casc = null; const skipShadow = o => { if (!(o.layers.mask & 1) || !casc || !o.geometry.boundingSphere) return false; const e = o.matrixWorld.elements, b = o.geometry.boundingSphere, r = b.radius * Math.hypot(e[0], e[1], e[2]), i = casc.i; if (r < W[5].getComponent(i) * 2.2) return true; if (!i) return false; const q = SH[i - 1].center; if (!q) return false; const y = Math.max(0, e[13] - camera.position.y + 8), rch = r + Math.min(60, (y + r) / Math.max(.15, W[0].y)); return Math.max(Math.abs(e[12] - q.x), Math.abs(e[14] - q.z)) + rch < q.h * .66; }; let frame = 0, staticWait = 0, high = false;
  function shadows() {
    if (R.look.night && R.look.sun[2] < .05) { W[4].w = 0; return; } W[4].w = 1; const up_ = camera.position.y - (R.groundAt ? Math.max(0, R.groundAt(camera.position.x, camera.position.z)) : 0); high = up_ > (high ? 38 : 44); W[11].x = Math.max(R.q.casc, high ? 1 : 0); /* from high up the finest shadow map has nothing to show */ due.length = 0; frame++;
    const E = R.q.every, c0 = W[11].x; for (const s of SH) { if (s.i < 2 && s.i < c0) continue; if (s.i === 0 && frame % E[0] && !R.cut && !s.fresh) continue; if (s.i === 1 && (frame + 1) % E[1] && !R.cut && !s.fresh) continue;
      if (s.i === 3) { if (slice >= 0) { if (s.fresh) slice = -1; else { if (++slice < SLICES) { due.push(s); continue; } slice = -1; s.slot = 1 - s.slot; W[11].z = s.slot; staticWait = 40; continue; } } staticWait--; if (!R.staticShadowDirty && !s.fresh) continue; if (s.fresh || R.warming) { R.staticShadowDirty = false; const o = s.slot ? s.map : s.back; renderer.setRenderTarget(o); clear0(); } // the hidden one must exist as well, or nothing that reads it can be drawn
         else { if (staticWait > 0) continue; R.staticShadowDirty = false; slice = 0; due.push(s); continue; } }
      s.fresh = false; fitCascade(s); due.push(s); }
    R.onShadow?.(due); R.phase = 'shadow'; if (due.length) { renderer.setRenderTarget(AO1); renderer.render(kick, quadCam); }
  }

  // ---------------------------------------------------------------- targets
  const HF = THREE.HalfFloatType, rt = (o = {}) => new THREE.WebGLRenderTarget(4, 4, { type: HF, format: THREE.RGBAFormat, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, depthBuffer: false, generateMipmaps: false, ...o });
  const dt = () => { const d = new THREE.DepthTexture(4, 4, THREE.UnsignedIntType); d.minFilter = d.magFilter = THREE.NearestFilter; return d; };
  let A = null; const _u8 = { type: THREE.UnsignedByteType }, F11 = THREE.UnsignedInt101111Type ? { type: THREE.UnsignedInt101111Type, format: THREE.RGBFormat } : {}; const B = rt({ depthBuffer: true, depthTexture: dt() }), CC = rt(), LD2 = rt(_u8), UP = rt(_u8), AO1 = rt({ type: THREE.UnsignedByteType }), AO2 = rt({ type: THREE.UnsignedByteType }), VL = rt(), VL2 = rt(), LD = rt({ type: THREE.UnsignedByteType }), mirror = rt({ depthBuffer: true, ...F11 }), bl = [0, 1, 2, 3, 4].map(() => rt()), bu = [0, 1, 2, 3].map(() => rt());
  const makeA = () => { A?.dispose(); A = rt({ depthBuffer: true, depthTexture: dt(), samples: R.q.msaa, ...F11 }); R.msaa = R.q.msaa > 0; };
  R.targets = { get opaque() { return A; }, scene: B, mirror };
  // ---------------------------------------------------------------- fullscreen passes
  const quadCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1), quad = new THREE.Mesh(new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3)).setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 2, 0, 0, 2], 2))); quad.frustumCulled = false; const qs = new THREE.Scene(); qs.add(quad); qs.matrixWorldAutoUpdate = false;
  const common = { invVP: { value: new THREE.Matrix4() }, prevVP: { value: new THREE.Matrix4() }, nf: { value: new THREE.Vector2(.12, 7000) }, px: { value: new THREE.Vector4() } };
  const pass = (frag, u = {}, o = {}) => new THREE.ShaderMaterial({ vertexShader: FSV, fragmentShader: 'varying vec2 vUv; uniform vec4 px;\n' + DEPTH + frag, uniforms: { ...common, ...u }, depthTest: false, depthWrite: false, ...o });
  const run = (m, target) => { quad.material = m; renderer.setRenderTarget(target); renderer.render(qs, quadCam); };
  const T = () => ({ value: null });
  const pAO = pass(/* glsl */`uniform sampler2D tD; uniform mat4 vp; uniform float N;
    void main(){ float d=texture2D(tD,vUv).x; if(d>.99999){ gl_FragColor=vec4(1.,1.,1.,1.); return; } vec3 p=wpos(vUv,d); vec2 e=px.zw*2.;
      vec3 r=wpos(vUv+vec2(e.x,0.),texture2D(tD,vUv+vec2(e.x,0.)).x)-p, l=p-wpos(vUv-vec2(e.x,0.),texture2D(tD,vUv-vec2(e.x,0.)).x), u=wpos(vUv+vec2(0.,e.y),texture2D(tD,vUv+vec2(0.,e.y)).x)-p, b=p-wpos(vUv-vec2(0.,e.y),texture2D(tD,vUv-vec2(0.,e.y)).x);
      vec3 n=normalize(cross(dot(r,r)<dot(l,l)?r:l,dot(u,u)<dot(b,b)?u:b)); float z=linZ(d), R=clamp(z*.05,.35,2.4), rs=R/z*.5/tan(.436)*1.; float a=ign(gl_FragCoord.xy)*6.283, o=0.; rs=min(rs,.16);
      for(float i=0.;i<N;i++){ float k=(i+.5+.0*a)/N; float t=a+i*2.39996; vec2 q=vUv+vec2(cos(t)*px.y/px.x,sin(t))*rs*k; vec3 s=wpos(q,texture2D(tD,q).x)-p; float L=length(s); o+=max(0.,dot(s,n)/(L+1e-4)-.12)*smoothstep(R*1.3,R*.35,L); }
      gl_FragColor=vec4(clamp(1.-o/N*2.3,0.,1.),fract(z*4.),z/400.,1.); }`, { tD: T(), vp: { value: new THREE.Matrix4() }, N: { value: 9 } });
  const pAOb = pass(/* glsl */`uniform sampler2D tA,tD; void main(){ float z=linZ(texture2D(tD,vUv).x),s=0.,w=0.; for(float y=-1.;y<2.;y++) for(float x=-1.;x<2.;x++){ vec2 q=vUv+vec2(x,y)*px.zw*2.6; float k=1./(.02*z+abs(linZ(texture2D(tD,q).x)-z)); s+=texture2D(tA,q).x*k; w+=k; } gl_FragColor=vec4(s/w); }`, { tA: T(), tD: T() });
  // copy of the opaque image (with AO) into the target that water and particles draw onto; also restores depth
  const pCopy = pass(/* glsl */`uniform sampler2D tC,tD,tA; uniform float ao; void main(){ vec4 c=texture2D(tC,vUv); float d=texture2D(tD,vUv).x; if(ao>.5&&d<.99999){ float a=texture2D(tA,vUv).x,l=dot(c.rgb,vec3(.3,.6,.1)),z=linZ(d); a=mix(a,1.,clamp(z/520.,0.,1.)); a=mix(a,1.,clamp(l*.55-.12,0.,.55)); c.rgb*=mix(vec3(a),vec3(1.),vec3(.06,.03,.0)); } gl_FragColor=vec4(min(c.rgb,vec3(60.)),1.); gl_FragDepth=d; }`, { tC: T(), tD: T(), tA: T(), ao: { value: 1 } }, { depthTest: true, depthWrite: true, depthFunc: THREE.AlwaysDepth });
  // volumetric sun light in the mist, marched against the shadow cascades
  const pVL = pass(ATMO_PARS + /* glsl */`uniform sampler2D tD; uniform float N; uniform vec3 cam; void main(){ float d=texture2D(tD,vUv).x; vec3 p=wpos(vUv,d),r=p-cam; float L=length(r); vec3 v=r/L; float M=min(L,210.); float a=ign(gl_FragCoord.xy+vec2(5.3*fract(TIME*7.),0.)),s=0.,amb=0.; float pt=0.;
      for(float i=0.;i<N;i++){ float k=(i+a)/N,t=M*k*k; vec3 q=cam+v*t; float dt=M*(2.*k+1./N)/N; float den=wU[4].x*.9*exp(-max(q.y,0.)/(wU[4].y*2.4))*(.35+.65*mistNoise(q))+wU[2].w*.8; float tr=exp(-pt); pt+=den*dt; s+=sunShadowFast(q)*den*dt*tr; }
      float c=dot(v,SUN_DIR), ph=.040+.16*(1.-.5184)/pow(1.5184-1.44*c,1.5)*.25; gl_FragColor=vec4(SUN_COL*s*ph,linZ(d)); }`, { ...atmoUniforms(), tD: T(), N: { value: 14 }, cam: { value: new THREE.Vector3() } });
  const pVLb = pass(/* glsl */`uniform sampler2D tA; uniform vec2 dir; void main(){ vec4 c=texture2D(tA,vUv); vec3 s=c.rgb; float w=1.; for(float i=-3.;i<4.;i++){ if(i==0.) continue; vec4 q=texture2D(tA,vUv+dir*i*1.25); float k=exp(-i*i*.15)/(1.+abs(q.a-c.a)/(c.a*.06+.2)); s+=q.rgb*k; w+=k; } gl_FragColor=vec4(s/w,c.a); }`, { tA: T(), dir: { value: new THREE.Vector2() } });
  // motion blur (camera, from depth) + depth of field
  const pMB = pass(/* glsl */`uniform sampler2D tC,tD,tV; uniform mat4 prevVP; uniform float mb,vl; uniform vec4 dof; uniform vec4 subj; uniform vec3 subjV;
    float coc(float z){ return dof.w>0.?clamp(abs(z-dof.x)/dof.y-.12,0.,1.)*dof.w*(z<dof.x?1.:min(1.,(z-dof.x)/dof.x*2.)):0.; }
    void main(){ float d=texture2D(tD,vUv).x; vec3 p=wpos(vUv,d); float z=linZ(d); vec3 q=p; if(subj.w>0.&&distance(p,subj.xyz)<subj.w) q-=subjV; vec4 b=prevVP*vec4(q,1.); vec2 pv=b.xy/b.w*.5+.5, vel=(vUv-pv)*mb; float l=length(vel*px.xy); vel*=min(1.,34./max(l,1e-3)); float j=ign(gl_FragCoord.xy)-.5; vec3 c=texture2D(tC,vUv).rgb; float w=1.;
      if(l>.8){ for(float i=0.;i<7.;i++){ vec2 u=vUv+vel*((i+.5+j)/7.-.5); float zz=linZ(texture2D(tD,u).x); float k=zz>z*.92?1.:.25; c+=texture2D(tC,u).rgb*k; w+=k; } c/=w; }
      float r=coc(z); if(dof.w>0.){ vec3 s=c; float t=1.; for(float i=1.;i<39.;i++){ float a=i*2.39996+j*3., m=sqrt(i/38.); vec2 u=vUv+vec2(cos(a),sin(a)*px.x/px.y)*m*dof.z; float zz=linZ(texture2D(tD,u).x),k=coc(zz); k=zz>z?min(k,r*1.2):k; float g=smoothstep(m-.18,m,k); vec3 cc=texture2D(tC,u).rgb; g/=1.+dot(cc,vec3(.33))*1.6; s+=cc*g; t+=g; } c=s/t; }
      vec4 V=vec4(0.); if(vl>.5){ float ww=1e-4; for(float y=-.5;y<1.;y++) for(float x=-.5;x<1.;x++){ vec4 g=texture2D(tV,vUv+vec2(x,y)*px.zw*3.); float k=1./(.05+abs(g.a-z)/(z*.1+.1)); V+=g*k; ww+=k; } V/=ww; } c+=V.rgb; gl_FragColor=vec4(c,1.); }`, { tC: T(), tD: T(), tV: T(), mb: { value: 0 }, vl: { value: 1 }, dof: { value: new THREE.Vector4() }, subj: { value: new THREE.Vector4() }, subjV: { value: new THREE.Vector3() } });
  const pDown = pass(/* glsl */`uniform sampler2D tC; uniform vec2 e; uniform float first; vec3 g(vec2 o){ vec3 c=texture2D(tC,vUv+o*e).rgb; if(first>.5){ float l=max(c.r,max(c.g,c.b)); c*=smoothstep(.75,2.2,l*wexp)/(1.+l*.07); } return c; } void main(){ vec3 c=g(vec2(0.))*.25+(g(vec2(-1.,-1.))+g(vec2(1.,-1.))+g(vec2(-1.,1.))+g(vec2(1.,1.)))*.125+(g(vec2(-2.,0.))+g(vec2(2.,0.))+g(vec2(0.,-2.))+g(vec2(0.,2.)))*.0625; gl_FragColor=vec4(c,1.); }`.replace('uniform float first;', 'uniform float first,wexp;'), { tC: T(), e: { value: new THREE.Vector2() }, first: { value: 0 }, wexp: { value: 1 } });
  const pUp = pass(/* glsl */`uniform sampler2D tC,tB; uniform vec2 e; void main(){ vec3 c=texture2D(tC,vUv).rgb*4.; c+=(texture2D(tC,vUv+vec2(e.x,0.)).rgb+texture2D(tC,vUv-vec2(e.x,0.)).rgb+texture2D(tC,vUv+vec2(0.,e.y)).rgb+texture2D(tC,vUv-vec2(0.,e.y)).rgb)*2.+texture2D(tC,vUv+e).rgb+texture2D(tC,vUv-e).rgb+texture2D(tC,vUv+vec2(e.x,-e.y)).rgb+texture2D(tC,vUv+vec2(-e.x,e.y)).rgb; gl_FragColor=vec4(texture2D(tB,vUv).rgb+c/16.*1.0,1.); }`, { tC: T(), tB: T(), e: { value: new THREE.Vector2() } });
  const pFilm = pass(/* glsl */`uniform sampler2D tC,tB; uniform float ex,time,grain; uniform vec3 lift,gain; uniform vec2 sc; uniform float rain;
    vec3 fit(vec3 v){ vec3 a=v*(v+.0245786)-.000090537,b=v*(.983729*v+.4329510)+.238081; return a/b; }
    float h(vec2 p){ vec3 q=fract(vec3(p.xyx)*.1031); q+=dot(q,q.yzx+33.33); return fract((q.x+q.y)*q.z); }
    void main(){ vec3 c=texture2D(tC,vUv).rgb+texture2D(tB,vUv).rgb*.035; vec2 q=vUv-.5; c*=ex*(1.-dot(q,q)*.62);
      const mat3 I=mat3(.59719,.07600,.02840,.35458,.90834,.13383,.04823,.01566,.83777), O=mat3(1.60475,-.10208,-.00327,-.53108,1.10813,-.07276,-.07367,-.00605,1.07602);
      float pk=max(c.r,max(c.g,c.b)); c*=(pk>.55?(.55+(1.9)*(1.-exp(-(pk-.55)/1.9)))/pk:1.); c=mix(c,vec3(dot(c,vec3(.3,.6,.1))),smoothstep(1.4,2.4,pk)*.35); vec3 t=clamp(O*fit(I*(c*1.5)),0.,1.); t=mix(vec3(dot(t,vec3(.2126,.7152,.0722))),t,sc.x*1.06); t=t*gain+lift*(1.-t); t=pow(max(t,0.),vec3(1./2.2)); t=clamp((t-.5)*sc.y+.5,0.,1.); t=mix(t,t*t*(3.-2.*t),.12);
      float g=h(gl_FragCoord.xy+fract(time*13.7)*371.)-.5; t+=g*.017*grain*(1.-.6*t.g); gl_FragColor=vec4(t,dot(t,vec3(.299,.587,.114))); }`, { tC: T(), tB: T(), ex: { value: 1 }, time: { value: 0 }, grain: { value: 1 }, lift: { value: new THREE.Vector3() }, gain: { value: new THREE.Vector3(1, 1, 1) }, sc: { value: new THREE.Vector2(1, 1) }, rain: { value: 0 } });
  const pFXAA = pass(/* glsl */`uniform sampler2D tC; uniform float sharp; void main(){ vec2 e=px.zw; vec4 m=texture2D(tC,vUv); float n=texture2D(tC,vUv+vec2(0.,e.y)).a,s=texture2D(tC,vUv-vec2(0.,e.y)).a,w=texture2D(tC,vUv-vec2(e.x,0.)).a,a=texture2D(tC,vUv+vec2(e.x,0.)).a; float lo=min(m.a,min(min(n,s),min(w,a))),hi=max(m.a,max(max(n,s),max(w,a))),r=hi-lo; vec3 c=m.rgb;
      if(r>max(.045,hi*.14)){ float nw=texture2D(tC,vUv+vec2(-e.x,e.y)).a,ne=texture2D(tC,vUv+e).a,sw=texture2D(tC,vUv-e).a,se=texture2D(tC,vUv+vec2(e.x,-e.y)).a; vec2 d=vec2(-((nw+ne)-(sw+se)),((nw+sw)-(ne+se))); float k=1./(min(abs(d.x),abs(d.y))+max((nw+ne+sw+se)*.03125,.0078)); d=clamp(d*k,-8.,8.)*e; vec3 A=.5*(texture2D(tC,vUv-d*.1667).rgb+texture2D(tC,vUv+d*.1667).rgb),B=A*.5+.25*(texture2D(tC,vUv-d*.5).rgb+texture2D(tC,vUv+d*.5).rgb); float l=dot(B,vec3(.299,.587,.114)); c=l<lo||l>hi?A:B; }
      else { vec3 b=(texture2D(tC,vUv+vec2(e.x,0.)).rgb+texture2D(tC,vUv-vec2(e.x,0.)).rgb+texture2D(tC,vUv+vec2(0.,e.y)).rgb+texture2D(tC,vUv-vec2(0.,e.y)).rgb)*.25; c=clamp(c+(c-b)*sharp,0.,1.); } gl_FragColor=vec4(c,sharp>0.?1.:dot(c,vec3(.299,.587,.114))); }`, { tC: T(), sharp: { value: .22 } });

  // enlarge: 12-tap edge-adaptive reconstruction (after AMD FSR 1 EASU, MIT), then contrast-adaptive sharpening (RCAS)
  const pUpS = pass(/* glsl */`uniform sampler2D tC; uniform vec4 io; vec4 tx(ivec2 p){ return texelFetch(tC,clamp(p,ivec2(0),ivec2(io.xy)-1),0); }
    void tap(inout vec3 aC,inout float aW,vec2 o,vec2 dir,vec2 len,float lob,float clp,vec3 c){ vec2 v=vec2(dot(o,dir),dot(o,vec2(-dir.y,dir.x)))*len; float d2=min(dot(v,v),clp),wB=.4*d2-1.,wA=lob*d2-1.; wB*=wB; wA*=wA; wB=1.5625*wB-.5625; float w=wB*wA; aC+=c*w; aW+=w; }
    void st(inout vec2 dir,inout float len,float w,float lA,float lB,float lC,float lD,float lE){ float a=max(abs(lD-lC),abs(lC-lB)),dx=lD-lB; dir.x+=dx*w; a=clamp(abs(dx)/max(a,1e-5),0.,1.); len+=a*a*w; float b=max(abs(lE-lC),abs(lC-lA)),dy=lE-lA; dir.y+=dy*w; b=clamp(abs(dy)/max(b,1e-5),0.,1.); len+=b*b*w; }
    void main(){ vec2 pp=gl_FragCoord.xy*io.zw-.5,fp=floor(pp); pp-=fp; ivec2 q=ivec2(fp); vec4 b=tx(q+ivec2(0,-1)),c=tx(q+ivec2(1,-1)),e=tx(q+ivec2(-1,0)),f=tx(q),g=tx(q+ivec2(1,0)),h=tx(q+ivec2(2,0)),i=tx(q+ivec2(-1,1)),j=tx(q+ivec2(0,1)),k=tx(q+ivec2(1,1)),l=tx(q+ivec2(2,1)),n=tx(q+ivec2(0,2)),o=tx(q+ivec2(1,2));
      vec2 dir=vec2(0.); float len=0.; st(dir,len,(1.-pp.x)*(1.-pp.y),b.a,e.a,f.a,g.a,j.a); st(dir,len,pp.x*(1.-pp.y),c.a,f.a,g.a,h.a,k.a); st(dir,len,(1.-pp.x)*pp.y,f.a,i.a,j.a,k.a,n.a); st(dir,len,pp.x*pp.y,g.a,j.a,k.a,l.a,o.a);
      float r=dot(dir,dir); if(r<3e-5) dir=vec2(1.,0.); else dir*=inversesqrt(r); len*=.5; len*=len; float sx=1./max(abs(dir.x),abs(dir.y)); vec2 l2=vec2(1.+(sx-1.)*len,1.-.5*len); float lob=.5-.29*len,clp=1./lob; vec3 aC=vec3(0.); float aW=0.;
      tap(aC,aW,vec2(0.,-1.)-pp,dir,l2,lob,clp,b.rgb); tap(aC,aW,vec2(1.,-1.)-pp,dir,l2,lob,clp,c.rgb); tap(aC,aW,vec2(-1.,1.)-pp,dir,l2,lob,clp,i.rgb); tap(aC,aW,vec2(0.,1.)-pp,dir,l2,lob,clp,j.rgb); tap(aC,aW,-pp,dir,l2,lob,clp,f.rgb); tap(aC,aW,vec2(-1.,0.)-pp,dir,l2,lob,clp,e.rgb); tap(aC,aW,vec2(1.,1.)-pp,dir,l2,lob,clp,k.rgb); tap(aC,aW,vec2(2.,1.)-pp,dir,l2,lob,clp,l.rgb); tap(aC,aW,vec2(2.,0.)-pp,dir,l2,lob,clp,h.rgb); tap(aC,aW,vec2(1.,0.)-pp,dir,l2,lob,clp,g.rgb); tap(aC,aW,vec2(1.,2.)-pp,dir,l2,lob,clp,o.rgb); tap(aC,aW,vec2(0.,2.)-pp,dir,l2,lob,clp,n.rgb);
      vec3 lo=min(min(f.rgb,g.rgb),min(j.rgb,k.rgb)),hi=max(max(f.rgb,g.rgb),max(j.rgb,k.rgb)); gl_FragColor=vec4(clamp(aC/aW,lo,hi),1.); }`, { tC: T(), io: { value: new THREE.Vector4() } });
  const pRC = pass(/* glsl */`uniform sampler2D tC; uniform float sharp,grain,time; float h(vec2 p){ vec3 q=fract(vec3(p.xyx)*.1031); q+=dot(q,q.yzx+33.33); return fract((q.x+q.y)*q.z); }
    void main(){ ivec2 q=ivec2(gl_FragCoord.xy),m=textureSize(tC,0)-1; vec3 e=texelFetch(tC,q,0).rgb,b=texelFetch(tC,max(q-ivec2(0,1),ivec2(0)),0).rgb,d=texelFetch(tC,max(q-ivec2(1,0),ivec2(0)),0).rgb,f=texelFetch(tC,min(q+ivec2(1,0),m),0).rgb,k=texelFetch(tC,min(q+ivec2(0,1),m),0).rgb; vec3 mn=min(min(b,d),min(f,k)),mx=max(max(b,d),max(f,k)); vec3 hl=min(mn,e)/(4.*mx+1e-4),hh=(1.-max(mx,e))/(4.*mn-4.-1e-4); vec3 l3=max(-hl,hh); float lobe=max(-.1875,min(max(l3.r,max(l3.g,l3.b)),0.))*sharp; vec3 c=(lobe*(b+d+f+k)+e)/(4.*lobe+1.); c+=(h(gl_FragCoord.xy+fract(time*13.7)*371.)-.5)*.017*grain*(1.-.6*e.g); gl_FragColor=vec4(c,1.); }`, { tC: T(), sharp: { value: .8 }, grain: { value: 1 }, time: { value: 0 } });

  // ---------------------------------------------------------------- draw filter: which meshes take part in which pass
  const rbd = renderer.renderBufferDirect.bind(renderer); renderer.renderBufferDirect = (cam, sc, geo, mat, obj, group) => { if (R.phase === 'shadow') { if (casc.i === 3) { if (slice >= 0 && obj.id % SLICES !== slice) return; } else if (skipShadow(obj)) return; }
    const p = R.phase; if (p === 'opaque') { if (mat.transparent) return; } else if (p === 'blend') { if (!mat.transparent) return; } else if (p === 'mirror') { if (mat.transparent || obj.userData.noMirror) return; const e = obj.matrixWorld.elements; if (obj.layers.mask === 1 && !obj.userData.mirror) { const dx = e[12] - camera.position.x, dz = e[14] - camera.position.z, r = geo.boundingSphere ? geo.boundingSphere.radius : 5; if (r < 1.6 || dx * dx + dz * dz > 2500 * r * r + 900) return; } else if (geo.boundingSphere && geo.boundingSphere.radius < 300 && geo.boundingSphere.radius > 1.5 && e[0] === 1) { const c = geo.boundingSphere.center, r = geo.boundingSphere.radius, dx = c.x + e[12] - camera.position.x, dz = c.z + e[14] - camera.position.z, k = r * 14 + 60; if (dx * dx + dz * dz > k * k) return; } }
    rbd(cam, sc, geo, mat, obj, group); };

  // ---------------------------------------------------------------- mirror for the water plane y=0
  const mcam = new THREE.PerspectiveCamera(); mcam.matrixAutoUpdate = false; mcam.matrixWorldAutoUpdate = false; mcam.layers.set(0); mcam.layers.enable(2); const mirrorVP = new THREE.Matrix4(); R.mirrorVP = mirrorVP; const plane = new THREE.Plane(), clip = new THREE.Vector4(), qv = new THREE.Vector4();
  let mirrorNew = true, fno = 0; function drawMirror() { fno++;
    if (!R.q.mirror || camera.position.y < .05 || R.waterSeen === false) { R.mirrorOn = false; return; } if (R.mirrorOn && !R.cut && !mirrorNew && fno % R.q.mirrorEvery) return; mirrorNew = false; R.mirrorOn = false; const M = new THREE.Matrix4().makeScale(1, -1, 1); // reflect the camera, keep handedness by flipping x in the projection
    mcam.matrixWorld.multiplyMatrices(M, camera.matrixWorld).multiply(_m.makeScale(1, -1, 1)); mcam.matrixWorldInverse.copy(mcam.matrixWorld).invert(); mcam.projectionMatrix.copy(camera.projectionMatrix);
    plane.set(_v.set(0, 1, 0), .06); plane.applyMatrix4(mcam.matrixWorldInverse); clip.set(plane.normal.x, plane.normal.y, plane.normal.z, plane.constant); const P = mcam.projectionMatrix, e = P.elements; qv.set((Math.sign(clip.x) + e[8]) / e[0], (Math.sign(clip.y) + e[9]) / e[5], -1, (1 + e[10]) / e[14]); clip.multiplyScalar(2 / clip.dot(qv)); e[2] = clip.x; e[6] = clip.y; e[10] = clip.z + 1; e[14] = clip.w; mcam.projectionMatrixInverse.copy(P).invert();
    mirrorVP.multiplyMatrices(camera.projectionMatrix, mcam.matrixWorldInverse); R.phase = 'mirror'; R.onMirror?.(mcam); renderer.setRenderTarget(mirror); renderer.setClearColor(0, 1); renderer.clear(); renderer.render(scene, mcam); R.mirrorOn = true;
  }

  // ---------------------------------------------------------------- sizes / quality
  let vw = 4, vh = 4, W0 = 4, H0 = 4; const setSize = (t, w, h) => t.setSize(Math.max(2, Math.round(w)), Math.max(2, Math.round(h)));
  function alloc() { const px = PIXELS * R.q.res * R.q.res * R.scale * R.scale, s = Math.min(1, Math.sqrt(px / (W0 * H0))); vw = Math.max(16, Math.round(W0 * s)); vh = Math.max(16, Math.round(H0 * s)); for (const t of [A, B, CC, LD, LD2]) setSize(t, vw, vh); setSize(UP, W0, H0); for (const t of [AO1, AO2]) setSize(t, vw / 2, vh / 2); for (const t of [VL, VL2]) setSize(t, vw / 3, vh / 3); const m = Math.max(R.q.mirror, .05); setSize(mirror, vw * m, vh * m); mirrorNew = true; bl.forEach((t, i) => setSize(t, vw >> (i + 1), vh >> (i + 1))); bu.forEach((t, i) => setSize(t, vw >> (i + 1), vh >> (i + 1))); W[10].set(vw, vh, 1 / vw, 1 / vh); R.cut = true; }
  R.resize = (w, h) => { if (!(w > 0 && h > 0)) return; const d = Math.min(window.devicePixelRatio || 1, 2), cap = Math.min(1, Math.sqrt(CANVAS / (w * h * d * d))); renderer.setPixelRatio(1); W0 = Math.round(w * d * cap); H0 = Math.round(h * d * cap); renderer.setSize(W0, H0, false); camera.aspect = w / h; camera.updateProjectionMatrix(); alloc(); };
  /** how far small things are drawn: 1 = normal. Plants, ground detail, rocks, buildings and units all follow it */
  R.view = 1; R.setView = v => { R.view = v; for (const f of R.onQuality) f(R.q, R.quality, R.q); };
  function apply() { const ms = R.q.msaa, o = R.q; R.q = derive(R.options); if (ms !== R.q.msaa) makeA(); buildShadowMaps(); alloc(); pAO.uniforms.N.value = R.q.ao; pVL.uniforms.N.value = R.q.shafts; R.staticShadowDirty = true; for (const f of R.onQuality) f(R.q, R.quality, o); }
  /** preset for everything: 'low' | 'medium' | 'high' | 'ultra' */
  R.setQuality = q => { if (!PRE[q]) return; R.quality = q; R.options = preset(q); R.scale = 1; calm = -2; apply(); };
  /** one option on its own, live. resolution .5 .. 1.5, the others 0 .. 3 */
  R.setOption = (name, v) => { if (!NAMES.includes(name)) return; v = name === 'resolution' ? Math.min(1.5, Math.max(.5, +v || 1)) : Math.min(3, Math.max(0, Math.round(+v || 0))); if (R.options[name] === v) return; R.options[name] = v; R.scale = 1; calm = -2; const k = Object.keys(PRE).find(q => NAMES.every((n, i) => PRE[q][i] === R.options[n])); R.quality = k || 'custom'; apply(); };
  R.getOptions = () => ({ ...R.options });
  const sky = createSky(R); R.sky = sky; let pending = null;
  R.setTime = k => { R.time = k; R.look = LOOKS[k]; return pending = sky.set(k).then(() => { SH[2].fresh = true; R.staticShadowDirty = true; R.cut = true; R.onTime?.(k, R.look); }); };
  R.ready = async () => { await pending; };
  { const g = renderer.getContext(), x = g.getExtension('WEBGL_debug_renderer_info'), n = String(g.getParameter(x ? x.UNMASKED_RENDERER_WEBGL : g.RENDERER) || ''); R.gpu = { name: n, soft: /swiftshader|llvmpipe|softpipe|basic render|software|warp/i.test(n) }; } // soft = no graphics card in use, the processor draws everything
  const lost = () => { if (renderer.getContext().isContextLost()) throw new Error('graphics card reset'); };
  makeA(); buildShadowMaps(); R.setTime('golden'); pAO.uniforms.N.value = R.q.ao; pVL.uniforms.N.value = R.q.shafts;

  // ---------------------------------------------------------------- frame
  const VP = new THREE.Matrix4(), prev = new THREE.Matrix4(), prevPos = new THREE.Vector3(); let clock = 0, first = true, slow = 0, calm = 0; const hist = []; const prevSub = new THREE.Vector3(); let hadSub = false, u_vl = true; R.dofK = 0;
  let lastT = 0; R.render = (dt = 1 / 60) => {
    const nowT = performance.now(); if (lastT) R.adapt((nowT - lastT) / 1000); lastT = nowT;
    clock += dt; renderer.info.reset(); W[6].set(camera.position.x, camera.position.y, camera.position.z, W[6].w); if (camera.parent !== scene) camera.updateMatrixWorld(); scene.updateMatrixWorld(); // once per frame for all passes
    VP.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse); if (first || R.cut || camera.position.distanceTo(prevPos) > 40) { prev.copy(VP); } common.invVP.value.copy(VP).invert(); common.prevVP.value.copy(prev); pMB.uniforms.prevVP = common.prevVP; common.nf.value.set(camera.near, camera.far); common.px.value.set(vw, vh, 1 / vw, 1 / vh); pAO.uniforms.vp.value.copy(VP);
    R.onFrame?.(dt); shadows(); const cS = renderer.info.render.calls, tS = renderer.info.render.triangles; drawMirror(); const cM = renderer.info.render.calls, tM = renderer.info.render.triangles;
    R.phase = 'opaque'; renderer.setRenderTarget(A); renderer.setClearColor(0, 1); renderer.clear(); renderer.render(scene, camera); const cO = renderer.info.render.calls, tO = renderer.info.render.triangles; R.phase = '';
    const night = R.look.night; if (R.q.ao) { pAO.uniforms.tD.value = A.depthTexture; run(pAO, AO1); pAOb.uniforms.tA.value = AO1.texture; pAOb.uniforms.tD.value = A.depthTexture; run(pAOb, AO2); }
    pCopy.uniforms.tC.value = A.texture; pCopy.uniforms.tD.value = A.depthTexture; pCopy.uniforms.tA.value = AO2.texture; pCopy.uniforms.ao.value = R.q.ao ? 1 : 0; run(pCopy, B);
    R.phase = 'blend'; renderer.setRenderTarget(B); renderer.render(scene, camera); R.phase = '';
    u_vl = R.q.shafts > 0; if (u_vl) { pVL.uniforms.tD.value = B.depthTexture; pVL.uniforms.cam.value.copy(camera.position); run(pVL, VL); pVLb.uniforms.tA.value = VL.texture; pVLb.uniforms.dir.value.set(1.2 / VL.width, 0); run(pVLb, VL2); pVLb.uniforms.tA.value = VL2.texture; pVLb.uniforms.dir.value.set(0, 1.2 / VL.height); run(pVLb, VL); }
    // subject that the camera follows must stay sharp while the background streaks
    const u = pMB.uniforms, s = R.subject; if (s && hadSub) { u.subj.value.set(s.x, s.y + 1, s.z, s.r || 5); u.subjV.value.set(s.x - prevSub.x, s.y - prevSub.y, s.z - prevSub.z); if (u.subjV.value.length() > 8) u.subjV.value.set(0, 0, 0); } else u.subj.value.w = 0; if (s) prevSub.set(s.x, s.y, s.z); hadSub = !!s;
    u.tC.value = B.texture; u.tD.value = B.depthTexture; u.tV.value = VL.texture; u.vl.value = u_vl ? 1 : 0; u.mb.value = R.settings.motionBlur * Math.min(1.6, dt > 0 ? 1 / 60 / dt * 1.15 : 0) * (R.timeScale < .5 ? 1.2 : 1);
    const f = R.focus, want = R.settings.dof && f ? 1 : 0; R.dofK += (want - R.dofK) * Math.min(1, dt * 5); if (f) R.dofD = R.dofD ? R.dofD + (f.dist - R.dofD) * Math.min(1, dt * 6) : f.dist; u.dof.value.set(R.dofD || 10, (R.dofD || 10) * 1.15, .005 * R.dofK, R.dofK > .03 ? 1 : 0); run(pMB, CC);
    // bloom
    const d = pDown.uniforms; let src = CC; for (let i = 0; i < 5; i++) { d.tC.value = src.texture; d.e.value.set(1 / src.width, 1 / src.height); d.first.value = i ? 0 : 1; d.wexp.value = R.look.exp; run(pDown, bl[i]); src = bl[i]; } let up = bl[4]; for (let i = 3; i >= 0; i--) { pUp.uniforms.tC.value = up.texture; pUp.uniforms.tB.value = bl[i].texture; pUp.uniforms.e.value.set(1 / up.width, 1 / up.height); run(pUp, bu[i]); up = bu[i]; }
    const g = R.look.grade, k = pFilm.uniforms; k.tC.value = CC.texture; k.tB.value = bu[0].texture; k.ex.value = R.look.exp * (R.exposure || 1); k.time.value = clock % 100; k.grain.value = vw < W0 ? 0 : R.settings.grain; k.lift.value.set(...g.lift); k.gain.value.set(...g.gain); k.sc.value.set(g.sat, g.con); run(pFilm, LD); pFXAA.uniforms.tC.value = LD.texture; if (vw >= W0) { pFXAA.uniforms.sharp.value = .22; run(pFXAA, null); } else { pFXAA.uniforms.sharp.value = 0; run(pFXAA, LD2); pUpS.uniforms.tC.value = LD2.texture; pUpS.uniforms.io.value.set(vw, vh, vw / W0, vh / H0); run(pUpS, UP); pRC.uniforms.tC.value = UP.texture; pRC.uniforms.grain.value = R.settings.grain; pRC.uniforms.time.value = clock % 100; run(pRC, null); }
    prev.copy(VP); prevPos.copy(camera.position); first = false; R.cut = false; const I = renderer.info.render; R.stats = { calls: I.calls, tris: I.triangles, shadowCalls: cS, shadowTris: tS, mirrorCalls: cM - cS, mirrorTris: tM - tS, opaqueCalls: cO - cM, opaqueTris: tO - tM, w: vw, h: vh, scale: R.scale };
  };
  /** compiles every shader (also of things not visible yet, in every pass) and uploads every texture, so nothing stutters later. Works in small pieces and reports through R.onWarm(0..1). Draws only a few pixels, so it is quick on any card */
  R.warm = async () => {
    const seen = new Set(), list = [], texs = o => { for (const k in o) { const t = o[k]?.isTexture ? o[k] : o[k]?.value?.isTexture ? o[k].value : null; if (t && !t.isRenderTargetTexture && !t.isDepthTexture && !seen.has(t)) { seen.add(t); list.push(t); } } };
    const back = []; scene.traverse(o => { if (!o.isMesh && !o.isPoints && !o.isLine) return; for (const m of [].concat(o.material, o.customDepthMaterial || [])) if (m) { texs(m); if (m.uniforms) texs(m.uniforms); } back.push(o); });
    let t0 = performance.now(); for (let i = 0; i < list.length; i++) { try { renderer.initTexture(list[i]); } catch {} if (performance.now() - t0 > 30) { R.onWarm?.(.3 * i / list.length); await turn(); t0 = performance.now(); } } lost();
    const bare = fn => { const par = [], fc = [], g = []; scene.traverse(o => { if (!o.visible) { par.push(o); o.visible = true; } }); for (const o of back) { if (o.frustumCulled) { fc.push(o); o.frustumCulled = false; } const q = o.geometry; if (q?.isInstancedBufferGeometry && !(q.instanceCount > 0)) { g.push(q); q.instanceCount = 1; } } try { return fn(); } finally { for (const o of par) o.visible = false; for (const o of fc) o.frustumCulled = true; for (const q of g) q.instanceCount = 0; } };
    // hand every shader to the driver at once, then wait for them without blocking the page
    try { bare(() => { renderer.setRenderTarget(A); renderer.compile(scene, camera); renderer.setRenderTarget(null); }); } catch (e) { console.warn('warm', e?.message); }
    if (renderer.getContext().getExtension('KHR_parallel_shader_compile')) for (const end = performance.now() + 60000; performance.now() < end;) { lost(); const P = renderer.info.programs, n = P.filter(p => p.isReady()).length; R.onWarm?.(.3 + .5 * n / P.length); if (n >= P.length) break; await new Promise(r => setTimeout(r, 30)); }
    R.onWarm?.(.8); await turn();
    // one pass over everything with a 2x2 pixel window: the driver finishes every shader, but there is next to nothing to paint
    const st = renderer.state, gl = renderer.getContext(), set = renderer.setRenderTarget, win = new THREE.Vector4(0, 0, 2, 2), tiny = fn => { renderer.setRenderTarget = (...a) => { set.apply(renderer, a); st.scissor(win); st.setScissorTest(true); }; try { fn(); } finally { renderer.setRenderTarget = set; renderer.setRenderTarget(null); st.setScissorTest(false); } };
    const again = () => { for (const s of SH) s.fresh = true; R.staticShadowDirty = true; staticWait = 0; mirrorNew = true; R.cut = true; };
    bare(() => { const hold = R.onFrame, holdS = R.onShadow; R.warming = true; R.onFrame = null; R.onShadow = null; again(); R.waterSeen = true; try { tiny(() => R.render(1 / 60)); } finally { R.onFrame = hold; R.onShadow = holdS; R.warming = false; } });
    R.onWarm?.(.9); await turn(); lost(); again(); tiny(() => R.render(1 / 60)); R.onWarm?.(1); await turn(); again(); lastT = 0; };
  /** measures a heavy view and picks the preset that fits this graphics chip. Never takes much longer than a second and a half: a slow card is recognised by its first frames */
  R.autodetect = async () => {
    if (navigator.webdriver) return R.quality; if (R.gpu.soft) { R.setQuality('low'); return 'low'; }
    const gl = renderer.getContext(), px = new Uint8Array(4), P = camera.position.clone(), Qn = camera.quaternion.clone(), auto = R.autoQuality, start = performance.now(); R.autoQuality = false; let pick = 'low';
    const shot = d => { camera.position.x += d; camera.updateMatrixWorld(); const a = performance.now(); R.render(1 / 60); renderer.setRenderTarget(null); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); return performance.now() - a; };
    try {
      R.setQuality('low'); const y = R.groundAt ? Math.max(0, R.groundAt(-60, 60)) : 0; camera.position.set(-60, y + 14, 60); camera.lookAt(120, y + 2, -40); R.cut = true;
      shot(0); await turn(); let first = shot(.02); await turn(); if (first > 45) first = Math.min(first, shot(.02)); R.probe = first; // the first frame may still build things, so it does not count
      if (first < 45) {
        R.setQuality('medium'); shot(0); await turn(); // graphics cards idle at a fraction of their speed: keep this one busy for a moment first, or a fast card looks slow
        for (const t0 = performance.now(); performance.now() - t0 < 650;) { shot(.02); await turn(); } const T = []; for (let i = 0; i < 24 && (i < 4 || performance.now() - start < 1800); i++) { T.push(shot(.1)); if (i % 4 === 3) await turn(); } T.sort((a, b) => a - b); const ms = T[Math.min(2, T.length - 1)]; R.probe = ms; pick = ms < 4.4 ? 'ultra' : ms < 7 ? 'high' : ms < 13 ? 'medium' : 'low'; // times of 'medium'; high costs about 1.8x, ultra 4x, low half
      }
    } finally { camera.position.copy(P); camera.quaternion.copy(Qn); camera.updateMatrixWorld(); R.autoQuality = auto; R.setQuality(pick); R.cut = true; lastT = 0; } return pick; };
  /** runs by itself every frame: fewer pixels when the GPU cannot keep up, then the next lower preset; single hitches are ignored */
  R.adapt = real => { if (navigator.webdriver || !(real > 0) || document.hidden || R.autoQuality === false) return; if (real > .12) { if (++slow < 3) return; } else slow = 0; real = Math.min(real, .2); calm += real; hist.push(real); if (hist.length > 45) hist.shift(); if (calm < .7 || hist.length < 8) return; const h = [...hist].sort((a, b) => a - b), ms = h[h.length * .6 | 0] * 1000;
    if (ms > 21 && R.scale > .5) { R.scale = Math.max(.5, R.scale * Math.max(.7, Math.sqrt(15.5 / ms))); calm = 0; hist.length = 0; alloc(); } else if (ms > 24 && R.scale <= .5 && calm > 1.5) { const n = { ultra: 'high', high: 'medium', medium: 'low', custom: 'medium' }[R.quality]; if (!n) return; R.setQuality(n); R.scale = .8; alloc(); hist.length = 0; calm = -1.5; R.onAutoQuality?.(n); } else if (ms < 13 && R.scale < 1 && calm > 5) { R.scale = Math.min(1, R.scale * 1.1); calm = 0; hist.length = 0; alloc(); } };
  R.resize(canvas.clientWidth || innerWidth, canvas.clientHeight || innerHeight); return R;
}
