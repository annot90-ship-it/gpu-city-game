import * as THREE from 'three';
import { FBXLoader } from 'three/addons/loaders/FBXLoader.js';
import * as SkeletonUtils from 'three/addons/utils/SkeletonUtils.js';
import { MobTier, MobTypeId } from '../types/game';
import { MOB_TIER_SPECS } from './constants';

export type FbxMobVariantId =
  | 'zone1_orc'
  | 'zone2_demon'
  | 'zone3_bog'
  | 'zone4_golem'
  | 'zone5_dragon'
  | 'zone6_squidle'
  | 'boss_bluedemon'
  | 'boss_orc_skull'
  | 'boss_ghost_skull'
  | 'boss_dragon'
  | 'boss_glub'
  | 'boss_yeti';

export interface FbxMobDef {
  id: FbxMobVariantId;
  url: string;
  labelRu: string;
  targetHeight: number;
  hoverOffset: number;
}

export const ZONE_FBX_VARIANT: Record<MobTypeId, FbxMobVariantId> = {
  steppe_beast: 'zone1_orc',
  wasteland_demon: 'zone2_demon',
  bog_crawler: 'zone3_bog',
  crag_golem: 'zone4_golem',
  mountain_dragon: 'zone5_dragon',
  coastal_reaver: 'zone6_squidle',
};

export const BOSS_FBX_POOL: { variantId: FbxMobVariantId; typeId: MobTypeId }[] = [
  { variantId: 'boss_bluedemon', typeId: 'wasteland_demon' },
  { variantId: 'boss_orc_skull', typeId: 'steppe_beast' },
  { variantId: 'boss_yeti', typeId: 'crag_golem' },
  { variantId: 'boss_ghost_skull', typeId: 'coastal_reaver' },
  { variantId: 'boss_dragon', typeId: 'mountain_dragon' },
  { variantId: 'boss_glub', typeId: 'bog_crawler' },
  { variantId: 'zone1_orc', typeId: 'steppe_beast' },
  { variantId: 'zone2_demon', typeId: 'wasteland_demon' },
  { variantId: 'zone3_bog', typeId: 'bog_crawler' },
  { variantId: 'zone4_golem', typeId: 'crag_golem' },
  { variantId: 'zone5_dragon', typeId: 'mountain_dragon' },
  { variantId: 'zone6_squidle', typeId: 'coastal_reaver' },
];

export const FBX_MOB_DEFS: FbxMobDef[] = [
  {
    id: 'zone1_orc',
    url: '/assets/monsters/Orc.fbx',
    labelRu: 'Орк предгорий',
    targetHeight: 1.95,
    hoverOffset: 0,
  },
  {
    id: 'zone2_demon',
    url: '/assets/monsters/Flying_Demon.fbx',
    labelRu: 'Демон пустоши',
    targetHeight: 2.05,
    hoverOffset: 0.36,
  },
  {
    id: 'zone3_bog',
    url: '/assets/monsters/GreenSpikyBlob.fbx',
    labelRu: 'Болотный шипастик',
    targetHeight: 1.85,
    hoverOffset: 0,
  },
  {
    id: 'zone4_golem',
    url: '/assets/monsters/Goleling_Evolved.fbx',
    labelRu: 'Рунный голем',
    targetHeight: 2.1,
    hoverOffset: 0.34,
  },
  {
    id: 'zone5_dragon',
    url: '/assets/monsters/Dragon_Evolved.fbx',
    labelRu: 'Горный дракон',
    targetHeight: 2.2,
    hoverOffset: 0.4,
  },
  {
    id: 'zone6_squidle',
    url: '/assets/monsters/Squidle.fbx',
    labelRu: 'Морской спрут',
    targetHeight: 2.1,
    hoverOffset: 0.38,
  },
  {
    id: 'boss_bluedemon',
    url: '/assets/monsters/BlueDemon.fbx',
    labelRu: 'Синий Архидемон',
    targetHeight: 2.18,
    hoverOffset: 0,
  },
  {
    id: 'boss_orc_skull',
    url: '/assets/monsters/Orc_Skull.fbx',
    labelRu: 'Вождь Черепов',
    targetHeight: 2.12,
    hoverOffset: 0,
  },
  {
    id: 'boss_yeti',
    url: '/assets/monsters/Yeti.fbx',
    labelRu: 'Древний Йети',
    targetHeight: 2.2,
    hoverOffset: 0,
  },
  {
    id: 'boss_ghost_skull',
    url: '/assets/monsters/Ghost_Skull.fbx',
    labelRu: 'Призрачный Лорд',
    targetHeight: 2.1,
    hoverOffset: 0.42,
  },
  {
    id: 'boss_dragon',
    url: '/assets/monsters/Dragon.fbx',
    labelRu: 'Дракон прибоя',
    targetHeight: 2.0,
    hoverOffset: 0.38,
  },
  {
    id: 'boss_glub',
    url: '/assets/monsters/Glub_Evolved.fbx',
    labelRu: 'Левиафан глубин',
    targetHeight: 2.05,
    hoverOffset: 0.36,
  },
];

