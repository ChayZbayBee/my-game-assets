import * as THREE from 'three';
import {
  AnimalKind,
  CraftedArmor,
  CraftedWeapon,
  StructureKind,
} from './types';
import { ProceduralTextureLibrary } from './textures';

/**
 * Custom organic lofted geometry sweeping elliptical variable-radius rings along a CatmullRomCurve3.
 * Produces seamless muscular limbs, horse torsos, necks, tree trunks, and draped forms
 * without ever resorting to raw BoxGeometry / SphereGeometry / straight CylinderGeometry.
 */
export function createLoftedSplineGeometry(
  curvePoints: THREE.Vector3[],
  radiiX: number[],
  radiiY: number[],
  tubularSegments = 18,
  radialSegments = 14,
  closeEnds = true
): THREE.BufferGeometry {
  const curve = new THREE.CatmullRomCurve3(curvePoints);
  const frames = curve.computeFrenetFrames(tubularSegments, false);

  const ringCount = tubularSegments + 1;
  const cols = radialSegments + 1;
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  const sampleRadius = (arr: number[], t: number) => {
    const f = t * (arr.length - 1);
    const i0 = Math.floor(f);
    const i1 = Math.min(arr.length - 1, i0 + 1);
    const frac = f - i0;
    return arr[i0] + (arr[i1] - arr[i0]) * frac;
  };

  const p = new THREE.Vector3();
  const v = new THREE.Vector3();

  for (let i = 0; i < ringCount; i++) {
    const t = i / tubularSegments;
    curve.getPointAt(t, p);
    const N = frames.normals[i];
    const B = frames.binormals[i];
    let rx = sampleRadius(radiiX, t);
    let ry = sampleRadius(radiiY, t);
    if (closeEnds && (i === 0 || i === ringCount - 1)) {
      rx *= 0.08;
      ry *= 0.08;
    }

    for (let j = 0; j < cols; j++) {
      const u = j / radialSegments;
      const theta = u * Math.PI * 2;
      const cosT = Math.cos(theta);
      const sinT = Math.sin(theta);

      v.copy(p)
        .addScaledVector(N, cosT * rx)
        .addScaledVector(B, sinT * ry);
      positions.push(v.x, v.y, v.z);
      uvs.push(u, t);
    }
  }

  for (let i = 0; i < tubularSegments; i++) {
    for (let j = 0; j < radialSegments; j++) {
      const a = i * cols + j;
      const b = (i + 1) * cols + j;
      const c = (i + 1) * cols + (j + 1);
      const d = i * cols + (j + 1);
      indices.push(a, b, d);
      indices.push(b, c, d);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Smooth-shaded, indexed vertex-displaced organic form (foliage canopy, boulders, fleece, embers).
 * Evaluates 3D continuous trigonometric displacement on unit surface direction so normals are
 * silky-smooth across seams with zero low-poly faceting.
 */
export function createSculptedOrganicBlob(
  radius: number,
  detail: number,
  noiseAmp: number,
  seed: number,
  scaleY = 1
): THREE.BufferGeometry {
  const segsW = detail >= 2 ? 22 : detail === 1 ? 14 : 10;
  const segsH = detail >= 2 ? 16 : detail === 1 ? 11 : 8;
  const geo = new THREE.SphereGeometry(radius, segsW, segsH);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const len = Math.hypot(x, y, z) || 1;
    const nx = x / len;
    const ny = y / len;
    const nz = z / len;
    const n1 = Math.sin(nx * 3.4 + seed) * Math.cos(ny * 3.1 - seed * 0.7) * Math.sin(nz * 3.6 + seed * 1.1);
    const n2 = Math.cos((nx * 5.2 + nz * 4.8) + seed * 1.7) * 0.35;
    const n3 = Math.sin((ny * 6.0 - nx * 4.1) + seed * 0.4) * 0.2;
    const factor = 1 + (n1 + n2 + n3) * noiseAmp;
    pos.setXYZ(i, x * factor, y * factor * scaleY, z * factor);
  }
  geo.computeVertexNormals();
  return geo;
}

/**
 * Beveled architectural beam / plank / stone block using ExtrudeGeometry (no raw BoxGeometry).
 */
export function createBeveledPrism(
  width: number,
  height: number,
  depth: number,
  bevel = 0.03
): THREE.BufferGeometry {
  const w = Math.max(0.04, width - bevel * 2);
  const h = Math.max(0.04, height - bevel * 2);
  const shape = new THREE.Shape();
  shape.moveTo(-w / 2, -h / 2);
  shape.lineTo(w / 2, -h / 2);
  shape.lineTo(w / 2, h / 2);
  shape.lineTo(-w / 2, h / 2);
  shape.closePath();

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: Math.max(0.02, depth - bevel * 2),
    bevelEnabled: true,
    bevelThickness: bevel,
    bevelSize: bevel,
    bevelSegments: 2,
    steps: 1,
  });
  geo.center();
  return geo;
}

