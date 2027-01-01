// Static plate for the echo renderer, adapted from assets/kerr-black-hole.html.
const kerrFragment = `#version 300 es
precision highp float;

uniform vec2 uRes;
uniform float uSpan, uSpin, uInclination, uIsco;
out vec4 colour;

float hash(vec3 p) {
    p = fract(p * vec3(443.897, 441.423, 437.195));
    p += dot(p, p.yzx + 19.19);
    return fract((p.x + p.y) * p.z);
}

float noise3(vec3 p) {
    vec3 i = floor(p), f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(
        mix(mix(hash(i), hash(i+vec3(1,0,0)), f.x),
            mix(hash(i+vec3(0,1,0)), hash(i+vec3(1,1,0)), f.x), f.y),
        mix(mix(hash(i+vec3(0,0,1)), hash(i+vec3(1,0,1)), f.x),
            mix(hash(i+vec3(0,1,1)), hash(i+vec3(1,1,1)), f.x), f.y), f.z);
}

vec3 stars(vec3 n) {
    vec3 p = n * 146.0, cell = floor(p);
    float h = hash(cell);
    float d = length(p - normalize(cell + 0.5) * 146.0);
    float star = smoothstep(0.983, 1.0, h) * exp(-23.0 * d * d);
    float dust = noise3(n * 5.8) * exp(-4.0 * abs(n.z + 0.25 * n.y));
    return vec3(0.012, 0.021, 0.042) * (0.50 + 1.8 * dust)
         + mix(vec3(0.62, 0.78, 1.0), vec3(1.0, 0.86, 0.72), fract(h * 588.0)) * star * 0.72;
}

// A thin, illustrative disc. Radial structure winds into sheared filaments.
float gas(float r, float phi, float xi) {
    float x = log(r);
    vec2 p = vec2(cos(phi), sin(phi));
    float warp = noise3(vec3(x * 7.0, p * 2.4)) - 0.5;
    vec3 q = vec3(x * 28.0 + 1.8 * warp, p * 2.3);
    float n = 0.48 * noise3(q) + 0.28 * noise3(2.12 * q)
            + 0.17 * noise3(4.71 * q) + 0.07 * noise3(10.1 * q);
    float spiral = sin(71.0 * x + 2.0 * phi + 6.0 * warp);
    float filaments = exp(4.6 * (n - 0.5) + 0.23 * spiral);

    float r32 = r * sqrt(r);
    float g = sqrt(max(1.0 - 3.0 / r + 2.0 * uSpin / r32, 0.0))
              / (1.0 + (uSpin - xi) / r32);
    float env = smoothstep(uIsco, max(uIsco, 2.8) + 3.8, r) * (1.0 - smoothstep(12.0, 24.0, r));
    return 0.62 * env * pow((4.7 + 0.5 * uIsco) / r, 3.6) * filaments * pow(g, 1.35);
}

// Evolve u=1/r together with a unit direction n whose z component is cos(theta).
// Removing the frame-dragging rotation from n avoids a pole in dphi/dtau.
vec4 acceleration(vec4 q, float B, float K, float a2, float eta) {
    float u = q.x;
    float u2 = u * (-B + u * (3.0 * K - 2.0 * a2 * eta * u));
    vec3 n2 = -(B + a2 + 2.0 * a2 * q.w * q.w) * q.yzw;
    n2.z += a2 * q.w;
    return vec4(u2, n2);
}

float drag(float u, float a, float xi) {
    return -a * u * (2.0 - a * xi * u) / max(1.0 - 2.0 * u + a*a*u*u, 0.0001);
}

void main() {
    vec2 screen = (gl_FragCoord.xy - 0.5 * uRes) * uSpan / uRes.y;
    float alpha = screen.x, beta = screen.y;
    float s = sin(uInclination), c = cos(uInclination);
    float a = uSpin, a2 = a * a, xi = -alpha * s;
    float eta = beta * beta + (alpha * alpha - a2) * c * c;
    float K = eta + (xi - a) * (xi - a);
    float B = eta + xi * xi - a2;
    float horizon = 1.0 / (1.0 + sqrt(1.0 - a2));

    // Highlight the critical curve where the radial potential has a double root.
    // Its minimum crosses zero here. Normalising by the screen gradient keeps
    // this illustrative rim pixel-thin even when the higher images are unresolved.
    float root = 3.0*K + sqrt(max(9.0*K*K - 8.0*a2*eta*B, 0.0));
    float uc = clamp(2.0*B / max(0.001, root), 0.0, horizon);
    float potential = 1.0 - uc*uc*(B - uc*(2.0*K - a2*eta*uc));
    float dist = potential / max(length(vec2(dFdx(potential), dFdy(potential))), 1e-7);
    float line = exp(-1.1 * dist * dist) + 0.24 * exp(-0.10 * dist * dist);

    float u = 1.0 / 80.0;
    float du = sqrt(max(0.0, 1.0 - u*u*(B - u*(2.0*K - a2*eta*u))));
    vec4 q = vec4(u, s, 0.0, c);
    vec4 v = vec4(du, -c * beta, alpha, s * beta);
    float twist = 0.0, intensity = 0.0, transmittance = 1.0;
    float h = 0.114 / max(length(screen), 2.8);
    vec3 sky = vec3(0.0);

    for (int j = 0; j < 180; j++) {
        // Fourth-order Runge-Kutta-Nystrom step in Mino time.
        vec4 k1 = acceleration(q, B, K, a2, eta);
        vec4 mid = q + 0.5*h*v + 0.125*h*h*k1;
        vec4 k2 = acceleration(mid, B, K, a2, eta);
        vec4 k3 = acceleration(q + h*v + 0.5*h*h*k2, B, K, a2, eta);
        vec4 end = q + h*v + h*h*(k1 + 2.0*k2)/6.0;
        float turn = h * drag(mid.x, a, xi);
        if (q.w * end.w <= 0.0) {
            float f = abs(q.w) / max(abs(q.w) + abs(end.w), 1e-8);
            vec4 hit = mix(q, end, f) - 0.5*h*h*f*(1.0-f)*k2;
            if (hit.x > 1.0/24.0 && hit.x < 1.0/uIsco) {
                float phi = atan(hit.z, hit.y) + twist + f * turn;
                float light = gas(1.0/hit.x, phi, xi);
                intensity += transmittance * light;
                transmittance *= exp(-2.2 * light);
            }
        }
        twist += turn;
        if (end.x >= horizon) break;
        if (end.x <= 0.0) {
            vec3 n = normalize(mix(q.yzw, end.yzw, q.x/(q.x-end.x)));
            float ct = cos(twist), st = sin(twist);
            n.xy = mat2(ct, st, -st, ct) * n.xy;
            sky = stars(n) * transmittance;
            break;
        }
        q = end;
        v += h*(k1 + 4.0*k2 + k3)/6.0;
    }

    // Display-referred amber grade with a soft shoulder for the brightest gas.
    intensity += (0.4 + 0.6 * transmittance) * line * 1.3;
    vec3 rgb = 1.0 - exp(-vec3(1.95, 0.7, 0.23) * intensity);
    colour = vec4(sky + pow(rgb, vec3(0.72)), 1.0);
}`;
