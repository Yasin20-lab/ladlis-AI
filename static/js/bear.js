import * as T from "./three.module.min.js";
export function makeBear(canvas, react) {
  const mobile = matchMedia("(pointer: coarse)").matches;
  const light =
    mobile &&
    (navigator.deviceMemory <= 4 ||
      navigator.hardwareConcurrency <= 4 ||
      !!navigator.connection?.saveData);
  const r = new T.WebGLRenderer({ canvas, alpha: true, antialias: !light }),
    world = new T.Scene(),
    cam = new T.OrthographicCamera(-3, 3, 3, -3, 0.1, 50);
  cam.position.set(0, 0, 12);
  function group(parent, x = 0, y = 0, z = 0) {
    let g = new T.Group();
    parent.add(g);
    g.position.set(x, y, z);
    return g;
  }
  let body = group(world, 0, -0.52),
    head = group(body, 0, 1.06, 0.32);
  world.add(new T.HemisphereLight(0xfff8ee, 0xffcabf, 1.8));
  for (let [x, y, z, p, c] of [
    [-5, 7, 5, 2, 0xffedd6],
    [4, 5, -4, 3, 0xffe9ba],
    [3, 0, 5, 0.45, 0xffffff],
  ]) {
    let l = new T.DirectionalLight(c, p);
    l.position.set(x, y, z);
    world.add(l);
  }
  let sphere = new T.SphereGeometry(1, light ? 24 : 40, light ? 20 : 32),
    cream = 0xffe3bb,
    pink = 0xff89ae,
    dark = 0x562f32;
  let noise = new Uint8Array(256 * 256);
  crypto.getRandomValues(noise);
  let map = new T.DataTexture(noise, 256, 256, T.RedFormat);
  map.wrapS = map.wrapT = T.RepeatWrapping;
  map.repeat.set(4, 3);
  map.needsUpdate = true;
  function ball(g, x, y, z, a, b, c, color, tag = "", fur = 0) {
    let m = new T.Mesh(
      sphere,
      new T.MeshStandardMaterial({
        color,
        roughness: color === dark ? 0.3 : 0.88,
        bumpMap: fur || color === pink ? map : null,
        bumpScale: 0.009,
      }),
    );
    m.position.set(x, y, z);
    m.scale.set(a, b, c);
    m.name = tag;
    g.add(m);
    if (fur) {
      let points = [];
      for (let i = 0; i < fur; i++) {
        let h = Math.random() * 2 - 1,
          t = Math.random() * 6.283,
          s = Math.sqrt(1 - h * h),
          v = new T.Vector3(s * Math.sin(t), h, s * Math.cos(t));
        if (v.z < -0.18) continue;
        points.push(
          ...v.toArray(),
          v.x * 1.021 + 0.008,
          v.y * 1.02 - 0.009,
          v.z * 1.02,
        );
      }
      let geo = new T.BufferGeometry();
      geo.setAttribute("position", new T.Float32BufferAttribute(points, 3));
      let hairs = new T.LineSegments(
        geo,
        new T.LineBasicMaterial({
          color: 0xffedce,
          transparent: true,
          opacity: 0.47,
        }),
      );
      hairs.raycast = () => {};
      m.add(hairs);
    }
    return m;
  }
  function line(g, pts, width, color, tag = "") {
    let o = new T.Mesh(
      new T.TubeGeometry(
        new T.CatmullRomCurve3(pts.map((a) => new T.Vector3(...a))),
        18,
        width,
        8,
      ),
      new T.MeshStandardMaterial({ color }),
    );
    o.name = tag;
    g.add(o);
    return o;
  }
  ball(body, 0, -0.44, 0, 1.22, 1.24, 1, pink, "laugh");
  ball(body, 0, 0.38, -0.26, 1.79, 0.95, 1.18, 0xf579a1);
  ball(head, 0, 0.32, 0, 1.75, 1.41, 1.27, cream, "smile", 76000);
  ball(head, 0, -0.04, 1.17, 0.64, 0.46, 0.235, 0xfff2d7, "smile", 6000);
  ball(head, 0, 0.1, 1.405, 0.239, 0.164, 0.116, dark, "surprise");
  ball(head, -0.07, 0.17, 1.502, 0.055, 0.026, 0.015, 0xffddd3, "surprise");
  let mouth = ball(head, 0, -0.22, 1.39, 0.144, 0.09, 0.037, 0x813944);
  let sides = [];
  for (let s of [-1, 1]) {
    let ear = group(head, s * 1.32, 1.26, -0.15);
    ball(ear, 0, 0, 0, 0.59, 0.61, 0.38, cream, "smile", 9000);
    ball(ear, 0, 0, 0.26, 0.39, 0.4, 0.16, 0xffb4ac, "smile");
    let cheek = ball(
      head,
      s * 1.09,
      -0.055,
      0.956,
      0.314,
      0.156,
      0.067,
      0xffaa99,
      "blush",
    );
    cheek.rotation.y = s * 0.58;
    let eye = group(head, s * 0.758, 0.368, 1.157);
    ball(eye, 0, 0, 0, 0.197, 0.238, 0.115, 0x412528, "smile");
    ball(eye, -0.065, 0.082, 0.1, 0.059, 0.059, 0.021, 0xffffff);
    ball(eye, 0.065, -0.08, 0.1, 0.027, 0.027, 0.011, 0xffe5ce);
    let lid = line(
      head,
      [
        [s * 0.53, 0.355, 1.226],
        [s * 0.74, 0.236, 1.185],
        [s * 0.93, 0.29, 1.088],
        [s * 1.008, 0.37, 1.04],
      ],
      0.034,
      dark,
      "smile",
    );
    let lip = line(
      head,
      [
        [0, -0.01, 1.414],
        [s * 0.03, -0.144, 1.416],
        [s * 0.17, -0.204, 1.394],
        [s * 0.3, -0.12, 1.378],
      ],
      0.024,
      dark,
    );
    let arm = group(body, s * 0.985, -0.13, 0.37);
    ball(arm, 0, -0.37, 0, 0.473, 0.697, 0.47, pink, "wave");
    ball(arm, 0, -0.862, 0, 0.463, 0.21, 0.47, 0xffacc4, "wave");
    ball(arm, 0, -1.094, 0, 0.413, 0.436, 0.406, cream, "wave", 5000);
    let foot = group(body, s * 0.99, -1.319, 0.694);
    foot.rotation.z = -s * 0.36;
    ball(foot, 0, 0, 0, 0.597, 0.707, 0.596, cream, "laugh", 9000);
    ball(foot, 0, -0.09, 0.578, 0.291, 0.26, 0.053, 0xffb7aa);
    for (let i = -1; i <= 1; i++)
      ball(
        foot,
        i * 0.192,
        0.228 - 0.047 * Math.abs(i),
        0.543,
        0.082,
        0.098,
        0.04,
        0xffb7aa,
      );
    line(
      body,
      [
        [s * 0.38, 0.24, 0.91],
        [s * 0.31, -0.21, 1.01],
        [s * 0.39, -0.5, 1.015],
      ],
      0.045,
      0xfff4df,
      "laugh",
    );
    ball(body, s * 0.39, -0.53, 1.02, 0.076, 0.096, 0.077, 0xfff6e8, "laugh");
    sides.push({ s, arm, eye, lid, lip, ear, cheek });
  }
  let heart = new T.Shape();
  heart.moveTo(0, -0.42);
  heart.bezierCurveTo(-1, 0.25, -0.37, 0.66, 0, 0.3);
  heart.bezierCurveTo(0.37, 0.66, 1, 0.25, 0, -0.42);
  let token = new T.Mesh(
    new T.ExtrudeGeometry(heart, {
      depth: 0.1,
      bevelSize: 0.07,
      bevelThickness: 0.075,
      bevelSegments: 5,
    }),
    new T.MeshStandardMaterial({ color: 0xe94871 }),
  );
  body.add(token);
  token.name = "laugh";
  token.position.set(0, -0.975, 1.02);
  token.scale.setScalar(0.54);
  let action = "sleep",
    start = 0,
    last = 0,
    press = 0,
    frames = 0,
    measure = 0,
    slow = false;
  const api = {
    mouth: 0,
    low: light,
    play(a) {
      action = a;
      start = performance.now() / 1000;
    },
    fps: 0,
  };
  function resize() {
    let w = canvas.clientWidth,
      h = canvas.clientHeight;
    if (!w || !h) return;
    const half = Math.max(2.94, (2.65 * h) / w);
    cam.left = (-half * w) / h;
    cam.right = -cam.left;
    cam.top = half;
    cam.bottom = -half;
    cam.updateProjectionMatrix();
    body.traverse((mesh) => {
      if (mesh.isLineSegments) {
        mesh.geometry.setDrawRange(
          0,
          api.low
            ? 0
            : slow
              ? 2 * Math.floor(mesh.geometry.attributes.position.count / 14)
              : Infinity,
        );
      }
    });
    r.setPixelRatio(
      api.low ? 0.8 : slow ? 1 : Math.min(devicePixelRatio, mobile ? 1.4 : 1.7),
    );
    r.setSize(w, h, false);
  }
  new ResizeObserver(resize).observe(canvas);
  resize();
  let ray = new T.Raycaster();
  canvas.onpointerdown = (e) => {
    press = Date.now();
    canvas.setPointerCapture(e.pointerId);
  };
  canvas.onpointerup = (e) => {
    let b = canvas.getBoundingClientRect();
    ray.setFromCamera(
      new T.Vector2(
        ((e.clientX - b.left) / b.width) * 2 - 1,
        1 - ((e.clientY - b.top) / b.height) * 2,
      ),
      cam,
    );
    let hit = ray
      .intersectObjects(body.children, true)
      .find((x) => x.object.visible && x.object.name);
    if (hit) react(Date.now() - press > 600 ? "hug" : hit.object.name);
  };
  function frame(ms) {
    requestAnimationFrame(frame);
    let t = ms / 1000,
      dt = t - last;
    if (
      document.hidden ||
      dt < (api.low || slow ? 1 / 26 : mobile ? 1 / 32 : 1 / 62)
    )
      return;
    last = t;
    frames++;
    if (t - measure >= 3) {
      api.fps = Math.round(frames / (t - measure));
      if (measure && api.fps < 24) slow = true;
      frames = 0;
      measure = t;
      resize();
    }
    let d = t - start,
      a = action;
    if (a === "wake") a = d < 0.72 ? "wake" : d < 1.85 ? "stretch" : "wave";
    if (
      d > (action === "wake" ? 4.6 : 2.9) &&
      !["sleep", "listen", "think"].includes(action)
    )
      a = "idle";
    let sleep = a === "sleep",
      dance = ["dance", "celebrate"].includes(a),
      laugh = a === "laugh",
      wave = a === "wave",
      hug = ["hug", "flowers", "chocolate", "kiss"].includes(a);
    let mix = (o, k, v) =>
        (o[k] = T.MathUtils.lerp(o[k], v, 1 - Math.exp(-dt * 8))),
      sin = Math.sin;
    mix(
      body.position,
      "y",
      -0.52 +
        0.037 * sin(t * 2) +
        (dance ? 0.28 * Math.abs(sin(6 * t)) : laugh ? 0.095 * sin(t * 18) : 0),
    );
    mix(body.rotation, "z", dance ? 0.22 * sin(6 * t) : 0.018 * sin(t * 1.8));
    mix(
      head.rotation,
      "z",
      sleep
        ? -0.145
        : ["think", "tilt", "listen"].includes(a)
          ? 0.24
          : wave
            ? 0.13
            : 0.045 * sin(t * 1.72),
    );
    mix(head.rotation, "y", sleep ? 0 : 0.106 * sin(t * 1.23));
    mix(
      head.rotation,
      "x",
      sleep
        ? 0.156
        : a === "sad"
          ? 0.19
          : a === "stretch"
            ? -0.21
            : 0.026 * sin(t * 2),
    );
    let closed =
      sleep ||
      laugh ||
      a === "smile" ||
      a === "stretch" ||
      sin(t * 1.61) > 0.995;
    for (let { s, arm, eye, lid, lip, ear, cheek } of sides) {
      mix(eye.scale, "y", closed ? 0.01 : a === "surprise" ? 1.33 : 1);
      eye.visible = eye.scale.y > 0.18;
      lid.visible = !eye.visible;
      lid.scale.y = a === "sad" ? -1 : 1;
      lid.position.y = a === "sad" ? 0.59 : 0;
      lip.scale.y = a === "sad" ? -1 : 1;
      lip.position.y = a === "sad" ? -0.36 : 0;
      mix(
        ear.rotation,
        "x",
        0.18 * sin(t * 3 + s) + (wave ? 0.3 * sin(12 * t) : 0),
      );
      mix(cheek.scale, "y", a === "blush" ? 0.27 : 0.156);
      cheek.material.color.lerp(
        new T.Color(a === "blush" ? 0xff6184 : 0xffaa99),
        0.12,
      );
      mix(
        arm.rotation,
        "z",
        s *
          (dance
            ? 1.88 + 0.85 * sin(t * 6 + s)
            : wave && s === 1
              ? 2.35 + 0.47 * sin(t * 11)
              : a === "stretch"
                ? 2.44
                : hug
                  ? 1.08
                  : -0.57),
      );
      mix(
        arm.rotation,
        "x",
        hug
          ? -1.79
          : (wave && s === 1) || dance || a === "stretch"
            ? -0.24
            : -0.91,
      );
    }
    mouth.visible = !!api.mouth || laugh || ["surprise", "kiss"].includes(a);
    mouth.scale.y =
      0.043 + 0.215 * (api.mouth || (laugh ? 0.42 + 0.34 * sin(t * 18) : 0.64));
    r.render(world, cam);
  }
  requestAnimationFrame(frame);
  return api;
}
