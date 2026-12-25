import * as THREE from 'three';
import type { ProceduralSculptureType } from '../types';

export interface FinishPreset {
  id: string;
  label: string;
  color: number;
  accent: number;
  roughness: number;
  metalness: number;
  clearcoat?: number;
  emissive?: number;
  emissiveIntensity?: number;
  swatch: string;
}

export const FINISH_PRESETS: FinishPreset[] = [
  {
    id: 'gold',
    label: 'Antique Gold',
    color: 0xd4af37,
    accent: 0x26232c,
    roughness: 0.24,
    metalness: 0.92,
    clearcoat: 0.35,
    swatch: 'linear-gradient(135deg, #f3dc8a 0%, #b88b22 100%)',
  },
  {
    id: 'obsidian',
    label: 'Obsidian Matte',
    color: 0x20212a,
    accent: 0xd4af37,
    roughness: 0.62,
    metalness: 0.22,
    clearcoat: 0.08,
    swatch: 'linear-gradient(135deg, #3c3e4d 0%, #121218 100%)',
  },
  {
    id: 'purple',
    label: 'Royal Violet',
    color: 0x7c3aed,
    accent: 0xe6c86e,
    roughness: 0.28,
    metalness: 0.72,
    clearcoat: 0.55,
    swatch: 'linear-gradient(135deg, #a78bfa 0%, #5b21b6 100%)',
  },
  {
    id: 'sapphire',
    label: 'Sapphire Resin',
    color: 0x2563eb,
    accent: 0xd8b45c,
    roughness: 0.2,
    metalness: 0.58,
    clearcoat: 0.85,
    swatch: 'linear-gradient(135deg, #60a5fa 0%, #1e3a8a 100%)',
  },
  {
    id: 'ivory',
    label: 'Ivory Marble',
    color: 0xe6e1d6,
    accent: 0xc8a44d,
    roughness: 0.52,
    metalness: 0.06,
    clearcoat: 0.2,
    swatch: 'linear-gradient(135deg, #f7f4ec 0%, #c9c1b2 100%)',
  },
  {
    id: 'bronze',
    label: 'Brushed Bronze',
    color: 0x8c5f3c,
    accent: 0x1a1a22,
    roughness: 0.34,
    metalness: 0.84,
    clearcoat: 0.25,
    swatch: 'linear-gradient(135deg, #c28e5c 0%, #5c3a21 100%)',
  },
];

export function detectSoftwareGl(): boolean {
  try {
    const canvas = document.createElement('canvas');
    const gl = canvas.getContext('webgl2') || canvas.getContext('webgl');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param) || '');
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return true;
  }
}

export function createContactShadowTexture(): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const grad = ctx.createRadialGradient(size / 2, size / 2, 12, size / 2, size / 2, size / 2);
  grad.addColorStop(0, 'rgba(0, 0, 0, 0.72)');
  grad.addColorStop(0.55, 'rgba(0, 0, 0, 0.28)');
  grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makePlinth(radius: number, height: number, accentMat: THREE.Material, bodyMat: THREE.Material): THREE.Group {
  const group = new THREE.Group();
  const baseProfile = [
    new THREE.Vector2(0, 0),
    new THREE.Vector2(radius * 1.08, 0),
    new THREE.Vector2(radius * 1.08, height * 0.28),
    new THREE.Vector2(radius * 0.96, height * 0.45),
    new THREE.Vector2(radius * 0.96, height * 0.8),
    new THREE.Vector2(radius * 0.88, height),
    new THREE.Vector2(0, height),
  ];
  const baseMesh = new THREE.Mesh(new THREE.LatheGeometry(baseProfile, 48), bodyMat);
  baseMesh.castShadow = true;
  baseMesh.receiveShadow = true;
  group.add(baseMesh);

  const ring = new THREE.Mesh(new THREE.TorusGeometry(radius * 0.95, 0.025, 16, 64), accentMat);
  ring.rotation.x = Math.PI / 2;
  ring.position.y = height * 0.82;
  group.add(ring);

  return group;
}

