import * as THREE from "three";
import { EffectComposer } from "three/examples/jsm/postprocessing/EffectComposer.js";
import { RenderPass } from "three/examples/jsm/postprocessing/RenderPass.js";
import { ShaderPass } from "three/examples/jsm/postprocessing/ShaderPass.js";
import { Reflector } from "three/examples/jsm/objects/Reflector.js";

type Point = { x: number; z: number; rx: number; rz: number };

function canvasTex(size: number, paint: (x: number, y: number, n: number) => [number, number, number], srgb: boolean) {
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("no 2d");
  const cells = 48;
  const grid = size / cells;
  const rand: number[] = [];
  for (let i = 0; i < (cells + 1) * (cells + 1); i++) rand.push(Math.random());
  const at = (x: number, y: number) => rand[y * (cells + 1) + x];
  const smooth = (a: number, b: number, t: number) => a + (b - a) * (t * t * (3 - 2 * t));
  const noise = (x: number, y: number) => {
    const gx = x / grid;
    const gy = y / grid;
    const x0 = Math.floor(gx);
    const y0 = Math.floor(gy);
    const tx = gx - x0;
    const ty = gy - y0;
    return smooth(smooth(at(x0, y0), at(x0 + 1, y0), tx), smooth(at(x0, y0 + 1), at(x0 + 1, y0 + 1), tx), ty);
  };
  const img = ctx.createImageData(size, size);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const n = noise(x, y);
      const [r, g, b] = paint(x, y, n);
      const i = (y * size + x) * 4;
      img.data[i] = r;
      img.data[i + 1] = g;
      img.data[i + 2] = b;
      img.data[i + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.anisotropy = 4;
  return tex;
}

export function asphaltMaps() {
  const albedo = canvasTex(256, (x, y, n) => {
    const crack = (x + y * 3) % 47 === 0 ? -24 : 0;
    const v = 88 + n * 22 + crack + (n > 0.86 ? 28 : 0);
    return [v, v + 1, v + 3];
  }, true);
  const rough = canvasTex(256, (_x, _y, n) => {
    const v = n > 0.75 ? 90 : 150 + n * 80;
    return [v, v, v];
  }, false);
  return { albedo, rough };
}

export function grassMap() {
  return canvasTex(256, (x, y, n) => {
    const blade = (x * 5 + y * 2) % 9 < 2 ? 22 : 0;
    return [48 + n * 18, 92 + n * 40 + blade, 40];
  }, true);
}

const trunkGeo = new THREE.CylinderGeometry(0.26, 0.38, 1.8, 8);
const leafGeo = new THREE.SphereGeometry(1.25, 10, 8);
const poleGeo = new THREE.CylinderGeometry(0.07, 0.09, 4.2, 8);
const lampGeo = new THREE.SphereGeometry(0.28, 10, 8);
const blockGeo = new THREE.BoxGeometry(1, 1, 1);
const hedgeGeo = new THREE.BoxGeometry(1.4, 0.7, 0.7);
const roofGeo = new THREE.ConeGeometry(0.75, 0.9, 4);
const roofMat = new THREE.MeshStandardMaterial({ color: 0xc4492c, roughness: 0.65 });
const dashGeo = new THREE.BoxGeometry(0.18, 0.04, 1.15);
const dashMat = new THREE.MeshStandardMaterial({ color: 0xf0d34a, roughness: 0.45 });

const trunkMat = new THREE.MeshStandardMaterial({ color: 0x8a5a32, roughness: 0.9 });
const leafMat = new THREE.MeshStandardMaterial({ color: 0x2f9e44, roughness: 0.85 });
const poleMat = new THREE.MeshStandardMaterial({ color: 0x2c333a, roughness: 0.45, metalness: 0.6 });
const lampMat = new THREE.MeshStandardMaterial({
  color: 0xfff1c2,
  emissive: 0xffc14a,
  emissiveIntensity: 1.15,
  roughness: 0.3,
});
const blockMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.72 });
const hedgeMat = new THREE.MeshStandardMaterial({ color: 0x2f8f45, roughness: 0.9 });

function place(mesh: THREE.InstancedMesh, index: number, dummy: THREE.Object3D) {
  dummy.updateMatrix();
  mesh.setMatrixAt(index, dummy.matrix);
}

