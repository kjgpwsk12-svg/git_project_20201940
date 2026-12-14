/**
 * mobs.js
 * 역할: 좀비(적대)와 동물(멧돼지·닭)의 생성·AI·피격·처치·드롭, 블록 몸 모델과 걷기 애니메이션.
 * 사용처: main.js
 * 의존: three, config.js, physics.js
 *
 * 규칙 (마인크래프트 기준)
 *   - 좀비: 체력 20, 밤에만 등장, 낮에 하늘이 보이는 곳에 있으면 불탄다. 공격 간격 1초. 피해량은 난이도별.
 *   - 멧돼지 체력 10(생고기 1~3), 닭 체력 4(생닭 1). 맞으면 몇 초간 도망친다.
 *   - 맞은 몹은 0.5초 동안 다시 맞지 않는다.
 *   모델은 이 게임만의 디자인이다.
 */
import * as THREE from 'three';
import { CONFIG, BLOCK } from './config.js';
import { createBody, moveBody, approachHorizontalVelocity, isBodyOverlappingCell } from './physics.js';

const HURT_COOLDOWN_SEC = 0.5;
const HIT_FLASH_SEC = 0.2;
const STUN_SEC = 0.35;
const SKY_CHECK_INTERVAL_SEC = 0.5;
const GROAN_HEARING_DISTANCE_BLOCKS = 16;

// ===== 1. 모델 만들기 =====

/**
 * 상자 부위 목록으로 모델을 만든다.
 * part: { size: [w,h,d], position: [x,y,z], color, swing?: 'leftLeg'|'rightLeg'|..., pivotY?, rotationX?, isGlowing? }
 * swing 부위는 위쪽 끝(관절)을 축으로 흔들리도록 그룹 안에 넣는다.
 */
function buildModel(parts) {
  const model = new THREE.Group();
  const materials = [];
  const limbs = {};
  for (const part of parts) {
    const material = part.isGlowing
      ? new THREE.MeshBasicMaterial({ color: part.color })
      : new THREE.MeshLambertMaterial({ color: part.color });
    materials.push(material);
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(...part.size), material);
    if (part.swing) {
      const joint = new THREE.Group();
      joint.position.set(part.position[0], part.position[1] + part.size[1] / 2, part.position[2]);
      mesh.position.y = -part.size[1] / 2;
      joint.add(mesh);
      joint.rotation.x = part.rotationX ?? 0;
      joint.userData.restRotationX = joint.rotation.x;
      limbs[part.swing] = joint;
      model.add(joint);
    } else {
      mesh.position.set(...part.position);
      model.add(mesh);
    }
  }
  return { model, materials, limbs };
}

const ZOMBIE_PARTS = [
  { size: [0.5, 0.7, 0.28], position: [0, 1.05, 0], color: 0x7a3b3b },
  { size: [0.5, 0.5, 0.5], position: [0, 1.65, 0], color: 0x8aa07a },
  { size: [0.1, 0.06, 0.02], position: [-0.12, 1.7, 0.26], color: 0xff4433, isGlowing: true },
  { size: [0.1, 0.06, 0.02], position: [0.12, 1.7, 0.26], color: 0xff4433, isGlowing: true },
  { size: [0.2, 0.7, 0.2], position: [-0.12, 0.35, 0], color: 0x3e342c, swing: 'leftLeg' },
  { size: [0.2, 0.7, 0.2], position: [0.12, 0.35, 0], color: 0x3e342c, swing: 'rightLeg' },
  // 팔을 앞으로 뻗은 자세 (아래로 향한 팔을 -90도 회전 → 앞쪽 +z)
  { size: [0.2, 0.7, 0.2], position: [-0.35, 1.0, 0], color: 0x8aa07a, swing: 'leftArm', rotationX: -Math.PI / 2 },
  { size: [0.2, 0.7, 0.2], position: [0.35, 1.0, 0], color: 0x8aa07a, swing: 'rightArm', rotationX: -Math.PI / 2 },
];

