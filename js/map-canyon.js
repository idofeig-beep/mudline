// Desert Canyon: red sandstone walls around a flooded river, dunes, hoodoos, a stepped mine, a fort on a mesa, an airfield on a dry lake.
// The land is baked by tools/build/gen_canyon.py; what moves or has its own shape is in canyon-land.js.
import { rng, noise, fbm, smooth } from './rand.js';
const PI = Math.PI;
/** layers of rock: colour bands that follow the height, tilted a little, with thin dark seams. Returns how much brighter or redder than plain rock */
export const STRATA = /* glsl */`
float sh1(float x){ return fract(sin(x*127.1)*43758.5453); }
vec3 strata(vec3 p,float tilt,float wob){ float y=p.y+tilt*5.5+wob*1.5; float i=floor(y*.30),f=fract(y*.30), a=mix(sh1(i),sh1(i+1.),smoothstep(.30,.62,f)), j=floor(y*1.15), b=mix(sh1(j+40.),sh1(j+41.),smoothstep(.35,.65,fract(y*1.15)));
  vec3 c=mix(vec3(.72,.60,.52),vec3(1.22,1.12,.98),smoothstep(.15,.75,a)); c=mix(c,vec3(1.58,1.68,1.62),smoothstep(.80,.93,a)*.8); c=mix(c,vec3(1.35,1.10,1.0)*.86,smoothstep(.0,.16,.16-a)*5.); c*=.84+.32*b; return c*(1.-.42*smoothstep(.90,.985,sin(y*2.3+wob*2.)*.5+.5)*smoothstep(.35,.7,b)); }`;
const POLE = (B, L, x, y, z, yaw, l) => { const c = Math.cos(yaw), s = Math.sin(yaw), at = (u, h) => [x + u * c, y + h, z - u * s]; B.tint = [.95, .82, .68]; B.tube([x, y - .8, z], [x, y + 8.2, z], .15, .10, L.grey, l ? 5 : 9); B.beam(at(-1.05, 7.5), at(1.05, 7.5), .11, .13, L.grey); if (!l) { B.beam(at(-.6, 7.42), at(0, 6.7), .05, .05, L.grey); B.beam(at(.6, 7.42), at(0, 6.7), .05, .05, L.grey); B.tint = [.42, .5, .47]; for (const u of [-.95, .95, -.35]) B.tube(at(u, 7.57), at(u, 7.74), .05, .035, L.container, 6); } };

