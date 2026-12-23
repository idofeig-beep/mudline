// Ruin City: a harbour town on both banks of a river after months of war. The town plan is city-plan.js, the houses are city-build.js, everything that lies and stands about is city-life.js.
import { rng, noise, fbm, smooth } from './rand.js';
import { FLAGS, BRIDGES, STREETS, RAMPS, HEAPS, CRATERS, water, wallK, streetAt, ground, heapAt, land, inPark, quarter } from './city-plan.js';
import { layoutCity, propsCity } from './city-life.js';
import { streetSolids } from './city-lines.js';

export const CITY = {
  id: 'city', name: 'Ruin City', dir: 'city', hidden: true, text: 'A shattered harbour town. Street fights, tall towers, three bridges and a river for ships.', load: 'Loading the city',
  own: ['ground_c.webp', 'ground_n.webp', 'build_c.webp', 'build_n.webp', 'height.bin', 'map.json', 'mask_a.png', 'mask_b.png', 'models.bin', 'models.json', 'mod_c.webp', 'mod_n.webp'],
  outposts: FLAGS, homes: { 1: ['works', 'estate'], 2: ['works', 'estate', 'park'], 3: ['works', 'estate', 'harbour', 'park'] }, hq: { x: 70, z: -190, hp: 9000 }, shore: ['harbour', 'square', 'towers'], quays: [], piers: [], strict: true, rough: .32, rockAs: 'concrete',
  build: { city: { fh: 3, floors: 1, th: .3, hp: 500, mat: 'plaster', open: [[], [], [], []], w: 10, d: 10 } },
  buildings: map => map.info.plots.map(([x, z, yaw, o]) => ['city', x, z, yaw, o]),
  /** the bake is 2 m apart: kerbs, quay walls and ramps are cut again at 1 m */
  relief(H, B, ma, mb, info) {
    HEAPS.length = CRATERS.length = 0; HEAPS.push(...info.heaps); CRATERS.push(...info.craters); const N = 2048, done = new Uint8Array(N * N), set = (x, z) => { const i = Math.round(x + 1024), j = Math.round(z + 1024); if (i < 1 || j < 1 || i > N - 2 || j > N - 2) return; const k = j * N + i; if (done[k]) return; done[k] = 1; H[k] = ground(i - 1024, j - 1024) + (mb[((j >> 1) * 1024 + (i >> 1)) * 4 + 1] > 8 || mb[(((j + 1) >> 1) * 1024 + ((i + 1) >> 1)) * 4 + 1] > 8 ? heapAt(i - 1024, j - 1024) : 0); };
    for (const s of STREETS) if (s.t !== 'd') for (let q = 1; q < s.c.length; q++) { const a = s.c[q - 1], b = s.c[q], L = Math.hypot(b[0] - a[0], b[1] - a[1]), dx = (b[0] - a[0]) / L, dz = (b[1] - a[1]) / L; for (let u = -1; u < L + 1; u += .7) for (const e of [-1, 1]) for (let v = s.w / 2 - 2.1; v < s.w / 2 + 2.2; v += .7) set(a[0] + dx * u - dz * v * e, a[1] + dz * u + dx * v * e); }
    for (const h of HEAPS) { const R = h.l + 1.5, c = Math.cos(h.yaw), s = Math.sin(h.yaw); for (let u = -R; u <= R; u += .7) for (let v = -h.w - 1.5; v <= h.w + 1.5; v += .7) set(h.x + u * c + v * s, h.z - u * s + v * c); }
    for (let j = 850; j < 1420; j++) for (let i = 420; i < 1740; i++) { const k = j * N + i, h = H[k]; if (h > 3.6 || h < -7.5) { if (!(h < 5 && Math.abs(H[k + 3] - H[k - 3]) + Math.abs(H[k + 3 * N] - H[k - 3 * N]) > 1.4)) continue; } else if (Math.abs(H[k + 2] - H[k - 2]) + Math.abs(H[k + 2 * N] - H[k - 2 * N]) < .8) continue; set(i - 1024, j - 1024); } },
  /** what a boot, a wheel or a bullet finds here */
  surface(map, x, z, h) { if (h < .15) return 'mud'; if (map.mask(4, x, z) > .3) return 'brick'; if (map.mask(2, x, z) > .4 || map.mask(5, x, z) > .5) return 'concrete'; return map.mask(0, x, z) > .45 ? 'grass' : 'dust'; },
  far: (map, x, z, h) => map.mask(2, x, z) > .4 ? [.05, .05, .05] : map.mask(5, x, z) > .5 ? [.16, .155, .145] : map.mask(0, x, z) > .5 ? [.085, .09, .035] : [.15, .135, .115],
  ground: {
    rock: .22, under: 'col*vec3(.50,.55,.44)', pars: 'float cRd,cPav,cCob,cGr,cRub,cDust,cHard;',
    weights: /* glsl */`
      cRd=(ma.g-.5)*12.7; float aw=clamp(fwidth(cRd),.03,.8), dry=step(.05,y); cGr=smoothstep(.34,.62,ma.r+nn*.5+nf*.26); cRub=dry*smoothstep(.16,.5,mb.g*1.1+nn*.22+nf*.16); cCob=smoothstep(.35,.65,mb.r); cPav=smoothstep(.42,.58,mb.b+nf*.05); float rdK=smoothstep(-aw,aw,cRd)*step(.03,ma.b+cCob*.0);
      float edge=1.-smoothstep(.1,2.2,cRd+nn*2.6); cDust=clamp(smoothstep(.56,.86,n1.g*.52+n4.r*.40+n3.g*.2+nf*.22)*.8+edge*rdK*(.25+.5*n4.g),0.,1.);
      float hard=max(rdK,cPav); cHard=hard; for(int i=0;i<8;i++) w[i]=0.;
      w[5]=rdK*(1.-cCob); w[6]=cCob*max(rdK,step(.9,mb.r)); w[1]=cPav*(1.-rdK)*(1.-w[6]); w[2]=cGr*(1.-hard); w[0]=(1.-cGr)*(1.-hard)*.95+hard*cDust*.78; w[1]*=1.-.35*cDust; w[5]*=1.-.35*cDust;
      float br=smoothstep(.42,.58,n3.g*.6+n1.b*.4+nf*.1); w[4]=cRub*br*1.25+(1.-hard)*(1.-cGr)*smoothstep(.62,.8,n1.r+nf*.3)*.6*br; w[3]=cRub*(1.-br)*1.25+rockW*.8+(1.-hard)*(1.-cGr)*smoothstep(.60,.8,n1.b+nf*.3)*.7; float keep=1.-cRub*.9; w[0]*=keep; w[1]*=keep; w[2]*=keep; w[5]*=keep; w[6]*=keep; if(y<.05){ w[3]=1.; w[5]=w[6]=w[1]=w[2]=0.; w[0]=.5; }`,
    life: /* glsl */`
      float nr=1.-far, cb=max(w[6],0.)*(1.-cRub); col*=mix(1.,.66,clamp(cb,0.,1.)); col*=mix(vec3(.90,.92,.96),vec3(1.10,1.05,.98),n3.r)*(.58+.40*n1.g); { float br_=(w[4])/(w[3]+w[4]+.001)*cRub; col=mix(col,vec3(dot(col,vec3(.33)))*vec3(1.12,.95,.84),br_*.62); float ch=smoothstep(.35,.75,texture2D(nTex,vW.xz*.19+vW.y*.11).b)*cRub; col*=1.-.5*ch; } wS=0.; wM*=.25; wG*=.9;
      { vec3 dst=vec3(.215,.192,.160)*(.75+.5*n2.g); col=mix(col,dst,wM*4.*.30*n4.g*cHard); { float so=(1.-cHard)*clamp(wM*4.,0.,1.)*(1.-cRub); vec3 e1=mix(vec3(.125,.098,.070),vec3(.215,.178,.135),smoothstep(.3,.7,n1.b*.6+n4.r*.4)); col=mix(col,col*e1*5.2,so*.92); col*=1.-.35*so*smoothstep(.6,.8,n3.r*.5+n1.r*.5); } if(wG>0.){ vec3 dryc=vec3(dot(col,vec3(.33)))*vec3(1.35,1.12,.62); col=mix(col,dryc,wG*smoothstep(.25,.8,n4.g*.7+n1.r*.5)); col=mix(col,vec3(.16,.13,.095)*(.6+.6*n4.b),wG*smoothstep(.58,.78,n1.b*.6+n4.r*.5)*.8); } }
      if(cRd>-1.5&&ma.b>.02){ // the carriageway: patches, wheel paths, cracks filled with tar, a gutter full of dirt
        float r_=wRd; vec2 g=vW.xz; float pt=texture2D(nTex,g*.0083+.61).b; col*=1.+r_*(.45*smoothstep(.50,.53,pt)-.22*smoothstep(.60,.62,texture2D(nTex,g*.0061+.17).g)); vec4 cr=texture2D(nTex,g*.033+.7); float ck=(1.-smoothstep(.004,.016,abs(cr.r-.5)))*smoothstep(.45,.6,n1.b)*nr; col=mix(col,vec3(.020,.019,.018),r_*ck*.8); col=mix(col,vec3(.030,.027,.024),r_*smoothstep(.66,.86,texture2D(nTex,g*.057+.29).g)*.55);
        float gt=smoothstep(.55,.05,cRd)*step(0.,cRd); col*=1.-.5*gt*(1.-wM*3.); }
      col=mix(col,col*vec3(.62,.60,.58),smoothstep(.0,-.4,cRd)*0.);`,
    normal: '' },
  kit: {
    top: 'c=mix(c,vec3(.200,.182,.154)*(.6+.8*n3.g),clamp(moss*1.15,0.,1.)*.62*(1.-smoothstep(.0,.2,vK.w/255.)));', splash: 'vec3(.105,.094,.080)',
    life: /* glsl */`n2.r=mix(.62,n2.r,.42); if(!mod_&&(L==1||L==9||L==15)){ float lu=dot(c,vec3(.3,.55,.15)); c=mix(vec3(lu)*vec3(1.08,1.,.92),c,L==9?.52:.64)*(L==9?.92:.95); } if(metal>0.||mod_){ float lu=dot(c,vec3(.3,.55,.15)); c=mix(vec3(lu)*vec3(1.04,1.,.95),c,.78); } if(!mod_&&vK.w<20.){ vec3 me2=textureLod(bC,vec3(vTu,vK.x),9.).rgb, a2=textureGrad(bC,vec3(vTu*.273+vec2(.37,.11),vK.x),dx*.273,dy*.273).rgb; c*=mix(vec3(1.),clamp(a2/max(me2,vec3(.02)),.55,1.5),(L==0||L==15)?.6:.45); if(L==0) c=mix(c,me2*vC*(.78+.44*n1.g),.42); if(abs(N0.y)<.4){ vec2 wu=vec2(dot(W.xz,normalize(vec2(-N0.z,N0.x)+1e-4)),W.y); float st=texture2D(nTex,wu*vec2(.31,.026)).r, bl=texture2D(nTex,wu*.037+.3).g; c=mix(c,vec3(.085,.074,.058)*(.7+.6*n1.b),smoothstep(.56,.80,texture2D(nTex,wu*.17+.6).b*.62+st*.42)*.42); c*=mix(1.,.62,smoothstep(.50,.78,st)*.75); c=mix(c,c*vec3(.74,.70,.64),smoothstep(.45,.75,bl)*.7); } }`,
    light: /* glsl */`if(!mod_&&vK.w>118.&&vK.w<150.&&wU[8].y>.02){ float on=vC.r>1.5?1.6:step(fract(sin(dot(floor(W*vec3(.34,.30,.34)+.5),vec3(12.99,78.23,37.72)))*43758.55),.20)*.55; totalEmissiveRadiance+=vC*vec3(1.,.52,.20)*on*wU[8].y; }` },
  flora: { den: 'fo=0.; den=smoothstep(.42,.75,ma.r+(n.r-.5)*.45)*(1.-low)*(1.-smoothstep(.45,.75,sl))*(1.-smoothstep(.08,.35,gd.b))*(1.-step(.38,ma.g)); foresty=0.;', tint: 'mix(vec3(.50,.52,.36),vec3(.74,.60,.36),clamp(texture2D(nTex,w*.0071).g*.9+(r2-.5)*.6,0.,1.))', tree: (x, z, k, r) => { const u = r(), l = .62 + .4 * r(), c = u < .3 ? [1.05, .82, .42] : u < .55 ? [.86, .78, .46] : [.66, .74, .48]; return c.map(v => v * l); } },
  smoke: { dust: [.40, .375, .34], mud: [.27, .25, .225] }, dust: { mud: [.34, .315, .28], dust: [.42, .385, .335], sand: [.42, .385, .335], grass: [.24, .215, .165], concrete: [.47, .455, .43], brick: [.42, .33, .27], rock: [.42, .40, .37] },
  props: propsCity, layout: layoutCity, rockModels: [['heap0', 'bricks'], ['heap1', 'heap1'], ['heap2', 'heap0'], ['heap3', 'tiles']],
  solids: world => streetSolids(world),
  async visuals(o) { const [{ createStreets }, { createAir }] = await Promise.all([import('./city-street.js'), import('./city-air.js')]), st = await createStreets(o), air = createAir(o); o.world.vis.streets = st; o.world.vis.air = air; o.world.collapsed = b => air.collapse(b); o.world.vis.extra = { update: (dt, cam) => air.update(dt, cam), reset() { st.reset(); air.reset(); o.map.craters.push(...o.map.old || []); } }; },
  blast(world, x, y, z, radius, power) { if (power >= 2) world.later(.01, () => world.vis.streets?.crater(x, z, 1.5 + radius * .5)); world.vis.air?.blast(x, y, z, radius, power); },
};
