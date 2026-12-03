// The Haven light wall: rows of tall thin light bars receding in perspective, in raw WebGL2.
// One instanced draw call, far rows first, no depth buffer and no post pass: each bar draws its
// own glow in its own quad, and its tube covers what is behind it, so an unlit bar is a black
// bar against the lit rows further back.
// Contract (do not change): mountWall(canvas) returns a dispose function.

// Distance of each row, far to near. Every row has the same pitch, so each one looks half as
// wide and twice as dense as the one in front of it: from straight ahead the bars line up
// like the marks on a ruler, and they slide apart as the camera drifts.
const ROWS = [40, 20, 10, 5];
const PITCH = 0.62; // world units between bars in a row
const TUBE = 0.04; // half-width of a tube
const HALO = 0.085; // width of the glow round it
const FOCUS = 6; // distance in focus: the far rows are a little soft
const DOF = 0.01;
const SEGMENTS = 16; // of a bar, bottom to top: the light is worked out at their joints
const BEAT = 60 / 128; // seconds; every period below is a whole number of beats

const VERT = `#version 300 es
precision highp float;
layout(location=0) in vec2 a_corner;  // x -1..1 across the bar, y 0..1 up the frame
layout(location=1) in vec4 a_bar;     // world x, world z, seed, row (0 nearest)
uniform vec3 u_cam;                   // camera x, camera z, yaw
uniform vec2 u_res;                   // drawing buffer size
uniform float u_lens;                 // focal length across the frame
uniform vec2 u_foot;                  // where up the frame the wall leaves black, and where it is fully lit
uniform float u_time;
out float v_u;
out float v_k;                        // how bright the bar is at this height
flat out vec4 v_shape;                // px: quad half-width, tube half-width, halo scale, edge softness
flat out vec4 v_tint;                 // rgb, and how much of a pixel the tube fills

const float TAU = 6.2831853;
const vec3 CYAN = vec3(0.357, 0.890, 1.0);
const vec3 PINK = vec3(1.0, 0.373, 0.753);

void main() {
  // the bars run past the top and the foot of the frame, so only x needs the perspective
  float depth = max(a_bar.y - u_cam.y, 0.5);
  float sx = ((a_bar.x - u_cam.x) / depth - u_cam.z) * u_lens;   // -1..1 across the frame
  float pxPerUnit = u_lens * u_res.x * 0.5 / depth;

  float coc = abs(1.0 / depth - 1.0 / ${FOCUS.toFixed(1)}) * ${DOF.toFixed(3)} * u_res.y;
  float tube = ${TUBE.toFixed(3)} * pxPerUnit;
  float w = max(tube, 0.7);           // a tube thinner than a pixel is drawn a pixel wide and dimmer
  float soft = max(coc, 0.75);
  float halo = ${HALO.toFixed(3)} * pxPerUnit + 0.5 * coc;
  float halfPx = halo * 3.2 + w + soft;  // no wider than the glow needs: every pixel of it is paid for

  float sy = a_corner.y;
  gl_Position = vec4(sx + a_corner.x * halfPx * 2.0 / u_res.x, sy * 2.0 - 1.0, 0.0, 1.0);
  v_u = a_corner.x;
  v_shape = vec4(halfPx, w, halo, soft);

  // cyan at the left of the frame running to pink at the right, wherever the camera is
  v_tint = vec4(mix(CYAN, PINK, smoothstep(-0.92, 0.92, sx)), tube / w * min(1.0, w / soft));

  // Two waves cross the frame, and each row further back answers a little later. Their crests
  // lean, so the light climbs the bars as it passes. Lit per vertex: the strip has enough of them.
  float t = u_time, row = a_bar.w;
  float a = 0.5 + 0.5 * sin(sx * 4.6 + row * 0.9 + sy * 2.8 - TAU * t / ${(8 * BEAT).toFixed(4)});
  float b = 0.5 + 0.5 * sin(-sx * 2.2 + row * 1.7 - sy * 1.5 + TAU * t / ${(24 * BEAT).toFixed(4)} + 1.3);
  float lum = 0.035 + 1.6 * pow(a, 2.4) * (0.3 + 0.7 * b);
  float breath = 0.92 + 0.08 * sin(TAU * t / ${(2 * BEAT).toFixed(4)});
  float far = pow(${ROWS[ROWS.length - 1].toFixed(1)} / a_bar.y, 0.42);
  // and the wall rises out of black at the foot of the frame
  v_k = lum * breath * far * (0.7 + 0.3 * a_bar.z) * smoothstep(u_foot.x, u_foot.y, sy);
}`;

