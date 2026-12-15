/**
 * projectiles.js
 * 역할: 날아가는 화살. 중력으로 휘어 날아가 블록에 박히거나, 몹·플레이어에 맞으면 피해를 준다.
 *       불덩이(불꽃 정령)도 같이 다룬다: 중력 없이 곧게 날아가고, 맞으면 불이 붙으며, 블록에 닿으면 사라진다.
 * 사용처: game.js (플레이어 활, 스켈레톤 활)
 * 의존: three, config.js
 *
 * 규칙 (마인크래프트와 비슷하게)
 *   - 플레이어가 쏜 화살은 몹에, 스켈레톤이 쏜 화살은 플레이어에 맞는다.
 *   - 블록에 박힌 플레이어 화살은 가까이 가면 다시 주울 수 있다. (크리에이티브로 쏜 화살은 못 줍는다)
 *   - 박힌 화살은 1분 뒤 사라진다.
 */
import * as THREE from 'three';
import { CONFIG } from './config.js';

// 한 번에 움직이는 최대 거리 (빠른 화살이 얇은 블록·몹을 뚫고 지나가지 않게 나눠 움직인다)
const MAX_STEP_BLOCKS = 0.25;
const FLYING_DESPAWN_SEC = 10;
const PLAYER_HIT_HALF_WIDTH = CONFIG.PLAYER_WIDTH_BLOCKS / 2 + 0.1;
const forward = new THREE.Vector3(0, 0, 1);

/** 화살 모양: 나무 몸통 + 회색 촉 + 흰 깃 (몸통이 +z 방향) */
function createArrowMesh() {
  const group = new THREE.Group();
  const shaft = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.04, 0.6), new THREE.MeshLambertMaterial({ color: 0x8a6538 }));
  const head = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.08, 0.1), new THREE.MeshLambertMaterial({ color: 0x5a5a5a }));
  head.position.z = 0.32;
  const fletching = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.02, 0.14), new THREE.MeshLambertMaterial({ color: 0xf0f0f0 }));
  fletching.position.z = -0.26;
  group.add(shaft, head, fletching);
  return group;
}

/** 불덩이 모양: 빛나는 주황 정육면체 두 겹 */
function createFireballMesh() {
  const group = new THREE.Group();
  group.add(new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.32, 0.32), new THREE.MeshBasicMaterial({ color: 0xffb030 })));
  group.add(new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.2, 0.2), new THREE.MeshBasicMaterial({ color: 0xfff0a0 })));
  return group;
}

export class ArrowSystem {
  /**
   * @param {THREE.Scene} scene
   * @param {import('./world.js').World} world
   * @param {{onHitMob: Function, onHitPlayer: Function, onPickup: Function, onStick: Function}} callbacks
   */
  constructor(scene, world, callbacks) {
    this.scene = scene;
    this.world = world;
    this.callbacks = callbacks;
    this.arrows = [];
  }

  /**
   * 화살을 쏜다.
   * @param {THREE.Vector3} position - 출발점
   * @param {THREE.Vector3} velocity - 속도 (블록/초)
   * @param {{fromPlayer: boolean, damage: number, canPickup: boolean}} options
   */
  shoot(position, velocity, { fromPlayer, damage, canPickup, isFireball = false }) {
    const mesh = isFireball ? createFireballMesh() : createArrowMesh();
    mesh.position.copy(position);
    this.scene.add(mesh);
    this.arrows.push({ mesh, position: position.clone(), velocity: velocity.clone(), fromPlayer, damage, canPickup, isFireball, isStuck: false, age: 0 });
  }

  /**
   * 매 프레임: 날아가기·충돌·줍기·사라지기
   * @param {number} dt
   * @param {import('./player.js').Player} player
   * @param {import('./mobs.js').MobManager} mobs
   */
  update(dt, player, mobs) {
    for (const arrow of [...this.arrows]) {
      arrow.age += dt;
      if (arrow.isStuck) {
        this.updateStuckArrow(arrow, player);
      } else {
        this.updateFlyingArrow(arrow, dt, player, mobs);
      }
    }
  }

