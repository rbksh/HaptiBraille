// HaptiBraille film: the orb, the app's training pulse circle as a fluid glass blob.
// Rendered on an OFFSCREEN WebGL canvas (640², preserveDrawingBuffer) into a square
// viewport sized to the orb's on-screen box, then drawImage'd by the caller in the same seek.
// Everything that moves in time arrives as (cos, sin) pairs of integer loop harmonics.

const VERT = `
attribute vec2 aPos;
varying vec2 vUv;
void main() { vUv = aPos; gl_Position = vec4(aPos, 0.0, 1.0); }`;

const FRAG = `
precision highp float;
varying vec2 vUv;
uniform float uRes;      // viewport size in pixels
uniform float uAmp;      // silhouette wobble
uniform float uThink;    // stronger, faster flow
uniform float uBloom;    // brighter, more saturated, a little larger
uniform float uTap;      // amber flash on a tap
uniform float uShadow;   // floor shadow (hero size only)
uniform vec2  uLean;     // lean toward the cursor
uniform vec4  uH1;       // cos/sin of phase, cos/sin of 2*phase (slow)
uniform vec4  uH2;       // cos/sin of 3*phase (slow), cos/sin of fast phase
uniform vec3  uLab0, uLab1, uLab2, uLab3; // OKLab: amber, honey, sage, cream

// Ashima 3D simplex noise (MIT)
vec3 mod289(vec3 x){return x-floor(x*(1.0/289.0))*289.0;}
vec4 mod289(vec4 x){return x-floor(x*(1.0/289.0))*289.0;}
vec4 permute(vec4 x){return mod289(((x*34.0)+10.0)*x);}
vec4 taylorInvSqrt(vec4 r){return 1.79284291400159-0.85373472095314*r;}
float snoise(vec3 v){
  const vec2 C=vec2(1.0/6.0,1.0/3.0); const vec4 D=vec4(0.0,0.5,1.0,2.0);
  vec3 i=floor(v+dot(v,C.yyy)); vec3 x0=v-i+dot(i,C.xxx);
  vec3 g=step(x0.yzx,x0.xyz); vec3 l=1.0-g; vec3 i1=min(g.xyz,l.zxy); vec3 i2=max(g.xyz,l.zxy);
  vec3 x1=x0-i1+C.xxx; vec3 x2=x0-i2+C.yyy; vec3 x3=x0-D.yyy;
  i=mod289(i);
  vec4 p=permute(permute(permute(i.z+vec4(0.0,i1.z,i2.z,1.0))+i.y+vec4(0.0,i1.y,i2.y,1.0))+i.x+vec4(0.0,i1.x,i2.x,1.0));
  float n_=0.142857142857; vec3 ns=n_*D.wyz-D.xzx;
  vec4 j=p-49.0*floor(p*ns.z*ns.z); vec4 x_=floor(j*ns.z); vec4 y_=floor(j-7.0*x_);
  vec4 x=x_*ns.x+ns.yyyy; vec4 y=y_*ns.x+ns.yyyy; vec4 h=1.0-abs(x)-abs(y);
  vec4 b0=vec4(x.xy,y.xy); vec4 b1=vec4(x.zw,y.zw);
  vec4 s0=floor(b0)*2.0+1.0; vec4 s1=floor(b1)*2.0+1.0; vec4 sh=-step(h,vec4(0.0));
  vec4 a0=b0.xzyw+s0.xzyw*sh.xxyy; vec4 a1=b1.xzyw+s1.xzyw*sh.zzww;
  vec3 p0=vec3(a0.xy,h.x); vec3 p1=vec3(a0.zw,h.y); vec3 p2=vec3(a1.xy,h.z); vec3 p3=vec3(a1.zw,h.w);
  vec4 norm=taylorInvSqrt(vec4(dot(p0,p0),dot(p1,p1),dot(p2,p2),dot(p3,p3)));
  p0*=norm.x; p1*=norm.y; p2*=norm.z; p3*=norm.w;
  vec4 m=max(0.6-vec4(dot(x0,x0),dot(x1,x1),dot(x2,x2),dot(x3,x3)),0.0); m=m*m;
  return 42.0*dot(m*m,vec4(dot(p0,x0),dot(p1,x1),dot(p2,x2),dot(p3,x3)));
}

vec3 oklabToLinear(vec3 c){
  float l=c.x+0.3963377774*c.y+0.2158037573*c.z;
  float m=c.x-0.1055613458*c.y-0.0638541728*c.z;
  float s=c.x-0.0894841775*c.y-1.2914855480*c.z;
  l=l*l*l; m=m*m*m; s=s*s*s;
  return vec3( 4.0767416621*l-3.3077115913*m+0.2309699292*s,
              -1.2684380046*l+2.6097574011*m-0.3413193965*s,
              -0.0041960863*l-0.7034186147*m+1.7076147010*s);
}
vec3 toSrgb(vec3 c){ c=clamp(c,0.0,1.0); return mix(c*12.92, 1.055*pow(c,vec3(1.0/2.4))-0.055, step(0.0031308,c)); }

void main(){
  vec2 p = vUv * 1.08;                       // a little room for the shadow and halo
  vec2 q = p - uLean * 0.05;
  float len = length(q);
  vec2 dir = q / max(len, 1e-4);

  // silhouette (noise call 1), sampled on the unit direction: no seam at the centre
  vec3 T = vec3(uH1.x, uH1.y, uH2.z * 0.5) * 0.55;
  float n = snoise(vec3(dir * 0.85, 0.0) + T);
  float amp = uAmp + uThink * 0.03;
  float r = 0.74 * (1.0 + amp * n) * (1.0 + uBloom * 0.045);
  float px = 2.2 / uRes;
  float inside = 1.0 - smoothstep(r - px, r + px, len);

  // floor shadow, only at hero size
  vec2 sp = (p - vec2(0.0, -0.9)) / vec2(0.62, 0.07);
  float shadow = (1.0 - smoothstep(0.15, 1.0, length(sp))) * 0.24 * uShadow;

  // warm halo while blooming
  float halo = exp(-max(len - r, 0.0) * 9.0) * uBloom * 0.38 * (1.0 - inside);

  vec3 col = vec3(0.0);
  if (inside > 0.0) {
    vec2 u = q / r;
    float z = sqrt(max(1.0 - dot(u, u), 0.0));
    vec3 N = normalize(vec3(u, z));

    // mesh gradient, lookup bent by domain-warped noise (noise calls 2 and 3)
    vec3 W = vec3(uH2.z, uH2.w, uH1.z) * (0.6 + 0.9 * uThink);
    vec2 w = vec2(snoise(vec3(u * 1.15, 1.7) + W), snoise(vec3(u * 1.15 + 3.1, 4.2) + W.yzx));
    vec2 g = u + w * (0.32 + 0.28 * uThink);

    vec2 c0 = 0.52 * vec2(uH1.x, uH1.y);
    vec2 c1 = 0.48 * vec2(uH1.z, -uH1.w) + vec2(0.1, -0.15);
    vec2 c2 = 0.5 * vec2(-uH2.x, uH2.y) + vec2(-0.1, 0.2);
    float w0 = exp(-dot(g - c0, g - c0) * 2.6);
    float w1 = exp(-dot(g - c1, g - c1) * 2.6);
    float w2 = exp(-dot(g - c2, g - c2) * 3.2);
    float w3 = 0.16;
    vec3 lab = (uLab0 * w0 + uLab1 * w1 + uLab2 * w2 + uLab3 * w3) / (w0 + w1 + w2 + w3);
    // bloom and tap: brighter and more saturated
    lab.x += uBloom * 0.05 + uTap * 0.06;
    lab.yz *= 1.0 + uBloom * 0.35 + uTap * 0.5;
    vec3 base = oklabToLinear(lab);

    // glass
    vec3 L = normalize(vec3(-0.45, 0.62, 0.65));
    float key = max(dot(N, L), 0.0);
    col = base * (0.62 + 0.5 * key);
    col *= mix(0.78, 1.0, smoothstep(-0.85, 0.35, N.y));              // darker lower half
    col += base * 0.22 * z * z;                                         // inner glow
    float rim = pow(1.0 - z, 2.6);
    col = mix(col, oklabToLinear(uLab0) * 0.55, rim * 0.38);           // deeper, warmer rim
    col += vec3(1.0, 0.97, 0.9) * smoothstep(0.93, 0.995, len / r) * 0.16 * (1.0 - smoothstep(0.995, 1.0, len / r)); // thin bright edge
    vec3 V = vec3(0.0, 0.0, 1.0);
    vec3 H = normalize(L + V);
    float nh = max(dot(N, H), 0.0);
    col += vec3(1.0) * pow(nh, 110.0) * 0.6;                          // sharp specular
    col += vec3(1.0, 0.98, 0.94) * pow(nh, 9.0) * 0.12;                // soft sheen
    col += oklabToLinear(uLab0) * (1.0 - smoothstep(-0.95, -0.2, N.y)) * 0.35 * z; // warm light through the bottom
  }

  vec3 orb = toSrgb(col);
  vec3 amber = toSrgb(oklabToLinear(uLab0));
  // premultiplied: halo and shadow under the orb
  vec4 under = vec4(vec3(0.118, 0.169, 0.165) * shadow + amber * halo, shadow + halo);
  vec4 o = vec4(orb * inside, inside);
  gl_FragColor = o + under * (1.0 - o.a);
}`;

