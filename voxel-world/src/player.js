/**
 * player.js
 * 역할: 플레이어 이동(걷기·달리기·웅크리기·비행), 점프·중력, 체력·배고픔(소모도·포화도)·자연 회복·낙하 피해.
 * 사용처: main.js
 * 의존: three, config.js, physics.js
 *
 * 배고픔 규칙 (마인크래프트 Java)
 *   - 달리기·점프·공격·블록 캐기·피해가 "소모도"를 쌓는다. 소모도 4 → 포화도 1 감소, 포화도가 0이면 배고픔 1 감소.
 *   - 배고픔 20 + 포화도 > 0 : 0.5초마다 체력 1 회복 (빠른 회복)
 *   - 배고픔 18 이상         : 4초마다 체력 1 회복
 *   - 배고픔 0               : 4초마다 1 피해 (쉬움은 체력 10, 보통은 1까지만, 어려움은 죽을 수 있음)
 *   - 회복할 때마다 소모도 6 이 쌓인다.
 *
 * 이동 키 (마인크래프트와 같음)
 *   - Shift: 웅크리기. 느리게 걷고, 눈높이가 낮아지고, 블록 끝에서 떨어지지 않는다. (물속 잠수 · 비행 하강도 Shift)
 *   - 달리기: Ctrl 을 누르거나 W 를 빠르게 두 번. 앞으로 가는 동안 계속 달리고, 멈추거나 웅크리면 풀린다.
 *
 * 물·용암 규칙 (마인크래프트 Java)
 *   - 머리가 물에 잠기면 숨(15초)이 줄고, 다 떨어지면 1초마다 2 피해(갑옷 무시). 물 밖에서는 금방 다시 찬다.
 *   - 물속에서는 천천히 가라앉고, Space 로 떠오른다. 물에 빠지면 낙하 피해가 사라진다.
 *   - 용암에 닿으면 0.5초마다 4 피해, 선인장에 닿으면 1 피해.
 */
import * as THREE from 'three';
import { CONFIG, DIFFICULTY, BLOCK, BLOCK_INFO } from './config.js';
import { getXpToNextLevel } from './enchantments.js';
import { createBody, moveBody, approachHorizontalVelocity, isBodyOverlappingCell } from './physics.js';
import { EFFECTS } from './effects.js';

const forwardVector = new THREE.Vector3();
const rightVector = new THREE.Vector3();
const UP_VECTOR = new THREE.Vector3(0, 1, 0);
// 물가에서 벽에 붙어 Space 를 누르면 뭍으로 올라설 수 있게 위로 밀어 주는 속도
const WATER_EXIT_JUMP_SPEED_PER_SEC = 6.5;
const LIQUID_DRAG_PER_SEC = 3;

export class Player {
  /**
   * @param {THREE.Camera} camera
   * @param {import('./world.js').World} world
   */
  constructor(camera, world) {
    this.camera = camera;
    this.world = world;
    this.body = createBody({ width: CONFIG.PLAYER_WIDTH_BLOCKS, height: CONFIG.PLAYER_HEIGHT_BLOCKS, stepHeight: CONFIG.STEP_HEIGHT_BLOCKS });
    this.isCreative = false;
    this.difficulty = DIFFICULTY.normal;
    this.isFlying = false;
    this.isSprinting = false;
    this.isSprintRequested = false;   // Ctrl · W 두 번으로 켠 달리기 (앞으로 가는 동안 유지)
    this.isSneaking = false;
    this.isUsingItem = false;         // 활 당기기·방패 막기 중이면 느리게 걷는다 (game.js 가 정한다)
    this.sneakAmount = 0;             // 0~1, 눈높이를 부드럽게 낮추는 데 쓴다
    this.walkCycle = 0;
    this.jumpBufferTimer = 0;
    this.coyoteTimer = 0;
    this.fallStartY = null;
    // 갑옷 피해 감소: main.js 가 (피해) => 줄어든 피해 함수를 넣는다
    this.absorbDamage = (damage) => damage;
    // 피해를 입었을 때 부를 함수 (소리·화면 효과)
    this.onDamaged = null;
    // 방패로 막았는지 묻는 함수: (피해, 공격 위치, 원인) => true 면 피해 없음 (game.js 가 넣는다)
    this.tryBlockDamage = null;
    // 다시 태어나는 자리 (침대에서 자면 바뀐다. 없으면 세계 시작 지점)
    this.spawnPoint = null;
    // 별무리 군도: 돌아갈 자리(관문에 들어가기 전 위치)와 보스를 쓰러뜨렸는지
    this.returnPoint = null;
    // 네더: 들어간 지옥문 자리 (돌아올 때 그곳으로)
    this.netherReturnPoint = null;
    // 별철 갑옷 네 부위를 다 입었는지 (game.js 가 정해 준다) → 낙하 피해 없음
    this.hasFallProtection = () => false;
    this.bossDefeated = false;
    // 경험치: 레벨 + 다음 레벨까지 모은 점수
    this.xpLevel = 0;
    this.xpPoints = 0;
    // 보트를 타고 있으면 그 보트 (boats.js)
    this.vehicle = null;
    this.resetStats();
  }