export interface LoadedFbxMobAsset {
  def: FbxMobDef;
  template: THREE.Group;
  idleClip: THREE.AnimationClip | null;
  moveClip: THREE.AnimationClip | null;
  attackClip: THREE.AnimationClip | null;
  hitClip: THREE.AnimationClip | null;
  deathClip: THREE.AnimationClip | null;
  allClips: THREE.AnimationClip[];
}

export interface SpawnedFbxMob {
  root: THREE.Group;
  mixer: THREE.AnimationMixer;
  idleAction: THREE.AnimationAction | null;
  moveAction: THREE.AnimationAction | null;
  attackAction: THREE.AnimationAction | null;
  hitAction: THREE.AnimationAction | null;
  deathAction: THREE.AnimationAction | null;
  activeState: 'idle' | 'move' | 'attack' | 'hit' | 'death';
}

function findClip(
  clips: THREE.AnimationClip[],
  keywords: string[]
): THREE.AnimationClip | null {
  for (const kw of keywords) {
    const exact = clips.find((c) => {
      const tail = (c.name.split('|').pop() || c.name).toLowerCase();
      return tail === kw;
    });
    if (exact) return exact;
  }
  for (const kw of keywords) {
    const partial = clips.find((c) => c.name.toLowerCase().includes(kw));
    if (partial) return partial;
  }
  return null;
}

export class FbxMobRegistry {
  private assets = new Map<FbxMobVariantId, LoadedFbxMobAsset>();
  private crownGeo = new THREE.TorusGeometry(0.42, 0.075, 6, 14);
  private bossCrownMat = new THREE.MeshBasicMaterial({ color: 0xfbbf24 });
  private miniCrownMat = new THREE.MeshBasicMaterial({ color: 0xf97316 });

  constructor() {
    this.crownGeo.rotateX(Math.PI / 2);
  }

  public async loadAll(
    onProgress: (loaded: number, total: number) => void,
    toonGradient?: THREE.DataTexture
  ): Promise<void> {
    const loader = new FBXLoader();
    const total = FBX_MOB_DEFS.length;
    let finished = 0;

    await Promise.all(
      FBX_MOB_DEFS.map(async (def) => {
        try {
          const obj = await loader.loadAsync(def.url);
          obj.traverse((child) => {
            if ((child as THREE.Mesh).isMesh) {
              const mesh = child as THREE.Mesh;
              mesh.frustumCulled = false;
              mesh.castShadow = false;
              mesh.receiveShadow = false;

              const toToon = (m: THREE.Material): THREE.Material => {
                if (!m) return m;
                const anyMat = m as THREE.MeshPhongMaterial;
                const tex = anyMat.map || null;
                const col = anyMat.color
                  ? anyMat.color.clone().lerp(new THREE.Color(0xffffff), 0.65)
                  : new THREE.Color(0xffffff);
                return new THREE.MeshToonMaterial({
                  name: anyMat.name,
                  color: col,
                  map: tex,
                  emissive: anyMat.emissive || new THREE.Color(0x000000),
                  emissiveIntensity: anyMat.emissive ? 0.25 : 0,
                  transparent: anyMat.transparent,
                  opacity: anyMat.opacity ?? 1,
                  alphaTest: anyMat.alphaTest ?? 0,
                  side: anyMat.side ?? THREE.FrontSide,
                  gradientMap: toonGradient || null,
                });
              };

              if (Array.isArray(mesh.material)) {
                mesh.material = mesh.material.map(toToon);
              } else if (mesh.material) {
                mesh.material = toToon(mesh.material);
              }
            }
          });

          obj.updateMatrixWorld(true);
          const box = new THREE.Box3().setFromObject(obj);
          const size = new THREE.Vector3();
          box.getSize(size);
          const rawH = Math.max(0.01, size.y);
          const scaleFactor = def.targetHeight / rawH;

          const wrapper = new THREE.Group();
          wrapper.name = `FbxMob_${def.id}`;
          obj.scale.multiplyScalar(scaleFactor);
          obj.updateMatrixWorld(true);

          const scaledBox = new THREE.Box3().setFromObject(obj);
          const center = new THREE.Vector3();
          scaledBox.getCenter(center);
          obj.position.set(
            -center.x,
            -scaledBox.min.y + def.hoverOffset,
            -center.z
          );
          wrapper.add(obj);

          const rawClips = obj.animations || [];
          // Убираем смещение корневых костей конечностей, оставляя только вращения
          const clips = rawClips.map((clip) => {
            const tracks = clip.tracks.filter((tr) => {
              const lower = tr.name.toLowerCase();
              if (!lower.endsWith('.position')) return true;
              return !/(leg|foot|toe|arm|hand|wing)/.test(lower);
            });
            if (tracks.length === clip.tracks.length) return clip;
            return new THREE.AnimationClip(
              clip.name,
              clip.duration,
              tracks,
              clip.blendMode
            );
          });

          const idleClip =
            findClip(clips, ['flying_idle', 'idle']) || clips[0] || null;
          const moveClip =
            findClip(clips, ['run', 'fast_flying', 'walk']) || idleClip;
          const attackClip =
            findClip(clips, ['headbutt', 'bite_front', 'punch', 'weapon']) ||
            null;
          const hitClip = findClip(clips, ['hitreact', 'hitrecieve', 'hit']) || null;
          const deathClip = findClip(clips, ['death']) || null;

          this.assets.set(def.id, {
            def,
            template: wrapper,
            idleClip,
            moveClip,
            attackClip,
            hitClip,
            deathClip,
            allClips: clips,
          });
        } catch (err) {
          console.warn(`Не удалось загрузить FBX-модель ${def.url}:`, err);
        } finally {
          finished++;
          onProgress(finished, total);
        }
      })
    );
  }

