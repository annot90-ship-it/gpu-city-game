import * as THREE from 'three';
import {
  BOSS_ZONE_MIN_RADIUS,
  ISLAND_SHORE_RADIUS,
  MOB_LEVEL_SPECS,
  SAFE_ZONE_RADIUS,
} from './constants';
import { ProceduralTextureSet } from './textures';

export interface ObstacleCollider {
  x: number;
  z: number;
  radius: number;
}

export interface ArenaEnvironmentHandle {
  group: THREE.Group;
  terrainMesh: THREE.Mesh;
  emberMeshes: THREE.Mesh[];
  daisRing: THREE.Mesh;
  safeBoundaryRing: THREE.Mesh;
  resolveObstacleCollision: (pos: THREE.Vector3, entityRadius: number) => boolean;
  hasObstacleNear: (x: number, z: number, radius: number) => boolean;
  updateAtmosphere: (
    gameTimeHours: number,
    dt: number,
    elapsed: number,
    playerX: number,
    playerZ: number,
    playerRadius: number,
    fogEnabled: boolean,
    visibilityDistance: number,
    cameraFar: number,
    scene: THREE.Scene,
    hemiLight: THREE.HemisphereLight,
    sunLight: THREE.DirectionalLight
  ) => void;
  setShadowsEnabled: (enabled: boolean) => void;
  dispose: () => void;
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

/**
 * Возвращает близость угла theta к одной из 4 главных дорог/перевалов (0, PI/2, PI, -PI/2).
 */
function getCardinalRoadFactor(theta: number, halfWidthRad: number): number {
  const quarter = Math.PI / 2;
  const nearest = Math.round(theta / quarter) * quarter;
  const diff = Math.abs(theta - nearest);
  return 1.0 - smoothstep(halfWidthRad * 0.45, halfWidthRad, diff);
}

export function getMountainPassFactor(x: number, z: number): number {
  const theta = Math.atan2(z, x);
  return getCardinalRoadFactor(theta, 0.2);
}

/**
 * Рельеф огромного острова (1-я зона 240м, зоны 2..6 по 480м, берег 2916м).
 */
export function groundHeightAt(x: number, z: number): number {
  const r = Math.hypot(x, z);
  if (r <= SAFE_ZONE_RADIUS + 0.8) return 0;

  const theta = Math.atan2(z, x);
  const roadZone1 = getCardinalRoadFactor(theta, 0.085);
  const passZone5 = getCardinalRoadFactor(theta, 0.19);

  // 1. Зелёное предгорье (22..268 м)
  const hillBase =
    0.95 +
    Math.sin(x * 0.036) * Math.cos(z * 0.036) * 1.45 +
    Math.sin(r * 0.045) * 0.45;
  const steppeH = hillBase * (1 - roadZone1 * 0.78) + 0.28 * roadZone1;

  // 2. Пустошь (268..748 м)
  const wasteH =
    1.15 +
    Math.sin(x * 0.03) * Math.sin(z * 0.03) * 1.65 +
    Math.cos(theta * 6) * 0.7;

  // 3. Болото (748..1228 м)
  const swampH =
    -0.08 +
    Math.sin(x * 0.03) * Math.cos(z * 0.03) * 0.46 +
    Math.sin(theta * 8 + r * 0.018) * 0.28;

  // 4. Предгорье перед горами (1228..1708 м)
  const foothillProgress = smoothstep(1228, 1708, r);
  const foothillH =
    0.7 +
    foothillProgress * 4.8 +
    Math.sin(x * 0.028) * Math.cos(z * 0.028) * 1.25;

  // 5. Горы (1708..2188 м)
  const mountainEnv = Math.sin(smoothstep(1698, 2198, r) * Math.PI);
  const ridgeCrags = 0.68 + 0.32 * Math.sin(x * 0.042 + z * 0.038);
  const rawPeak = 5.4 + mountainEnv * 16.5 * ridgeCrags;
  const passPathHeight =
    4.6 * (1 - smoothstep(1708, 2188, r)) +
    1.8 * smoothstep(1708, 2188, r) +
    Math.sin(r * 0.05) * 0.25;
  const mountainH =
    rawPeak * (1 - passZone5 * 0.88) + passPathHeight * (passZone5 * 0.88);

  // 6. Берег (2188..2668 м)
  const coastProgress = smoothstep(2188, 2668, r);
  const coastStart = 4.6 * (1 - passZone5 * 0.65) + 1.8 * (passZone5 * 0.65);
  const coastH =
    coastStart * (1 - coastProgress) +
    0.9 * coastProgress +
    Math.sin(x * 0.032 + z * 0.028) * 0.55 * (1 - coastProgress * 0.65);

  // 7. Пляж острова (2668..2916 м)
  const beachProgress = smoothstep(2668, ISLAND_SHORE_RADIUS, r);
  const beachH =
    0.9 * (1 - beachProgress) -
    0.32 * beachProgress +
    Math.sin(theta * 14) * 0.14 * (1 - beachProgress);

  if (r < 268) {
    const w = smoothstep(SAFE_ZONE_RADIUS + 0.8, 34, r);
    const wNext = smoothstep(244, 268, r);
    return steppeH * w * (1 - wNext) + wasteH * wNext;
  }
  if (r < 748) {
    const wNext = smoothstep(716, 748, r);
    return wasteH * (1 - wNext) + swampH * wNext;
  }
  if (r < 1228) {
    const wNext = smoothstep(1196, 1228, r);
    return swampH * (1 - wNext) + foothillH * wNext;
  }
  if (r < 1708) {
    const wNext = smoothstep(1676, 1708, r);
    return foothillH * (1 - wNext) + mountainH * wNext;
  }
  if (r < 2188) {
    const wNext = smoothstep(2156, 2188, r);
    return mountainH * (1 - wNext) + coastH * wNext;
  }
  if (r < 2668) {
    const wNext = smoothstep(2636, 2668, r);
    return coastH * (1 - wNext) + beachH * wNext;
  }
  if (r <= ISLAND_SHORE_RADIUS + 10) {
    return beachH;
  }

  const seaDrop = smoothstep(
    ISLAND_SHORE_RADIUS + 10,
    ISLAND_SHORE_RADIUS + 110,
    r
  );
  return -0.32 - seaDrop * 4.5;
}

function getBiomeColor(
  r: number,
  x: number,
  z: number,
  y: number,
  out: THREE.Color
) {
  const theta = Math.atan2(z, x);
  const roadZone1 = getCardinalRoadFactor(theta, 0.085);
  const passZone5 = getCardinalRoadFactor(theta, 0.19);
  const noise =
    Math.sin(x * 0.05 + z * 0.04) * 0.032 +
    Math.cos(x * 0.022 - z * 0.028) * 0.024;

  if (r <= SAFE_ZONE_RADIUS + 1.0) {
    out.setHex(0x64748b);
  } else if (r <= 268) {
    const t = smoothstep(24, 268, r);
    const grassR = 0.34 + t * 0.08 + noise;
    const grassG = 0.62 + t * 0.02 + noise;
    const grassB = 0.24 + noise * 0.5;
    const roadR = 0.56 + noise * 0.4;
    const roadG = 0.49 + noise * 0.4;
    const roadB = 0.37 + noise * 0.3;
    out.setRGB(
      grassR * (1 - roadZone1) + roadR * roadZone1,
      grassG * (1 - roadZone1) + roadG * roadZone1,
      grassB * (1 - roadZone1) + roadB * roadZone1
    );
  } else if (r <= 748) {
    const ember = Math.max(0, Math.sin(x * 0.05) * Math.cos(z * 0.05)) * 0.14;
    out.setRGB(
      0.38 + ember + noise,
      0.22 + ember * 0.35 + noise * 0.6,
      0.18 + noise * 0.5
    );
  } else if (r <= 1228) {
    out.setRGB(0.16 + noise * 0.5, 0.4 + noise, 0.24 + noise * 0.5);
  } else if (r <= 1708) {
    out.setRGB(0.38 + noise, 0.44 + noise, 0.52 + noise);
  } else if (r <= 2188) {
    const snow = smoothstep(9.0, 15.5, y) * (1 - passZone5 * 0.85);
    const rockR = 0.42 + snow * 0.48 + noise;
    const rockG = 0.46 + snow * 0.46 + noise;
    const rockB = 0.53 + snow * 0.44 + noise;
    const trailR = 0.54 + noise * 0.4;
    const trailG = 0.5 + noise * 0.4;
    const trailB = 0.42 + noise * 0.3;
    out.setRGB(
      rockR * (1 - passZone5 * 0.65) + trailR * (passZone5 * 0.65),
      rockG * (1 - passZone5 * 0.65) + trailG * (passZone5 * 0.65),
      rockB * (1 - passZone5 * 0.65) + trailB * (passZone5 * 0.65)
    );
  } else if (r <= 2668) {
    const t = smoothstep(2188, 2668, r);
    const greenNearMtn = (1 - smoothstep(2188, 2460, r)) * 0.18;
    out.setRGB(
      0.38 - greenNearMtn * 0.35 + t * 0.42 + noise,
      0.46 + greenNearMtn * 0.35 + t * 0.24 + noise,
      0.3 + t * 0.12 + noise
    );
  } else if (r <= ISLAND_SHORE_RADIUS + 10) {
    const wet = smoothstep(2870, ISLAND_SHORE_RADIUS + 8, r);
    out.setRGB(
      0.93 - wet * 0.26 + noise,
      0.8 - wet * 0.22 + noise,
      0.49 - wet * 0.14 + noise
    );
  } else {
    out.setRGB(0.08, 0.36, 0.52);
  }
}

function buildPolarIslandGeometry(): THREE.BufferGeometry {
  const ringRadii = [
    0, 11, 22, 48, 86, 130, 178, 225, 268, 340, 420, 500, 580, 665, 748, 830,
    910, 990, 1070, 1150, 1228, 1310, 1390, 1470, 1550, 1630, 1708, 1785, 1865,
    1945, 2025, 2105, 2188, 2268, 2348, 2428, 2508, 2588, 2668, 2735, 2805,
    2870, 2916, 2960, 3100,
  ];
  const segs = 128;
  const ringCount = ringRadii.length;

  const positions: number[] = [];
  const colors: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  const col = new THREE.Color();

  for (let ri = 0; ri < ringCount; ri++) {
    const r = ringRadii[ri];
    for (let si = 0; si <= segs; si++) {
      const a = (si / segs) * Math.PI * 2;
      const x = Math.cos(a) * r;
      const z = Math.sin(a) * r;
      const y = groundHeightAt(x, z);
      positions.push(x, y, z);
      uvs.push(x * 0.025, z * 0.025);
      getBiomeColor(r, x, z, y, col);
      colors.push(col.r, col.g, col.b);
    }
  }

  const stride = segs + 1;
  for (let ri = 0; ri < ringCount - 1; ri++) {
    for (let si = 0; si < segs; si++) {
      const a = ri * stride + si;
      const b = (ri + 1) * stride + si;
      const c = (ri + 1) * stride + (si + 1);
      const d = ri * stride + (si + 1);
      indices.push(a, d, b);
      indices.push(b, d, c);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

interface ZoneFogPreset {
  color: THREE.Color;
  nearRatio: number;
  farRatio: number;
}

// Ближний туман по зонам — накрывает радиус примерно как у миникарты вокруг персонажа
const ZONE_FOG_PRESETS: ZoneFogPreset[] = [
  // 0: Святилище
  { color: new THREE.Color(0x9dc2d8), nearRatio: 0.42, farRatio: 1.05 },
  // 1: Зелёное предгорье
  { color: new THREE.Color(0xaed8b8), nearRatio: 0.4, farRatio: 1.02 },
  // 2: Пустошь
  { color: new THREE.Color(0x6d3b2f), nearRatio: 0.34, farRatio: 0.92 },
  // 3: Болото
  { color: new THREE.Color(0x527d6b), nearRatio: 0.32, farRatio: 0.86 },
  // 4: Предгорье
  { color: new THREE.Color(0x9fb8cf), nearRatio: 0.38, farRatio: 0.98 },
  // 5: Горы
  { color: new THREE.Color(0xdbe8f5), nearRatio: 0.33, farRatio: 0.9 },
  // 6: Берег
  { color: new THREE.Color(0xb8dce8), nearRatio: 0.42, farRatio: 1.05 },
  // 7: Пляж боссов
  { color: new THREE.Color(0xcce8ef), nearRatio: 0.44, farRatio: 1.08 },
];

function getZoneIndexForRadius(r: number): number {
  if (r <= SAFE_ZONE_RADIUS) return 0;
  for (let i = 0; i < MOB_LEVEL_SPECS.length; i++) {
    if (r <= MOB_LEVEL_SPECS[i].maxRadius + 3) return i + 1;
  }
  return 7;
}

export function createArenaEnvironment(
  textures: ProceduralTextureSet,
  shadowsEnabled: boolean
): ArenaEnvironmentHandle {
  const group = new THREE.Group();
  const geometries: THREE.BufferGeometry[] = [];
  const materials: THREE.Material[] = [];
  const texturesToDispose: THREE.Texture[] = [];
  const emberMeshes: THREE.Mesh[] = [];
  const shadowReceivers: THREE.Mesh[] = [];
  const shadowCasters: THREE.Mesh[] = [];

  // Пространственная сетка препятствий (камни, шпили пустоши и колонны святилища)
  const gridCellSize = 24;
  const obstacleGrid = new Map<string, ObstacleCollider[]>();
  const registerObstacle = (x: number, z: number, radius: number) => {
    const col: ObstacleCollider = { x, z, radius };
    const minCx = Math.floor((x - radius - 3) / gridCellSize);
    const maxCx = Math.floor((x + radius + 3) / gridCellSize);
    const minCz = Math.floor((z - radius - 3) / gridCellSize);
    const maxCz = Math.floor((z + radius + 3) / gridCellSize);
    for (let cx = minCx; cx <= maxCx; cx++) {
      for (let cz = minCz; cz <= maxCz; cz++) {
        const key = `${cx},${cz}`;
        let list = obstacleGrid.get(key);
        if (!list) {
          list = [];
          obstacleGrid.set(key, list);
        }
        list.push(col);
      }
    }
  };

  const resolveObstacleCollision = (
    pos: THREE.Vector3,
    entityRadius: number
  ): boolean => {
    let collided = false;
    const cx = Math.floor(pos.x / gridCellSize);
    const cz = Math.floor(pos.z / gridCellSize);
    for (let ox = -1; ox <= 1; ox++) {
      for (let oz = -1; oz <= 1; oz++) {
        const list = obstacleGrid.get(`${cx + ox},${cz + oz}`);
        if (!list) continue;
        for (let i = 0; i < list.length; i++) {
          const obs = list[i];
          const minDist = obs.radius + entityRadius;
          const dx = pos.x - obs.x;
          const dz = pos.z - obs.z;
          const distSq = dx * dx + dz * dz;
          if (distSq < minDist * minDist) {
            const dist = Math.sqrt(distSq);
            if (dist > 0.0001) {
              const push = (minDist - dist) / dist;
              pos.x += dx * push;
              pos.z += dz * push;
            } else {
              pos.x += minDist;
            }
            collided = true;
          }
        }
      }
    }
    return collided;
  };

  const hasObstacleNear = (x: number, z: number, radius: number): boolean => {
    const cx = Math.floor(x / gridCellSize);
    const cz = Math.floor(z / gridCellSize);
    for (let ox = -1; ox <= 1; ox++) {
      for (let oz = -1; oz <= 1; oz++) {
        const list = obstacleGrid.get(`${cx + ox},${cz + oz}`);
        if (!list) continue;
        for (let i = 0; i < list.length; i++) {
          const obs = list[i];
          const minDist = obs.radius + radius;
          const dx = x - obs.x;
          const dz = z - obs.z;
          if (dx * dx + dz * dz < minDist * minDist) {
            return true;
          }
        }
      }
    }
    return false;
  };

  const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
    geometries.push(g);
    return g;
  };
  const trackMat = <T extends THREE.Material>(m: T): T => {
    materials.push(m);
    return m;
  };
  const trackTexture = <T extends THREE.Texture>(texture: T): T => {
    texturesToDispose.push(texture);
    return texture;
  };

  // 1. Поверхность острова (мультяшный cel-shading, 1 draw call)
  const terrainGeo = trackGeo(buildPolarIslandGeometry());
  const terrainMat = trackMat(
    new THREE.MeshToonMaterial({
      vertexColors: true,
      gradientMap: textures.toonGradient,
    })
  );
  const terrainMesh = new THREE.Mesh(terrainGeo, terrainMat);
  terrainMesh.receiveShadow = shadowsEnabled;
  shadowReceivers.push(terrainMesh);
  group.add(terrainMesh);

  // 2. Болотные топи (зона 3: 748..1228 м)
  const swampWaterGeo = trackGeo(new THREE.RingGeometry(748, 1228, 96));
  swampWaterGeo.rotateX(-Math.PI / 2);
  const swampWaterMat = trackMat(
    new THREE.MeshBasicMaterial({
      color: 0x26624d,
      transparent: true,
      opacity: 0.72,
      depthWrite: false,
    })
  );
  const swampWater = new THREE.Mesh(swampWaterGeo, swampWaterMat);
  swampWater.position.y = -0.05;
  group.add(swampWater);

  // 3. Прибойная бирюзовая кромка + яркий мультяшный океан вокруг острова
  const surfGeo = trackGeo(
    new THREE.RingGeometry(
      ISLAND_SHORE_RADIUS - 34,
      ISLAND_SHORE_RADIUS + 46,
      120
    )
  );
  surfGeo.rotateX(-Math.PI / 2);
  const surfMat = trackMat(
    new THREE.MeshBasicMaterial({
      color: 0x5eead4,
      transparent: true,
      opacity: 0.44,
      depthWrite: false,
    })
  );
  const surfRing = new THREE.Mesh(surfGeo, surfMat);
  surfRing.position.y = 0.04;
  group.add(surfRing);

  const oceanGeo = trackGeo(
    new THREE.RingGeometry(ISLAND_SHORE_RADIUS - 20, 4400, 96)
  );
  oceanGeo.rotateX(-Math.PI / 2);
  const oceanMat = trackMat(
    new THREE.MeshToonMaterial({
      color: 0x1680ad,
      gradientMap: textures.toonGradient,
    })
  );
  const ocean = new THREE.Mesh(oceanGeo, oceanMat);
  ocean.position.y = -0.02;
  group.add(ocean);

  // 4. Красивая центральная безопасная зона (Святилище, r <= 22 м)
  const daisGroup = new THREE.Group();
  const plinthMat = trackMat(
    new THREE.MeshToonMaterial({
      map: textures.pillarStone,
      color: 0xe2e8f0,
      emissive: 0x334155,
      emissiveIntensity: 0.24,
      gradientMap: textures.toonGradient,
    })
  );
  const rimBronzeMat = trackMat(
    new THREE.MeshToonMaterial({
      color: 0xd99b43,
      emissive: 0x451a03,
      emissiveIntensity: 0.15,
      gradientMap: textures.toonGradient,
    })
  );

  const sanctuaryFloorGeo = trackGeo(
    new THREE.CircleGeometry(SAFE_ZONE_RADIUS, 48)
  );
  sanctuaryFloorGeo.rotateX(-Math.PI / 2);
  const sanctuaryFloorMat = trackMat(
    new THREE.MeshToonMaterial({
      map: textures.flagstoneAlbedo,
      color: 0xcbd5e1,
      emissive: 0x1e293b,
      emissiveIntensity: 0.18,
      gradientMap: textures.toonGradient,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    })
  );
  const sanctuaryFloor = new THREE.Mesh(sanctuaryFloorGeo, sanctuaryFloorMat);
  sanctuaryFloor.position.y = 0.02;
  sanctuaryFloor.receiveShadow = shadowsEnabled;
  shadowReceivers.push(sanctuaryFloor);
  daisGroup.add(sanctuaryFloor);

  const daisBaseGeo = trackGeo(
    new THREE.CylinderGeometry(4.8, 5.15, 0.1, 16)
  );
  const daisBase = new THREE.Mesh(daisBaseGeo, plinthMat);
  daisBase.position.y = 0.05;
  daisBase.receiveShadow = shadowsEnabled;
  shadowReceivers.push(daisBase);
  daisGroup.add(daisBase);

  const daisTopGeo = trackGeo(new THREE.CylinderGeometry(4.3, 4.45, 0.06, 28));
  const daisTopMat = trackMat(
    new THREE.MeshToonMaterial({
      map: textures.daisRunes,
      color: 0xffffff,
      emissive: 0x0f172a,
      emissiveIntensity: 0.22,
      gradientMap: textures.toonGradient,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    })
  );
  const daisTop = new THREE.Mesh(daisTopGeo, daisTopMat);
  daisTop.position.y = 0.1;
  daisTop.receiveShadow = shadowsEnabled;
  shadowReceivers.push(daisTop);
  daisGroup.add(daisTop);

  const daisRingGeo = trackGeo(new THREE.TorusGeometry(4.38, 0.07, 6, 36));
  daisRingGeo.rotateX(Math.PI / 2);
  const daisRingMat = trackMat(
    new THREE.MeshToonMaterial({
      color: 0x2dd4bf,
      emissive: 0x0f766e,
      emissiveIntensity: 0.85,
      gradientMap: textures.toonGradient,
    })
  );
  const daisRing = new THREE.Mesh(daisRingGeo, daisRingMat);
  daisRing.position.y = 0.14;
  daisGroup.add(daisRing);

  const safeRingGeo = trackGeo(
    new THREE.RingGeometry(SAFE_ZONE_RADIUS - 0.22, SAFE_ZONE_RADIUS, 64)
  );
  safeRingGeo.rotateX(-Math.PI / 2);
  const safeRingMat = trackMat(
    new THREE.MeshBasicMaterial({
      color: 0x2dd4bf,
      transparent: true,
      opacity: 0.72,
      side: THREE.DoubleSide,
      depthWrite: false,
    })
  );
  const safeBoundaryRing = new THREE.Mesh(safeRingGeo, safeRingMat);
  safeBoundaryRing.position.y = 0.05;
  daisGroup.add(safeBoundaryRing);

  group.add(daisGroup);

  // 5. Восемь готических колонн с жаровнями по краю Святилища (с коллизией)
  const pillarCount = 8;
  const pillarRadius = SAFE_ZONE_RADIUS - 0.7;

  const baseBoxGeo = trackGeo(new THREE.BoxGeometry(1.25, 0.42, 1.25));
  const shaftGeo = trackGeo(new THREE.CylinderGeometry(0.4, 0.48, 3.35, 8));
  const collarGeo = trackGeo(new THREE.CylinderGeometry(0.56, 0.46, 0.28, 8));
  const capitalGeo = trackGeo(new THREE.BoxGeometry(1.15, 0.34, 1.15));
  const brazierBowlGeo = trackGeo(
    new THREE.CylinderGeometry(0.42, 0.24, 0.35, 8)
  );
  const emberGeo = trackGeo(new THREE.DodecahedronGeometry(0.26, 0));

  const emberMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xfbbf24,
      emissive: 0xf97316,
      emissiveIntensity: 2.3,
      roughness: 0.35,
    })
  );