  get position() {
    return this.body.position;
  }

  /** 지금 눈높이 (웅크리면 낮아진다) */
  get eyeHeight() {
    return CONFIG.PLAYER_EYE_HEIGHT_BLOCKS - CONFIG.SNEAK_EYE_DROP_BLOCKS * this.sneakAmount;
  }

  /** 달리기 켜기 (Ctrl · W 두 번) */
  requestSprint() {
    this.isSprintRequested = true;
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
    this.air = CONFIG.MAX_AIR_SEC;
    this.drownTimer = 0;
    // 황금 사과 효과
    this.absorption = 0;
    this.absorptionTimerSec = 0;
    this.regenEffectSec = 0;
    this.regenEffectTimer = 0;
    // 물약 효과: 효과 id → 남은 초 (effects.js) / 불에 타는 남은 시간
    this.effects = {};
    this.fireSec = 0;
    this.fireTickTimer = 0;
    // 지금 몸이 어떤 액체에 있는지 (update 에서 갱신)
    this.liquid = null;
    this.isHeadInWater = false;
  }

  /** 다시 태어날 자리: 침대에서 잤으면 침대 옆, 아니면 세계 시작 지점 */
  getRespawnPoint() {
    return this.spawnPoint ?? this.world.spawnPoint;
  }

  /** 시작 지점(또는 침대) 땅 위에 다시 세운다. (그 자리 청크가 먼저 준비되어 있어야 한다) */
  respawn() {
    const { x: spawnX, z: spawnZ } = this.getRespawnPoint();
    const surfaceHeight = this.world.getSurfaceHeight(spawnX, spawnZ) ?? CONFIG.WORLD_HEIGHT_BLOCKS - 10;
    this.body.position.set(spawnX, surfaceHeight, spawnZ);
    this.body.velocity.set(0, 0, 0);
    this.fallStartY = null;
    this.isFlying = false;
    this.vehicle = null;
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
    // 보트를 타고 있으면 위치는 보트가 정한다 (game.js). 몸 상태(배고픔·숨 등)만 계산한다
    if (this.vehicle) {
      this.updateRiding(dt);
      return;
    }
    const startPosition = this.position.clone();
    this.updateLiquidState();
    this.updateMovement(dt, keysDown);
    if (this.isFlying) {
      const isShiftDown = keysDown.has('ShiftLeft') || keysDown.has('ShiftRight');
      const verticalInput = Number(keysDown.has('Space')) - Number(isShiftDown);
      this.body.velocity.y = verticalInput * CONFIG.CREATIVE_FLY_SPEED_PER_SEC;
    } else if (this.liquid) {
      this.updateSwimming(dt, keysDown);
    } else if (this.isOnLadder()) {
      this.updateClimbing(dt, keysDown);
    } else {
      this.updateJumpAndGravity(dt);
    }
    moveBody(this.body, this.world, dt);
    // 비행 중 땅에 닿으면 비행을 끈다
    if (this.isFlying && this.body.isOnGround && (keysDown.has('ShiftLeft') || keysDown.has('ShiftRight'))) {
      this.isFlying = false;
    }

    // 달린 거리만큼 소모도
    if (this.isSprinting && this.body.isOnGround) {
      const distance = Math.hypot(this.position.x - startPosition.x, this.position.z - startPosition.z);
      this.addExhaustion(distance * CONFIG.SPRINT_EXHAUSTION_PER_BLOCK);
    }
    this.updateFallDamage();
    this.updateNeeds(dt);
    this.updateHazards(dt);
    this.updateEffects(dt);
    this.invincibleTimer = Math.max(0, this.invincibleTimer - dt);

    if (this.position.y < CONFIG.FALL_LIMIT_BLOCKS) {
      // 월드 아래로 떨어지면 시작 지점으로 (상태는 유지)
      const { health, hunger, saturation } = this;
      this.respawn();
      Object.assign(this, { health, hunger, saturation });
    }
  }