export function createContactShadowDisc(tex: THREE.CanvasTexture, radius = 1.1): THREE.Mesh {
  const geo = new THREE.CircleGeometry(radius, 20);
  geo.rotateX(-Math.PI / 2);
  const mat = new THREE.MeshBasicMaterial({
    map: tex,
    transparent: true,
    opacity: 0.55,
    depthWrite: false,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.position.y = 0.02;
  return mesh;
}

export function buildWeaponMesh(weapon: CraftedWeapon, textures: ProceduralTextureLibrary): THREE.Group {
  const group = new THREE.Group();

  const steelColor =
    weapon.metallurgy === 'damascus_steel'
      ? '#dce3ea'
      : weapon.metallurgy === 'tempered_steel'
        ? '#c2cbd4'
        : '#8f969e';

  const steelMat = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color(steelColor),
    map: textures.steel.map,
    bumpMap: textures.steel.bumpMap,
    bumpScale: 0.015,
    roughnessMap: textures.steel.roughnessMap,
    metalness: 0.92,
    roughness: weapon.metallurgy === 'damascus_steel' ? 0.16 : 0.26,
    clearcoat: 0.65,
    clearcoatRoughness: 0.14,
  });

  const brassMat = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color(weapon.pommelColor || '#c59c4d'),
    metalness: 0.88,
    roughness: 0.24,
    clearcoat: 0.4,
  });

  const leatherMat = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color('#4a2d1a'),
    map: textures.leather.map,
    bumpMap: textures.leather.bumpMap,
    bumpScale: 0.015,
    roughness: 0.78,
    sheen: 0.35,
  });

  const timberMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#6f4d30'),
    map: textures.timber.map,
    bumpMap: textures.timber.bumpMap,
    bumpScale: 0.02,
    roughness: 0.82,
  });

  if (weapon.archetype === 'arming_sword' || weapon.archetype === 'longsword') {
    const bladeLen = weapon.archetype === 'longsword' ? 1.12 : 0.86;
    const gripLen = weapon.archetype === 'longsword' ? 0.28 : 0.19;

    // Fluted pommel via LatheGeometry
    const pommelPts = [
      new THREE.Vector2(0.0, 0),
      new THREE.Vector2(0.032, 0.018),
      new THREE.Vector2(0.038, 0.04),
      new THREE.Vector2(0.024, 0.062),
      new THREE.Vector2(0.016, 0.075),
    ];
    const pommel = new THREE.Mesh(new THREE.LatheGeometry(pommelPts, 14), brassMat);
    pommel.position.y = -gripLen - 0.04;
    group.add(pommel);

    // Tapered leather grip via lofted spline
    const grip = new THREE.Mesh(
      createLoftedSplineGeometry(
        [new THREE.Vector3(0, -gripLen, 0), new THREE.Vector3(0, -gripLen * 0.5, 0), new THREE.Vector3(0, 0, 0)],
        [0.019, 0.022, 0.021],
        [0.015, 0.017, 0.016],
        8,
        10
      ),
      leatherMat
    );
    group.add(grip);

    // Sculpted arched crossguard
    const guard = new THREE.Mesh(
      createLoftedSplineGeometry(
        [
          new THREE.Vector3(-0.14, 0.02, 0),
          new THREE.Vector3(-0.06, 0.005, 0),
          new THREE.Vector3(0, 0.0, 0),
          new THREE.Vector3(0.06, 0.005, 0),
          new THREE.Vector3(0.14, 0.02, 0),
        ],
        [0.012, 0.018, 0.022, 0.018, 0.012],
        [0.014, 0.016, 0.02, 0.016, 0.014],
        12,
        10
      ),
      brassMat
    );
    group.add(guard);

    // Tapered double-edged blade via ExtrudeGeometry
    const bladeShape = new THREE.Shape();
    bladeShape.moveTo(-0.032, 0.01);
    bladeShape.lineTo(0.032, 0.01);
    bladeShape.lineTo(0.021, bladeLen * 0.82);
    bladeShape.lineTo(0, bladeLen);
    bladeShape.lineTo(-0.021, bladeLen * 0.82);
    bladeShape.closePath();

    const bladeGeo = new THREE.ExtrudeGeometry(bladeShape, {
      depth: 0.008,
      bevelEnabled: true,
      bevelThickness: 0.007,
      bevelSize: 0.006,
      bevelSegments: 2,
    });
    bladeGeo.translate(0, 0, -0.004);
    const blade = new THREE.Mesh(bladeGeo, steelMat);
    blade.castShadow = true;
    group.add(blade);
  } else {
    // Poleaxe, War Hammer, or Lance
    const shaftLen = weapon.archetype === 'lance' ? 2.15 : weapon.archetype === 'poleaxe' ? 1.65 : 1.18;
    const shaft = new THREE.Mesh(
      createLoftedSplineGeometry(
        [
          new THREE.Vector3(0, -0.35, 0),
          new THREE.Vector3(0, shaftLen * 0.45, 0),
          new THREE.Vector3(0, shaftLen, 0),
        ],
        [0.022, 0.024, weapon.archetype === 'lance' ? 0.012 : 0.022],
        [0.022, 0.024, weapon.archetype === 'lance' ? 0.012 : 0.022],
        10,
        10
      ),
      timberMat
    );
    shaft.castShadow = true;
    group.add(shaft);

    if (weapon.archetype === 'lance') {
      // Sculpted conical steel lance head & vamplate hand guard
      const vamplate = new THREE.Mesh(
        new THREE.LatheGeometry(
          [
            new THREE.Vector2(0.025, 0),
            new THREE.Vector2(0.11, 0.03),
            new THREE.Vector2(0.06, 0.12),
            new THREE.Vector2(0.025, 0.16),
          ],
          16
        ),
        steelMat
      );
      vamplate.position.y = 0.06;
      group.add(vamplate);

      const lanceTip = new THREE.Mesh(
        new THREE.LatheGeometry(
          [new THREE.Vector2(0.026, 0), new THREE.Vector2(0.018, 0.18), new THREE.Vector2(0.002, 0.42)],
          12
        ),
        steelMat
      );
      lanceTip.position.y = shaftLen - 0.05;
      group.add(lanceTip);
    } else if (weapon.archetype === 'poleaxe') {
      const axeShape = new THREE.Shape();
      axeShape.moveTo(0, -0.1);
      axeShape.quadraticCurveTo(0.14, -0.14, 0.21, -0.17);
      axeShape.quadraticCurveTo(0.24, 0, 0.21, 0.17);
      axeShape.quadraticCurveTo(0.14, 0.14, 0, 0.09);
      axeShape.lineTo(-0.14, 0.02);
      axeShape.lineTo(-0.04, -0.02);
      axeShape.closePath();
      const axeGeo = new THREE.ExtrudeGeometry(axeShape, {
        depth: 0.018,
        bevelEnabled: true,
        bevelThickness: 0.006,
        bevelSize: 0.005,
        bevelSegments: 2,
      });
      axeGeo.translate(0, 0, -0.009);
      const head = new THREE.Mesh(axeGeo, steelMat);
      head.position.y = shaftLen - 0.12;
      group.add(head);

      const spike = new THREE.Mesh(
        new THREE.LatheGeometry([new THREE.Vector2(0.018, 0), new THREE.Vector2(0.003, 0.28)], 10),
        steelMat
      );
      spike.position.y = shaftLen;
      group.add(spike);
    } else {
      // War hammer (Bec-de-Corbin)
      const beakShape = new THREE.Shape();
      beakShape.moveTo(-0.18, -0.03);
      beakShape.lineTo(0.14, -0.04);
      beakShape.lineTo(0.14, 0.045);
      beakShape.lineTo(-0.04, 0.045);
      beakShape.quadraticCurveTo(-0.14, 0.03, -0.21, -0.06);
      beakShape.closePath();
      const headGeo = new THREE.ExtrudeGeometry(beakShape, {
        depth: 0.04,
        bevelEnabled: true,
        bevelThickness: 0.008,
        bevelSize: 0.006,
        bevelSegments: 2,
      });
      headGeo.translate(0, 0, -0.02);
      const head = new THREE.Mesh(headGeo, steelMat);
      head.position.y = shaftLen - 0.06;
      group.add(head);
    }
  }

  return group;
}

export interface KnightRig {
  root: THREE.Group;
  bodyGroup: THREE.Group;
  leftLeg: THREE.Group;
  rightLeg: THREE.Group;
  leftArm: THREE.Group;
  rightArm: THREE.Group;
  weaponMount: THREE.Group;
  cape: THREE.Mesh;
}