  for (let i = 0; i < pillarCount; i++) {
    const angle = (i / pillarCount) * Math.PI * 2 + Math.PI / 8;
    const px = Math.cos(angle) * pillarRadius;
    const pz = Math.sin(angle) * pillarRadius;
    registerObstacle(px, pz, 0.85);

    const pillar = new THREE.Group();
    pillar.position.set(px, 0, pz);
    pillar.rotation.y = -angle;

    const pBase = new THREE.Mesh(baseBoxGeo, plinthMat);
    pBase.position.y = 0.21;
    pBase.castShadow = shadowsEnabled;
    shadowCasters.push(pBase);
    pillar.add(pBase);

    const pShaft = new THREE.Mesh(shaftGeo, plinthMat);
    pShaft.position.y = 0.42 + 1.675;
    pShaft.castShadow = shadowsEnabled;
    shadowCasters.push(pShaft);
    pillar.add(pShaft);

    const pCollar = new THREE.Mesh(collarGeo, plinthMat);
    pCollar.position.y = 3.8;
    pillar.add(pCollar);

    const pCapital = new THREE.Mesh(capitalGeo, plinthMat);
    pCapital.position.y = 4.1;
    pillar.add(pCapital);

    const bowl = new THREE.Mesh(brazierBowlGeo, rimBronzeMat);
    bowl.position.y = 4.4;
    pillar.add(bowl);

    const ember = new THREE.Mesh(emberGeo, emberMat);
    ember.position.y = 4.64;
    pillar.add(ember);
    emberMeshes.push(ember);

    group.add(pillar);
  }