  /** 보트를 탄 동안: 움직임·낙하 피해 없이 배고픔·숨·효과만 계산한다. */
  updateRiding(dt) {
    this.body.velocity.set(0, 0, 0);
    this.fallStartY = null;
    this.isSneaking = false;
    this.isSprinting = false;
    this.sneakAmount = 0;
    this.updateLiquidState();
    this.updateNeeds(dt);
    this.updateHazards(dt);
    this.updateEffects(dt);
    this.invincibleTimer = Math.max(0, this.invincibleTimer - dt);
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
    const isShiftDown = keysDown.has('ShiftLeft') || keysDown.has('ShiftRight');
    // 웅크리기: 땅 위에서만 (물속에서는 잠수, 비행 중에는 하강으로 쓴다)
    this.isSneaking = isShiftDown && !this.isFlying && !this.liquid;
    // 앞으로 가지 않거나, 웅크리거나, 배가 고프면 달리기가 풀린다
    if (forwardInput <= 0 || this.isSneaking || this.isUsingItem || !canSprint) {
      this.isSprintRequested = false;
    }
    this.isSprinting = this.isSprintRequested && !this.isFlying;
    this.sneakAmount = THREE.MathUtils.lerp(this.sneakAmount, this.isSneaking ? 1 : 0, 1 - Math.exp(-14 * dt));

    let speed = CONFIG.PLAYER_SPEED_PER_SEC * (this.isSprinting ? CONFIG.SPRINT_MULTIPLIER : 1);
    if (this.isSneaking) {
      speed *= CONFIG.SNEAK_SPEED_MULTIPLIER;
    }
    if (this.isUsingItem) {
      speed *= CONFIG.ITEM_USE_SPEED_MULTIPLIER;
    }
    if (this.isFlying) {
      speed = CONFIG.CREATIVE_FLY_SPEED_PER_SEC;
    } else if (this.liquid === 'water') {
      speed *= CONFIG.SWIM_SPEED_MULTIPLIER;
    } else if (this.liquid === 'lava') {
      speed *= CONFIG.LAVA_SPEED_MULTIPLIER;
    }
    // 신속 물약 +20%, 영혼 모래 위에서는 느려진다 (마인크래프트와 같음)
    if (this.hasEffect('swiftness') && !this.isFlying) {
      speed *= CONFIG.SWIFTNESS_MULTIPLIER;
    }
    if (this.body.isOnGround && this.world.getBlock(Math.floor(this.position.x), Math.floor(this.position.y - 0.2), Math.floor(this.position.z)) === BLOCK.SOUL_SAND) {
      speed *= CONFIG.SOUL_SAND_SPEED_MULTIPLIER;
    }
    if (inputLength > 0) {
      targetX = (targetX / inputLength) * speed;
      targetZ = (targetZ / inputLength) * speed;
    }
    const accel = this.body.isOnGround || this.isFlying || this.liquid ? CONFIG.GROUND_ACCEL_PER_SEC : CONFIG.AIR_ACCEL_PER_SEC;
    approachHorizontalVelocity(this.body.velocity, targetX, targetZ, accel, dt);
    if (this.isSneaking && this.body.isOnGround) {
      this.stopAtEdge(dt);
    }
  }