export function addStreet(group: THREE.Group, points: Point[]) {
  const dummy = new THREE.Object3D();
  const trees: Array<{ x: number; y: number; z: number; s: number }> = [];
  const lamps: Array<{ x: number; z: number }> = [];
  const blocks: Array<{ x: number; z: number; yaw: number; sx: number; sy: number; sz: number; color: number }> = [];
  const hedges: Array<{ x: number; z: number; yaw: number }> = [];
  const colors = [0xf2efe9, 0xe7d7c4, 0xd9e2ea, 0xf0d2c4];

  for (let i = 0; i < points.length; i += 4) {
    const p = points[i];
    const yaw = Math.atan2(p.rx, p.rz);
    for (const side of [-1, 1]) {
      const treeOut = 13 + ((i / 4) % 3) * 1.6;
      trees.push({
        x: p.x + p.rx * side * treeOut,
        y: 0,
        z: p.z + p.rz * side * treeOut,
        s: 0.75 + ((i + side) % 5) * 0.12,
      });
      if (i % 8 === 0) {
        const lampOut = 9.6;
        lamps.push({ x: p.x + p.rx * side * lampOut, z: p.z + p.rz * side * lampOut });
      }
      if (i % 12 === 0) {
        hedges.push({ x: p.x + p.rx * side * 13.2, z: p.z + p.rz * side * 13.2, yaw });
      }
      if (i % 20 === 0) {
        const far = 16 + (i % 3) * 2;
        blocks.push({
          x: p.x + p.rx * side * far,
          z: p.z + p.rz * side * far,
          yaw,
          sx: 4 + (i % 3) * 1.4,
          sy: 3.2 + (i % 5) * 1.3,
          sz: 3.4,
          color: colors[(i / 4 + (side > 0 ? 1 : 0)) % colors.length],
        });
      }
    }
  }

  const trunks = new THREE.InstancedMesh(trunkGeo, trunkMat, trees.length);
  const leaves = new THREE.InstancedMesh(leafGeo, leafMat, trees.length);
  trees.forEach((t, i) => {
    dummy.position.set(t.x, 0.9 * t.s, t.z);
    dummy.rotation.set(0, 0, 0);
    dummy.scale.setScalar(t.s);
    place(trunks, i, dummy);
    dummy.position.set(t.x, 2.15 * t.s, t.z);
    dummy.scale.set(t.s, t.s * 0.82, t.s);
    place(leaves, i, dummy);
  });

  const poles = new THREE.InstancedMesh(poleGeo, poleMat, lamps.length);
  const heads = new THREE.InstancedMesh(lampGeo, lampMat, lamps.length);
  lamps.forEach((lamp, i) => {
    dummy.rotation.set(0, 0, 0);
    dummy.scale.set(1, 1, 1);
    dummy.position.set(lamp.x, 2.1, lamp.z);
    place(poles, i, dummy);
    dummy.position.set(lamp.x, 4.25, lamp.z);
    place(heads, i, dummy);
  });

  const hedgesMesh = new THREE.InstancedMesh(hedgeGeo, hedgeMat, hedges.length);
  hedges.forEach((h, i) => {
    dummy.position.set(h.x, 0.4, h.z);
    dummy.rotation.set(0, h.yaw, 0);
    dummy.scale.set(1.6, 1, 1);
    place(hedgesMesh, i, dummy);
  });

  const blocksMesh = new THREE.InstancedMesh(blockGeo, blockMat, Math.max(1, blocks.length));
  const roofs = new THREE.InstancedMesh(roofGeo, roofMat, Math.max(1, blocks.length));
  const dashes = new THREE.InstancedMesh(dashGeo, dashMat, Math.ceil(points.length / 6));
  let dash = 0;
  for (let i = 0; i < points.length; i += 6) {
    const p = points[i];
    dummy.position.set(p.x, 0.09, p.z);
    dummy.rotation.set(0, Math.atan2(p.rx, p.rz), 0);
    dummy.scale.set(1, 1, 1);
    place(dashes, dash, dummy);
    dash += 1;
  }
  dashes.count = dash;
  blocks.forEach((b, i) => {
    dummy.position.set(b.x, b.sy * 0.5, b.z);
    dummy.rotation.set(0, b.yaw, 0);
    dummy.scale.set(b.sx, b.sy, b.sz);
    place(blocksMesh, i, dummy);
    blocksMesh.setColorAt(i, new THREE.Color(b.color));
    dummy.position.set(b.x, b.sy + 0.35, b.z);
    dummy.scale.set(b.sx * 0.72, 1.3, b.sz * 0.72);
    place(roofs, i, dummy);
  });

  for (const mesh of [trunks, leaves, poles, heads, hedgesMesh, blocksMesh, roofs, dashes]) {
    mesh.castShadow = false;
    mesh.receiveShadow = true;
    group.add(mesh);
  }
}

export function addLake(group: THREE.Group) {
  const lake = new Reflector(new THREE.CircleGeometry(18, 32), {
    clipBias: 0.003,
    textureWidth: 256,
    textureHeight: 256,
    color: 0x6eb6e0,
  });
  lake.rotation.x = -Math.PI / 2;
  lake.position.y = 0.025;
  group.add(lake);
}