const BOAR_PARTS = [
  { size: [0.8, 0.6, 1.2], position: [0, 0.7, 0], color: 0x6b4a32 },
  { size: [0.3, 0.12, 1.0], position: [0, 1.04, -0.05], color: 0x3f2a1a },          // 등의 갈기
  { size: [0.56, 0.5, 0.45], position: [0, 0.78, 0.78], color: 0x5e4029 },          // 머리
  { size: [0.28, 0.2, 0.12], position: [0, 0.68, 1.04], color: 0x9a6a5a },          // 코
  { size: [0.05, 0.16, 0.05], position: [-0.16, 0.66, 1.06], color: 0xf0ead8 },     // 엄니
  { size: [0.05, 0.16, 0.05], position: [0.16, 0.66, 1.06], color: 0xf0ead8 },
  { size: [0.07, 0.07, 0.02], position: [-0.16, 0.9, 1.01], color: 0x111111 },      // 눈
  { size: [0.07, 0.07, 0.02], position: [0.16, 0.9, 1.01], color: 0x111111 },
  { size: [0.2, 0.4, 0.2], position: [-0.25, 0.2, 0.4], color: 0x4a3220, swing: 'leftArm' },
  { size: [0.2, 0.4, 0.2], position: [0.25, 0.2, 0.4], color: 0x4a3220, swing: 'rightArm' },
  { size: [0.2, 0.4, 0.2], position: [-0.25, 0.2, -0.4], color: 0x4a3220, swing: 'leftLeg' },
  { size: [0.2, 0.4, 0.2], position: [0.25, 0.2, -0.4], color: 0x4a3220, swing: 'rightLeg' },
];

const CHICKEN_PARTS = [
  { size: [0.38, 0.36, 0.5], position: [0, 0.48, 0], color: 0xf4f1ea },
  { size: [0.24, 0.32, 0.2], position: [0, 0.78, 0.24], color: 0xf4f1ea },          // 머리
  { size: [0.12, 0.07, 0.12], position: [0, 0.8, 0.4], color: 0xe8a33a },          // 부리
  { size: [0.08, 0.1, 0.04], position: [0, 0.71, 0.36], color: 0xd8342c },         // 볏(턱 아래)
  { size: [0.05, 0.05, 0.02], position: [-0.09, 0.86, 0.345], color: 0x111111 },
  { size: [0.05, 0.05, 0.02], position: [0.09, 0.86, 0.345], color: 0x111111 },
  { size: [0.05, 0.3, 0.3], position: [-0.21, 0.5, 0], color: 0xe6e1d6 },          // 날개
  { size: [0.05, 0.3, 0.3], position: [0.21, 0.5, 0], color: 0xe6e1d6 },
  { size: [0.05, 0.3, 0.05], position: [-0.08, 0.15, 0], color: 0xe8a33a, swing: 'leftLeg' },
  { size: [0.05, 0.3, 0.05], position: [0.08, 0.15, 0], color: 0xe8a33a, swing: 'rightLeg' },
];

/** 마을 주민 모델: 직업마다 옷·모자가 다르다. (팔은 옆에 내리고, 긴 작업복) */
function createVillagerParts(profession) {
  const isSmith = profession === 'smith';
  const clothes = isSmith ? 0x4a4a4f : 0x8a6a42;
  const parts = [
    { size: [0.5, 0.85, 0.3], position: [0, 1.0, 0], color: clothes },                       // 작업복 몸통
    { size: [0.46, 0.46, 0.46], position: [0, 1.66, 0], color: 0xd9a77c },                    // 머리
    { size: [0.07, 0.07, 0.02], position: [-0.1, 1.68, 0.24], color: 0x2b2b2b },
    { size: [0.07, 0.07, 0.02], position: [0.1, 1.68, 0.24], color: 0x2b2b2b },
    { size: [0.18, 0.06, 0.02], position: [0, 1.56, 0.24], color: 0x8a5a44 },                 // 입
    { size: [0.2, 0.62, 0.2], position: [-0.12, 0.31, 0], color: 0x3e342c, swing: 'leftLeg' },
    { size: [0.2, 0.62, 0.2], position: [0.12, 0.31, 0], color: 0x3e342c, swing: 'rightLeg' },
    { size: [0.16, 0.7, 0.16], position: [-0.34, 1.05, 0], color: clothes, swing: 'leftArm' },
    { size: [0.16, 0.7, 0.16], position: [0.34, 1.05, 0], color: clothes, swing: 'rightArm' },
  ];
  if (isSmith) {
    parts.push({ size: [0.52, 0.65, 0.04], position: [0, 0.95, 0.17], color: 0x5a3d22 });   // 가죽 앞치마
    parts.push({ size: [0.5, 0.1, 0.5], position: [0, 1.86, 0], color: 0x2e2e33 });          // 두건
  } else {
    parts.push({ size: [0.72, 0.05, 0.72], position: [0, 1.88, 0], color: 0xd8b84a });       // 밀짚모자 챙
    parts.push({ size: [0.46, 0.14, 0.46], position: [0, 1.96, 0], color: 0xc8a83a });       // 모자 윗부분
  }
  return parts;
}