  /**
   * 웅크린 채 걸으면 블록 끝에서 멈춘다. 축마다 따로 검사해서 끝을 따라 옆으로는 걸을 수 있다.
   */
  stopAtEdge(dt) {
    const velocity = this.body.velocity;
    const lookahead = Math.max(dt, CONFIG.SNEAK_EDGE_LOOKAHEAD_SEC);
    const { x, z } = this.position;
    if (!this.hasGroundBelow(x + velocity.x * lookahead, z)) {
      velocity.x = 0;
    }
    if (!this.hasGroundBelow(x, z + velocity.z * lookahead)) {
      velocity.z = 0;
    }
    if (!this.hasGroundBelow(x + velocity.x * lookahead, z + velocity.z * lookahead)) {
      velocity.x = 0;
      velocity.z = 0;
    }
  }

  /** 몸통 발밑(가로·세로 몸 너비 안)에 딛고 설 블록이 하나라도 있는지 */
  hasGroundBelow(x, z) {
    const halfWidth = this.body.halfWidth;
    const y = Math.floor(this.position.y - 0.05);
    for (let blockZ = Math.floor(z - halfWidth); blockZ <= Math.floor(z + halfWidth); blockZ++) {
      for (let blockX = Math.floor(x - halfWidth); blockX <= Math.floor(x + halfWidth); blockX++) {
        if (this.world.isSolid(blockX, y, blockZ)) {
          return true;
        }
      }
    }
    return false;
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
    // 부유 물약: 천천히 떨어진다
    const maxFallSpeed = this.hasEffect('slow_falling') ? CONFIG.SLOW_FALL_MAX_SPEED_PER_SEC : CONFIG.MAX_FALL_SPEED_PER_SEC;
    this.body.velocity.y = Math.max(this.body.velocity.y - CONFIG.GRAVITY_PER_SEC2 * dt, -maxFallSpeed);
  }

  /** 몸이 사다리 칸에 걸쳐 있는지 */
  isOnLadder() {
    const { x, y, z } = this.position;
    for (const checkY of [y + 0.1, y + 1]) {
      if (BLOCK_INFO[this.world.getBlock(Math.floor(x), Math.floor(checkY), Math.floor(z))]?.shape === 'ladder') {
        return true;
      }
    }
    return false;
  }

  /**
   * 사다리: 앞으로 가거나(W) Space 를 누르면 올라가고, 가만히 있으면 천천히 미끄러진다. Shift 는 멈춰 매달린다.
   * 사다리에서는 떨어진 높이를 잊는다. (마인크래프트와 같음)
   */
  updateClimbing(dt, keysDown) {
    const velocity = this.body.velocity;
    const wantsUp = keysDown.has('KeyW') || keysDown.has('Space');
    if (wantsUp) {
      velocity.y = CONFIG.LADDER_CLIMB_SPEED_PER_SEC;
    } else if (this.isSneaking) {
      velocity.y = 0;
    } else {
      velocity.y = Math.max(velocity.y - CONFIG.GRAVITY_PER_SEC2 * dt, -CONFIG.LADDER_MAX_SLIDE_SPEED_PER_SEC);
    }
    this.fallStartY = null;
    this.jumpBufferTimer = 0;
  }

  /** 발·허리·눈 높이의 칸을 보고 물·용암에 들어가 있는지 확인한다. */
  updateLiquidState() {
    const { x, y, z } = this.position;
    const feetLiquid = this.world.getLiquid(x, y + 0.1, z);
    const waistLiquid = this.world.getLiquid(x, y + 0.8, z);
    const previousLiquid = this.liquid;
    this.liquid = feetLiquid === 'lava' || waistLiquid === 'lava' ? 'lava' : feetLiquid ?? waistLiquid;
    this.isHeadInWater = this.world.getLiquid(x, y + CONFIG.PLAYER_EYE_HEIGHT_BLOCKS, z) === 'water';
    if (this.liquid === 'water' && previousLiquid !== 'water' && this.body.velocity.y < -4) {
      this.onSplash?.();
    }
  }

