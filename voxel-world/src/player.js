/**
 * player.js
 * 역할: 플레이어 이동(걷기·달리기·비행), 점프·중력, 체력·배고픔(소모도·포화도)·자연 회복·낙하 피해.
 * 사용처: main.js
 * 의존: three, config.js, physics.js
 *
 * 배고픔 규칙 (마인크래프트 Java)
 *   - 달리기·점프·공격·블록 캐기·피해가 "소모도"를 쌓는다. 소모도 4 → 포화도 1 감소, 포화도가 0이면 배고픔 1 감소.
 *   - 배고픔 20 + 포화도 > 0 : 0.5초마다 체력 1 회복 (빠른 회복)
 *   - 배고픔 18 이상         : 4초마다 체력 1 회복
 *   - 배고픔 0               : 4초마다 1 피해 (쉬움은 체력 10, 보통은 1까지만, 어려움은 죽을 수 있음)
 *   - 회복할 때마다 소모도 6 이 쌓인다.
 */
import * as THREE from 'three';
import { CONFIG, DIFFICULTY } from './config.js';
import { createBody, moveBody, approachHorizontalVelocity, isBodyOverlappingCell } from './physics.js';

const forwardVector = new THREE.Vector3();
const rightVector = new THREE.Vector3();
const UP_VECTOR = new THREE.Vector3(0, 1, 0);
const SPAWN_X = 0.5;
const SPAWN_Z = 0.5;

export class Player {
  /**
   * @param {THREE.Camera} camera
   * @param {import('./world.js').World} world
   */
  constructor(camera, world) {
    this.camera = camera;
    this.world = world;
    this.body = createBody({ width: CONFIG.PLAYER_WIDTH_BLOCKS, height: CONFIG.PLAYER_HEIGHT_BLOCKS });
    this.isCreative = false;
    this.difficulty = DIFFICULTY.normal;
    this.isFlying = false;
    this.isSprinting = false;
    this.walkCycle = 0;
    this.jumpBufferTimer = 0;
    this.coyoteTimer = 0;
    this.fallStartY = null;
    // 갑옷 피해 감소: main.js 가 (피해) => 줄어든 피해 함수를 넣는다
    this.absorbDamage = (damage) => damage;
    // 피해를 입었을 때 부를 함수 (소리·화면 효과)
    this.onDamaged = null;
    this.resetStats();
  }

  get position() {
    return this.body.position;
  }

  get isDead() {
    return this.health <= 0;
  }

  /** 체력·배고픔을 처음 상태로 */
  resetStats() {
    this.health = CONFIG.PLAYER_MAX_HEALTH;
    this.hunger = CONFIG.MAX_HUNGER;
    this.saturation = CONFIG.START_SATURATION;
    this.exhaustion = 0;
    this.regenTimer = 0;
    this.starveTimer = 0;
    this.invincibleTimer = 0;
  }

  /** 시작 지점 땅 위에 다시 세운다. (시작 지점 청크가 먼저 준비되어 있어야 한다) */
  respawn() {
    const surfaceHeight = this.world.getSurfaceHeight(SPAWN_X, SPAWN_Z) ?? CONFIG.WORLD_HEIGHT_BLOCKS - 10;
    this.body.position.set(SPAWN_X, surfaceHeight, SPAWN_Z);
    this.body.velocity.set(0, 0, 0);
    this.fallStartY = null;
    this.isFlying = false;
    this.resetStats();
  }

  requestJump() {
    this.jumpBufferTimer = CONFIG.JUMP_BUFFER_SEC;
  }

  /** 크리에이티브 비행 켜기/끄기 */
  toggleFlying() {
    if (this.isCreative) {
      this.isFlying = !this.isFlying;
      this.body.velocity.y = 0;
    }
  }

  /** 소모도를 쌓는다. (크리에이티브·평화로움에서는 쌓이지 않는다) */
  addExhaustion(amount) {
    if (!this.isCreative && this.difficulty.isHungerDraining) {
      this.exhaustion += amount;
    }
  }

