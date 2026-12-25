// Shared light + atmosphere for EVERY material. Patches three's shader chunks once, before any material is compiled:
//  - fog chunks  -> two-layer height fog (haze + low mist) with sun glow
//  - directional light -> our own sun shadow: two moving cascades + one cached map of the whole island group (hardware PCF)
//  - explosion lights   -> four cheap lights that cost nothing while they are off
//  - CHEAP_IBL          -> sky light from 9 spherical harmonics instead of a cube map (ground and plants)
// Uniforms live in arrays, because three copies array *references* into each material: one write updates all of them.
import * as THREE from 'three';
import { SIZE } from './maps.js';
const v4 = (x = 0, y = 0, z = 0, w = 0) => new THREE.Vector4(x, y, z, w);
export const U = {
  wU: { value: Array.from({ length: 12 }, () => v4()) },              // see names below
  csmM: { value: Array.from({ length: 4 }, () => new THREE.Matrix4()) },
  csmMap: { value: [null, null, null, null] },
  washP: { value: Array.from({ length: 8 }, () => v4()) }, washS: { value: Array.from({ length: 8 }, () => v4()) }, // rotor wash / blast gusts: xyz radius | strength
  ptP: { value: Array.from({ length: 4 }, () => v4()) }, ptC: { value: Array.from({ length: 4 }, () => v4()) }, // explosion / fire lights: xyz, range | rgb, on
  sh: { value: Array.from({ length: 9 }, () => v4()) },                // sky light
  skyOcc: { value: [null] },                                            // canopy density over the map: less sky light under the trees
};
// wU indices: 0 sunDir.xyz,time | 1 sunColor*intensity, wetness | 2 haze colour away from sun, hazeDensity | 3 haze colour near sun, hazeHeight
// 4 mistDensity, mistHeight, windPhase, shadowOn | 5 texel size (m) of cascades | 6 main camera xyz, lightning | 7 ambient colour, envIntensity | 8 rain, night, exposure, mistNoise
// 9 wind dir xz, strength, gust | 10 viewport w,h,1/w,1/h | 11 first cascade in use, number of point lights, which of the two island shadow maps is current
export const W = U.wU.value;

