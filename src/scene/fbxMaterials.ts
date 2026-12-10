import * as THREE from 'three';

type FbxMaterialProperties = THREE.Material & {
  color?: THREE.Color;
  map?: THREE.Texture | null;
  emissive?: THREE.Color;
  emissiveMap?: THREE.Texture | null;
  emissiveIntensity?: number;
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

/** Use the authored diffuse tint unless the FBX left an effectively black fallback value. */
function getDiffuseColor(
  sourceColor: THREE.Color | undefined,
  fallbackColor: THREE.ColorRepresentation
): THREE.Color {
  const color = sourceColor?.clone() ?? new THREE.Color(0x000000);
  const brightness = color.r + color.g + color.b;

  if (!Number.isFinite(brightness) || brightness < 0.15) {
    return new THREE.Color(fallbackColor);
  }
  return color;
}

/** Convert FBX/Phong materials to predictable PBR materials, preserving valid authored colors and maps. */
export function createFbxStandardMaterial(
  source: THREE.Material,
  _geometry?: THREE.BufferGeometry,
  fallbackColor: THREE.ColorRepresentation = 0xffffff
): THREE.MeshStandardMaterial {
  const input = source as FbxMaterialProperties;
  const map = input.map ?? null;
  const emissiveMap = input.emissiveMap ?? null;

  if (map) map.colorSpace = THREE.SRGBColorSpace;
  if (emissiveMap) emissiveMap.colorSpace = THREE.SRGBColorSpace;

  const color = map
    ? new THREE.Color(0xffffff)
    : getDiffuseColor(input.color, fallbackColor);
  const emissive = input.emissive?.clone() ?? new THREE.Color(0x000000);
  if (emissive.r + emissive.g + emissive.b < 0.025 && !emissiveMap) {
    emissive.copy(color).multiplyScalar(0.06);
  }

  const material = new THREE.MeshStandardMaterial({
    name: source.name,
    color,
    map,
    emissive,
    emissiveMap,
    emissiveIntensity: 0.15,
    metalness: 0.05,
    roughness: 0.8,
    vertexColors: false,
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
  material.vertexColors = false;
  return material;
}

/** Apply the same safe material conversion to every mesh in an FBX object. */
export function normalizeFbxMeshMaterials(
  mesh: THREE.Mesh,
  fallbackColor: THREE.ColorRepresentation = 0xffffff
): void {
  mesh.geometry.deleteAttribute('color');

  const converted = new Map<THREE.Material, THREE.MeshStandardMaterial>();
  const convert = (source: THREE.Material): THREE.MeshStandardMaterial => {
    let result = converted.get(source);
    if (!result) {
      result = createFbxStandardMaterial(source, mesh.geometry, fallbackColor);
      result.vertexColors = false;
      converted.set(source, result);
    }
    return result;
  };

  mesh.material = Array.isArray(mesh.material)
    ? mesh.material.map(convert)
    : convert(mesh.material);
}
