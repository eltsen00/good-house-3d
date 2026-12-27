import { StairPose } from './StairPose';
import type { StairFlight } from '../../core/navigation/VillaStairs';
import * as THREE from 'three';
import type { CharacterAction, FeatureModule, HouseState } from '../../types/houseState';
import { daylightAt } from './VillaDaylight';

type Motion = CharacterAction | 'Run' | 'Jump';
// One full 24-frame cycle, measured at the planted foot (63 mm/frame).
const WALK_STRIDE = 1.512;
const ACTIONS: readonly CharacterAction[] = ['Idle', 'Walk', 'Wave', 'Fall'];
// Tangency points of the two straight runs in the clear aisle, in house metres.
const PATROL_EAST = 1.65;
const PATROL_NORTH = 0.35;
const PATROL_SOUTH = 3.15;
const TURN_RADIUS = 0.32;
const STRAIGHT = PATROL_SOUTH - PATROL_NORTH;
const HALF_TURN = Math.PI * TURN_RADIUS;
const LAP = 2 * (STRAIGHT + HALF_TURN);
const WALK_METRES_PER_SECOND = 1.19;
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
  private readonly clips = new Map<Motion, THREE.AnimationClip>();
  private readonly actions = new Map<Motion, THREE.AnimationAction>();
  private readonly skin = new Set<THREE.MeshStandardMaterial>();
  private playingAction: THREE.AnimationAction | null = null;
  private saved?: { position: THREE.Vector3; yaw: number; visible: boolean; pickable: unknown };
  private manualHeading = 0;
  private readonly steps:StairPose;
  private flight?:StairFlight;
  private manualSpeed = 0;
  private jumpPhase?:number;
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

    this.steps=new StairPose(this.model);
    this.mixer = new THREE.AnimationMixer(this.model);
    for(const name of ['Run','Jump'] as const){
      const clip=asset.animations.find(a=>a.name===name);
      if(clip)this.clips.set(name,clip);
    }
    for (const name of ACTIONS) {
      const clip = asset.animations.find(clip => clip.name === name);
      if (!clip) throw new Error(`Missing resident animation ${name}`);
      this.clips.set(name, clip);
    }
  }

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
          // Preserve the GLB's MASK cutoff for hair on the single-sample canvas.
          if (object.name === 'Hair') mat.alphaToCoverage = false;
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
      if (name === 'Fall' || name === 'Wave' || name === 'Jump') {
        action.setLoop(THREE.LoopOnce, 1);
        action.clampWhenFinished = true;
      }
      this.actions.set(name, action);
    }
    this.active = true;
    this.reset();
  }

  /** Temporarily lend this single resident to navigation, preserving the patrol. */
  drive(pose: { feet: THREE.Vector3; heading: number; speed: number; visible: boolean; jumpPhase?:number; flight?:StairFlight }): void {
    const m = this.model;
    if (!this.saved) {
      this.saved = { position: m.position.clone(), yaw: m.rotation.y, visible: m.visible, pickable: m.userData.pickable };
      m.userData.pickable = false;
      m.rotation.y = pose.heading;
    }
    m.position.copy(pose.feet);
    m.visible = pose.visible;
    this.flight=pose.flight;
    this.manualHeading = pose.heading;
    this.jumpPhase=pose.jumpPhase;
    this.manualSpeed = pose.speed;
  }

  releaseControl(): void {
    if (!this.saved) return;
    this.steps.restore();
    this.flight=undefined;
    const m = this.model;
    m.position.copy(this.saved.position);
    m.rotation.y = this.saved.yaw;
    m.visible = this.saved.visible;
    if (this.saved.pickable === undefined) delete m.userData.pickable;
    else m.userData.pickable = this.saved.pickable;
    this.playingAction?.setEffectiveTimeScale(1);
    this.saved = undefined;
  }

  update(deltaSeconds: number, state: HouseState): void {
    if (!this.active || !Number.isFinite(deltaSeconds) || deltaSeconds <= 0) return;

    const { currentAction, patrolEnabled } = state.character;
    const day = daylightAt(state.comfort.sunHour);
    const bounce = THREE.MathUtils.lerp(state.smart.livingLightOn ? .15 : .01, .04, day);
    for (const mat of this.skin) mat.emissiveIntensity = bounce;
    if (this.saved && currentAction !== 'Fall') {
      this.steps.restore();
      const flight=this.flight;
      const running=this.manualSpeed>1.75 && this.clips.has('Run');
      const jumping=this.jumpPhase!==undefined && this.clips.has('Jump');
      const walking=flight!==undefined || this.manualSpeed>.05;
      this.play(jumping?'Jump':running?'Run':walking?'Walk':'Idle');
      const action=this.playingAction!;
      if(flight){
        action.setEffectiveTimeScale(0);
        action.time=this.steps.cycle(flight,this.manualSpeed>.05,deltaSeconds)*action.getClip().duration;
      }else if(jumping){
        action.setEffectiveTimeScale(0);
        action.time=this.jumpPhase!*action.getClip().duration;
      }else{
        // Source stride lengths, measured over one walk or three jog cycles.
        const stride=running?4.74:WALK_STRIDE;
        action.setEffectiveTimeScale(this.manualSpeed>.05?
          this.manualSpeed*action.getClip().duration/stride:1);
      }
      this.face(this.manualHeading, deltaSeconds);
      this.mixer.update(deltaSeconds);
      if(flight)this.steps.apply(flight);
      return;
    }
    this.releaseControl();
    this.play(currentAction);
    if(currentAction==='Walk')this.playingAction?.setEffectiveTimeScale(
      WALK_METRES_PER_SECOND*this.playingAction.getClip().duration/WALK_STRIDE);

    if (currentAction === 'Fall') {
      // Keep the resident's natural orientation during a fall instead of spinning feet on the floor.
    } else if (currentAction === 'Walk' && patrolEnabled) {
      this.patrolDistance = (this.patrolDistance + WALK_METRES_PER_SECOND * deltaSeconds) % LAP;
      this.followAisle(deltaSeconds);
    } else if (currentAction === 'Wave') {
      // Greet towards the living-room viewing position.
      this.face(this.greetingHeading(), deltaSeconds);
    }

    this.mixer.update(deltaSeconds);
    // clampWhenFinished pauses the one-shot at its final frame. Only consume
    // the active greeting, leaving a fall or other replacement action intact.
    if (currentAction === 'Wave' && this.playingAction?.paused && state.character.currentAction === 'Wave') {
      state.character.currentAction = 'Idle';
      this.play('Idle');
    }
  }

  private greetingHeading(): number {
    return Math.atan2(this.greetingTarget[0] - this.model.position.x, this.greetingTarget[2] - this.model.position.z);
  }

  reset(): void {
    this.releaseControl();
    this.mixer.stopAllAction();
    this.playingAction = null;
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
    this.releaseControl();
    this.disposed = true;
    this.active = false;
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

  private play(name: Motion): void {
    const next = this.actions.get(name);
    if (!next || next === this.playingAction) return;

    next.reset().setEffectiveTimeScale(1).setEffectiveWeight(1).play();
    const prev=this.playingAction?.getClip();
    if(prev && ((prev.name==='Walk'&&name==='Run')||(prev.name==='Run'&&name==='Walk'))){
      const phase=this.playingAction!.time/prev.duration*(prev.name==='Run'?3:1);
      next.time=phase%1*next.getClip().duration/(name==='Run'?3:1);
    } else if (name === 'Fall' && next.getClip().duration > 3.5) {
      // Skip the 2.55s theatrical Mixamo Dying stagger lead-in and play at natural slip speed.
      next.time = 2.55;
      next.setEffectiveTimeScale(1.45);
    }
    const fade=name==='Jump' ? .086 : prev?.name==='Jump' ? .12 : name==='Fall' ? .26 : FADE_SECONDS;
    this.playingAction?.crossFadeTo(next, fade, false);
    this.playingAction = next;
  }
}