// 주민 직업: 우클릭하면 이 교환을 해 준다 (이 게임만의 물물교환)
export const VILLAGER_TRADES = {
  farmer: { label: '농부', give: { itemId: 'wheat', count: 5 }, get: { itemId: 'bread', count: 2 } },
  smith: { label: '대장장이', give: { itemId: 'coal', count: 6 }, get: { itemId: 'iron_ingot', count: 1 } },
};
const VILLAGER_HOME_RADIUS_BLOCKS = 12;
const VILLAGER_SPAWN_DISTANCE_BLOCKS = 56;

// ===== 2. 몹 종류 =====

const randomInt = (min, max) => min + Math.floor(Math.random() * (max - min + 1));

export const MOB_TYPES = {
  zombie: {
    label: '좀비', isHostile: true, maxHealth: CONFIG.ZOMBIE_MAX_HEALTH, width: 0.6, height: 1.9,
    walkSpeed: CONFIG.ZOMBIE_SPEED_PER_SEC, panicSpeed: CONFIG.ZOMBIE_SPEED_PER_SEC, parts: ZOMBIE_PARTS,
    particleColor: 0x8aa07a, getDrops: () => [{ itemId: 'rotten_flesh', count: randomInt(0, 2) }],
  },
  boar: {
    label: '멧돼지', isHostile: false, maxHealth: 10, width: 0.8, height: 1.0,
    walkSpeed: 1.2, panicSpeed: 3.2, parts: BOAR_PARTS,
    particleColor: 0x6b4a32, getDrops: () => [{ itemId: 'raw_pork', count: randomInt(1, 3) }],
  },
  chicken: {
    label: '닭', isHostile: false, maxHealth: 4, width: 0.4, height: 0.75,
    walkSpeed: 1.0, panicSpeed: 2.8, parts: CHICKEN_PARTS,
    particleColor: 0xf4f1ea, getDrops: () => [{ itemId: 'raw_chicken', count: 1 }],
  },
  villager: {
    label: '주민', isHostile: false, isVillager: true, maxHealth: 20, width: 0.6, height: 1.95,
    walkSpeed: 0.9, panicSpeed: 2.6, parts: null,
    particleColor: 0x8a6a42, getDrops: () => [],
  },
};

// ===== 3. 몹 관리 =====

export class MobManager {
  /**
   * @param {THREE.Scene} scene
   * @param {import('./world.js').World} world
   * @param {{onMobKilled: Function, onGroan: Function, onBurn: Function}} callbacks
   */
  constructor(scene, world, callbacks) {
    this.scene = scene;
    this.world = world;
    this.callbacks = callbacks;
    this.mobs = [];
    this.zombieRespawnTimers = [];
  }

  get zombies() {
    return this.mobs.filter((mob) => mob.type.isHostile);
  }

  /** 모든 몹을 지운다. */
  reset() {
    for (const mob of [...this.mobs]) {
      this.removeMob(mob);
    }
    this.zombieRespawnTimers = [];
  }

  /** 적대 몹만 지운다. (평화로움으로 바꿨을 때) */
  removeHostiles() {
    for (const mob of this.zombies) {
      this.removeMob(mob);
    }
  }