export const ATMO_PARS = /* glsl */`
uniform vec4 wU[12]; uniform mat4 csmM[4]; uniform highp sampler2DShadow csmMap[4]; uniform sampler2D skyOcc[1]; uniform vec4 ptP[4],ptC[4],sh[9];
#define SUN_DIR wU[0].xyz
#define TIME wU[0].w
#define SUN_COL wU[1].rgb
#define WET wU[1].w
vec3 hazeColor(vec3 v){ float s=dot(normalize(v+vec3(0.,1e-4,0.)),SUN_DIR)*.5+.5; vec3 c=mix(wU[2].rgb,wU[3].rgb,s*s*s*(.35+.65*s*s)); return c+SUN_COL*(.00055/pow(1.8101-1.8*(s*2.-1.),1.5))*.16; }
float skyVis(vec3 p){ vec2 q=texture(skyOcc[0],p.xz/${SIZE}.+.5).rg; return mix(1.-.56*q.r,1.,clamp((p.y-q.g*255./4.+8.)/11.-.35,0.,1.)); } // g = ground height*4 of the canopy base
float layerDepth(float d,float cy,float dy,float H){ // optical length of an exponential layer along the view ray
  float a=exp(-max(cy,-2.)/H), k=dy/H; return a*(abs(k)>1e-3?(1.-exp(-clamp(k,-60.,60.)))/k:1.)*d; }
float mistNoise(vec3 p){ vec2 q=p.xz*.011+vec2(TIME*.006,TIME*.003); return .55+.45*(sin(q.x*3.1+sin(q.y*2.3+1.3)*1.7)*sin(q.y*2.7+sin(q.x*1.9)*1.4)); }
vec4 atmosphere(vec3 wp,vec3 cam){ // rgb inscatter colour, a = amount
  vec3 r=wp-cam; float d=length(r); vec3 v=r/max(d,1e-3);
  float o=layerDepth(d,cam.y,r.y,wU[3].w)*wU[2].w + layerDepth(d,cam.y,r.y,wU[4].y)*wU[4].x*mistNoise(cam+r*.7);
  return vec4(hazeColor(v),1.-exp(-o)); }
vec3 applyFog(vec3 c,vec3 wp,vec3 cam){ vec4 a=atmosphere(wp,cam); return mix(c,a.rgb,a.a); }
#define CSM_TAP(i,u) texture(csmMap[i],vec3(c.xy+(u)*tx,c.z))
#ifdef CHEAP_SHADOW
#define CSM_PCF(i) s=texture(csmMap[i],c);
#define CSM_PCF1(i) s=texture(csmMap[i],c);
#else
#define CSM_PCF(i) { float tx=1./float(textureSize(csmMap[i],0).x)*1.25; s=(CSM_TAP(i,vec2(.95,.35))+CSM_TAP(i,vec2(-.35,.95))+CSM_TAP(i,vec2(-.95,-.35))+CSM_TAP(i,vec2(.35,-.95))+CSM_TAP(i,vec2(0.)))*.2; }
#define CSM_PCF1(i) { float tx=1./float(textureSize(csmMap[i],0).x); s=(CSM_TAP(i,vec2(.6,.3))+CSM_TAP(i,vec2(-.6,-.3)))*.5; }
#endif
vec3 shE(vec3 n){ return max(sh[0].rgb+sh[1].rgb*n.y+sh[2].rgb*n.z+sh[3].rgb*n.x+sh[4].rgb*(n.x*n.y)+sh[5].rgb*(n.y*n.z)+sh[6].rgb*(3.*n.z*n.z-1.)+sh[7].rgb*(n.x*n.z)+sh[8].rgb*(n.x*n.x-n.y*n.y),vec3(0.)); }
vec3 pointLights_(vec3 p,vec3 n){ vec3 o=vec3(0.); for(int i=0;i<4;i++){ if(ptC[i].w<.5) continue; vec3 L=ptP[i].xyz-p; float d2=dot(L,L),R=ptP[i].w; if(d2>R*R) continue; float d=sqrt(d2),q=d2/(R*R); q=1.-q*q; o+=ptC[i].rgb*(q*q*clamp(dot(n,L)/d*.85+.15,0.,1.)/pow(max(d,.6),1.7)); } return o; }
float csmEdge(vec3 c){ vec2 e=abs(c.xy-.5); return clamp((.5-max(e.x,e.y))*14.,0.,1.); }
float sunShadow(vec3 wp,vec3 n){ // 1 = lit
  if(wU[4].w<.5) return 1.; float s=1.,acc=0.,w=1.,e; vec3 c,p; float nl=1.2+1.6*(1.-clamp(dot(n,SUN_DIR),0.,1.));
  if(wU[11].x<.5){ p=wp+n*wU[5].x*nl; c=(csmM[0]*vec4(p,1.)).xyz; e=csmEdge(c); if(e>0.&&c.z<1.){ CSM_PCF(0) acc=e*s; w=1.-e; if(w<=.002) return acc; } }
  if(wU[11].x<1.5){ p=wp+n*wU[5].y*nl; c=(csmM[1]*vec4(p,1.)).xyz; e=csmEdge(c); if(e>0.&&c.z<1.){ CSM_PCF(1) acc+=w*e*s; w*=1.-e; if(w<=.002) return acc; } }
  p=wp+n*wU[5].w*nl; c=wU[11].z<.5?(csmM[3]*vec4(p,1.)).xyz:(csmM[2]*vec4(p,1.)).xyz; e=csmEdge(c); s=1.; if(e>0.&&c.z<1.){ if(wU[11].z<.5){ CSM_PCF1(3) } else { CSM_PCF1(2) } s=mix(1.,s,e); } return acc+w*s; }
float sunShadowFast(vec3 wp){ if(wU[4].w<.5) return 1.; vec3 c; if(wU[11].x<1.5){ c=(csmM[1]*vec4(wp,1.)).xyz; if(csmEdge(c)>0.) return texture(csmMap[1],c); } c=wU[11].z<.5?(csmM[3]*vec4(wp,1.)).xyz:(csmM[2]*vec4(wp,1.)).xyz; return csmEdge(c)>0.?(wU[11].z<.5?texture(csmMap[3],c):texture(csmMap[2],c)):1.; }
`;
{ const t = new THREE.DataTexture(new Uint8Array([0, 0, 0, 255]), 1, 1); t.needsUpdate = true; U.skyOcc.value[0] = t; }
let done = false;
export function patchChunks() {
  if (done) return; done = true; const C = THREE.ShaderChunk;
  const F = { wU: U.wU, csmM: U.csmM, csmMap: U.csmMap, skyOcc: U.skyOcc, ptP: U.ptP, ptC: U.ptC, sh: U.sh }; Object.assign(THREE.UniformsLib.fog, F);
  for (const k of ['standard', 'physical', 'phong', 'lambert', 'basic', 'toon', 'matcap', 'points', 'dashed', 'sprite']) if (THREE.ShaderLib[k]) Object.assign(THREE.ShaderLib[k].uniforms, F);
  C.fog_pars_vertex = '#ifdef USE_FOG\n varying vec3 vFogWorld;\n#endif';
  C.fog_vertex = '#ifdef USE_FOG\n vFogWorld = cameraPosition + ( mvPosition.xyz * mat3( viewMatrix ) );\n#endif';
  C.fog_pars_fragment = '#ifdef USE_FOG\n varying vec3 vFogWorld;\n' + ATMO_PARS + '\n#endif';
  C.fog_fragment = '#ifdef USE_FOG\n gl_FragColor.rgb = applyFog( gl_FragColor.rgb, vFogWorld, cameraPosition );\n#endif';
  const a = 'getDirectionalLightInfo( directionalLight, directLight );'; if (!C.lights_fragment_begin.includes(a)) throw new Error('three chunk layout changed');
  C.lights_fragment_begin = C.lights_fragment_begin.replace(a, a + '\n\t\t#ifdef USE_FOG\n\t\t#if ( UNROLLED_LOOP_INDEX == 0 )\n\t\t{ vec3 wn_ = inverseTransformDirection( geometryNormal, viewMatrix );\n\t\t#ifdef SHADOW_NORMAL\n\t\t wn_ = SHADOW_NORMAL;\n\t\t#endif\n\t\t sunVis = sunShadow( vFogWorld, wn_ ); directLight.color *= sunVis; }\n\t\t#endif\n\t\t#endif')
    .replace('IncidentLight directLight;', 'IncidentLight directLight; float sunVis = 1.0;')
    .replace(/(getPointLightInfo\( pointLight, geometryPosition, directLight \);[\s\S]*?)RE_Direct\(/, '$1if ( directLight.visible ) RE_Direct(');
  C.lights_fragment_begin += `
#ifdef USE_FOG
 if(wU[11].y>.5) reflectedLight.directDiffuse+=pointLights_(vFogWorld,inverseTransformDirection(geometryNormal,viewMatrix))*BRDF_Lambert(material.diffuseColor);
 #if defined(CHEAP_IBL)
 float skyV_=skyVis(vFogWorld); { vec3 wn2_=inverseTransformDirection(geometryNormal,viewMatrix); irradiance+=shE(wn2_)*(PI*wU[7].w*skyV_); }
 #endif
#endif
`;
  C.lights_fragment_maps = C.lights_fragment_maps.replace('#if defined( USE_ENVMAP ) && defined( STANDARD ) && defined( ENVMAP_TYPE_CUBE_UV )', '#if defined( USE_ENVMAP ) && defined( STANDARD ) && defined( ENVMAP_TYPE_CUBE_UV ) && !defined( CHEAP_IBL )').replace('#if defined( USE_ENVMAP ) && defined( RE_IndirectSpecular )', '#if defined( CHEAP_IBL ) && defined( RE_IndirectSpecular )\n { vec3 rr_=inverseTransformDirection(reflect(-geometryViewDir,geometryNormal),viewMatrix); radiance+=(material.roughness<.45?getIBLRadiance(geometryViewDir,geometryNormal,material.roughness):shE(rr_)*wU[7].w)*skyV_; }\n#elif defined( USE_ENVMAP ) && defined( RE_IndirectSpecular )')
    .replace('iblIrradiance += getIBLIrradiance( geometryNormal );', 'iblIrradiance += getIBLIrradiance( geometryNormal );\n#ifdef USE_FOG\n float skyV_ = skyVis( vFogWorld ); iblIrradiance *= skyV_;\n#endif')
    .replace(/#ifdef USE_CLEARCOAT\s+clearcoatRadiance/, '#ifdef USE_FOG\n radiance *= skyVis( vFogWorld );\n#endif\n#ifdef USE_CLEARCOAT\n clearcoatRadiance');
}
/** uniforms + glsl for hand-written ShaderMaterials (water, particles, sky) */
export const atmoUniforms = () => ({ wU: U.wU, csmM: U.csmM, csmMap: U.csmMap, skyOcc: U.skyOcc, ptP: U.ptP, ptC: U.ptC, sh: U.sh });

/** outward push of rotor wash and blasts for anything that bends (needs washP, washS and TIME) */
export const WASH = /* glsl */`uniform vec4 washP[8],washS[8]; vec3 washAt(vec3 wp,float flex,float ph){ vec3 o=vec3(0.); for(int i=0;i<8;i++){ float s=washS[i].x; if(s<=.001) continue; vec2 d=wp.xz-washP[i].xz; float r=length(d),R=washP[i].w; float f=s*smoothstep(R,R*.2,r)*clamp(1.35-abs(washP[i].y-wp.y)/(R*1.5),0.,1.); o.xz+=d/max(r,.4)*f*(.75+.45*sin(TIME*12.+ph*23.+r*1.7)); o.y-=.3*f*(1.+.6*sin(TIME*17.+ph*31.)); } return o*flex; }`;
