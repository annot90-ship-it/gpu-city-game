import * as THREE from 'three';

type FbxMaterialProperties = THREE.Material & {
  color?: THREE.Color;
  map?: THREE.Texture | null;
  emissive?: THREE.Color;
  emissiveMap?: THREE.Texture | null;
  emissiveIntensity?: number;
  metalness?: number;
  roughness?: number;
  vertexColors?: boolean;
  alphaMap?: THREE.Texture | null;
  aoMap?: THREE.Texture | null;
  aoMapIntensity?: number;
  normalMap?: THREE.Texture | null;
  normalScale?: THREE.Vector2;
  bumpMap?: THREE.Texture | null;
  bumpScale?: number;
  displacementMap?: THREE.Texture | null;
  displacementScale?: number;
  displacementBias?: number;
  flatShading?: boolean;
  wireframe?: boolean;
};

/** Reject absent and effectively black FBX color attributes before they darken the diffuse material. */
export function hasUsableVertexColors(geometry: THREE.BufferGeometry): boolean {
  const colors = geometry.getAttribute('color') as THREE.BufferAttribute | undefined;
  if (!colors || colors.count === 0 || colors.itemSize < 3) return false;

  const sampleCount = Math.min(colors.count, 512);
  const stride = Math.max(1, Math.floor(colors.count / sampleCount));
  let totalBrightness = 0;
  let samples = 0;
  let maxChannel = 0;

  for (let i = 0; i < colors.count; i += stride) {
    const r = colors.getX(i);
    const g = colors.getY(i);
    const b = colors.getZ(i);
    totalBrightness += (r + g + b) / 3;
    maxChannel = Math.max(maxChannel, r, g, b);
    samples++;
  }

  return maxChannel > 0.04 && totalBrightness / Math.max(1, samples) > 0.018;
}

/** Convert FBX/Phong materials to predictable PBR materials without losing diffuse textures or authored tint. */
export function createFbxStandardMaterial(
  source: THREE.Material,
  geometry: THREE.BufferGeometry
): THREE.MeshStandardMaterial {
  const input = source as FbxMaterialProperties;
  const vertexColors = Boolean(input.vertexColors && hasUsableVertexColors(geometry));
  const map = input.map ?? null;
  const emissiveMap = input.emissiveMap ?? null;

  if (map) map.colorSpace = THREE.SRGBColorSpace;
  if (emissiveMap) emissiveMap.colorSpace = THREE.SRGBColorSpace;

  const sourceColor = input.color?.clone() ?? new THREE.Color(0xffffff);
  const sourceIsBlack =
    Math.max(sourceColor.r, sourceColor.g, sourceColor.b) <= 0.025;
  const color = map || vertexColors || sourceIsBlack
    ? new THREE.Color(0xffffff)
    : sourceColor;

  return new THREE.MeshStandardMaterial({
    name: source.name,
    color,
    map,
    emissive: input.emissive?.clone() ?? new THREE.Color(0x000000),
    emissiveMap,
    emissiveIntensity: input.emissiveIntensity ?? 0,
    metalness: THREE.MathUtils.clamp(input.metalness ?? 0, 0, 0.1),
    roughness: THREE.MathUtils.clamp(input.roughness ?? 0.76, 0.7, 0.82),
    vertexColors,
    alphaMap: input.alphaMap ?? null,
    aoMap: input.aoMap ?? null,
    aoMapIntensity: input.aoMapIntensity ?? 1,
    normalMap: input.normalMap ?? null,
    normalScale: input.normalScale?.clone() ?? new THREE.Vector2(1, 1),
    bumpMap: input.bumpMap ?? null,
    bumpScale: input.bumpScale ?? 1,
    displacementMap: input.displacementMap ?? null,
    displacementScale: input.displacementScale ?? 1,
    displacementBias: input.displacementBias ?? 0,
    transparent: source.transparent,
    opacity: source.opacity,
    alphaTest: source.alphaTest,
    side: source.side,
    depthWrite: source.depthWrite,
    flatShading: input.flatShading ?? false,
    wireframe: input.wireframe ?? false,
  });
}

/** Apply the same safe material conversion to every mesh in an FBX object. */
export function normalizeFbxMeshMaterials(mesh: THREE.Mesh): void {
  const useVertexColors = hasUsableVertexColors(mesh.geometry);
  if (!useVertexColors && mesh.geometry.getAttribute('color')) {
    mesh.geometry.deleteAttribute('color');
  }

  const converted = new Map<THREE.Material, THREE.MeshStandardMaterial>();
  const convert = (source: THREE.Material): THREE.MeshStandardMaterial => {
    let result = converted.get(source);
    if (!result) {
      result = createFbxStandardMaterial(source, mesh.geometry);
      converted.set(source, result);
    }
    return result;
  };

  mesh.material = Array.isArray(mesh.material)
    ? mesh.material.map(convert)
    : convert(mesh.material);
}
