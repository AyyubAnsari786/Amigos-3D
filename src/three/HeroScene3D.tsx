import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { createContactShadowTexture, detectSoftwareGl } from './proceduralModels';

export function HeroScene3D() {
  const mountRef = useRef<HTMLDivElement>(null);
  const [fallbackActive, setFallbackActive] = useState(false);

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const prefersReducedMotion =
      typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

    let renderer: THREE.WebGLRenderer;
    const isSoftwareGl = detectSoftwareGl();
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: !isSoftwareGl,
        alpha: true,
        powerPreference: 'high-performance',
      });
    } catch {
      setFallbackActive(true);
      return;
    }

    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.15;
    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
    renderer.shadowMap.enabled = !isSoftwareGl;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.setSize(container.clientWidth || 600, container.clientHeight || 560);
    container.innerHTML = '';
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    scene.fog = new THREE.FogExp2(0x07070b, 0.048);

    const pmrem = new THREE.PMREMGenerator(renderer);
    scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    pmrem.dispose();

    const camera = new THREE.PerspectiveCamera(
      40,
      (container.clientWidth || 600) / Math.max(container.clientHeight || 560, 1),
      0.1,
      100,
    );
    camera.position.set(0, 1.55, 6.4);
    camera.lookAt(0, 1.05, 0);

    // Three-point warm/cool luxury lighting rig
    const hemi = new THREE.HemisphereLight(0x8b9cf7, 0x1a1326, 0.9);
    scene.add(hemi);

    const key = new THREE.DirectionalLight(0xffe4b5, 2.8);
    key.position.set(4.5, 6.5, 5);
    key.castShadow = !isSoftwareGl;
    key.shadow.mapSize.set(1024, 1024);
    key.shadow.bias = -0.0005;
    key.shadow.normalBias = 0.02;
    scene.add(key);

    const rimPurple = new THREE.DirectionalLight(0x9b6bff, 2.2);
    rimPurple.position.set(-5, 3, -3);
    scene.add(rimPurple);

    const rimBlue = new THREE.PointLight(0x3b82f6, 5, 14);
    rimBlue.position.set(3.5, 1.2, -2.5);
    scene.add(rimBlue);

    // Materials with varied roughness/metalness
    const goldMat = new THREE.MeshPhysicalMaterial({
      color: 0xd8b247,
      metalness: 0.95,
      roughness: 0.18,
      clearcoat: 0.45,
    });
    const obsidianMat = new THREE.MeshPhysicalMaterial({
      color: 0x151520,
      metalness: 0.25,
      roughness: 0.58,
      clearcoat: 0.12,
    });
    const violetSilkMat = new THREE.MeshPhysicalMaterial({
      color: 0x7c3aed,
      emissive: 0x3b0764,
      emissiveIntensity: 0.35,
      metalness: 0.78,
      roughness: 0.26,
      clearcoat: 0.65,
    });
    const sapphireMat = new THREE.MeshPhysicalMaterial({
      color: 0x2563eb,
      emissive: 0x172554,
      emissiveIntensity: 0.28,
      metalness: 0.68,
      roughness: 0.22,
      clearcoat: 0.8,
    });

    // Contact shadow plane on floor
    const shadowTex = createContactShadowTexture();
    const shadowPlane = new THREE.Mesh(
      new THREE.PlaneGeometry(4.8, 4.8),
      new THREE.MeshBasicMaterial({ map: shadowTex, transparent: true, opacity: 0.65, depthWrite: false }),
    );
    shadowPlane.rotation.x = -Math.PI / 2;
    shadowPlane.position.y = -0.35;
    scene.add(shadowPlane);

    // Pedestal group
    const pedestalGroup = new THREE.Group();
    const baseProfile = [
      new THREE.Vector2(0, 0),
      new THREE.Vector2(1.55, 0),
      new THREE.Vector2(1.55, 0.12),
      new THREE.Vector2(1.32, 0.28),
      new THREE.Vector2(1.32, 0.44),
      new THREE.Vector2(1.18, 0.52),
      new THREE.Vector2(0, 0.52),
    ];
    const baseMesh = new THREE.Mesh(new THREE.LatheGeometry(baseProfile, 64), obsidianMat);
    baseMesh.receiveShadow = true;
    pedestalGroup.add(baseMesh);

    const baseGoldRing1 = new THREE.Mesh(new THREE.TorusGeometry(1.34, 0.024, 16, 64), goldMat);
    baseGoldRing1.rotation.x = Math.PI / 2;
    baseGoldRing1.position.y = 0.29;
    pedestalGroup.add(baseGoldRing1);

    const baseGoldRing2 = new THREE.Mesh(new THREE.TorusGeometry(1.2, 0.018, 16, 64), goldMat);
    baseGoldRing2.rotation.x = Math.PI / 2;
    baseGoldRing2.position.y = 0.5;
    pedestalGroup.add(baseGoldRing2);

    pedestalGroup.position.y = -0.34;
    scene.add(pedestalGroup);

    // Floating hero sculpture centerpiece
    const sculpture = new THREE.Group();
    sculpture.position.y = 1.48;

    const mainKnot = new THREE.Mesh(new THREE.TorusKnotGeometry(0.72, 0.21, 180, 28, 2, 3), goldMat);
    mainKnot.castShadow = true;
    sculpture.add(mainKnot);

    const innerVioletCore = new THREE.Mesh(new THREE.OctahedronGeometry(0.42, 1), violetSilkMat);
    sculpture.add(innerVioletCore);

    const innerWireframe = new THREE.Mesh(
      new THREE.IcosahedronGeometry(0.56, 0),
      new THREE.MeshBasicMaterial({ color: 0xf0d27a, wireframe: true, transparent: true, opacity: 0.35 }),
    );
    sculpture.add(innerWireframe);

    const orbitRingA = new THREE.Mesh(new THREE.TorusGeometry(1.32, 0.018, 16, 96), sapphireMat);
    orbitRingA.rotation.set(1.05, 0.35, 0);
    sculpture.add(orbitRingA);

    const orbitRingB = new THREE.Mesh(new THREE.TorusGeometry(1.58, 0.014, 16, 96), goldMat);
    orbitRingB.rotation.set(-0.85, 0.65, 0.2);
    sculpture.add(orbitRingB);

    // Satellite micro faceted gems
    const satelliteGroup = new THREE.Group();
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      const sat = new THREE.Mesh(
        new THREE.OctahedronGeometry(i % 2 === 0 ? 0.095 : 0.068, 0),
        i % 3 === 0 ? goldMat : i % 3 === 1 ? violetSilkMat : sapphireMat,
      );
      sat.position.set(Math.cos(a) * 1.9, Math.sin(a * 2) * 0.35, Math.sin(a) * 1.9);
      satelliteGroup.add(sat);
    }
    sculpture.add(satelliteGroup);

    scene.add(sculpture);

    // Floating ambient stardust particles via InstancedMesh
    const dustCount = 48;
    const dustGeo = new THREE.OctahedronGeometry(0.025, 0);
    const dustMat = new THREE.MeshBasicMaterial({ color: 0xf0d27a, transparent: true, opacity: 0.65 });
    const dustMesh = new THREE.InstancedMesh(dustGeo, dustMat, dustCount);
    const dummy = new THREE.Object3D();
    for (let i = 0; i < dustCount; i++) {
      const radius = 2.0 + Math.random() * 2.8;
      const angle = Math.random() * Math.PI * 2;
      const height = Math.random() * 3.8 - 0.3;
      dummy.position.set(Math.cos(angle) * radius, height, Math.sin(angle) * radius - 0.5);
      const scale = 0.6 + Math.random() * 1.1;
      dummy.scale.setScalar(scale);
      dummy.updateMatrix();
      dustMesh.setMatrixAt(i, dummy.matrix);
    }
    dustMesh.computeBoundingSphere();
    scene.add(dustMesh);

    // Pointer tilt tracking
    let targetTiltX = 0;
    let targetTiltY = 0;
    let currentTiltX = 0;
    let currentTiltY = 0;

    const onPointerMove = (e: PointerEvent) => {
      const rect = container.getBoundingClientRect();
      const nx = ((e.clientX - rect.left) / Math.max(rect.width, 1)) * 2 - 1;
      const ny = ((e.clientY - rect.top) / Math.max(rect.height, 1)) * 2 - 1;
      targetTiltY = THREE.MathUtils.clamp(nx * 0.35, -0.35, 0.35);
      targetTiltX = THREE.MathUtils.clamp(ny * 0.2, -0.2, 0.2);
    };
    window.addEventListener('pointermove', onPointerMove, { passive: true });

    const onResize = () => {
      const w = container.clientWidth || 600;
      const h = Math.max(container.clientHeight || 560, 1);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    };
    window.addEventListener('resize', onResize);

    const onContextLost = (e: Event) => {
      e.preventDefault();
      setFallbackActive(true);
    };
    renderer.domElement.addEventListener('webglcontextlost', onContextLost);

    if (!isSoftwareGl) {
      renderer.compile(scene, camera);
    }

    let frameId = 0;
    let disposed = false;
    const startTime = performance.now();
    let lastTime = startTime;

    function afterDraw(cb: () => void) {
      const gl = renderer.getContext() as WebGL2RenderingContext;
      const sync = gl.fenceSync?.(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      gl.flush();
      const poll = () => {
        if (disposed) {
          if (sync) gl.deleteSync?.(sync);
          return;
        }
        const state = sync && gl.getSyncParameter ? gl.getSyncParameter(sync, gl.SYNC_STATUS) : gl.SIGNALED;
        if (state === gl.UNSIGNALED) {
          frameId = window.setTimeout(poll, 5);
        } else {
          if (sync) gl.deleteSync?.(sync);
          frameId = window.setTimeout(cb, 80);
        }
      };
      frameId = window.setTimeout(poll, 5);
    }

    function renderFrame(now: number) {
      if (disposed) return;
      const dt = Math.min((now - lastTime) / 1000, 0.05);
      lastTime = now;
      const elapsed = (now - startTime) / 1000;

      if (!prefersReducedMotion) {
        currentTiltX = THREE.MathUtils.damp(currentTiltX, targetTiltX, 4.5, dt);
        currentTiltY = THREE.MathUtils.damp(currentTiltY, targetTiltY, 4.5, dt);

        sculpture.position.y = 1.48 + Math.sin(elapsed * 0.9) * 0.14;
        sculpture.rotation.x = currentTiltX;
        sculpture.rotation.y = elapsed * 0.24 + currentTiltY;
        mainKnot.rotation.z = elapsed * 0.12;
        innerVioletCore.rotation.y = -elapsed * 0.55;
        innerWireframe.rotation.y = elapsed * 0.3;
        orbitRingA.rotation.z = elapsed * 0.28;
        orbitRingB.rotation.z = -elapsed * 0.22;
        satelliteGroup.rotation.y = elapsed * 0.32;
        dustMesh.rotation.y = -elapsed * 0.04;
      }

      renderer.render(scene, camera);

      if (prefersReducedMotion) return;
      if (isSoftwareGl) {
        afterDraw(() => renderFrame(performance.now()));
      } else {
        frameId = requestAnimationFrame(renderFrame);
      }
    }

    renderFrame(startTime);

    return () => {
      disposed = true;
      cancelAnimationFrame(frameId);
      window.clearTimeout(frameId);
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('resize', onResize);
      renderer.domElement.removeEventListener('webglcontextlost', onContextLost);
      shadowTex.dispose();
      renderer.dispose();
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
    };
  }, []);

  if (fallbackActive) {
    return (
      <div className="relative flex h-full w-full items-center justify-center">
        <div className="h-72 w-72 rounded-full border border-[#d4af37]/30 bg-gradient-to-br from-[#7c3aed]/20 via-[#101018] to-[#d4af37]/15 shadow-2xl" />
      </div>
    );
  }

  return <div ref={mountRef} className="h-full w-full" aria-label="Interactive 3D sculpture showcase" />;
}
