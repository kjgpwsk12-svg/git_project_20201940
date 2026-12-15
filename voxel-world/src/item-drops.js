/**
 * item-drops.js
 * 역할: 바닥에 떨어진 아이템. 튀어나와 굴러 떨어지고, 빙글빙글 돌며 떠 있다가, 가까이 오면 빨려 와 주워진다.
 * 사용처: main.js
 * 의존: three, config.js, physics.js, inventory.js, item-models.js
 */
import * as THREE from 'three';
import { CONFIG } from './config.js';
import { createBody, moveBody } from './physics.js';
import { createStack } from './inventory.js';
import { createItemMesh, isCubeItem } from './item-models.js';

const DROP_SIZE_BLOCKS = 0.25;
const ICON_SIZE_BLOCKS = 0.4;
const SPIN_SPEED_PER_SEC = 1.6;
const BOB_HEIGHT_BLOCKS = 0.08;
const MAGNET_SPEED_PER_SEC = 9;
const PICKUP_TOUCH_DISTANCE_BLOCKS = 0.6;
const GROUND_FRICTION_PER_SEC = 6;

export class ItemDropSystem {
  /**
   * @param {THREE.Scene} scene
   * @param {import('./world.js').World} world
   * @param {THREE.Material} blockMaterial - 블록 아이템 정육면체용 재질 (아틀라스 텍스처)
   */
  constructor(scene, world, blockMaterial) {
    this.scene = scene;
    this.world = world;
    this.blockMaterial = blockMaterial;
    this.drops = [];
    // 주웠을 때 부를 함수 (소리) — main.js 가 넣는다
    this.onPickup = null;
  }

  /** 아이템 3D 모형(작은 정육면체 또는 두께 있는 아이콘)을 만든다. */
  createModel(itemId) {
    const mesh = createItemMesh(itemId, this.blockMaterial);
    mesh.scale.setScalar(isCubeItem(itemId) ? DROP_SIZE_BLOCKS : ICON_SIZE_BLOCKS);
    return mesh;
  }

  /**
   * 아이템을 떨어뜨린다.
   * @param {{itemId: string, count: number, durability?: number}} stack
   * @param {THREE.Vector3} position - 떨어지는 위치(중심)
   * @param {THREE.Vector3} [velocity] - 처음 속도. 없으면 살짝 무작위로 튄다
   * @param {number} [pickupDelaySec]
   */
  spawn(stack, position, velocity, pickupDelaySec = CONFIG.ITEM_PICKUP_DELAY_SEC) {
    const body = createBody({ width: DROP_SIZE_BLOCKS, height: DROP_SIZE_BLOCKS });
    body.position.set(position.x, position.y - DROP_SIZE_BLOCKS / 2, position.z);
    body.velocity.copy(velocity ?? new THREE.Vector3((Math.random() - 0.5) * 3, 3 + Math.random() * 2, (Math.random() - 0.5) * 3));
    const model = this.createModel(stack.itemId);
    this.scene.add(model);
    this.drops.push({
      stack: createStack(stack.itemId, stack.count, stack.durability, stack.enchantments),
      body,
      model,
      ageSec: 0,
      pickupDelaySec,
      spinOffset: Math.random() * Math.PI * 2,
    });
  }

  /** 아이템 목록을 한 위치에서 사방으로 흩뿌린다. (죽었을 때, 화로를 부쉈을 때) */
  scatter(stacks, position) {
    for (const stack of stacks) {
      this.spawn(stack, position);
    }
  }

  removeDrop(drop) {
    // 모양·재질은 같은 아이템끼리 공유하므로 dispose 하지 않고 장면에서만 뺀다
    this.scene.remove(drop.model);
    this.drops.splice(this.drops.indexOf(drop), 1);
  }

