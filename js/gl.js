"use strict";
// A small WebGL2 toolkit for the chase: matrices, shaders, meshes built each frame, and a
// post-process (bloom, tone mapping, vignette, the slow-motion look). No libraries.
(function () {
  // --- 4x4 matrices, column-major (as WebGL wants them) ---------------------------
  const m4 = {
    perspective(fovy, aspect, near, far) {
      const f = 1 / Math.tan(fovy / 2), nf = 1 / (near - far);
      return new Float32Array([f / aspect, 0, 0, 0, 0, f, 0, 0, 0, 0, (far + near) * nf, -1, 0, 0, 2 * far * near * nf, 0]);
    },
    look_at(eye, at, up) {
      let zx = eye[0] - at[0], zy = eye[1] - at[1], zz = eye[2] - at[2];
      let l = Math.hypot(zx, zy, zz); zx /= l; zy /= l; zz /= l;
      let xx = up[1] * zz - up[2] * zy, xy = up[2] * zx - up[0] * zz, xz = up[0] * zy - up[1] * zx;
      l = Math.hypot(xx, xy, xz); xx /= l; xy /= l; xz /= l;
      const yx = zy * xz - zz * xy, yy = zz * xx - zx * xz, yz = zx * xy - zy * xx;
      return new Float32Array([xx, yx, zx, 0, xy, yy, zy, 0, xz, yz, zz, 0,
        -(xx * eye[0] + xy * eye[1] + xz * eye[2]), -(yx * eye[0] + yy * eye[1] + yz * eye[2]),
        -(zx * eye[0] + zy * eye[1] + zz * eye[2]), 1]);
    },
    mul(a, b) {
      const o = new Float32Array(16);
      for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) {
        o[c * 4 + r] = a[r] * b[c * 4] + a[4 + r] * b[c * 4 + 1] + a[8 + r] * b[c * 4 + 2] + a[12 + r] * b[c * 4 + 3];
      }
      return o;
    },
    invert(m) {
      const inv = new Float32Array(16);
      const [a00, a01, a02, a03, a10, a11, a12, a13, a20, a21, a22, a23, a30, a31, a32, a33] = m;
      const b00 = a00 * a11 - a01 * a10, b01 = a00 * a12 - a02 * a10, b02 = a00 * a13 - a03 * a10,
            b03 = a01 * a12 - a02 * a11, b04 = a01 * a13 - a03 * a11, b05 = a02 * a13 - a03 * a12,
            b06 = a20 * a31 - a21 * a30, b07 = a20 * a32 - a22 * a30, b08 = a20 * a33 - a23 * a30,
            b09 = a21 * a32 - a22 * a31, b10 = a21 * a33 - a23 * a31, b11 = a22 * a33 - a23 * a32;
      const det = 1 / (b00 * b11 - b01 * b10 + b02 * b09 + b03 * b08 - b04 * b07 + b05 * b06);
      inv[0] = (a11 * b11 - a12 * b10 + a13 * b09) * det; inv[1] = (a02 * b10 - a01 * b11 - a03 * b09) * det;
      inv[2] = (a31 * b05 - a32 * b04 + a33 * b03) * det; inv[3] = (a22 * b04 - a21 * b05 - a23 * b03) * det;
      inv[4] = (a12 * b08 - a10 * b11 - a13 * b07) * det; inv[5] = (a00 * b11 - a02 * b08 + a03 * b07) * det;
      inv[6] = (a32 * b02 - a30 * b05 - a33 * b01) * det; inv[7] = (a20 * b05 - a22 * b02 + a23 * b01) * det;
      inv[8] = (a10 * b10 - a11 * b08 + a13 * b06) * det; inv[9] = (a01 * b08 - a00 * b10 - a03 * b06) * det;
      inv[10] = (a30 * b04 - a31 * b02 + a33 * b00) * det; inv[11] = (a21 * b02 - a20 * b04 - a23 * b00) * det;
      inv[12] = (a11 * b07 - a10 * b09 - a12 * b06) * det; inv[13] = (a00 * b09 - a01 * b07 + a02 * b06) * det;
      inv[14] = (a31 * b01 - a30 * b03 - a32 * b00) * det; inv[15] = (a20 * b03 - a21 * b01 + a22 * b00) * det;
      return inv;
    },
  };

  function shader(gl, vs, fs) {
    const make = (type, src) => {
      const s = gl.createShader(type);
      gl.shaderSource(s, "#version 300 es\nprecision highp float;\n" + src);
      gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s) + "\n" + src);
      return s;
    };
    const p = gl.createProgram();
    gl.attachShader(p, make(gl.VERTEX_SHADER, vs));
    gl.attachShader(p, make(gl.FRAGMENT_SHADER, fs));
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
    const u = {};
    const n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS);
    for (let i = 0; i < n; i++) {
      const info = gl.getActiveUniform(p, i);
      u[info.name.replace(/\[0\]$/, "")] = gl.getUniformLocation(p, info.name);
    }
    return { p, u };
  }

  // A vertex buffer filled again each frame: layout is [[name, floats], ...], interleaved.
  class Batch {
    constructor(gl, prog, layout, mode) {
      this.gl = gl; this.prog = prog; this.mode = mode ?? gl.TRIANGLES; this.layout = layout;
      this.stride = layout.reduce((s, [, n]) => s + n, 0);
      this.data = new Float32Array(this.stride * 4096);
      this.n = 0;
      this.vao = gl.createVertexArray();
      this.buf = gl.createBuffer();
      gl.bindVertexArray(this.vao);
      gl.bindBuffer(gl.ARRAY_BUFFER, this.buf);
      let off = 0;
      for (const [name, size] of layout) {
        const loc = gl.getAttribLocation(prog.p, name);
        if (loc >= 0) {
          gl.enableVertexAttribArray(loc);
          gl.vertexAttribPointer(loc, size, gl.FLOAT, false, this.stride * 4, off * 4);
        }
        off += size;
      }
      gl.bindVertexArray(null);
    }
    clear() { this.n = 0; }
    // Make room for k more vertices; returns the float offset to write at.
    room(k) {
      const need = (this.n + k) * this.stride;
      if (need > this.data.length) {
        const bigger = new Float32Array(Math.max(need, this.data.length * 2));
        bigger.set(this.data);
        this.data = bigger;
      }
      const at = this.n * this.stride;
      this.n += k;
      return at;
    }
    // For something that never changes: sent to the card once, then only drawn.
    upload() {
      const gl = this.gl;
      gl.bindBuffer(gl.ARRAY_BUFFER, this.buf);
      gl.bufferData(gl.ARRAY_BUFFER, this.data.subarray(0, this.n * this.stride), gl.STATIC_DRAW);
      this.data = null;
    }
    redraw() { this.gl.bindVertexArray(this.vao); this.gl.drawArrays(this.mode, 0, this.n); this.gl.bindVertexArray(null); }
    vertex(...v) { const at = this.room(1); this.data.set(v, at); }
    draw() {
      if (!this.n) return;
      const gl = this.gl;
      gl.bindVertexArray(this.vao);
      gl.bindBuffer(gl.ARRAY_BUFFER, this.buf);
      // (kept: the same as last time, so it is there already)
      if (!this.kept) gl.bufferData(gl.ARRAY_BUFFER, this.data.subarray(0, this.n * this.stride), gl.STREAM_DRAW);
      gl.drawArrays(this.mode, 0, this.n);
      gl.bindVertexArray(null);
    }
  }

  // --- render targets and the post-process -----------------------------------------
  function target(gl, w, h, { float = false, depth = false, samples = 0 } = {}) {
    const fb = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
    const fmt = float ? gl.RGBA16F : gl.RGBA8;
    let tex = null, color = null, depthRb = null;
    if (samples) {
      color = gl.createRenderbuffer();
      gl.bindRenderbuffer(gl.RENDERBUFFER, color);
      gl.renderbufferStorageMultisample(gl.RENDERBUFFER, samples, fmt, w, h);
      gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.RENDERBUFFER, color);
    } else {
      tex = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.texImage2D(gl.TEXTURE_2D, 0, fmt, w, h, 0, gl.RGBA, float ? gl.HALF_FLOAT : gl.UNSIGNED_BYTE, null);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
    }
    if (depth) {
      depthRb = gl.createRenderbuffer();
      gl.bindRenderbuffer(gl.RENDERBUFFER, depthRb);
      if (samples) gl.renderbufferStorageMultisample(gl.RENDERBUFFER, samples, gl.DEPTH_COMPONENT24, w, h);
      else gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT24, w, h);
      gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, depthRb);
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    return { fb, tex, color, depthRb, w, h };
  }
  function free(gl, t) {
    if (!t) return;
    gl.deleteFramebuffer(t.fb);
    if (t.tex) gl.deleteTexture(t.tex);
    if (t.color) gl.deleteRenderbuffer(t.color);
    if (t.depthRb) gl.deleteRenderbuffer(t.depthRb);
  }

  const QUAD_VS = `
    in vec2 a_pos; out vec2 v_uv;
    void main() { v_uv = a_pos * 0.5 + 0.5; gl_Position = vec4(a_pos, 0.0, 1.0); }`;
  // (a colour that is no number, from some graphics chip's arithmetic, would be spread by the blur
  // until the whole picture is black: it counts as dark instead, and nothing is brighter than 64)
  const SAFE = `
    float safe1(float v) { return v >= 0.0 ? min(v, 64.0) : 0.0; }
    vec3 safe(vec3 c) { return vec3(safe1(c.r), safe1(c.g), safe1(c.b)); }`;
  const BRIGHT_FS = SAFE + `
    uniform sampler2D u_src; uniform float u_threshold; in vec2 v_uv; out vec4 o;
    void main() {
      vec3 c = safe(texture(u_src, v_uv).rgb);
      float l = max(c.r, max(c.g, c.b));
      o = vec4(c * smoothstep(u_threshold, u_threshold + 0.5, l), 1.0);
    }`;
  const BLUR_FS = `
    uniform sampler2D u_src; uniform vec2 u_step; in vec2 v_uv; out vec4 o;
    void main() {
      vec3 c = texture(u_src, v_uv).rgb * 0.2270270270;
      c += (texture(u_src, v_uv + u_step * 1.3846153846).rgb + texture(u_src, v_uv - u_step * 1.3846153846).rgb) * 0.3162162162;
      c += (texture(u_src, v_uv + u_step * 3.2307692308).rgb + texture(u_src, v_uv - u_step * 3.2307692308).rgb) * 0.0702702703;
      o = vec4(c, 1.0);
    }`;
  const FINAL_FS = SAFE + `
    uniform sampler2D u_scene; uniform sampler2D u_bloom0; uniform sampler2D u_bloom1; uniform sampler2D u_bloom2;
    uniform float u_slow; uniform float u_time; uniform float u_flash; uniform float u_hurt; uniform vec2 u_res; uniform float u_day;
    in vec2 v_uv; out vec4 o;
    float hash(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
    vec3 aces(vec3 x) { return clamp((x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14), 0.0, 1.0); }
    void main() {
      vec2 uv = v_uv;
      vec2 d = uv - 0.5;
      // In slow motion the colours split a little toward the edges.
      float ab = 0.0025 + 0.006 * u_slow;
      vec3 c;
      c.r = texture(u_scene, uv + d * ab).r;
      c.g = texture(u_scene, uv).g;
      c.b = texture(u_scene, uv - d * ab).b;
      c = safe(c);
      vec3 bloom = texture(u_bloom0, uv).rgb * 0.9 + texture(u_bloom1, uv).rgb * 0.8 + texture(u_bloom2, uv).rgb * 0.9;
      // (the glow evens out where it is already strong, so that it does not hide the road)
      bloom = safe(bloom);
      c += bloom * 0.5 / (1.0 + 0.45 * max(bloom.r, max(bloom.g, bloom.b)));
      c = aces(c * mix(1.1, 1.5, u_day));
      // Slow motion: the colour drains toward a cold green, the code's own.
      float l = dot(c, vec3(0.299, 0.587, 0.114));
      c = mix(c, vec3(l * 0.55, l * 1.1, l * 0.75), u_slow * 0.55);
      c += u_flash * 0.7 * vec3(1.0, 0.92, 0.8);
      c = mix(c, c * vec3(1.6, 0.35, 0.35), u_hurt * 0.5);
      float vig = 1.0 - smoothstep(0.25, 0.95, length(d * vec2(1.15, 1.0)) * (1.0 + 0.5 * u_slow));
      c *= mix(1.0, vig, mix(0.8, 0.3, u_day));
      c *= mix(0.94, 0.98, u_day) + mix(0.06, 0.02, u_day) * sin(uv.y * u_res.y * 3.14159);              // faint scan lines
      c += (hash(uv * u_res + u_time) - 0.5) * 0.035;                   // film grain
      o = vec4(c, 1.0);
    }`;

  class Post {
    constructor(gl) {
      this.gl = gl;
      this.float = !!(gl.getExtension("EXT_color_buffer_float") || gl.getExtension("EXT_color_buffer_half_float"));
      this.samples = 4;
      gl.getExtension("OES_texture_float_linear");
      this.bright = shader(gl, QUAD_VS, BRIGHT_FS);
      this.blur = shader(gl, QUAD_VS, BLUR_FS);
      this.final = shader(gl, QUAD_VS, FINAL_FS);
      this.quad = gl.createVertexArray();
      gl.bindVertexArray(this.quad);
      const b = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, b);
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
      for (const p of [this.bright, this.blur, this.final]) {
        const loc = gl.getAttribLocation(p.p, "a_pos");
        gl.enableVertexAttribArray(loc);
        gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
      }
      gl.bindVertexArray(null);
      this.w = this.h = 0;
    }
    resize(w, h) {
      if (w === this.w && h === this.h) return;
      const gl = this.gl;
      for (const t of [this.msaa, this.scene, ...(this.levels || []).flat()]) free(gl, t);
      this.w = w; this.h = h;
      const samples = Math.min(this.samples, gl.getParameter(gl.MAX_SAMPLES));
      this.msaa = target(gl, w, h, { float: this.float, depth: true, samples });
      this.scene = target(gl, w, h, { float: this.float });
      this.levels = [2, 4, 8].map((k) => {
        const lw = Math.max(1, Math.floor(w / k)), lh = Math.max(1, Math.floor(h / k));
        return [target(gl, lw, lh, { float: this.float }), target(gl, lw, lh, { float: this.float })];
      });
    }
    // Is there a picture? The brightest of the glow (there is always some), or null if it cannot say.
    glowing() {
      const gl = this.gl, l = this.levels && this.levels[2][0];
      if (!l || !this.float) return null;
      gl.bindFramebuffer(gl.FRAMEBUFFER, l.fb);
      const px = new Float32Array(l.w * l.h * 4);
      gl.readPixels(0, 0, l.w, l.h, gl.RGBA, gl.FLOAT, px);
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      let most = 0;
      for (let i = 0; i < px.length; i++) if (i % 4 < 3) { if (!(px[i] >= 0)) return NaN; most = Math.max(most, px[i]); }
      return most;
    }
    begin() {
      const gl = this.gl;
      gl.bindFramebuffer(gl.FRAMEBUFFER, this.msaa.fb);
      gl.viewport(0, 0, this.w, this.h);
    }
    pass(prog, dst, src, set) {
      const gl = this.gl;
      gl.bindFramebuffer(gl.FRAMEBUFFER, dst ? dst.fb : null);
      gl.viewport(0, 0, dst ? dst.w : this.w, dst ? dst.h : this.h);
      gl.useProgram(prog.p);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, src.tex);
      gl.uniform1i(prog.u.u_src ?? prog.u.u_scene, 0);
      if (set) set(prog.u);
      gl.bindVertexArray(this.quad);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    }
    end(fx) {
      const gl = this.gl;
      gl.disable(gl.DEPTH_TEST);
      gl.disable(gl.BLEND);
      gl.bindFramebuffer(gl.READ_FRAMEBUFFER, this.msaa.fb);
      gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, this.scene.fb);
      gl.blitFramebuffer(0, 0, this.w, this.h, 0, 0, this.w, this.h, gl.COLOR_BUFFER_BIT, gl.LINEAR);
      let src = this.scene;
      this.levels.forEach(([a, b], i) => {
        if (i === 0) this.pass(this.bright, a, src, (u) => gl.uniform1f(u.u_threshold, 0.7 + 0.65 * (fx.day || 0)));
        else this.pass(this.blur, a, src, (u) => gl.uniform2f(u.u_step, 0.5 / src.w, 0));
        this.pass(this.blur, b, a, (u) => gl.uniform2f(u.u_step, 1 / a.w, 0));
        this.pass(this.blur, a, b, (u) => gl.uniform2f(u.u_step, 0, 1 / a.h));
        this.pass(this.blur, b, a, (u) => gl.uniform2f(u.u_step, 1.6 / a.w, 0));
        this.pass(this.blur, a, b, (u) => gl.uniform2f(u.u_step, 0, 1.6 / a.h));
        src = a;
      });
      this.pass(this.final, null, this.scene, (u) => {
        this.levels.forEach(([a], i) => {
          gl.activeTexture(gl.TEXTURE1 + i);
          gl.bindTexture(gl.TEXTURE_2D, a.tex);
          gl.uniform1i(u["u_bloom" + i], 1 + i);
        });
        gl.uniform1f(u.u_slow, fx.slow);
        gl.uniform1f(u.u_time, fx.time % 100);
        gl.uniform1f(u.u_flash, fx.flash);
        gl.uniform1f(u.u_hurt, fx.hurt);
        gl.uniform1f(u.u_day, fx.day || 0);
        gl.uniform2f(u.u_res, this.w, this.h);
      });
      gl.activeTexture(gl.TEXTURE0);
    }
  }

  MR.gl = { m4, shader, Batch, target, Post };
})();
