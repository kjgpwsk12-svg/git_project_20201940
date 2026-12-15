/**
 * fishing.js
 * 역할: 낚시. 낚싯대로 찌를 던지고(우클릭), 물에 뜬 찌가 쑥 잠기면(입질) 다시 우클릭해서 낚는다.
 * 사용처: game.js
 * 의존: three, config.js
 *
 * 규칙 (마인크래프트 Java)
 *   - 찌가 물에 뜨면 5~30초 기다린다. 비가 오면 더 빨리 문다.
 *   - 입질 후 짧은 시간 안에 당겨야 한다. 늦으면 다시 기다린다.
 *   - 잡히는 것: 물고기 85% · 잡동사니 10% · 보물 5%
 */
import * as THREE from 'three';
import { CONFIG } from './config.js';

const BOBBER_GRAVITY_PER_SEC2 = 18;
const RAIN_WAIT_MULTIPLIER = 0.6;   // 비가 오면 기다리는 시간이 줄어든다
const BOB_HEIGHT_BLOCKS = 0.05;
const BITE_DIP_BLOCKS = 0.25;
const JUNK_LOOT = ['stick', 'string', 'bone', 'rotten_flesh', 'bucket'];
const TREASURE_LOOT = [['bow', 1], ['gold_ingot', 2], ['iron_ingot', 3], ['diamond', 1], ['golden_apple', 1]];

/** 무작위 기다리는 시간 */
function rollWaitSec(isRaining) {
  const waitSec = THREE.MathUtils.lerp(CONFIG.FISHING_WAIT_MIN_SEC, CONFIG.FISHING_WAIT_MAX_SEC, Math.random());
  return waitSec * (isRaining ? RAIN_WAIT_MULTIPLIER : 1);
}

/**
 * 낚은 것 고르기 (물고기 85% · 잡동사니 10% · 보물 5%)
 * @returns {{itemId: string, count: number, isTreasure: boolean}}
 */
export function rollFishingLoot() {
  const roll = Math.random();
  if (roll < 0.85) {
    return { itemId: 'raw_fish', count: 1, isTreasure: false };
  }
  if (roll < 0.95) {
    return { itemId: JUNK_LOOT[Math.floor(Math.random() * JUNK_LOOT.length)], count: 1, isTreasure: false };
  }
  const [itemId, count] = TREASURE_LOOT[Math.floor(Math.random() * TREASURE_LOOT.length)];
  return { itemId, count, isTreasure: true };
}

