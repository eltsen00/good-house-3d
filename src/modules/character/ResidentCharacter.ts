import * as THREE from 'three';
import type { CharacterAction, FeatureModule, HouseState } from '../../types/houseState';
import { daylightAt } from './VillaDaylight';

const ACTIONS: readonly CharacterAction[] = ['Idle', 'Walk', 'Wave', 'Fall'];
// Tangency points of the two straight runs in the clear aisle, in house metres.
const PATROL_EAST = 1.65;
const PATROL_NORTH = 0.35;
const PATROL_SOUTH = 3.15;
const TURN_RADIUS = 0.32;
const STRAIGHT = PATROL_SOUTH - PATROL_NORTH;
const HALF_TURN = Math.PI * TURN_RADIUS;
const LAP = 2 * (STRAIGHT + HALF_TURN);
const WALK_METRES_PER_SECOND = 0.94;
const FADE_SECONDS = 0.2;
const SOLID_SHADOWS = new Set(['Body', 'Tops', 'Bottoms', 'Shoes', 'Hair']);

interface ResidentAsset {
  readonly root: THREE.Group;
  readonly animations: readonly THREE.AnimationClip[];
  dispose(): void;
}

export class ResidentCharacter implements FeatureModule {
  readonly id = 'character';

  private readonly model: THREE.Group;
  private readonly mixer: THREE.AnimationMixer;
  private readonly clips = new Map<CharacterAction, THREE.AnimationClip>();
  private readonly actions = new Map<CharacterAction, THREE.AnimationAction>();
  private readonly skin = new Set<THREE.MeshStandardMaterial>();
  private requestedAction: CharacterAction = 'Idle';
  private playingAction: THREE.AnimationAction | null = null;
  private patrolDistance = 0;
  private active = false;
  private disposed = false;

  constructor(
    private readonly asset: ResidentAsset,
    private readonly greetingTarget: readonly [number, number, number] = [0.46, 1.659, 4.633],
  ) {
    this.model = asset.root;
    if (!this.model.getObjectByName('Character_Resident')) {
      throw new Error('Missing Character_Resident in the resident model');
    }

    this.mixer = new THREE.AnimationMixer(this.model);
    for (const name of ACTIONS) {
      const clip = asset.animations.find(clip => clip.name === name);
      if (!clip) throw new Error(`Missing resident animation ${name}`);
      this.clips.set(name, clip);
    }
  }

  private readonly onFinished = ({ action }: { action: THREE.AnimationAction }) => {
    if (this.requestedAction === 'Wave' && action === this.playingAction) {
      this.play('Idle');
    }
  };

  init(_scene: THREE.Scene, rootModel: THREE.Object3D): void {
    if (this.disposed) throw new Error('Load a fresh resident asset after disposal');
    this.model.userData.collidable = false;
    this.model.traverse(object => {
      if (object instanceof THREE.SkinnedMesh) {
        // A standing-pose bounding sphere excludes the hair and eyes during a fall.
        object.frustumCulled = false;
        object.castShadow = SOLID_SHADOWS.has(object.name);
        object.receiveShadow = true;
        const mat = object.material;
        if (mat instanceof THREE.MeshStandardMaterial && mat.map) {
          if (object.name === 'Hair') mat.alphaToCoverage = true;
          if (object.name === 'Body' || object.name === 'Eyes') {
            // Approximate diffuse bounce using the skin albedo, without adding a scene light.
            mat.emissiveMap = mat.map;
            mat.emissive.set(0xffede1);
            this.skin.add(mat);
          }
        }
      }
    });
    rootModel.add(this.model);
    for (const [name, clip] of this.clips) {
      const action = this.mixer.clipAction(clip);
      if (name === 'Fall' || name === 'Wave') {
        action.setLoop(THREE.LoopOnce, 1);
        action.clampWhenFinished = true;
      }
      this.actions.set(name, action);
    }
    this.mixer.addEventListener('finished', this.onFinished);
    this.active = true;
    this.reset();
  }