function srgbToLinear(c) { return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4); }
function hexToOklab(hex) {
  const n = parseInt(hex.slice(1), 16);
  const r = srgbToLinear(((n >> 16) & 255) / 255), g = srgbToLinear(((n >> 8) & 255) / 255), b = srgbToLinear((n & 255) / 255);
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  return [0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
          1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
          0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s];
}

export const ORB_COLOURS = { amber: "#E9A21F", honey: "#F4C76A", sage: "#9DB7A6", cream: "#F5F1E4" };

export class Orb {
  constructor() {
    this.size = 640;
    this.canvas = new OffscreenCanvas(this.size, this.size);
    const gl = this.gl = this.canvas.getContext("webgl", { preserveDrawingBuffer: true, premultipliedAlpha: true, antialias: false, alpha: true });
    if (!gl) throw new Error("orb: no WebGL");
    this.lost = false;
    this.canvas.addEventListener("webglcontextlost", (e) => { e.preventDefault(); this.lost = true; console.error("orb: webglcontextlost"); });
    const sh = (type, src) => {
      const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s));
      return s;
    };
    const prog = this.prog = gl.createProgram();
    gl.attachShader(prog, sh(gl.VERTEX_SHADER, VERT));
    gl.attachShader(prog, sh(gl.FRAGMENT_SHADER, FRAG));
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(prog));
    gl.useProgram(prog);
    const buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
    const loc = gl.getAttribLocation(prog, "aPos");
    gl.enableVertexAttribArray(loc);
    gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
    this.u = {};
    for (const name of ["uRes", "uAmp", "uThink", "uBloom", "uTap", "uShadow", "uLean", "uH1", "uH2", "uLab0", "uLab1", "uLab2", "uLab3"])
      this.u[name] = gl.getUniformLocation(prog, name);
    const c = ORB_COLOURS;
    gl.uniform3fv(this.u.uLab0, hexToOklab(c.amber));
    gl.uniform3fv(this.u.uLab1, hexToOklab(c.honey));
    gl.uniform3fv(this.u.uLab2, hexToOklab(c.sage));
    gl.uniform3fv(this.u.uLab3, hexToOklab(c.cream));
    gl.disable(gl.BLEND);
  }

  /** Render the orb into a vs×vs viewport. p: {amp, think, bloom, tap, shadow, leanX, leanY, ph, phFast}. */
  render(vs, p) {
    const gl = this.gl;
    vs = Math.max(8, Math.min(this.size, Math.round(vs)));
    gl.viewport(0, 0, vs, vs);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.uniform1f(this.u.uRes, vs);
    gl.uniform1f(this.u.uAmp, p.amp);
    gl.uniform1f(this.u.uThink, p.think);
    gl.uniform1f(this.u.uBloom, p.bloom);
    gl.uniform1f(this.u.uTap, p.tap);
    gl.uniform1f(this.u.uShadow, p.shadow);
    gl.uniform2f(this.u.uLean, p.leanX, p.leanY);
    const a = p.ph, f = p.phFast;
    gl.uniform4f(this.u.uH1, Math.cos(a), Math.sin(a), Math.cos(2 * a), Math.sin(2 * a));
    gl.uniform4f(this.u.uH2, Math.cos(3 * a), Math.sin(3 * a), Math.cos(f), Math.sin(f));
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    gl.finish();
    return vs;
  }

  /** Copy the last render into a 2D context; GL's origin is bottom-left. */
  blit(ctx, vs, dx, dy, dw, dh) {
    ctx.drawImage(this.canvas, 0, this.size - vs, vs, vs, dx, dy, dw, dh);
  }
}
