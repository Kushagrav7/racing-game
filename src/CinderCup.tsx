import { useEffect, useRef, useState } from "react";
import {
  DRIVERS,
  LAPS,
  TRACK,
  createRace,
  playerOf,
  sample,
  angDelta,
  stepRace,
  type Difficulty,
  type ItemKind,
  type Race,
} from "./sim";

type Phase = "menu" | "racing" | "results";

interface Hud {
  place: number;
  lap: number;
  speed: number;
  item: ItemKind | null;
  drift: number;
  boost: boolean;
  shield: boolean;
  countdown: number;
  standings: { name: string; place: number; you: boolean }[];
}

const ITEM_LABEL: Record<ItemKind, string> = {
  spark: "Boost",
  seeker: "Rocket",
  slick: "Oil",
  aegis: "Shield",
};

function snapshot(race: Race): Hud {
  const you = playerOf(race);
  return {
    place: you.place,
    lap: Math.min(LAPS, you.lap + (you.finished ? 0 : 1)),
    speed: Math.abs(you.speed),
    item: you.item,
    drift: you.drift,
    boost: you.boost > 0,
    shield: you.shield,
    countdown: Math.max(0, race.countdown),
    standings: [...race.racers]
      .sort((a, b) => a.place - b.place)
      .map((r) => ({ name: r.name, place: r.place, you: r.isPlayer })),
  };
}