  // 6. Контурные линии границ 6 биомов и Пляжа боссов
  const addTerrainRingLine = (radius: number, color: number, opacity: number) => {
    const segs = 128;
    const pts: number[] = [];
    for (let i = 0; i < segs; i++) {
      const a = (i / segs) * Math.PI * 2;
      const x = Math.cos(a) * radius;
      const z = Math.sin(a) * radius;
      pts.push(x, groundHeightAt(x, z) + 0.22, z);
    }
    const lineGeo = trackGeo(new THREE.BufferGeometry());
    lineGeo.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
    const lineMat = trackMat(
      new THREE.LineBasicMaterial({
        color,
        transparent: true,
        opacity,
      })
    );
    group.add(new THREE.LineLoop(lineGeo, lineMat));
  };

  MOB_LEVEL_SPECS.forEach((spec) => {
    addTerrainRingLine(spec.maxRadius, spec.accentColor, 0.42);
  });
  addTerrainRingLine(BOSS_ZONE_MIN_RADIUS, 0xf59e0b, 0.65);

  // 7. Природный каменный ландшафт (без деревьев и без построек!), с честной физикой коллизий
  const dummy = new THREE.Object3D();
  const tint = new THREE.Color();

  // 7a. Шпили Пустоши (285..735 м) с коллизией
  const spireCount = 190;
  const spireGeo = trackGeo(new THREE.ConeGeometry(1.3, 5.4, 5));
  const spireMat = trackMat(
    new THREE.MeshToonMaterial({
      color: 0x6b3228,
      gradientMap: textures.toonGradient,
    })
  );
  const spires = new THREE.InstancedMesh(spireGeo, spireMat, spireCount);
  for (let i = 0; i < spireCount; i++) {
    const r = 288 + ((i * 29) % 442);
    const a = (i / spireCount) * Math.PI * 2 + (i % 4) * 0.19;
    const sx = Math.cos(a) * r;
    const sz = Math.sin(a) * r;
    const sy = groundHeightAt(sx, sz);
    const sc = 0.95 + (i % 4) * 0.4;
    dummy.position.set(sx, sy + 1.65 * sc, sz);
    dummy.rotation.set(0.06 * (i % 3), a, -0.05 * (i % 2));
    dummy.scale.set(sc, sc * 1.25, sc);
    dummy.updateMatrix();
    spires.setMatrixAt(i, dummy.matrix);
    registerObstacle(sx, sz, 1.15 * sc);
  }
  spires.computeBoundingSphere();
  spires.castShadow = false;
  spires.receiveShadow = false;
  group.add(spires);