  /**
   * @param {number} dt
   * @param {Set<string>} keysDown
   */
  update(dt, keysDown) {
    if (!this.world.isChunkLoaded(this.position.x, this.position.z)) {
      return;
    }
    const startPosition = this.position.clone();
    this.updateMovement(dt, keysDown);
    if (this.isFlying) {
      const verticalInput = Number(keysDown.has('Space')) - Number(keysDown.has('ShiftLeft'));
      this.body.velocity.y = verticalInput * CONFIG.CREATIVE_FLY_SPEED_PER_SEC;
    } else {
      this.updateJumpAndGravity(dt);
    }
    moveBody(this.body, this.world, dt);
    // 비행 중 땅에 닿으면 비행을 끈다
    if (this.isFlying && this.body.isOnGround && keysDown.has('ShiftLeft')) {
      this.isFlying = false;
    }

    // 달린 거리만큼 소모도
    if (this.isSprinting && this.body.isOnGround) {
      const distance = Math.hypot(this.position.x - startPosition.x, this.position.z - startPosition.z);
      this.addExhaustion(distance * CONFIG.SPRINT_EXHAUSTION_PER_BLOCK);
    }
    this.updateFallDamage();
    this.updateNeeds(dt);
    this.invincibleTimer = Math.max(0, this.invincibleTimer - dt);

    if (this.position.y < CONFIG.FALL_LIMIT_BLOCKS) {
      // 월드 아래로 떨어지면 시작 지점으로 (상태는 유지)
      const { health, hunger, saturation } = this;
      this.respawn();
      Object.assign(this, { health, hunger, saturation });
    }
  }

  /** WASD → 카메라 방향 기준 이동 속도 */
  updateMovement(dt, keysDown) {
    const forwardInput = Number(keysDown.has('KeyW')) - Number(keysDown.has('KeyS'));
    const rightInput = Number(keysDown.has('KeyD')) - Number(keysDown.has('KeyA'));
    this.camera.getWorldDirection(forwardVector);
    forwardVector.y = 0;
    forwardVector.normalize();
    rightVector.crossVectors(forwardVector, UP_VECTOR);

    let targetX = forwardVector.x * forwardInput + rightVector.x * rightInput;
    let targetZ = forwardVector.z * forwardInput + rightVector.z * rightInput;
    const inputLength = Math.hypot(targetX, targetZ);
    // 달리기: 앞으로 갈 때만, 배고픔이 6 초과일 때만 (마인크래프트 규칙)
    const canSprint = this.isCreative || this.hunger > CONFIG.SPRINT_MIN_HUNGER;
    // NOTE: 브라우저에서는 Ctrl+W 가 탭을 닫으므로 달리기는 Shift 로 한다
    const wantsSprint = !this.isFlying && (keysDown.has('ShiftLeft') || keysDown.has('ShiftRight'));
    this.isSprinting = wantsSprint && forwardInput > 0 && canSprint;

    let speed = CONFIG.PLAYER_SPEED_PER_SEC * (this.isSprinting ? CONFIG.SPRINT_MULTIPLIER : 1);
    if (this.isFlying) {
      speed = CONFIG.CREATIVE_FLY_SPEED_PER_SEC;
    }
    if (inputLength > 0) {
      targetX = (targetX / inputLength) * speed;
      targetZ = (targetZ / inputLength) * speed;
    }
    const accel = this.body.isOnGround || this.isFlying ? CONFIG.GROUND_ACCEL_PER_SEC : CONFIG.AIR_ACCEL_PER_SEC;
    approachHorizontalVelocity(this.body.velocity, targetX, targetZ, accel, dt);
  }

  updateJumpAndGravity(dt) {
    this.coyoteTimer = this.body.isOnGround ? CONFIG.COYOTE_TIME_SEC : this.coyoteTimer - dt;
    this.jumpBufferTimer -= dt;
    if (this.jumpBufferTimer > 0 && this.coyoteTimer > 0) {
      this.body.velocity.y = CONFIG.JUMP_SPEED_PER_SEC;
      this.jumpBufferTimer = 0;
      this.coyoteTimer = 0;
      this.addExhaustion(this.isSprinting ? CONFIG.SPRINT_JUMP_EXHAUSTION : CONFIG.JUMP_EXHAUSTION);
    }
    this.body.velocity.y = Math.max(this.body.velocity.y - CONFIG.GRAVITY_PER_SEC2 * dt, -CONFIG.MAX_FALL_SPEED_PER_SEC);
  }

  /** 떨어지기 시작한 높이를 기억했다가, 착지할 때 3칸을 넘은 만큼 피해 */
  updateFallDamage() {
    if (this.body.isOnGround || this.isFlying) {
      if (this.fallStartY !== null && !this.isFlying) {
        const fallHeight = this.fallStartY - this.position.y;
        const damage = Math.ceil(fallHeight - CONFIG.FALL_DAMAGE_SAFE_HEIGHT_BLOCKS);
        if (damage > 0) {
          this.takeDamage(damage, null, { isFall: true });
        }
      }
      this.fallStartY = null;
      return;
    }
    // 공중: 가장 높았던 지점을 기록 (점프 정점부터 계산)
    this.fallStartY = Math.max(this.fallStartY ?? this.position.y, this.position.y);
  }

