const SHADER = `
precision highp float;
uniform vec2 size; uniform float clock, song, singer, key, lake, middle, swing, shown;
uniform sampler2D sound;

float hash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + 1.), f.x), f.y);
}
float cloud(vec2 p) { float v = 0., a = .5; for (int i = 0; i < 5; i++) { v += a * noise(p); p = p * 2.03 + 7.1; a *= .5; } return v; }
vec2 loudness(float x) { return texture2D(sound, vec2(fract((song + (x - .5) * shown) / 15.), .5)).ra; }

vec3 curtain(vec2 at, float turn, float loud, vec3 low, vec3 high) {
  float hem = middle + sin(at.x * 4.2 + clock * .35 + turn) * swing + (cloud(vec2(at.x * 5. + turn, clock * .12)) - .5) * size.y * .06;
  float up = (hem - at.y) / (size.y * (.16 + .34 * loud));
  float rays = .35 + .9 * pow(noise(vec2(at.x * size.x / 15. + turn * 9. + sin(up * 2.) * .7, clock * .5)), 1.6) + .35 * noise(vec2(at.x * size.x / 60. - clock * .3, turn));
  float light = smoothstep(-.07, .03, up) * exp(-max(up, 0.) * 2.6) * rays * (.18 + loud);
  return mix(low, high, clamp(up * 1.5, 0., 1.)) * light;
}

float ridge(float x, float seed, float rough) { return cloud(vec2(x * rough + seed, seed)); }

vec3 sky(vec2 px) {
  vec2 at = vec2(px.x / size.x, px.y);
  float wide = size.x / size.y, x = at.x * wide, high = clamp(1. - px.y / lake, 0., 1.);
  float low = max(-key, 0.), bright = max(key, 0.);
  vec3 night = mix(mix(vec3(.012, .055, .075), vec3(.03, .025, .085), low), vec3(.09, .05, .13), bright);
  vec3 glow = mix(mix(vec3(.07, .27, .29), vec3(.19, .12, .33), low), vec3(.86, .36, .3), bright);
  vec3 c = mix(glow, night, pow(high, .55)) + (cloud(vec2(x * 2.2 + clock * .012, px.y / size.y * 5.)) - .5) * .035;

  vec2 cell = px / 26.; vec2 id = floor(cell);
  float star = hash(id);
  if (star > .87) {
    vec2 spot = fract(cell) - .5 - (vec2(hash(id + 3.), hash(id + 9.)) - .5) * .7;
    c += vec3(1., .93, .8) * smoothstep(.075, .0, length(spot)) * high * (.55 + .45 * sin(clock * (.6 + star * 2.) + star * 90.)) * (1. - bright * .6);
  }

  vec2 moon = vec2(wide > 1. ? wide * .79 : wide * .8, wide > 1. ? .21 : .13), from = vec2(x, px.y / size.y) - moon;
  float far = length(from), disc = wide > 1. ? .078 : .05;
  c += vec3(1., .82, .58) * (.2 * exp(-far * 5.) + .2 * exp(-max(far - disc, 0.) * 26.));
  float face = smoothstep(disc, disc - .003, far);
  c = mix(c, vec3(1., .91, .74) * (.78 + .34 * cloud(from * 26. + 3.)), face);

  vec2 loud = loudness(at.x);
  c += curtain(vec2(at.x, px.y), 2., loud.y * .75, vec3(.12, .74, .6), vec3(.05, .24, .42)) * .62;
  c += curtain(vec2(at.x, px.y), 0., loud.x, mix(mix(vec3(1., .33, .2), vec3(.95, .17, .42), low), vec3(1., .66, .22), bright), vec3(.62, .1, .42)) * singer * 1.15;

  for (int i = 0; i < 3; i++) {
    float n = float(i), top = lake - size.y * ((.2 - n * .055) * pow(ridge(x + n * 5., 3.7 + n * 8.3, 1.5 + n * .9), 1.25) * 1.7 + .012);
    float land = smoothstep(-1.2, 1.2, px.y - top);
    vec3 rock = mix(glow * .6, vec3(.01, .04, .05), .3 + n * .28);
    rock = mix(rock, glow * 1.05, smoothstep(lake - size.y * .1, lake, px.y) * (.85 - n * .2));
    c = mix(c, rock, land);
  }
  return c;
}

void main() {
  vec2 px = vec2(gl_FragCoord.x, size.y - gl_FragCoord.y);
  vec3 c;
  if (px.y < lake) c = sky(px);
  else {
    float deep = (px.y - lake) / (size.y - lake);
    float wave = (noise(vec2(px.x / size.y * 9., (px.y - lake) / (2. + deep * 26.) - clock * .7)) - .5);
    vec2 back = vec2(px.x + wave * (5. + deep * 90.), lake - (px.y - lake) * .92 + wave * 26. * deep);
    c = sky(clamp(back, vec2(1), vec2(size.x - 1., lake - 1.))) * mix(.62, .1, pow(deep, .6));
    float beam = (px.x / size.x - (size.x > size.y ? .79 : .8)) * size.x / size.y / (.05 + deep * .22);
    c += vec3(1., .78, .5) * exp(-beam * beam) * (.14 + 1.1 * smoothstep(.02, .3, wave)) * (1. - smoothstep(.1, .85, deep)) * .62;
    c += mix(vec3(.05, .16, .17), vec3(.3, .17, .1), max(key, 0.)) * pow(1. - deep, 5.);
    c += vec3(.02, .055, .06) * (1. - deep) + smoothstep(.36, .5, wave) * vec3(.05, .08, .08) * (1. - deep);
    c = mix(c, vec3(.012, .043, .055), smoothstep(.35, 1., deep));
  }
  c = 1. - exp(-c * 1.35);
  gl_FragColor = vec4(c + (hash(gl_FragCoord.xy + fract(clock)) - .5) / 90., 1);
}`;

