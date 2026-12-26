// Terrain mesh: quadtree of instanced 32x32 patches (1 m triangles near the camera) that morph between levels, so no cracks and no popping.
// Ground look: 8 scanned materials, picked per pixel from the masks + height + slope, height-blended, wet near the water, puddles, scorch from explosions.
import * as THREE from 'three';
import { HN, HO, BN, smooth } from './map.js';
import { sheetArray, noiseTex } from './textures.js';
import { U } from './atmo.js';
import { zoneUniforms, ZONE_GLSL } from './zones.js';
import { MAP, asset } from './maps.js';

// what the ground is made of and how its colour changes over large distances; a map may bring its own
const SWAMP_G = {
  pars: '', even: '0.', pud: '1.', grain: '.62+.40*nh_.b+.34*nh_.r', rock: .16, under: 'col*vec3(.62,.68,.46)', normal: '',
  weights: /* glsl */`
      float gr=ma.r*(1.-low*.85), fo=ma.g, rd=smoothstep(.12,.62,ma.b+nf*.35+nn*.2);
      gr=smoothstep(.12,.62,gr+nn*.55+nf*.3); fo=smoothstep(.15,.6,fo+nn*.4-nf*.25);
      float bare=clamp(1.-gr-fo,0.,1.); float sandy=smoothstep(.22,.92,mb.r+nn*.30+nf*.16+(low-.5)*.1)*(1.-.75*mb.b);
      w[0]=bare*(1.-sandy)*1.05+low*.55*(1.-sandy); w[4]=bare*sandy*1.05+low*.75*sandy; w[1]=fo*(.35+.9*n1.g); w[6]=fo*(1.15-n1.g)*.95; w[2]=gr*1.05; w[5]=0.; w[3]=0.; w[7]=0.;
      float keep=1.-rd; for(int i=0;i<8;i++) w[i]*=keep; w[5]=rd*(1.-low*.5); w[0]+=rd*low*.5; keep=1.-rockW; for(int i=0;i<8;i++) w[i]*=keep; w[3]=rockW*1.2;`,
  life: /* glsl */`
      col*=mix(vec3(.80,.86,.74),vec3(1.16,1.10,1.04),n3.r)*(.86+.28*n1.g); col=mix(col,vec3(dot(col,vec3(.33)))*vec3(1.02,1.10,.55),wG*.55)*mix(1.,.62,wG); col=mix(col,col*vec3(1.12,1.0,.74),wG*smoothstep(.45,.75,n3.g)*.7); col=mix(col,col*vec3(.75,.95,.62),wR*smoothstep(.5,.2,slope)*.8);
      { vec4 n5=texture2D(nTex,vW.xz*.0071+.4); float g2=wG*(.35+.65*far); col*=mix(1.,.62+.76*n4.r*(.6+.8*n4.b),g2); col=mix(col,vec3(.115,.088,.046)*(.7+.6*n4.b),wG*smoothstep(.62,.80,n5.g*.7+n4.g*.45)*.75); col=mix(col,vec3(.085,.062,.038),wG*smoothstep(.08,.42,cav)*.7); }` }, G = { ...SWAMP_G, ...MAP.ground };

