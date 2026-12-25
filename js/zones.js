// zones.js: the ring of every outpost, painted straight onto the ground (terrain and grass shaders call zonePaint).
// White = nobody holds it, otherwise the holder's colour. While it is being taken, the new colour is painted around the ring.
import * as THREE from 'three';
import { MAP } from './maps.js';
const N = Math.max(6, MAP.outposts.length), zP = { value: Array.from({ length: N }, () => new THREE.Vector4(0, 0, -99, 0)) }, zC = { value: Array.from({ length: N }, () => new THREE.Vector4(1, 1, 1, 0)) };
export const zoneUniforms = { zP, zC };
export const ZONE_GLSL = /* glsl */`
uniform vec4 zP[${N}], zC[${N}];
// hand-sprayed marking: wavering edge, thin worn spots, overspray specks, a dashed line inside. rgb = paint, a = how much of the ground it covers
vec4 zonePaint(vec2 w,float px,vec4 nb,vec4 nm,vec4 nf){
  for(int i=0;i<${N};i++){ vec2 d=w-zP[i].xy; float e=length(d)-zP[i].z; if(abs(e)>4.) continue;
    float a=atan(d.x,d.y)/6.28318+.5; e+=(nb.r-.5)*1.1+(nm.g-.5)*.34; float hw=max(.62+(nm.r-.5)*.30,px*1.15), sf=max(px,.10+.10*nf.g);
    float body=1.-smoothstep(hw-sf*.5,hw+sf,abs(e)); float worn=smoothstep(.20,.52,nf.r*.55+nm.b*.55+.10); body*=mix(.10,.96,worn)*(.72+.28*smoothstep(.25,.6,nm.r+nf.b*.3));
    float seg=fract(a*floor(zP[i].z*.9)); float dash=(1.-smoothstep(.16,.16+sf,abs(e+1.75)))*smoothstep(.0,.05,seg)*(1.-smoothstep(.52,.58,seg))*worn*(1.-smoothstep(.12,.4,px));
    float mist=(1.-smoothstep(hw,hw+1.1,abs(e)))*smoothstep(.55,.80,nf.b*.7+nf.g*.4)*.55; float k=max(max(body,dash),mist);
    float on=zC[i].a>=.999?1.:1.-smoothstep(zC[i].a-.004,zC[i].a+.004,a); return vec4(mix(vec3(.80,.79,.75),zC[i].rgb,on)*(.82+.30*nf.r),clamp(k,0.,1.)); }
  return vec4(0.); }
`;
export function createZones({ world }) {
  const O = world.outposts.slice(0, N), c = new THREE.Color(), shown = O.map(() => 0); O.forEach((o, i) => zP.value[i].set(o.x, o.z, o.r, 1));
  return { update(dt) { O.forEach((o, i) => { zP.value[i].z = world.noFlags ? -99 : o.r; const f = world.vis.props.zone(o), q = zC.value[i]; if (f.col) { c.set(f.col); const l = c.r * .3 + c.g * .55 + c.b * .15; q.x = Math.max(.01, l + (c.r - l) * 1.02) * .98; q.y = Math.max(.01, l + (c.g - l) * 1.02) * .98; q.z = Math.max(.01, l + (c.b - l) * 1.02) * .98; } const to = f.col ? f.p : 0; shown[i] += (to - shown[i]) * Math.min(1, dt * 5); if (Math.abs(to - shown[i]) < .002) shown[i] = to; q.w = shown[i]; }); } };
}