  update(deltaSeconds: number, state: HouseState): void {
    if (!this.active || !Number.isFinite(deltaSeconds) || deltaSeconds <= 0) return;

    const { currentAction, patrolEnabled } = state.character;
    const day = daylightAt(state.comfort.sunHour);
    const bounce = THREE.MathUtils.lerp(state.smart.livingLightOn ? .15 : .01, .04, day);
    for (const mat of this.skin) mat.emissiveIntensity = bounce;
    if (currentAction !== this.requestedAction) {
      this.requestedAction = currentAction;
      this.play(currentAction);
    }

    if (currentAction === 'Fall') {
      // Aim down the longer half of the aisle, away from the raised edge of the rug.
      const { x, z } = this.model.position;
      const south = z <= (PATROL_NORTH + PATROL_SOUTH) / 2;
      const across = PATROL_EAST - TURN_RADIUS - x;
      this.face(Math.atan2(across, south ? 1.55 : -1.55), deltaSeconds);
    } else if (currentAction === 'Walk' && patrolEnabled) {
      this.patrolDistance = (this.patrolDistance + WALK_METRES_PER_SECOND * deltaSeconds) % LAP;
      this.followAisle(deltaSeconds);
    } else if (this.playingAction === this.actions.get('Wave')) {
      // Greet towards the living-room viewing position.
      this.face(this.greetingHeading(), deltaSeconds);
    }

    this.mixer.update(deltaSeconds);
  }

  private greetingHeading(): number {
    return Math.atan2(this.greetingTarget[0] - this.model.position.x, this.greetingTarget[2] - this.model.position.z);
  }

  reset(): void {
    this.mixer.stopAllAction();
    this.playingAction = null;
    this.requestedAction = 'Idle';
    this.patrolDistance = 0;
    for (const mat of this.skin) mat.emissiveIntensity = .04;
    this.model.position.set(PATROL_EAST, 0.054, PATROL_NORTH);
    this.model.rotation.set(0, this.greetingHeading(), 0);
    if (this.active) {
      this.play('Idle');
      this.mixer.update(0);
    }
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.active = false;
    this.mixer.removeEventListener('finished', this.onFinished);
    this.mixer.stopAllAction();
    this.mixer.uncacheRoot(this.model);
    this.actions.clear();
    this.skin.clear();
    this.playingAction = null;
    this.model.removeFromParent();
    this.asset.dispose();
  }

  private followAisle(deltaSeconds: number): void {
    const distance = this.patrolDistance;
    const across = STRAIGHT + HALF_TURN;
    const returning = distance >= across;
    const fromEnd = returning ? distance - across : distance;
    const side = returning ? -1 : 1;
    const heading = returning ? -Math.PI : 0;
    const centreX = PATROL_EAST - TURN_RADIUS;
    if (fromEnd < STRAIGHT) {
      this.model.position.x = centreX + side * TURN_RADIUS;
      this.model.position.z = returning ? PATROL_SOUTH - fromEnd : PATROL_NORTH + fromEnd;
      this.face(heading, deltaSeconds);
    } else {
      const angle = (fromEnd - STRAIGHT) / TURN_RADIUS;
      this.model.position.x = centreX + side * TURN_RADIUS * Math.cos(angle);
      this.model.position.z = (returning ? PATROL_NORTH : PATROL_SOUTH) + side * TURN_RADIUS * Math.sin(angle);
      this.face(heading - angle, deltaSeconds);
    }
  }

  private face(heading: number, deltaSeconds: number): void {
    const yaw = this.model.rotation.y;
    const difference = heading - yaw;
    const shortest = Math.atan2(Math.sin(difference), Math.cos(difference));
    this.model.rotation.y = THREE.MathUtils.damp(yaw, yaw + shortest, 14, deltaSeconds);
  }

  private play(name: CharacterAction): void {
    const next = this.actions.get(name);
    if (!next || next === this.playingAction) return;

    next.reset().setEffectiveTimeScale(1).setEffectiveWeight(1).play();
    this.playingAction?.crossFadeTo(next, FADE_SECONDS, false);
    this.playingAction = next;
  }
}
