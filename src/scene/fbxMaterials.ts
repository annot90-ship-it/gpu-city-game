import * as THREE from 'three';

type FbxMaterialProperties = THREE.Material & {
  color?: THREE.Color;
  map?: THREE.Texture | null;
  emissive?: THREE.Color;
  emissiveMap?: THREE.Texture | null;
  emissiveIntensity?: number;
  metalness?: number;
  roughness?: number;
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

/** Raise very dark, untextured FBX tints without changing their hue. */
function createLightDiffuseColor(sourceColor?: THREE.Color): THREE.Color {
  const color = sourceColor?.clone() ?? new THREE.Color(0xffffff);
  const maxChannel = Math.max(color.r, color.g, color.b);

  // FBX files sometimes contain a black fallback material rather than an authored diffuse tint.
  if (!Number.isFinite(maxChannel) || maxChannel <= 0.025) {
    return new THREE.Color(0xffffff);
  }

  const hsl = { h: 0, s: 0, l: 0 };
  color.getHSL(hsl);
  if (hsl.l < 0.42) {
    color.setHSL(hsl.h, hsl.s, 0.42);
  }
  return color;
}

/** Convert FBX/Phong materials to predictable PBR materials without losing diffuse textures or tint. */
export function createFbxStandardMaterial(
  source: THREE.Material,
  _geometry?: THREE.BufferGeometry
): THREE.MeshStandardMaterial {
  const input = source as FbxMaterialProperties;
  const map = input.map ?? null;
  const emissiveMap = input.emissiveMap ?? null;

  // Diffuse and emissive maps contain color data; normal/AO/roughness maps remain data textures.
  if (map) map.colorSpace = THREE.SRGBColorSpace;
  if (emissiveMap) emissiveMap.colorSpace = THREE.SRGBColorSpace;

  const color = map
    ? new THREE.Color(0xffffff)
    : createLightDiffuseColor(input.color);

  return new THREE.MeshStandardMaterial({
    name: source.name,
    color,
    map,
    emissive: input.emissive?.clone() ?? new THREE.Color(0x000000),
    emissiveMap,
    emissiveIntensity: Math.max(input.emissiveIntensity ?? 0, 0.04),
    metalness: 0.05,
    roughness: 0.75,
    // FBX vertex-color streams from some Quaternius/Mixamo exports are empty or black.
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
}

/** Apply the same safe material conversion to every mesh in an FBX object. */
export function normalizeFbxMeshMaterials(mesh: THREE.Mesh): void {
  // The FBX diffuse material or its texture supplies the color; discard unreliable vertex tints.
  mesh.geometry.deleteAttribute('color');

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