export function buildKnightMesh(
  primaryHex: string,
  secondaryHex: string,
  armor: CraftedArmor,
  weapon: CraftedWeapon,
  textures: ProceduralTextureLibrary
): KnightRig {
  const root = new THREE.Group();
  const bodyGroup = new THREE.Group();
  root.add(bodyGroup);

  const isPlate = armor.tier === 'fluted_plate' || armor.tier === 'brigandine';
  const isMail = armor.tier === 'riveted_mail';

  const steelMat = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color(armor.steelTint || '#b4bcc4'),
    map: textures.steel.map,
    bumpMap: textures.steel.bumpMap,
    bumpScale: 0.018,
    roughnessMap: textures.steel.roughnessMap,
    metalness: isPlate ? 0.9 : isMail ? 0.78 : 0.22,
    roughness: isPlate ? 0.22 : isMail ? 0.36 : 0.78,
    clearcoat: isPlate ? 0.55 : 0.15,
    clearcoatRoughness: 0.2,
  });

  const surcoatMat = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color(primaryHex),
    map: textures.fabric.map,
    bumpMap: textures.fabric.bumpMap,
    bumpScale: 0.02,
    roughnessMap: textures.fabric.roughnessMap,
    roughness: 0.86,
    metalness: 0.04,
    sheen: 0.82,
    sheenRoughness: 0.65,
    sheenColor: new THREE.Color(secondaryHex),
    side: THREE.DoubleSide,
  });

  const trimMat = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color(secondaryHex),
    metalness: 0.72,
    roughness: 0.3,
    clearcoat: 0.35,
  });

  const leatherMat = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color('#442c1a'),
    map: textures.leather.map,
    bumpMap: textures.leather.bumpMap,
    bumpScale: 0.02,
    roughness: 0.75,
    sheen: 0.3,
  });

  // Sculpted Cuirass & Tassets via LatheGeometry (anatomical torso profile)
  const torsoPts = [
    new THREE.Vector2(0.02, 0.82),
    new THREE.Vector2(0.24, 0.86), // flared tasset skirt
    new THREE.Vector2(0.19, 1.02), // cinched knight waist
    new THREE.Vector2(0.25, 1.24), // broad chest
    new THREE.Vector2(0.23, 1.42), // collar/gorget base
    new THREE.Vector2(0.11, 1.48), // gorget rim
  ];
  const torsoGeo = new THREE.LatheGeometry(torsoPts, 18);
  torsoGeo.scale(1.06, 1.0, 0.76);
  const torso = new THREE.Mesh(torsoGeo, armor.tier === 'gambeson' ? surcoatMat : steelMat);
  torso.castShadow = true;
  torso.receiveShadow = true;
  bodyGroup.add(torso);

  // Heraldic tabard chest drape
  const tabardShape = new THREE.Shape();
  tabardShape.moveTo(-0.17, 1.42);
  tabardShape.lineTo(0.17, 1.42);
  tabardShape.lineTo(0.2, 0.74);
  tabardShape.lineTo(0, 0.66);
  tabardShape.lineTo(-0.2, 0.74);
  tabardShape.closePath();
  const tabardGeo = new THREE.ExtrudeGeometry(tabardShape, {
    depth: 0.39,
    bevelEnabled: true,
    bevelThickness: 0.015,
    bevelSize: 0.012,
    bevelSegments: 2,
  });
  tabardGeo.translate(0, 0, -0.195);
  const tabard = new THREE.Mesh(tabardGeo, surcoatMat);
  tabard.castShadow = true;
  bodyGroup.add(tabard);

  // Sculpted sword belt with brass buckle
  const belt = new THREE.Mesh(
    new THREE.TorusGeometry(0.2, 0.032, 10, 20),
    leatherMat
  );
  belt.rotation.x = Math.PI / 2;
  belt.scale.set(1.04, 0.82, 1);
  belt.position.y = 1.01;
  bodyGroup.add(belt);

  const buckle = new THREE.Mesh(createBeveledPrism(0.08, 0.065, 0.04, 0.01), trimMat);
  buckle.position.set(0, 1.01, 0.19);
  bodyGroup.add(buckle);

  // Sculpted Flowing Cape (draped organic mesh with vertical folds)
  const capeGeo = new THREE.PlaneGeometry(0.56, 0.96, 8, 12);
  const cPos = capeGeo.attributes.position;
  for (let i = 0; i < cPos.count; i++) {
    const x = cPos.getX(i);
    const y = cPos.getY(i);
    const dropT = 0.5 - y / 0.96; // 0 at shoulders, 1 at hem
    const flare = 1 + dropT * 0.42;
    const fold = Math.sin(x * 16) * 0.028 * dropT;
    const curveBack = -0.18 - dropT * 0.14 + fold;
    cPos.setXYZ(i, x * flare, y - 0.48, curveBack);
  }
  capeGeo.computeVertexNormals();
  const cape = new THREE.Mesh(capeGeo, surcoatMat);
  cape.position.set(0, 1.44, -0.02);
  cape.castShadow = true;
  bodyGroup.add(cape);

  // Sculpted Medieval Helmet (Open Sallet, Barbute, or Great Helm)
  const helmGroup = new THREE.Group();
  helmGroup.position.set(0, 1.5, 0.01);
  bodyGroup.add(helmGroup);

  const helmPts =
    armor.helm === 'great_helm'
      ? [
          new THREE.Vector2(0.135, 0.0),
          new THREE.Vector2(0.14, 0.24),
          new THREE.Vector2(0.12, 0.31),
          new THREE.Vector2(0.0, 0.33),
        ]
      : [
          new THREE.Vector2(0.115, 0.0),
          new THREE.Vector2(0.132, 0.08),
          new THREE.Vector2(0.142, 0.18),
          new THREE.Vector2(0.11, 0.28),
          new THREE.Vector2(0.0, 0.31),
        ];
  const helmMesh = new THREE.Mesh(new THREE.LatheGeometry(helmPts, 18), steelMat);
  helmMesh.scale.set(0.95, 1, 1.12);
  helmMesh.castShadow = true;
  helmGroup.add(helmMesh);

  // Sallet tail / visor brow band
  const visor = new THREE.Mesh(
    createLoftedSplineGeometry(
      [
        new THREE.Vector3(-0.13, 0.15, 0.03),
        new THREE.Vector3(0, 0.14, 0.175),
        new THREE.Vector3(0.13, 0.15, 0.03),
      ],
      [0.016, 0.028, 0.016],
      [0.022, 0.032, 0.022],
      10,
      8
    ),
    trimMat
  );
  helmGroup.add(visor);

  // Dark eye slit interior
  const slitMat = new THREE.MeshStandardMaterial({ color: '#141210', roughness: 0.9 });
  const slit = new THREE.Mesh(createBeveledPrism(0.16, 0.028, 0.04, 0.005), slitMat);
  slit.position.set(0, 0.165, 0.145);
  helmGroup.add(slit);

  // Sculpted Horsehair Crest Plume
  const plume = new THREE.Mesh(
    createLoftedSplineGeometry(
      [
        new THREE.Vector3(0, 0.31, 0.02),
        new THREE.Vector3(0, 0.39, -0.07),
        new THREE.Vector3(0, 0.32, -0.2),
        new THREE.Vector3(0, 0.2, -0.27),
      ],
      [0.026, 0.042, 0.035, 0.014],
      [0.026, 0.048, 0.04, 0.014],
      12,
      8
    ),
    surcoatMat
  );
  helmGroup.add(plume);

  // Articulated Sculpted Legs (Greaves + Sabatons)
  const makeLeg = (side: -1 | 1) => {
    const leg = new THREE.Group();
    leg.position.set(side * 0.115, 0.88, 0);
    const limb = new THREE.Mesh(
      createLoftedSplineGeometry(
        [
          new THREE.Vector3(0, 0.0, 0),
          new THREE.Vector3(side * 0.01, -0.38, 0.02),
          new THREE.Vector3(0, -0.78, -0.01),
          new THREE.Vector3(0, -0.84, 0.07),
        ],
        [0.095, 0.075, 0.056, 0.064],
        [0.095, 0.075, 0.06, 0.052],
        14,
        12
      ),
      steelMat
    );
    limb.castShadow = true;
    leg.add(limb);

    // Sculpted knee poleyn cap
    const poleyn = new THREE.Mesh(createSculptedOrganicBlob(0.066, 1, 0.12, side + 5, 1.1), trimMat);
    poleyn.position.set(0, -0.4, 0.045);
    leg.add(poleyn);
    return leg;
  };

  const leftLeg = makeLeg(-1);
  const rightLeg = makeLeg(1);
  bodyGroup.add(leftLeg, rightLeg);

  // Articulated Sculpted Arms + Pauldrons
  const makeArm = (side: -1 | 1) => {
    const arm = new THREE.Group();
    arm.position.set(side * 0.28, 1.38, 0);

    // Curved Pauldron shell
    const pauldronGeo = new THREE.LatheGeometry(
      [
        new THREE.Vector2(0.02, 0.11),
        new THREE.Vector2(0.11, 0.08),
        new THREE.Vector2(0.135, -0.02),
        new THREE.Vector2(0.12, -0.11),
      ],
      12,
      0,
      Math.PI * 1.45
    );
    pauldronGeo.rotateY(side > 0 ? -0.4 : Math.PI - 0.8);
    const pauldron = new THREE.Mesh(pauldronGeo, steelMat);
    pauldron.castShadow = true;
    arm.add(pauldron);

    const armTube = new THREE.Mesh(
      createLoftedSplineGeometry(
        [
          new THREE.Vector3(0, -0.04, 0),
          new THREE.Vector3(side * 0.04, -0.28, 0.03),
          new THREE.Vector3(side * 0.02, -0.54, 0.12),
        ],
        [0.072, 0.06, 0.052],
        [0.072, 0.06, 0.052],
        12,
        10
      ),
      steelMat
    );
    armTube.castShadow = true;
    arm.add(armTube);
    return arm;
  };

  const leftArm = makeArm(-1);
  const rightArm = makeArm(1);
  bodyGroup.add(leftArm, rightArm);

  // Heater Shield on left forearm
  const shieldShape = new THREE.Shape();
  shieldShape.moveTo(-0.22, 0.26);
  shieldShape.lineTo(0.22, 0.26);
  shieldShape.quadraticCurveTo(0.22, -0.05, 0, -0.32);
  shieldShape.quadraticCurveTo(-0.22, -0.05, -0.22, 0.26);
  const shieldGeo = new THREE.ExtrudeGeometry(shieldShape, {
    depth: 0.032,
    bevelEnabled: true,
    bevelThickness: 0.012,
    bevelSize: 0.01,
    bevelSegments: 2,
  });
  const shield = new THREE.Mesh(shieldGeo, surcoatMat);
  shield.position.set(-0.08, -0.46, 0.14);
  shield.rotation.set(0.08, -Math.PI / 2.2, 0.05);
  shield.castShadow = true;
  const shieldBoss = new THREE.Mesh(createSculptedOrganicBlob(0.065, 1, 0.08, 12, 0.55), trimMat);
  shieldBoss.position.set(0, 0.04, 0.04);
  shield.add(shieldBoss);
  leftArm.add(shield);

  // Weapon Mount in right gauntlet
  const weaponMount = new THREE.Group();
  weaponMount.position.set(0.02, -0.54, 0.15);
  weaponMount.rotation.set(Math.PI * 0.36, 0, -0.08);
  const wpnMesh = buildWeaponMesh(weapon, textures);
  weaponMount.add(wpnMesh);
  rightArm.add(weaponMount);

  // Ground contact shadow
  root.add(createContactShadowDisc(textures.contactShadow, 0.72));

  return {
    root,
    bodyGroup,
    leftLeg,
    rightLeg,
    leftArm,
    rightArm,
    weaponMount,
    cape,
  };
}