  /**
   * 플레이어 주변 링 모양 범위에 몹을 놓아 본다.
   * @returns {boolean} 성공 여부
   */
  trySpawn(typeId, playerPosition, minDistance, maxDistance) {
    const angle = Math.random() * Math.PI * 2;
    const distance = THREE.MathUtils.lerp(minDistance, maxDistance, Math.random());
    const spawnX = Math.floor(playerPosition.x + Math.cos(angle) * distance) + 0.5;
    const spawnZ = Math.floor(playerPosition.z + Math.sin(angle) * distance) + 0.5;
    const surfaceHeight = this.world.getSurfaceHeight(spawnX, spawnZ);
    if (surfaceHeight === null) {
      return false;
    }
    // 동물은 잔디 위에만 생긴다
    const groundBlock = this.world.getBlock(Math.floor(spawnX), surfaceHeight - 1, Math.floor(spawnZ));
    if (!MOB_TYPES[typeId].isHostile && groundBlock !== BLOCK.GRASS) {
      return false;
    }
    this.spawnMob(typeId, new THREE.Vector3(spawnX, surfaceHeight, spawnZ));
    return true;
  }

  /**
   * @param {string} typeId
   * @param {THREE.Vector3} position
   * @param {{villageId?: string, home?: {x: number, z: number}, profession?: string}} [villagerInfo] - 주민만
   */
  spawnMob(typeId, position, villagerInfo = {}) {
    const type = MOB_TYPES[typeId];
    const parts = type.isVillager ? createVillagerParts(villagerInfo.profession) : type.parts;
    const { model, materials, limbs } = buildModel(parts);
    const body = createBody({ width: type.width, height: type.height });
    body.position.copy(position);
    model.position.copy(position);
    model.rotation.y = Math.random() * Math.PI * 2;
    this.scene.add(model);
    this.mobs.push({
      typeId, type, body, model, materials, limbs,
      health: type.maxHealth,
      walkPhase: Math.random() * Math.PI * 2,
      hurtCooldown: 0, hitFlashTimer: 0, stunTimer: 0, attackCooldown: 0,
      panicTimer: 0, panicFrom: null,
      wanderTimer: 0, wanderDirection: null,
      groanTimer: 4 + Math.random() * 6,
      skyCheckTimer: 0, isUnderSky: false, burnTimer: 0,
      ...villagerInfo,
    });
  }

  removeMob(mob) {
    this.scene.remove(mob.model);
    mob.model.traverse((part) => part.geometry?.dispose());
    for (const material of mob.materials) {
      material.dispose();
    }
    this.mobs.splice(this.mobs.indexOf(mob), 1);
  }

  /**
   * 매 프레임: 등장·정리, AI, 공격, 애니메이션.
   * @param {number} dt
   * @param {import('./player.js').Player} player
   * @param {{difficulty: object, isNight: boolean, isDaylight: boolean}} environment
   */
  update(dt, player, environment) {
    this.updateSpawning(dt, player.position, environment);
    for (const mob of [...this.mobs]) {
      const offsetX = player.position.x - mob.body.position.x;
      const offsetZ = player.position.z - mob.body.position.z;
      const distance = Math.hypot(offsetX, offsetZ);
      if (distance > CONFIG.ZOMBIE_DESPAWN_DISTANCE_BLOCKS || mob.body.position.y < CONFIG.FALL_LIMIT_BLOCKS) {
        this.removeMob(mob);
        continue;
      }
      if (!this.world.isChunkLoaded(mob.body.position.x, mob.body.position.z)) {
        continue;
      }
      this.updateTimers(mob, dt);
      const desired = mob.type.isHostile
        ? this.getChaseVelocity(mob, offsetX, offsetZ, distance, player)
        : this.getWanderVelocity(mob, dt);
      this.moveMob(mob, dt, desired);
      if (mob.type.isHostile) {
        this.updateZombieAttack(mob, player, distance, environment.difficulty);
        this.updateSunBurn(mob, dt, environment.isDaylight);
      }
      this.updateAppearance(mob, dt, distance);
      if (mob.health <= 0) {
        this.killMob(mob);
      }
    }
  }

