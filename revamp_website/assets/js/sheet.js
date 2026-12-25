/* HaptiBraille: embossed Braille paper in 3D (three.js r149, global THREE).
   <div class="sheet3d" data-cells="3456 1" data-play>  fixed cells, dots rise in order when seen
   <div class="sheet3d" data-sync="try">               follows the instrument with id "try"
   Real proportions in millimetres: dot 1.5 mm wide, 2.5 mm apart, cells 6.2 mm apart.
   Without WebGL nothing happens and the flat Braille stays. */
(function () {
  "use strict";
  if (!window.THREE) return;
  var THREE = window.THREE;

  function hasWebGL() {
    try { var c = document.createElement("canvas"); return !!(c.getContext("webgl2") || c.getContext("webgl")); }
    catch (e) { return false; }
  }
  var sheets = document.querySelectorAll(".sheet3d");
  if (!sheets.length || !hasWebGL()) return;
  document.documentElement.classList.add("has-3d");

  var reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  var LETTERS = {
    a: "1", b: "12", c: "14", d: "145", e: "15", f: "124", g: "1245", h: "125",
    i: "24", j: "245", k: "13", l: "123", m: "134", n: "1345", o: "135", p: "1234",
    q: "12345", r: "1235", s: "234", t: "2345", u: "136", v: "1236", w: "2456",
    x: "1346", y: "13456", z: "1356"
  };
  var DOT = 2.5, PITCH = 6.2, R = 0.78;
  var AMBER = new THREE.Color(0xe9a21f);
  var PAPER = new THREE.Color(0xeceee7);
  var DOTCOL = new THREE.Color(0xf4f5f0);

  /* Fibre texture so the paper doesn't look like plastic. */
  var fibre = (function () {
    var c = document.createElement("canvas"); c.width = c.height = 256;
    var g = c.getContext("2d"), img = g.createImageData(256, 256);
    for (var i = 0; i < img.data.length; i += 4) {
      var v = 118 + Math.random() * 20;
      img.data[i] = img.data[i + 1] = img.data[i + 2] = v; img.data[i + 3] = 255;
    }
    g.putImageData(img, 0, 0);
    g.globalAlpha = 0.08; g.strokeStyle = "#fff";
    for (var k = 0; k < 140; k++) {
      g.beginPath(); var x = Math.random() * 256, y = Math.random() * 256, a = Math.random() * Math.PI;
      g.moveTo(x, y); g.lineTo(x + Math.cos(a) * 18, y + Math.sin(a) * 18); g.stroke();
    }
    var t = new THREE.CanvasTexture(c);
    t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(10, 5);
    return t;
  })();

  var domeGeo = new THREE.SphereGeometry(R, 32, 12, 0, Math.PI * 2, 0, Math.PI / 2);

  function textToCells(text) {
    var out = [], gap = false;
    (text || "").toLowerCase().split("").forEach(function (ch) {
      if (ch === " ") { if (out.length) gap = true; return; }
      if (!LETTERS[ch]) return;
      out.push({ dots: LETTERS[ch], gapBefore: gap }); gap = false;
    });
    return out;
  }

  function Sheet(el) {
    var self = this;
    this.el = el;
    this.minWidth = parseFloat(el.getAttribute("data-min-width") || "0");
    this.dots = [];
    this.until = 0;
    this.pointer = { x: 0, y: 0 };
    this.visible = false;

    var canvas = document.createElement("canvas");
    canvas.setAttribute("aria-hidden", "true");
    el.appendChild(canvas);

    var r = this.renderer = new THREE.WebGLRenderer({ canvas: canvas, antialias: true, alpha: true });
    r.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    r.outputEncoding = THREE.sRGBEncoding;
    r.shadowMap.enabled = true;
    r.shadowMap.type = THREE.PCFSoftShadowMap;

    var scene = this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(26, 1, 1, 4000);

    var paper = new THREE.Mesh(
      new THREE.PlaneGeometry(600, 300),
      new THREE.MeshStandardMaterial({ color: PAPER, roughness: 0.95, bumpMap: fibre, bumpScale: 0.06 })
    );
    paper.rotation.x = -Math.PI / 2;
    paper.receiveShadow = true;
    scene.add(paper);

    scene.add(new THREE.HemisphereLight(0xffffff, 0xb4bbae, 0.62));
    var sun = this.sun = new THREE.DirectionalLight(0xfff4e2, 1.05);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    sun.shadow.radius = 3;
    sun.shadow.bias = -0.0004;
    scene.add(sun, sun.target);

    this.group = new THREE.Group();
    scene.add(this.group);

    var sync = el.getAttribute("data-sync");
    if (sync) {
      var input = document.querySelector("#" + sync + " input[type=text]");
      this.build(textToCells(input ? input.value : "hello"), false);
      document.addEventListener("hb:text", function (e) { if (e.detail.id === sync) self.build(textToCells(e.detail.text), true); });
      document.addEventListener("hb:tap", function (e) { if (e.detail.id === sync) self.kick(e.detail.ci, e.detail.slot); });
    } else {
      var cells = (el.getAttribute("data-cells") || "").split(/\s+/).filter(Boolean).map(function (d) { return { dots: d }; });
      this.build(cells, false);
      this.autoPlay = el.hasAttribute("data-play");
    }

    if (!reduce) {
      el.addEventListener("pointermove", function (e) {
        var b = el.getBoundingClientRect();
        self.pointer.x = ((e.clientX - b.left) / b.width) * 2 - 1;
        self.pointer.y = ((e.clientY - b.top) / b.height) * 2 - 1;
        self.wake(1500);
      }, { passive: true });
      el.addEventListener("pointerleave", function () { self.pointer.x = self.pointer.y = 0; self.wake(1500); });
    }

    new ResizeObserver(function () { self.resize(); }).observe(el);
    new IntersectionObserver(function (entries) {
      self.visible = entries[0].isIntersecting;
      if (self.visible) {
        if (self.autoPlay) { self.autoPlay = false; self.emboss(true); }
        self.wake(reduce ? 50 : 4000);
      }
    }, { threshold: 0.2 }).observe(el);
    this.resize();
    this.loop = this.loop.bind(this);
  }

  /** Lay out dots for a list of cells. */
  Sheet.prototype.build = function (cells, rise) {
    var g = this.group;
    this.dots.forEach(function (d) { g.remove(d.mesh); d.mesh.material.dispose(); });
    this.dots = [];
    var x = 0, self = this;
    cells.forEach(function (cell, ci) {
      if (ci > 0) x += PITCH * (cell.gapBefore ? 2 : 1);
      for (var s = 0; s < 6; s++) {
        if (cell.dots.indexOf(String(s + 1)) === -1) continue;
        var mesh = new THREE.Mesh(domeGeo, new THREE.MeshStandardMaterial({ color: DOTCOL.clone(), roughness: 0.62 }));
        mesh.position.set(x + (s < 3 ? 0 : DOT), 0, (s % 3) * DOT);
        mesh.castShadow = true; mesh.receiveShadow = true;
        g.add(mesh);
        self.dots.push({ mesh: mesh, ci: ci, slot: s, h: rise ? 0 : 1, target: 1, kick: -1e9, born: 0 });
      }
    });
    this.width = cells.length ? x + DOT : 0;
    g.position.set(-this.width / 2, 0, -DOT);
    if (rise && !reduce) this.emboss(false);
    this.fit();
    this.wake(1200);
  };

  /** Dots rise out of the paper; in order (one by one) or all at once. */
  Sheet.prototype.emboss = function (inOrder) {
    if (reduce) return;
    var now = performance.now();
    this.dots.forEach(function (d, n) { d.h = 0; d.born = now + (inOrder ? 160 + n * 170 : n * 18); d.kickOnBirth = inOrder; });
    this.wake(600 + this.dots.length * 200);
  };

  Sheet.prototype.kick = function (ci, slot) {
    var now = performance.now();
    this.dots.forEach(function (d) { if (d.ci === ci && d.slot === slot) d.kick = now; });
    this.wake(900);
  };

  Sheet.prototype.fit = function () {
    var w = Math.max(this.width + PITCH * 1.6, this.minWidth), aspect = this.aspect || 2;
    var vfov = THREE.MathUtils.degToRad(this.camera.fov);
    var hfov = 2 * Math.atan(Math.tan(vfov / 2) * aspect);
    var dW = (w / 2) / Math.tan(hfov / 2);
    var dH = ((DOT * 2 + PITCH * 1.3) / 2) / Math.tan(vfov / 2) * 1.6;
    this.dist = Math.max(dW, dH);
  };

  Sheet.prototype.resize = function () {
    var b = this.el.getBoundingClientRect();
    if (!b.width || !b.height) return;
    this.aspect = b.width / b.height;
    this.renderer.setSize(b.width, b.height, false);
    this.camera.aspect = this.aspect;
    this.camera.updateProjectionMatrix();
    this.fit();
    this.wake(50);
  };

  Sheet.prototype.wake = function (ms) {
    this.until = Math.max(this.until, performance.now() + ms);
    if (!this.raf && this.visible && !document.hidden) this.raf = requestAnimationFrame(this.loop);
  };

  Sheet.prototype.loop = function (now) {
    this.raf = 0;
    var t = now / 1000, px = this.pointer.x, py = this.pointer.y;

    // Camera: looking down at the sheet, leaning a little with the pointer.
    var tilt = THREE.MathUtils.degToRad(54 - py * 5), yaw = px * 0.12;
    var d = this.dist || 60;
    this.camera.position.set(Math.sin(yaw) * Math.cos(tilt) * d, Math.sin(tilt) * d, Math.cos(yaw) * Math.cos(tilt) * d);
    this.camera.lookAt(0, 0, 0);

    // Raking light, low across the paper: the way embossing is read by eye.
    var az = (reduce ? -0.9 : -0.9 + Math.sin(t * 0.25) * 0.25) + px * 0.9;
    var el = THREE.MathUtils.degToRad(24);
    var L = 120;
    this.sun.position.set(Math.cos(az) * Math.cos(el) * L, Math.sin(el) * L, Math.sin(az) * Math.cos(el) * L);
    var sc = this.sun.shadow.camera, half = Math.max(this.width, 20) * 0.75;
    sc.left = -half; sc.right = half; sc.top = half; sc.bottom = -half; sc.near = 1; sc.far = 400;
    sc.updateProjectionMatrix();

    var busy = false;
    for (var n = 0; n < this.dots.length; n++) {
      var dot = this.dots[n];
      // embossing (rise from the paper)
      if (dot.born && now >= dot.born && dot.h < 1) {
        dot.h = Math.min(1, dot.h + 0.12);
        if (dot.h >= 1 && dot.kickOnBirth) { dot.kick = now; dot.kickOnBirth = false; }
        busy = true;
      } else if (dot.born && now < dot.born) busy = true;
      // a tap: the dot lifts and glows amber, then settles
      var k = (now - dot.kick) / 1000, env = 0;
      if (k >= 0 && k < 1.2) { env = k < 0.06 ? k / 0.06 : Math.exp(-(k - 0.06) * 5.5); busy = true; }
      var h = dot.h * (1 + env * 0.9);
      dot.mesh.scale.set(1 + env * 0.12, Math.max(0.001, 0.62 * h), 1 + env * 0.12);
      dot.mesh.material.color.copy(DOTCOL).lerp(AMBER, env);
      dot.mesh.material.emissive.copy(AMBER).multiplyScalar(env * 0.55);
    }

    this.renderer.render(this.scene, this.camera);
    if (busy || now < this.until) this.wake(0);
  };

  var list = [];
  sheets.forEach(function (el) { list.push(new Sheet(el)); });
  document.addEventListener("visibilitychange", function () { if (!document.hidden) list.forEach(function (s) { s.wake(500); }); });
})();
