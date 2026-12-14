/**
 * physics.js
 * 역할: 플레이어와 좀비가 함께 쓰는 "상자 몸통" 이동·충돌 처리.
 * 사용처: player.js, zombies.js
 * 의존: three
 *
 * 몸통은 발바닥 중심(position)에서 위로 height 만큼, 좌우로 halfWidth 만큼 차지하는 상자다.
 * 이동은 y → x → z 축을 하나씩 따로 처리한다. 축마다 처리하면 벽을 따라 미끄러지는 움직임이 자연스럽게 나온다.
 */
import * as THREE from 'three';

// 블록 경계에 딱 붙으면 다음 계산에서 "겹침"으로 판정될 수 있어 아주 조금 띄운다
const SKIN_BLOCKS = 0.001;
// 한 번에 이 거리보다 많이 움직이면 블록을 뚫을 수 있어서 나눠서 움직인다
const MAX_STEP_BLOCKS = 0.4;

/**
 * 물리 몸통을 만든다.
 * @param {{width: number, height: number}} size - 블록 단위 크기
 */
export function createBody({ width, height }) {
  return {
    position: new THREE.Vector3(),
    velocity: new THREE.Vector3(),
    halfWidth: width / 2,
    height,
    isOnGround: false,
    hasHitWall: false,
  };
}

/** 몸통이 지금 블록과 겹쳐 있는지 검사한다. */
function isOverlappingBlocks(body, world) {
  const { position, halfWidth, height } = body;
  const minX = Math.floor(position.x - halfWidth);
  const maxX = Math.floor(position.x + halfWidth);
  const minY = Math.floor(position.y);
  const maxY = Math.floor(position.y + height);
  const minZ = Math.floor(position.z - halfWidth);
  const maxZ = Math.floor(position.z + halfWidth);
  for (let y = minY; y <= maxY; y++) {
    for (let z = minZ; z <= maxZ; z++) {
      for (let x = minX; x <= maxX; x++) {
        if (world.isSolid(x, y, z)) {
          return true;
        }
      }
    }
  }
  return false;
}

/**
 * 한 축으로 움직이고, 블록에 박히면 블록 경계까지 되돌린다.
 * @returns {boolean} 무언가에 부딪혔는지
 */
function moveAlongAxis(body, world, axis, amount) {
  if (amount === 0) {
    return false;
  }
  const startValue = body.position[axis];
  body.position[axis] += amount;
  if (!isOverlappingBlocks(body, world)) {
    return false;
  }

  // 부딪힌 블록 면에 딱 붙는 위치로 맞춘다
  if (axis === 'y') {
    body.position.y = amount < 0
      ? Math.floor(body.position.y) + 1
      : Math.floor(body.position.y + body.height) - body.height - SKIN_BLOCKS;
  } else {
    const edge = body.position[axis] + (amount > 0 ? body.halfWidth : -body.halfWidth);
    body.position[axis] = amount > 0
      ? Math.floor(edge) - body.halfWidth - SKIN_BLOCKS
      : Math.floor(edge) + 1 + body.halfWidth + SKIN_BLOCKS;
  }
  // 그래도 겹치면(드문 경우) 움직이기 전 자리로 되돌린다
  if (isOverlappingBlocks(body, world)) {
    body.position[axis] = startValue;
  }
  return true;
}

/**
 * 속도만큼 몸통을 움직이며 충돌을 처리한다. 중력은 호출하는 쪽에서 속도에 미리 더한다.
 * 결과로 body.isOnGround(바닥에 섰는지), body.hasHitWall(옆 벽에 막혔는지)가 갱신된다.
 *
 * @param {ReturnType<typeof createBody>} body
 * @param {import('./world.js').World} world
 * @param {number} dt - 지난 프레임부터 흐른 시간(초)
 */
export function moveBody(body, world, dt) {
  const { velocity } = body;
  const largestMove = Math.max(Math.abs(velocity.x), Math.abs(velocity.y), Math.abs(velocity.z)) * dt;
  const stepCount = Math.max(1, Math.ceil(largestMove / MAX_STEP_BLOCKS));
  const stepDt = dt / stepCount;

  body.isOnGround = false;
  body.hasHitWall = false;
  for (let step = 0; step < stepCount; step++) {
    if (moveAlongAxis(body, world, 'y', velocity.y * stepDt)) {
      if (velocity.y < 0) {
        body.isOnGround = true;
      }
      velocity.y = 0;
    }
    if (moveAlongAxis(body, world, 'x', velocity.x * stepDt)) {
      body.hasHitWall = true;
      velocity.x = 0;
    }
    if (moveAlongAxis(body, world, 'z', velocity.z * stepDt)) {
      body.hasHitWall = true;
      velocity.z = 0;
    }
  }
}

/**
 * 몸통이 블록 칸 (x, y, z)와 겹치는지. 자기 몸 안에 블록을 설치하지 못하게 할 때 쓴다.
 */
export function isBodyOverlappingCell(body, x, y, z) {
  const { position, halfWidth, height } = body;
  return (
    position.x - halfWidth < x + 1 && position.x + halfWidth > x &&
    position.y < y + 1 && position.y + height > y &&
    position.z - halfWidth < z + 1 && position.z + halfWidth > z
  );
}

/**
 * 현재 속도를 목표 속도 쪽으로 부드럽게 바꾼다. (프레임 속도와 무관하게 같은 느낌)
 * @param {number} accelPerSec - 클수록 빨리 목표에 도달
 */
export function approachHorizontalVelocity(velocity, targetX, targetZ, accelPerSec, dt) {
  const blend = 1 - Math.exp(-accelPerSec * dt);
  velocity.x += (targetX - velocity.x) * blend;
  velocity.z += (targetZ - velocity.z) * blend;
}