  /** 좀비(밤에만, 난이도별 수)와 동물(항상) 수를 채운다. 한 프레임에 한 번만 시도한다. */
  updateSpawning(dt, playerPosition, environment) {
    this.zombieRespawnTimers = this.zombieRespawnTimers.map((timer) => timer - dt).filter((timer) => timer > 0);
    const zombieTarget = environment.isNight ? environment.difficulty.zombieCount : 0;
    const zombieShortage = zombieTarget - this.zombies.length - this.zombieRespawnTimers.length;
    if (zombieShortage > 0) {
      this.trySpawn('zombie', playerPosition, CONFIG.ZOMBIE_SPAWN_MIN_DISTANCE_BLOCKS, CONFIG.ZOMBIE_SPAWN_MAX_DISTANCE_BLOCKS);
      return;
    }
    if (this.trySpawnVillager(playerPosition)) {
      return;
    }
    const animalCount = this.mobs.filter((mob) => !mob.type.isHostile && !mob.type.isVillager).length;
    if (animalCount < CONFIG.ANIMAL_COUNT) {
      const typeId = Math.random() < 0.5 ? 'boar' : 'chicken';
      this.trySpawn(typeId, playerPosition, CONFIG.ANIMAL_SPAWN_MIN_DISTANCE_BLOCKS, CONFIG.ANIMAL_SPAWN_MAX_DISTANCE_BLOCKS);
    }
  }

  /** 가까운 마을에 주민이 모자라면 광장에 한 명 등장시킨다. (집 1채 = 주민 1명, 농부·대장장이 번갈아) */
  trySpawnVillager(playerPosition) {
    const villages = this.world.villagePlanner.getVillagesNear(playerPosition.x, playerPosition.z, VILLAGER_SPAWN_DISTANCE_BLOCKS);
    for (const village of villages) {
      const residentCount = this.mobs.filter((mob) => mob.villageId === village.id).length;
      if (residentCount >= village.villagerCount) {
        continue;
      }
      const spawnX = village.centerX + (Math.random() * 6 - 3);
      const spawnZ = village.centerZ + (Math.random() * 6 - 3);
      const surfaceHeight = this.world.getSurfaceHeight(spawnX, spawnZ);
      if (surfaceHeight === null) {
        continue;
      }
      this.spawnMob('villager', new THREE.Vector3(spawnX, surfaceHeight, spawnZ), {
        villageId: village.id,
        home: { x: village.centerX, z: village.centerZ },
        profession: residentCount % 2 === 0 ? 'farmer' : 'smith',
      });
      return true;
    }
    return false;
  }

  updateTimers(mob, dt) {
    mob.hurtCooldown = Math.max(0, mob.hurtCooldown - dt);
    mob.hitFlashTimer = Math.max(0, mob.hitFlashTimer - dt);
    mob.stunTimer = Math.max(0, mob.stunTimer - dt);
    mob.attackCooldown = Math.max(0, mob.attackCooldown - dt);
    mob.panicTimer = Math.max(0, mob.panicTimer - dt);
  }

  /** 좀비: 플레이어를 향해 걷는다. 크리에이티브 플레이어는 쫓지 않는다. */
  getChaseVelocity(mob, offsetX, offsetZ, distance, player) {
    const isClose = distance < CONFIG.ZOMBIE_HIT_DISTANCE_BLOCKS * 0.8;
    if (player.isCreative || isClose || distance === 0) {
      return { x: 0, z: 0 };
    }
    return {
      x: (offsetX / distance) * mob.type.walkSpeed,
      z: (offsetZ / distance) * mob.type.walkSpeed,
    };
  }