export function addWetLane(group: THREE.Group, points: Point[]) {
  const half = 1.45;
  const positions: number[] = [];
  const indices: number[] = [];
  for (let i = 0; i <= points.length; i++) {
    const p = points[i % points.length];
    for (const side of [-half, half]) {
      const x = p.x + p.rx * side;
      const z = p.z + p.rz * side;
      positions.push(x, -z, 0);
    }
  }
  for (let i = 0; i < points.length; i++) {
    const a = i * 2;
    indices.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geo.setIndex(indices);
  const mirror = new Reflector(geo, {
    clipBias: 0.003,
    textureWidth: 256,
    textureHeight: 256,
    multisample: 0,
    color: 0x9aa3ab,
    shader: {
      name: "WetLane",
      uniforms: {
        color: { value: null },
        tDiffuse: { value: null },
        textureMatrix: { value: null },
      },
      vertexShader: `
        uniform mat4 textureMatrix;
        varying vec4 vUv;
        void main() {
          vUv = textureMatrix * vec4(position, 1.0);
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: `
        uniform sampler2D tDiffuse;
        varying vec4 vUv;
        void main() {
          vec4 refl = texture2DProj(tDiffuse, vUv);
          vec3 wet = mix(vec3(0.16, 0.17, 0.19), refl.rgb, 0.62);
          gl_FragColor = vec4(wet, 1.0);
        }
      `,
    },
  });
  mirror.rotation.x = -Math.PI / 2;
  mirror.position.y = 0.08;
  group.add(mirror);
}

export function addShafts(scene: THREE.Scene) {
  const material = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    uniforms: { color: { value: new THREE.Color(0xfff3cc) } },
    vertexShader: `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      varying vec2 vUv;
      uniform vec3 color;
      void main() {
        float along = smoothstep(0.0, 0.15, vUv.y) * smoothstep(1.0, 0.35, vUv.y);
        float across = 1.0 - abs(vUv.x - 0.5) * 2.0;
        gl_FragColor = vec4(color, along * across * 0.045);
      }
    `,
  });
  const geo = new THREE.CylinderGeometry(1.2, 26, 110, 18, 1, true);
  for (let i = 0; i < 3; i++) {
    const shaft = new THREE.Mesh(geo, material);
    shaft.position.set(-28 + i * 26, 42, 8 - i * 14);
    shaft.rotation.z = 0.55;
    shaft.rotation.x = -0.35;
    shaft.frustumCulled = false;
    scene.add(shaft);
  }
}

const GradeShader = {
  uniforms: {
    tDiffuse: { value: null },
    contrast: { value: 1.08 },
    saturation: { value: 1.06 },
    vignette: { value: 0.16 },
    tint: { value: new THREE.Vector3(1.04, 1.0, 0.94) },
  },
  vertexShader: `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: `
    uniform sampler2D tDiffuse;
    uniform float contrast;
    uniform float saturation;
    uniform float vignette;
    uniform vec3 tint;
    varying vec2 vUv;
    void main() {
      vec4 c = texture2D(tDiffuse, vUv);
      c.rgb = (c.rgb - 0.5) * contrast + 0.5;
      float l = dot(c.rgb, vec3(0.299, 0.587, 0.114));
      c.rgb = mix(vec3(l), c.rgb, saturation) * tint;
      float vig = smoothstep(0.95, 0.28, length(vUv - 0.5));
      c.rgb *= mix(1.0 - vignette, 1.0, vig);
      gl_FragColor = vec4(c.rgb, 1.0);
    }
  `,
};

export function makeComposer(renderer: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.Camera) {
  const envScene = new THREE.Scene();
  const sky = new THREE.Mesh(
    new THREE.SphereGeometry(30, 16, 12),
    new THREE.MeshBasicMaterial({ color: 0x9fd0f5, side: THREE.BackSide }),
  );
  const turf = new THREE.Mesh(new THREE.CircleGeometry(30, 16), new THREE.MeshBasicMaterial({ color: 0x3e8f46 }));
  turf.rotation.x = -Math.PI / 2;
  const sunBall = new THREE.Mesh(new THREE.SphereGeometry(3, 12, 8), new THREE.MeshBasicMaterial({ color: 0xfff4c8 }));
  sunBall.position.set(-10, 14, 6);
  envScene.add(sky, turf, sunBall);
  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(envScene, 0).texture;
  pmrem.dispose();

  const composer = new EffectComposer(renderer);
  composer.addPass(new RenderPass(scene, camera));
  composer.addPass(new ShaderPass(GradeShader));
  return composer;
}