function addLotusPetals(
  group: THREE.Group,
  count: number,
  ringRadius: number,
  yOffset: number,
  scale: number,
  tilt: number,
  material: THREE.Material,
) {
  const petalShape = new THREE.Shape();
  petalShape.moveTo(0, 0);
  petalShape.quadraticCurveTo(0.28 * scale, 0.22 * scale, 0, 0.62 * scale);
  petalShape.quadraticCurveTo(-0.28 * scale, 0.22 * scale, 0, 0);

  const petalGeo = new THREE.ExtrudeGeometry(petalShape, {
    depth: 0.05 * scale,
    bevelEnabled: true,
    bevelThickness: 0.02 * scale,
    bevelSize: 0.02 * scale,
    bevelSegments: 2,
  });
  petalGeo.translate(0, 0, -0.025 * scale);

  for (let i = 0; i < count; i++) {
    const angle = (i / count) * Math.PI * 2;
    const pivot = new THREE.Group();
    pivot.position.set(Math.cos(angle) * ringRadius, yOffset, Math.sin(angle) * ringRadius);
    pivot.rotation.y = -angle + Math.PI / 2;
    const mesh = new THREE.Mesh(petalGeo, material);
    mesh.rotation.x = tilt;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    pivot.add(mesh);
    group.add(pivot);
  }
}