export const GROUND_GLSL = /* glsl */`
uniform sampler2D hTex, gTex, mA, mB, nTex; uniform highp sampler2DArray gC, gN; uniform float gWet;
float hAt(ivec2 p){ return texelFetch(hTex,clamp(p,ivec2(0),ivec2(${HN - 1})),0).r; }
float hBil(vec2 w){ vec2 u=w-vec2(${HO}.); vec2 i=floor(u),f=u-i; ivec2 p=ivec2(i); return mix(mix(hAt(p),hAt(p+ivec2(1,0)),f.x),mix(hAt(p+ivec2(0,1)),hAt(p+ivec2(1,1)),f.x),f.y); }
`;
export async function createTerrain({ R, map, world, onProgress }) {
  const ren = R.renderer, gl = ren.getContext();
  const [gC, gN] = await Promise.all([sheetArray('ground_c.webp', 1024, 4, 8, true, R), sheetArray('ground_n.webp', 1024, 4, 8, false, R)]); onProgress(.2, 'Shaping the ground');
  const hTex = new THREE.DataTexture(map.H, HN, HN, THREE.RedFormat, THREE.FloatType); hTex.minFilter = hTex.magFilter = THREE.NearestFilter; hTex.needsUpdate = true;
  // ground data: rg = normal.xz, b = scorch, a = cavity (hollows hold water, ridges are dry)
  const gd = new Uint8Array(HN * HN * 4), H = map.H; const fill = (i0, i1, j0, j1) => { for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) { const k = j * HN + i, l = H[i ? k - 1 : k], r = H[i < HN - 1 ? k + 1 : k], u = H[j ? k - HN : k], d = H[j < HN - 1 ? k + HN : k], nx = l - r, nz = u - d, q = 1 / Math.sqrt(nx * nx + nz * nz + 4), o = k * 4; gd[o] = (nx * q * .5 + .5) * 255; gd[o + 1] = (nz * q * .5 + .5) * 255; gd[o + 2] = map.scorch[k]; const i3 = Math.min(i + 3, HN - 1), im = Math.max(i - 3, 0), j3 = Math.min(j + 3, HN - 1), jm = Math.max(j - 3, 0); const c = (H[j * HN + i3] + H[j * HN + im] + H[j3 * HN + i] + H[jm * HN + i]) * .25 - H[k]; gd[o + 3] = Math.max(0, Math.min(255, 128 + c * 210)); } };
  fill(0, HN - 1, 0, HN - 1); const gTex = new THREE.DataTexture(gd, HN, HN); gTex.minFilter = THREE.LinearMipmapLinearFilter; gTex.magFilter = THREE.LinearFilter; gTex.generateMipmaps = true; gTex.anisotropy = 4; gTex.needsUpdate = true;
  const mt = d => { const t = new THREE.DataTexture(new Uint8Array(d.buffer.slice(0)), BN, BN); t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.generateMipmaps = true; t.needsUpdate = true; return t; }, mA = mt(map.ma), mB = mt(map.mb), nTex = noiseTex();
  const uni = { hTex: { value: hTex }, gTex: { value: gTex }, mA: { value: mA }, mB: { value: mB }, nTex: { value: nTex }, gC: { value: gC }, gN: { value: gN }, gWet: { value: 0 }, ...zoneUniforms };

  // ---- patch geometry with skirts are not needed: morphing closes every seam
  const N = 32, pos = [], idx = []; for (let j = 0; j <= N; j++) for (let i = 0; i <= N; i++) pos.push(i, 0, j); for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) { const a = j * (N + 1) + i, b = a + 1, c = a + N + 1, d = c + 1; if ((i + j) & 1) idx.push(a, c, b, b, c, d); else idx.push(a, c, d, a, d, b); }
  // a skirt hangs from every patch edge: neighbours of another detail level can leave hairline gaps, and the bright sky must not shine through them
  { const M = N + 1, edge = []; for (let i = 0; i < N; i++) edge.push([i, i + 1], [N * M + i, N * M + i + 1], [i * M, (i + 1) * M], [i * M + N, (i + 1) * M + N]); for (const [a, b] of edge) { const k = pos.length / 3; pos.push(pos[a * 3], 1, pos[a * 3 + 2], pos[b * 3], 1, pos[b * 3 + 2]); idx.push(a, b, k, b, k + 1, k, a, k, b, b, k, k + 1); } }
  const MAXI = 1800, inst = new THREE.InstancedBufferAttribute(new Float32Array(MAXI * 4), 4); inst.setUsage(THREE.DynamicDrawUsage);
  const mk = () => { const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.setAttribute('aPatch', inst); g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 5000); return g; };
  const VERT_PARS = GROUND_GLSL.replace(/uniform highp sampler2DArray.*?;/, '') + 'attribute vec4 aPatch; uniform vec3 lodCam; varying vec3 vW; varying float vLodD;';
  const VERT = /* glsl */`
    float sp_=aPatch.z; vec2 g_=position.xz; vec2 w_=aPatch.xy+g_*sp_; float hh_=hAt(ivec2(w_-vec2(${HO}.))); float dist_=distance(vec3(w_.x,hh_,w_.y),lodCam); float mo_=clamp((dist_/aPatch.w-.62)/.3,0.,1.);
    vec2 f_=fract(g_*.5)*2.; w_-=f_*sp_*mo_; vec3 transformed=vec3(w_.x,mo_>0.?hBil(w_):hh_,w_.y); vW=transformed; transformed.y-=position.y*sp_*.9; vLodD=dist_;`;
  uni.lodCam = { value: new THREE.Vector3() };
  // average colour of every material, for the far view (no texture reads there)
  const mean = await (async () => { const im = await createImageBitmap(await (await fetch(asset('ground_c.webp'))).blob(), { resizeWidth: 4, resizeHeight: 2, resizeQuality: 'high', colorSpaceConversion: 'none' }), c = new OffscreenCanvas(4, 2), x = c.getContext('2d', { willReadFrequently: true }); x.drawImage(im, 0, 0); const d = x.getImageData(0, 0, 4, 2).data; return Array.from({ length: 8 }, (_, i) => new THREE.Vector3(...[0, 1, 2].map(k => { const v = d[i * 4 + k] / 255; return v <= .04045 ? v / 12.92 : Math.pow((v + .055) / 1.055, 2.4); }))); })(); uni.gMean = { value: mean }; uni.farD = { value: new THREE.Vector2(38, 62) };
  const mat = new THREE.MeshStandardMaterial({ color: '#fff', roughness: 1, metalness: 0 }); mat.defines = { STANDARD: '', CHEAP_IBL: '' };
  mat.onBeforeCompile = s => {
    Object.assign(s.uniforms, uni);
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\n' + VERT_PARS).replace('#include <beginnormal_vertex>', 'vec3 objectNormal=vec3(0.,1.,0.);').replace('#include <begin_vertex>', VERT);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', /* glsl */`#include <common>
      ${GROUND_GLSL} ${ZONE_GLSL} varying vec3 vW; ${G.pars} varying float vLodD; vec3 gNw, gNd; float gRough, gAO, gPud; uniform vec3 gMean[8]; uniform vec2 farD;
      vec4 smp(sampler2DArray t,vec2 uv,float l,vec2 dx,vec2 dy,vec4 o,float f){ return mix(textureGrad(t,vec3(uv+o.xy,l),dx,dy),textureGrad(t,vec3(uv+o.zw,l),dx,dy),f); }`)
      .replace('#include <map_fragment>', /* glsl */`
      vec2 mu=vW.xz/${HN}.+.5; vec4 gd=texture2D(gTex,mu); vec3 ma=texture2D(mA,mu).rgb, mb=texture2D(mB,mu).rgb; gNw=vec3(gd.rg*2.-1.,0.).xzy; gNw.y=sqrt(max(1.-dot(gNw.xz,gNw.xz),.02)); gNw=normalize(gNw);
      float far=smoothstep(30.,190.,vLodD); vec4 n1=texture2D(nTex,vW.xz*.0137), n2=texture2D(nTex,vW.xz*.0911+.37), n3=texture2D(nTex,vW.xz*.0031), n4=texture2D(nTex,vW.xz*.047+.13);
      float y=vW.y, slope=1.-gNw.y, cav=(gd.a-.502)*2., nn=n1.r-.5, nf=n2.b-.5;
      float w[8]; float rockW=smoothstep(.20,.36,slope+nn*.10+nf*.05); float low=1.-smoothstep(.35,1.7,y+nn*1.6+nf*.5);
      ${G.weights}
      float sc=smoothstep(.10,.75,gd.b+(n2.r-.5)*.35*step(.01,gd.b)); keep=1.-sc; for(int i=0;i<8;i++) w[i]*=keep; w[7]=sc*1.2;
      // near: the two strongest materials from their scans, height-blended. far: average colours + noise, no scans at all
      float fk=smoothstep(farD.x,farD.y,vLodD); vec3 col=vec3(0.); vec2 dn=vec2(0.); float hgt=.5,wR=0.,wG=0.,wRd=0.,wS=0.,wM=0.,wI=0.;
      if(fk>0.){ float sw=0.; vec3 fc=vec3(0.); for(int i=0;i<8;i++){ float q=w[i]*w[i]; sw+=q; fc+=gMean[i]*q; } sw=1./max(sw,1e-4); vec4 nh_=texture2D(nTex,vW.xz*.41); col=fc*sw*(.62+.34*n2.r+.34*n4.g)*(${G.grain}); hgt=mix(.5,.25+.5*n2.g,.8); wR=w[3]*w[3]*sw; wG=w[2]*w[2]*sw; wRd=w[5]*w[5]*sw; wS=w[4]*w[4]*sw; wM=w[0]*w[0]*sw; wI=w[6]*w[6]*sw; dn=(n2.rb-.5)*.30; }
      if(fk<1.){ int a0=0,a1=1; float b0=-1.,b1=-1.,b2=0.; for(int i=0;i<8;i++){ float q=w[i]; if(q>b0){ b2=b1;b1=b0;a1=a0;b0=q;a0=i; } else if(q>b1){ b2=b1;b1=q;a1=i; } else b2=max(b2,q); } b0-=b2*.8; b1=max(b1-b2*.8,0.);
        vec2 uv=vW.xz*.29, dx=dFdx(vW.xz)*.29,dy=dFdy(vW.xz)*.29; vec3 an=abs(gNw); if(rockW>.3){ uv=(an.x>an.z+nf*.35?vW.zy:vW.xy)*${G.rock}; uv=mix(vW.xz*${G.rock},uv,step(.32,slope)); dx=vec2(length(dFdx(vW)),0.)*${G.rock}; dy=vec2(0.,length(dFdy(vW)))*${G.rock}; }
        float k=texture2D(nTex,vW.xz*.021).g*7.; float ki=floor(k),kf=smoothstep(.3,.7,fract(k)); vec4 of=vec4(sin(vec2(3.,7.)*ki),sin(vec2(3.,7.)*(ki+1.)))*.73; vec2 u0=uv+(kf<.5?of.xy:of.zw); float mk=abs(kf-.5)*2.;
        vec4 h0; vec3 c0; if(mk<.98){ h0=smp(gN,uv,float(a0),dx,dy,of,kf); c0=smp(gC,uv,float(a0),dx,dy,of,kf).rgb; } else { h0=textureGrad(gN,vec3(u0,float(a0)),dx,dy); c0=textureGrad(gC,vec3(u0,float(a0)),dx,dy).rgb; }
        // from further away the blotches of one tile would show as a grid: fade them towards the average
        float am=smoothstep(8.,40.,vLodD)*mix(.7,.96,${G.even}); c0=mix(c0,gMean[a0]*mix(.55+.9*h0.b,1.,${G.even}),a0==3?0.:am); vec2 e=vec2(1.,0.); vec3 c1=c0; vec4 h1=h0;
        if(b1>.02){ h1=smp(gN,uv*.93,float(a1),dx,dy,of.zwxy,kf); c1=smp(gC,uv*.93,float(a1),dx,dy,of.zwxy,kf).rgb; c1=mix(c1,gMean[a1]*mix(.55+.9*h1.b,1.,${G.even}),a1==3?0.:am); float hb=.55; vec2 q=vec2(b0+h0.b*hb,b1+h1.b*hb); float mx=max(q.x,q.y)-mix(.16,.75,smoothstep(5.,38.,vLodD)); q=max(q-mx,0.); e=q/(q.x+q.y); }
        vec3 nc=c0*e.x+c1*e.y; vec3 nh=h0.rgb*e.x+h1.rgb*e.y; float r=1.-fk; col=col*fk+nc*r; dn=dn*fk+(nh.xy*2.-1.)*r; hgt=hgt*fk+nh.b*r;
#define PICK(i) ((a0==i?e.x:0.)+(a1==i?e.y:0.))
        wR=wR*fk+PICK(3)*r; wG=wG*fk+PICK(2)*r; wRd=wRd*fk+PICK(5)*r; wS=wS*fk+PICK(4)*r; wM=wM*fk+PICK(0)*r; wI=wI*fk+PICK(6)*r; }
      vec3 an=abs(gNw);
      // large scale colour life
      ${G.life}
      // moisture: dark band at the waterline, puddles in hollows of mud and tracks
      float shore=1.-smoothstep(.02,.42+.35*n1.r,y+(hgt-.5)*.12); float under=smoothstep(.0,-.12,y); float wetB=max(shore,WET*(.55+.3*n1.g))*(1.-.35*wG); ${G.shore || ''}
      float pudM=(wM*.9+wRd*1.05+wS*.3+.25*(1.-wG)*WET)*smoothstep(.035,.0,slope)*step(-.02,y); gPud=smoothstep(.66,.82,pudM*(.16+cav*.9+n2.r*.70*(.72+WET*.5)+n1.r*.14+(.5-hgt)*.22)+.05*WET)*(1.-under)*${G.pud};
      float damp=clamp(max(wetB,gPud)+wM*.35,0.,1.); col*=mix(vec3(1.),vec3(.50,.47,.43),damp); col=mix(col,vec3(.035,.030,.020),gPud*.55); gRough=mix(mix(.93,.80,wR),mix(.42,.30,hgt),damp*(1.-wG*.5)); gRough=mix(gRough,.05,gPud);
      // the painted outpost ring: soaks into mud, torn up by craters
      { vec4 zp=zonePaint(vW.xz,length(fwidth(vW.xz))*.7,n4,n2,texture2D(nTex,vW.xz*.83)); float zk=zp.a*(1.-.75*sc)*(1.-.45*gPud); col=mix(col,zp.rgb*mix(1.,.72+.5*hgt,1.-far),zk*.94); gRough=mix(gRough,.72,zk*.8); }
      // under water: silt and algae
      col=mix(col,${G.under},under*.8);
      float ns=mix(1.25,.34,far)*(1.-gPud)*(1.-shore*.4); gAO=mix(1.,.55+.45*smoothstep(.0,.55,hgt),1.-far*.6)*(1.-.35*clamp(cav*2.,0.,1.))*(1.-.3*sc);
      if(wR>.5&&slope>.32){ vec3 t=an.x>an.z?vec3(0.,dn.y,dn.x):vec3(dn.x,dn.y,0.); gNd=normalize(gNw+t*ns); } else gNd=normalize(gNw+vec3(dn.x,0.,-dn.y)*ns*(.75));
      ${G.normal} ${G.gloss || ''}
      diffuseColor.rgb=col;`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor=gRough;').replace('#include <normal_fragment_maps>', 'normal=normalize((viewMatrix*vec4(gNd,0.)).xyz);')
      .replace('#include <aomap_fragment>', 'reflectedLight.indirectDiffuse*=gAO; reflectedLight.indirectSpecular*=gAO*gAO; reflectedLight.directDiffuse*=mix(1.,gAO,.35); reflectedLight.directSpecular*=(1.-.93*wU[8].x)*'+(G.spec??1).toFixed(2)+'; /* a storm sky has no sun to mirror */')
      .replace('#include <lights_pars_begin>', '#define SHADOW_NORMAL gNw\n#include <lights_pars_begin>');
  };
  const mesh = new THREE.Mesh(mk(), mat); mesh.name = 'terrain'; mesh.frustumCulled = false; mesh.renderOrder = 500; R.scene.add(mesh);
  // shadow caster: a plain coarse mesh is enough (ridges, banks); only in the far cascades
  const sg = new THREE.PlaneGeometry(HN - 348, HN - 348, (HN - 348) / 8 | 0, (HN - 348) / 8 | 0).rotateX(-Math.PI / 2), sp = sg.attributes.position; for (let i = 0; i < sp.count; i++) sp.setY(i, map.height(sp.getX(i), sp.getZ(i)) - .7); const sm = new THREE.Mesh(sg, new THREE.MeshBasicMaterial({ side: THREE.DoubleSide })); sm.castShadow = true; sm.layers.set(R.layers.shadow[3]); sm.frustumCulled = false; R.scene.add(sm);
  // mirror uses a coarse mesh too
  const mm = new THREE.Mesh(sg.clone(), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1 })); { const p = mm.geometry.attributes.position, c = new Float32Array(p.count * 3); for (let i = 0; i < p.count; i++) { const x = p.getX(i), z = p.getZ(i), h = map.height(x, z); p.setY(i, h); const g = map.mask(0, x, z), f = map.mask(1, x, z), r = smooth(.6, .9, map.slope(x, z)); let a = MAP.far ? MAP.far(map, x, z, h) : [.075, .058, .038]; const mix = (b, t) => { a = a.map((v, q) => v + (b[q] - v) * t); }; if (!MAP.far) { mix([.085, .10, .035], g); mix([.045, .05, .02], f); mix([.15, .145, .13], r); } if (h < .3) mix([.03, .025, .016], .7); c.set(a, i * 3); } mm.geometry.setAttribute('color', new THREE.BufferAttribute(c, 3)); mm.geometry.computeVertexNormals(); } mm.layers.set(R.layers.mirror); mm.frustumCulled = false; R.scene.add(mm);

  // min/max height pyramid for culling
  const LV = HN > 2048 ? 7 : 6, NP = 1 << LV, GP = HN / 32, mn = [], mx = []; for (let l = 0; l <= LV; l++) { const n = NP >> l; mn.push(new Float32Array(n * n)); mx.push(new Float32Array(n * n)); } const pyr = (a0, a1, b0, b1) => { for (let b = b0; b <= b1; b++) for (let a = a0; a <= a1; a++) { let lo = 1e9, hi = -1e9; for (let j = b * 32; j <= Math.min(b * 32 + 32, HN - 1); j++) for (let i = a * 32; i <= Math.min(a * 32 + 32, HN - 1); i++) { const h = H[j * HN + i]; if (h < lo) lo = h; if (h > hi) hi = h; } mn[0][b * NP + a] = lo; mx[0][b * NP + a] = hi; } for (let l = 1; l <= LV; l++) { const n = NP >> l, m = n * 2; for (let b = b0 >> l; b <= b1 >> l; b++) for (let a = a0 >> l; a <= a1 >> l; a++) { let lo = 1e9, hi = -1e9; for (let q = 0; q < 4; q++) { const k = (b * 2 + (q >> 1)) * m + a * 2 + (q & 1); lo = Math.min(lo, mn[l - 1][k]); hi = Math.max(hi, mx[l - 1][k]); } mn[l][b * n + a] = lo; mx[l][b * n + a] = hi; } } }; pyr(0, NP - 1, 0, NP - 1);
  const fr = new THREE.Frustum(), m4 = new THREE.Matrix4(), box = new THREE.Box3(), cam = new THREE.Vector3(); let cnt = 0;
  const range = l => (R.q.trees < .5 ? 46 : R.q.trees < .8 ? 64 : R.q.trees > 2 ? 128 : 104) * (1 << l);
  const near2 = (x0, x1, y0, y1, z0, z1) => { const a = Math.max(x0 - cam.x, 0, cam.x - x1), b = Math.max(y0 - cam.y, 0, cam.y - y1), c = Math.max(z0 - cam.z, 0, cam.z - z1); return a * a + b * b + c * c; };
  function sel(l, a, b) { const n = NP >> l, s = 32 << l, k = b * n + a, x0 = HO + a * s, z0 = HO + b * s, lo = mn[l][k], hi = mx[l][k]; if (hi < -1e8) return true; if (hi < -9 && cam.y > -2) return true; box.min.set(x0, lo - 1, z0); box.max.set(x0 + s, hi + 1, z0 + s); if (!fr.intersectsBox(box)) return true; const d2 = near2(x0, x0 + s, lo, hi, z0, z0 + s); if (l > 0 && d2 < range(l - 1) ** 2) { for (let q = 0; q < 4; q++) sel(l - 1, a * 2 + (q & 1), b * 2 + (q >> 1)); return true; } if (cnt < MAXI) { const o = cnt++ * 4, A = inst.array; A[o] = x0; A[o + 1] = z0; A[o + 2] = 1 << l; A[o + 3] = range(l); } return true; }
  R.groundAt = (x, z) => map.height(x, z);
  const upd = () => { // push changed rects to the GPU
    const t = map.dirty; if (!t.length) return; for (const r of t) {
      const i0 = Math.max(0, r.i0 - 3), i1 = Math.min(HN - 1, r.i1 + 3), j0 = Math.max(0, r.j0 - 3), j1 = Math.min(HN - 1, r.j1 + 3); if (i1 < i0 || j1 < j0) continue; /* outside the map */ fill(i0, i1, j0, j1); pyr(i0 >> 5, i1 >> 5, j0 >> 5, j1 >> 5); const w = i1 - i0 + 1, h = j1 - j0 + 1, ph = ren.properties.get(hTex).__webglTexture, pg = ren.properties.get(gTex).__webglTexture; if (!ph || !pg) continue; const F = new Float32Array(w * h), B = new Uint8Array(w * h * 4); for (let j = 0; j < h; j++) { F.set(H.subarray((j0 + j) * HN + i0, (j0 + j) * HN + i0 + w), j * w); B.set(gd.subarray(((j0 + j) * HN + i0) * 4, ((j0 + j) * HN + i0 + w) * 4), j * w * 4); }
      const st = ren.state; gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4); gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false); st.activeTexture(gl.TEXTURE0); st.bindTexture(gl.TEXTURE_2D, ph); gl.texSubImage2D(gl.TEXTURE_2D, 0, i0, j0, w, h, gl.RED, gl.FLOAT, F); st.bindTexture(gl.TEXTURE_2D, pg); gl.texSubImage2D(gl.TEXTURE_2D, 0, i0, j0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, B); gl.generateMipmap(gl.TEXTURE_2D);
    } t.length = 0; };
  const setFar = q => uni.farD.value.set(...(q.trees < .5 ? [12, 24] : q.trees < .8 ? [22, 40] : q.trees > 2 ? [170, 270] : [95, 160]).map(v => v * (R.view ?? 1))); setFar(R.q); R.onQuality.push(setFar); let prim = false; const old = R.onFrame; R.onFrame = dt => { old?.(dt); const c = R.camera; cam.copy(c.position); uni.lodCam.value.copy(cam); if (R.still && prim && !map.dirty.length) return; m4.multiplyMatrices(c.projectionMatrix, c.matrixWorldInverse); R.wide(fr.setFromProjectionMatrix(m4)); cnt = 0; sel(LV, 0, 0); mesh.geometry.instanceCount = cnt; inst.clearUpdateRanges(); inst.addUpdateRange(0, cnt * 4); inst.needsUpdate = true; if (prim) upd(); prim = true; };
  return { mesh, uniforms: uni, hTex, gTex, mA, mB, nTex, gC, gN, update() {} };
}