/**
 * First-person sculpted armored gauntlet + custom forged weapon rig attached to the camera.
 */
export function buildFirstPersonRig(
  weapon: CraftedWeapon,
  armor: CraftedArmor,
  textures: ProceduralTextureLibrary
): THREE.Group {
  const rig = new THREE.Group();
  const steelMat = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color(armor.steelTint || '#bcc4cc'),
    map: textures.steel.map,
    bumpMap: textures.steel.bumpMap,
    bumpScale: 0.015,
    roughnessMap: textures.steel.roughnessMap,
    metalness: 0.88,
    roughness: 0.24,
    clearcoat: 0.55,
  });

  const forearm = new THREE.Mesh(
    createLoftedSplineGeometry(
      [new THREE.Vector3(0.18, -0.34, 0.2), new THREE.Vector3(0.08, -0.16, 0.06), new THREE.Vector3(0, 0, 0)],
      [0.065, 0.054, 0.048],
      [0.062, 0.052, 0.044],
      10,
      10
    ),
    steelMat
  );
  rig.add(forearm);

  const wpn = buildWeaponMesh(weapon, textures);
  wpn.scale.setScalar(0.72);
  wpn.position.set(0.01, -0.02, -0.06);
  wpn.rotation.set(-0.34, 0.24, 0.22);
  rig.add(wpn);

  rig.position.set(0.35, -0.34, -0.68);
  return rig;
}

export interface HorseRig {
  root: THREE.Group;
  legs: THREE.Group[];
  neckHead: THREE.Group;
  tail: THREE.Mesh;
}

/**
 * Realistic sculpted medieval war horse (Courser or Armored Destrier) with anatomical curves,
 * glossy clearcoat eyes/muzzle, fur sheen, saddle, reins, and optional heraldic barding.
 */
export function buildHorseMesh(
  coatHex: string,
  isDestrier: boolean,
  primaryHex: string,
  secondaryHex: string,
  textures: ProceduralTextureLibrary
): HorseRig {
  const root = new THREE.Group();
  const scale = isDestrier ? 1.12 : 1.0;

  const coatMat = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color(coatHex),
    map: textures.fur.map,
    bumpMap: textures.fur.bumpMap,
    bumpScale: 0.014,
    roughnessMap: textures.fur.roughnessMap,
    roughness: 0.62,
    metalness: 0.02,
    sheen: 0.85,
    sheenRoughness: 0.45,
    sheenColor: new THREE.Color('#d8c4ae'),
  });

  const maneMat = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color('#1f1916'),
    map: textures.fur.map,
    roughness: 0.72,
    sheen: 0.55,
  });

  const wetMat = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color('#201917'),
    roughness: 0.12,
    clearcoat: 1.0,
    clearcoatRoughness: 0.08,
  });

  const leatherMat = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color('#4d2e18'),
    map: textures.leather.map,
    bumpMap: textures.leather.bumpMap,
    bumpScale: 0.02,
    roughness: 0.68,
    sheen: 0.25,
  });

  const bardingMat = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color(primaryHex),
    map: textures.fabric.map,
    bumpMap: textures.fabric.bumpMap,
    bumpScale: 0.02,
    roughness: 0.8,
    sheen: 0.9,
    sheenColor: new THREE.Color(secondaryHex),
    side: THREE.DoubleSide,
  });

  const steelMat = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color('#c2cad2'),
    map: textures.steel.map,
    metalness: 0.9,
    roughness: 0.2,
    clearcoat: 0.7,
  });

  // Sculpted Muscular Torso (chest -> ribcage -> flank -> croup)
  const torso = new THREE.Mesh(
    createLoftedSplineGeometry(
      [
        new THREE.Vector3(0, 1.24, 0.88), // breastbone
        new THREE.Vector3(0, 1.22, 0.35), // deep barrel ribcage
        new THREE.Vector3(0, 1.24, -0.25), // back / waist
        new THREE.Vector3(0, 1.27, -0.82), // rounded hindquarters
        new THREE.Vector3(0, 1.12, -1.06), // rump end
      ],
      [0.24, 0.37, 0.34, 0.36, 0.16],
      [0.26, 0.42, 0.37, 0.39, 0.18],
      20,
      16
    ),
    coatMat
  );
  torso.castShadow = true;
  torso.receiveShadow = true;
  root.add(torso);

  // Arched Equine Neck + Sculpted Head
  const neckHead = new THREE.Group();
  neckHead.position.set(0, 1.32, 0.74);
  root.add(neckHead);

  const neck = new THREE.Mesh(
    createLoftedSplineGeometry(
      [
        new THREE.Vector3(0, -0.05, 0),
        new THREE.Vector3(0, 0.26, 0.24),
        new THREE.Vector3(0, 0.56, 0.36),
        new THREE.Vector3(0, 0.68, 0.42),
      ],
      [0.21, 0.17, 0.13, 0.11],
      [0.26, 0.22, 0.16, 0.13],
      14,
      12
    ),
    coatMat
  );
  neck.castShadow = true;
  neckHead.add(neck);

  // Sculpted Horse Head tapering to soft nostrils/muzzle
  const head = new THREE.Mesh(
    createLoftedSplineGeometry(
      [
        new THREE.Vector3(0, 0.69, 0.36), // poll
        new THREE.Vector3(0, 0.63, 0.54), // cheeks/forehead
        new THREE.Vector3(0, 0.5, 0.72), // nasal bridge
        new THREE.Vector3(0, 0.39, 0.85), // muzzle
      ],
      [0.125, 0.115, 0.075, 0.068],
      [0.145, 0.13, 0.088, 0.072],
      12,
      12
    ),
    coatMat
  );
  head.castShadow = true;
  neckHead.add(head);

  // Wet dark nose & glossy clearcoated eyes
  const muzzle = new THREE.Mesh(createSculptedOrganicBlob(0.068, 1, 0.08, 3, 0.85), wetMat);
  muzzle.position.set(0, 0.38, 0.86);
  neckHead.add(muzzle);

  for (const side of [-1, 1]) {
    const eye = new THREE.Mesh(createSculptedOrganicBlob(0.025, 1, 0.04, side, 1), wetMat);
    eye.position.set(side * 0.095, 0.62, 0.56);
    neckHead.add(eye);

    // Sculpted pointed equine ears
    const ear = new THREE.Mesh(
      createLoftedSplineGeometry(
        [new THREE.Vector3(side * 0.07, 0.74, 0.38), new THREE.Vector3(side * 0.1, 0.88, 0.41)],
        [0.032, 0.008],
        [0.026, 0.006],
        6,
        8
      ),
      coatMat
    );
    neckHead.add(ear);
  }

  // Flowing sculpted mane ridge
  const mane = new THREE.Mesh(
    createLoftedSplineGeometry(
      [
        new THREE.Vector3(0, 0.72, 0.33),
        new THREE.Vector3(0.04, 0.52, 0.22),
        new THREE.Vector3(0.05, 0.25, 0.07),
        new THREE.Vector3(0.03, 0.04, -0.06),
      ],
      [0.035, 0.048, 0.045, 0.025],
      [0.05, 0.085, 0.08, 0.04],
      12,
      8
    ),
    maneMat
  );
  neckHead.add(mane);

  // Leather bridle & destrier steel chanfron
  const bridle = new THREE.Mesh(
    new THREE.TorusGeometry(0.08, 0.012, 8, 14),
    leatherMat
  );
  bridle.position.set(0, 0.43, 0.78);
  bridle.rotation.x = 0.6;
  neckHead.add(bridle);

  if (isDestrier) {
    const chanfron = new THREE.Mesh(
      createLoftedSplineGeometry(
        [new THREE.Vector3(0, 0.72, 0.48), new THREE.Vector3(0, 0.57, 0.68), new THREE.Vector3(0, 0.44, 0.82)],
        [0.085, 0.065, 0.048],
        [0.025, 0.025, 0.022],
        8,
        8
      ),
      steelMat
    );
    neckHead.add(chanfron);
  }

  // Flowing horsehair tail
  const tail = new THREE.Mesh(
    createLoftedSplineGeometry(
      [
        new THREE.Vector3(0, 1.24, -1.0),
        new THREE.Vector3(0, 1.05, -1.2),
        new THREE.Vector3(0, 0.68, -1.28),
        new THREE.Vector3(0, 0.36, -1.22),
      ],
      [0.05, 0.075, 0.068, 0.022],
      [0.05, 0.082, 0.074, 0.022],
      12,
      8
    ),
    maneMat
  );
  tail.castShadow = true;
  root.add(tail);

  // Leather medieval saddle (cantle, seat, pommel)
  const saddleSeat = new THREE.Mesh(
    createLoftedSplineGeometry(
      [
        new THREE.Vector3(0, 1.62, 0.25),
        new THREE.Vector3(0, 1.56, 0.0),
        new THREE.Vector3(0, 1.65, -0.28),
      ],
      [0.24, 0.28, 0.26],
      [0.08, 0.06, 0.09],
      10,
      10
    ),
    leatherMat
  );
  root.add(saddleSeat);

  // Heraldic saddle cloth or full Destrier caparison
  const clothW = isDestrier ? 0.92 : 0.68;
  const clothL = isDestrier ? 1.85 : 0.82;
  const clothGeo = new THREE.PlaneGeometry(clothW, clothL, 6, 8);
  const cp = clothGeo.attributes.position;
  for (let i = 0; i < cp.count; i++) {
    const x = cp.getX(i);
    const y = cp.getY(i);
    const sideDrop = Math.pow(Math.abs(x) / (clothW * 0.5), 1.6) * (isDestrier ? 0.72 : 0.36);
    cp.setXYZ(i, x * 0.88, 1.56 - sideDrop, y);
  }
  clothGeo.computeVertexNormals();
  const caparison = new THREE.Mesh(clothGeo, bardingMat);
  caparison.castShadow = true;
  root.add(caparison);

  // 4 Sculpted Muscular Legs with tapered cannons, fetlocks, and glossy hooves
  const legOffsets: [number, number, number][] = [
    [-0.22, 1.05, 0.58],
    [0.22, 1.05, 0.58],
    [-0.23, 1.08, -0.68],
    [0.23, 1.08, -0.68],
  ];
  const legs: THREE.Group[] = [];

  legOffsets.forEach(([lx, ly, lz], idx) => {
    const legGroup = new THREE.Group();
    legGroup.position.set(lx, ly, lz);
    const isRear = idx >= 2;

    const legGeo = createLoftedSplineGeometry(
      [
        new THREE.Vector3(0, 0.08, 0),
        new THREE.Vector3(0, -0.32, isRear ? -0.07 : 0.02),
        new THREE.Vector3(0, -0.68, isRear ? -0.03 : 0.0),
        new THREE.Vector3(0, -0.94, 0.03),
        new THREE.Vector3(0, -1.04, 0.05),
      ],
      [isRear ? 0.13 : 0.11, 0.078, 0.052, 0.048, 0.062],
      [isRear ? 0.15 : 0.115, 0.084, 0.056, 0.052, 0.065],
      14,
      10
    );
    const legMesh = new THREE.Mesh(legGeo, coatMat);
    legMesh.castShadow = true;
    legGroup.add(legMesh);

    const hoof = new THREE.Mesh(
      new THREE.LatheGeometry([new THREE.Vector2(0.068, 0), new THREE.Vector2(0.056, 0.09)], 12),
      wetMat
    );
    hoof.position.set(0, -1.06, 0.05);
    legGroup.add(hoof);

    root.add(legGroup);
    legs.push(legGroup);
  });

  root.scale.setScalar(scale);
  root.add(createContactShadowDisc(textures.contactShadow, 1.35));

  return { root, legs, neckHead, tail };
}

