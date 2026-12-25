import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { STLLoader } from 'three/addons/loaders/STLLoader.js';
import { RotateCcw, Pause, Play, Grid3X3, ChevronDown, ChevronUp, Loader2, Box } from 'lucide-react';
import type { ModelFormat, ProceduralSculptureType } from '../types';
import {
  buildProceduralSculpture,
  createContactShadowTexture,
  detectSoftwareGl,
  FINISH_PRESETS,
  type FinishPreset,
} from './proceduralModels';

interface ModelViewer3DProps {
  modelUrl?: string;
  modelFormat?: ModelFormat;
  proceduralType?: ProceduralSculptureType;
  heightClass?: string;
  initialFinishId?: string;
  label?: string;
}

export function ModelViewer3D({
  modelUrl,
  modelFormat = 'procedural',
  proceduralType = 'ganesha',
  heightClass = 'h-[420px] md:h-[520px]',
  initialFinishId = 'gold',
  label = 'Interactive 3D Preview',
}: ModelViewer3DProps) {
  const mountRef = useRef<HTMLDivElement>(null);
  const [finishId, setFinishId] = useState(initialFinishId);
  const [wireframe, setWireframe] = useState(false);
  const [autoRotate, setAutoRotate] = useState(true);
  const [dockOpen, setDockOpen] = useState(true);
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [fallbackActive, setFallbackActive] = useState(false);

  const controlsRef = useRef<OrbitControls | null>(null);
  const cameraRef = useRef<THREE.PerspectiveCamera | null>(null);
  const requestRenderRef = useRef<(() => void) | null>(null);
  const autoRotateRef = useRef(autoRotate);
  autoRotateRef.current = autoRotate;

  const activeFinish: FinishPreset =
    FINISH_PRESETS.find((f) => f.id === finishId) || FINISH_PRESETS[0];

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const isSoftwareGl = detectSoftwareGl();
    let renderer: THREE.WebGLRenderer;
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
    renderer.toneMappingExposure = 1.12;
    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
    renderer.shadowMap.enabled = !isSoftwareGl;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.setSize(container.clientWidth || 500, container.clientHeight || 420);
    container.innerHTML = '';
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    scene.fog = new THREE.FogExp2(0x0b0b12, 0.04);

    const pmrem = new THREE.PMREMGenerator(renderer);
    scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    pmrem.dispose();

    const camera = new THREE.PerspectiveCamera(
      38,
      (container.clientWidth || 500) / Math.max(container.clientHeight || 420, 1),
      0.1,
      100,
    );
    camera.position.set(2.9, 2.2, 3.8);
    cameraRef.current = camera;

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.target.set(0, 1.0, 0);
    controls.enableDamping = !isSoftwareGl;
    controls.dampingFactor = 0.08;
    controls.minDistance = 1.5;
    controls.maxDistance = 9.0;
    controls.maxPolarAngle = Math.PI * 0.49;
    controls.autoRotate = !isSoftwareGl && autoRotateRef.current;
    controls.autoRotateSpeed = 1.4;
    controls.update();
    controlsRef.current = controls;

    // Three-point studio lighting
    scene.add(new THREE.HemisphereLight(0xa5b4fc, 0x1e162e, 0.95));
    const key = new THREE.DirectionalLight(0xffe8c2, 2.6);
    key.position.set(4, 6, 4);
    key.castShadow = !isSoftwareGl;
    key.shadow.bias = -0.0005;
    key.shadow.normalBias = 0.02;
    scene.add(key);

    const rim = new THREE.DirectionalLight(0x8b5cf6, 1.8);
    rim.position.set(-4, 3, -3);
    scene.add(rim);

    // Subtle circular stage ring & contact shadow
    const shadowTex = createContactShadowTexture();
    const shadowPlane = new THREE.Mesh(
      new THREE.PlaneGeometry(3.8, 3.8),
      new THREE.MeshBasicMaterial({ map: shadowTex, transparent: true, opacity: 0.65, depthWrite: false }),
    );
    shadowPlane.rotation.x = -Math.PI / 2;
    shadowPlane.position.y = -0.01;
    scene.add(shadowPlane);

    const stageRing = new THREE.Mesh(
      new THREE.RingGeometry(1.48, 1.52, 64),
      new THREE.MeshBasicMaterial({ color: 0xd4af37, transparent: true, opacity: 0.25, side: THREE.DoubleSide }),
    );
    stageRing.rotation.x = -Math.PI / 2;
    stageRing.position.y = 0.002;
    scene.add(stageRing);

    const subjectRoot = new THREE.Group();
    scene.add(subjectRoot);

    let frameId = 0;
    let disposed = false;
    let renderBusy = false;
    let renderDirty = false;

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

    function requestRender() {
      if (disposed) return;
      if (renderBusy) {
        renderDirty = true;
        return;
      }
      renderBusy = true;
      frameId = requestAnimationFrame(() => {
        if (disposed) return;
        renderDirty = false;
        controls.autoRotate = !isSoftwareGl && autoRotateRef.current;
        controls.update();
        renderer.render(scene, camera);
        const done = () => {
          renderBusy = false;
          if (!disposed && (renderDirty || (!isSoftwareGl && autoRotateRef.current))) {
            requestRender();
          }
        };
        if (isSoftwareGl) afterDraw(done);
        else done();
      });
    }
    requestRenderRef.current = requestRender;

    controls.addEventListener('change', requestRender);

    const normalizeAndMount = (obj: THREE.Object3D) => {
      const box = new THREE.Box3().setFromObject(obj);
      if (!box.isEmpty()) {
        const size = box.getSize(new THREE.Vector3());
        const center = box.getCenter(new THREE.Vector3());
        const maxDim = Math.max(size.x, size.y, size.z, 0.001);
        const scale = 2.1 / maxDim;
        obj.scale.setScalar(scale);
        obj.position.set(-center.x * scale, -box.min.y * scale, -center.z * scale);
      }
      subjectRoot.add(obj);
      const updatedBox = new THREE.Box3().setFromObject(subjectRoot);
      const updatedCenter = updatedBox.getCenter(new THREE.Vector3());
      controls.target.set(0, Math.max(0.55, updatedCenter.y), 0);
      controls.update();
      requestRender();
    };

    const mountProceduralFallback = () => {
      const built = buildProceduralSculpture(proceduralType, activeFinish, wireframe);
      normalizeAndMount(built.group);
    };

    const hasExternalFile =
      Boolean(modelUrl) && (modelFormat === 'glb' || modelFormat === 'gltf' || modelFormat === 'stl');

    setLoadError(null);
    if (hasExternalFile && modelUrl) {
      setLoading(true);
      if (modelFormat === 'stl') {
        const loader = new STLLoader();
        loader.load(
          modelUrl,
          (geometry) => {
            if (disposed) return;
            geometry.computeVertexNormals();
            const mat = new THREE.MeshPhysicalMaterial({
              color: activeFinish.color,
              roughness: activeFinish.roughness,
              metalness: activeFinish.metalness,
              clearcoat: activeFinish.clearcoat ?? 0.3,
              wireframe,
            });
            const mesh = new THREE.Mesh(geometry, mat);
            mesh.castShadow = true;
            mesh.receiveShadow = true;
            mesh.rotation.x = -Math.PI / 2;
            normalizeAndMount(mesh);
            setLoading(false);
          },
          undefined,
          () => {
            if (disposed) return;
            setLoading(false);
            setLoadError('Unable to load uploaded STL file; displaying interactive fallback sculpture.');
            mountProceduralFallback();
          },
        );
      } else {
        const loader = new GLTFLoader();
        loader.load(
          modelUrl,
          (gltf) => {
            if (disposed) return;
            gltf.scene.traverse((child) => {
              if ((child as THREE.Mesh).isMesh) {
                const m = child as THREE.Mesh;
                m.castShadow = true;
                m.receiveShadow = true;
                if (wireframe && m.material && 'wireframe' in m.material) {
                  (m.material as THREE.MeshStandardMaterial).wireframe = true;
                }
              }
            });
            normalizeAndMount(gltf.scene);
            setLoading(false);
          },
          undefined,
          () => {
            if (disposed) return;
            setLoading(false);
            setLoadError('Unable to load uploaded GLB/GLTF model; displaying interactive fallback sculpture.');
            mountProceduralFallback();
          },
        );
      }
    } else {
      mountProceduralFallback();
    }

    const onResize = () => {
      if (!container) return;
      const w = container.clientWidth || 500;
      const h = Math.max(container.clientHeight || 420, 1);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
      requestRender();
    };
    window.addEventListener('resize', onResize);

    const onContextLost = (e: Event) => {
      e.preventDefault();
      setFallbackActive(true);
    };
    renderer.domElement.addEventListener('webglcontextlost', onContextLost);

    requestRender();

    return () => {
      disposed = true;
      cancelAnimationFrame(frameId);
      window.clearTimeout(frameId);
      window.removeEventListener('resize', onResize);
      controls.removeEventListener('change', requestRender);
      controls.dispose();
      renderer.domElement.removeEventListener('webglcontextlost', onContextLost);
      shadowTex.dispose();
      renderer.dispose();
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
    };
  }, [modelUrl, modelFormat, proceduralType, finishId, wireframe]);

  useEffect(() => {
    if (autoRotate && requestRenderRef.current) {
      requestRenderRef.current();
    }
  }, [autoRotate]);

  const handleResetView = () => {
    if (cameraRef.current && controlsRef.current) {
      cameraRef.current.position.set(2.9, 2.2, 3.8);
      controlsRef.current.target.set(0, 1.0, 0);
      controlsRef.current.update();
      requestRenderRef.current?.();
    }
  };

  if (fallbackActive) {
    return (
      <div className={`relative flex w-full flex-col items-center justify-center rounded-xl border border-white/10 bg-[#0d0d14] ${heightClass}`}>
        <Box className="h-10 w-10 text-[#d4af37]/70" />
        <p className="mt-3 text-sm text-zinc-400">3D WebGL preview is unavailable on this browser.</p>
      </div>
    );
  }

  return (
    <div className={`relative w-full overflow-hidden rounded-xl border border-white/10 bg-gradient-to-b from-[#13131e] via-[#0b0b12] to-[#08080d] ${heightClass}`}>
      {/* Isolated WebGL mount container */}
      <div ref={mountRef} className="h-full w-full cursor-grab active:cursor-grabbing" aria-label={label} />

      {/* Minimal top label */}
      <div className="pointer-events-none absolute top-4 left-4 flex items-center gap-2 text-xs text-zinc-300">
        <span className="font-medium text-[#f0d27a]">
          {modelUrl && modelFormat !== 'procedural' ? `${modelFormat.toUpperCase()} 3D Model` : '3D Studio Preview'}
        </span>
        <span aria-hidden="true" className="text-zinc-600">·</span>
        <span className="text-zinc-400">Drag to rotate · Scroll to zoom</span>
      </div>

      {loading && (
        <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center bg-[#08080d]/70">
          <Loader2 className="h-7 w-7 animate-spin text-[#d4af37]" />
          <span className="mt-2 text-xs text-zinc-300">Loading 3D mesh…</span>
        </div>
      )}

      {loadError && (
        <div className="pointer-events-none absolute top-11 left-4 right-4 text-xs text-amber-300">
          {loadError}
        </div>
      )}

      {/* Collapsible bottom control dock (solid rgba backing to avoid backdrop-filter stalls over WebGL) */}
      <div className="absolute bottom-3 left-1/2 z-10 flex w-[min(94%,640px)] -translate-x-1/2 flex-col items-center">
        <button
          type="button"
          onClick={() => setDockOpen((v) => !v)}
          className="mb-1.5 flex items-center gap-1.5 rounded-md border border-white/12 bg-[#12121b]/95 px-2.5 py-1 text-[11px] font-medium text-zinc-300 transition-colors hover:border-[#d4af37]/50 hover:text-white"
        >
          {dockOpen ? <ChevronDown className="h-3.5 w-3.5" /> : <ChevronUp className="h-3.5 w-3.5" />}
          <span>{dockOpen ? 'Hide Controls' : 'Show Controls'}</span>
        </button>

        {dockOpen && (
          <div className="flex w-full flex-wrap items-center justify-between gap-2 rounded-lg border border-white/12 bg-[#12121b]/95 px-3 py-2 shadow-2xl">
            <div className="flex items-center gap-1.5" role="group" aria-label="Material finishes">
              {FINISH_PRESETS.map((preset) => (
                <button
                  key={preset.id}
                  type="button"
                  title={preset.label}
                  aria-label={`Finish: ${preset.label}`}
                  onClick={() => setFinishId(preset.id)}
                  className={`h-6 w-6 rounded-full border transition-transform ${
                    finishId === preset.id
                      ? 'scale-110 border-[#f0d27a] ring-2 ring-[#d4af37]/40'
                      : 'border-white/25 hover:scale-105'
                  }`}
                  style={{ background: preset.swatch }}
                />
              ))}
            </div>

            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => setAutoRotate((v) => !v)}
                className="flex items-center gap-1 rounded-md border border-white/10 bg-white/5 px-2.5 py-1.5 text-xs text-zinc-200 transition-colors hover:border-[#d4af37]/40 hover:text-white whitespace-nowrap shrink-0"
              >
                {autoRotate ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
                <span>{autoRotate ? 'Pause' : 'Spin'}</span>
              </button>
              <button
                type="button"
                onClick={() => setWireframe((v) => !v)}
                className={`flex items-center gap-1 rounded-md border px-2.5 py-1.5 text-xs transition-colors whitespace-nowrap shrink-0 ${
                  wireframe
                    ? 'border-[#d4af37]/60 bg-[#d4af37]/15 text-[#f0d27a]'
                    : 'border-white/10 bg-white/5 text-zinc-200 hover:border-[#d4af37]/40 hover:text-white'
                }`}
              >
                <Grid3X3 className="h-3.5 w-3.5" />
                <span>Mesh</span>
              </button>
              <button
                type="button"
                onClick={handleResetView}
                className="flex items-center gap-1 rounded-md border border-white/10 bg-white/5 px-2.5 py-1.5 text-xs text-zinc-200 transition-colors hover:border-[#d4af37]/40 hover:text-white whitespace-nowrap shrink-0"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                <span>Reset</span>
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