export const CANYON = {
  id: 'canyon', name: 'Desert Canyon', dir: 'canyon', load: 'Loading the canyon', text: 'Red rock walls, dunes and a flooded river. Narrow passes and long views.',
  own: ['height.bin', 'map.json', 'mask_a.png', 'mask_b.png', 'ground_c.webp', 'ground_n.webp', 'build_c.webp', 'build_n.webp', 'models.bin', 'models.json', 'mod_c.webp', 'mod_n.webp', 'palm.bin', 'palm.json', 'palm.webp'],
  outposts: [['oasis', 'Palm Oasis', -470, 140, 28], ['arch', 'Red Arch', -150, 330, 26], ['airfield', 'Dry Lake Airfield', 385, -470, 30], ['fort', 'Old Fort', -290, -150, 22], ['dock', 'Lake Dock', 500, 60, 28], ['mine', 'Copper Mine', -640, -430, 26]],
  homes: { 1: ['oasis', 'airfield'], 2: ['oasis', 'airfield', 'dock'], 3: ['oasis', 'airfield', 'dock', 'mine'] }, hq: { x: 430, z: -520, hp: 9000 }, shore: ['dock', 'fort'],
  start: [-440, 92, 70],
  quays: [{ x0: 478, x1: 519, z0: 124, z1: 228, y: 2.2, wall: 'x0' }], piers: [],
  heat: .0011, dustK: 1.7,
  /** a shell that lands near a wall brings stones down: a few big ones, then a skirt of dust that slides after them */
  blast(world, x, y, z, radius, power) { if (power < 2 || !world.fx) return; const m = world.map, n = Math.min(4, 1 + power / 4 | 0); let done = 0; for (let k = 0; k < 14 && done < n; k++) { const a = Math.random() * 6.28, d = Math.random() * (radius * .8 + 4), px = x + Math.cos(a) * d, pz = z + Math.sin(a) * d; if (m.slope(px, pz) < 1.1) continue; const N = m.normal(px, pz, {}, 2), h = m.height(px, pz); let tx = px, tz = pz, th = h; for (let q = 0; q < 6; q++) { const X = tx - N.x * 1.6, Z = tz - N.z * 1.6, H = m.height(X, Z); if (H < th + .4) break; tx = X; tz = Z; th = H; } if (Math.abs(h - y) > radius + 14) continue; done++;
    for (let q = 0; q < 5; q++) world.later(q * .22 + Math.random() * .1, () => { const f = q / 5, X = tx + (px - tx) * f + N.x * (.6 + q * .8), Z = tz + (pz - tz) * f + N.z * (.6 + q * .8), H = Math.max(m.height(X, Z), 0) + .4; world.fx.dust({ x: X, y: H, z: Z }, { x: N.x * 3, y: -.5, z: N.z * 3 }, 1.5 + power * .06, 'rock'); if (q < 3) world.fx.debris({ x: X, y: H + .4, z: Z }, 5, 1.5 + Math.min(1.6, power * .1), { x: N.x * 4, y: 1, z: N.z * 4 }, 'stone'); }); } },
  rough: .55, rockAs: 'rock', relief(H, B) { // the bake is final; only the deep part of the lake goes further down
    for (let k = 0; k < H.length; k++) { const h = H[k]; if (h < -6) H[k] = Math.max(-34, h * 1.25 + 1.5); } },
  surface(map, x, z, h) { if (map.mask(2, x, z) > .9) return 'concrete'; const s = map.slope(x, z); if (s > .8) return 'rock'; if (map.mask(0, x, z) > .5) return 'grass'; if (map.mask(5, x, z) > .5) return 'stone'; return 'sand'; },
  far(map, x, z, h) { const s = map.slope(x, z), g = map.mask(0, x, z), y = h + 5 * noise(x * .004, z * .004); const b = .75 + .5 * (noise(y * .3, 3) * .5 + .5); return h < .2 ? [.10, .075, .05] : s > .8 ? [.30 * b, .135 * b, .075 * b] : g > .5 ? [.10, .12, .045] : [.40, .25, .145]; },

  // ------------------------------------------------------------------ the look of the ground. layers: 0 stony dirt, 1 cracked mud, 2 grass, 3 cliff, 4 sand, 5 asphalt, 6 pebbles, 7 burned
  ground: { spec: .3, rock: .095, under: 'col*vec3(.80,.86,.74)', pars: STRATA + /* glsl */`
      float duneN(vec2 p,float t){ return sin(p.x*t+sin(p.y*t*.23)*1.7+sin(p.x*t*.11+p.y*t*.17)*2.1); }`,
    weights: /* glsl */`
      float rd=smoothstep(.12,.62,ma.b+nf*.22+nn*.12), pav=smoothstep(.83,.95,ma.b+nf*.05), gr=smoothstep(.15,.62,ma.r+nn*.5+nf*.3), play=smoothstep(.28,.72,ma.g+nn*.3+nf*.2), pe=smoothstep(.30,.75,mb.b+nf*.45+nn*.25)*(1.-pav), sa=smoothstep(.26,.72,mb.r+nn*.45+nf*.22);
      // drifts of sand lie on everything: asphalt, dry mud, ledges of the walls
      float drift=smoothstep(.50,.78,n4.r*.62+n2.b*.42+(mb.r-.4)*.35);
      w[4]=sa*1.05; w[0]=(1.-sa)*1.05; w[1]=play*1.15; w[0]*=1.-play; w[4]*=1.-play*.9; w[2]=gr*1.1; w[0]*=1.-gr*.9; w[4]*=1.-gr*.9; w[1]*=1.-gr; w[6]=pe*1.05*(.55+.9*n1.g); w[0]*=1.-pe*.7; w[4]*=1.-pe*.7; w[5]=0.; w[7]=0.;
      float dirt=rd*(1.-pav); for(int i=0;i<7;i++) w[i]*=1.-rd*.94; w[4]+=dirt*.75; w[0]+=dirt*.55*(1.-n4.g); w[5]=pav*(1.05-.95*drift); w[4]+=pav*drift*1.0;
      rockW=smoothstep(.215,.36,slope+nn*.08+nf*.05); float ledge=smoothstep(.14,.05,slope)*step(9.,y); w[4]+=ledge*.35*drift; w[3]=0.; float keep=1.-rockW; for(int i=0;i<8;i++) w[i]*=keep; w[3]=rockW*1.25;`,
    life: /* glsl */`
      col*=mix(vec3(.93,.94,.95),vec3(1.08,1.04,1.0),n3.r)*(.84+.32*n1.g);
      vec2 rq=an.x>an.z?vW.zy:vW.xy; float rfar=smoothstep(14.,70.,vLodD), wob=n1.b-.5;
      if(wR>.02){ vec2 bq=rq*vec2(.021,.026)+vec2(.3,.1); vec3 bl=vec3(dot(vW,an.x>an.z?vec3(0.,0.,1.):vec3(1.,0.,0.))); vec2 bx=vec2(length(dFdx(vW)),0.)*.024,by=vec2(0.,length(dFdy(vW)))*.024; vec3 big=textureGrad(gC,vec3(bq,3.),bx,by).rgb/max(gMean[3],vec3(.02)); vec3 bn=textureGrad(gN,vec3(bq,3.),bx,by).rgb; vec2 b2=rq*vec2(.0063,.0078)+vec2(.7,.4); vec3 huge=textureLod(gC,vec3(b2,3.),2.).rgb/max(gMean[3],vec3(.02));
        vec3 rc=mix(col,gMean[3]*clamp(big,.30,2.1),rfar)*mix(vec3(1.),clamp(big,.45,1.6),.55*(1.-rfar))*mix(vec3(1.),clamp(huge,.55,1.5),.55); rc*=strata(vW,n3.r+.5*n3.g,wob+(big.r-1.)*.5);
        // desert varnish: dark streaks run down below every edge; pale dust where the wall leans back
        float st=texture2D(nTex,vec2(rq.x*.085,vW.y*.0065+.2)).r*.6+texture2D(nTex,vec2(rq.x*.31,vW.y*.02)).b*.4; rc*=1.-.50*smoothstep(.50,.72,st)*smoothstep(.5,.85,slope)*(.5+.5*n1.r); rc=mix(rc,vec3(.42,.235,.135)*(.75+.5*n4.r),smoothstep(.56,.30,slope)*.62);
        col=mix(col,rc,clamp(wR*1.4,0.,1.)); hgt=mix(hgt,bn.b,rfar*wR); dn=mix(dn,(bn.xy*2.-1.)*1.5+dn*.35,wR*mix(.35,1.,rfar)); }
      // sand: warm, with darker heavy grains in the troughs of the ripples
      col=mix(col,col*vec3(1.05,.95,.86),wS*.7); { vec4 n5=texture2D(nTex,vW.xz*.0071+.4); col*=mix(1.,.80+.42*n5.r,(1.-wR)*.75); col=mix(col,col*vec3(.86,.80,.74),smoothstep(.55,.8,n5.g)*(1.-wR)*.55); }
      col=mix(col,vec3(dot(col,vec3(.33)))*vec3(1.10,1.05,.60),wG*.6)*mix(1.,.72,wG);
      // the runway: worn white paint on the dry lake, black rubber where wheels touch down
      if(abs(vW.z+470.)<26.&&vW.x>98.&&vW.x<654.){ vec2 r=vec2(vW.x-376.,vW.z+470.); float px=length(fwidth(vW.xz))*.8+.03, wn=smoothstep(.22,.55,n2.r*.6+n4.b*.5), ps=0.; ps=max(ps,(1.-smoothstep(.45-px,.45+px,abs(r.y)))*step(fract(r.x/38.),.55)*step(abs(r.x),225.)); ps=max(ps,(1.-smoothstep(.42-px,.42+px,abs(abs(r.y)-19.)))*step(abs(r.x),262.)); float tx=abs(abs(r.x)-246.); ps=max(ps,(1.-smoothstep(13.-px,13.+px,tx))*(1.-smoothstep(.95-px,.95+px,abs(mod(abs(r.y),3.6)-1.8)))*step(abs(r.y),17.)); ps=max(ps,(1.-smoothstep(10.-px,10.+px,abs(abs(r.x)-175.)))*(1.-smoothstep(1.5-px,1.5+px,abs(abs(r.y)-6.5))));
        float on=1.-smoothstep(23.,25.5,abs(r.y)+nf*3.); col=mix(col,col*vec3(.80,.78,.77),on*.6); col*=1.-.42*on*smoothstep(95.,40.,abs(abs(r.x)-185.))*smoothstep(8.,2.,abs(abs(r.y)-3.2))*(.4+.8*texture2D(nTex,vec2(r.x*.004,r.y*.31)).r); col=mix(col,vec3(.62,.58,.51)*(.75+.4*n4.g),ps*wn*.82); }
      // wheel ruts on the dirt roads
      col*=1.-.20*dirt*smoothstep(.45,.62,texture2D(nTex,vW.xz*.043+.7).g);`,
    normal: /* glsl */`
      { float sk=wS*(1.-smoothstep(.22,.34,slope))*(1.-rd*.8); float n9=1.-smoothstep(9.,34.,vLodD), n8=1.-smoothstep(18.,70.,vLodD); if(sk>.03&&n8>0.){ vec2 d=normalize(vec2(.86,.5)+gNw.xz*.9); vec2 p=vec2(dot(vW.xz,d),dot(vW.xz,vec2(-d.y,d.x))); p+=(n4.rg-.5)*3.+(n2.rb-.5)*.5; float a=p.x*26.+sin(p.y*2.1)*.8+sin(p.y*.7+p.x*.9)*1.6, m=.35+.9*n4.b; float e=cos(a)*.5+cos(a*2.+.8)*.18; gNd=normalize(gNd-vec3(d.x,0.,d.y)*e*.46*n9*sk*m); col*=1.-(.13*sin(a+.6)*n9+.04)*sk*m; float a2=p.x*3.1+sin(p.y*.35)*1.5; gNd=normalize(gNd-vec3(d.x,0.,d.y)*cos(a2)*.09*n8*sk); } }` },
  kit: { spec: .55, pars: STRATA, splash: 'vec3(.40,.235,.14)', top: /* glsl */`{ float ds=smoothstep(.55,.97,kN.y)*smoothstep(.38,.66,n1.r*.5+n3.b*.3+n2.g*.3)*(nat?.75:.82); c=mix(c,vec3(.44,.27,.165)*(.72+.6*n3.g),ds); }`,
    life: /* glsl */`if((!mod_&&L==13)||(mod_&&L<10)){ c*=mix(vec3(1.),strata(W,texture2D(nTex,W.xz*.0031).r+.5*texture2D(nTex,W.xz*.0031).g,n1.b-.5),mod_?.45:1.); if(mod_){ float lm=dot(c,vec3(.3,.55,.15)); c=mix(c,lm*vec3(1.62,.90,.56),.62); } }` },
  flora: { den: 'den=max(gr,.0)*(1.-low)*(1.-rd)*(1.-smoothstep(.45,.75,sl))*(1.-smoothstep(.08,.35,gd.b)); float scr=smoothstep(.60,.74,n.g*.55+n2.r*.5)*(1.-low)*(1.-rd)*(1.-smoothstep(.22,.42,sl))*(1.-smoothstep(.05,.3,gd.b))*(1.-ma.g)*(1.-smoothstep(.5,.85,mb.r)); den=max(den,scr*.10); foresty=0.;',
    tint: 'mix(mix(vec3(1.25,.98,.62),vec3(1.05,.90,.60),r2)*1.15,mix(vec3(.74,.86,.60),vec3(1.05,.95,.62),clamp(texture2D(nTex,w*.0031).g*.8+(r2-.5)*.5,0.,1.)),smoothstep(.2,.7,ma.r))',
    tree(x, z, k, r, map) { const l = .7 + .45 * r(), g = map.mask(0, x, z) > .35; return (k === undefined ? (g ? [.74, .74, .48] : [[1.02, .92, .66], [.86, .86, .66], [1.16, .92, .58]][r() * 3 | 0]) : r() < .3 ? [1.15, .92, .42] : [.80, .80, .46]).map(v => v * l); } },
  water: { clear: 'clr=mix(clr,1.,.82);', sig: 'vec3(.30,.060,.055)', shallow: 'vec3(.022,.105,.092)', deep: 'vec3(.004,.032,.040)' },
  smoke: { dust: [.46, .30, .19], mud: [.30, .19, .12], sand: [.50, .335, .215] },
  dust: { sand: [.50, .335, .215], mud: [.46, .30, .19], rock: [.46, .28, .19], stone: [.44, .32, .23], concrete: [.48, .37, .28], plaster: [.52, .37, .25], brick: [.46, .30, .20], grass: [.34, .27, .16], dirt: [.46, .30, .19] },
  looks: {
    golden: { sun: [8.2, 4.7, 2.2], haze: 1 / 3600, hazeH: 260, mist: 1 / 2600, mistH: 9, near: [.98, .60, .34], away: [.56, .47, .44], wet: 0, grade: { lift: [.006, .005, .008], gain: [1.05, 1, .93], sat: 1.05, con: 1.06 } },
    day: { sun: [11.2, 10.0, 8.2], haze: 1 / 6000, hazeH: 420, mist: 1 / 5200, mistH: 12, near: [1.12, 1.04, .96], away: [.76, .86, 1.0], wet: 0, grade: { lift: [.004, .003, .004], gain: [1.02, 1, .965], sat: 1.04, con: 1.07 } },
    // here the storm is a wall of sand
    storm: { sun: [2.1, 1.12, .52], env: 1.05, sky: .95, haze: 1 / 210, hazeH: 420, mist: 1 / 150, mistH: 11, exp: 1.05, near: [.86, .47, .235], away: [.60, .335, .175], wet: 0, wind: 1.9, rain: 0, sand: 1, grade: { lift: [.012, .006, .002], gain: [1.05, .98, .88], sat: 1.0, con: 1.02 } },
    night: { haze: 1 / 4200, mist: 1 / 1600, mistH: 8, wet: 0, near: [.046, .052, .068], away: [.022, .028, .040] } },
  ambience(m, i) { const q = i.low * i.land; m.amb_swamp = 0; m.amb_frogs = i.night ? m.amb_frogs * .35 * i.wet : 0; m.amb_birds = i.night || i.storm ? 0 : q * .16 * Math.max(i.wet, .25); m.amb_rain = 0; m.amb_wind = i.storm ? .42 : .15; },

  // ------------------------------------------------------------------ what was built here
  build: (() => { const W = (...c) => c.map(x => [x, .85, 1.15, 2.0]), D = c => [[c, 1.1, 0, 2.05]], O = (c, w, h) => [[c, w, 0, h]]; return {
    adobe: { clay: 1, w: 8.5, d: 7, fh: 3, floors: 1, th: .46, roof: 'flat', hp: 380, mat: 'plaster', open: [[[...W(-2.6, 2.7), ...D(.2)]], [W(-1.2)], [W(-2.4, 2.2)], [W(.8)]] },
    adobe2: { clay: 1, w: 9.5, d: 8, fh: 2.9, floors: 2, th: .48, roof: 'flat', hp: 560, mat: 'plaster', open: [[[...W(-3.2, 3), ...D(-.4)], W(-3, 0, 3)], [W(-1.6), W(1.8)], [W(-2.6, 2.6), W(0)], [W(1.4), W(-1.6, 1.6)]] },
    adobes: { clay: 1, w: 5.4, d: 5, fh: 2.7, floors: 1, th: .42, roof: 'flat', hp: 260, mat: 'plaster', open: [[D(.9)], [W(0)], [W(0)], [[]]] },
    ruina: { w: 8.5, d: 7, fh: 3, floors: 1, th: .46, roof: 'none', ruin: 1, hp: 320, mat: 'plaster', open: [[[...W(-2.6, 2.7), ...D(.2)]], [W(-1.2)], [W(-2.4, 2.2)], [W(.8)]] },
    keep: { w: 12, d: 10, fh: 3.6, floors: 2, th: .9, roof: 'flat', hp: 1500, mat: 'stone', open: [[[...W(-4, 4), ...O(0, 1.8, 2.6)], W(-4, -1.4, 1.4, 4)], [W(-2.5, 2.5), W(-2.5, 2.5)], [W(-3, 3), W(-3, 0, 3)], [W(0), W(-2.5, 2.5)]] },
    turret: { w: 5.6, d: 5.6, fh: 3.2, floors: 2, th: .8, roof: 'flat', hp: 900, mat: 'stone', open: [[D(0), W(0)], [W(0), W(0)], [W(0), W(0)], [W(0), W(0)]] },
    hangar: { w: 24, d: 26, fh: 7.6, floors: 1, th: .26, roof: 'gable', rh: 3.2, hp: 1100, mat: 'metal', open: [[[[0, 17, 0, 6.4]]], [[[-8, 1.6, 3, 4.6], [0, 1.6, 3, 4.6], [8, 1.6, 3, 4.6]]], [[[-7, 1.2, 0, 2.3], [4, 1.8, 3, 4.6]]], [[[-8, 1.6, 3, 4.6], [0, 1.6, 3, 4.6], [8, 1.6, 3, 4.6]]]] } }; })(),
  buildings: [
    // the village at the oasis: narrow lanes between mud-brick houses
    ['adobe2', -500, 128, .12], ['adobe', -512, 142, 1.62], ['adobe', -447, 116, 3.0], ['adobe2', -434, 134, -1.5], ['adobes', -450, 160, 2.4], ['adobe', -432, 152, -1.1], ['ruina', -505, 160, 1.9], ['adobes', -489, 112, .1], ['adobe', -528, 124, 1.4], ['adobes', -524, 108, .3], ['ruina', -426, 112, 2.9], ['adobe', -414, 144, -1.7], ['adobes', -456, 176, 2.9],
    // the fort on its rock
    ['keep', -291, -170, .05], ['turret', -318, -166, .6], ['turret', -264, -164, -.6], ['turret', -311, -128, 2.4], ['turret', -267, -129, -2.5], ['ruina', -311, -148, 1.57],
    // airfield
    ['hangar', 300, -524, 0], ['hangar', 336, -526, .02], ['office', 430, -520, 0], ['tower', 408, -512, 0], ['warehouse', 476, -528, PI / 2 + .02], ['cabin', 452, -506, .1], ['bunker', 344, -436 + 6, PI], ['tower', 230, -506, .2],
    // the dock
    ['warehouse', 542, 84, PI / 2], ['office', 462, 84, .3], ['cabin', 530, 52, -.9], ['ruin', 480, 14, .5], ['tower', 536, 116, .1], ['adobe', 466, 52, 1.2],
    // the arch, the mine, road houses
    ['ruina', -170, 352, .7], ['adobe', -186, 334, 1.3], ['ruina', -128, 312, 2.4], ['adobes', -164, 306, -2.6], ['warehouse', -630, -459, .5], ['office', -672, -446, 1.1], ['cabin', -612, -418, -1.3], ['bunker', -652, -402, 2.9], ['adobe', 172, 634, 2.9], ['ruina', 150, 662, .4], ['adobe', 42, -118, 1.0], ['ruina', 584, -196, -1.4], ['adobes', -384, 168, .4]],

  props({ PROPDEF: D, DRAW, L, place, map, THREE, pillow }) {
    const M = (name, s = 1, o = {}) => (B, p, l) => { B.tint = o.t || [.95, .95, .95]; const k = (p.s || 1) * s; B.model(name, l, place(p.x, p.y - (o.sink || 0) * k, p.z, p.yaw + (o.yaw || 0), k, o.tx || 0, o.tz || 0)); };
    const cyl = (r, h, c = 0) => [[0, 0, r, 0, -.3, h, c]];
    Object.assign(D, { saguaro: { hp: 7, soft: true, fall: 5, kind: 'tree', solids: cyl(.26, 4.4) }, prickly: { hp: 3, soft: true, kind: 'tree', solids: cyl(.55, 1.1) }, barrelc: { hp: 6, soft: true, solids: cyl(.9, .55) }, quiver: { hp: 9, fall: 4.5, kind: 'tree', solids: cyl(.3, 4) }, deadq: { hp: 4, soft: true, fall: 3, kind: 'tree', solids: cyl(.2, 3) },
      pole: { hp: 9, soft: true, fall: 8, kind: 'tree', solids: cyl(.16, 8) }, dc3: { hp: 900, solids: [[0, 0, 1.6, 9.5, -.5, 3.2]] }, digger: { hp: 700, solids: [[0, 2.0, 1.7, 2.6, -.4, 3.2]] }, loader: { hp: 700, solids: [[0, 0, 1.7, 3, -.4, 2.8]] }, watertank: { hp: 160, solids: cyl(2.6, 14, 1.5) }, minecart: { hp: 40, solids: [[0, 0, 1.05, .55, -.2, 1.1]] }, silos: { hp: 420, solids: [[0, 0, 7.6, 3.2, -.5, 9]] }, conveyor: { hp: 180, solids: [[-6, 0, 1.6, 1.4, -.5, 2.4], [5, 0, 1.6, 1.4, -.5, 2.6]] },
      tent: { hp: 16, soft: true, solids: [[0, 0, 4.4, 3.1, -.2, 2.1]] }, tricera: { hp: 60, solids: cyl(1.6, 2.4) }, gasst: { hp: 500, solids: [[1.6, -1.2, 3.8, 2.6, -.5, 3.4]] }, rampart: { hp: 420, solids: [[0, 0, 2.05, .62, -.8, 3.7]] }, gen: { hp: 30, boom: 3, solids: [[0, 0, .56, .4, -.1, .8]] }, propane: { hp: 6, soft: true, boom: 5, solids: cyl(.28, .9) }, well: { hp: 60, solids: cyl(1.05, .9) }, jerry: { hp: 5, soft: true, solids: [[0, 0, .2, .12, -.1, .5]] } });
    Object.assign(DRAW, { saguaro: M('cactus1', 1, { t: [.80, .90, .72], sink: .03 }), prickly: M('cactus2', 1, { t: [.72, .82, .62], sink: .05 }), barrelc: M('barrelcactus', 1, { t: [.9, .95, .8] }), quiver: M('quiver1', 1, { t: [1, .98, .86], sink: .02 }), deadq: M('quiver2', 1, { t: [1.05, .95, .82], sink: .02 }),
      dc3: M('dc3', 1, { t: [.98, .95, .9], sink: .012, yaw: PI / 2 }), digger: M('digger', 9, { t: [.92, .84, .74], yaw: PI / 2 }), loader: M('loader', 7.4, { t: [.92, .84, .74], yaw: PI / 2, sink: .02 }), watertank: M('watertank', 1, { t: [.95, .9, .84] }), minecart: M('minecart', 1, { t: [.95, .85, .76], sink: .03 }), silos: M('silos', 16, { t: [.98, .92, .84] }), conveyor: M('conveyor', 17, { t: [.95, .88, .78] }), tent: M('tent', 9, { t: [1.25, 1.02, .76] }), tricera: M('tricera', 4.2, { t: [1.0, .84, .66], sink: .14, tz: .28, tx: -.12 }), gasst: M('gasstation', 26, { t: [1, .95, .88], sink: .008 }), gen: M('generator'), propane: M('propane', 1, { t: [.9, .85, .8] }),
      pole: (B, p, l) => POLE(B, L, p.x, p.y, p.z, p.yaw, l), jerry: (B, p) => { B.tint = [.5, .55, .4]; B.box(p.x, p.y + .23, p.z, .17, .23, .08, p.yaw, L.container, {}); },
      well: (B, p, l, r) => { for (let j = 0; j < 4; j++) for (let i = 0; i < 12; i++) { const a = (i + (j % 2) * .5) / 12 * 2 * PI, t = .8 + r() * .4; B.tint = [.95 * t, .92 * t, .85 * t]; B.box(p.x + Math.sin(a) * .95, p.y + .08 + j * .23, p.z + Math.cos(a) * .95, .25, .115, .17, a, L.stone, { uv: [r() * 5, r() * 5] }); } B.tint = [.05, .05, .05]; B.quad([p.x - .8, p.y + .3, p.z + .8], [p.x + .8, p.y + .3, p.z + .8], [p.x + .8, p.y + .3, p.z - .8], [p.x - .8, p.y + .3, p.z - .8], L.concrete); if (!l) { B.tint = [.8, .68, .52]; for (const s of [-1, 1]) B.beam([p.x + s * 1.0, p.y, p.z], [p.x + s * .95, p.y + 2.1, p.z], .13, .13, L.grey); B.beam([p.x - 1.2, p.y + 2.05, p.z], [p.x + 1.2, p.y + 2.05, p.z], .12, .12, L.grey); B.beam([p.x, p.y + 2, p.z], [p.x, p.y + .7, p.z], .02, .02, L.sack); } },
      rampart: (B, p, l, r) => { // a length of fort wall: big sandstone blocks, a walk behind the battlements, here and there a breach
        const c = Math.cos(p.yaw), s = Math.sin(p.yaw), at = (u, y, v) => [p.x + u * c + v * s, y, p.z - u * s + v * c], g = Math.min(map.height(...[at(-2, 0, 0)].map(q => q[0]), at(-2, 0, 0)[2]), map.height(at(2, 0, 0)[0], at(2, 0, 0)[2]), p.y) - .8; const box = (u, y, v, hu, hy, hv, t, lay = L.stone, o = {}) => { const q = at(u, y, v); B.tint = [1.04 * t, 1.0 * t, .93 * t]; B.box(q[0], q[1], q[2], hu, hy, hv, p.yaw, lay, { uv: [p.id * 1.7 + u, y], ...o }); };
        const h = p.h ?? 3.2, y1 = p.y + h; box(0, (g + y1) / 2, 0, 2.04, (y1 - g) / 2, .6, .95); if (l) return; box(0, y1 + .07, .1, 2.06, .09, .74, .86); if (!p.h) for (const u of [-1.5, -.1, 1.3]) if (r() < .86) box(u, y1 + .14 + .3, .46, .42, .3 + (r() - .5) * .1, .2, .9 + r() * .2, L.stone, { tz: (r() - .5) * .05 }); box(0, p.y + .3, .62, 2.05, .55, .16, .84); } });
  },

  // ------------------------------------------------------------------ where everything stands
  layout({ map, r, R, pick, P, line, ring, put, clear, free, roadNear, T, trees, bushes, rocks, logs, stumps, extra }) {
    const scat = extra.scat = [], H = (x, z) => map.height(x, z), flat = (x, z, m = .35) => map.slope(x, z) < m, nest = (x, z, a, w = 1.5, rad = 2.3) => ring('sandbag', x, z, rad, a - w, a + w, 1.35, .04);
    // --- oasis
    P('well', -459, 127, .3, { q: 2 }); for (const [x, z] of [[-478, 131], [-441, 142], [-460, 150], [-492, 146], [-518, 134]]) for (let i = 0; i < 4; i++) P(pick(['crate', 'barrel', 'jerry', 'crate']), x + R(-1.5, 1.5), z + R(-1.5, 1.5), R(0, 6), { q: .6, c: r() * 2 | 0 });
    line('stonewall', -540, 100, -536, 136, 2, .12, .1); line('stonewall', -534, 150, -516, 172, 2, .2, .1); line('stonewall', -424, 164, -440, 182, 2, .2, .1); line('stonewall', -402, 114, -400, 142, 2, .2, .1); nest(-486, 84, 3); nest(-452, 86, 3.3); nest(-420, 100, 1.9); nest(-540, 90, -2.2); P('tent', -470, 186 - 22, .2, { q: 5 }); P('gen', -462, 131, .5, { q: 1 }); P('wreck', -396, 98, 1.2, { q: 4 });
    // --- fort: walls between the towers, a gate to the south-east
    const wall = (x0, z0, x1, z1, gap = []) => { const L = Math.hypot(x1 - x0, z1 - z0), n = Math.max(1, Math.round(L / 4)), yaw = Math.atan2(-(z1 - z0), x1 - x0); for (let i = 0; i < n; i++) { const t = (i + .5) / n; if (gap.includes(i)) continue; const x = x0 + (x1 - x0) * t, z = z0 + (z1 - z0) * t; P('rampart', x, z, yaw + (((x + 290) * Math.sin(yaw) + (z + 149) * Math.cos(yaw)) < 0 ? PI : 0), { q: 2.4, ...(r() < .14 ? { h: 1.5 } : {}) }); } };
    wall(-314, -169, -268, -167); wall(-319, -162, -313, -132); wall(-263, -160, -266, -133); wall(-307, -127, -271, -127, [4, 5]);
    nest(-296, -132, .2); nest(-278, -140, .9); for (const [x, z] of [[-306, -138], [-276, -152], [-300, -158]]) for (let i = 0; i < 5; i++) P(i < 3 ? 'crate' : 'barrel', x + R(-1.6, 1.6), z + R(-1.6, 1.6), R(0, 6), { q: .6, c: r() * 2 | 0 }); P('mast', -276, -142, .4, { q: 3 }); P('wreck', -330, -100, 2.2, { q: 4 }); P('container', -302, -141, .1, { q: 3.6, c: 2 });
    // --- airfield: wrecks of transport planes, fuel, tents
    P('dc3', 214, -520, .5, { q: 12, s: 29 }); P('dc3', 566, -506, 2.5, { q: 12, s: 29 }); P('dc3', 600, -440 + 14, -1.0, { q: 12, s: 29 }); P('tank_fuel', 382, -526, 0, { q: 6 }); P('tank_fuel', 394, -532, 2, { q: 6 }); P('dish', 452, -532, .8, { q: 2.6 }); P('mast', 416, -534, .4, { q: 3 }); P('watertank', 500, -512, 0, { q: 4 });
    for (const [x, z, a] of [[262, -504, .1], [272, -492 - 8, .05], [506, -500, -.1]]) P('tent', x, z, a, { q: 5 }); for (const [x, z, a, st] of [[368, -512, .1, 2], [372, -509, .05, 1], [444, -494 - 10, 1.5, 1], [528, -520, .7, 1], [322, -500, 1.6, 1]]) for (let i = 0; i < st; i++) P('container', x, z, a + i * .04, { q: 3.8, c: r() * 4 | 0, lift: i * 2.6 });
    for (const [x, z, a] of [[386, -500 + 8, 0], [340, -492, .2], [430, -494, -.2], [300, -430, 3.1], [452, -428, 3.1], [388, -424, 3.2]]) nest(x, z, a); line('hesco', 396, -506, 424, -504, 1.25, .05); line('hesco', 446, -498, 462, -498, 1.25, .05); line('barrier', 350, -424, 372, -424, 3.6, .1); for (const [x, z] of [[356, -502], [470, -504], [280, -506], [392, -518]]) for (let i = 0; i < 7; i++) P(i < 4 ? 'barrel' : i < 6 ? 'crate' : 'propane', x + (i % 3) * .8 + R(-.1, .1), z + (i / 3 | 0) * .8, R(0, 6), { q: .5, c: r() * 2 | 0 });
    // --- dock
    let c = 0; for (const [x, z, a, st] of [[506, 140, 0, 2], [506, 143.2, 0, 1], [508, 168, PI / 2, 2], [504, 168, PI / 2, 1], [494, 200, .1, 1], [512, 212, 1.5, 1], [544, 74, .2, 1], [490, 104, 1.6, 1]]) for (let i = 0; i < st; i++) P('container', x, z, a + i * .03, { q: 3.8, c: c++ % 4, lift: i * 2.6 }); P('crane', 489, 176, PI / 2, { q: 6 }); for (let z = 130; z < 226; z += 12) P('bollard', 479.3, z, 0, { q: .5 });
    for (const [x, z, a] of [[486, 126, -.3], [514, 192, 1.5], [484, 214, -1.4], [478, 66, -1.2], [522, 72, 1.0], [494, 38, 3.1]]) nest(x, z, a); for (const [x, z] of [[498, 152], [484, 190], [516, 100], [528, 84]]) for (let i = 0; i < 6; i++) P(r() < .55 ? 'crate' : 'barrel', x + R(-2, 2), z + R(-2, 2), R(0, 6), { q: .6, c: r() * 2 | 0 }); P('tank_fuel', 566, 66, 0, { q: 6 }); for (const [x, z, a] of [[438, 118, .5], [446, 124, 2.2]]) P('rowboat', x, z, a, { q: 1.8 });
    // --- the arch
    nest(-162, 318, -2.2); nest(-140, 346, .6); nest(-128, 330, 1.7); P('tricera', -196, 312, 1.1, { q: 3 }); P('wreck', -182, 338, .5, { q: 4 }); P('gasst', -262, 206, 2.75, { q: 12 }); P('wreck', -246, 190, 1.1, { q: 4 }); for (let i = 0; i < 6; i++) P('barrel', -276 + (i % 3) * .8, 216 + (i / 3 | 0) * .8, R(0, 6), { q: .5, c: 0 });
    // --- the mine: machines on the floor and on the steps
    P('digger', -652, -452, 2.2, { q: 5 }); P('digger', -612, -442, -.6, { q: 5 }); P('loader', -628, -406, .8, { q: 5 }); P('silos', -676, -416, 1.2, { q: 9 }); P('conveyor', -660, -430 + 2, .35, { q: 6 }); for (let i = 0; i < 7; i++) P('minecart', -640 + Math.cos(i * .9) * 24, -432 + Math.sin(i * .9) * 24, i * .9 + 1.57, { q: 1.4 }); for (const [x, z, a] of [[-640, -404, .1], [-620, -424, 1.5], [-658, -438, -1.6]]) nest(x, z, a); for (const [x, z] of [[-632, -452], [-664, -424]]) for (let i = 0; i < 6; i++) P(i < 4 ? 'barrel' : 'crate', x + R(-2, 2), z + R(-2, 2), R(0, 6), { q: .6, c: r() * 2 | 0 }); P('container', -606, -430, .9, { q: 3.6, c: 3 }); P('gen', -644, -416, 1, { q: 1 });
    // --- along the roads: posts with wires, wrecks, road blocks at the bridges
    extra.lines = []; const run = (a, side, step = 34) => { let d = 0, prev = null; const L = []; for (let i = 1; i < a.length; i++) { const [x0, z0] = a[i - 1], [x1, z1] = a[i], l = Math.hypot(x1 - x0, z1 - z0); d += l; if (d < step) continue; d = 0; const nx = -(z1 - z0) / l, nz = (x1 - x0) / l, x = x1 + nx * side, z = z1 + nz * side; if (H(x, z) < .6 || map.slope(x, z) > .9 || !clear(x, z, 1.2)) { if (L.length > 1) extra.lines.push(L.splice(0)); L.length = 0; continue; } const o = { k: 'pole', x, z, yaw: Math.atan2(-nz, nx) }; P('pole', x, z, o.yaw, { q: 1 }); L.push([x, z, o.yaw]); prev = o; } if (L.length > 1) extra.lines.push(L); void prev; };
    const RD = map.info.roads; run(RD[0].p, 9.5); run(RD[1].p, -9.5); run(RD[2].p, 9); run(RD[8].p, -9);
    for (const [x, z, a] of [[-106, 74, .8], [16, -48, -2.4], [120, 210, .6], [204, 82, -2.5], [-268, -246, -.4], [-208, -364, 2.7]]) nest(x, z, a, 1.3); for (const [x, z] of [[-112, 66], [22, -40], [112, 214], [212, 84], [-276, -250]]) { P('barrier', x + 3, z + 2, R(0, 3), { q: 2 }); P('barrier', x + 6, z - 2, R(0, 3), { q: 2 }); } for (const [x, z] of [[-350, 142], [70, -122], [150, -330], [610, -250], [-660, -40], [40, 640], [-60, 420], [260, -146], [-20, -408]]) if (clear(x + 7, z + 5, 3)) P('wreck', x + 7, z + 5, R(0, 6), { q: 4 });
    P('watertank', 104, -244, 0, { q: 4 }); P('watertank', -572, 96, 0, { q: 4 }); for (const [x, z, a] of [[50, -106, 1.8], [592, -170, -1.2], [158, 648, 2.5], [-368, 150, -1.9]]) nest(x, z, a); line('fence', 164, 616, 186, 620, 2.4, .12); extra.pumps = [[-318, 392, .4], [-346, 414, 1.9], [-300, 424, -.8], [60, 668, .2], [94, 676, 2.4], [676, -508, 1.1], [652, -536, -.4]]; for (const [x, z] of extra.pumps) put(x, z, 5);
    // --- plants. palms and willows at the water, cactus and dry scrub in the open
    extra.palms = []; const palm = (x, z, s) => { if (H(x, z) > .12 && flat(x, z, .6) && clear(x, z, 1.1) && !roadNear(x, z, 2.4)) { extra.palms.push({ x, z, s, yaw: R(0, 6.28), k: r() < .72 ? 0 : 1, lean: R(-.12, .12) }); put(x, z, 1.1); } };
    for (let i = 0; i < 260; i++) { const a = r() * 6.28, d = 15 + Math.abs(R(-1, 1) + R(-1, 1)) * 26; palm(-482 + Math.cos(a) * d * 1.45, 203 + Math.sin(a) * d, R(.62, 1.2)); if (extra.palms.length > 92) break; } for (const [x, z] of [[-478, 116], [-458, 134], [-484, 152], [-442, 124], [-515, 116], [-420, 140], [-466, 104], [440, 104], [534, 66], [452, 66], [-176, 324]]) palm(x, z, R(.8, 1.15));
    for (let j = -800; j < 800; j += 5.2) for (let i = -800; i < 800; i += 5.2) {
      const x = i + R(0, 5.2), z = j + R(0, 5.2), h = H(x, z); if (h < .1) continue; const g = map.mask(0, x, z), s = map.slope(x, z), sand = map.mask(3, x, z), play = map.mask(1, x, z), peb = map.mask(5, x, z), n = fbm(x * .013, z * .013, 3), q = r();
      if (s > 1.15) { // faces of the walls: real scanned rock grows out of the smooth stone
        const N = map.normal(x, z, {}, 2); if (q < .085 && h < 46 && H(x - N.x * 7, z - N.z * 7) > h + 5 && H(x + N.x * 5, z + N.z * 5) < h - 3) { const a = Math.atan2(N.x, N.z), k = R(4.5, 9); scat.push({ m: pick(['cliff1', 'cliff2']), x: x - N.x * k * .52, z: z - N.z * k * .52, y: h - k * .7, s: k, sy: R(.9, 1.5), yaw: a + R(-.3, .3), tilt: 0 }); } continue; }
      // fallen blocks at the foot of the walls
      let foot = 0; if (s < .75) for (let k = 0; k < 6; k++) { const a = k * 1.047; if (H(x + Math.cos(a) * 11, z + Math.sin(a) * 11) > h + 8) { foot = 1; break; } }
      if (foot && q < .22 && free(x, z, 1.5, 6)) { const k = Math.pow(r(), 2.4) * 3.6 + .5; rocks.push({ x, z, s: k, yaw: R(0, 6.28), t: r() * 4 | 0 }); put(x, z, k); continue; }
      if (s > .7) { if (q < .05) rocks.push({ x, z, s: R(.5, 1.7), yaw: R(0, 6.28), t: r() * 4 | 0 }); continue; } const top = h > 32, q2 = r();
      if (g > .4) { if (q < .10 * g && free(x, z, 1.3, 3)) { T(pick([2, 2, 3, 6, 6, 5]), x, z, .62); continue; } if (q2 < .10 && free(x, z, .7, 2)) { bushes.push({ x, z, s: R(.7, 1.3), yaw: R(0, 6.28), t: r() * 3 | 0 }); put(x, z, .6); } continue; }
      if (play > .5) continue; const w = (1 - Math.min(1, sand * .9)) * (n > -.05 ? 1.25 : .5) * (top ? .35 : 1);
      if (q < .0042 * w && free(x, z, 1.4, 4) && s < .4) { P('saguaro', x, z, R(0, 6.28), { q: 1.3, s: R(3.4, 7.2) }); continue; } if (q < .0072 * w && free(x, z, 1.2, 3) && s < .5) { P('prickly', x, z, R(0, 6.28), { q: 1, s: R(.8, 1.7) }); continue; } if (q < .0092 * w && free(x, z, 1.2, 3) && s < .4) { P('barrelc', x, z, R(0, 6.28), { q: 1, s: R(.55, 1.0) }); continue; } if (q < .0106 * w && free(x, z, 1.5, 4) && s < .45) { P(r() < .7 ? 'quiver' : 'deadq', x, z, R(0, 6.28), { q: 1.4, s: R(3.2, 5.6) }); continue; } if (q < .0112 * w && free(x, z, 1.4, 4)) { T(5, x, z, .5); continue; }
      if (q2 < .058 * w && free(x, z, .7, 2.2)) { bushes.push({ x, z, s: R(.42, .95), yaw: R(0, 6.28), t: r() * 3 | 0 }); put(x, z, .5); continue; }
      const q3 = r(); if (q3 < (.010 + peb * .05 + (n < -.1 ? .008 : 0)) * (top ? .3 : 1) && free(x, z, 1.1, 3.2)) { const k = Math.pow(r(), 2.6) * 2.4 + .3; rocks.push({ x, z, s: k, yaw: R(0, 6.28), t: r() * 4 | 0 }); put(x, z, k); } else if (q3 > .985 && s < .3 && !top) scat.push({ m: 'srock', x, z, s: R(.7, 1.9), yaw: R(0, 6.28), tilt: 1 }); if (q3 > .9975 && free(x, z, 1.6, 4)) { logs.push({ x, z, s: R(.6, 1), yaw: R(0, 6.28), t: r() * 2 | 0 }); put(x, z, 1.6); }
    }
    // --- hoodoos wear hats of harder stone
    for (const [x, z, y, h] of map.info.needles || []) { if (r() < .12) continue; const k = R(2.6, 4.4) * Math.min(1.2, h / 18); scat.push({ m: pick(['rock0', 'rock1', 'rock2', 'rock3']), x: x + R(-.5, .5), z: z + R(-.5, .5), y: y - k * .28, s: k, sy: R(.55, .85), yaw: R(0, 6.28), tilt: 0 }); }
    // nothing stands in the way on the roads and ramps
    const props = this.keepRoads(map, arguments[0].props); void props; void stumps; void smooth;
  },
  solids(world) { return import('./canyon-land.js').then(m => m.archSolids(world)); },
  keepRoads(map, props) { for (let i = props.length - 1; i >= 0; i--) { const p = props[i]; let on = map.mask(2, p.x, p.z) > .3; for (let k = 0; k < 6 && !on; k++) on = map.mask(2, p.x + Math.cos(k * 1.047) * 1.6, p.z + Math.sin(k * 1.047) * 1.6) > .55; if (on) props.splice(i, 1); } return props; },
  async visuals(o) { const m = await import('./canyon-land.js'); await m.createCanyonLand(o); },
};
void rng;