export function CinderCup() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const mapRef = useRef<HTMLCanvasElement>(null);
  const phaseRef = useRef<Phase>("menu");
  const raceRef = useRef<Race>(createRace(DRIVERS[0].id, "medium"));
  const keysRef = useRef(new Set<string>());
  const injectedRef = useRef<Set<string> | null>(null);
  const touchRef = useRef({ left: false, right: false, gas: false, brake: false, drift: false, item: false });
  const itemHeld = useRef(false);
  const [phase, setPhase] = useState<Phase>("menu");
  const [driver, setDriver] = useState(DRIVERS[0].id);
  const [difficulty, setDifficulty] = useState<Difficulty>("medium");
  const [racerName, setRacerName] = useState("");
  const [hud, setHud] = useState<Hud>(() => snapshot(raceRef.current));

  useEffect(() => {
    phaseRef.current = phase;
  }, [phase]);

  useEffect(() => {
    const keys = keysRef.current;
    const down = (e: KeyboardEvent) => {
      keys.add(e.code);
      if (["Space", "ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"].includes(e.code)) e.preventDefault();
    };
    const up = (e: KeyboardEvent) => keys.delete(e.code);
    const clear = () => keys.clear();
    window.addEventListener("keydown", down);
    window.addEventListener("keyup", up);
    window.addEventListener("blur", clear);
    return () => {
      window.removeEventListener("keydown", down);
      window.removeEventListener("keyup", up);
      window.removeEventListener("blur", clear);
    };
  }, []);

  useEffect(() => {
    let raf = 0;
    let last = performance.now();
    let hudAt = 0;
    const qa = true;
    window.__controlsTest = {
        getYaw: () => playerOf(raceRef.current).yaw,
        getSpeed: () => playerOf(raceRef.current).speed,
        setKeys: (codes: string[]) => {
          injectedRef.current = new Set(codes);
        },
      };
    const frame = (now: number) => {
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      if (phaseRef.current === "racing") {
        const bag = injectedRef.current ?? keysRef.current;
        const touch = touchRef.current;
        const held = (code: string) => bag.has(code);
        let steer = 0;
        if (held("KeyA") || held("ArrowLeft") || touch.left) steer += 1;
        if (held("KeyD") || held("ArrowRight") || touch.right) steer -= 1;
        const wantItem = held("Space") || touch.item;
        const useItem = wantItem && !itemHeld.current;
        itemHeld.current = wantItem;
        const race = raceRef.current;
        stepRace(
          race,
          dt,
          {
            throttle: held("KeyW") || held("ArrowUp") || touch.gas ? 1 : 0,
            brake: held("KeyS") || held("ArrowDown") || touch.brake ? 1 : 0,
            steer: Math.max(-1, Math.min(1, steer)),
            drift: held("ShiftLeft") || held("ShiftRight") || touch.drift,
            useItem,
          },
          true,
          injectedRef.current !== null,
        );
        if (race.over && phaseRef.current === "racing") {
          phaseRef.current = "results";
          setPhase("results");
          setHud(snapshot(race));
        } else if (now - hudAt > 90) {
          hudAt = now;
          setHud(snapshot(race));
        }
      }
      raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);
    return () => {
      cancelAnimationFrame(raf);
      if (qa) delete window.__controlsTest;
    };
  }, []);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    let dead = false;
    let raf = 0;
    const cleanups: Array<() => void> = [];

    (async () => {
      const THREE = await import("three");
      if (dead) return;

      const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
      renderer.setClearColor(0x7ec8f8);
      const scene = new THREE.Scene();
      scene.background = new THREE.Color(0x7ec8f8);
      scene.fog = new THREE.Fog(0x9fd4f8, 70, 260);
      const camera = new THREE.PerspectiveCamera(58, 1, 0.1, 400);

      const shade = document.createElement("canvas");
      shade.width = 4;
      shade.height = 1;
      const sg = shade.getContext("2d");
      if (sg) {
        ["#3a3a3a", "#7a7a7a", "#d0d0d0", "#ffffff"].forEach((hex, i) => {
          sg.fillStyle = hex;
          sg.fillRect(i, 0, 1, 1);
        });
      }
      const gradient = new THREE.CanvasTexture(shade);
      gradient.magFilter = THREE.NearestFilter;
      gradient.minFilter = THREE.NearestFilter;
      const toon = (color: number) => new THREE.MeshToonMaterial({ color, gradientMap: gradient });

      scene.add(new THREE.HemisphereLight(0xcfe9ff, 0x3d9a4a, 1.35));
      const sun = new THREE.DirectionalLight(0xfff4d8, 2.4);
      sun.position.set(-40, 70, 24);
      scene.add(sun);

      const ground = new THREE.Mesh(new THREE.CircleGeometry(220, 48), toon(0x3ecf5a));
      ground.rotation.x = -Math.PI / 2;
      ground.position.y = -0.06;
      scene.add(ground);

      for (let i = 0; i < 9; i++) {
        const hill = new THREE.Mesh(new THREE.SphereGeometry(14 + (i % 3) * 7, 12, 8), toon(i % 2 ? 0x46d468 : 0x2ea84c));
        const ang = (i / 9) * Math.PI * 2;
        hill.position.set(Math.cos(ang) * 130, -10, Math.sin(ang) * 100);
        scene.add(hill);
      }
      for (let i = 0; i < 6; i++) {
        const cloud = new THREE.Mesh(new THREE.SphereGeometry(4.2, 8, 6), toon(0xffffff));
        cloud.scale.set(1.8, 0.55, 1);
        cloud.position.set(Math.cos(i * 1.2) * 150, 42 + (i % 3) * 6, Math.sin(i * 1.7) * 110);
        scene.add(cloud);
      }

      const roadGeo = new THREE.BufferGeometry();
      const positions: number[] = [];
      const colors: number[] = [];
      const indices: number[] = [];
      const half = 7.4;
      const lanes = [-half, -half + 0.85, half - 0.85, half];
      for (let i = 0; i <= TRACK.length; i++) {
        const p = TRACK[i % TRACK.length];
        const u = (i % TRACK.length) / TRACK.length;
        const boost = (u > 0.2 && u < 0.25) || (u > 0.7 && u < 0.75);
        const asphalt: [number, number, number] = boost ? [0.25, 0.85, 1] : [0.45, 0.48, 0.52];
        const curb: [number, number, number] = Math.floor(i / 4) % 2 ? [0.95, 0.95, 0.98] : [0.95, 0.28, 0.32];
        for (let k = 0; k < 4; k++) {
          const off = lanes[k];
          positions.push(p.x + p.rx * off, 0, p.z + p.rz * off);
          const c = k === 0 || k === 3 ? curb : asphalt;
          colors.push(c[0], c[1], c[2]);
        }
      }
      for (let i = 0; i < TRACK.length; i++) {
        const a = i * 4;
        for (let k = 0; k < 3; k++) {
          indices.push(a + k, a + k + 1, a + 4 + k, a + k + 1, a + 5 + k, a + 4 + k);
        }
      }
      roadGeo.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
      roadGeo.setAttribute("color", new THREE.Float32BufferAttribute(colors, 3));
      roadGeo.setIndex(indices);
      roadGeo.computeVertexNormals();
      const road = new THREE.Mesh(
        roadGeo,
        new THREE.MeshToonMaterial({ vertexColors: true, gradientMap: gradient }),
      );
      road.position.y = 0.04;
      scene.add(road);

      const stripe = new THREE.LineLoop(
        new THREE.BufferGeometry().setFromPoints(TRACK.map((p) => new THREE.Vector3(p.x, 0.16, p.z))),
        new THREE.LineDashedMaterial({ color: 0xffe14a, dashSize: 1.6, gapSize: 1.1 }),
      );
      stripe.computeLineDistances();
      scene.add(stripe);

      const wallMatRed = toon(0xff4d4d);
      const wallMatWhite = toon(0xf4f4f4);
      for (const side of [-1, 1]) {
        for (let seg = 0; seg < TRACK.length; seg += 6) {
          const g = new THREE.BufferGeometry();
          const wp: number[] = [];
          const count = Math.min(6, TRACK.length - seg);
          for (let j = 0; j <= count; j++) {
            const p = TRACK[(seg + j) % TRACK.length];
            const ox = p.rx * side * (half + 0.45);
            const oz = p.rz * side * (half + 0.45);
            wp.push(p.x + ox, 0, p.z + oz, p.x + ox, 0.85, p.z + oz);
          }
          const wi: number[] = [];
          for (let j = 0; j < count; j++) {
            const a = j * 2;
            wi.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
          }
          g.setAttribute("position", new THREE.Float32BufferAttribute(wp, 3));
          g.setIndex(wi);
          g.computeVertexNormals();
          scene.add(new THREE.Mesh(g, Math.floor(seg / 6) % 2 ? wallMatRed : wallMatWhite));
        }
      }

      const line = sample(0);
      const postMat = toon(0xffffff);
      for (const side of [-1, 1]) {
        const post = new THREE.Mesh(new THREE.BoxGeometry(0.35, 3.6, 0.35), postMat);
        post.position.set(line.x + line.rx * side * 6.4, 1.8, line.z + line.rz * side * 6.4);
        scene.add(post);
      }
      const flag = document.createElement("canvas");
      flag.width = 128;
      flag.height = 32;
      const fg = flag.getContext("2d");
      if (fg) {
        for (let y = 0; y < 2; y++) {
          for (let x = 0; x < 8; x++) {
            fg.fillStyle = (x + y) % 2 ? "#161616" : "#f7f7f7";
            fg.fillRect(x * 16, y * 16, 16, 16);
          }
        }
      }
      const flagTex = new THREE.CanvasTexture(flag);
      flagTex.magFilter = THREE.NearestFilter;
      const banner = new THREE.Mesh(
        new THREE.PlaneGeometry(12.2, 1.15),
        new THREE.MeshBasicMaterial({ map: flagTex, side: THREE.DoubleSide }),
      );
      banner.position.set(line.x, 3.25, line.z);
      banner.lookAt(line.x - Math.sin(line.yaw), 3.25, line.z - Math.cos(line.yaw));
      scene.add(banner);
      const startLine = new THREE.Mesh(
        new THREE.PlaneGeometry(14.2, 1.15),
        new THREE.MeshBasicMaterial({ map: flagTex, side: THREE.DoubleSide }),
      );
      startLine.rotation.order = "YXZ";
      startLine.rotation.y = line.yaw;
      startLine.rotation.x = -Math.PI / 2;
      startLine.position.set(line.x, 0.07, line.z);
      scene.add(startLine);

      const balloonColors = [0xff4d6d, 0xffd166, 0x4cc9f0, 0xc77dff];
      for (let i = 0; i < 10; i++) {
        const p = sample(i / 10 + 0.04);
        const out = 14 + (i % 3) * 3;
        const group = new THREE.Group();
        const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 2.4, 5), toon(0xffffff));
        pole.position.y = 1.2;
        const balloon = new THREE.Mesh(new THREE.SphereGeometry(0.62, 10, 8), toon(balloonColors[i % balloonColors.length]));
        balloon.position.y = 2.7;
        group.add(pole, balloon);
        group.position.set(p.x + p.rx * out, 0, p.z + p.rz * out);
        scene.add(group);
      }
      for (let i = 0; i < 14; i++) {
        const p = sample(i / 14 + 0.01);
        const out = 20 + (i % 4) * 3.5;
        const tree = new THREE.Group();
        const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.38, 1.5, 6), toon(0x8d5a32));
        trunk.position.y = 0.75;
        const leaf = new THREE.Mesh(new THREE.SphereGeometry(1.25, 10, 8), toon(i % 2 ? 0x2f9e44 : 0x51cf66));
        leaf.position.y = 2.15;
        leaf.scale.y = 0.85;
        tree.add(trunk, leaf);
        tree.position.set(p.x + p.rx * out * (i % 2 ? 1 : -1), 0, p.z + p.rz * out * (i % 2 ? 1 : -1));
        tree.scale.setScalar(0.9 + (i % 3) * 0.25);
        scene.add(tree);
      }

      const crateMat = toon(0xffc857);
      const starMat = toon(0xffffff);
      const crateMeshes = raceRef.current.crates.map(() => {
        const group = new THREE.Group();
        const box = new THREE.Mesh(new THREE.BoxGeometry(1.25, 1.25, 1.25), crateMat);
        const star = new THREE.Mesh(new THREE.OctahedronGeometry(0.38, 0), starMat);
        star.position.y = 0.05;
        group.add(box, star);
        scene.add(group);
        return group;
      });

      const slickMat = new THREE.MeshToonMaterial({ color: 0x3b2a6e, gradientMap: gradient, transparent: true, opacity: 0.85 });
      const slickPool = Array.from({ length: 12 }, () => {
        const m = new THREE.Mesh(new THREE.CircleGeometry(1.55, 16), slickMat);
        m.rotation.x = -Math.PI / 2;
        m.visible = false;
        scene.add(m);
        return m;
      });
      const seekerPool = Array.from({ length: 8 }, () => {
        const g = new THREE.Group();
        const body = new THREE.Mesh(new THREE.ConeGeometry(0.22, 0.85, 8), toon(0xff3b30));
        body.rotation.x = Math.PI / 2;
        const fin = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.08, 0.22), toon(0xffe14a));
        fin.position.z = -0.28;
        g.add(body, fin);
        g.visible = false;
        scene.add(g);
        return g;
      });

      const tireGeo = new THREE.CylinderGeometry(0.38, 0.38, 0.3, 14);
      const hubGeo = new THREE.CylinderGeometry(0.16, 0.16, 0.32, 10);
      const tireMat = toon(0x1a1a1a);
      const hubMat = toon(0xf7f7f7);
      const skinMat = toon(0xffd3b6);
      const eyeMat = toon(0x1b1b1b);
      const karts = raceRef.current.racers.map((r) => {
        const root = new THREE.Group();
        const paint = toon(r.color);
        const trim = toon(r.accent);
        const body = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.46, 2.2), paint);
        body.position.y = 0.52;
        root.add(body);
        const nose = new THREE.Mesh(new THREE.SphereGeometry(0.5, 14, 10), trim);
        nose.scale.set(1.2, 0.55, 1.05);
        nose.position.set(0, 0.52, 1.05);
        root.add(nose);
        const spoiler = new THREE.Mesh(new THREE.BoxGeometry(1.35, 0.08, 0.32), trim);
        spoiler.position.set(0, 1.05, -0.95);
        root.add(spoiler);
        for (const x of [-0.48, 0.48]) {
          const strut = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.42, 0.08), tireMat);
          strut.position.set(x, 0.82, -0.95);
          root.add(strut);
        }
        const seat = new THREE.Mesh(new THREE.BoxGeometry(0.72, 0.28, 0.55), toon(0x2a2d38));
        seat.position.set(0, 0.78, -0.12);
        root.add(seat);
        const torso = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.42, 0.34), paint);
        torso.position.set(0, 1.08, -0.02);
        root.add(torso);
        const head = new THREE.Mesh(new THREE.SphereGeometry(0.28, 14, 12), skinMat);
        head.position.set(0, 1.48, 0.02);
        root.add(head);
        const hair = new THREE.Mesh(new THREE.SphereGeometry(0.27, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.55), trim);
        hair.position.set(0, 1.52, -0.02);
        root.add(hair);
        for (const x of [-0.09, 0.09]) {
          const eye = new THREE.Mesh(new THREE.SphereGeometry(0.055, 8, 6), eyeMat);
          eye.position.set(x, 1.5, 0.24);
          root.add(eye);
        }
        const wheels: import("three").Object3D[] = [];
        for (const [wx, wz] of [[0.78, 0.72], [-0.78, 0.72], [0.78, -0.74], [-0.78, -0.74]] as const) {
          const w = new THREE.Group();
          const tire = new THREE.Mesh(tireGeo, tireMat);
          tire.rotation.z = Math.PI / 2;
          const hub = new THREE.Mesh(hubGeo, hubMat);
          hub.rotation.z = Math.PI / 2;
          w.add(tire, hub);
          w.position.set(wx, 0.38, wz);
          root.add(w);
          wheels.push(w);
        }
        const bubble = new THREE.Mesh(
          new THREE.SphereGeometry(1.45, 16, 12),
          new THREE.MeshToonMaterial({ color: 0x9ad7ff, gradientMap: gradient, transparent: true, opacity: 0.38 }),
        );
        bubble.position.y = 0.9;
        bubble.visible = false;
        root.add(bubble);
        scene.add(root);
        return { root, wheels, paint, trim, bubble, prevYaw: r.yaw };
      });

      const resize = () => {
        const w = canvas.clientWidth || 1;
        const h = canvas.clientHeight || 1;
        renderer.setSize(w, h, false);
        camera.aspect = w / h;
        camera.updateProjectionMatrix();
      };
      resize();
      const ro = new ResizeObserver(resize);
      ro.observe(canvas);
      cleanups.push(() => ro.disconnect());

      let last = performance.now();
      const drawMap = () => {
        const map = mapRef.current;
        if (!map) return;
        const ctx = map.getContext("2d");
        if (!ctx) return;
        const w = map.width;
        const h = map.height;
        ctx.clearRect(0, 0, w, h);
        ctx.fillStyle = "rgba(46, 168, 76, 0.85)";
        ctx.fillRect(0, 0, w, h);
        const project = (x: number, z: number) => [w * 0.5 + x * 0.72, h * 0.52 + z * 0.72];
        ctx.beginPath();
        TRACK.forEach((p, i) => {
          const [px, py] = project(p.x, p.z);
          if (i === 0) ctx.moveTo(px, py);
          else ctx.lineTo(px, py);
        });
        ctx.closePath();
        ctx.strokeStyle = "#f4f4f4";
        ctx.lineWidth = 5;
        ctx.stroke();
        for (const r of raceRef.current.racers) {
          const [px, py] = project(r.x, r.z);
          ctx.fillStyle = r.isPlayer ? "#f3e7d3" : "#" + r.color.toString(16).padStart(6, "0");
          ctx.beginPath();
          ctx.arc(px, py, r.isPlayer ? 4.5 : 3.2, 0, Math.PI * 2);
          ctx.fill();
        }
      };

      const frame = (now: number) => {
        if (dead) return;
        const dt = Math.min(0.05, (now - last) / 1000);
        last = now;
        const race = raceRef.current;
        const phaseNow = phaseRef.current;

        race.racers.forEach((r, i) => {
          const kart = karts[i];
          kart.paint.color.setHex(r.color);
          kart.trim.color.setHex(r.accent);
          kart.root.position.set(r.x, r.spin > 0 ? 0.25 : 0, r.z);
          kart.root.rotation.y = r.yaw + Math.PI;
          const lean = Math.max(-0.16, Math.min(0.16, angDelta(kart.prevYaw, r.yaw) * 6));
          kart.prevYaw = r.yaw;
          kart.root.rotation.z = lean;
          for (const w of kart.wheels) w.rotation.x -= r.speed * dt * 0.55;
          kart.bubble.visible = r.shield;
          kart.root.scale.setScalar(r.spin > 0 ? 0.92 : 1);
        });

        race.crates.forEach((c, i) => {
          const p = sample(c.u);
          const mesh = crateMeshes[i];
          mesh.visible = c.alive;
          mesh.position.set(p.x, 1.1 + Math.sin(now * 0.004 + i) * 0.15, p.z);
          mesh.rotation.y = now * 0.0015;
        });
        slickPool.forEach((m, i) => {
          const s = race.slicks[i];
          m.visible = !!s;
          if (s) m.position.set(s.x, 0.06, s.z);
        });
        seekerPool.forEach((m, i) => {
          const s = race.seekers[i];
          m.visible = !!s;
          if (s) {
            const p = sample(s.u);
            m.position.set(p.x, 0.85, p.z);
            m.rotation.y = p.yaw;
          }
        });

        const you = playerOf(race);
        const { fx, fz } = { fx: -Math.sin(you.yaw), fz: -Math.cos(you.yaw) };
        if (phaseNow === "menu") {
          const t = now * 0.00012;
          camera.position.set(Math.cos(t) * 100, 46, Math.sin(t) * 70);
          camera.lookAt(0, 0, 0);
        } else {
          const desiredX = you.x - fx * 8.4;
          const desiredZ = you.z - fz * 8.4;
          const k = 1 - Math.exp(-3.4 * dt);
          camera.position.x += (desiredX - camera.position.x) * k;
          camera.position.y += (5.1 - camera.position.y) * k;
          camera.position.z += (desiredZ - camera.position.z) * k;
          camera.lookAt(you.x + fx * 3.2, 1.25, you.z + fz * 3.2);
        }
        renderer.render(scene, camera);
        if (phaseNow !== "menu") drawMap();
        raf = requestAnimationFrame(frame);
      };
      raf = requestAnimationFrame(frame);

      cleanups.push(() => {
        renderer.dispose();
        roadGeo.dispose();
      });
    })();

    return () => {
      dead = true;
      cancelAnimationFrame(raf);
      for (const fn of cleanups) fn();
    };
  }, []);

  function startRace() {
    itemHeld.current = false;
    raceRef.current = createRace(driver, difficulty, racerName);
    phaseRef.current = "racing";
    setPhase("racing");
    setHud(snapshot(raceRef.current));
  }

  function backToMenu() {
    phaseRef.current = "menu";
    setPhase("menu");
  }

  const press = (key: keyof typeof touchRef.current, down: boolean) => {
    touchRef.current[key] = down;
  };

  return (
    <main className="fixed inset-0 bg-bg font-sans text-ink">
      <canvas ref={canvasRef} className="h-full w-full" />

      {phase === "menu" && (
        <div className="absolute inset-0 flex items-end p-3 sm:items-center sm:p-6">
          <section className="max-h-full w-full max-w-xl overflow-y-auto rounded-lg bg-panel/95 p-4 shadow-lg sm:p-5">
            <h1 className="text-3xl font-semibold leading-tight">Kart Night</h1>
            <p className="mt-1 text-base leading-snug text-muted">
              Three laps against five bots. Shift to drift, let go for a boost. Crates give you a boost, rocket, oil, or shield.
            </p>
            <label className="mt-4 block text-sm text-muted" htmlFor="racer-name">
              Your name
            </label>
            <input
              id="racer-name"
              value={racerName}
              maxLength={16}
              placeholder="Type a name"
              onChange={(e) => setRacerName(e.target.value)}
              className="mt-1 w-full rounded-md border border-line bg-bg px-3 py-2 text-base text-ink"
            />
            <p className="mt-4 text-sm text-muted">Pick a kart</p>
            <div className="mt-2 grid grid-cols-1 gap-2 sm:grid-cols-2">
              {DRIVERS.map((d) => (
                <button
                  key={d.id}
                  type="button"
                  onClick={() => setDriver(d.id)}
                  className={`flex items-start gap-3 rounded-md border px-3 py-2 text-left ${driver === d.id ? "border-go bg-go/15" : "border-line"}`}
                >
                  <span
                    className="mt-1 size-3 shrink-0 rounded-sm"
                    style={{ backgroundColor: "#" + d.color.toString(16).padStart(6, "0") }}
                  />
                  <span>
                    <span className="block text-base font-semibold">{d.name}</span>
                    <span className="block text-sm text-muted">{d.blurb}</span>
                  </span>
                </button>
              ))}
            </div>
            <div className="mt-4 flex flex-wrap items-center gap-2">
              {(["easy", "medium", "hard"] as Difficulty[]).map((d) => (
                <button
                  key={d}
                  type="button"
                  onClick={() => setDifficulty(d)}
                  className={`rounded-md border px-3 py-2 text-sm capitalize ${difficulty === d ? "border-go text-ink" : "border-line text-muted"}`}
                >
                  {d}
                </button>
              ))}
              <button
                type="button"
                onClick={startRace}
                className="ml-auto rounded-md bg-go px-5 py-2.5 text-base font-semibold text-go-ink"
              >
                Start
              </button>
            </div>
            <p className="mt-3 text-sm text-muted">W gas, S brake, A and D steer, Shift drift, Space item.</p>
          </section>
        </div>
      )}

      {phase !== "menu" && (
        <>
          <div className="pointer-events-none absolute top-3 left-3 flex flex-col gap-2">
            <div className="rounded-md bg-panel/90 px-3 py-2">
              <div className="text-2xl font-semibold leading-none">
                {hud.place}
                <span className="text-base font-normal text-muted"> / {raceRef.current.racers.length}</span>
              </div>
              <div className="mt-1 text-sm">Lap {Math.min(LAPS, hud.lap)} / {LAPS}</div>
            </div>
            <canvas ref={mapRef} width={180} height={140} className="hidden rounded-md sm:block" />
          </div>
          <div className="pointer-events-none absolute top-3 right-3 rounded-md bg-panel/90 px-3 py-2 text-right">
            <div className="text-2xl font-semibold leading-none">{Math.round(hud.speed * 3.2)}</div>
            <div className="text-sm text-muted">Speed</div>
            <div className="mt-2 text-sm">{hud.item ? ITEM_LABEL[hud.item] : "No item"}</div>
            <div className="mt-1 h-1.5 w-24 rounded-sm bg-line">
              <div className="h-full rounded-sm bg-go" style={{ width: `${Math.round(hud.drift * 100)}%` }} />
            </div>
            <div className="mt-1 text-sm text-muted">{hud.shield ? "Shield" : hud.boost ? "Boost" : "Drift"}</div>
          </div>
          <ol className="pointer-events-none absolute top-36 right-3 hidden rounded-md bg-panel/80 px-3 py-2 text-sm sm:block">
            {hud.standings.map((s) => (
              <li key={`${s.place}-${s.name}`} className={s.you ? "font-semibold text-go" : "text-muted"}>
                {s.place}. {s.name}
                {s.you ? " (you)" : ""}
              </li>
            ))}
          </ol>
          {hud.countdown > 0 && phase === "racing" && (
            <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
              <div className="text-7xl font-semibold text-ink">{Math.ceil(hud.countdown)}</div>
            </div>
          )}
          <div className="absolute right-3 bottom-3 left-3 flex items-end justify-between gap-3 sm:hidden">
            <div className="flex gap-2">
              <Touch label="Left" onDown={() => press("left", true)} onUp={() => press("left", false)} />
              <Touch label="Right" onDown={() => press("right", true)} onUp={() => press("right", false)} />
            </div>
            <div className="flex gap-2">
              <Touch label="Item" onDown={() => press("item", true)} onUp={() => press("item", false)} />
              <Touch label="Drift" onDown={() => press("drift", true)} onUp={() => press("drift", false)} />
              <Touch label="Brake" onDown={() => press("brake", true)} onUp={() => press("brake", false)} />
              <Touch label="Gas" onDown={() => press("gas", true)} onUp={() => press("gas", false)} />
            </div>
          </div>
        </>
      )}

      {phase === "results" && (
        <div className="absolute inset-0 flex items-center justify-center bg-bg/50 p-4">
          <section className="w-full max-w-sm rounded-lg bg-panel p-5">
            <h2 className="text-2xl font-semibold">Finished {placeLabel(hud.place)}</h2>
            <ol className="mt-3 space-y-1 text-sm">
              {hud.standings.map((s) => (
                <li key={`${s.place}-${s.name}`} className="flex justify-between border-b border-line py-1">
                  <span className={s.you ? "font-semibold" : ""}>
                    {s.place}. {s.name}
                  </span>
                  <span className="text-muted">{s.you ? "you" : ""}</span>
                </li>
              ))}
            </ol>
            <button type="button" onClick={backToMenu} className="mt-4 rounded-md bg-ink px-4 py-2.5 text-sm font-semibold text-bg">
              Race again
            </button>
          </section>
        </div>
      )}
    </main>
  );
}

function placeLabel(place: number) {
  if (place === 1) return "1st";
  if (place === 2) return "2nd";
  if (place === 3) return "3rd";
  return `${place}th`;
}

function Touch({ label, onDown, onUp }: { label: string; onDown: () => void; onUp: () => void }) {
  return (
    <button
      type="button"
      className="h-12 min-w-12 rounded-md bg-panel/90 px-3 text-sm text-ink"
      onPointerDown={(e) => {
        e.preventDefault();
        onDown();
      }}
      onPointerUp={onUp}
      onPointerLeave={onUp}
      onPointerCancel={onUp}
    >
      {label}
    </button>
  );
}

declare global {
  interface Window {
    __controlsTest?: {
      getYaw: () => number;
      getSpeed: () => number;
      setKeys?: (codes: string[]) => void;
    };
  }
}
