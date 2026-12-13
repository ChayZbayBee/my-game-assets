import React, { useEffect, useRef } from 'react';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import {
  CoopPeer,
  GamePhase,
  LiveHudSnapshot,
  PerspectiveMode,
  ResourceId,
  StructureKind,
  WorldState,
} from './types';
import { BIOME_LABELS, CROP_DEFS, STRUCTURE_BLUEPRINTS } from './worldData';
import { biomeAt, groundHeightAt, roadFactorAt, WATER_LEVEL, WORLD_RADIUS } from './terrain';
import { createProceduralTextureLibrary, ProceduralTextureLibrary } from './textures';
import {
  buildFirstPersonRig,
  buildHorseMesh,
  buildKnightMesh,
  buildLivestockMesh,
  buildRockMesh,
  buildStructureMesh,
  buildTreeMesh,
  createBeveledPrism,
  createSculptedOrganicBlob,
  HorseRig,
  KnightRig,
} from './proceduralMeshes';
import { medievalAudio } from './audio';

interface ResourceNode {
  id: string;
  kind: 'tree' | 'stone' | 'iron' | 'herbs';
  x: number;
  z: number;
  mesh: THREE.Group;
  cooldown: number;
}

interface SiegeSoldier {
  id: string;
  side: 'allied' | 'enemy';
  hp: number;
  x: number;
  z: number;
  mesh: THREE.Group;
  attackCd: number;
  hitFlash: number;
}

interface WorldCanvasProps {
  phase: GamePhase;
  world: WorldState;
  perspective: PerspectiveMode;
  buildModeKind: StructureKind | null;
  ledgerOpen: boolean;
  peers: CoopPeer[];
  onHudUpdate: (snapshot: LiveHudSnapshot) => void;
  onGatherResource: (resource: ResourceId, amount: number, label: string) => void;
  onHarvestPlot: (plotId: string) => void;
  onWaterPlot: (plotId: string) => void;
  onDrinkWell: () => void;
  onPlaceStructure: (kind: StructureKind, x: number, z: number, rotation: number) => void;
  onCancelBuild: () => void;
  onSiegeProgress: (delta: { alliedLost: number; enemyLost: number; gateDamage: number; playerHit?: number }) => void;
  onTogglePerspective: () => void;
  onPlayerMoveSync: (pos: { x: number; y: number; z: number; rotation: number; mounted: boolean }) => void;
  mountTriggerRef: React.MutableRefObject<(() => void) | null>;
  interactTriggerRef: React.MutableRefObject<(() => void) | null>;
  swingTriggerRef: React.MutableRefObject<(() => void) | null>;
}

// Pre-allocated scratch vectors (zero GC in render loop)
const _camTarget = new THREE.Vector3();
const _camLook = new THREE.Vector3();
const _forward = new THREE.Vector3();
const _right = new THREE.Vector3();
const _moveDir = new THREE.Vector3();
const _skyColor = new THREE.Color();
const _fogColor = new THREE.Color();
const _sunColor = new THREE.Color();
const _dummyMatrix = new THREE.Matrix4();
const _dummyPos = new THREE.Vector3();
const _dummyQuat = new THREE.Quaternion();
const _dummyScale = new THREE.Vector3();