  public hasAsset(variantId: FbxMobVariantId): boolean {
    return this.assets.has(variantId);
  }

  public getLabel(variantId: FbxMobVariantId): string | undefined {
    return this.assets.get(variantId)?.def.labelRu;
  }

  public spawnInstance(
    variantId: FbxMobVariantId,
    tier: MobTier
  ): SpawnedFbxMob | null {
    const asset = this.assets.get(variantId);
    if (!asset) return null;

    const cloned = SkeletonUtils.clone(asset.template) as THREE.Group;
    const tierSpec = MOB_TIER_SPECS[tier];
    cloned.scale.setScalar(tierSpec.scaleMult);

    if (tier === 'boss' || tier === 'miniboss') {
      const crown = new THREE.Mesh(
        this.crownGeo,
        tier === 'boss' ? this.bossCrownMat : this.miniCrownMat
      );
      crown.position.set(
        0,
        asset.def.targetHeight + asset.def.hoverOffset + 0.35,
        0
      );
      cloned.add(crown);
    }

    const mixer = new THREE.AnimationMixer(cloned);
    const makeAct = (clip: THREE.AnimationClip | null, loopOnce = false) => {
      if (!clip) return null;
      const act = mixer.clipAction(clip);
      if (loopOnce) {
        act.setLoop(THREE.LoopOnce, 1);
        act.clampWhenFinished = true;
      } else {
        act.setLoop(THREE.LoopRepeat, Infinity);
      }
      return act;
    };

    const idleAction = makeAct(asset.idleClip, false);
    const moveAction = makeAct(asset.moveClip, false);
    const attackAction = makeAct(asset.attackClip, true);
    const hitAction = makeAct(asset.hitClip, true);
    const deathAction = makeAct(asset.deathClip, true);

    if (idleAction) {
      idleAction.play();
    }

    return {
      root: cloned,
      mixer,
      idleAction,
      moveAction,
      attackAction,
      hitAction,
      deathAction,
      activeState: 'idle',
    };
  }

  public playState(
    mob: SpawnedFbxMob,
    nextState: SpawnedFbxMob['activeState']
  ) {
    if (mob.activeState === nextState && nextState !== 'attack' && nextState !== 'hit') {
      return;
    }
    const getAct = (s: SpawnedFbxMob['activeState']) =>
      s === 'move'
        ? mob.moveAction
        : s === 'attack'
        ? mob.attackAction
        : s === 'hit'
        ? mob.hitAction
        : s === 'death'
        ? mob.deathAction
        : mob.idleAction;

    const prevAct = getAct(mob.activeState);
    const nextAct = getAct(nextState) || mob.idleAction;
    if (!nextAct) return;

    if (prevAct && prevAct !== nextAct) {
      prevAct.fadeOut(0.16);
    }
    nextAct.reset().setEffectiveWeight(1).fadeIn(0.16).play();
    mob.activeState = nextState;
  }

  public dispose() {
    this.crownGeo.dispose();
    this.bossCrownMat.dispose();
    this.miniCrownMat.dispose();
    this.assets.clear();
  }
}