export class FishingSystem {
  /**
   * @param {THREE.Scene} scene
   * @param {import('./world.js').World} world
   * @param {{onBite: (position: THREE.Vector3) => void, onLand: (position: THREE.Vector3) => void}} callbacks
   */
  constructor(scene, world, callbacks) {
    this.scene = scene;
    this.world = world;
    this.callbacks = callbacks;
    this.bobber = null;
    // 낚싯줄 (손끝 → 찌)
    this.line = new THREE.Line(
      new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3()]),
      new THREE.LineBasicMaterial({ color: 0x222222 }),
    );
    this.line.visible = false;
    this.line.frustumCulled = false;
    scene.add(this.line);
  }

  get isCast() {
    return this.bobber !== null;
  }

  /** 찌를 던진다. */
  cast(origin, direction) {
    this.removeBobber();
    const mesh = new THREE.Group();
    const top = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.1, 0.14), new THREE.MeshLambertMaterial({ color: 0xd8342c }));
    top.position.y = 0.05;
    const bottom = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.08, 0.14), new THREE.MeshLambertMaterial({ color: 0xf0f0f0 }));
    bottom.position.y = -0.04;
    mesh.add(top, bottom);
    mesh.position.copy(origin);
    this.scene.add(mesh);
    const velocity = direction.clone().multiplyScalar(CONFIG.FISHING_CAST_SPEED_PER_SEC);
    velocity.y += 3;
    this.bobber = { mesh, position: origin.clone(), velocity, state: 'flying', waitSec: 0, biteSec: 0, floatY: 0, age: 0 };
    this.line.visible = true;
  }

  /**
   * 줄을 감는다.
   * @returns {{itemId: string, count: number, isTreasure: boolean}|null} 입질 중이면 낚은 것, 아니면 null
   */
  reel() {
    const caught = this.bobber?.state === 'biting' ? rollFishingLoot() : null;
    const position = this.bobber?.position.clone() ?? null;
    this.removeBobber();
    return caught ? { ...caught, position } : null;
  }

  removeBobber() {
    if (!this.bobber) {
      return;
    }
    this.scene.remove(this.bobber.mesh);
    this.bobber.mesh.traverse((part) => {
      part.geometry?.dispose();
      part.material?.dispose();
    });
    this.bobber = null;
    this.line.visible = false;
  }

  /**
   * 매 프레임
   * @param {number} dt
   * @param {THREE.Vector3} rodTip - 낚싯대 끝 (줄이 시작되는 곳)
   * @param {boolean} isRaining
   */
  update(dt, rodTip, isRaining) {
    const bobber = this.bobber;
    if (!bobber) {
      return;
    }
    bobber.age += dt;
    if (bobber.position.distanceTo(rodTip) > CONFIG.FISHING_MAX_LINE_BLOCKS) {
      this.removeBobber();
      return;
    }
    if (bobber.state === 'flying') {
      this.updateFlying(bobber, dt, isRaining);
    } else if (bobber.state !== 'stuck') {
      this.updateFloating(bobber, dt, isRaining);
    }
    bobber.mesh.position.copy(bobber.position);
    this.line.geometry.setFromPoints([rodTip, bobber.position]);
  }

  /** 날아가는 찌: 물에 닿으면 뜨고, 땅에 닿으면 멈춘다. */
  updateFlying(bobber, dt, isRaining) {
    bobber.velocity.y -= BOBBER_GRAVITY_PER_SEC2 * dt;
    const next = bobber.position.clone().addScaledVector(bobber.velocity, dt);
    if (this.world.getLiquid(next.x, next.y, next.z) === 'water') {
      bobber.state = 'waiting';
      bobber.floatY = Math.floor(next.y) + 0.9;
      // 수면까지 물이 이어지면 맨 위 물 칸 위에 뜬다
      while (this.world.getLiquid(next.x, bobber.floatY + 0.2, next.z) === 'water') {
        bobber.floatY += 1;
      }
      bobber.position.set(next.x, bobber.floatY, next.z);
      bobber.waitSec = rollWaitSec(isRaining);
      this.callbacks.onLand?.(bobber.position);
      return;
    }
    if (this.world.isSolid(Math.floor(next.x), Math.floor(next.y), Math.floor(next.z))) {
      bobber.state = 'stuck';
      return;
    }
    bobber.position.copy(next);
  }

  /** 물에 뜬 찌: 출렁이며 기다리다가 입질하면 쑥 잠긴다. 놓치면 다시 기다린다. */
  updateFloating(bobber, dt, isRaining) {
    const bob = Math.sin(bobber.age * 3) * BOB_HEIGHT_BLOCKS;
    if (bobber.state === 'waiting') {
      bobber.waitSec -= dt;
      bobber.position.y = bobber.floatY + bob;
      if (bobber.waitSec <= 0) {
        bobber.state = 'biting';
        bobber.biteSec = CONFIG.FISHING_BITE_WINDOW_SEC;
        this.callbacks.onBite?.(bobber.position);
      }
      return;
    }
    bobber.biteSec -= dt;
    bobber.position.y = bobber.floatY - BITE_DIP_BLOCKS;
    if (bobber.biteSec <= 0) {
      bobber.state = 'waiting';
      bobber.waitSec = rollWaitSec(isRaining);
    }
  }
}