/**
 * Sculpted realistic farm animals: Highland Cow, Wool Sheep, and Homestead Hen.
 */
export function buildLivestockMesh(
  kind: AnimalKind,
  coatHex: string,
  textures: ProceduralTextureLibrary
): THREE.Group {
  const group = new THREE.Group();

  const furMat = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color(coatHex),
    map: textures.fur.map,
    bumpMap: textures.fur.bumpMap,
    bumpScale: kind === 'sheep' ? 0.045 : 0.018,
    roughness: kind === 'sheep' ? 0.92 : 0.68,
    sheen: 0.92,
    sheenRoughness: 0.6,
  });

  const darkMat = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color('#2b2420'),
    roughness: 0.32,
    clearcoat: 0.7,
  });

  const hornMat = new THREE.MeshStandardMaterial({ color: '#d5c7a9', roughness: 0.5 });

  if (kind === 'cow') {
    const body = new THREE.Mesh(
      createLoftedSplineGeometry(
        [
          new THREE.Vector3(0, 0.92, 0.78),
          new THREE.Vector3(0, 0.95, 0.2),
          new THREE.Vector3(0, 0.98, -0.35),
          new THREE.Vector3(0, 0.92, -0.82),
        ],
        [0.24, 0.42, 0.44, 0.26],
        [0.28, 0.44, 0.45, 0.28],
        16,
        14
      ),
      furMat
    );
    body.castShadow = true;
    group.add(body);

    const head = new THREE.Mesh(
      createLoftedSplineGeometry(
        [new THREE.Vector3(0, 1.02, 0.72), new THREE.Vector3(0, 0.95, 1.04), new THREE.Vector3(0, 0.85, 1.24)],
        [0.2, 0.16, 0.11],
        [0.22, 0.18, 0.1],
        10,
        10
      ),
      furMat
    );
    group.add(head);

    for (const s of [-1, 1]) {
      const horn = new THREE.Mesh(
        createLoftedSplineGeometry(
          [
            new THREE.Vector3(s * 0.14, 1.12, 0.94),
            new THREE.Vector3(s * 0.29, 1.17, 0.98),
            new THREE.Vector3(s * 0.34, 1.28, 1.02),
          ],
          [0.028, 0.018, 0.006],
          [0.028, 0.018, 0.006],
          8,
          8
        ),
        hornMat
      );
      group.add(horn);
    }

    const legCoords: [number, number][] = [
      [-0.24, 0.52],
      [0.24, 0.52],
      [-0.25, -0.58],
      [0.25, -0.58],
    ];
    legCoords.forEach(([lx, lz]) => {
      const leg = new THREE.Mesh(
        createLoftedSplineGeometry(
          [new THREE.Vector3(lx, 0.8, lz), new THREE.Vector3(lx, 0.36, lz), new THREE.Vector3(lx, 0.02, lz)],
          [0.095, 0.056, 0.052],
          [0.105, 0.058, 0.054],
          8,
          8
        ),
        furMat
      );
      leg.castShadow = true;
      group.add(leg);
    });

    group.add(createContactShadowDisc(textures.contactShadow, 1.05));
  } else if (kind === 'sheep') {
    const fleece = new THREE.Mesh(createSculptedOrganicBlob(0.46, 2, 0.14, 17, 0.82), furMat);
    fleece.scale.set(0.85, 0.9, 1.28);
    fleece.position.set(0, 0.64, 0);
    fleece.castShadow = true;
    group.add(fleece);

    const head = new THREE.Mesh(
      createLoftedSplineGeometry(
        [new THREE.Vector3(0, 0.72, 0.44), new THREE.Vector3(0, 0.65, 0.68), new THREE.Vector3(0, 0.58, 0.82)],
        [0.12, 0.1, 0.068],
        [0.13, 0.11, 0.07],
        8,
        10
      ),
      darkMat
    );
    group.add(head);

    const legCoords: [number, number][] = [
      [-0.17, 0.28],
      [0.17, 0.28],
      [-0.17, -0.32],
      [0.17, -0.32],
    ];
    legCoords.forEach(([lx, lz]) => {
      const leg = new THREE.Mesh(
        createLoftedSplineGeometry(
          [new THREE.Vector3(lx, 0.5, lz), new THREE.Vector3(lx, 0.02, lz)],
          [0.048, 0.032],
          [0.048, 0.032],
          6,
          8
        ),
        darkMat
      );
      group.add(leg);
    });
    group.add(createContactShadowDisc(textures.contactShadow, 0.7));
  } else {
    // Homestead Hen
    const body = new THREE.Mesh(
      new THREE.LatheGeometry(
        [
          new THREE.Vector2(0.01, 0.12),
          new THREE.Vector2(0.15, 0.2),
          new THREE.Vector2(0.17, 0.34),
          new THREE.Vector2(0.09, 0.46),
          new THREE.Vector2(0.06, 0.54),
          new THREE.Vector2(0.01, 0.58),
        ],
        12
      ),
      furMat
    );
    body.scale.set(0.88, 1, 1.25);
    body.castShadow = true;
    group.add(body);

    const beak = new THREE.Mesh(
      new THREE.LatheGeometry([new THREE.Vector2(0.024, 0), new THREE.Vector2(0.002, 0.07)], 8),
      hornMat
    );
    beak.rotation.x = Math.PI / 2;
    beak.position.set(0, 0.5, 0.11);
    group.add(beak);
    group.add(createContactShadowDisc(textures.contactShadow, 0.28));
  }

  return group;
}