export function buildProceduralSculpture(
  type: ProceduralSculptureType,
  finish: FinishPreset,
  wireframe = false,
): { group: THREE.Group; primaryMaterials: THREE.MeshPhysicalMaterial[] } {
  const group = new THREE.Group();

  const primaryMat = new THREE.MeshPhysicalMaterial({
    color: finish.color,
    roughness: finish.roughness,
    metalness: finish.metalness,
    clearcoat: finish.clearcoat ?? 0.3,
    clearcoatRoughness: 0.18,
    wireframe,
  });

  const accentMat = new THREE.MeshPhysicalMaterial({
    color: finish.accent,
    roughness: Math.min(0.85, Math.max(0.18, finish.roughness + (finish.roughness > 0.45 ? -0.27 : 0.32))),
    metalness: finish.metalness > 0.5 ? 0.25 : 0.88,
    clearcoat: 0.2,
    wireframe,
  });

  const violetGlowMat = new THREE.MeshPhysicalMaterial({
    color: 0x7c3aed,
    emissive: 0x4c1d95,
    emissiveIntensity: 0.42,
    roughness: 0.22,
    metalness: 0.65,
    wireframe,
  });

  const plinthMat = new THREE.MeshPhysicalMaterial({
    color: 0x16161f,
    roughness: 0.68,
    metalness: 0.18,
    wireframe,
  });

  const goldTrimMat = new THREE.MeshPhysicalMaterial({
    color: 0xd4af37,
    roughness: 0.22,
    metalness: 0.94,
    wireframe,
  });

  const primaryMaterials: THREE.MeshPhysicalMaterial[] = [primaryMat];

  if (type === 'ganesha' || type === 'buddha' || type === 'lotus') {
    const plinth = makePlinth(1.18, 0.36, goldTrimMat, plinthMat);
    group.add(plinth);
    addLotusPetals(group, 14, 0.82, 0.34, 0.95, 0.95, accentMat);
    addLotusPetals(group, 10, 0.62, 0.42, 0.72, 0.68, primaryMat);

    // Ornate halo / prabhavali ring behind sculpture
    const halo = new THREE.Mesh(new THREE.TorusGeometry(0.92, 0.055, 16, 64), goldTrimMat);
    halo.position.set(0, 1.56, -0.34);
    halo.castShadow = true;
    group.add(halo);

    const haloInner = new THREE.Mesh(new THREE.TorusGeometry(0.76, 0.018, 12, 64), violetGlowMat);
    haloInner.position.set(0, 1.56, -0.34);
    group.add(haloInner);

    if (type === 'lotus') {
      const knot = new THREE.Mesh(new THREE.TorusKnotGeometry(0.46, 0.14, 140, 24, 2, 3), primaryMat);
      knot.position.set(0, 1.38, 0);
      knot.castShadow = true;
      group.add(knot);
      const core = new THREE.Mesh(new THREE.OctahedronGeometry(0.24, 0), violetGlowMat);
      core.position.set(0, 1.38, 0);
      group.add(core);
    } else if (type === 'ganesha') {
      // Stylized seated Ganesha silhouette
      const baseLeg = new THREE.Mesh(new THREE.TorusGeometry(0.48, 0.16, 18, 36), primaryMat);
      baseLeg.rotation.x = Math.PI / 2;
      baseLeg.position.set(0, 0.62, 0.04);
      baseLeg.scale.set(1.15, 0.88, 0.9);
      baseLeg.castShadow = true;
      group.add(baseLeg);

      const torso = new THREE.Mesh(new THREE.SphereGeometry(0.42, 32, 24), primaryMat);
      torso.scale.set(0.96, 1.12, 0.86);
      torso.position.set(0, 1.04, 0);
      torso.castShadow = true;
      group.add(torso);

      const head = new THREE.Mesh(new THREE.SphereGeometry(0.32, 32, 24), primaryMat);
      head.scale.set(0.98, 1.06, 0.94);
      head.position.set(0, 1.64, 0.04);
      head.castShadow = true;
      group.add(head);

      // Ears
      [-1, 1].forEach((side) => {
        const ear = new THREE.Mesh(new THREE.SphereGeometry(0.22, 24, 18), primaryMat);
        ear.scale.set(0.35, 1.08, 0.82);
        ear.position.set(side * 0.34, 1.62, -0.02);
        ear.rotation.z = side * -0.25;
        ear.castShadow = true;
        group.add(ear);
      });

      // Curved trunk via TubeGeometry
      const trunkCurve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(0, 1.56, 0.3),
        new THREE.Vector3(0, 1.32, 0.48),
        new THREE.Vector3(-0.08, 1.12, 0.46),
        new THREE.Vector3(-0.22, 1.08, 0.36),
      ]);
      const trunk = new THREE.Mesh(new THREE.TubeGeometry(trunkCurve, 28, 0.095, 16, false), primaryMat);
      trunk.castShadow = true;
      group.add(trunk);

      // Tiered crown (mukut)
      const crownProfile = [
        new THREE.Vector2(0, 0),
        new THREE.Vector2(0.24, 0),
        new THREE.Vector2(0.2, 0.14),
        new THREE.Vector2(0.14, 0.28),
        new THREE.Vector2(0.08, 0.4),
        new THREE.Vector2(0.02, 0.48),
      ];
      const crown = new THREE.Mesh(new THREE.LatheGeometry(crownProfile, 28), goldTrimMat);
      crown.position.set(0, 1.9, 0.02);
      crown.castShadow = true;
      group.add(crown);
    } else {
      // Serene meditating Buddha silhouette
      const legs = new THREE.Mesh(new THREE.TorusGeometry(0.52, 0.16, 18, 42), primaryMat);
      legs.rotation.x = Math.PI / 2;
      legs.scale.set(1.18, 0.85, 0.86);
      legs.position.set(0, 0.62, 0.02);
      legs.castShadow = true;
      group.add(legs);

      const torso = new THREE.Mesh(
        new THREE.LatheGeometry(
          [
            new THREE.Vector2(0, 0),
            new THREE.Vector2(0.42, 0),
            new THREE.Vector2(0.36, 0.4),
            new THREE.Vector2(0.46, 0.72),
            new THREE.Vector2(0.2, 0.86),
            new THREE.Vector2(0.14, 0.96),
          ],
          36,
        ),
        primaryMat,
      );
      torso.position.set(0, 0.68, 0);
      torso.castShadow = true;
      group.add(torso);

      const shoulderTrim = new THREE.Mesh(new THREE.TorusGeometry(0.34, 0.032, 12, 36, Math.PI * 1.15), goldTrimMat);
      shoulderTrim.position.set(0, 1.36, 0.14);
      shoulderTrim.rotation.set(0.75, 0.2, -0.5);
      group.add(shoulderTrim);

      const head = new THREE.Mesh(new THREE.SphereGeometry(0.27, 32, 24), primaryMat);
      head.position.set(0, 1.78, 0.02);
      head.scale.set(0.95, 1.1, 0.95);
      head.castShadow = true;
      group.add(head);

      const ushnisha = new THREE.Mesh(new THREE.SphereGeometry(0.12, 20, 16), goldTrimMat);
      ushnisha.position.set(0, 2.08, 0.01);
      group.add(ushnisha);

      const bowl = new THREE.Mesh(new THREE.SphereGeometry(0.14, 24, 14, 0, Math.PI * 2, Math.PI * 0.45, Math.PI * 0.55), goldTrimMat);
      bowl.position.set(0, 0.92, 0.34);
      group.add(bowl);
    }
  } else if (type === 'wolf') {
    const plinth = makePlinth(1.12, 0.3, goldTrimMat, plinthMat);
    group.add(plinth);

    const flatPrimary = primaryMat.clone();
    flatPrimary.flatShading = true;
    primaryMaterials.push(flatPrimary);

    const flatAccent = goldTrimMat.clone();
    flatAccent.flatShading = true;

    // Faceted low-poly seated wolf body
    const haunches = new THREE.Mesh(new THREE.DodecahedronGeometry(0.56, 0), flatPrimary);
    haunches.scale.set(0.85, 1.05, 1.15);
    haunches.position.set(0, 0.72, -0.18);
    haunches.castShadow = true;
    group.add(haunches);

    const chest = new THREE.Mesh(new THREE.IcosahedronGeometry(0.52, 0), flatPrimary);
    chest.scale.set(0.92, 1.25, 0.96);
    chest.position.set(0, 1.28, 0.06);
    chest.castShadow = true;
    group.add(chest);

    const ruff = new THREE.Mesh(new THREE.OctahedronGeometry(0.46, 0), flatAccent);
    ruff.scale.set(1.02, 0.7, 0.85);
    ruff.position.set(0, 1.56, 0.14);
    group.add(ruff);

    const head = new THREE.Mesh(new THREE.IcosahedronGeometry(0.34, 0), flatPrimary);
    head.scale.set(0.88, 0.9, 1.12);
    head.position.set(0, 1.92, 0.22);
    head.castShadow = true;
    group.add(head);

    const snout = new THREE.Mesh(new THREE.ConeGeometry(0.16, 0.48, 5), flatAccent);
    snout.rotation.x = Math.PI / 2 + 0.15;
    snout.position.set(0, 1.85, 0.56);
    group.add(snout);

    [-1, 1].forEach((side) => {
      const ear = new THREE.Mesh(new THREE.ConeGeometry(0.11, 0.34, 4), flatPrimary);
      ear.position.set(side * 0.2, 2.26, 0.16);
      ear.rotation.z = side * -0.16;
      group.add(ear);

      const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.11, 0.92, 6), flatPrimary);
      leg.position.set(side * 0.26, 0.72, 0.34);
      leg.castShadow = true;
      group.add(leg);
    });

    const tail = new THREE.Mesh(new THREE.ConeGeometry(0.2, 0.78, 5), flatAccent);
    tail.rotation.x = -0.9;
    tail.position.set(0.28, 0.56, -0.68);
    group.add(tail);
  } else if (type === 'lithophane') {
    // Sleek dark anodized base
    const base = new THREE.Mesh(new THREE.CylinderGeometry(0.95, 1.02, 0.18, 48), plinthMat);
    base.scale.set(1.2, 1, 0.75);
    base.position.y = 0.09;
    base.castShadow = true;
    group.add(base);

    const rim = new THREE.Mesh(new THREE.TorusGeometry(0.92, 0.02, 12, 48), goldTrimMat);
    rim.rotation.x = Math.PI / 2;
    rim.scale.set(1.2, 0.75, 1);
    rim.position.y = 0.18;
    group.add(rim);

    // Curved glowing lithophane arc
    const arcGeo = new THREE.CylinderGeometry(1.1, 1.1, 1.38, 48, 12, true, -0.62, 1.24);
    const lithoMat = new THREE.MeshPhysicalMaterial({
      color: 0xfff1d6,
      emissive: 0xffa733,
      emissiveIntensity: 0.75,
      roughness: 0.45,
      metalness: 0.04,
      side: THREE.DoubleSide,
      wireframe,
    });
    const screen = new THREE.Mesh(arcGeo, lithoMat);
    screen.position.set(0, 1.02, 0.55);
    group.add(screen);

    // Metallic frame bars
    [-0.7, 0.7].forEach((yOffset) => {
      const bar = new THREE.Mesh(new THREE.TorusGeometry(1.1, 0.032, 12, 40, 1.26), accentMat);
      bar.rotation.x = Math.PI / 2;
      bar.rotation.z = Math.PI / 2 - 0.63;
      bar.position.set(0, 1.02 + yOffset, 0.55);
      group.add(bar);
    });

    const bulb = new THREE.PointLight(0xffb54c, 3.2, 4.5);
    bulb.position.set(0, 1.02, 0.1);
    group.add(bulb);
  } else if (type === 'villa') {
    const slate = new THREE.Mesh(new THREE.BoxGeometry(2.4, 0.14, 1.9), plinthMat);
    slate.position.y = 0.07;
    slate.receiveShadow = true;
    group.add(slate);

    const glassMat = new THREE.MeshPhysicalMaterial({
      color: 0xf7c979,
      emissive: 0xd98a2b,
      emissiveIntensity: 0.35,
      roughness: 0.12,
      metalness: 0.15,
      wireframe,
    });

    const poolMat = new THREE.MeshPhysicalMaterial({
      color: 0x2563eb,
      roughness: 0.08,
      metalness: 0.15,
      clearcoat: 1,
      wireframe,
    });

    const floor1 = new THREE.Mesh(new THREE.BoxGeometry(1.6, 0.55, 1.0), primaryMat);
    floor1.position.set(-0.1, 0.42, -0.15);
    floor1.castShadow = true;
    group.add(floor1);

    const floor2 = new THREE.Mesh(new THREE.BoxGeometry(1.3, 0.5, 0.9), primaryMat);
    floor2.position.set(0.22, 0.96, -0.1);
    floor2.castShadow = true;
    group.add(floor2);

    const overhang = new THREE.Mesh(new THREE.BoxGeometry(1.85, 0.06, 1.15), goldTrimMat);
    overhang.position.set(0.05, 0.71, 0.05);
    group.add(overhang);

    const roof = new THREE.Mesh(new THREE.BoxGeometry(1.55, 0.06, 1.1), goldTrimMat);
    roof.position.set(0.22, 1.24, 0.02);
    group.add(roof);

    const win1 = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.42, 0.04), glassMat);
    win1.position.set(-0.08, 0.42, 0.36);
    group.add(win1);

    const win2 = new THREE.Mesh(new THREE.BoxGeometry(0.88, 0.38, 0.04), glassMat);
    win2.position.set(0.2, 0.96, 0.36);
    group.add(win2);

    const pool = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.05, 0.44), poolMat);
    pool.position.set(-0.4, 0.16, 0.62);
    group.add(pool);
  } else if (type === 'car') {
    const pedestal = new THREE.Mesh(new THREE.BoxGeometry(2.5, 0.14, 1.35), plinthMat);
    pedestal.position.y = 0.07;
    pedestal.receiveShadow = true;
    group.add(pedestal);

    const trim = new THREE.Mesh(new THREE.BoxGeometry(2.54, 0.025, 1.39), goldTrimMat);
    trim.position.y = 0.14;
    group.add(trim);

    const bodyShape = new THREE.Shape();
    bodyShape.moveTo(-1.05, 0.12);
    bodyShape.lineTo(1.08, 0.12);
    bodyShape.quadraticCurveTo(1.18, 0.28, 0.86, 0.42);
    bodyShape.lineTo(0.25, 0.56);
    bodyShape.quadraticCurveTo(-0.05, 0.72, -0.45, 0.66);
    bodyShape.lineTo(-0.98, 0.44);
    bodyShape.quadraticCurveTo(-1.14, 0.32, -1.05, 0.12);

    const bodyGeo = new THREE.ExtrudeGeometry(bodyShape, {
      depth: 0.78,
      bevelEnabled: true,
      bevelThickness: 0.06,
      bevelSize: 0.05,
      bevelSegments: 4,
    });
    bodyGeo.translate(0, 0, -0.39);
    const chassis = new THREE.Mesh(bodyGeo, primaryMat);
    chassis.position.y = 0.14;
    chassis.castShadow = true;
    group.add(chassis);

    const canopy = new THREE.Mesh(
      new THREE.SphereGeometry(0.42, 24, 18),
      new THREE.MeshPhysicalMaterial({ color: 0x0f172a, roughness: 0.08, metalness: 0.85, clearcoat: 1, wireframe }),
    );
    canopy.scale.set(1.55, 0.42, 0.78);
    canopy.position.set(-0.08, 0.68, 0);
    group.add(canopy);

    const spoiler = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.04, 0.92), goldTrimMat);
    spoiler.position.set(-0.98, 0.68, 0);
    group.add(spoiler);

    [
      [-0.66, 0.46],
      [-0.66, -0.46],
      [0.64, 0.46],
      [0.64, -0.46],
    ].forEach(([wx, wz]) => {
      const wheel = new THREE.Mesh(new THREE.CylinderGeometry(0.21, 0.21, 0.12, 24), plinthMat);
      wheel.rotation.x = Math.PI / 2;
      wheel.position.set(wx, 0.35, wz);
      wheel.castShadow = true;
      group.add(wheel);

      const rim = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.12, 0.135, 12), goldTrimMat);
      rim.rotation.x = Math.PI / 2;
      rim.position.set(wx, 0.35, wz);
      group.add(rim);
    });
  } else if (type === 'planter') {
    const potPts = [
      new THREE.Vector2(0, 0),
      new THREE.Vector2(0.58, 0),
      new THREE.Vector2(0.76, 0.35),
      new THREE.Vector2(0.86, 0.85),
      new THREE.Vector2(0.72, 1.38),
      new THREE.Vector2(0.64, 1.38),
      new THREE.Vector2(0.68, 1.1),
      new THREE.Vector2(0, 1.1),
    ];
    const pot = new THREE.Mesh(new THREE.LatheGeometry(potPts, 18), primaryMat);
    pot.castShadow = true;
    pot.receiveShadow = true;
    group.add(pot);

    for (let i = 0; i < 16; i++) {
      const angle = (i / 16) * Math.PI * 2;
      const rib = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.055, 1.3, 8), i % 2 === 0 ? primaryMat : goldTrimMat);
      rib.position.set(Math.cos(angle) * 0.74, 0.68, Math.sin(angle) * 0.74);
      rib.rotation.z = Math.sin(angle) * 0.12;
      rib.rotation.x = Math.cos(angle) * -0.12;
      group.add(rib);
    }

    const tray = new THREE.Mesh(new THREE.CylinderGeometry(0.7, 0.66, 0.09, 32), plinthMat);
    tray.position.y = 0.045;
    group.add(tray);
  } else if (type === 'keychain') {
    const medallion = new THREE.Mesh(new THREE.CylinderGeometry(0.85, 0.85, 0.16, 48), primaryMat);
    medallion.rotation.x = Math.PI / 2;
    medallion.position.y = 1.12;
    medallion.castShadow = true;
    group.add(medallion);

    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.85, 0.06, 16, 48), goldTrimMat);
    ring.position.y = 1.12;
    group.add(ring);

    const emblem = new THREE.Mesh(new THREE.OctahedronGeometry(0.36, 0), violetGlowMat);
    emblem.position.set(0, 1.12, 0.08);
    emblem.scale.set(1, 1, 0.42);
    group.add(emblem);

    const loop = new THREE.Mesh(new THREE.TorusGeometry(0.22, 0.04, 12, 24), goldTrimMat);
    loop.position.set(0, 2.08, 0);
    group.add(loop);
  } else {
    // Architectural desk organizer / trophy
    const base = makePlinth(1.1, 0.24, goldTrimMat, plinthMat);
    group.add(base);
    const tower = new THREE.Mesh(new THREE.BoxGeometry(0.95, 1.2, 0.6), primaryMat);
    tower.position.set(0, 0.84, 0);
    tower.castShadow = true;
    group.add(tower);
    const collar = new THREE.Mesh(new THREE.BoxGeometry(1.02, 0.08, 0.66), goldTrimMat);
    collar.position.set(0, 0.86, 0);
    group.add(collar);
    const gem = new THREE.Mesh(new THREE.TorusKnotGeometry(0.32, 0.09, 96, 18, 2, 3), violetGlowMat);
    gem.position.set(0, 1.72, 0);
    group.add(gem);
  }

  // Normalize bottom pivot to y=0
  const box = new THREE.Box3().setFromObject(group);
  if (!box.isEmpty()) {
    group.position.y -= box.min.y;
  }

  return { group, primaryMaterials };
}