  /**
   * 물·용암 속 움직임: 천천히 가라앉고, Space 로 떠오르고, Shift 로 잠수한다.
   * 물가 벽에 막힌 채 Space 를 누르면 뭍으로 올라갈 수 있게 위로 밀어 준다.
   */
  updateSwimming(dt, keysDown) {
    const velocity = this.body.velocity;
    const isRising = keysDown.has('Space');
    const isDiving = keysDown.has('ShiftLeft') || keysDown.has('ShiftRight');
    // 물의 저항: 속도가 점점 줄어든다
    velocity.y *= Math.exp(-LIQUID_DRAG_PER_SEC * dt);
    if (isRising) {
      velocity.y = Math.min(CONFIG.SWIM_UP_SPEED_PER_SEC, velocity.y + CONFIG.SWIM_UP_SPEED_PER_SEC * 6 * dt);
      if (this.body.hasHitWall && !this.isHeadInWater) {
        velocity.y = WATER_EXIT_JUMP_SPEED_PER_SEC;
      }
    } else if (isDiving) {
      velocity.y = Math.max(-CONFIG.SWIM_UP_SPEED_PER_SEC, velocity.y - CONFIG.SWIM_UP_SPEED_PER_SEC * 6 * dt);
    } else {
      velocity.y = Math.max(-CONFIG.WATER_SINK_SPEED_PER_SEC, velocity.y - CONFIG.WATER_GRAVITY_PER_SEC2 * dt);
    }
    this.jumpBufferTimer = 0;
    this.coyoteTimer = 0;
  }

  /** 숨(물속), 용암, 선인장 피해 */
  updateHazards(dt) {
    if (this.isCreative || this.isDead) {
      this.air = CONFIG.MAX_AIR_SEC;
      return;
    }
    if (this.isHeadInWater) {
      this.air = Math.max(0, this.air - dt);
      if (this.air === 0) {
        this.drownTimer += dt;
        if (this.drownTimer >= CONFIG.DROWN_INTERVAL_SEC) {
          this.drownTimer = 0;
          this.takeDamage(CONFIG.DROWN_DAMAGE, null, { isDrowning: true });
        }
      }
    } else {
      this.air = Math.min(CONFIG.MAX_AIR_SEC, this.air + CONFIG.AIR_REFILL_PER_SEC * dt);
      this.drownTimer = 0;
    }
    // 용암·선인장: 무적 시간(0.5초)이 있어서 닿아 있으면 0.5초마다 피해를 입는다
    if (this.liquid === 'lava') {
      this.takeDamage(CONFIG.LAVA_DAMAGE, null, { isLava: true });
      this.setOnFire(CONFIG.LAVA_BURN_SEC);
    } else if (this.isTouchingPrickly()) {
      this.takeDamage(CONFIG.CACTUS_DAMAGE, null, { isCactus: true });
    }
  }

  /** 몸 둘레(살짝 넓게)에 선인장이 있는지 */
  isTouchingPrickly() {
    const { position, halfWidth, height } = this.body;
    const reach = halfWidth + 0.05;
    for (let y = Math.floor(position.y); y <= Math.floor(position.y + height); y++) {
      for (let z = Math.floor(position.z - reach); z <= Math.floor(position.z + reach); z++) {
        for (let x = Math.floor(position.x - reach); x <= Math.floor(position.x + reach); x++) {
          if (this.world.getBlock(x, y, z) === BLOCK.CACTUS) {
            return true;
          }
        }
      }
    }
    return false;
  }