/**
 * Sculpted realistic oak & pine trees with tapered curved trunks, branches, and organic foliage crowns.
 */
export function buildTreeMesh(
  type: 'oak' | 'pine' | 'orchard',
  seed: number,
  textures: ProceduralTextureLibrary
): THREE.Group {
  const group = new THREE.Group();

  const barkMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(type === 'pine' ? '#513c2b' : '#5a4734'),
    map: textures.bark.map,
    bumpMap: textures.bark.bumpMap,
    bumpScale: 0.045,
    roughnessMap: textures.bark.roughnessMap,
    roughness: 0.92,
  });

  const sway = ((seed % 7) - 3) * 0.07;

  if (type === 'pine') {
    const height = 7.8 + (seed % 5) * 0.7;
    const trunk = new THREE.Mesh(
      createLoftedSplineGeometry(
        [
          new THREE.Vector3(0, 0, 0),
          new THREE.Vector3(sway, height * 0.45, sway * 0.5),
          new THREE.Vector3(0, height * 0.88, 0),
        ],
        [0.34, 0.2, 0.07],
        [0.34, 0.2, 0.07],
        10,
        10
      ),
      barkMat
    );
    trunk.castShadow = true;
    group.add(trunk);

    const pineMat = new THREE.MeshPhysicalMaterial({
      color: new THREE.Color('#2c4a2e'),
      map: textures.foliage.map,
      bumpMap: textures.foliage.bumpMap,
      bumpScale: 0.03,
      roughness: 0.85,
      sheen: 0.35,
    });

    for (let t = 0; t < 4; t++) {
      const y = height * (0.34 + t * 0.17);
      const r = (2.35 - t * 0.46) * (0.94 + (seed % 3) * 0.05);
      const tierGeo = createSculptedOrganicBlob(r, 2, 0.16, seed + t * 11, 0.62);
      const tier = new THREE.Mesh(tierGeo, pineMat);
      tier.position.set(sway * 0.3, y, 0);
      tier.castShadow = true;
      tier.receiveShadow = true;
      group.add(tier);
    }
  } else {
    const height = type === 'orchard' ? 3.8 : 5.4 + (seed % 4) * 0.55;
    const trunk = new THREE.Mesh(
      createLoftedSplineGeometry(
        [
          new THREE.Vector3(0, 0, 0),
          new THREE.Vector3(sway * 1.4, height * 0.35, -sway),
          new THREE.Vector3(-sway * 0.6, height * 0.72, sway * 0.8),
        ],
        [type === 'orchard' ? 0.24 : 0.42, 0.26, 0.17],
        [type === 'orchard' ? 0.24 : 0.42, 0.26, 0.17],
        10,
        10
      ),
      barkMat
    );
    trunk.castShadow = true;
    group.add(trunk);

    const leafHex = type === 'orchard' ? '#496e31' : seed % 3 === 0 ? '#5c6e32' : '#3d5e2d';
    const crownMat = new THREE.MeshPhysicalMaterial({
      color: new THREE.Color(leafHex),
      map: textures.foliage.map,
      bumpMap: textures.foliage.bumpMap,
      bumpScale: 0.035,
      roughness: 0.84,
      sheen: 0.42,
      sheenColor: new THREE.Color('#849d4f'),
    });

    const clusterCount = 4;
    for (let c = 0; c < clusterCount; c++) {
      const ang = (c / clusterCount) * Math.PI * 2 + seed;
      const rad = c === 0 ? (type === 'orchard' ? 1.55 : 2.3) : type === 'orchard' ? 1.15 : 1.75;
      const dist = c === 0 ? 0 : type === 'orchard' ? 0.9 : 1.35;
      const crown = new THREE.Mesh(createSculptedOrganicBlob(rad, 2, 0.17, seed + c * 7, 0.75), crownMat);
      crown.position.set(
        Math.cos(ang) * dist,
        height * (c === 0 ? 0.92 : 0.78 + (c % 2) * 0.08),
        Math.sin(ang) * dist
      );
      crown.castShadow = true;
      crown.receiveShadow = true;
      group.add(crown);
    }

    if (type === 'orchard') {
      const appleMat = new THREE.MeshPhysicalMaterial({ color: '#9e2b25', roughness: 0.22, clearcoat: 0.75 });
      for (let a = 0; a < 7; a++) {
        const ang = a * 1.1;
        const apple = new THREE.Mesh(createSculptedOrganicBlob(0.11, 1, 0.06, a, 0.95), appleMat);
        apple.position.set(Math.cos(ang) * 1.15, height * 0.76 + (a % 3) * 0.25, Math.sin(ang) * 1.15);
        group.add(apple);
      }
    }
  }

  group.add(createContactShadowDisc(textures.contactShadow, type === 'orchard' ? 1.7 : 2.5));
  return group;
}

/**
 * Stratified limestone boulder or dark iron-ore outcrop.
 */
export function buildRockMesh(
  isIronVein: boolean,
  seed: number,
  textures: ProceduralTextureLibrary
): THREE.Group {
  const group = new THREE.Group();
  const stoneMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(isIronVein ? '#5e5d5a' : '#8b877d'),
    map: textures.stone.map,
    bumpMap: textures.stone.bumpMap,
    bumpScale: 0.04,
    roughness: 0.88,
  });

  const mainBoulder = new THREE.Mesh(createSculptedOrganicBlob(1.25, 2, 0.24, seed, 0.68), stoneMat);
  mainBoulder.position.y = 0.56;
  mainBoulder.castShadow = true;
  mainBoulder.receiveShadow = true;
  group.add(mainBoulder);

  const subBoulder = new THREE.Mesh(createSculptedOrganicBlob(0.76, 2, 0.22, seed + 13, 0.62), stoneMat);
  subBoulder.position.set(0.88, 0.34, 0.36);
  subBoulder.castShadow = true;
  group.add(subBoulder);

  if (isIronVein) {
    const oreMat = new THREE.MeshPhysicalMaterial({
      color: new THREE.Color('#6b4738'),
      metalness: 0.78,
      roughness: 0.36,
      clearcoat: 0.3,
    });
    for (let i = 0; i < 4; i++) {
      const ang = i * 1.55 + seed;
      const vein = new THREE.Mesh(createSculptedOrganicBlob(0.28, 1, 0.28, seed + i * 5, 0.8), oreMat);
      vein.position.set(Math.cos(ang) * 0.72, 0.55 + (i % 2) * 0.22, Math.sin(ang) * 0.72);
      group.add(vein);
    }
  }

  group.add(createContactShadowDisc(textures.contactShadow, 1.55));
  return group;
}

/**
 * Rich multi-part procedural medieval buildings & estate decorations.
 * Every structure is pivoted bottom-center so it sits flush on groundHeightAt(x, z).
 */