function detectSoftwareGl(): boolean {
  try {
    const probe = document.createElement('canvas');
    const gl = probe.getContext('webgl2');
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

export const WorldCanvas: React.FC<WorldCanvasProps> = (props) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const propsRef = useRef(props);
  propsRef.current = props;

  // Mutable scene handles synced without remounting WebGLRenderer
  const syncHooksRef = useRef<{
    rebuildStructures?: () => void;
    rebuildFarms?: () => void;
    rebuildAnimals?: () => void;
    rebuildKnight?: () => void;
    rebuildBuildPreview?: () => void;
    syncSiege?: () => void;
    syncPeers?: () => void;
  }>({});

  // Trigger selective scene updates when React WorldState slices change
  const structKey = props.world.structures.map((s) => `${s.id}:${s.kind}`).join('|');
  const farmKey = props.world.farmPlots
    .map((f) => `${f.id}:${f.crop || 'e'}:${Math.floor(f.progress * 4)}:${f.watered ? 1 : 0}`)
    .join('|');
  const animalKey = props.world.animals.map((a) => `${a.id}:${a.kind}:${a.coatColor}`).join('|');
  const knightLookKey = `${props.world.knight.primaryColor}|${props.world.knight.secondaryColor}|${props.world.knight.equippedArmor.id}|${props.world.knight.equippedWeapon.id}`;
  const siegeKey = props.world.siege
    ? `${props.world.siege.active}:${props.world.siege.targetKingdomId}:${props.world.siege.outcome}`
    : 'none';
  const peerKey = props.peers.map((p) => `${p.id}:${p.primaryColor}`).join('|');

  useEffect(() => {
    syncHooksRef.current.rebuildStructures?.();
  }, [structKey]);

  useEffect(() => {
    syncHooksRef.current.rebuildFarms?.();
  }, [farmKey]);

  useEffect(() => {
    syncHooksRef.current.rebuildAnimals?.();
  }, [animalKey]);

  useEffect(() => {
    syncHooksRef.current.rebuildKnight?.();
  }, [knightLookKey]);

  useEffect(() => {
    syncHooksRef.current.rebuildBuildPreview?.();
  }, [props.buildModeKind]);

  useEffect(() => {
    syncHooksRef.current.syncSiege?.();
  }, [siegeKey]);

  useEffect(() => {
    syncHooksRef.current.syncPeers?.();
  }, [peerKey]);

  // Mount WebGLRenderer & Three.js World ONCE
  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const isSoftwareGl = detectSoftwareGl();
    const renderer = new THREE.WebGLRenderer({
      antialias: !isSoftwareGl,
      powerPreference: 'high-performance',
    });
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.12;
    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
    renderer.shadowMap.enabled = !isSoftwareGl;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.setSize(container.clientWidth || window.innerWidth, container.clientHeight || window.innerHeight);
    renderer.domElement.style.display = 'block';
    renderer.domElement.style.width = '100%';
    renderer.domElement.style.height = '100%';
    container.innerHTML = '';
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color('#9ab6cf');
    scene.fog = new THREE.FogExp2('#a7bfd1', 0.0058);

    // Mandatory studio/outdoor PBR environment reflection map on every device
    const pmrem = new THREE.PMREMGenerator(renderer);
    const envTex = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    scene.environment = envTex;
    scene.environmentIntensity = 0.72;
    pmrem.dispose();

    const camera = new THREE.PerspectiveCamera(
      58,
      (container.clientWidth || window.innerWidth) / (container.clientHeight || window.innerHeight),
      0.15,
      360
    );
    scene.add(camera);

    const textures: ProceduralTextureLibrary = createProceduralTextureLibrary(renderer);

    // 3-point + Golden-Hour Cinematic Lighting Rig
    const hemiLight = new THREE.HemisphereLight('#bfd9f5', '#524634', 0.85);
    scene.add(hemiLight);

    const sunLight = new THREE.DirectionalLight('#ffe4b8', 2.15);
    sunLight.position.set(52, 68, 38);
    if (!isSoftwareGl) {
      sunLight.castShadow = true;
      sunLight.shadow.mapSize.width = 2048;
      sunLight.shadow.mapSize.height = 2048;
      const d = 58;
      sunLight.shadow.camera.left = -d;
      sunLight.shadow.camera.right = d;
      sunLight.shadow.camera.top = d;
      sunLight.shadow.camera.bottom = -d;
      sunLight.shadow.camera.near = 5;
      sunLight.shadow.camera.far = 180;
      sunLight.shadow.bias = -0.0005;
      sunLight.shadow.normalBias = 0.02;
    }
    scene.add(sunLight);
    scene.add(sunLight.target);

    const rimLight = new THREE.DirectionalLight('#9cbbe0', 0.45);
    rimLight.position.set(-45, 32, -45);
    scene.add(rimLight);

    // Warm estate hearth glow (unshadowed point light)
    const hearthGlow = new THREE.PointLight('#ff9a3c', 1.4, 22, 1.8);
    hearthGlow.position.set(4.5, groundHeightAt(4.5, -8.5) + 1.8, -8.5);
    scene.add(hearthGlow);

    // --- 1. CONTINUOUS MULTI-BIOME TERRAIN ---
    const terrainSize = WORLD_RADIUS * 2.18;
    const terrainSegs = 104;
    const terrainGeo = new THREE.PlaneGeometry(terrainSize, terrainSize, terrainSegs, terrainSegs);
    terrainGeo.rotateX(-Math.PI / 2);
    const tPos = terrainGeo.attributes.position;
    const tColors = new Float32Array(tPos.count * 3);
    const tmpColor = new THREE.Color();
    const roadColor = new THREE.Color('#7c684b');
    const bankColor = new THREE.Color('#6f6956');

    for (let i = 0; i < tPos.count; i++) {
      const vx = tPos.getX(i);
      const vz = tPos.getZ(i);
      const vy = groundHeightAt(vx, vz);
      tPos.setY(i, vy);

      const biome = biomeAt(vx, vz);
      tmpColor.set(BIOME_LABELS[biome].groundHex);

      // Subtle elevation & slope variation
      const shade = 0.92 + Math.sin(vx * 0.09 + vz * 0.07) * 0.08 + Math.min(0.14, Math.max(-0.08, vy * 0.015));
      tmpColor.multiplyScalar(shade);

      // Riverbank gravel near water
      if (vy < WATER_LEVEL + 0.65) {
        tmpColor.lerp(bankColor, 0.72);
      }

      // Packed dirt King's Roads
      const rf = roadFactorAt(vx, vz);
      if (rf > 0.05) {
        tmpColor.lerp(roadColor, rf * 0.78);
      }

      tColors[i * 3] = tmpColor.r;
      tColors[i * 3 + 1] = tmpColor.g;
      tColors[i * 3 + 2] = tmpColor.b;
    }
    terrainGeo.setAttribute('color', new THREE.BufferAttribute(tColors, 3));
    terrainGeo.computeVertexNormals();

    const terrainMat = new THREE.MeshPhysicalMaterial({
      color: 0xffffff,
      vertexColors: true,
      map: textures.grass.map,
      bumpMap: textures.grass.bumpMap,
      bumpScale: 0.04,
      roughnessMap: textures.grass.roughnessMap,
      roughness: 0.9,
      metalness: 0.02,
      clearcoat: 0.0,
      clearcoatRoughness: 0.25,
    });
    const terrainMesh = new THREE.Mesh(terrainGeo, terrainMat);
    terrainMesh.receiveShadow = true;
    scene.add(terrainMesh);

    // Clearcoated River & Lake Water Surface
    const waterGeo = new THREE.PlaneGeometry(terrainSize, terrainSize, 1, 1);
    waterGeo.rotateX(-Math.PI / 2);
    const waterMat = new THREE.MeshPhysicalMaterial({
      color: new THREE.Color('#2c5869'),
      roughness: 0.12,
      metalness: 0.14,
      clearcoat: 1.0,
      clearcoatRoughness: 0.08,
      transparent: true,
      opacity: 0.86,
    });
    const waterMesh = new THREE.Mesh(waterGeo, waterMat);
    waterMesh.position.y = WATER_LEVEL;
    scene.add(waterMesh);

    // Instanced swaying meadow grass tufts for organic ground depth around the estate & fields
    const grassCount = 520;
    const tuftShape = new THREE.Shape();
    tuftShape.moveTo(-0.07, 0);
    tuftShape.lineTo(-0.02, 0.34);
    tuftShape.lineTo(0.0, 0.14);
    tuftShape.lineTo(0.03, 0.42);
    tuftShape.lineTo(0.06, 0.12);
    tuftShape.lineTo(0.11, 0.3);
    tuftShape.lineTo(0.07, 0);
    tuftShape.closePath();
    const grassGeo = new THREE.ShapeGeometry(tuftShape);
    const grassMat = new THREE.MeshStandardMaterial({
      color: '#6b8744',
      roughness: 0.85,
      side: THREE.DoubleSide,
    });
    const grassInst = new THREE.InstancedMesh(grassGeo, grassMat, grassCount);
    const gColor = new THREE.Color();
    let gSeed = 421;
    const nextGRand = () => {
      gSeed = (gSeed * 16807) % 2147483647;
      return (gSeed - 1) / 2147483646;
    };
    const gEuler = new THREE.Euler();
    let gPlaced = 0;
    for (let i = 0; i < grassCount * 2 && gPlaced < grassCount; i++) {
      const ang = nextGRand() * Math.PI * 2;
      const rad = 4 + nextGRand() * 58;
      const gx = Math.cos(ang) * rad;
      const gz = Math.sin(ang) * rad;
      const gy = groundHeightAt(gx, gz);
      if (gy < WATER_LEVEL + 0.45 || roadFactorAt(gx, gz) > 0.25) continue;
      _dummyPos.set(gx, gy - 0.02, gz);
      gEuler.set(0, nextGRand() * Math.PI * 2, (nextGRand() - 0.5) * 0.2);
      _dummyQuat.setFromEuler(gEuler);
      const s = 0.8 + nextGRand() * 0.85;
      _dummyScale.set(s, s, s);
      _dummyMatrix.compose(_dummyPos, _dummyQuat, _dummyScale);
      grassInst.setMatrixAt(gPlaced, _dummyMatrix);
      const bHex = BIOME_LABELS[biomeAt(gx, gz)].groundHex;
      gColor.set(bHex).offsetHSL((nextGRand() - 0.5) * 0.04, 0.06, 0.06 + nextGRand() * 0.08);
      grassInst.setColorAt(gPlaced, gColor);
      gPlaced++;
    }
    grassInst.count = gPlaced;
    grassInst.instanceMatrix.needsUpdate = true;
    if (grassInst.instanceColor) grassInst.instanceColor.needsUpdate = true;
    grassInst.computeBoundingSphere();
    scene.add(grassInst);

    // --- 2. DISTANT 10-KINGDOM BORDER LANDMARKS & EXPLORABLE RESOURCE NODES ---
    const resourceNodes: ResourceNode[] = [];
    const resourceGroup = new THREE.Group();
    scene.add(resourceGroup);

    // Place kingdom border keep silhouettes around the outer world so every horizon has landmarks
    propsRef.current.world.kingdoms.forEach((k, idx) => {
      if (k.id === 'valmont') return;
      const dist = Math.hypot(k.worldX, k.worldZ);
      const scaleDist = Math.min(108, Math.max(66, dist));
      const ang = Math.atan2(k.worldZ, k.worldX);
      const kx = Math.cos(ang) * scaleDist;
      const kz = Math.sin(ang) * scaleDist;
      const ky = groundHeightAt(kx, kz);
      if (ky < WATER_LEVEL + 0.4) return;

      const outpost = buildStructureMesh(idx % 2 === 0 ? 'stone_keep' : 'watchtower', k.primaryColor, k.secondaryColor, textures);
      outpost.position.set(kx, ky - 0.15, kz);
      outpost.rotation.y = -ang + Math.PI / 2;
      scene.add(outpost);
    });

    // Scatter organic trees, quarry boulders, iron veins, and wild herb clusters across biomes
    let nodeSeed = 17;
    const nextRand = () => {
      nodeSeed = (nodeSeed * 16807) % 2147483647;
      return (nodeSeed - 1) / 2147483646;
    };

    for (let i = 0; i < 68; i++) {
      const ang = (i / 68) * Math.PI * 2 + nextRand() * 0.25;
      const rad = 24 + nextRand() * 88;
      const x = Math.cos(ang) * rad;
      const z = Math.sin(ang) * rad;
      const y = groundHeightAt(x, z);
      if (y < WATER_LEVEL + 0.5 || roadFactorAt(x, z) > 0.35) continue;

      const biome = biomeAt(x, z);
      const treeType = biome === 'pine_highlands' || biome === 'iron_foothills' ? 'pine' : 'oak';
      const mesh = buildTreeMesh(treeType, i * 13 + 7, textures);
      mesh.position.set(x, y - 0.08, z);
      mesh.rotation.y = nextRand() * Math.PI * 2;
      const sc = 0.88 + nextRand() * 0.28;
      mesh.scale.setScalar(sc);
      resourceGroup.add(mesh);
      resourceNodes.push({ id: `tree_${i}`, kind: 'tree', x, z, mesh, cooldown: 0 });
    }

    for (let i = 0; i < 26; i++) {
      const ang = nextRand() * Math.PI * 2;
      const rad = 22 + nextRand() * 82;
      const x = Math.cos(ang) * rad;
      const z = Math.sin(ang) * rad;
      const y = groundHeightAt(x, z);
      if (y < WATER_LEVEL + 0.3 || roadFactorAt(x, z) > 0.35) continue;

      const biome = biomeAt(x, z);
      const isIron = biome === 'iron_foothills' || biome === 'pine_highlands' || i % 3 === 0;
      const mesh = buildRockMesh(isIron, i * 19 + 3, textures);
      mesh.position.set(x, y - 0.1, z);
      mesh.rotation.y = nextRand() * Math.PI * 2;
      resourceGroup.add(mesh);
      resourceNodes.push({
        id: `rock_${i}`,
        kind: isIron ? 'iron' : 'stone',
        x,
        z,
        mesh,
        cooldown: 0,
      });
    }

    // Wild Meadow Herb Clusters near the estate & woods
    const herbMat = new THREE.MeshPhysicalMaterial({
      color: '#5f8f47',
      map: textures.foliage.map,
      roughness: 0.78,
      sheen: 0.55,
    });
    const blossomMat = new THREE.MeshStandardMaterial({ color: '#e2c96c', roughness: 0.65 });
    for (let i = 0; i < 16; i++) {
      const ang = i * 0.8 + 0.4;
      const rad = 16 + (i % 5) * 11;
      const x = Math.cos(ang) * rad;
      const z = Math.sin(ang) * rad;
      const y = groundHeightAt(x, z);
      if (y < WATER_LEVEL + 0.4) continue;

      const herbGrp = new THREE.Group();
      for (let b = 0; b < 3; b++) {
        const bush = new THREE.Mesh(createSculptedOrganicBlob(0.36, 1, 0.25, i + b * 3, 0.65), herbMat);
        bush.position.set((b - 1) * 0.28, 0.2, (b % 2) * 0.22);
        herbGrp.add(bush);
        const bud = new THREE.Mesh(createSculptedOrganicBlob(0.08, 1, 0.1, b, 1), blossomMat);
        bud.position.set((b - 1) * 0.28, 0.42, (b % 2) * 0.22);
        herbGrp.add(bud);
      }
      herbGrp.position.set(x, y, z);
      resourceGroup.add(herbGrp);
      resourceNodes.push({ id: `herb_${i}`, kind: 'herbs', x, z, mesh: herbGrp, cooldown: 0 });
    }

    // --- 3. DYNAMIC ESTATE STRUCTURES, FARM PLOTS & ANIMALS ---
    const structuresGroup = new THREE.Group();
    const farmsGroup = new THREE.Group();
    const animalsGroup = new THREE.Group();
    const peersGroup = new THREE.Group();
    const siegeGroup = new THREE.Group();
    scene.add(structuresGroup, farmsGroup, animalsGroup, peersGroup, siegeGroup);

    const animalRigs = new Map<
      string,
      {
        id: string;
        isMount: boolean;
        root: THREE.Group;
        horseRig?: HorseRig;
        x: number;
        z: number;
        heading: number;
        wanderTimer: number;
        targetHeading: number;
      }
    >();

    const peerRigs = new Map<string, { rig: KnightRig; targetPos: THREE.Vector3; targetRot: number }>();

    const rebuildStructures = () => {
      structuresGroup.clear();
      for (const s of propsRef.current.world.structures) {
        const mesh = buildStructureMesh(s.kind, s.heraldryPrimary, s.heraldrySecondary, textures);
        const y = groundHeightAt(s.x, s.z);
        mesh.position.set(s.x, y - 0.05, s.z);
        mesh.rotation.y = s.rotation;
        structuresGroup.add(mesh);
      }
    };

    const soilMat = new THREE.MeshStandardMaterial({
      color: '#6b533b',
      map: textures.soil.map,
      bumpMap: textures.soil.bumpMap,
      bumpScale: 0.04,
      roughness: 0.94,
    });
    const wetSoilMat = new THREE.MeshPhysicalMaterial({
      color: '#463423',
      map: textures.soil.map,
      bumpMap: textures.soil.bumpMap,
      bumpScale: 0.04,
      roughness: 0.55,
      clearcoat: 0.35,
    });
    const borderTimberMat = new THREE.MeshStandardMaterial({
      color: '#6b4c30',
      map: textures.timber.map,
      roughness: 0.85,
    });

    const rebuildFarms = () => {
      farmsGroup.clear();
      for (const p of propsRef.current.world.farmPlots) {
        const plotGrp = new THREE.Group();
        const y = groundHeightAt(p.x, p.z);
        plotGrp.position.set(p.x, y + 0.03, p.z);

        const bed = new THREE.Mesh(createBeveledPrism(3.6, 0.14, 3.6, 0.03), p.watered ? wetSoilMat : soilMat);
        bed.receiveShadow = true;
        plotGrp.add(bed);

        // Timber plot curb borders
        for (const edge of [-1.85, 1.85]) {
          const b1 = new THREE.Mesh(createBeveledPrism(3.8, 0.2, 0.14, 0.02), borderTimberMat);
          b1.position.set(0, 0.08, edge);
          plotGrp.add(b1);
          const b2 = new THREE.Mesh(createBeveledPrism(0.14, 0.2, 3.8, 0.02), borderTimberMat);
          b2.position.set(edge, 0.08, 0);
          plotGrp.add(b2);
        }

        if (p.crop) {
          const def = CROP_DEFS[p.crop];
          const growthH = 0.18 + p.progress * 0.92;
          const stalkColor = p.progress >= 0.95 ? def.color : '#4f7a38';
          const cropMat = new THREE.MeshPhysicalMaterial({
            color: new THREE.Color(stalkColor),
            map: textures.foliage.map,
            roughness: 0.8,
            sheen: 0.45,
          });
          for (let gx = -1; gx <= 1; gx++) {
            for (let gz = -1; gz <= 1; gz++) {
              const tuft = new THREE.Mesh(
                createSculptedOrganicBlob(0.28 + p.progress * 0.18, 1, 0.24, gx * 7 + gz * 13, growthH * 1.45),
                cropMat
              );
              tuft.position.set(gx * 0.95, growthH * 0.48, gz * 0.95);
              tuft.castShadow = true;
              plotGrp.add(tuft);
            }
          }
        }
        farmsGroup.add(plotGrp);
      }
    };

    let mountedAnimalId: string | null = null;

    const rebuildAnimals = () => {
      animalsGroup.clear();
      const prevPositions = new Map<string, { x: number; z: number; heading: number }>();
      animalRigs.forEach((v, k) => prevPositions.set(k, { x: v.x, z: v.z, heading: v.heading }));
      animalRigs.clear();

      const kProfile = propsRef.current.world.knight;
      for (const a of propsRef.current.world.animals) {
        const saved = prevPositions.get(a.id);
        const ax = saved ? saved.x : a.x;
        const az = saved ? saved.z : a.z;
        const ahead = saved ? saved.heading : a.heading;
        const ay = groundHeightAt(ax, az);

        if (a.isMount) {
          const hRig = buildHorseMesh(
            a.coatColor,
            a.kind === 'destrier',
            kProfile.primaryColor,
            kProfile.secondaryColor,
            textures
          );
          hRig.root.position.set(ax, ay, az);
          hRig.root.rotation.y = ahead;
          animalsGroup.add(hRig.root);
          animalRigs.set(a.id, {
            id: a.id,
            isMount: true,
            root: hRig.root,
            horseRig: hRig,
            x: ax,
            z: az,
            heading: ahead,
            wanderTimer: 4,
            targetHeading: ahead,
          });
        } else {
          const mesh = buildLivestockMesh(a.kind, a.coatColor, textures);
          mesh.position.set(ax, ay, az);
          mesh.rotation.y = ahead;
          animalsGroup.add(mesh);
          animalRigs.set(a.id, {
            id: a.id,
            isMount: false,
            root: mesh,
            x: ax,
            z: az,
            heading: ahead,
            wanderTimer: 2 + Math.random() * 4,
            targetHeading: ahead,
          });
        }
      }
    };

    // --- 4. PLAYER KNIGHT & FIRST-PERSON VIEWMODEL ---
    const playerContainer = new THREE.Group();
    scene.add(playerContainer);
    let knightRig: KnightRig | null = null;
    let fpRig: THREE.Group | null = null;

    const rebuildKnight = () => {
      const k = propsRef.current.world.knight;
      if (knightRig) {
        playerContainer.remove(knightRig.root);
      }
      knightRig = buildKnightMesh(k.primaryColor, k.secondaryColor, k.equippedArmor, k.equippedWeapon, textures);
      playerContainer.add(knightRig.root);

      if (fpRig) {
        camera.remove(fpRig);
      }
      fpRig = buildFirstPersonRig(k.equippedWeapon, k.equippedArmor, textures);
      fpRig.visible = propsRef.current.perspective === 'first' && propsRef.current.phase === 'playing';
      camera.add(fpRig);
    };

    // --- 5. BUILD PLACEMENT PREVIEW GHOST ---
    let buildPreviewMesh: THREE.Group | null = null;
    let buildRotation = 0;

    const rebuildBuildPreview = () => {
      if (buildPreviewMesh) {
        scene.remove(buildPreviewMesh);
        buildPreviewMesh = null;
      }
      const kind = propsRef.current.buildModeKind;
      if (!kind) return;
      const k = propsRef.current.world.knight;
      const ghost = buildStructureMesh(kind, k.primaryColor, k.secondaryColor, textures);
      ghost.traverse((child) => {
        if ((child as THREE.Mesh).isMesh) {
          const m = ((child as THREE.Mesh).material as THREE.Material).clone();
          (m as THREE.MeshStandardMaterial).transparent = true;
          (m as THREE.MeshStandardMaterial).opacity = 0.56;
          (child as THREE.Mesh).material = m;
        }
      });
      scene.add(ghost);
      buildPreviewMesh = ghost;
    };

    // --- 6. LIVE 3D SIEGE BATTLEFIELD (OPT-IN) ---
    let siegeSoldiers: SiegeSoldier[] = [];
    let siegeGateMesh: THREE.Group | null = null;
    let siegeRamMesh: THREE.Group | null = null;
    const SIEGE_ORIGIN_X = 48;
    const SIEGE_ORIGIN_Z = -48;

    const syncSiege = () => {
      siegeGroup.clear();
      siegeSoldiers = [];
      siegeGateMesh = null;
      siegeRamMesh = null;

      const siege = propsRef.current.world.siege;
      if (!siege || !siege.active) return;

      const targetK = propsRef.current.world.kingdoms.find((k) => k.id === siege.targetKingdomId);
      const enemyPrimary = targetK?.primaryColor || '#7a2525';
      const enemySecondary = targetK?.secondaryColor || '#999ea6';
      const allyPrimary = propsRef.current.world.knight.primaryColor;
      const allySecondary = propsRef.current.world.knight.secondaryColor;

      // Enemy border gatehouse fortress
      const gx = SIEGE_ORIGIN_X;
      const gz = SIEGE_ORIGIN_Z - 14;
      const gy = groundHeightAt(gx, gz);
      const fortress = new THREE.Group();
      fortress.position.set(gx, gy - 0.1, gz);

      const leftKeep = buildStructureMesh('stone_keep', enemyPrimary, enemySecondary, textures);
      leftKeep.position.set(-5.8, 0, 0);
      leftKeep.scale.setScalar(0.82);
      const rightKeep = buildStructureMesh('stone_keep', enemyPrimary, enemySecondary, textures);
      rightKeep.position.set(5.8, 0, 0);
      rightKeep.scale.setScalar(0.82);
      const gateWall = buildStructureMesh('palisade_wall', enemyPrimary, enemySecondary, textures);
      gateWall.scale.set(2.1, 1.35, 1.4);
      gateWall.position.set(0, 0, 0.5);
      fortress.add(leftKeep, rightKeep, gateWall);
      siegeGroup.add(fortress);
      siegeGateMesh = gateWall;

      // Sculpted timber battering ram
      const ram = new THREE.Group();
      const ramMat = new THREE.MeshStandardMaterial({
        color: '#6d4b2d',
        map: textures.timber.map,
        roughness: 0.85,
      });
      const ramRoof = new THREE.Mesh(createBeveledPrism(2.4, 1.6, 3.8, 0.05), ramMat);
      ramRoof.position.y = 1.4;
      const ramLog = new THREE.Mesh(createBeveledPrism(0.6, 0.6, 4.6, 0.06), ramMat);
      ramLog.position.set(0, 0.9, -0.5);
      ram.add(ramRoof, ramLog);
      ram.position.set(SIEGE_ORIGIN_X, groundHeightAt(SIEGE_ORIGIN_X, SIEGE_ORIGIN_Z - 5), SIEGE_ORIGIN_Z - 5);
      siegeGroup.add(ram);
      siegeRamMesh = ram;

      // Spawn sculpted allied & enemy soldiers
      const allyCount = Math.min(12, Math.max(4, siege.alliedRemaining));
      const enemyCount = Math.min(12, Math.max(4, siege.enemyRemaining));

      for (let i = 0; i < allyCount; i++) {
        const sx = SIEGE_ORIGIN_X + ((i % 4) - 1.5) * 2.4;
        const sz = SIEGE_ORIGIN_Z + 5 + Math.floor(i / 4) * 2.5;
        const sRig = buildKnightMesh(
          allyPrimary,
          allySecondary,
          propsRef.current.world.knight.equippedArmor,
          propsRef.current.world.knight.equippedWeapon,
          textures
        );
        sRig.root.scale.setScalar(0.92);
        sRig.root.position.set(sx, groundHeightAt(sx, sz), sz);
        siegeGroup.add(sRig.root);
        siegeSoldiers.push({
          id: `ally_${i}`,
          side: 'allied',
          hp: 65,
          x: sx,
          z: sz,
          mesh: sRig.root,
          attackCd: Math.random(),
          hitFlash: 0,
        });
      }

      for (let i = 0; i < enemyCount; i++) {
        const sx = SIEGE_ORIGIN_X + ((i % 4) - 1.5) * 2.6;
        const sz = SIEGE_ORIGIN_Z - 8 - Math.floor(i / 4) * 2.4;
        const sRig = buildKnightMesh(
          enemyPrimary,
          enemySecondary,
          propsRef.current.world.knight.equippedArmor,
          propsRef.current.world.knight.equippedWeapon,
          textures
        );
        sRig.root.scale.setScalar(0.92);
        sRig.root.position.set(sx, groundHeightAt(sx, sz), sz);
        sRig.root.rotation.y = Math.PI;
        siegeGroup.add(sRig.root);
        siegeSoldiers.push({
          id: `enemy_${i}`,
          side: 'enemy',
          hp: 58,
          x: sx,
          z: sz,
          mesh: sRig.root,
          attackCd: Math.random(),
          hitFlash: 0,
        });
      }

      // Teleport knight to command vantage at battlefront
      playerPos.x = SIEGE_ORIGIN_X;
      playerPos.z = SIEGE_ORIGIN_Z + 11;
      playerPos.y = groundHeightAt(playerPos.x, playerPos.z);
      cameraYaw = 0;
    };

    const syncPeers = () => {
      const currentPeers = propsRef.current.peers;
      const aliveIds = new Set(currentPeers.map((p) => p.id));

      for (const [pid, entry] of peerRigs.entries()) {
        if (!aliveIds.has(pid)) {
          peersGroup.remove(entry.rig.root);
          peerRigs.delete(pid);
        }
      }

      for (const p of currentPeers) {
        if (!peerRigs.has(p.id)) {
          const rig = buildKnightMesh(
            p.primaryColor,
            p.secondaryColor,
            propsRef.current.world.knight.equippedArmor,
            propsRef.current.world.knight.equippedWeapon,
            textures
          );
          rig.root.position.set(p.x, groundHeightAt(p.x, p.z), p.z);
          peersGroup.add(rig.root);
          peerRigs.set(p.id, {
            rig,
            targetPos: new THREE.Vector3(p.x, groundHeightAt(p.x, p.z), p.z),
            targetRot: p.rotation,
          });
        }
      }
    };

    // --- 7. DYNAMIC WEATHER & POOLED IMPACT PARTICLES (ZERO GC) ---
    const weatherCount = 420;
    const weatherPositions = new Float32Array(weatherCount * 3);
    for (let i = 0; i < weatherCount; i++) {
      weatherPositions[i * 3] = (Math.random() - 0.5) * 44;
      weatherPositions[i * 3 + 1] = Math.random() * 24;
      weatherPositions[i * 3 + 2] = (Math.random() - 0.5) * 44;
    }
    const weatherGeo = new THREE.BufferGeometry();
    weatherGeo.setAttribute('position', new THREE.BufferAttribute(weatherPositions, 3));
    const weatherMat = new THREE.PointsMaterial({
      color: '#d8e6f2',
      size: 0.18,
      transparent: true,
      opacity: 0.0,
      depthWrite: false,
    });
    const weatherPoints = new THREE.Points(weatherGeo, weatherMat);
    weatherPoints.frustumCulled = false;
    scene.add(weatherPoints);

    // Pooled wood/stone/spark burst particles
    const BURST_CAP = 72;
    const burstGeo = createSculptedOrganicBlob(0.08, 0, 0.25, 4, 1);
    const burstMat = new THREE.MeshStandardMaterial({ color: '#d7b882', roughness: 0.7 });
    const burstInst = new THREE.InstancedMesh(burstGeo, burstMat, BURST_CAP);
    burstInst.frustumCulled = false;
    scene.add(burstInst);
    const burstData = Array.from({ length: BURST_CAP }, () => ({
      life: 0,
      x: 0,
      y: -999,
      z: 0,
      vx: 0,
      vy: 0,
      vz: 0,
    }));
    let burstCursor = 0;

    const emitBurst = (x: number, y: number, z: number, count: number, colorHex: string) => {
      burstMat.color.set(colorHex);
      for (let i = 0; i < count; i++) {
        const slot = burstData[burstCursor];
        burstCursor = (burstCursor + 1) % BURST_CAP;
        slot.life = 0.45 + Math.random() * 0.35;
        slot.x = x;
        slot.y = y;
        slot.z = z;
        const ang = Math.random() * Math.PI * 2;
        const spd = 1.6 + Math.random() * 3.4;
        slot.vx = Math.cos(ang) * spd;
        slot.vy = 2.2 + Math.random() * 3.2;
        slot.vz = Math.sin(ang) * spd;
      }
    };

    // --- 8. PLAYER PHYSICS, CAMERA & INPUT STATE ---
    // Spawn on open estate courtyard facing NORTH (-Z) directly toward the manor, well, horse, forge & highlands
    const playerPos = new THREE.Vector3(0, groundHeightAt(0, 8.5), 8.5);
    let playerVelY = 0;
    let isGrounded = true;
    let playerHeading = Math.PI; // Facing North (-Z) toward manor, forge, horse, and valley mountains
    let cameraYaw = 0; // Camera sits South (+Z) behind the knight looking North (-Z) across the estate
    let cameraPitch = 0.2;
    let walkCycle = 0;
    let footstepAccum = 0;
    let swingTimer = 0;
    let hitstopTimer = 0;
    let camTrauma = 0;

    const keys = new Set<string>();
    let isDraggingCamera = false;
    let lastPointerX = 0;
    let lastPointerY = 0;

    const doToggleMount = () => {
      if (mountedAnimalId) {
        const entry = animalRigs.get(mountedAnimalId);
        if (entry) {
          entry.x = playerPos.x + Math.cos(playerHeading) * 1.4;
          entry.z = playerPos.z - Math.sin(playerHeading) * 1.4;
          entry.root.position.set(entry.x, groundHeightAt(entry.x, entry.z), entry.z);
        }
        mountedAnimalId = null;
        medievalAudio.playFootstep(false);
        return;
      }

      let nearest: { id: string; dist: number } | null = null;
      animalRigs.forEach((a) => {
        if (!a.isMount) return;
        const d = Math.hypot(a.x - playerPos.x, a.z - playerPos.z);
        if (d < 8.5 && (!nearest || d < nearest.dist)) {
          nearest = { id: a.id, dist: d };
        }
      });

      if (nearest) {
        mountedAnimalId = (nearest as { id: string }).id;
        medievalAudio.playFootstep(true);
      }
    };

    const doSwingAttack = () => {
      if (swingTimer > 0.08) return;
      swingTimer = 0.44;
      medievalAudio.playSwordSwing();

      // Check siege enemies & gate hit
      const siege = propsRef.current.world.siege;
      if (siege && siege.active && siege.outcome === 'ongoing') {
        const dmg = propsRef.current.world.knight.equippedWeapon.damage * (mountedAnimalId ? 1.35 : 1.0);
        let hitEnemy = 0;
        let gateDmg = 0;

        for (const s of siegeSoldiers) {
          if (s.side !== 'enemy' || s.hp <= 0) continue;
          const d = Math.hypot(s.x - playerPos.x, s.z - playerPos.z);
          if (d < 4.5) {
            s.hp -= dmg;
            s.hitFlash = 0.14;
            emitBurst(s.x, groundHeightAt(s.x, s.z) + 1.2, s.z, 12, '#e8c47a');
            hitstopTimer = 0.045;
            camTrauma = Math.min(1, camTrauma + 0.35);
            if (s.hp <= 0) {
              s.mesh.visible = false;
              hitEnemy += 1;
            }
            break;
          }
        }

        if (siegeGateMesh) {
          const gd = Math.hypot(SIEGE_ORIGIN_X - playerPos.x, SIEGE_ORIGIN_Z - 14 - playerPos.z);
          if (gd < 6.5) {
            gateDmg = Math.round(dmg * 0.45);
            emitBurst(SIEGE_ORIGIN_X, groundHeightAt(SIEGE_ORIGIN_X, SIEGE_ORIGIN_Z - 14) + 1.8, SIEGE_ORIGIN_Z - 13, 14, '#8d653c');
            hitstopTimer = 0.04;
            camTrauma = Math.min(1, camTrauma + 0.3);
          }
        }

        if (hitEnemy > 0 || gateDmg > 0) {
          propsRef.current.onSiegeProgress({ alliedLost: 0, enemyLost: hitEnemy, gateDamage: gateDmg });
        }
        return;
      }

      // Otherwise check nearby resource node to chop/mine
      doInteractOrGather();
    };

    const doInteractOrGather = () => {
      // 1. Check ready/unwatered farm plots
      for (const plot of propsRef.current.world.farmPlots) {
        const d = Math.hypot(plot.x - playerPos.x, plot.z - playerPos.z);
        if (d < 4.4) {
          if (plot.crop && plot.progress >= 1) {
            propsRef.current.onHarvestPlot(plot.id);
            emitBurst(plot.x, groundHeightAt(plot.x, plot.z) + 0.6, plot.z, 12, '#e2be58');
            medievalAudio.playChopOrMine('wood');
            return;
          }
          if (plot.crop && !plot.watered) {
            propsRef.current.onWaterPlot(plot.id);
            emitBurst(plot.x, groundHeightAt(plot.x, plot.z) + 0.4, plot.z, 10, '#6bb3d4');
            return;
          }
        }
      }

      // 2. Check courtyard well for drinking
      for (const st of propsRef.current.world.structures) {
        if (st.kind === 'hearth_well' || st.kind === 'courtyard_fountain') {
          if (Math.hypot(st.x - playerPos.x, st.z - playerPos.z) < 4.5) {
            propsRef.current.onDrinkWell();
            emitBurst(st.x, groundHeightAt(st.x, st.z) + 0.9, st.z, 8, '#7cc6e8');
            return;
          }
        }
      }

      // 3. Gather nearby tree, stone boulder, iron vein, or herbs
      let nearestNode: ResourceNode | null = null;
      let bestDist = 5.4;
      for (const node of resourceNodes) {
        if (node.cooldown > 0) continue;
        const d = Math.hypot(node.x - playerPos.x, node.z - playerPos.z);
        if (d < bestDist) {
          bestDist = d;
          nearestNode = node;
        }
      }

      if (nearestNode) {
        swingTimer = 0.42;
        hitstopTimer = 0.035;
        camTrauma = Math.min(1, camTrauma + 0.22);
        nearestNode.cooldown = 16;
        nearestNode.mesh.scale.multiplyScalar(0.84);
        const ny = groundHeightAt(nearestNode.x, nearestNode.z);

        if (nearestNode.kind === 'tree') {
          medievalAudio.playChopOrMine('wood');
          emitBurst(nearestNode.x, ny + 1.4, nearestNode.z, 14, '#8a623c');
          propsRef.current.onGatherResource('timber', 3, 'Felled Oak Timber (+3)');
        } else if (nearestNode.kind === 'stone') {
          medievalAudio.playChopOrMine('stone');
          emitBurst(nearestNode.x, ny + 0.9, nearestNode.z, 14, '#a6a196');
          propsRef.current.onGatherResource('stone', 3, 'Quarried Limestone (+3)');
        } else if (nearestNode.kind === 'iron') {
          medievalAudio.playChopOrMine('iron');
          emitBurst(nearestNode.x, ny + 0.9, nearestNode.z, 16, '#c78c5d');
          propsRef.current.onGatherResource('iron_ore', 2, 'Mined Iron Ore (+2)');
        } else {
          medievalAudio.playChopOrMine('wood');
          emitBurst(nearestNode.x, ny + 0.4, nearestNode.z, 10, '#6ba353');
          propsRef.current.onGatherResource('herbs', 2, 'Foraged Meadow Herbs (+2)');
        }
      }
    };

    propsRef.current.mountTriggerRef.current = doToggleMount;
    propsRef.current.interactTriggerRef.current = doInteractOrGather;
    propsRef.current.swingTriggerRef.current = doSwingAttack;

    const getBuildTargetPos = () => {
      const dist = 7.5;
      const bx = playerPos.x - Math.sin(cameraYaw) * dist;
      const bz = playerPos.z - Math.cos(cameraYaw) * dist;
      return { bx, bz };
    };

    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      const code = e.code;

      if (propsRef.current.phase !== 'playing' || propsRef.current.ledgerOpen) return;

      keys.add(code);

      if (code === 'KeyV') {
        propsRef.current.onTogglePerspective();
      } else if (code === 'KeyF') {
        doToggleMount();
      } else if (code === 'KeyE') {
        doInteractOrGather();
      } else if (code === 'KeyR' && propsRef.current.buildModeKind) {
        buildRotation += Math.PI / 4;
      } else if (code === 'Enter' && propsRef.current.buildModeKind) {
        const { bx, bz } = getBuildTargetPos();
        propsRef.current.onPlaceStructure(propsRef.current.buildModeKind, bx, bz, buildRotation);
      } else if (code === 'Space' && isGrounded) {
        playerVelY = mountedAnimalId ? 6.8 : 5.6;
        isGrounded = false;
      }
    };

    const onKeyUp = (e: KeyboardEvent) => {
      keys.delete(e.code);
    };

    const onBlur = () => {
      keys.clear();
      isDraggingCamera = false;
    };

    const onPointerDown = (e: PointerEvent) => {
      if (propsRef.current.phase !== 'playing' || propsRef.current.ledgerOpen) return;
      if (e.button === 0) {
        if (propsRef.current.buildModeKind) {
          const { bx, bz } = getBuildTargetPos();
          propsRef.current.onPlaceStructure(propsRef.current.buildModeKind, bx, bz, buildRotation);
          return;
        }
        isDraggingCamera = true;
        lastPointerX = e.clientX;
        lastPointerY = e.clientY;
      } else if (e.button === 2) {
        if (propsRef.current.buildModeKind) {
          propsRef.current.onCancelBuild();
        } else {
          doSwingAttack();
        }
      }
    };

    const onPointerMove = (e: PointerEvent) => {
      if (!isDraggingCamera || propsRef.current.phase !== 'playing' || propsRef.current.ledgerOpen) return;
      const dx = e.clientX - lastPointerX;
      const dy = e.clientY - lastPointerY;
      lastPointerX = e.clientX;
      lastPointerY = e.clientY;
      cameraYaw -= dx * 0.0055;
      cameraPitch = THREE.MathUtils.clamp(cameraPitch + dy * 0.0042, -0.35, 0.95);
    };

    const onPointerUp = (e: PointerEvent) => {
      if (e.button === 0) {
        isDraggingCamera = false;
      }
    };

    const onContextMenu = (e: MouseEvent) => e.preventDefault();

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', onBlur);
    renderer.domElement.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', onPointerUp);
    renderer.domElement.addEventListener('contextmenu', onContextMenu);

    const onResize = () => {
      if (!container) return;
      const w = container.clientWidth || window.innerWidth;
      const h = container.clientHeight || window.innerHeight;
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    };
    window.addEventListener('resize', onResize);

    // Register dynamic scene sync hooks and perform initial build
    syncHooksRef.current = {
      rebuildStructures,
      rebuildFarms,
      rebuildAnimals,
      rebuildKnight,
      rebuildBuildPreview,
      syncSiege,
      syncPeers,
    };
    rebuildStructures();
    rebuildFarms();
    rebuildAnimals();
    rebuildKnight();
    rebuildBuildPreview();
    syncSiege();
    syncPeers();

    if (!isSoftwareGl) {
      renderer.compile(scene, camera);
    }

    // --- 9. MAIN ANIMATION LOOP (WITH SOFTWARE-WEBGL afterDraw PACING) ---
    let frameId = 0;
    let disposed = false;
    let lastTime = performance.now();
    let elapsed = 0;
    let hudAccum = 0;
    let syncAccum = 0;
    let siegeAiAccum = 0;

    function afterDraw(cb: () => void) {
      const gl = renderer.getContext() as WebGL2RenderingContext;
      const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      gl.flush();
      const poll = () => {
        if (disposed) return;
        const status = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
        if (status === gl.UNSIGNALED) {
          frameId = window.setTimeout(poll, 5);
        } else {
          if (sync) gl.deleteSync(sync);
          frameId = window.setTimeout(cb, 80);
        }
      };
      frameId = window.setTimeout(poll, 5);
    }

    function updateAtmosphere(dt: number) {
      const { timeOfDay, weather } = propsRef.current.world;
      const sunAngle = ((timeOfDay - 6) / 24) * Math.PI * 2;
      const sunElev = Math.sin(sunAngle);
      const sunHoriz = Math.cos(sunAngle);
      const dayFactor = THREE.MathUtils.clamp((sunElev + 0.15) / 0.75, 0, 1);

      sunLight.position.set(
        playerPos.x + sunHoriz * 70,
        Math.max(12, sunElev * 75 + 22),
        playerPos.z + 36
      );
      sunLight.target.position.copy(playerPos);

      const isStorm = weather === 'storm';
      const isRain = weather === 'rain';
      const isFrost = weather === 'frost';
      const isOvercast = weather === 'overcast';

      // Warm golden-hour vs cool overcast/frost palette
      if (isStorm) {
        _skyColor.set('#46525e');
        _fogColor.set('#4c5763');
        _sunColor.set('#9eb1c4');
        sunLight.intensity = 0.75 * dayFactor + 0.25;
        (scene.fog as THREE.FogExp2).density = 0.011;
      } else if (isRain) {
        _skyColor.set('#647687');
        _fogColor.set('#6e7f8f');
        _sunColor.set('#c4d3e0');
        sunLight.intensity = 1.05 * dayFactor + 0.25;
        (scene.fog as THREE.FogExp2).density = 0.0085;
      } else if (isFrost) {
        _skyColor.set('#a8bfd4');
        _fogColor.set('#b9cad9');
        _sunColor.set('#e5f0ff');
        sunLight.intensity = 1.55 * dayFactor + 0.3;
        (scene.fog as THREE.FogExp2).density = 0.0075;
      } else if (isOvercast) {
        _skyColor.set('#8fa2b2');
        _fogColor.set('#96a8b8');
        _sunColor.set('#e8e4d8');
        sunLight.intensity = 1.35 * dayFactor + 0.28;
        (scene.fog as THREE.FogExp2).density = 0.0068;
      } else {
        // Golden Clear
        const sunsetMix = Math.max(0, 1 - Math.abs(timeOfDay - 17.5) / 3.5);
        _skyColor.set('#8db4d6').lerp(new THREE.Color('#d99b6a'), sunsetMix * 0.55);
        _fogColor.set('#a6c1d4').lerp(new THREE.Color('#cfa37e'), sunsetMix * 0.55);
        _sunColor.set('#ffebd0').lerp(new THREE.Color('#ffaa66'), sunsetMix * 0.6);
        sunLight.intensity = 2.15 * dayFactor + 0.25;
        (scene.fog as THREE.FogExp2).density = 0.0046;
      }

      // Night darkening
      if (dayFactor < 0.35) {
        const nightT = 1 - dayFactor / 0.35;
        _skyColor.lerp(new THREE.Color('#161f2e'), nightT * 0.85);
        _fogColor.lerp(new THREE.Color('#1a2434'), nightT * 0.85);
        hearthGlow.intensity = 2.4;
      } else {
        hearthGlow.intensity = 1.1 + Math.sin(elapsed * 7) * 0.2;
      }

      (scene.background as THREE.Color).lerp(_skyColor, Math.min(1, dt * 2));
      (scene.fog as THREE.FogExp2).color.lerp(_fogColor, Math.min(1, dt * 2));
      sunLight.color.lerp(_sunColor, Math.min(1, dt * 2));
      hemiLight.intensity = 0.38 + dayFactor * 0.55;

      // Wet ground sheen when raining
      terrainMat.clearcoat = THREE.MathUtils.damp(terrainMat.clearcoat, isRain || isStorm ? 0.42 : 0.0, 2, dt);

      // Weather particles (rain streaks / frost snowflakes)
      const showPrecip = isRain || isStorm || isFrost;
      weatherMat.opacity = THREE.MathUtils.damp(weatherMat.opacity, showPrecip ? (isStorm ? 0.72 : 0.52) : 0, 3, dt);
      weatherMat.size = isFrost ? 0.26 : 0.16;
      weatherMat.color.set(isFrost ? '#eef5fc' : '#bed4e8');
      if (showPrecip) {
        const posAttr = weatherGeo.attributes.position as THREE.BufferAttribute;
        const fallSpeed = isFrost ? 3.2 : isStorm ? 22 : 15;
        const windX = isStorm ? 6.5 : isFrost ? 1.4 : 2.1;
        for (let i = 0; i < weatherCount; i++) {
          let px = posAttr.getX(i) + windX * dt;
          let py = posAttr.getY(i) - fallSpeed * dt;
          let pz = posAttr.getZ(i);
          if (py < 0) {
            py = 22 + Math.random() * 4;
            px = (Math.random() - 0.5) * 44;
            pz = (Math.random() - 0.5) * 44;
          }
          posAttr.setXYZ(i, px, py, pz);
        }
        posAttr.needsUpdate = true;
        weatherPoints.position.set(playerPos.x, playerPos.y - 1, playerPos.z);
      }
    }

    function tick() {
      if (disposed) return;

      const now = performance.now();
      const rawDt = Math.max(0.001, (now - lastTime) / 1000);
      lastTime = now;
      const dt = Math.min(rawDt, 0.05);
      elapsed += dt;

      const phase = propsRef.current.phase;
      const ledgerOpen = propsRef.current.ledgerOpen;
      const perspective = propsRef.current.perspective;

      // Update weather ambience audio
      const w = propsRef.current.world.weather;
      medievalAudio.setWeatherAmbience(phase === 'playing' && (w === 'rain' || w === 'storm'));

      updateAtmosphere(dt);

      // Hitstop freezes physical actor stepping briefly on heavy impact while rendering continues
      const simDt = hitstopTimer > 0 ? 0 : dt;
      if (hitstopTimer > 0) hitstopTimer = Math.max(0, hitstopTimer - dt);

      // Cooldown recovery on harvested resource nodes
      for (const node of resourceNodes) {
        if (node.cooldown > 0) {
          node.cooldown -= dt;
          if (node.cooldown <= 0) {
            node.mesh.scale.setScalar(1.0);
          }
        }
      }

      // Gentle grazing/wandering animation for unmounted animals
      animalRigs.forEach((a) => {
        if (a.id === mountedAnimalId) return;
        a.wanderTimer -= simDt;
        if (a.wanderTimer <= 0) {
          a.wanderTimer = 3.5 + Math.random() * 4.5;
          a.targetHeading = a.heading + (Math.random() - 0.5) * 2.1;
        }
        a.heading = THREE.MathUtils.damp(a.heading, a.targetHeading, 1.8, simDt);
        const stroll = a.isMount ? 0.55 : 0.42;
        const nx = a.x + Math.sin(a.heading) * stroll * simDt;
        const nz = a.z + Math.cos(a.heading) * stroll * simDt;
        // Keep livestock near the estate pasture
        if (Math.hypot(nx + 10, nz - 10) < 22 && groundHeightAt(nx, nz) > WATER_LEVEL + 0.5) {
          a.x = nx;
          a.z = nz;
        } else {
          a.targetHeading += Math.PI * 0.85;
        }
        const ay = groundHeightAt(a.x, a.z);
        a.root.position.set(a.x, ay, a.z);
        a.root.rotation.y = a.heading;
        if (a.horseRig) {
          const gait = Math.sin(elapsed * 3.2 + a.x) * 0.22;
          a.horseRig.legs[0].rotation.x = gait;
          a.horseRig.legs[1].rotation.x = -gait;
          a.horseRig.legs[2].rotation.x = -gait;
          a.horseRig.legs[3].rotation.x = gait;
          a.horseRig.neckHead.rotation.x = Math.sin(elapsed * 1.4) * 0.08;
        }
      });

      // Smoothly interpolate connected co-op peer knights
      propsRef.current.peers.forEach((p) => {
        const entry = peerRigs.get(p.id);
        if (!entry) return;
        entry.targetPos.set(p.x, groundHeightAt(p.x, p.z), p.z);
        entry.targetRot = p.rotation;
        entry.rig.root.position.lerp(entry.targetPos, Math.min(1, dt * 8));
        entry.rig.root.rotation.y = entry.targetRot;
      });

      // Update pooled impact particles
      for (let i = 0; i < BURST_CAP; i++) {
        const b = burstData[i];
        if (b.life > 0) {
          b.life -= dt;
          b.vy -= 9.5 * dt;
          b.x += b.vx * dt;
          b.y += b.vy * dt;
          b.z += b.vz * dt;
          const sc = Math.max(0.01, b.life * 1.5);
          _dummyPos.set(b.x, b.y, b.z);
          _dummyScale.setScalar(sc);
          _dummyMatrix.compose(_dummyPos, _dummyQuat, _dummyScale);
        } else {
          _dummyPos.set(0, -999, 0);
          _dummyScale.setScalar(0.001);
          _dummyMatrix.compose(_dummyPos, _dummyQuat, _dummyScale);
        }
        burstInst.setMatrixAt(i, _dummyMatrix);
      }
      burstInst.instanceMatrix.needsUpdate = true;

      // Update live Siege Battle tactical troops
      const siege = propsRef.current.world.siege;
      if (phase === 'playing' && siege && siege.active && siege.outcome === 'ongoing') {
        siegeAiAccum += simDt;
        const order = siege.order;
        let alliedLost = 0;
        let enemyLost = 0;
        let gateDamage = 0;

        for (const s of siegeSoldiers) {
          if (s.hp <= 0) continue;
          let tx = SIEGE_ORIGIN_X;
          let tz = SIEGE_ORIGIN_Z - 6;

          if (s.side === 'allied') {
            if (order === 'follow') {
              tx = playerPos.x + (Number(s.id.split('_')[1]) % 3 - 1) * 2.2;
              tz = playerPos.z + 2.8;
            } else if (order === 'shieldwall') {
              tx = SIEGE_ORIGIN_X + (Number(s.id.split('_')[1]) % 5 - 2) * 1.9;
              tz = SIEGE_ORIGIN_Z - 1;
            } else if (order === 'charge') {
              tx = SIEGE_ORIGIN_X + Math.sin(elapsed + Number(s.id.split('_')[1])) * 3;
              tz = SIEGE_ORIGIN_Z - 11.5;
            } else {
              // volley
              tx = SIEGE_ORIGIN_X + (Number(s.id.split('_')[1]) % 5 - 2) * 2.5;
              tz = SIEGE_ORIGIN_Z + 3.5;
            }
          } else {
            tx = SIEGE_ORIGIN_X + Math.cos(elapsed * 0.7 + Number(s.id.split('_')[1])) * 4;
            tz = SIEGE_ORIGIN_Z - 7;
          }

          const dx = tx - s.x;
          const dz = tz - s.z;
          const dist = Math.hypot(dx, dz);
          if (dist > 0.6) {
            const spd = s.side === 'allied' && order === 'charge' ? 4.4 : 2.9;
            s.x += (dx / dist) * spd * simDt;
            s.z += (dz / dist) * spd * simDt;
            s.mesh.rotation.y = Math.atan2(dx, dz);
          }
          s.mesh.position.set(s.x, groundHeightAt(s.x, s.z), s.z);
        }

        if (siegeRamMesh && siege.gateIntegrity > 0) {
          const ramZ = SIEGE_ORIGIN_Z - 9.5 + Math.sin(elapsed * 2.4) * 1.1;
          siegeRamMesh.position.set(SIEGE_ORIGIN_X, groundHeightAt(SIEGE_ORIGIN_X, ramZ), ramZ);
        }

        if (siegeAiAccum >= 1.35) {
          siegeAiAccum = 0;
          const allyPower = order === 'charge' ? 1.35 : order === 'volley' ? 1.15 : 1.0;
          if (Math.random() < 0.58 * allyPower) {
            enemyLost = 1;
            const victim = siegeSoldiers.find((s) => s.side === 'enemy' && s.hp > 0);
            if (victim) {
              victim.hp = 0;
              victim.mesh.visible = false;
              emitBurst(victim.x, groundHeightAt(victim.x, victim.z) + 1.1, victim.z, 10, '#d8b467');
            }
          }
          if (order === 'charge' || order === 'volley') {
            gateDamage = order === 'charge' ? 11 : 7;
          } else {
            gateDamage = 4;
          }
          if (Math.random() < (order === 'shieldwall' ? 0.16 : 0.34)) {
            alliedLost = 1;
          }
          propsRef.current.onSiegeProgress({ alliedLost, enemyLost, gateDamage });
        }
      }

      // --- TITLE SCREEN: LIVE WORLD CAMERA TOUR ---
      if (phase === 'title') {
        const tourAngle = elapsed * 0.12 + 0.4;
        const radius = 26;
        camera.position.set(
          Math.cos(tourAngle) * radius,
          groundHeightAt(0, -4) + 10.5 + Math.sin(elapsed * 0.25) * 1.4,
          Math.sin(tourAngle) * radius - 4
        );
        camera.lookAt(-2, groundHeightAt(-2, -6) + 2.4, -6);

        if (knightRig) {
          knightRig.root.visible = true;
          playerContainer.position.copy(playerPos);
          playerContainer.rotation.y = playerHeading;
          knightRig.cape.rotation.x = Math.sin(elapsed * 2.2) * 0.08;
        }
        if (fpRig) fpRig.visible = false;
      } else if (phase === 'playing') {
        // --- PLAYING: PLAYER & WARHORSE MOVEMENT ---
        let moveForward = 0;
        let moveRight = 0;
        if (!ledgerOpen) {
          if (keys.has('KeyW') || keys.has('ArrowUp')) moveForward += 1;
          if (keys.has('KeyS') || keys.has('ArrowDown')) moveForward -= 1;
          if (keys.has('KeyD') || keys.has('ArrowRight')) moveRight += 1;
          if (keys.has('KeyA') || keys.has('ArrowLeft')) moveRight -= 1;
          if (keys.has('KeyQ')) cameraYaw += 1.9 * dt;
          if (keys.has('KeyC')) cameraYaw -= 1.9 * dt;
        }

        const mountedMeta = mountedAnimalId
          ? propsRef.current.world.animals.find((a) => a.id === mountedAnimalId)
          : null;
        const isSprinting = keys.has('ShiftLeft') || keys.has('ShiftRight');
        const baseSpeed = mountedMeta ? mountedMeta.speed * (isSprinting ? 1.25 : 0.85) : isSprinting ? 8.6 : 5.6;

        _forward.set(-Math.sin(cameraYaw), 0, -Math.cos(cameraYaw));
        _right.set(Math.cos(cameraYaw), 0, -Math.sin(cameraYaw));
        _moveDir.set(0, 0, 0).addScaledVector(_forward, moveForward).addScaledVector(_right, moveRight);

        let currentSpeed = 0;
        if (_moveDir.lengthSq() > 0.001) {
          _moveDir.normalize();
          currentSpeed = baseSpeed;
          const nextX = playerPos.x + _moveDir.x * baseSpeed * simDt;
          const nextZ = playerPos.z + _moveDir.z * baseSpeed * simDt;
          if (Math.hypot(nextX, nextZ) < WORLD_RADIUS - 10) {
            playerPos.x = nextX;
            playerPos.z = nextZ;
          }
          const targetHeading = Math.atan2(_moveDir.x, _moveDir.z);
          let diff = targetHeading - playerHeading;
          while (diff > Math.PI) diff -= Math.PI * 2;
          while (diff < -Math.PI) diff += Math.PI * 2;
          playerHeading += diff * Math.min(1, simDt * 10);

          walkCycle += simDt * (mountedMeta ? 12.5 : isSprinting ? 11.5 : 8.2);
          footstepAccum += simDt * (mountedMeta ? 3.2 : isSprinting ? 2.8 : 2.1);
          if (footstepAccum >= 1) {
            footstepAccum = 0;
            medievalAudio.playFootstep(Boolean(mountedMeta));
          }
        }

        // Ground height & gravity
        const groundY = Math.max(WATER_LEVEL + 0.1, groundHeightAt(playerPos.x, playerPos.z));
        if (!isGrounded || playerPos.y > groundY + 0.05) {
          playerVelY -= 16.5 * simDt;
          playerPos.y += playerVelY * simDt;
          if (playerPos.y <= groundY) {
            playerPos.y = groundY;
            playerVelY = 0;
            isGrounded = true;
          }
        } else {
          playerPos.y = groundY;
        }

        // Mounted horse follows beneath knight
        const mountedRig = mountedAnimalId ? animalRigs.get(mountedAnimalId) : null;
        if (mountedRig) {
          mountedRig.x = playerPos.x;
          mountedRig.z = playerPos.z;
          mountedRig.heading = playerHeading;
          mountedRig.root.position.set(playerPos.x, playerPos.y, playerPos.z);
          mountedRig.root.rotation.y = playerHeading;
          if (mountedRig.horseRig) {
            const amp = currentSpeed > 0.2 ? 0.62 : 0.05;
            const g1 = Math.sin(walkCycle) * amp;
            const g2 = Math.sin(walkCycle + 0.7) * amp;
            mountedRig.horseRig.legs[0].rotation.x = g1;
            mountedRig.horseRig.legs[1].rotation.x = g2;
            mountedRig.horseRig.legs[2].rotation.x = -g1;
            mountedRig.horseRig.legs[3].rotation.x = -g2;
            mountedRig.horseRig.neckHead.rotation.x = Math.sin(walkCycle) * (currentSpeed > 0.2 ? 0.14 : 0.04);
          }
        }

        // Position knight body (standing or seated in saddle)
        const saddleLift = mountedRig ? 1.08 : 0;
        playerContainer.position.set(playerPos.x, playerPos.y + saddleLift, playerPos.z);
        playerContainer.rotation.y = playerHeading;

        if (knightRig) {
          knightRig.root.visible = perspective === 'third';
          const stride = currentSpeed > 0.2 && !mountedRig ? Math.sin(walkCycle) * 0.55 : 0;
          knightRig.leftLeg.rotation.x = mountedRig ? -0.58 : stride;
          knightRig.rightLeg.rotation.x = mountedRig ? -0.58 : -stride;
          knightRig.leftLeg.rotation.z = mountedRig ? -0.32 : 0;
          knightRig.rightLeg.rotation.z = mountedRig ? 0.32 : 0;
          knightRig.leftArm.rotation.x = -stride * 0.45;
          knightRig.cape.rotation.x = 0.08 + (currentSpeed / 14) * 0.45 + Math.sin(elapsed * 4.5) * 0.06;

          if (swingTimer > 0) {
            swingTimer = Math.max(0, swingTimer - dt);
            const t = 1 - swingTimer / 0.44;
            const swingArc = t < 0.3 ? -0.9 * (t / 0.3) : -0.9 + ((t - 0.3) / 0.7) * 2.1;
            knightRig.rightArm.rotation.x = -0.8 + swingArc;
          } else {
            knightRig.rightArm.rotation.x = stride * 0.4;
          }
        }

        // First-Person Viewmodel animation
        if (fpRig) {
          fpRig.visible = perspective === 'first';
          if (perspective === 'first') {
            const bobY = currentSpeed > 0.2 ? Math.sin(walkCycle * 2) * 0.014 : Math.sin(elapsed * 2) * 0.004;
            const swingPitch = swingTimer > 0 ? Math.sin((1 - swingTimer / 0.44) * Math.PI) * 0.85 : 0;
            fpRig.position.set(0.35, -0.34 + bobY, -0.68 - swingPitch * 0.14);
            fpRig.rotation.set(-swingPitch * 0.78, swingPitch * 0.32, swingPitch * 0.2);
          }
        }

        // Build preview positioning
        if (buildPreviewMesh && propsRef.current.buildModeKind) {
          const { bx, bz } = getBuildTargetPos();
          buildPreviewMesh.position.set(bx, groundHeightAt(bx, bz), bz);
          buildPreviewMesh.rotation.y = buildRotation;
        }

        // --- CAMERA RIG (1ST & 3RD PERSON WITH SMOOTH EXPONENTIAL DAMPING) ---
        camTrauma = Math.max(0, camTrauma - dt * 1.9);
        const shake = camTrauma * camTrauma * 0.22;
        const shakeX = (Math.random() - 0.5) * shake;
        const shakeY = (Math.random() - 0.5) * shake;

        if (perspective === 'first') {
          const eyeY = playerPos.y + saddleLift + 1.66;
          _camTarget.set(playerPos.x + shakeX, eyeY + shakeY, playerPos.z);
          camera.position.lerp(_camTarget, 1 - Math.exp(-18 * dt));
          _camLook.set(
            camera.position.x - Math.sin(cameraYaw) * Math.cos(cameraPitch),
            camera.position.y - Math.sin(cameraPitch),
            camera.position.z - Math.cos(cameraYaw) * Math.cos(cameraPitch)
          );
          camera.lookAt(_camLook);
        } else {
          const camDist = mountedRig ? 7.8 : 6.2;
          const camHeight = mountedRig ? 3.5 : 2.65;
          const desiredX = playerPos.x + Math.sin(cameraYaw) * camDist * Math.cos(cameraPitch * 0.65);
          const desiredZ = playerPos.z + Math.cos(cameraYaw) * camDist * Math.cos(cameraPitch * 0.65);
          const desiredY = Math.max(
            groundHeightAt(desiredX, desiredZ) + 0.85,
            playerPos.y + saddleLift + camHeight + Math.sin(cameraPitch) * 3.2
          );
          _camTarget.set(desiredX + shakeX, desiredY + shakeY, desiredZ);
          camera.position.lerp(_camTarget, 1 - Math.exp(-9 * dt));
          _camLook.set(playerPos.x, playerPos.y + saddleLift + 1.45, playerPos.z);
          camera.lookAt(_camLook);
        }

        // Throttled HUD telemetry snapshot (<= 8 Hz)
        hudAccum += dt;
        if (hudAccum >= 0.14) {
          hudAccum = 0;
          const curBiome = biomeAt(playerPos.x, playerPos.z);

          // Nearest kingdom territory
          let nearestK = propsRef.current.world.kingdoms[0];
          let minKDist = Infinity;
          for (const k of propsRef.current.world.kingdoms) {
            const d = Math.hypot(k.worldX - playerPos.x, k.worldZ - playerPos.z);
            if (d < minKDist) {
              minKDist = d;
              nearestK = k;
            }
          }

          // Contextual interaction prompt
          let prompt: string | null = null;
          if (propsRef.current.buildModeKind) {
            const bp = STRUCTURE_BLUEPRINTS.find((b) => b.kind === propsRef.current.buildModeKind);
            prompt = `Click or [Enter] to build ${bp?.name || 'Structure'} · [R] Rotate · Right-Click Cancel`;
          } else {
            for (const p of propsRef.current.world.farmPlots) {
              if (Math.hypot(p.x - playerPos.x, p.z - playerPos.z) < 4.4) {
                if (p.crop && p.progress >= 1) prompt = `[E] Harvest ${CROP_DEFS[p.crop].name}`;
                else if (p.crop && !p.watered) prompt = `[E] Water ${CROP_DEFS[p.crop].name}`;
                break;
              }
            }
            if (!prompt) {
              for (const st of propsRef.current.world.structures) {
                if ((st.kind === 'hearth_well' || st.kind === 'courtyard_fountain') && Math.hypot(st.x - playerPos.x, st.z - playerPos.z) < 4.5) {
                  prompt = '[E] Drink Cool Spring Water';
                  break;
                }
              }
            }
            if (!prompt && !mountedAnimalId) {
              animalRigs.forEach((a) => {
                if (a.isMount && Math.hypot(a.x - playerPos.x, a.z - playerPos.z) < 7.5) {
                  const meta = propsRef.current.world.animals.find((m) => m.id === a.id);
                  prompt = `[F] Mount ${meta?.name || 'Warhorse'}`;
                }
              });
            }
            if (!prompt) {
              for (const node of resourceNodes) {
                if (node.cooldown > 0) continue;
                if (Math.hypot(node.x - playerPos.x, node.z - playerPos.z) < 5.2) {
                  prompt =
                    node.kind === 'tree'
                      ? '[E] Fell Oak Timber'
                      : node.kind === 'iron'
                        ? '[E] Mine Iron Vein'
                        : node.kind === 'stone'
                          ? '[E] Quarry Limestone'
                          : '[E] Forage Meadow Herbs';
                  break;
                }
              }
            }
          }

          propsRef.current.onHudUpdate({
            x: Math.round(playerPos.x),
            z: Math.round(playerPos.z),
            heading: playerHeading,
            biome: curBiome,
            biomeName: BIOME_LABELS[curBiome].name,
            nearestKingdomName: nearestK?.name || 'Kingdom of Valmont',
            mounted: Boolean(mountedMeta),
            mountName: mountedMeta?.name || null,
            mountSpeed: Math.round(currentSpeed * 3.2),
            perspective,
            interactPrompt: prompt,
            buildPreviewKind: propsRef.current.buildModeKind,
          });
        }

        // Throttled multiplayer co-op position sync (~5 Hz)
        syncAccum += dt;
        if (syncAccum >= 0.22) {
          syncAccum = 0;
          propsRef.current.onPlayerMoveSync({
            x: Number(playerPos.x.toFixed(2)),
            y: Number(playerPos.y.toFixed(2)),
            z: Number(playerPos.z.toFixed(2)),
            rotation: Number(playerHeading.toFixed(2)),
            mounted: Boolean(mountedAnimalId),
          });
        }
      }

      renderer.render(scene, camera);

      if (isSoftwareGl) {
        afterDraw(tick);
      } else {
        frameId = requestAnimationFrame(tick);
      }
    }

    tick();

    return () => {
      disposed = true;
      cancelAnimationFrame(frameId);
      window.clearTimeout(frameId);
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onBlur);
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
      window.removeEventListener('resize', onResize);
      renderer.domElement.removeEventListener('pointerdown', onPointerDown);
      renderer.domElement.removeEventListener('contextmenu', onContextMenu);
      textures.dispose();
      envTex.dispose();
      terrainGeo.dispose();
      terrainMat.dispose();
      waterGeo.dispose();
      waterMat.dispose();
      grassGeo.dispose();
      grassMat.dispose();
      weatherGeo.dispose();
      weatherMat.dispose();
      burstGeo.dispose();
      burstMat.dispose();
      renderer.dispose();
    };
  }, []);

  return (
    <div
      ref={containerRef}
      data-testid="world-canvas"
      className="fixed inset-0 w-full h-full overflow-hidden bg-[#1b2229]"
    />
  );
};
