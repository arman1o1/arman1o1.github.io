// Ray-trace the stationary disc once per viewpoint. Sample its mip pyramid
// for the soft glow, then expose the three unresolved images in real time.
function echoCamera(canvas) {
  const gl = canvas.getContext('webgl2', {alpha: false, antialias: false});
  if (!gl) return null;
  const vertex = `#version 300 es
    void main() {
      vec2 p = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2);
      gl_Position = vec4(2.0 * p - 1.0, 0.0, 1.0);
    }`;
  const expose = `#version 300 es
    precision highp float;
    uniform vec2 uRes;
    uniform float uSpan;
    uniform sampler2D disc;
    uniform vec3 image[3]; // alpha, beta, response
    out vec4 colour;

    vec3 flare(vec2 p, vec3 tint, float gain) {
      float d = length(p);
      float core = 3.2 * exp(-d*d*55.0);
      float halo = 1.65 * exp(-3.6*d) + 0.47 * exp(-0.84*d);
      float streak = 1.3 * exp(-abs(p.y)*32.0 - abs(p.x)*0.67);
      float rays = exp(-min(abs(p.x+p.y), abs(p.x-p.y))*43.0 - d*2.2);
      return gain * (vec3(core) + tint * (halo + streak + 0.72*rays));
    }

    void main() {
      vec2 uv = gl_FragCoord.xy / uRes;
      vec2 screen = (gl_FragCoord.xy - 0.5*uRes) * uSpan/uRes.y;
      vec3 base = textureLod(disc, uv, 0.0).rgb;
      vec3 mist = 0.19 * textureLod(disc, uv, 3.0).rgb
                + 0.17 * textureLod(disc, uv, 5.0).rgb
                + 0.13 * textureLod(disc, uv, 6.0).rgb;
      base += (1.0-base) * mist * vec3(1.0,0.84,0.67);
      base *= 1.0 - 0.45*smoothstep(0.25,0.75,length(uv-0.5));
      vec3 light = flare(screen-image[0].xy, vec3(.13,.98,.91), image[0].z)
                 + flare(screen-image[1].xy, vec3(.18,.54,1.), image[1].z)
                 + flare(screen-image[2].xy, vec3(.7,.32,1.), image[2].z);
      colour = vec4(base*exp(-1.7*light) + light, 1.);
    }`;

  function program(source) {
    const p = gl.createProgram();
    for (const [type, src] of [[gl.VERTEX_SHADER, vertex], [gl.FRAGMENT_SHADER, source]]) {
      const shader = gl.createShader(type);
      gl.shaderSource(shader, src);
      gl.compileShader(shader);
      gl.attachShader(p, shader);
      gl.deleteShader(shader);
    }
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw Error(gl.getProgramInfoLog(p));
    return p;
  }
  const trace = program(kerrFragment), develop = program(expose);
  const buffer = gl.createFramebuffer(), disc = gl.createTexture();
  const location = gl.getUniformLocation(develop, 'image[0]');
  gl.bindTexture(gl.TEXTURE_2D, disc);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
  for (const axis of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T])
    gl.texParameteri(gl.TEXTURE_2D, axis, gl.CLAMP_TO_EDGE);

  function prepare(spin, span) {
    const w = canvas.width, h = canvas.height;
    gl.viewport(0, 0, w, h);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    gl.bindFramebuffer(gl.FRAMEBUFFER, buffer);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, disc, 0);
    const z1 = 1 + Math.cbrt(1-spin*spin) * (Math.cbrt(1+spin) + Math.cbrt(1-spin));
    const z2 = Math.sqrt(3*spin*spin + z1*z1);
    const isco = 3 + z2 - Math.sqrt((3-z1)*(3+z1+2*z2));
    for (const p of [develop, trace]) {
      gl.useProgram(p);
      gl.uniform2f(gl.getUniformLocation(p, 'uRes'), w, h);
      gl.uniform1f(gl.getUniformLocation(p, 'uSpan'), span);
    }
    gl.uniform1f(gl.getUniformLocation(trace, 'uIsco'), isco);
    gl.uniform1f(gl.getUniformLocation(trace, 'uSpin'), spin);
    gl.uniform1f(gl.getUniformLocation(trace, 'uInclination'), EchoRays.inclination);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.useProgram(develop);
  }
  function draw(rays, gains) {
    gl.uniform3fv(location, rays.flatMap((r,i) => [r.x, r.y, gains[i]]));
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }
  return {prepare, draw};
}