  /** 동물: 맞았으면 도망치고, 아니면 가끔 아무 방향으로 걷다 멈춘다. */
  getWanderVelocity(mob, dt) {
    if (mob.panicTimer > 0 && mob.panicFrom) {
      const awayX = mob.body.position.x - mob.panicFrom.x;
      const awayZ = mob.body.position.z - mob.panicFrom.z;
      const length = Math.hypot(awayX, awayZ) || 1;
      return { x: (awayX / length) * mob.type.panicSpeed, z: (awayZ / length) * mob.type.panicSpeed };
    }
    // 주민은 마을에서 너무 멀어지면 광장 쪽으로 돌아간다
    if (mob.home) {
      const homeX = mob.home.x - mob.body.position.x;
      const homeZ = mob.home.z - mob.body.position.z;
      const homeDistance = Math.hypot(homeX, homeZ);
      if (homeDistance > VILLAGER_HOME_RADIUS_BLOCKS) {
        return { x: (homeX / homeDistance) * mob.type.walkSpeed, z: (homeZ / homeDistance) * mob.type.walkSpeed };
      }
    }
    mob.wanderTimer -= dt;
    if (mob.wanderTimer <= 0) {
      // 60% 확률로 1~3초 걷고, 아니면 2~6초 쉰다
      const isWalking = Math.random() < 0.6;
      const angle = Math.random() * Math.PI * 2;
      mob.wanderDirection = isWalking ? { x: Math.cos(angle), z: Math.sin(angle) } : null;
      mob.wanderTimer = isWalking ? 1 + Math.random() * 2 : 2 + Math.random() * 4;
    }
    if (!mob.wanderDirection) {
      return { x: 0, z: 0 };
    }
    return { x: mob.wanderDirection.x * mob.type.walkSpeed, z: mob.wanderDirection.z * mob.type.walkSpeed };
  }

  /** 원하는 속도로 걷고, 막히면 점프하고, 걷는 방향을 바라본다. */
  moveMob(mob, dt, desired) {
    const { body } = mob;
    if (mob.stunTimer === 0) {
      approachHorizontalVelocity(body.velocity, desired.x, desired.z, CONFIG.GROUND_ACCEL_PER_SEC, dt);
      if (Math.hypot(desired.x, desired.z) > 0.1) {
        mob.model.rotation.y = Math.atan2(desired.x, desired.z);
      }
    }
    if (body.hasHitWall && body.isOnGround) {
      body.velocity.y = CONFIG.JUMP_SPEED_PER_SEC;
    }
    body.velocity.y = Math.max(body.velocity.y - CONFIG.GRAVITY_PER_SEC2 * dt, -CONFIG.MAX_FALL_SPEED_PER_SEC);
    moveBody(body, this.world, dt);
    mob.model.position.copy(body.position);
  }

  /** 좀비가 닿으면 1초 간격으로 공격한다. */
  updateZombieAttack(mob, player, distance, difficulty) {
    const heightGap = Math.abs(player.position.y - mob.body.position.y);
    const isTouching = distance < CONFIG.ZOMBIE_HIT_DISTANCE_BLOCKS && heightGap < 1.5;
    if (isTouching && mob.attackCooldown === 0 && difficulty.zombieDamage > 0) {
      mob.attackCooldown = CONFIG.ZOMBIE_ATTACK_COOLDOWN_SEC;
      player.takeDamage(difficulty.zombieDamage, mob.body.position);
    }
  }

  /** 낮에 머리 위로 하늘이 보이면 1초에 1씩 불탄다. (하늘 확인은 0.5초마다) */
  updateSunBurn(mob, dt, isDaylight) {
    mob.skyCheckTimer -= dt;
    if (mob.skyCheckTimer <= 0) {
      mob.skyCheckTimer = SKY_CHECK_INTERVAL_SEC;
      const { x, y, z } = mob.body.position;
      const headY = Math.floor(y + mob.type.height);
      mob.isUnderSky = true;
      for (let checkY = headY; checkY < CONFIG.WORLD_HEIGHT_BLOCKS; checkY++) {
        if (this.world.isSolid(Math.floor(x), checkY, Math.floor(z))) {
          mob.isUnderSky = false;
          break;
        }
      }
    }
    if (!isDaylight || !mob.isUnderSky) {
      mob.burnTimer = 0;
      return;
    }
    mob.burnTimer += dt;
    if (mob.burnTimer >= 1) {
      mob.burnTimer -= 1;
      mob.health -= CONFIG.ZOMBIE_BURN_DAMAGE_PER_SEC;
      mob.hitFlashTimer = HIT_FLASH_SEC;
    }
    this.callbacks.onBurn(mob.body.position, mob.type.height);
  }

