// contact.js: the soft dark patch where a unit touches the ground. All of them are one mesh, rebuilt every frame from the
// real ground heights, so tanks and boots never look pasted on.
import * as T from 'three';
const MAXV = 6000;
export function createContact(R, world) {
  const P = new Float32Array(MAXV * 3), Q = new Float32Array(MAXV * 3), I = new Uint16Array(MAXV * 6); const g = new T.BufferGeometry(), a = new T.BufferAttribute(P, 3), b = new T.BufferAttribute(Q, 3), x = new T.BufferAttribute(I, 1); a.usage = b.usage = x.usage = T.DynamicDrawUsage; g.setAttribute('position', a); g.setAttribute('q', b); g.setIndex(x); g.setDrawRange(0, 0);
  const m = new T.ShaderMaterial({ transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4, vertexShader: 'attribute vec3 q; varying vec3 v; void main(){ v=q; gl_Position=projectionMatrix*viewMatrix*vec4(position,1.); }', fragmentShader: 'varying vec3 v; void main(){ vec2 d=max(abs(v.xy)-.56,0.)/.44; float a=v.z<0.?1.-smoothstep(.1,1.,length(v.xy)):1.-smoothstep(0.,1.,length(d)); gl_FragColor=vec4(.006,.005,.004,a*abs(v.z)); }' });
  const mesh = new T.Mesh(g, m); mesh.frustumCulled = false; mesh.matrixAutoUpdate = false; mesh.renderOrder = -5; mesh.visible = false; mesh.layers.set(R.layers?.main ?? 0); mesh.userData.noMirror = true; R.scene.add(mesh); let nv = 0, ni = 0;
  function patch(px, py, pz, yaw, hx, hz, nx, nz, k) { if (nv + (nx + 1) * (nz + 1) > MAXV) return; const c = Math.cos(yaw), s = Math.sin(yaw), v0 = nv; for (let j = 0; j <= nz; j++) for (let i = 0; i <= nx; i++) { const u = i / nx * 2 - 1, w = j / nz * 2 - 1, lx = u * hx, lz = w * hz, X = px + lx * c + lz * s, Z = pz + lz * c - lx * s, o = nv * 3; let y = world.ground(X, Z, py + .6); if (y < py - 1.6) y = py - .1; P[o] = X; P[o + 1] = y + .025; P[o + 2] = Z; Q[o] = u; Q[o + 1] = w; Q[o + 2] = k; nv++; } for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) { const A = v0 + j * (nx + 1) + i, B = A + 1, C = A + nx + 1, D = C + 1; I[ni++] = A; I[ni++] = C; I[ni++] = B; I[ni++] = B; I[ni++] = C; I[ni++] = D; } }
  return {
    begin() { nv = ni = 0; },
    man(p, d) { if (p.y < -.25) return; patch(p.x, p.y, p.z, 0, .55, .55, d < 40 ? 4 : 2, d < 40 ? 4 : 2, -.7 * Math.min(1, (90 - d) / 30)); },
    /** soft: under legs and under whatever floats there is no belly on the ground, only a faint round patch */
    hull(p, yaw, w, l, d, soft) { if (p.y < -.6) return; if (soft) return patch(p.x, p.y, p.z, yaw, w * 1.7, l * 1.25, 4, 6, -soft * Math.min(1, (160 - d) / 50)); const f = d < 60 ? 1 : .5; patch(p.x, p.y, p.z, yaw, w * 1.5, l * 1.22, 6 * f, 10 * f, 0.88 * Math.min(1, (160 - d) / 50)); },
    end() { mesh.visible = ni > 0; g.setDrawRange(0, ni); if (!ni) return; for (const [A, n] of [[a, nv * 3], [b, nv * 3], [x, ni]]) { A.clearUpdateRanges(); A.addUpdateRange(0, n); A.needsUpdate = true; } },
    warm(on) { mesh.visible = on; g.setDrawRange(0, on ? 3 : 0); },
  };
}