  /** 날아가는 화살: 작은 걸음으로 나눠 움직이며 블록·몹·플레이어에 닿는지 확인한다. */
  updateFlyingArrow(arrow, dt, player, mobs) {
    if (arrow.age > FLYING_DESPAWN_SEC) {
      this.removeArrow(arrow);
      return;
    }
    if (!arrow.isFireball) {
      arrow.velocity.y -= CONFIG.ARROW_GRAVITY_PER_SEC2 * dt;
    } else {
      arrow.mesh.rotation.x += dt * 6;
      arrow.mesh.rotation.y += dt * 4;
    }
    const travel = arrow.velocity.length() * dt;
    const stepCount = Math.max(1, Math.ceil(travel / MAX_STEP_BLOCKS));
    const stepVector = arrow.velocity.clone().multiplyScalar(dt / stepCount);
    for (let step = 0; step < stepCount; step++) {
      const nextPosition = arrow.position.clone().add(stepVector);
      if (this.world.isSolid(Math.floor(nextPosition.x), Math.floor(nextPosition.y), Math.floor(nextPosition.z))) {
        if (arrow.isFireball) {
          this.callbacks.onFireballBurst?.(arrow.position.clone());
          this.removeArrow(arrow);
        } else {
          this.stickArrow(arrow);
        }
        return;
      }
      if (this.checkHit(arrow, nextPosition, stepVector, player, mobs)) {
        return;
      }
      arrow.position.copy(nextPosition);
    }
    arrow.mesh.position.copy(arrow.position);
    // 날아가는 방향을 바라보게 돌린다 (불덩이는 빙글빙글 돈다)
    if (!arrow.isFireball) {
      arrow.mesh.quaternion.setFromUnitVectors(forward, arrow.velocity.clone().normalize());
    }
  }

  /** 이번 걸음에 맞은 대상이 있으면 피해를 주고 화살을 없앤다. @returns {boolean} 맞았는지 */
  checkHit(arrow, nextPosition, stepVector, player, mobs) {
    if (arrow.fromPlayer) {
      const ray = new THREE.Ray(arrow.position.clone(), stepVector.clone().normalize());
      const mobHit = mobs.findHitByRay(ray, stepVector.length() + 0.05);
      if (mobHit) {
        this.callbacks.onHitMob(mobHit.mob, arrow.damage, arrow.position.clone().sub(stepVector.clone().multiplyScalar(4)));
        this.removeArrow(arrow);
        return true;
      }
      return false;
    }
    const playerPosition = player.position;
    const isInsidePlayer =
      Math.abs(nextPosition.x - playerPosition.x) < PLAYER_HIT_HALF_WIDTH &&
      Math.abs(nextPosition.z - playerPosition.z) < PLAYER_HIT_HALF_WIDTH &&
      nextPosition.y > playerPosition.y && nextPosition.y < playerPosition.y + CONFIG.PLAYER_HEIGHT_BLOCKS;
    if (isInsidePlayer && !player.isDead) {
      // 넉백 방향: 화살이 온 쪽
      this.callbacks.onHitPlayer(arrow.damage, arrow.position.clone().sub(stepVector.clone().multiplyScalar(4)), { isFireball: arrow.isFireball });
      this.removeArrow(arrow);
      return true;
    }
    return false;
  }

  stickArrow(arrow) {
    arrow.isStuck = true;
    arrow.age = 0;
    arrow.mesh.position.copy(arrow.position);
    this.callbacks.onStick?.(arrow.position);
    if (!arrow.fromPlayer || !arrow.canPickup) {
      // 스켈레톤 화살·크리에이티브 화살은 잠시 박혀 있다가 사라진다
      arrow.age = CONFIG.ARROW_STUCK_DESPAWN_SEC - 3;
    }
  }

  /** 박힌 화살: 가까이 오면 줍고, 시간이 지나면 사라진다. 박힌 블록을 부수면 떨어진다. */
  updateStuckArrow(arrow, player) {
    const isBlockGone = !this.world.isSolid(
      Math.floor(arrow.position.x + arrow.velocity.x * 0.01),
      Math.floor(arrow.position.y + arrow.velocity.y * 0.01),
      Math.floor(arrow.position.z + arrow.velocity.z * 0.01),
    );
    if (arrow.age > CONFIG.ARROW_STUCK_DESPAWN_SEC || isBlockGone) {
      this.removeArrow(arrow);
      return;
    }
    const center = player.position.clone();
    center.y += 0.9;
    const isClose = center.distanceTo(arrow.position) < CONFIG.ARROW_PICKUP_DISTANCE_BLOCKS + 0.6;
    if (arrow.canPickup && arrow.fromPlayer && isClose && this.callbacks.onPickup()) {
      this.removeArrow(arrow);
    }
  }

  removeArrow(arrow) {
    this.scene.remove(arrow.mesh);
    arrow.mesh.traverse((part) => {
      part.geometry?.dispose();
      part.material?.dispose();
    });
    this.arrows.splice(this.arrows.indexOf(arrow), 1);
  }

  /** 모두 지운다. (다시 시작할 때) */
  clear() {
    for (const arrow of [...this.arrows]) {
      this.removeArrow(arrow);
    }
  }
}