  // 7b. Лежащие камни и валуны по всем зонам (1..6), плотно привязаны к земле и непроходимы
  const rockCount = 460;
  const rockGeo = trackGeo(new THREE.DodecahedronGeometry(1.0, 0));
  const rockMat = trackMat(
    new THREE.MeshToonMaterial({
      color: 0xffffff,
      gradientMap: textures.toonGradient,
    })
  );
  const rocks = new THREE.InstancedMesh(rockGeo, rockMat, rockCount);
  for (let i = 0; i < rockCount; i++) {
    const bucket = i % 6;
    let r: number;
    let baseShade: number;
    let a = (i / rockCount) * Math.PI * 2 + (i % 7) * 0.13;

    if (bucket === 0) {
      // 1-я зона (Зелёное предгорье, вне главных дорог)
      r = 42 + ((i * 19) % 210);
      if (getCardinalRoadFactor(a, 0.14) > 0.1) a += 0.24;
      baseShade = 0.56;
    } else if (bucket === 1) {
      // 2-я зона (Пустошь)
      r = 288 + ((i * 31) % 430);
      baseShade = 0.44;
    } else if (bucket === 2) {
      // 3-я зона (Болото)
      r = 768 + ((i * 37) % 430);
      baseShade = 0.42;
    } else if (bucket === 3) {
      // 4-я зона (Предгорье)
      r = 1248 + ((i * 31) % 445);
      baseShade = 0.54;
    } else if (bucket === 4) {
      // 5-я зона (Горы, не закрывая перевалы)
      r = 1726 + ((i * 31) % 445);
      if (getCardinalRoadFactor(a, 0.18) > 0.18) a += 0.26;
      baseShade = 0.62;
    } else {
      // 6-я зона (Берег)
      r = 2210 + ((i * 31) % 425);
      baseShade = 0.58;
    }

    const rx = Math.cos(a) * r;
    const rz = Math.sin(a) * r;
    const ry = groundHeightAt(rx, rz);
    const sx = 1.25 + (i % 4) * 0.48;
    const sy = 0.78 + (i % 3) * 0.34;
    const sz = 1.2 + ((i + 2) % 4) * 0.46;

    // Погружаем нижнюю грань камня в грунт на 30% высоты, чтобы камни не висели на склонах
    dummy.position.set(rx, ry + sy * 0.38, rz);
    dummy.rotation.set((i * 0.45) % 0.35, a, (i * 0.35) % 0.35);
    dummy.scale.set(sx, sy, sz);
    dummy.updateMatrix();
    rocks.setMatrixAt(i, dummy.matrix);

    const collRad = Math.max(sx, sz) * 0.86;
    registerObstacle(rx, rz, collRad);

    const shade = baseShade + (i % 4) * 0.05;
    tint.setRGB(shade, shade * 1.03, shade * 1.08);
    rocks.setColorAt(i, tint);
  }
  rocks.computeBoundingSphere();
  rocks.castShadow = false;
  rocks.receiveShadow = false;
  group.add(rocks);

