/** D4 em 3D. Fica num arquivo à parte para o Three.js só ser baixado dentro da sala. */
import * as THREE from "three";

const R = 1.35;
const DURATION = 2400;
const VERTICES = [[1, 1, 1], [1, -1, -1], [-1, 1, -1], [-1, -1, 1]]
  .map(([x, y, z]) => new THREE.Vector3(x, y, z).setLength(R));
const UP = new THREE.Vector3(0, 1, 0);

/** Como no dado de verdade: cada face mostra um número junto de cada ponta, e vale o do topo. */
function faceTexture(numbers: number[]) {
  const size = 512;
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = size;
  const art = canvas.getContext("2d")!;
  const corners = [[size / 2, size * 0.067], [0, size * 0.933], [size, size * 0.933]];
  const center = [size / 2, (corners[0][1] + corners[1][1] * 2) / 3];
  const toward = (corner: number[], amount: number) => [center[0] + (corner[0] - center[0]) * amount, center[1] + (corner[1] - center[1]) * amount];

  const shade = art.createRadialGradient(center[0], center[1], 20, center[0], center[1], size * 0.6);
  shade.addColorStop(0, "#35596a");
  shade.addColorStop(1, "#14252e");
  art.fillStyle = shade;
  art.fillRect(0, 0, size, size);
  art.strokeStyle = "rgba(233, 196, 120, .75)";
  art.lineWidth = 7;
  art.beginPath();
  corners.map((corner) => toward(corner, 0.84)).forEach(([x, y], index) => (index ? art.lineTo(x, y) : art.moveTo(x, y)));
  art.closePath();
  art.stroke();

  art.fillStyle = "#f4e9cc";
  art.font = "bold 104px Georgia, serif";
  art.textAlign = "center";
  art.textBaseline = "middle";
  corners.forEach((corner, index) => {
    const [x, y] = toward(corner, 0.52);
    art.save();
    art.translate(x, y);
    art.rotate(Math.atan2(corner[1] - center[1], corner[0] - center[0]) + Math.PI / 2);
    art.fillText(String(numbers[index]), 0, 0);
    art.restore();
  });
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  return texture;
}

function buildDie() {
  const die = new THREE.Group();
  const gold = new THREE.MeshStandardMaterial({ color: 0xd9ad5a, metalness: 0.55, roughness: 0.28, emissive: 0x2c1c05 });
  for (let skip = 0; skip < 4; skip++) {
    const ids = [0, 1, 2, 3].filter((id) => id !== skip);
    const [a, b, c] = ids.map((id) => VERTICES[id]);
    const outward = new THREE.Vector3().subVectors(b, a).cross(new THREE.Vector3().subVectors(c, a)).dot(a);
    if (outward < 0) [ids[1], ids[2]] = [ids[2], ids[1]];
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute("position", new THREE.Float32BufferAttribute(ids.flatMap((id) => VERTICES[id].toArray()), 3));
    geometry.setAttribute("uv", new THREE.Float32BufferAttribute([0.5, 0.933, 0, 0.067, 1, 0.067], 2));
    geometry.computeVertexNormals();
    const face = new THREE.Mesh(geometry, new THREE.MeshStandardMaterial({ map: faceTexture(ids.map((id) => id + 1)), metalness: 0.2, roughness: 0.45 }));
    face.castShadow = true;
    die.add(face);
  }
  // Arestas e pontas douradas, arredondadas.
  const ball = new THREE.SphereGeometry(0.075, 20, 14);
  VERTICES.forEach((from, index) => {
    const tip = new THREE.Mesh(ball, gold);
    tip.position.copy(from);
    die.add(tip);
    for (const to of VERTICES.slice(index + 1)) {
      const path = new THREE.Vector3().subVectors(to, from);
      const edge = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, path.length(), 12), gold);
      edge.position.copy(from).addScaledVector(path, 0.5);
      edge.quaternion.setFromUnitVectors(UP, path.normalize());
      die.add(edge);
    }
  });
  return die;
}