  /** 황금 사과 효과: 재생(일정 간격 회복)과 흡수(추가 보호 체력) 시간 줄이기 */
  updateEffects(dt) {
    for (const effectId of Object.keys(this.effects)) {
      this.effects[effectId] -= dt;
      if (this.effects[effectId] <= 0) {
        delete this.effects[effectId];
      }
    }
    // 불: 1초마다 1 피해, 물에 들어가면 꺼진다 (마인크래프트와 같음)
    if (this.fireSec > 0) {
      this.fireSec = this.liquid === 'water' || this.isCreative ? 0 : this.fireSec - dt;
      this.fireTickTimer += dt;
      if (this.fireTickTimer >= 1) {
        this.fireTickTimer = 0;
        this.takeDamage(1, null, { isFire: true });
      }
    }
    if (this.regenEffectSec > 0) {
      this.regenEffectSec -= dt;
      this.regenEffectTimer += dt;
      if (this.regenEffectTimer >= CONFIG.GOLDEN_APPLE_REGEN_INTERVAL_SEC) {
        this.regenEffectTimer = 0;
        this.heal(1);
      }
    }
    if (this.absorptionTimerSec > 0) {
      this.absorptionTimerSec -= dt;
      if (this.absorptionTimerSec <= 0) {
        this.absorption = 0;
      }
    }
  }

  /** 효과가 걸려 있는지 */
  hasEffect(effectId) {
    return (this.effects[effectId] ?? 0) > 0;
  }

  /** 물약 효과를 건다. 즉시 효과(치유)는 바로 적용 */
  addEffect(effectId, durationSec) {
    if (effectId === 'healing') {
      this.heal(CONFIG.HEALING_AMOUNT);
      return;
    }
    this.effects[effectId] = Math.max(this.effects[effectId] ?? 0, durationSec);
    if (effectId === 'fire_resistance') {
      this.fireSec = 0;
    }
  }

  /** 불이 붙는다 (화염 저항이면 무시) */
  setOnFire(seconds) {
    if (!this.hasEffect('fire_resistance') && !this.isCreative) {
      this.fireSec = Math.max(this.fireSec, seconds);
    }
  }

  /** 떨어지기 시작한 높이를 기억했다가, 착지할 때 3칸을 넘은 만큼 피해 */
  updateFallDamage() {
    // 물에 빠지면 떨어진 높이를 잊는다 (물이 충격을 막아 준다)
    if (this.liquid === 'water') {
      this.fallStartY = null;
      return;
    }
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
    if (food.isMilk) {
      // 우유: 효과를 모두 지운다 (마인크래프트와 같음)
      this.regenEffectSec = 0;
      this.absorption = 0;
      this.absorptionTimerSec = 0;
    }
    if (food.isMilk) {
      this.effects = {};
    }
    if (food.potion) {
      this.addEffect(food.potion, EFFECTS[food.potion].durationSec);
    }
    if (food.isGolden) {
      this.regenEffectSec = CONFIG.GOLDEN_APPLE_REGEN_SEC;
      this.regenEffectTimer = 0;
      this.absorption = CONFIG.GOLDEN_APPLE_ABSORPTION;
      this.absorptionTimerSec = CONFIG.GOLDEN_APPLE_ABSORPTION_SEC;
    }
  }

  /** 황금 사과는 배가 불러도 먹을 수 있다 (마인크래프트와 같음) */
  canEatFood(food) {
    // 물약·물병은 언제든 마실 수 있다 (크리에이티브도)
    if (food?.isDrink) {
      return true;
    }
    return !this.isCreative && (this.hunger < CONFIG.MAX_HUNGER || Boolean(food?.isGolden) || Boolean(food?.isMilk));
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
    // 화염 저항: 용암·불 피해 없음 / 부유·별철 갑옷 세트: 낙하 피해 없음
    if ((cause.isLava || cause.isFire || cause.isFireball) && this.hasEffect('fire_resistance')) {
      return false;
    }
    if (cause.isFall && (this.hasEffect('slow_falling') || this.hasFallProtection())) {
      return false;
    }
    // 낙하·굶주림·익사는 갑옷이 막지 못한다
    const isEnvironmental = cause.isFall || cause.isStarving || cause.isDrowning || cause.isFire;
    if (!isEnvironmental && this.invincibleTimer > 0) {
      return false;
    }
    // 방패로 막으면 피해도 무적 시간도 없다 (마인크래프트와 같음)
    if (!isEnvironmental && this.tryBlockDamage?.(amount, sourcePosition, cause)) {
      return false;
    }
    let finalDamage = isEnvironmental ? amount : this.absorbDamage(amount);
    // 흡수(황금 사과) 체력이 먼저 깎인다
    const absorbed = Math.min(this.absorption, finalDamage);
    this.absorption -= absorbed;
    const healthDamage = finalDamage - absorbed;
    this.health = Math.max(0, this.health - healthDamage);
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
    finalDamage = healthDamage;
    this.onDamaged?.(finalDamage, cause);
    return true;
  }