  // 8. Лёгкий градиентный SkyDome, один инстанс облачного спрайта на облако.
  const skyGroup = new THREE.Group();
  group.add(skyGroup);

  const skyUniforms = {
    uHorizonColor: { value: new THREE.Color(0x5fa6db) },
    uZenithColor: { value: new THREE.Color(0x2f5f98) },
  };
  const skyDomeGeo = trackGeo(new THREE.SphereGeometry(1, 32, 16));
  const skyDomeMat = trackMat(
    new THREE.ShaderMaterial({
      uniforms: skyUniforms,
      vertexShader: `
        varying float vSkyHeight;
        void main() {
          vSkyHeight = normalize(position).y;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: `
        uniform vec3 uHorizonColor;
        uniform vec3 uZenithColor;
        varying float vSkyHeight;
        void main() {
          float gradient = smoothstep(-0.08, 0.9, vSkyHeight);
          vec3 color = mix(uHorizonColor, uZenithColor, gradient);
          gl_FragColor = vec4(color, 1.0);
        }
      `,
      side: THREE.BackSide,
      depthTest: false,
      depthWrite: false,
      fog: false,
      toneMapped: false,
    })
  );
  const skyDome = new THREE.Mesh(skyDomeGeo, skyDomeMat);
  skyDome.renderOrder = -1000;
  skyDome.frustumCulled = false;
  skyDome.castShadow = false;
  skyDome.receiveShadow = false;
  skyGroup.add(skyDome);

  // Sun/moon are single low-poly emissive-looking sprites; no halo rings or lens flares.
  const sunGroup = new THREE.Group();
  const sunCoreGeo = trackGeo(new THREE.SphereGeometry(1, 10, 8));
  const sunCoreMat = trackMat(
    new THREE.MeshBasicMaterial({
      color: 0xfef08a,
      fog: false,
      depthWrite: false,
      toneMapped: false,
    })
  );
  const sunCore = new THREE.Mesh(sunCoreGeo, sunCoreMat);
  sunCore.castShadow = false;
  sunCore.receiveShadow = false;
  sunGroup.add(sunCore);
  skyGroup.add(sunGroup);

  const moonGroup = new THREE.Group();
  const moonGeo = trackGeo(new THREE.SphereGeometry(1, 8, 6));
  const moonMat = trackMat(
    new THREE.MeshBasicMaterial({
      color: 0xf1f5f9,
      fog: false,
      depthWrite: false,
      toneMapped: false,
    })
  );
  const moonMesh = new THREE.Mesh(moonGeo, moonMat);
  moonMesh.castShadow = false;
  moonMesh.receiveShadow = false;
  moonGroup.add(moonMesh);
  skyGroup.add(moonGroup);

  // Compact star cloud; no per-star meshes.
  const starCount = 180;
  const starPos = new Float32Array(starCount * 3);
  for (let i = 0; i < starCount; i++) {
    const phi = ((i * 73.13) % 360) * (Math.PI / 180);
    const elev = 0.05 + (((i * 29) % 100) / 100) * 0.92;
    starPos[i * 3] = Math.cos(phi) * Math.cos(elev);
    starPos[i * 3 + 1] = Math.sin(elev);
    starPos[i * 3 + 2] = Math.sin(phi) * Math.cos(elev);
  }
  const starGeo = trackGeo(new THREE.BufferGeometry());
  starGeo.setAttribute('position', new THREE.BufferAttribute(starPos, 3));
  const starMat = trackMat(
    new THREE.PointsMaterial({
      color: 0xf8fafc,
      size: 2.8,
      sizeAttenuation: true,
      transparent: true,
      opacity: 0,
      fog: false,
      depthWrite: false,
      toneMapped: false,
    })
  );
  const stars = new THREE.Points(starGeo, starMat);
  stars.frustumCulled = false;
  skyGroup.add(stars);

  // A small alpha texture makes each cloud a single flat sprite instead of three 3D puffs.
  const cloudWidth = 64;
  const cloudHeight = 32;
  const cloudPixels = new Uint8Array(cloudWidth * cloudHeight * 4);
  const cloudLobes = [
    { x: 0.27, y: 0.56, rx: 0.24, ry: 0.31, strength: 0.88 },
    { x: 0.49, y: 0.42, rx: 0.28, ry: 0.42, strength: 1.0 },
    { x: 0.73, y: 0.57, rx: 0.23, ry: 0.3, strength: 0.84 },
  ];
  for (let y = 0; y < cloudHeight; y++) {
    for (let x = 0; x < cloudWidth; x++) {
      const u = x / (cloudWidth - 1);
      const v = y / (cloudHeight - 1);
      let alpha = 0;
      for (const lobe of cloudLobes) {
        const dx = (u - lobe.x) / lobe.rx;
        const dy = (v - lobe.y) / lobe.ry;
        alpha = Math.max(alpha, lobe.strength * Math.exp(-2.1 * (dx * dx + dy * dy)));
      }
      const offset = (y * cloudWidth + x) * 4;
      cloudPixels[offset] = 255;
      cloudPixels[offset + 1] = 255;
      cloudPixels[offset + 2] = 255;
      cloudPixels[offset + 3] = Math.round(THREE.MathUtils.clamp((alpha - 0.12) * 1.75, 0, 0.9) * 255);
    }
  }
  const cloudTexture = trackTexture(
    new THREE.DataTexture(cloudPixels, cloudWidth, cloudHeight, THREE.RGBAFormat)
  );
  cloudTexture.colorSpace = THREE.SRGBColorSpace;
  cloudTexture.magFilter = THREE.LinearFilter;
  cloudTexture.minFilter = THREE.LinearFilter;
  cloudTexture.generateMipmaps = false;
  cloudTexture.needsUpdate = true;

  const cloudFormationCount = 10;
  const cloudGeo = trackGeo(new THREE.PlaneGeometry(1, 1));
  const cloudMat = trackMat(
    new THREE.MeshBasicMaterial({
      map: cloudTexture,
      color: 0xf8fafc,
      transparent: true,
      opacity: 0.8,
      fog: false,
      depthWrite: false,
      side: THREE.DoubleSide,
      toneMapped: false,
    })
  );
  const cloudsMesh = new THREE.InstancedMesh(cloudGeo, cloudMat, cloudFormationCount);
  cloudsMesh.count = cloudFormationCount;
  cloudsMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  cloudsMesh.frustumCulled = false;
  cloudsMesh.castShadow = false;
  cloudsMesh.receiveShadow = false;

  const cloudSeeds: Array<{
    angle: number;
    distNorm: number;
    elevNorm: number;
    speed: number;
    scale: number;
  }> = [];
  for (let i = 0; i < cloudFormationCount; i++) {
    cloudSeeds.push({
      angle: (i / cloudFormationCount) * Math.PI * 2,
      distNorm: 0.5 + ((i * 17) % 28) / 100,
      elevNorm: 0.14 + ((i * 11) % 15) / 100,
      speed: 0.009 + (i % 4) * 0.003,
      scale: 0.052 + (i % 3) * 0.012,
    });
  }
  skyGroup.add(cloudsMesh);

  // Предвыделенные цвета без GC-аллокаций
  const tmpSkyDay = new THREE.Color(0x5fa6db);
  const tmpSkyDawn = new THREE.Color(0xd98a5f);
  const tmpSkyNight = new THREE.Color(0x0f1a30);
  const tmpSkyCurrent = new THREE.Color();
  const tmpSkyZenith = new THREE.Color();
  const tmpFogColor = new THREE.Color();
  const tmpSunColor = new THREE.Color();
  const tmpSunDay = new THREE.Color(0xfff4d6);
  const tmpSunWarm = new THREE.Color(0xffa65c);
  const tmpMoonLight = new THREE.Color(0x88b4e8);
  const tmpHemiSkyDay = new THREE.Color(0xcce7ff);
  const tmpHemiSkyNight = new THREE.Color(0x3a5278);
  const tmpHemiGroundDay = new THREE.Color(0x4b5869);
  const tmpHemiGroundNight = new THREE.Color(0x1a2232);
  let activeFog: THREE.Fog | null = null;
  let currentFogNear = 24;
  let currentFogFar = 64;
  const currentFogTint = new THREE.Color(0x9dc2d8);

  const updateAtmosphere: ArenaEnvironmentHandle['updateAtmosphere'] = (
    gameTimeHours,
    dt,
    elapsed,
    playerX,
    playerZ,
    playerRadius,
    fogEnabled,
    visibilityDistance,
    cameraFar,
    scene,
    hemiLight,
    sunLight
  ) => {
    const playerGroundY = groundHeightAt(playerX, playerZ);
    skyGroup.position.set(playerX, playerGroundY, playerZ);

    // Радиус неба всегда строго меньше camera.far, чтобы светила и облака НИКОГДА не обрезались
    const skyDist = Math.max(90, Math.min(300, cameraFar * 0.72));
    skyDome.scale.setScalar(skyDist * 0.98);

    // 1. Орбита Солнца и Луны (6:00 восход, 12:00 зенит, 18:00 закат, 24:00 полночь)
    const sunAngle = ((gameTimeHours - 6) / 24) * Math.PI * 2;
    const sunElev = Math.sin(sunAngle); // -1..+1
    const daylight = smoothstep(-0.18, 0.28, sunElev);
    const twilight = Math.max(0, 1 - Math.abs(sunElev) * 3.8);

    // Оба светила проходят по наклонной северной дуге неба, оставаясь отчётливо видимыми над горизонтом
    const sx = Math.cos(sunAngle) * skyDist * 0.88;
    const sy = Math.sin(sunAngle) * skyDist * 0.48;
    const sz = -skyDist * 0.44;
    sunGroup.position.set(sx, sy, sz);
    sunGroup.scale.setScalar(skyDist * 0.055);
    sunGroup.visible = sy > -skyDist * 0.08;

    const moonAngle = sunAngle + Math.PI;
    const mx = Math.cos(moonAngle) * skyDist * 0.88;
    const my = Math.sin(moonAngle) * skyDist * 0.48;
    const mz = -skyDist * 0.44;
    moonGroup.position.set(mx, my, mz);
    moonGroup.scale.setScalar(skyDist * 0.044);
    moonGroup.visible = my > -skyDist * 0.08;

    // 2. Цвет неба
    if (sunElev >= 0) {
      tmpSkyCurrent.copy(tmpSkyDay).lerp(tmpSkyDawn, twilight * 0.72);
    } else {
      tmpSkyCurrent.copy(tmpSkyNight).lerp(tmpSkyDawn, twilight * 0.65);
    }
    skyUniforms.uHorizonColor.value.copy(tmpSkyCurrent);
    tmpSkyZenith.copy(tmpSkyCurrent).multiplyScalar(daylight > 0.2 ? 0.68 : 0.38);
    if (twilight > 0.05) {
      tmpSkyZenith.lerp(tmpSkyNight, (1 - daylight) * 0.18);
    }
    skyUniforms.uZenithColor.value.copy(tmpSkyZenith);

    // 3. Звёзды и плывущие облака
    stars.scale.setScalar(skyDist * 0.92);
    starMat.size = Math.max(2.0, skyDist * 0.018);
    starMat.opacity = (1 - daylight) * 0.92;
    stars.visible = starMat.opacity > 0.04;

    cloudMat.opacity = 0.46 + daylight * 0.38;
    cloudMat.color.setRGB(
      0.72 + daylight * 0.25 + twilight * 0.08,
      0.76 + daylight * 0.22,
      0.84 + daylight * 0.15
    );

    for (let i = 0; i < cloudFormationCount; i++) {
      const cloud = cloudSeeds[i];
      cloud.angle += cloud.speed * dt;
      const radius = cloud.distNorm * skyDist;
      const x = Math.cos(cloud.angle) * radius;
      const y = cloud.elevNorm * skyDist;
      const z = Math.sin(cloud.angle) * radius;
      const cloudScale = cloud.scale * skyDist;

      // One camera-facing flat sprite per cloud formation; no extra meshes or shadow pass.
      dummy.position.set(x, y, z);
      dummy.lookAt(0, 0, 0);
      dummy.rotateZ(Math.sin(elapsed * 0.08 + i) * 0.025);
      dummy.scale.set(cloudScale * 5.2, cloudScale * 1.9, 1);
      dummy.updateMatrix();
      cloudsMesh.setMatrixAt(i, dummy.matrix);
    }
    cloudsMesh.instanceMatrix.needsUpdate = true;

    // 4. Анимация прибоя на пляже
    const waveOffset = Math.sin(elapsed * 1.45) * 0.06;
    surfRing.position.y = 0.05 + waveOffset;
    surfMat.opacity = 0.34 + (Math.sin(elapsed * 1.45) * 0.5 + 0.5) * 0.2;

    // 5. Свет от солнца или луны
    if (sunElev >= -0.05) {
      const lx = Math.cos(sunAngle) * 180;
      const ly = Math.max(36, Math.sin(sunAngle) * 200);
      sunLight.position.set(playerX + lx, playerGroundY + ly, playerZ - 60);
      tmpSunColor.copy(tmpSunDay).lerp(tmpSunWarm, twilight * 0.75);
      sunLight.color.copy(tmpSunColor);
      sunLight.intensity = 0.9 + daylight * 1.35;
    } else {
      const lx = -Math.cos(sunAngle) * 180;
      const ly = Math.max(48, -Math.sin(sunAngle) * 180);
      sunLight.position.set(playerX + lx, playerGroundY + ly, playerZ + 60);
      sunLight.color.copy(tmpMoonLight);
      sunLight.intensity = 0.85;
    }

    sunLight.target.position.set(playerX, playerGroundY, playerZ);
    sunLight.target.updateMatrixWorld(true);

    hemiLight.color.copy(tmpHemiSkyNight).lerp(tmpHemiSkyDay, daylight);
    hemiLight.groundColor.copy(tmpHemiGroundNight).lerp(tmpHemiGroundDay, daylight);
    hemiLight.intensity = 0.52 + daylight * 0.48;

    // 6. Ближний туман по зонам — радиус соответствует зоне охвата миникарты и настройке дальности видимости
    if (!fogEnabled) {
      if (scene.fog !== null) scene.fog = null;
    } else {
      const zoneIdx = getZoneIndexForRadius(playerRadius);
      const preset = ZONE_FOG_PRESETS[zoneIdx];
      const fogRangeBase = Math.max(38, Math.min(115, visibilityDistance));
      const targetNear = fogRangeBase * preset.nearRatio;
      const targetFar = Math.max(targetNear + 18, fogRangeBase * preset.farRatio);

      const lerpFactor = Math.min(1, dt * 2.5);
      currentFogTint.lerp(preset.color, lerpFactor);
      currentFogNear += (targetNear - currentFogNear) * lerpFactor;
      currentFogFar += (targetFar - currentFogFar) * lerpFactor;

      tmpFogColor.copy(currentFogTint).lerp(tmpSkyCurrent, 0.42);
      if (!activeFog) {
        activeFog = new THREE.Fog(tmpFogColor, currentFogNear, currentFogFar);
      } else {
        activeFog.color.copy(tmpFogColor);
        activeFog.near = currentFogNear;
        activeFog.far = currentFogFar;
      }
      if (scene.fog !== activeFog) {
        scene.fog = activeFog;
      }
    }
  };

  return {
    group,
    terrainMesh,
    emberMeshes,
    daisRing,
    safeBoundaryRing,
    resolveObstacleCollision,
    hasObstacleNear,
    updateAtmosphere,
    setShadowsEnabled: (enabled: boolean) => {
      shadowReceivers.forEach((m) => {
        m.receiveShadow = enabled;
      });
      shadowCasters.forEach((m) => {
        m.castShadow = enabled;
      });
    },
    dispose: () => {
      geometries.forEach((g) => g.dispose());
      materials.forEach((m) => m.dispose());
      texturesToDispose.forEach((texture) => texture.dispose());
    },
  };
}