  /** 소모도 → 포화도·배고픔, 자연 회복, 굶주림 */
  updateNeeds(dt) {
    if (this.isCreative || this.isDead) {
      return;
    }
    if (!this.difficulty.isHungerDraining) {
      // 평화로움: 0.5초마다 배고픔 +1, 1초마다 체력 +1 (마인크래프트와 같음)
      this.peacefulHungerTimer = (this.peacefulHungerTimer ?? 0) + dt;
      if (this.peacefulHungerTimer >= CONFIG.FAST_REGEN_INTERVAL_SEC) {
        this.peacefulHungerTimer = 0;
        this.hunger = Math.min(CONFIG.MAX_HUNGER, this.hunger + 1);
      }
      this.regenTimer += dt;
      if (this.regenTimer >= CONFIG.PEACEFUL_REGEN_INTERVAL_SEC) {
        this.regenTimer = 0;
        this.heal(1);
      }
      return;
    }

    // 소모도 4 → 포화도 1 (포화도가 없으면 배고픔 1) 감소. 소모도는 최대 40 까지만 쌓인다
    this.exhaustion = Math.min(this.exhaustion, CONFIG.MAX_EXHAUSTION);
    while (this.exhaustion >= CONFIG.EXHAUSTION_PER_POINT) {
      this.exhaustion -= CONFIG.EXHAUSTION_PER_POINT;
      if (this.saturation > 0) {
        this.saturation = Math.max(0, this.saturation - 1);
      } else {
        this.hunger = Math.max(0, this.hunger - 1);
      }
    }

    const isHurt = this.health < CONFIG.PLAYER_MAX_HEALTH;
    if (this.hunger >= CONFIG.MAX_HUNGER && this.saturation > 0 && isHurt) {
      // 빠른 회복: 0.5초(10틱)마다 min(포화도, 6) ÷ 6 만큼 회복하고, 그만큼 소모도가 쌓인다
      this.regenTimer += dt;
      if (this.regenTimer >= CONFIG.FAST_REGEN_INTERVAL_SEC) {
        this.regenTimer = 0;
        const usedSaturation = Math.min(this.saturation, CONFIG.HEAL_EXHAUSTION);
        this.heal(usedSaturation / CONFIG.HEAL_EXHAUSTION);
        this.exhaustion += usedSaturation;
      }
    } else if (this.hunger >= CONFIG.REGEN_MIN_HUNGER && isHurt) {
      // 보통 회복: 4초(80틱)마다 1 회복, 소모도 6
      this.regenTimer += dt;
      if (this.regenTimer >= CONFIG.REGEN_INTERVAL_SEC) {
        this.regenTimer = 0;
        this.heal(1);
        this.exhaustion += CONFIG.HEAL_EXHAUSTION;
      }
    } else {
      this.regenTimer = 0;
    }

    if (this.hunger <= 0) {
      this.starveTimer += dt;
      if (this.starveTimer >= CONFIG.STARVE_INTERVAL_SEC) {
        this.starveTimer = 0;
        if (this.health > this.difficulty.starveMinHealth) {
          this.takeDamage(1, null, { isStarving: true });
        }
      }
    } else {
      this.starveTimer = 0;
    }
  }

  heal(amount) {
    this.health = Math.min(CONFIG.PLAYER_MAX_HEALTH, this.health + amount);
  }

  /** 지금 먹을 수 있는지 (배가 가득 차면 못 먹는다) */
  canEat() {
    return !this.isCreative && this.hunger < CONFIG.MAX_HUNGER;
  }

  /**
   * 음식을 먹는다: 배고픔 + 회복량, 포화도 + 포화량 (포화도는 배고픔 수치를 넘을 수 없다)
   * @param {{hunger: number, saturation: number}} food
   */
  eat(food) {
    this.hunger = Math.min(CONFIG.MAX_HUNGER, this.hunger + food.hunger);
    this.saturation = Math.min(this.hunger, this.saturation + food.saturation);
  }