export function buildStructureMesh(
  kind: StructureKind,
  primaryHex: string,
  secondaryHex: string,
  textures: ProceduralTextureLibrary
): THREE.Group {
  const group = new THREE.Group();

  const stoneMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#c8c2b4'),
    map: textures.stone.map,
    bumpMap: textures.stone.bumpMap,
    bumpScale: 0.045,
    roughnessMap: textures.stone.roughnessMap,
    roughness: 0.88,
  });

  const plasterMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#dfd5c1'),
    map: textures.fabric.map,
    bumpMap: textures.stone.bumpMap,
    bumpScale: 0.015,
    roughness: 0.92,
  });

  const timberMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#745134'),
    map: textures.timber.map,
    bumpMap: textures.timber.bumpMap,
    bumpScale: 0.035,
    roughnessMap: textures.timber.roughnessMap,
    roughness: 0.82,
  });

  const roofSlateMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#47423e'),
    map: textures.stone.map,
    bumpMap: textures.stone.bumpMap,
    bumpScale: 0.03,
    roughness: 0.78,
  });

  const thatchMat = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color('#9f854d'),
    map: textures.fur.map,
    bumpMap: textures.fur.bumpMap,
    bumpScale: 0.035,
    roughness: 0.94,
    sheen: 0.45,
  });

  const clothMat = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color(primaryHex),
    map: textures.fabric.map,
    roughness: 0.84,
    sheen: 0.85,
    sheenColor: new THREE.Color(secondaryHex),
    side: THREE.DoubleSide,
  });

  const ironMat = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color('#3b3f44'),
    map: textures.steel.map,
    metalness: 0.86,
    roughness: 0.34,
    clearcoat: 0.35,
  });

  const warmGlowMat = new THREE.MeshStandardMaterial({
    color: '#ff9d3b',
    emissive: new THREE.Color('#e6681c'),
    emissiveIntensity: 1.6,
    roughness: 0.4,
  });

  const addGabledRoof = (w: number, h: number, len: number, yBase: number, mat: THREE.Material) => {
    const roofShape = new THREE.Shape();
    roofShape.moveTo(-w / 2, 0);
    roofShape.lineTo(0, h);
    roofShape.lineTo(w / 2, 0);
    roofShape.closePath();
    const roofGeo = new THREE.ExtrudeGeometry(roofShape, {
      depth: len,
      bevelEnabled: true,
      bevelThickness: 0.06,
      bevelSize: 0.05,
      bevelSegments: 2,
    });
    roofGeo.translate(0, yBase, -len / 2);
    const roof = new THREE.Mesh(roofGeo, mat);
    roof.castShadow = true;
    roof.receiveShadow = true;
    group.add(roof);
  };

  if (kind === 'manor_hall') {
    // Cut-stone foundation plinth
    const plinth = new THREE.Mesh(createBeveledPrism(7.8, 1.4, 5.8, 0.06), stoneMat);
    plinth.position.y = 0.7;
    plinth.castShadow = true;
    plinth.receiveShadow = true;
    group.add(plinth);

    // Upper half-timbered hall storey
    const upper = new THREE.Mesh(createBeveledPrism(8.2, 2.7, 6.2, 0.05), plasterMat);
    upper.position.y = 2.7;
    upper.castShadow = true;
    upper.receiveShadow = true;
    group.add(upper);

    // Timber corner posts & cross-beams
    for (const sx of [-4.05, -1.4, 1.4, 4.05]) {
      for (const sz of [-3.06, 3.06]) {
        const post = new THREE.Mesh(createBeveledPrism(0.24, 2.75, 0.24, 0.02), timberMat);
        post.position.set(sx, 2.7, sz);
        group.add(post);
      }
    }

    // Steep pitched slate roof
    addGabledRoof(9.1, 3.1, 7.0, 4.02, roofSlateMat);

    // Stone chimney stack
    const chimney = new THREE.Mesh(createBeveledPrism(1.15, 7.4, 1.15, 0.05), stoneMat);
    chimney.position.set(-2.9, 3.7, -2.5);
    chimney.castShadow = true;
    group.add(chimney);

    // Recessed oak doorway framed by solid stone jambs
    const doorFrame = new THREE.Mesh(createBeveledPrism(1.85, 2.35, 0.42, 0.04), stoneMat);
    doorFrame.position.set(0, 1.18, 2.95);
    group.add(doorFrame);
    const door = new THREE.Mesh(createBeveledPrism(1.25, 2.05, 0.16, 0.02), timberMat);
    door.position.set(0, 1.05, 3.14);
    group.add(door);

    // Glowing leaded hearth windows
    for (const wx of [-2.4, 2.4]) {
      const win = new THREE.Mesh(createBeveledPrism(0.9, 1.05, 0.12, 0.02), warmGlowMat);
      win.position.set(wx, 2.75, 3.1);
      group.add(win);
    }

    // Heraldic banner hanging from gable
    const banner = new THREE.Mesh(createBeveledPrism(0.85, 1.8, 0.04, 0.01), clothMat);
    banner.position.set(0, 3.3, 3.16);
    group.add(banner);
  } else if (kind === 'stone_keep') {
    const tower = new THREE.Mesh(createBeveledPrism(5.8, 8.8, 5.8, 0.09), stoneMat);
    tower.position.y = 4.4;
    tower.castShadow = true;
    tower.receiveShadow = true;
    group.add(tower);

    // Battlement parapet & merlons
    const parapet = new THREE.Mesh(createBeveledPrism(6.4, 0.7, 6.4, 0.05), stoneMat);
    parapet.position.y = 9.0;
    group.add(parapet);

    for (const side of [-2.85, 0, 2.85]) {
      for (const edge of [-2.85, 2.85]) {
        const m1 = new THREE.Mesh(createBeveledPrism(0.85, 0.95, 0.55, 0.04), stoneMat);
        m1.position.set(side, 9.7, edge);
        group.add(m1);
        const m2 = new THREE.Mesh(createBeveledPrism(0.55, 0.95, 0.85, 0.04), stoneMat);
        m2.position.set(edge, 9.7, side);
        group.add(m2);
      }
    }

    // Banner mast atop keep
    const mast = new THREE.Mesh(
      createLoftedSplineGeometry([new THREE.Vector3(0, 9.2, 0), new THREE.Vector3(0, 13.4, 0)], [0.09, 0.05], [0.09, 0.05], 6, 8),
      timberMat
    );
    group.add(mast);
    const flag = new THREE.Mesh(createBeveledPrism(2.1, 1.05, 0.04, 0.01), clothMat);
    flag.position.set(1.1, 12.6, 0);
    group.add(flag);

    // Fortified iron-bound gate
    const gate = new THREE.Mesh(createBeveledPrism(1.6, 2.5, 0.25, 0.03), timberMat);
    gate.position.set(0, 1.25, 2.92);
    group.add(gate);
  } else if (kind === 'forge') {
    const hearth = new THREE.Mesh(createBeveledPrism(2.4, 3.8, 1.8, 0.06), stoneMat);
    hearth.position.set(-1.1, 1.9, -0.9);
    hearth.castShadow = true;
    group.add(hearth);

    const embers = new THREE.Mesh(createSculptedOrganicBlob(0.55, 1, 0.2, 7, 0.5), warmGlowMat);
    embers.position.set(-1.1, 1.25, -0.05);
    group.add(embers);

    // Open timber pavilion posts + roof
    for (const px of [-2.1, 2.1]) {
      for (const pz of [-1.7, 1.7]) {
        const p = new THREE.Mesh(createBeveledPrism(0.24, 3.1, 0.24, 0.02), timberMat);
        p.position.set(px, 1.55, pz);
        p.castShadow = true;
        group.add(p);
      }
    }
    addGabledRoof(5.2, 1.65, 4.4, 3.05, roofSlateMat);

    // Sculpted Blacksmith Anvil on oak stump
    const stump = new THREE.Mesh(
      new THREE.LatheGeometry([new THREE.Vector2(0.32, 0), new THREE.Vector2(0.28, 0.62)], 12),
      timberMat
    );
    stump.position.set(0.75, 0, 0.45);
    group.add(stump);
    const anvil = new THREE.Mesh(createBeveledPrism(0.78, 0.32, 0.32, 0.04), ironMat);
    anvil.position.set(0.75, 0.78, 0.45);
    group.add(anvil);
  } else if (kind === 'barn' || kind === 'stables') {
    const w = kind === 'barn' ? 6.4 : 6.8;
    const d = kind === 'barn' ? 4.8 : 4.2;
    const base = new THREE.Mesh(createBeveledPrism(w, 2.8, d, 0.05), timberMat);
    base.position.y = 1.4;
    base.castShadow = true;
    base.receiveShadow = true;
    group.add(base);
    addGabledRoof(w + 0.8, 2.4, d + 0.7, 2.75, thatchMat);

    if (kind === 'stables') {
      // Stall overhang & feeding trough
      for (const sx of [-2.4, 0, 2.4]) {
        const post = new THREE.Mesh(createBeveledPrism(0.22, 2.6, 0.22, 0.02), timberMat);
        post.position.set(sx, 1.3, d / 2 + 1.15);
        group.add(post);
      }
      const trough = new THREE.Mesh(createBeveledPrism(2.6, 0.52, 0.65, 0.03), timberMat);
      trough.position.set(0, 0.28, d / 2 + 0.55);
      group.add(trough);
    } else {
      const doubleDoor = new THREE.Mesh(createBeveledPrism(2.2, 2.3, 0.16, 0.02), plasterMat);
      doubleDoor.position.set(0, 1.15, d / 2 + 0.05);
      group.add(doubleDoor);
    }
  } else if (kind === 'livestock_pen') {
    const span = 4.6;
    for (let i = -2; i <= 2; i++) {
      for (const edge of [-span / 2, span / 2]) {
        const p1 = new THREE.Mesh(createBeveledPrism(0.16, 1.25, 0.16, 0.02), timberMat);
        p1.position.set(i * 1.1, 0.62, edge);
        group.add(p1);
        const p2 = new THREE.Mesh(createBeveledPrism(0.16, 1.25, 0.16, 0.02), timberMat);
        p2.position.set(edge, 0.62, i * 1.1);
        group.add(p2);
      }
    }
    for (const h of [0.45, 0.95]) {
      const r1 = new THREE.Mesh(createBeveledPrism(span, 0.1, 0.08, 0.01), timberMat);
      r1.position.set(0, h, -span / 2);
      group.add(r1);
      const r2 = new THREE.Mesh(createBeveledPrism(0.08, 0.1, span, 0.01), timberMat);
      r2.position.set(-span / 2, h, 0);
      group.add(r2);
      const r3 = new THREE.Mesh(createBeveledPrism(0.08, 0.1, span, 0.01), timberMat);
      r3.position.set(span / 2, h, 0);
      group.add(r3);
    }
  } else if (kind === 'hearth_well' || kind === 'courtyard_fountain') {
    const basinPts = [
      new THREE.Vector2(0.0, 0),
      new THREE.Vector2(1.05, 0.05),
      new THREE.Vector2(1.12, 0.85),
      new THREE.Vector2(0.88, 0.85),
      new THREE.Vector2(0.82, 0.3),
      new THREE.Vector2(0.0, 0.3),
    ];
    const basin = new THREE.Mesh(new THREE.LatheGeometry(basinPts, 20), stoneMat);
    basin.castShadow = true;
    group.add(basin);

    const waterMat = new THREE.MeshPhysicalMaterial({
      color: '#2e5d6b',
      roughness: 0.08,
      metalness: 0.1,
      clearcoat: 1.0,
      clearcoatRoughness: 0.06,
    });
    const water = new THREE.Mesh(new THREE.CircleGeometry(0.86, 20), waterMat);
    water.rotation.x = -Math.PI / 2;
    water.position.y = 0.72;
    group.add(water);

    if (kind === 'hearth_well') {
      for (const sx of [-0.95, 0.95]) {
        const post = new THREE.Mesh(createBeveledPrism(0.16, 2.3, 0.16, 0.02), timberMat);
        post.position.set(sx, 1.3, 0);
        group.add(post);
      }
      addGabledRoof(2.5, 0.95, 1.8, 2.35, thatchMat);
    } else {
      const spire = new THREE.Mesh(
        new THREE.LatheGeometry(
          [
            new THREE.Vector2(0.28, 0.3),
            new THREE.Vector2(0.18, 1.15),
            new THREE.Vector2(0.45, 1.32),
            new THREE.Vector2(0.12, 1.5),
            new THREE.Vector2(0.0, 1.85),
          ],
          16
        ),
        stoneMat
      );
      group.add(spire);
    }
  } else if (kind === 'market_stall') {
    const counter = new THREE.Mesh(createBeveledPrism(3.1, 0.95, 1.35, 0.03), timberMat);
    counter.position.y = 0.48;
    counter.castShadow = true;
    group.add(counter);
    for (const sx of [-1.45, 1.45]) {
      for (const sz of [-0.6, 0.6]) {
        const post = new THREE.Mesh(createBeveledPrism(0.14, 2.45, 0.14, 0.02), timberMat);
        post.position.set(sx, 1.22, sz);
        group.add(post);
      }
    }
    const awning = new THREE.Mesh(createBeveledPrism(3.5, 0.12, 1.95, 0.02), clothMat);
    awning.position.set(0, 2.48, 0);
    awning.rotation.x = 0.18;
    awning.castShadow = true;
    group.add(awning);
  } else if (kind === 'palisade_wall') {
    for (let i = -3; i <= 3; i++) {
      const logH = 2.75 + (Math.abs(i) % 2) * 0.25;
      const log = new THREE.Mesh(
        new THREE.LatheGeometry(
          [new THREE.Vector2(0.21, 0), new THREE.Vector2(0.19, logH - 0.45), new THREE.Vector2(0.02, logH)],
          10
        ),
        timberMat
      );
      log.position.set(i * 0.42, 0, 0);
      log.castShadow = true;
      group.add(log);
    }
    const cross = new THREE.Mesh(createBeveledPrism(3.1, 0.22, 0.16, 0.02), timberMat);
    cross.position.set(0, 1.5, -0.18);
    group.add(cross);
  } else if (kind === 'watchtower') {
    for (const sx of [-1.25, 1.25]) {
      for (const sz of [-1.25, 1.25]) {
        const leg = new THREE.Mesh(createBeveledPrism(0.26, 6.2, 0.26, 0.02), timberMat);
        leg.position.set(sx, 3.1, sz);
        leg.castShadow = true;
        group.add(leg);
      }
    }
    const deck = new THREE.Mesh(createBeveledPrism(3.2, 0.3, 3.2, 0.04), timberMat);
    deck.position.y = 4.6;
    group.add(deck);
    const rail = new THREE.Mesh(createBeveledPrism(3.25, 0.85, 3.25, 0.04), timberMat);
    rail.position.y = 5.15;
    group.add(rail);
    addGabledRoof(3.8, 1.4, 3.8, 6.1, roofSlateMat);
  } else if (kind === 'banner_standard') {
    const pole = new THREE.Mesh(
      createLoftedSplineGeometry([new THREE.Vector3(0, 0, 0), new THREE.Vector3(0, 4.4, 0)], [0.075, 0.045], [0.075, 0.045], 8, 8),
      timberMat
    );
    pole.castShadow = true;
    group.add(pole);
    const bar = new THREE.Mesh(createBeveledPrism(1.2, 0.07, 0.07, 0.01), ironMat);
    bar.position.set(0, 4.15, 0);
    group.add(bar);
    const cloth = new THREE.Mesh(createBeveledPrism(0.95, 2.25, 0.03, 0.008), clothMat);
    cloth.position.set(0, 2.95, 0.03);
    cloth.castShadow = true;
    group.add(cloth);
  } else if (kind === 'brazier') {
    const stand = new THREE.Mesh(
      new THREE.LatheGeometry(
        [
          new THREE.Vector2(0.36, 0),
          new THREE.Vector2(0.14, 0.16),
          new THREE.Vector2(0.08, 0.95),
          new THREE.Vector2(0.42, 1.2),
          new THREE.Vector2(0.36, 1.45),
        ],
        14
      ),
      ironMat
    );
    stand.castShadow = true;
    group.add(stand);
    const fire = new THREE.Mesh(createSculptedOrganicBlob(0.28, 1, 0.25, 3, 1.25), warmGlowMat);
    fire.position.y = 1.42;
    group.add(fire);
  } else if (kind === 'oak_bench') {
    const seat = new THREE.Mesh(createBeveledPrism(1.9, 0.14, 0.56, 0.02), timberMat);
    seat.position.y = 0.52;
    seat.castShadow = true;
    group.add(seat);
    for (const sx of [-0.72, 0.72]) {
      const leg = new THREE.Mesh(createBeveledPrism(0.18, 0.52, 0.48, 0.02), timberMat);
      leg.position.set(sx, 0.26, 0);
      group.add(leg);
    }
  } else if (kind === 'orchard_tree') {
    return buildTreeMesh('orchard', 23, textures);
  }

  return group;
}
