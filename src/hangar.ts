import * as THREE from 'three';

export function createHangar(container: HTMLElement) {
  const renderer = new THREE.WebGLRenderer({ antialias: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  container.append(renderer.domElement);

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x050b17);
  scene.fog = new THREE.FogExp2(0x050b17, 0.022);
  const camera = new THREE.PerspectiveCamera(52, 1, 0.1, 220);
  camera.position.set(0, 2.35, 10);
  camera.lookAt(0, 2.35, -12);

  const grid = new THREE.GridHelper(120, 60, 0x66c7ef, 0x153b55);
  grid.position.z = -30;
  scene.add(grid);

  const ring = new THREE.Mesh(
    new THREE.TorusGeometry(9, 0.14, 12, 80),
    new THREE.MeshBasicMaterial({ color: 0x7ce0ff }),
  );
  ring.position.set(0, 4, -48);
  scene.add(ring);

  const starPositions: number[] = [];
  for (let i = 0; i < 380; i++) {
    starPositions.push(
      Math.sin(i * 245.21) * 115,
      Math.cos(i * 122.39) * 65 + 18,
      -52 - (i * 37 % 100),
    );
  }
  const stars = new THREE.BufferGeometry().setAttribute(
    'position', new THREE.Float32BufferAttribute(starPositions, 3),
  );
  scene.add(new THREE.Points(stars,
    new THREE.PointsMaterial({ color: 0xb9ddf2, size: 0.42, fog: false })));

  const doorWidth = 12;
  const closedOffset = doorWidth / 2;
  const doorGeometry = new THREE.BoxGeometry(doorWidth, 11, 0.4);
  const doorMaterial = new THREE.MeshBasicMaterial({ color: 0x172d42 });
  const seamMaterial = new THREE.MeshBasicMaterial({ color: 0xf38c5f });
  const doors = [-1, 1].map((side) => {
    const door = new THREE.Mesh(doorGeometry, doorMaterial);
    const outlines = new THREE.LineSegments(
      new THREE.EdgesGeometry(doorGeometry),
      new THREE.LineBasicMaterial({ color: 0x46647f }),
    );
    const edge = new THREE.Mesh(new THREE.BoxGeometry(0.05, 10.6, 0.05), seamMaterial);
    edge.position.set(-side * (closedOffset - 0.12), 0, 0.23);
    door.add(outlines, edge);
    door.position.set(side * closedOffset, 2.35, 0);
    scene.add(door);
    return door;
  });

  function draw(progress: number) {
    doors.forEach((door, index) => {
      door.position.x = (index === 0 ? -1 : 1) * (closedOffset + doorWidth * progress);
    });
    renderer.render(scene, camera);
  }

  let progress = 0;
  const resize = new ResizeObserver(() => {
    const { clientWidth, clientHeight } = container;
    if (!clientWidth || !clientHeight) return;
    renderer.setSize(clientWidth, clientHeight);
    camera.aspect = clientWidth / clientHeight;
    camera.updateProjectionMatrix();
    draw(progress);
  });
  resize.observe(container);

  return {
    open(reducedMotion: boolean, onOpened: () => void) {
      if (reducedMotion) {
        progress = 1;
        draw(progress);
        onOpened();
        return;
      }
      const startedAt = performance.now();
      function animate(now: number) {
        const time = Math.min((now - startedAt) / 1100, 1);
        progress = 1 - (1 - time) ** 3;
        draw(progress);
        if (time < 1) window.requestAnimationFrame(animate);
        else onOpened();
      }
      window.requestAnimationFrame(animate);
    },
  };
}
