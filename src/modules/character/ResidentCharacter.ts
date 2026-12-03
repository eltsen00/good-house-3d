import * as THREE from 'three';
import type { CharacterAction, FeatureModule, HouseState } from '../../types/houseState';

const ACTIONS: readonly CharacterAction[] = ['Idle', 'Walk', 'Wave', 'Fall'];
const PATROL_X = 2.38;
const PATROL_NORTH = 0.18;
const PATROL_SOUTH = 1.48;
const WALK_METRES_PER_SECOND = 0.94;
const FADE_SECONDS = 0.2;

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
  private requestedAction: CharacterAction = 'Idle';
  private playingAction: THREE.AnimationAction | null = null;
  private patrolDirection = 1;
  private active = false;
  private disposed = false;

  constructor(private readonly asset: ResidentAsset) {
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
        object.castShadow = object.name === 'Body';
        object.receiveShadow = true;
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
    if (currentAction !== this.requestedAction) {
      this.requestedAction = currentAction;
      this.play(currentAction);
    }

    if (currentAction === 'Fall') {
      // The fall travels forward. Face the open end of the living room during its lead-in.
      this.model.rotation.y = THREE.MathUtils.damp(this.model.rotation.y, 0, 14, deltaSeconds);
    } else if (currentAction === 'Walk' && patrolEnabled) {
      const heading = this.patrolDirection > 0 ? 0 : Math.PI;
      const yaw = THREE.MathUtils.damp(this.model.rotation.y, heading, 14, deltaSeconds);
      this.model.rotation.y = yaw;

      if (Math.abs(yaw - heading) < 0.15) {
        const next = this.model.position.z + this.patrolDirection * WALK_METRES_PER_SECOND * deltaSeconds;
        this.model.position.z = THREE.MathUtils.clamp(next, PATROL_NORTH, PATROL_SOUTH);
        if (next >= PATROL_SOUTH || next <= PATROL_NORTH) this.patrolDirection *= -1;
      }
    }

    this.mixer.update(deltaSeconds);
  }

  reset(): void {
    this.mixer.stopAllAction();
    this.playingAction = null;
    this.requestedAction = 'Idle';
    this.patrolDirection = 1;
    this.model.position.set(PATROL_X, 0, PATROL_NORTH);
    this.model.rotation.set(0, 0, 0);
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
    this.playingAction = null;
    this.model.removeFromParent();
    this.asset.dispose();
  }

  private play(name: CharacterAction): void {
    const next = this.actions.get(name);
    if (!next || next === this.playingAction) return;

    next.reset().setEffectiveTimeScale(1).setEffectiveWeight(1).play();
    this.playingAction?.crossFadeTo(next, FADE_SECONDS, false);
    this.playingAction = next;
  }
}