  // ----- 경험치 (마인크래프트 Java 공식) -----

  /**
   * 경험치 점수를 더한다. 다음 레벨 점수를 넘으면 레벨이 오른다.
   * @returns {number} 이번에 오른 레벨 수
   */
  addXp(points) {
    this.xpPoints += points;
    let gained = 0;
    while (this.xpPoints >= getXpToNextLevel(this.xpLevel)) {
      this.xpPoints -= getXpToNextLevel(this.xpLevel);
      this.xpLevel += 1;
      gained += 1;
    }
    return gained;
  }

  /** 마법 부여에 레벨을 쓴다. (모은 점수는 그대로) */
  spendLevels(levels) {
    this.xpLevel = Math.max(0, this.xpLevel - levels);
  }

  /** 지금 레벨에서 다음 레벨까지 진행도 0~1 */
  getXpProgress() {
    return Math.min(1, this.xpPoints / getXpToNextLevel(this.xpLevel));
  }

  /** 죽으면 경험치를 잃는다. */
  resetXp() {
    this.xpLevel = 0;
    this.xpPoints = 0;
  }

  isOverlappingCell(x, y, z) {
    return isBodyOverlappingCell(this.body, x, y, z);
  }

  /** 떨어지는 중인지 (치명타 조건) */
  isFalling() {
    return !this.body.isOnGround && !this.isFlying && !this.liquid && this.body.velocity.y < 0;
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
      this.position.y + this.eyeHeight + bobOffset + shakeOffset.y,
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
      xpLevel: this.xpLevel,
      xpPoints: this.xpPoints,
      spawnPoint: this.spawnPoint,
      returnPoint: this.returnPoint,
      bossDefeated: this.bossDefeated,
      netherReturnPoint: this.netherReturnPoint,
      effects: this.effects,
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
    // 생활 업데이트에서 더한 필드 (예전 저장에는 없다)
    if (Number.isInteger(data?.xpLevel) && data.xpLevel >= 0) {
      this.xpLevel = data.xpLevel;
    }
    if (Number.isFinite(data?.xpPoints) && data.xpPoints >= 0) {
      this.xpPoints = data.xpPoints;
    }
    if (Number.isFinite(data?.spawnPoint?.x) && Number.isFinite(data?.spawnPoint?.z)) {
      this.spawnPoint = { x: data.spawnPoint.x, z: data.spawnPoint.z, bedKey: data.spawnPoint.bedKey };
    }
    // 별무리 군도 업데이트에서 더한 필드
    const returnPoint = data?.returnPoint;
    if ([returnPoint?.x, returnPoint?.y, returnPoint?.z].every(Number.isFinite)) {
      this.returnPoint = { x: returnPoint.x, y: returnPoint.y, z: returnPoint.z };
    }
    this.bossDefeated = data?.bossDefeated === true;
    // 네더 업데이트에서 더한 필드
    const netherBack = data?.netherReturnPoint;
    if ([netherBack?.x, netherBack?.y, netherBack?.z].every(Number.isFinite)) {
      this.netherReturnPoint = { x: netherBack.x, y: netherBack.y, z: netherBack.z };
    }
    for (const [effectId, seconds] of Object.entries(data?.effects ?? {})) {
      if (EFFECTS[effectId] && Number.isFinite(seconds) && seconds > 0) {
        this.effects[effectId] = seconds;
      }
    }
  }
}
