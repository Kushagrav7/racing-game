import { useEffect, useRef, useState } from "react";
import {
  COURSES,
  DRIVERS,
  LAPS,
  courseById,
  createRace,
  playerOf,
  angDelta,
  stepRace,
  type Difficulty,
  type ItemKind,
  type Race,
} from "./sim";
import { musicOn, startMusic, stopMusic } from "./music";

const threeReady = typeof window === "undefined" ? null : import("three");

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

const ITEM_HINT: Record<ItemKind, string> = {
  spark: "Space for a burst of speed.",
  seeker: "Space sends it at the kart ahead.",
  slick: "Space drops a slick behind you.",
  aegis: "Space blocks the next hit.",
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
  const [track, setTrack] = useState(COURSES[0].id);
  const [music, setMusic] = useState(false);
  const trackRef = useRef(COURSES[0].id);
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
      const THREE = await (threeReady ?? import("three"));
      const look = await import("./look");
      if (dead) return;

      const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.25));
      renderer.setClearColor(0x7ec8f8);
      renderer.toneMapping = THREE.ACESFilmicToneMapping;
      renderer.toneMappingExposure = 1.05;
      renderer.outputColorSpace = THREE.SRGBColorSpace;
      renderer.shadowMap.enabled = true;
      renderer.shadowMap.type = THREE.PCFSoftShadowMap;
      const scene = new THREE.Scene();
      const skyPaint = document.createElement("canvas");
      skyPaint.width = 4;
      skyPaint.height = 256;
      const skyCtx = skyPaint.getContext("2d");
      if (skyCtx) {
        const grd = skyCtx.createLinearGradient(0, 0, 0, 256);
        grd.addColorStop(0, "#6eabe8");
        grd.addColorStop(0.45, "#b9ddf8");
        grd.addColorStop(1, "#e7f4cf");
        skyCtx.fillStyle = grd;
        skyCtx.fillRect(0, 0, 4, 256);
      }
      const skyTex = new THREE.CanvasTexture(skyPaint);
      skyTex.colorSpace = THREE.SRGBColorSpace;
      scene.background = skyTex;
      scene.fog = new THREE.Fog(0xd7efc8, 160, 380);
      const camera = new THREE.PerspectiveCamera(58, 1, 0.1, 400);

      const shade = document.createElement("canvas");
      shade.width = 8;
      shade.height = 1;
      const sg = shade.getContext("2d");
      if (sg) {
        ["#4a4a4a", "#6e6e6e", "#909090", "#b0b0b0", "#c8c8c8", "#dcdcdc", "#eeeeee", "#ffffff"].forEach((hex, i) => {
          sg.fillStyle = hex;
          sg.fillRect(i, 0, 1, 1);
        });
      }
      const gradient = new THREE.CanvasTexture(shade);
      gradient.magFilter = THREE.NearestFilter;
      gradient.minFilter = THREE.NearestFilter;
      const toon = (color: number) => new THREE.MeshToonMaterial({ color, gradientMap: gradient });

      scene.add(new THREE.HemisphereLight(0xcfe9ff, 0x6d7a55, 0.7));
      const sun = new THREE.DirectionalLight(0xfff6e4, 1.7);
      sun.position.set(-40, 70, 24);
      sun.castShadow = false;
      sun.shadow.mapSize.set(1024, 1024);
      sun.shadow.camera.near = 8;
      sun.shadow.camera.far = 180;
      sun.shadow.camera.left = -80;
      sun.shadow.camera.right = 80;
      sun.shadow.camera.top = 80;
      sun.shadow.camera.bottom = -80;
      scene.add(sun);

      const grass = look.grassMap();
      grass.repeat.set(40, 40);
      const ground = new THREE.Mesh(
        new THREE.CircleGeometry(220, 64),
        new THREE.MeshStandardMaterial({ map: grass, color: 0x8fd06a, roughness: 1 }),
      );
      ground.rotation.x = -Math.PI / 2;
      ground.position.y = -0.06;
      ground.receiveShadow = true;
      scene.add(ground);

      for (let i = 0; i < 9; i++) {
        const hill = new THREE.Mesh(
          new THREE.SphereGeometry(14 + (i % 3) * 7, 24, 16),
          new THREE.MeshStandardMaterial({ color: i % 2 ? 0x57b85a : 0x3e9a48, roughness: 1 }),
        );
        const ang = (i / 9) * Math.PI * 2;
        hill.position.set(Math.cos(ang) * 130, -10, Math.sin(ang) * 100);
        scene.add(hill);
      }
      for (let i = 0; i < 6; i++) {
        const cloud = new THREE.Mesh(
          new THREE.SphereGeometry(6, 16, 12),
          new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 1 }),
        );
        cloud.scale.set(2.2, 0.45, 1.1);
        cloud.position.set(Math.cos(i * 1.2) * 150, 42 + (i % 3) * 6, Math.sin(i * 1.7) * 110);
        scene.add(cloud);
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
      const { albedo, rough } = look.asphaltMaps();
      const roadMat = new THREE.MeshPhysicalMaterial({
        map: albedo,
        roughnessMap: rough,
        roughness: 0.78,
        metalness: 0.04,
        vertexColors: true,
        envMapIntensity: 0.35,
      });
      const courseGroups = new Map<string, import("three").Group>();
      const roadGeos: import("three").BufferGeometry[] = [];
      const half = 7.4;
      const lanes = [-half, -half + 0.85, half - 0.85, half];

      for (const course of COURSES) {
        const group = new THREE.Group();
        const points = course.points;
        const roadGeo = new THREE.BufferGeometry();
        const positions: number[] = [];
        const colors: number[] = [];
        const uvs: number[] = [];
        const indices: number[] = [];
        for (let i = 0; i <= points.length; i++) {
          const p = points[i % points.length];
          const u = (i % points.length) / points.length;
          const boost = course.boosts.some(([a, b]) => u > a && u < b);
          const asphalt: [number, number, number] = boost ? [0.35, 0.95, 1] : [1, 1, 1];
          const curb: [number, number, number] = Math.floor(i / 4) % 2 ? [1, 1, 1] : [1, 0.28, 0.32];
          for (let k = 0; k < 4; k++) {
            positions.push(p.x + p.rx * lanes[k], 0, p.z + p.rz * lanes[k]);
            const c = k === 0 || k === 3 ? curb : asphalt;
            colors.push(c[0], c[1], c[2]);
            uvs.push((i / points.length) * 36, k * 2);
          }
        }
        for (let i = 0; i < points.length; i++) {
          const a = i * 4;
          for (let k = 0; k < 3; k++) indices.push(a + k, a + k + 1, a + 4 + k, a + k + 1, a + 5 + k, a + 4 + k);
        }
        roadGeo.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
        roadGeo.setAttribute("color", new THREE.Float32BufferAttribute(colors, 3));
        roadGeo.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
        roadGeo.setIndex(indices);
        roadGeo.computeVertexNormals();
        roadGeos.push(roadGeo);
        const road = new THREE.Mesh(roadGeo, roadMat);
        road.position.y = 0.055;
        road.receiveShadow = true;
        group.add(road);
        look.addStreet(group, points);

        const stripe = new THREE.LineLoop(
          new THREE.BufferGeometry().setFromPoints(points.map((p) => new THREE.Vector3(p.x, 0.16, p.z))),
          new THREE.LineDashedMaterial({ color: 0xffe14a, dashSize: 1.6, gapSize: 1.1 }),
        );
        stripe.computeLineDistances();
        group.add(stripe);

        const wallMatRed = toon(0xff4d4d);
        const wallMatWhite = toon(0xf4f4f4);
        for (const side of [-1, 1]) {
          for (let seg = 0; seg < points.length; seg += 8) {
            const g = new THREE.BufferGeometry();
            const wp: number[] = [];
            const count = Math.min(8, points.length - seg);
            for (let j = 0; j <= count; j++) {
              const p = points[(seg + j) % points.length];
              wp.push(p.x + p.rx * side * (half + 0.45), 0, p.z + p.rz * side * (half + 0.45));
              wp.push(p.x + p.rx * side * (half + 0.45), 0.72, p.z + p.rz * side * (half + 0.45));
            }
            const wi: number[] = [];
            for (let j = 0; j < count; j++) {
              const a = j * 2;
              wi.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
            }
            g.setAttribute("position", new THREE.Float32BufferAttribute(wp, 3));
            g.setIndex(wi);
            g.computeVertexNormals();
            group.add(new THREE.Mesh(g, Math.floor(seg / 8) % 2 ? wallMatRed : wallMatWhite));
          }
        }

        const line = course.sample(0);
        for (const side of [-1, 1]) {
          const post = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.22, 3.6, 12), toon(0xffffff));
          post.position.set(line.x + line.rx * side * 6.4, 1.8, line.z + line.rz * side * 6.4);
          group.add(post);
        }
        const banner = new THREE.Mesh(
          new THREE.PlaneGeometry(12.2, 1.15),
          new THREE.MeshBasicMaterial({ map: flagTex, side: THREE.DoubleSide }),
        );
        banner.position.set(line.x, 3.25, line.z);
        banner.lookAt(line.x - Math.sin(line.yaw), 3.25, line.z - Math.cos(line.yaw));
        group.add(banner);
        const startLine = new THREE.Mesh(
          new THREE.PlaneGeometry(14.2, 1.15),
          new THREE.MeshBasicMaterial({ map: flagTex, side: THREE.DoubleSide }),
        );
        startLine.rotation.order = "YXZ";
        startLine.rotation.y = line.yaw;
        startLine.rotation.x = -Math.PI / 2;
        startLine.position.set(line.x, 0.07, line.z);
        group.add(startLine);

        if (course.id === "lakeside") look.addLake(group);

        scene.add(group);
        group.visible = course.id === trackRef.current;
        courseGroups.set(course.id, group);
      }

      const crateMat = new THREE.MeshStandardMaterial({
        color: 0xffc857,
        emissive: 0xff9a00,
        emissiveIntensity: 1.6,
        roughness: 0.35,
        metalness: 0.15,
      });
      const starMat = new THREE.MeshStandardMaterial({
        color: 0xffffff,
        emissive: 0xfff6d0,
        emissiveIntensity: 1.2,
        roughness: 0.2,
      });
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

      const tireGeo = new THREE.CylinderGeometry(0.38, 0.38, 0.28, 20);
      const hubGeo = new THREE.CylinderGeometry(0.15, 0.15, 0.3, 14);
      const coat = (color: number) =>
        new THREE.MeshPhysicalMaterial({
          color,
          roughness: 0.18,
          metalness: 0.12,
          clearcoat: 1,
          clearcoatRoughness: 0.04,
          envMapIntensity: 1.4,
        });
      const tireMat = new THREE.MeshStandardMaterial({ color: 0x1a1a1a, roughness: 0.92 });
      const hubMat = new THREE.MeshStandardMaterial({ color: 0xf4f4f4, roughness: 0.3, metalness: 0.7 });
      const skinMat = new THREE.MeshStandardMaterial({ color: 0xffd3b6, roughness: 0.6 });
      const eyeMat = new THREE.MeshStandardMaterial({ color: 0x1b1b1b, roughness: 0.4 });
      const shadowMat = new THREE.MeshBasicMaterial({ color: 0x14301c, transparent: true, opacity: 0.28, depthWrite: false });
      const karts = raceRef.current.racers.map((r) => {
        const root = new THREE.Group();
        const paint = coat(r.color);
        const trim = coat(r.accent);
        const shell = new THREE.Mesh(new THREE.SphereGeometry(0.72, 24, 18), paint);
        shell.scale.set(1.05, 0.5, 1.55);
        shell.position.set(0, 0.58, 0.05);
        shell.castShadow = true;
        shell.receiveShadow = true;
        root.add(shell);
        const nose = new THREE.Mesh(new THREE.SphereGeometry(0.42, 20, 14), trim);
        nose.scale.set(1.15, 0.62, 0.9);
        nose.position.set(0, 0.58, 1.05);
        root.add(nose);
        const spoiler = new THREE.Mesh(new THREE.BoxGeometry(1.28, 0.07, 0.28), trim);
        spoiler.position.set(0, 1.02, -0.95);
        root.add(spoiler);
        for (const x of [-0.46, 0.46]) {
          const strut = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 0.4, 8), tireMat);
          strut.position.set(x, 0.82, -0.95);
          root.add(strut);
        }
        const seat = new THREE.Mesh(new THREE.SphereGeometry(0.36, 16, 12), toon(0x2a2d38));
        seat.scale.set(1, 0.45, 0.8);
        seat.position.set(0, 0.78, -0.12);
        root.add(seat);
        const torso = new THREE.Mesh(new THREE.SphereGeometry(0.28, 16, 12), paint);
        torso.scale.set(0.9, 0.85, 0.7);
        torso.position.set(0, 1.08, -0.02);
        root.add(torso);
        const head = new THREE.Mesh(new THREE.SphereGeometry(0.26, 18, 14), skinMat);
        head.position.set(0, 1.46, 0.02);
        root.add(head);
        const hair = new THREE.Mesh(new THREE.SphereGeometry(0.25, 16, 12, 0, Math.PI * 2, 0, Math.PI * 0.55), trim);
        hair.position.set(0, 1.5, -0.02);
        root.add(hair);
        for (const x of [-0.08, 0.08]) {
          const eye = new THREE.Mesh(new THREE.SphereGeometry(0.045, 10, 8), eyeMat);
          eye.position.set(x, 1.48, 0.22);
          root.add(eye);
        }
        const wheels: import("three").Object3D[] = [];
        const front: import("three").Object3D[] = [];
        for (const [wx, wz, steered] of [
          [0.78, 0.72, true],
          [-0.78, 0.72, true],
          [0.78, -0.74, false],
          [-0.78, -0.74, false],
        ] as const) {
          const steer = new THREE.Group();
          const spin = new THREE.Group();
          const tire = new THREE.Mesh(tireGeo, tireMat);
          tire.rotation.z = Math.PI / 2;
          const hub = new THREE.Mesh(hubGeo, hubMat);
          hub.rotation.z = Math.PI / 2;
          spin.add(tire, hub);
          steer.add(spin);
          steer.position.set(wx, 0.38, wz);
          root.add(steer);
          wheels.push(spin);
          if (steered) front.push(steer);
        }
        const bubble = new THREE.Mesh(
          new THREE.SphereGeometry(1.45, 20, 14),
          new THREE.MeshToonMaterial({ color: 0x9ad7ff, gradientMap: gradient, transparent: true, opacity: 0.35 }),
        );
        bubble.position.y = 0.9;
        bubble.visible = false;
        root.add(bubble);
        const flame = new THREE.Mesh(
          new THREE.ConeGeometry(0.2, 0.7, 14),
          new THREE.MeshStandardMaterial({ color: 0xff7a1a, emissive: 0xff4d00, emissiveIntensity: 3.4, roughness: 0.4 }),
        );
        flame.rotation.x = Math.PI / 2;
        flame.position.set(0, 0.48, -1.25);
        flame.visible = false;
        root.add(flame);
        const sparks = [-0.7, 0.7].map((x) => {
          const s = new THREE.Mesh(
            new THREE.SphereGeometry(0.12, 10, 8),
            new THREE.MeshStandardMaterial({ color: 0xffb703, emissive: 0xff8c00, emissiveIntensity: 2.4 }),
          );
          s.position.set(x, 0.2, -0.85);
          s.visible = false;
          root.add(s);
          return s;
        });
        scene.add(root);
        const blob = new THREE.Mesh(new THREE.CircleGeometry(1.2, 16), shadowMat);
        blob.rotation.x = -Math.PI / 2;
        scene.add(blob);
        return { root, wheels, front, paint, trim, bubble, flame, sparks, head, blob, prevYaw: r.yaw };
      });

      const composer = look.makeComposer(renderer, scene, camera);

      const resize = () => {
        const w = canvas.clientWidth || 1;
        const h = canvas.clientHeight || 1;
        renderer.setSize(w, h, false);
        composer.setPixelRatio(renderer.getPixelRatio());
        composer.setSize(w, h);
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
        const shown = courseById(raceRef.current.courseId);
        const projectScale = (() => {
          let max = 40;
          for (const p of shown.points) max = Math.max(max, Math.abs(p.x), Math.abs(p.z));
          return (Math.min(w, h) * 0.42) / max;
        })();
        const project = (x: number, z: number) => [w * 0.5 + x * projectScale, h * 0.52 + z * projectScale];
        ctx.beginPath();
        shown.points.forEach((p, i) => {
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
        const shownId = phaseNow === "menu" ? trackRef.current : race.courseId;
        const shown = courseById(shownId);
        for (const [id, group] of courseGroups) group.visible = id === shownId;

        race.racers.forEach((r, i) => {
          const kart = karts[i];
          kart.paint.color.setHex(r.color);
          kart.trim.color.setHex(r.accent);
          const hop = r.spin > 0 ? 0.25 : Math.sin(now * 0.012 + i) * 0.03;
          kart.root.position.set(r.x, hop, r.z);
          kart.blob.position.set(r.x, 0.065, r.z);
          kart.root.rotation.y = r.yaw + Math.PI;
          const lean = Math.max(-0.18, Math.min(0.18, angDelta(kart.prevYaw, r.yaw) * 7));
          kart.prevYaw = r.yaw;
          kart.root.rotation.z = lean;
          for (const w of kart.wheels) w.rotation.x -= r.speed * dt * 0.55;
          for (const w of kart.front) w.rotation.y = lean * -1.6;
          kart.bubble.visible = r.shield;
          kart.flame.visible = r.boost > 0;
          kart.flame.scale.setScalar(r.boost > 0 ? 0.75 + Math.sin(now * 0.04) * 0.25 : 1);
          for (const s of kart.sparks) s.visible = r.drift > 0.12;
          kart.head.position.y = 1.46 + Math.sin(now * 0.006 + i * 1.3) * 0.035;
          kart.root.scale.setScalar(r.spin > 0 ? 0.92 : 1);
        });

        race.crates.forEach((c, i) => {
          const p = shown.sample(c.u);
          const mesh = crateMeshes[i];
          mesh.visible = c.alive;
          const bob = Math.sin(now * 0.004 + i) ;
          mesh.position.set(p.x, 1.15 + bob * 0.18, p.z);
          mesh.rotation.y = now * 0.0016;
          mesh.rotation.x = bob * 0.15;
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
            const p = shown.sample(s.u);
            m.position.set(p.x, 0.85, p.z);
            m.rotation.y = p.yaw;
          }
        });

        const you = playerOf(race);
        const { fx, fz } = { fx: -Math.sin(you.yaw), fz: -Math.cos(you.yaw) };
        if (phaseNow === "menu") {
          const t = now * 0.00012;
          let span = 70;
          for (const p of shown.points) span = Math.max(span, Math.hypot(p.x, p.z));
          camera.position.set(Math.cos(t) * (span * 0.95), span * 0.38, Math.sin(t) * (span * 0.7));
          camera.lookAt(0, 0, 0);
          camera.fov += (58 - camera.fov) * 0.08;
        } else {
          const desiredX = you.x - fx * 8.4;
          const desiredZ = you.z - fz * 8.4;
          const k = 1 - Math.exp(-3.4 * dt);
          camera.position.x += (desiredX - camera.position.x) * k;
          camera.position.y += (5.1 - camera.position.y) * k;
          camera.position.z += (desiredZ - camera.position.z) * k;
          camera.lookAt(you.x + fx * 3.2, 1.25, you.z + fz * 3.2);
          const want = you.boost > 0 ? 66 : 58;
          camera.fov += (want - camera.fov) * 0.08;
        }
        camera.updateProjectionMatrix();
        composer.render();
        if (phaseNow !== "menu") drawMap();
        raf = requestAnimationFrame(frame);
      };
      raf = requestAnimationFrame(frame);

      cleanups.push(() => {
        renderer.dispose();
        composer.dispose();
        roadGeos.forEach((g) => g.dispose());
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
    startMusic();
    setMusic(true);
    raceRef.current = createRace(driver, difficulty, racerName, trackRef.current);
    phaseRef.current = "racing";
    setPhase("racing");
    setHud(snapshot(raceRef.current));
  }

  function pickTrack(id: string) {
    trackRef.current = id;
    setTrack(id);
    if (phaseRef.current === "menu") {
      raceRef.current = createRace(driver, difficulty, racerName, id);
    }
  }

  function flipMusic() {
    if (musicOn()) {
      stopMusic();
      setMusic(false);
    } else {
      startMusic();
      setMusic(true);
    }
  }

  function backToMenu() {
    phaseRef.current = "menu";
    setPhase("menu");
  }

  const press = (key: keyof typeof touchRef.current, down: boolean) => {
    touchRef.current[key] = down;
  };

  return (
    <main className="boot-sky fixed inset-0 font-sans text-ink">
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
            <p className="mt-4 text-sm text-muted">Pick a track</p>
            <div className="mt-2 grid grid-cols-1 gap-2 sm:grid-cols-3">
              {COURSES.map((c) => (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => pickTrack(c.id)}
                  className={`rounded-md border px-3 py-2 text-left ${track === c.id ? "border-go bg-go/15" : "border-line"}`}
                >
                  <span className="block text-sm font-semibold">{c.name}</span>
                  <span className="block text-sm text-muted">{c.blurb}</span>
                </button>
              ))}
            </div>
            <p className="mt-4 text-sm text-muted">Items. Press Space to use one.</p>
            <ul className="mt-1 space-y-1 text-sm text-muted">
              <li><span className="font-semibold text-ink">Boost.</span> A short burst of speed.</li>
              <li><span className="font-semibold text-ink">Rocket.</span> Chases the kart ahead.</li>
              <li><span className="font-semibold text-ink">Oil.</span> Drops a slick behind you.</li>
              <li><span className="font-semibold text-ink">Shield.</span> Blocks the next hit.</li>
            </ul>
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
                onClick={flipMusic}
                className="rounded-md border border-line px-3 py-2 text-sm text-muted"
              >
                {music ? "Music on" : "Music off"}
              </button>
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
            <div className="mt-2 text-sm font-semibold">{hud.item ? ITEM_LABEL[hud.item] : "No item"}</div>
            {hud.item && <div className="mt-1 max-w-44 text-sm text-muted">{ITEM_HINT[hud.item]}</div>}
            <div className="mt-1 h-1.5 w-24 rounded-sm bg-line">
              <div className="h-full rounded-sm bg-go" style={{ width: `${Math.round(hud.drift * 100)}%` }} />
            </div>
            <div className="mt-1 text-sm text-muted">{hud.shield ? "Shield is up" : hud.boost ? "Boosting" : "Drift, then let go"}</div>
          </div>
          <ol className="pointer-events-none absolute top-64 right-3 hidden rounded-md bg-panel/80 px-3 py-2 text-sm sm:block">
            {hud.standings.map((s) => (
              <li key={`${s.place}-${s.name}`} className={s.you ? "font-semibold text-go" : "text-muted"}>
                {s.place}. {s.name}
                {s.you ? " (you)" : ""}
              </li>
            ))}
          </ol>
          <button
            type="button"
            onClick={flipMusic}
            className="absolute bottom-3 left-3 hidden rounded-md bg-panel/90 px-3 py-2 text-sm text-ink sm:block"
          >
            {music ? "Music on" : "Music off"}
          </button>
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