  /**
   * 피해를 입는다. 무적 시간·크리에이티브면 무시. 낙하·굶주림은 갑옷이 막지 못한다.
   * @param {number} amount
   * @param {THREE.Vector3|null} sourcePosition - 넉백 방향 계산용 (없으면 넉백 없음)
   * @param {{isFall?: boolean, isStarving?: boolean}} [cause]
   * @returns {boolean} 실제로 피해를 입었는지
   */
  takeDamage(amount, sourcePosition, cause = {}) {
    if (this.isCreative || this.isDead || amount <= 0) {
      return false;
    }
    const isEnvironmental = cause.isFall || cause.isStarving;
    if (!isEnvironmental && this.invincibleTimer > 0) {
      return false;
    }
    const finalDamage = isEnvironmental ? amount : this.absorbDamage(amount);
    this.health = Math.max(0, this.health - finalDamage);
    this.addExhaustion(CONFIG.DAMAGE_EXHAUSTION);
    if (!isEnvironmental) {
      this.invincibleTimer = CONFIG.INVINCIBLE_SEC;
    }
    if (sourcePosition) {
      const pushX = this.position.x - sourcePosition.x;
      const pushZ = this.position.z - sourcePosition.z;
      const pushLength = Math.hypot(pushX, pushZ) || 1;
      this.body.velocity.x = (pushX / pushLength) * CONFIG.KNOCKBACK_SPEED_PER_SEC;
      this.body.velocity.z = (pushZ / pushLength) * CONFIG.KNOCKBACK_SPEED_PER_SEC;
      this.body.velocity.y = CONFIG.JUMP_SPEED_PER_SEC * 0.45;
    }
    this.onDamaged?.(finalDamage, cause);
    return true;
  }

  isOverlappingCell(x, y, z) {
    return isBodyOverlappingCell(this.body, x, y, z);
  }

  /** 떨어지는 중인지 (치명타 조건) */
  isFalling() {
    return !this.body.isOnGround && !this.isFlying && this.body.velocity.y < 0;
  }

  /** 지금 땅 위를 걷는 빠르기 (블록/초). 공중·비행 중이면 0 */
  getWalkSpeed() {
    if (!this.body.isOnGround || this.isFlying) {
      return 0;
    }
    return Math.hypot(this.body.velocity.x, this.body.velocity.z);
  }

  /**
   * 시선(눈) 위치를 정하고, 걸을 때 살짝 흔든다.
   * NOTE: 일시정지 중(isActive=false)에는 흔들림을 진행하지 않는다.
   *       (멈추기 직전 속도가 남아 있으면 멈춘 화면이 숨쉬듯 움직이던 문제)
   * @param {number} dt
   * @param {THREE.Vector3} shakeOffset - 피격 흔들림
   * @param {boolean} isActive - 게임이 진행 중인지
   */
  updateCamera(dt, shakeOffset, isActive) {
    const walkSpeed = isActive ? this.getWalkSpeed() : 0;
    // 걷는 정도 0~1 을 부드럽게 따라가게 해서 멈출 때 흔들림이 툭 끊기지 않게 한다
    const targetWalkAmount = Math.min(1, walkSpeed / CONFIG.PLAYER_SPEED_PER_SEC);
    this.walkAmount = THREE.MathUtils.lerp(this.walkAmount ?? 0, targetWalkAmount, 1 - Math.exp(-10 * dt));
    if (isActive && walkSpeed > 0.5) {
      this.walkCycle += dt * CONFIG.HEAD_BOB_SPEED * (walkSpeed / CONFIG.PLAYER_SPEED_PER_SEC);
    }
    const bobOffset = Math.abs(Math.sin(this.walkCycle)) * CONFIG.HEAD_BOB_HEIGHT_BLOCKS * this.walkAmount;
    this.camera.position.set(
      this.position.x + shakeOffset.x,
      this.position.y + CONFIG.PLAYER_EYE_HEIGHT_BLOCKS + bobOffset + shakeOffset.y,
      this.position.z + shakeOffset.z,
    );
  }

  // ----- 저장 -----

  toJSON() {
    return {
      position: this.position.toArray(),
      health: this.health,
      hunger: this.hunger,
      saturation: this.saturation,
    };
  }

  loadFromJSON(data) {
    const isNumberInRange = (value, max) => Number.isFinite(value) && value >= 0 && value <= max;
    if (isNumberInRange(data?.health, CONFIG.PLAYER_MAX_HEALTH) && data.health > 0) {
      this.health = data.health;
    }
    if (isNumberInRange(data?.hunger, CONFIG.MAX_HUNGER)) {
      this.hunger = data.hunger;
    }
    if (isNumberInRange(data?.saturation, CONFIG.MAX_HUNGER)) {
      this.saturation = data.saturation;
    }
  }
}