const FRAG = `#version 300 es
precision highp float;
in float v_u;
in float v_k;
flat in vec4 v_shape;
flat in vec4 v_tint;
out vec4 o;

void main() {
  float d = abs(v_u) * v_shape.x;
  float body = v_tint.a * (1.0 - smoothstep(v_shape.y - v_shape.w, v_shape.y + v_shape.w, d));
  float edge = 1.0 - v_u * v_u;
  float h = max(d - v_shape.y, 0.0) / v_shape.z;
  // a tight glow on every lit tube, and a wide bloom that only the bright ones throw
  float glow = v_tint.a * edge * edge * (0.42 * exp(-1.6 * h) + 0.3 * v_k / (1.0 + h * h));
  float r = min(d / v_shape.y, 1.0);
  float tube = body * (1.0 - 0.25 * r * r);  // a little brighter down its middle, as a frosted tube is
  vec3 c = v_tint.rgb * (glow + tube) * v_k + vec3(tube * v_k * v_k * 0.4);
  // dithered, or the glow bands on black; and a tube is solid: unlit, it is a black bar in
  // front of the lit rows behind it
  float n = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
  o = vec4(c + (n - 0.5) / 255.0, body);
}`;

const noop = () => {};

export function mountWall(canvas: HTMLCanvasElement): () => void {
  const gl = canvas.getContext('webgl2', {
    alpha: false,
    antialias: false,
    depth: false,
    stencil: false,
  });
  if (!gl) return noop;

  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  let program: WebGLProgram | null = null;
  let vao: WebGLVertexArrayObject | null = null;
  let buffers: WebGLBuffer[] = [];
  let uni: Record<string, WebGLUniformLocation | null> = {};
  let count = 0;

  const build = (): boolean => {
    const compile = (type: number, src: string) => {
      const s = gl.createShader(type)!;
      gl.shaderSource(s, src);
      gl.compileShader(s);
      return s;
    };
    const vs = compile(gl.VERTEX_SHADER, VERT);
    const fs = compile(gl.FRAGMENT_SHADER, FRAG);
    program = gl.createProgram()!;
    gl.attachShader(program, vs);
    gl.attachShader(program, fs);
    gl.linkProgram(program);
    gl.deleteShader(vs);
    gl.deleteShader(fs);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
      gl.deleteProgram(program);
      program = null;
      return false;
    }
    for (const n of ['u_cam', 'u_lens', 'u_foot', 'u_res', 'u_time']) uni[n] = gl.getUniformLocation(program, n);

    // each row is as wide as the widest lens sees it, and no wider
    const list: number[] = [];
    ROWS.forEach((z, r) => {
      const n = Math.ceil((z * 0.8 + 3) / PITCH);
      for (let b = -n; b <= n; b++) {
        list.push(b * PITCH, z, Math.abs(Math.sin(r * 12.9898 + b * 78.233) * 43758.5453) % 1, ROWS.length - 1 - r);
      }
    });
    count = list.length / 4;
    const bars = new Float32Array(list);
    vao = gl.createVertexArray();
    gl.bindVertexArray(vao);
    const quad = gl.createBuffer()!;
    gl.bindBuffer(gl.ARRAY_BUFFER, quad);
    const strip: number[] = [];
    for (let i = 0; i <= SEGMENTS; i++) strip.push(-1, i / SEGMENTS, 1, i / SEGMENTS);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(strip), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    const inst = gl.createBuffer()!;
    gl.bindBuffer(gl.ARRAY_BUFFER, inst);
    gl.bufferData(gl.ARRAY_BUFFER, bars, gl.STATIC_DRAW);
    gl.enableVertexAttribArray(1);
    gl.vertexAttribPointer(1, 4, gl.FLOAT, false, 0, 0);
    gl.vertexAttribDivisor(1, 1);
    buffers = [quad, inst];

    gl.useProgram(program);
    gl.disable(gl.DEPTH_TEST);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.clearColor(0, 0, 0, 1);
    return true;
  };

  const free = () => {
    buffers.forEach((b) => gl.deleteBuffer(b));
    buffers = [];
    gl.deleteVertexArray(vao);
    gl.useProgram(null);
    gl.deleteProgram(program);
    vao = program = null;
  };

  if (!build()) {
    free();
    return noop;
  }

  // --- size: the canvas's CSS box times devicePixelRatio (at most 2) times a scale that
  // drops when frames run long
  let cssW = 0;
  let cssH = 0;
  let scale = 1;
  const fit = () => {
    const dpr = Math.min(devicePixelRatio || 1, 2) * scale;
    const w = Math.max(1, Math.round(cssW * dpr));
    const h = Math.max(1, Math.round(cssH * dpr));
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w;
      canvas.height = h;
    }
  };

  // --- camera
  let px = 0; // pointer, -1..1, eased
  let py = 0;
  let tx = 0;
  let ty = 0;
  const onPointer = (e: PointerEvent) => {
    tx = (e.clientX / innerWidth) * 2 - 1;
    ty = (e.clientY / innerHeight) * 2 - 1;
  };

  const draw = (t: number) => {
    if (!program || gl.isContextLost()) return;
    const w = canvas.width;
    const h = canvas.height;
    // a tall frame gets a wider lens than its shape gives it, or a phone would see four fat bars
    const lens = 1.34 * Math.pow(Math.max(1, h / w), 0.55);
    const sway = Math.sin((t * Math.PI * 2) / (64 * BEAT));

    gl.viewport(0, 0, w, h);
    gl.clear(gl.COLOR_BUFFER_BIT);
    // The camera does not follow the scroll: moving it forward as the page went by spread the bars sideways under
    // a page moving up, which he called weird. It stands where it stood half way through.
    gl.uniform3f(uni.u_cam, px * 0.5 + sway * 0.22, 0.7, px * 0.03);
    gl.uniform1f(uni.u_lens, lens);
    // a tall frame has its lettering lower down, so the light comes further down it
    const tall = Math.min(1, Math.max(0, h / w - 1));
    gl.uniform2f(uni.u_foot, 0.16 - 0.04 * tall + py * 0.03, 0.74 - 0.14 * tall + py * 0.03);
    gl.uniform2f(uni.u_res, w, h);
    gl.uniform1f(uni.u_time, t);
    gl.bindVertexArray(vao);
    gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, (SEGMENTS + 1) * 2, count);
  };

  // --- loop: runs only while the canvas is on screen and the tab is visible
  let raf = 0;
  let onScreen = false;
  let lost = false;
  let last = 0;
  // Seconds of animation shown so far; stops while paused. It starts on a frame with cyan at the
  // left, white in the middle and pink at the right, which is also the still for reduced motion.
  let clock = 1.25;
  let frames = 0;
  let span = 0; // seconds measured since the last look at the frame rate
  const times: number[] = []; // of the frames in them
  let adapt = true;
  let before = 0; // seconds a frame, and the scale, before the last step down
  let was = 1;

  const frame = (now: number) => {
    raf = requestAnimationFrame(frame);
    const real = Math.max(0, now - last) / 1000;
    const dt = Math.min(real, 0.1); // after a stall the wall carries on from where it was
    last = now;
    clock += dt;
    const ease = 1 - Math.exp(-dt * 3);
    px += (tx - px) * ease;
    py += (ty - py) * ease;
    // ponytail: the frame interval stands in for GPU time and the scale never climbs back;
    // use EXT_disjoint_timer_query_webgl2 if that ever matters
    if (adapt && ++frames > 8) {
      // the first frames after a start or a change of size are not typical
      span += real;
      times.push(real);
      if (span > 1) {
        const mid = times.sort((a, b) => a - b)[times.length >> 1]; // the median: one stall is not a slow GPU
        span = times.length = 0;
        if (mid <= 0.021) before = 0;
        else if (before && mid > before * 0.9) {
          // fewer pixels did not buy time, so it is not the GPU (a 30 Hz power-saving mode, a busy page)
          scale = was;
          adapt = false;
        } else if (scale > 0.5) {
          before = mid;
          was = scale;
          scale = Math.max(0.5, scale * 0.8);
          frames = 0;
        }
      }
    }
    fit(); // also catches a change of devicePixelRatio
    draw(clock);
  };
  const still = () => {
    fit();
    draw(clock);
  };
  const sync = () => {
    cancelAnimationFrame(raf);
    raf = 0;
    if (lost || !cssW || !cssH) return;
    if (reduced.matches) return still();
    if (onScreen && !document.hidden) {
      last = performance.now();
      frames = span = times.length = 0;
      raf = requestAnimationFrame(frame);
    }
  };

  const ro = new ResizeObserver((entries) => {
    const box = entries[entries.length - 1].contentRect;
    cssW = box.width;
    cssH = box.height;
    still(); // resizing clears the canvas, and this runs after the frame's draw
    if (!raf) sync();
  });
  const io = new IntersectionObserver((entries) => {
    onScreen = entries[entries.length - 1].isIntersecting;
    sync();
  });
  const onLost = (e: Event) => {
    e.preventDefault();
    lost = true;
    sync();
  };
  const onRestored = () => {
    lost = !build();
    sync();
  };

  ro.observe(canvas);
  io.observe(canvas);
  canvas.addEventListener('webglcontextlost', onLost);
  canvas.addEventListener('webglcontextrestored', onRestored);
  document.addEventListener('visibilitychange', sync);
  reduced.addEventListener('change', sync);
  addEventListener('pointermove', onPointer, { passive: true });

  return () => {
    cancelAnimationFrame(raf);
    raf = 0;
    lost = true;
    ro.disconnect();
    io.disconnect();
    canvas.removeEventListener('webglcontextlost', onLost);
    canvas.removeEventListener('webglcontextrestored', onRestored);
    document.removeEventListener('visibilitychange', sync);
    reduced.removeEventListener('change', sync);
    removeEventListener('pointermove', onPointer);
    free();
  };
}