  /** 걷기 애니메이션, 피격 번쩍임, 좀비 울음소리 */
  updateAppearance(mob, dt, distance) {
    const speed = Math.hypot(mob.body.velocity.x, mob.body.velocity.z);
    mob.walkPhase += dt * speed * 5;
    const swing = Math.sin(mob.walkPhase) * Math.min(1, speed) * 0.6;
    const { leftLeg, rightLeg, leftArm, rightArm } = mob.limbs;
    if (leftLeg) {
      leftLeg.rotation.x = leftLeg.userData.restRotationX + swing;
      rightLeg.rotation.x = rightLeg.userData.restRotationX - swing;
    }
    if (leftArm) {
      // 네발짐승은 앞다리가 뒷다리와 반대로, 좀비는 팔을 살짝만 흔든다
      const armSwing = mob.type.isHostile ? swing * 0.3 : -swing;
      leftArm.rotation.x = leftArm.userData.restRotationX + armSwing;
      rightArm.rotation.x = rightArm.userData.restRotationX - armSwing;
    }
    const flashStrength = mob.hitFlashTimer > 0 ? 0.7 : 0;
    for (const material of mob.materials) {
      material.emissive?.setRGB(flashStrength, 0, 0);
    }
    if (mob.type.isHostile) {
      mob.groanTimer -= dt;
      if (mob.groanTimer <= 0) {
        mob.groanTimer = 4 + Math.random() * 6;
        if (distance < GROAN_HEARING_DISTANCE_BLOCKS) {
          this.callbacks.onGroan();
        }
      }
    }
  }

  /**
   * 시선에 맞는 가장 가까운 몹
   * @param {THREE.Ray} ray
   * @param {number} maxDistance
   * @returns {{mob: object, distance: number} | null}
   */
  findHitByRay(ray, maxDistance) {
    const box = new THREE.Box3();
    const hitPoint = new THREE.Vector3();
    let nearest = null;
    for (const mob of this.mobs) {
      const { position } = mob.body;
      const halfWidth = mob.type.width / 2;
      box.min.set(position.x - halfWidth, position.y, position.z - halfWidth);
      box.max.set(position.x + halfWidth, position.y + mob.type.height, position.z + halfWidth);
      if (!ray.intersectBox(box, hitPoint)) {
        continue;
      }
      const distance = ray.origin.distanceTo(hitPoint);
      if (distance <= maxDistance && (!nearest || distance < nearest.distance)) {
        nearest = { mob, distance };
      }
    }
    return nearest;
  }

  /**
   * 몹을 때린다.
   * @returns {boolean} 피해가 들어갔는지 (맞은 직후 0.5초 무적이면 false)
   */
  damageMob(mob, attackerPosition, damage) {
    if (mob.hurtCooldown > 0) {
      return false;
    }
    mob.health -= damage;
    mob.hurtCooldown = HURT_COOLDOWN_SEC;
    mob.hitFlashTimer = HIT_FLASH_SEC;
    mob.stunTimer = STUN_SEC;
    mob.panicTimer = CONFIG.ANIMAL_PANIC_SEC;
    mob.panicFrom = attackerPosition.clone();
    const pushX = mob.body.position.x - attackerPosition.x;
    const pushZ = mob.body.position.z - attackerPosition.z;
    const pushLength = Math.hypot(pushX, pushZ) || 1;
    mob.body.velocity.set(
      (pushX / pushLength) * CONFIG.KNOCKBACK_SPEED_PER_SEC,
      CONFIG.JUMP_SPEED_PER_SEC * 0.45,
      (pushZ / pushLength) * CONFIG.KNOCKBACK_SPEED_PER_SEC,
    );
    if (mob.health <= 0) {
      this.killMob(mob);
    }
    return true;
  }

  /** 쓰러진 몹: 지우고, 드롭은 main.js 가 떨어뜨린다. */
  killMob(mob) {
    if (!this.mobs.includes(mob)) {
      return;
    }
    const center = mob.body.position.clone();
    center.y += mob.type.height / 2;
    this.removeMob(mob);
    if (mob.type.isHostile) {
      this.zombieRespawnTimers.push(CONFIG.ZOMBIE_RESPAWN_DELAY_SEC);
    }
    const drops = mob.type.getDrops().filter((drop) => drop.count > 0);
    this.callbacks.onMobKilled(mob.type, center, drops);
  }

  isAnyMobOverlappingCell(x, y, z) {
    return this.mobs.some((mob) => isBodyOverlappingCell(mob.body, x, y, z));
  }
}
