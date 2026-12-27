// Basic Three.js racing prototype
let scene, camera, renderer, kart, track;
let keys = {};
let speed = 0;
let inGame = false;

function init() {
  scene = new THREE.Scene();
  scene.background = new THREE.Color(0x87ceeb);

  camera = new THREE.PerspectiveCamera(75, window.innerWidth / window.innerHeight, 0.1, 1000);
  camera.position.set(0, 5, 10);

  renderer = new THREE.WebGLRenderer({ antialias: true });
  renderer.setSize(window.innerWidth, window.innerHeight);
  document.body.appendChild(renderer.domElement);

  // Lights
  const light = new THREE.DirectionalLight(0xffffff, 1);
  light.position.set(5, 10, 5);
  scene.add(light);
  scene.add(new THREE.AmbientLight(0x404040));

  // Ground / track (simple plane for now)
  const groundGeo = new THREE.PlaneGeometry(100, 100);
  const groundMat = new THREE.MeshLambertMaterial({ color: 0x228b22 });
  track = new THREE.Mesh(groundGeo, groundMat);
  track.rotation.x = -Math.PI / 2;
  scene.add(track);

  // Simple track borders
  const borderMat = new THREE.MeshLambertMaterial({ color: 0x333333 });
  for (let i = 0; i < 4; i++) {
    const border = new THREE.Mesh(new THREE.BoxGeometry(2, 1, 40), borderMat);
    border.position.set(i === 0 || i === 1 ? (i === 0 ? -20 : 20) : 0, 0.5, i === 2 || i === 3 ? (i === 2 ? -20 : 20) : 0);
    if (i >= 2) border.rotation.y = Math.PI / 2;
    scene.add(border);
  }

  // Kart
  const kartGeo = new THREE.BoxGeometry(1.5, 0.5, 3);
  const kartMat = new THREE.MeshLambertMaterial({ color: 0xff0000 });
  kart = new THREE.Mesh(kartGeo, kartMat);
  kart.position.y = 0.5;
  scene.add(kart);

  // Simple bots placeholders
  for (let i = 0; i < 2; i++) {
    const bot = new THREE.Mesh(kartGeo, new THREE.MeshLambertMaterial({ color: 0x0000ff }));
    bot.position.set((i - 0.5) * 4, 0.5, -10);
    scene.add(bot);
  }

  window.addEventListener('resize', onWindowResize);
  window.addEventListener('keydown', (e) => keys[e.key.toLowerCase()] = true);
  window.addEventListener('keyup', (e) => keys[e.key.toLowerCase()] = false);

  animate();
}

function onWindowResize() {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
}

function animate() {
  requestAnimationFrame(animate);

  if (inGame && kart) {
    // Simple driving
    const accel = 0.05;
    const maxSpeed = 0.8;
    const turnSpeed = 0.04;

    if (keys['w'] || keys['arrowup']) speed = Math.min(speed + accel, maxSpeed);
    else if (keys['s'] || keys['arrowdown']) speed = Math.max(speed - accel, -maxSpeed * 0.5);
    else speed *= 0.95;

    if (keys['a'] || keys['arrowleft']) kart.rotation.y += turnSpeed * (speed > 0 ? 1 : -1);
    if (keys['d'] || keys['arrowright']) kart.rotation.y -= turnSpeed * (speed > 0 ? 1 : -1);

    kart.position.x += Math.sin(kart.rotation.y) * speed;
    kart.position.z += Math.cos(kart.rotation.y) * speed;

    // Camera follow
    const offset = new THREE.Vector3(0, 3, -8);
    offset.applyQuaternion(kart.quaternion);
    camera.position.copy(kart.position).add(offset);
    camera.lookAt(kart.position);
  }

  renderer.render(scene, camera);
}

function startSolo() {
  document.getElementById('lobby').style.display = 'none';
  inGame = true;
  document.getElementById('status').textContent = 'Solo vs Bots (Easy)';
}

function createLobby() {
  const code = Math.random().toString(36).substring(2, 8).toUpperCase();
  document.getElementById('status').textContent = 'Lobby created: ' + code + ' (multiplayer coming soon)';
}

function joinLobby() {
  const code = document.getElementById('joinCode').value;
  document.getElementById('status').textContent = code ? 'Joining ' + code + '...' : 'Enter a code';
}

init();