/** Orientação final: a ponta do valor para cima e uma face quase de frente. */
function landing(value: number) {
  const top = VERTICES[value - 1];
  const upright = new THREE.Quaternion().setFromUnitVectors(top.clone().normalize(), UP);
  // A face oposta a outra ponta contém a ponta do topo.
  const front = VERTICES[value % 4].clone().negate().applyQuaternion(upright);
  return new THREE.Quaternion().setFromAxisAngle(UP, 0.72 - Math.atan2(front.x, front.z)).multiply(upright);
}

/** Queda e três quiques, em altura sobre a mesa. */
function height(p: number) {
  if (p < 0.38) return 3.6 * (1 - (p / 0.38) ** 2);
  for (const [from, to, peak] of [[0.38, 0.66, 1.2], [0.66, 0.84, 0.42], [0.84, 0.93, 0.1]]) {
    const s = (p - from) / (to - from);
    if (s >= 0 && s < 1) return 4 * peak * s * (1 - s);
  }
  return 0;
}

export function rollDie(container: HTMLElement, value: number, still: boolean, onSettle: () => void): () => void {
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
  const width = container.clientWidth || 360;
  const tall = container.clientHeight || 380;
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.setSize(width, tall);
  renderer.shadowMap.enabled = true;
  container.appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(36, width / tall, 0.1, 50);
  camera.position.set(0, 5, 7);
  camera.lookAt(0, 1, 0);
  scene.add(new THREE.HemisphereLight(0xeaf2ff, 0x14202b, 1.2));
  const sun = new THREE.DirectionalLight(0xfff2dc, 2.2);
  sun.position.set(2.5, 7, 4);
  sun.castShadow = true;
  sun.shadow.mapSize.set(1024, 1024);
  sun.shadow.radius = 5;
  scene.add(sun);
  const rim = new THREE.DirectionalLight(0x7fb4d0, 1.6);
  rim.position.set(-5, 3, -3);
  scene.add(rim);

  // Mesa: um clarão que some nas bordas e, por cima, só a sombra do dado.
  const halo = document.createElement("canvas");
  halo.width = halo.height = 256;
  const paint = halo.getContext("2d")!;
  const fade = paint.createRadialGradient(128, 128, 0, 128, 128, 128);
  fade.addColorStop(0, "rgba(122, 66, 82, .75)");
  fade.addColorStop(1, "rgba(122, 66, 82, 0)");
  paint.fillStyle = fade;
  paint.fillRect(0, 0, 256, 256);
  const glow = new THREE.Mesh(new THREE.PlaneGeometry(6, 6), new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(halo), transparent: true, depthWrite: false }));
  glow.rotation.x = -Math.PI / 2;
  glow.position.y = -0.01;
  scene.add(glow);
  const table = new THREE.Mesh(new THREE.PlaneGeometry(14, 14), new THREE.ShadowMaterial({ opacity: 0.55 }));
  table.rotation.x = -Math.PI / 2;
  table.receiveShadow = true;
  scene.add(table);

  const die = buildDie();
  scene.add(die);
  const final = landing(value);
  const axis = new THREE.Vector3(1, 0.4, -0.7).normalize();
  const spin = new THREE.Quaternion();
  const point = new THREE.Vector3();

  function pose(p: number) {
    const left = 1 - p;
    die.quaternion.copy(spin.setFromAxisAngle(axis, 17 * left ** 2.3)).multiply(final);
    // A ponta mais baixa encosta na mesa a cada quique.
    const lowest = Math.min(...VERTICES.map((vertex) => point.copy(vertex).applyQuaternion(die.quaternion).y));
    die.position.set(-1.7 * left ** 2, height(p) - lowest + 0.06, -0.9 * left ** 2);
    renderer.render(scene, camera);
  }

  let frame = 0;
  let start: number | undefined;
  function tick(now: number) {
    start ??= now;
    const p = still ? 1 : Math.min(1, (now - start) / DURATION);
    pose(p);
    if (p < 1) frame = requestAnimationFrame(tick);
    else onSettle();
  }
  frame = requestAnimationFrame(tick);

  return () => {
    cancelAnimationFrame(frame);
    scene.traverse((object) => {
      if (!(object instanceof THREE.Mesh)) return;
      object.geometry.dispose();
      const material = object.material as THREE.MeshStandardMaterial;
      material.map?.dispose();
      material.dispose();
    });
    renderer.dispose();
    renderer.forceContextLoss();
    renderer.domElement.remove();
  };
}