  /**
   * 매 프레임: 떨어지기·돌기, 플레이어가 가까우면 빨려 와서 가방에 들어간다.
   * @param {number} dt
   * @param {THREE.Vector3} playerPosition - 발 위치
   * @param {import('./inventory.js').Inventory|null} inventory - null 이면 줍지 않는다 (크리에이티브·사망)
   */
  update(dt, playerPosition, inventory) {
    const playerCenter = playerPosition.clone();
    playerCenter.y += CONFIG.PLAYER_HEIGHT_BLOCKS / 2;

    for (const drop of [...this.drops]) {
      drop.ageSec += dt;
      if (drop.ageSec > CONFIG.ITEM_DESPAWN_SEC || drop.body.position.y < CONFIG.FALL_LIMIT_BLOCKS) {
        this.removeDrop(drop);
        continue;
      }
      const dropCenter = drop.body.position.clone();
      dropCenter.y += DROP_SIZE_BLOCKS / 2;
      const distance = dropCenter.distanceTo(playerCenter);
      const canPickUp = inventory && drop.ageSec > drop.pickupDelaySec && distance < CONFIG.ITEM_PICKUP_DISTANCE_BLOCKS;

      if (canPickUp) {
        // 자석처럼 플레이어 쪽으로 날아온다 (블록 충돌 무시)
        const pull = playerCenter.clone().sub(dropCenter).normalize().multiplyScalar(MAGNET_SPEED_PER_SEC * dt);
        drop.body.position.add(pull);
        if (distance < PICKUP_TOUCH_DISTANCE_BLOCKS) {
          this.tryPickUp(drop, inventory);
          continue;
        }
      } else if (this.world.isChunkLoaded(drop.body.position.x, drop.body.position.z)) {
        drop.body.velocity.y = Math.max(drop.body.velocity.y - CONFIG.GRAVITY_PER_SEC2 * dt, -CONFIG.MAX_FALL_SPEED_PER_SEC);
        if (drop.body.isOnGround) {
          const friction = Math.exp(-GROUND_FRICTION_PER_SEC * dt);
          drop.body.velocity.x *= friction;
          drop.body.velocity.z *= friction;
        }
        moveBody(drop.body, this.world, dt);
      }

      // 보이는 모습: 바닥 위에 살짝 떠서 위아래로 흔들리며 돈다
      const bob = Math.sin(drop.ageSec * 3 + drop.spinOffset) * BOB_HEIGHT_BLOCKS;
      drop.model.position.set(drop.body.position.x, drop.body.position.y + DROP_SIZE_BLOCKS / 2 + 0.1 + bob, drop.body.position.z);
      drop.model.rotation.y = drop.ageSec * SPIN_SPEED_PER_SEC + drop.spinOffset;
    }
  }

  /** 가방에 넣어 본다. 다 들어가면 사라지고, 일부만 들어가면 남은 개수만 바닥에 남는다. */
  tryPickUp(drop, inventory) {
    const leftover = inventory.addStack(drop.stack);
    if (leftover < drop.stack.count) {
      this.onPickup?.();
    }
    if (leftover === 0) {
      this.removeDrop(drop);
    } else {
      drop.stack.count = leftover;
    }
  }

  // ----- 저장 (바닥에 있는 아이템도 새로고침 후 남게) -----

  toJSON() {
    return this.drops.map((drop) => ({ stack: drop.stack, position: drop.body.position.toArray(), ageSec: drop.ageSec }));
  }

  loadFromJSON(data, isValidStack) {
    for (const saved of Array.isArray(data) ? data : []) {
      if (isValidStack(saved?.stack) && Array.isArray(saved.position) && saved.position.every(Number.isFinite)) {
        const position = new THREE.Vector3().fromArray(saved.position);
        position.y += DROP_SIZE_BLOCKS / 2;
        this.spawn(saved.stack, position, new THREE.Vector3(), 0);
        this.drops[this.drops.length - 1].ageSec = Number(saved.ageSec) || 0;
      }
    }
  }
}