/** The night behind the strings. The singer's northern lights are the clip's real loudness, and the key changes the hour. Returns null without WebGL. */
export function makeSky(canvas, voice, music) {
  const gl = canvas.getContext("webgl", { antialias: false, powerPreference: "low-power" });
  if (!gl) return null;
  const program = gl.createProgram();
  for (const [kind, source] of [[gl.VERTEX_SHADER, "attribute vec2 p; void main() { gl_Position = vec4(p, 0, 1); }"], [gl.FRAGMENT_SHADER, SHADER]]) {
    const shader = gl.createShader(kind);
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    gl.attachShader(program, shader);
  }
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) return null;
  gl.useProgram(program);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0);
  gl.bindAttribLocation(program, 0, "p");
  gl.vertexAttribPointer(gl.getAttribLocation(program, "p"), 2, gl.FLOAT, false, 0, 0);

  const pixels = new Uint8Array(voice.length * 2);
  voice.forEach((v, i) => { pixels[i * 2] = v * 255; pixels[i * 2 + 1] = music[i] * 255; });
  gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
  gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.LUMINANCE_ALPHA, voice.length, 1, 0, gl.LUMINANCE_ALPHA, gl.UNSIGNED_BYTE, pixels);
  for (const [name, value] of [[gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE], [gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR]]) gl.texParameteri(gl.TEXTURE_2D, name, value);

  const place = {};
  for (const name of ["clock", "song", "singer", "key", "lake", "middle", "swing", "shown"]) place[name] = gl.getUniformLocation(program, name);
  const size = gl.getUniformLocation(program, "size");
  return (width, height, values) => {
    if (canvas.width !== Math.round(width) || canvas.height !== Math.round(height)) {
      canvas.width = Math.round(width);
      canvas.height = Math.round(height);
      gl.viewport(0, 0, canvas.width, canvas.height);
    }
    gl.uniform2f(size, canvas.width, canvas.height);
    for (const name in place) gl.uniform1f(place[name], values[name]);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  };
}
