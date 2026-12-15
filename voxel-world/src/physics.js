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
 * @param {{width: number, height: number, stepHeight?: number}} size - 블록 단위 크기
 *   stepHeight: 점프 없이 올라설 수 있는 높이 (반 블록·계단. 플레이어·몹 0.6, 아이템 0)
 */
export function createBody({ width, height, stepHeight = 0 }) {
  return {
    position: new THREE.Vector3(),
    velocity: new THREE.Vector3(),
    halfWidth: width / 2,
    height,
    stepHeight,
    isOnGround: false,
    hasHitWall: false,
  };
}

/** 몸통 상자 [minX, minY, minZ, maxX, maxY, maxZ] */
function getBodyBox(body) {
  const { position, halfWidth, height } = body;
  return [position.x - halfWidth, position.y, position.z - halfWidth, position.x + halfWidth, position.y + height, position.z + halfWidth];
}

/**
 * 움직일 범위 둘레의 블록 충돌 상자를 모은다.
 * NOTE: 울타리는 1.5칸 높이라 아래 칸의 상자가 위 칸까지 올라온다. 그래서 한 칸 아래부터 살핀다.
 */
function collectBlockBoxes(world, bodyBox, axis, amount) {
  const region = [...bodyBox];
  if (amount > 0) {
    region[axis + 3] += amount;
  } else {
    region[axis] += amount;
  }
  const boxes = [];
  for (let y = Math.floor(region[1]) - 1; y <= Math.floor(region[4]); y++) {
    for (let z = Math.floor(region[2]); z <= Math.floor(region[5]); z++) {
      for (let x = Math.floor(region[0]); x <= Math.floor(region[3]); x++) {
        for (const box of world.getCollisionBoxesAt(x, y, z)) {
          boxes.push(box);
        }
      }
    }
  }
  return boxes;
}

/** 두 상자가 axis 를 뺀 나머지 두 축에서 겹치는지 */
function overlapsOnOtherAxes(boxA, boxB, axis) {
  for (const other of [0, 1, 2]) {
    if (other === axis) {
      continue;
    }
    if (boxA[other] >= boxB[other + 3] - SKIN_BLOCKS || boxA[other + 3] <= boxB[other] + SKIN_BLOCKS) {
      return false;
    }
  }
  return true;
}

/**
 * 한 축으로 움직인다. 앞을 막는 상자가 있으면 그 상자 면 바로 앞에서 멈춘다.
 * (상자 단위로 계산하므로 반 블록·계단·울타리처럼 칸보다 작은 모양도 정확히 막는다)
 * @returns {boolean} 무언가에 부딪혔는지
 */
function moveAlongAxis(body, world, axis, amount) {
  if (amount === 0) {
    return false;
  }
  const axisName = ['x', 'y', 'z'][axis];
  const bodyBox = getBodyBox(body);
  let allowed = amount;
  for (const box of collectBlockBoxes(world, bodyBox, axis, amount)) {
    if (!overlapsOnOtherAxes(bodyBox, box, axis)) {
      continue;
    }
    if (amount > 0 && box[axis] >= bodyBox[axis + 3] - SKIN_BLOCKS) {
      allowed = Math.min(allowed, box[axis] - bodyBox[axis + 3] - SKIN_BLOCKS);
    } else if (amount < 0 && box[axis + 3] <= bodyBox[axis] + SKIN_BLOCKS) {
      allowed = Math.max(allowed, box[axis + 3] - bodyBox[axis] + SKIN_BLOCKS);
    }
  }
  // 이미 붙어 있으면 반대로 밀려나지 않게 0 에서 멈춘다
  allowed = amount > 0 ? Math.max(0, allowed) : Math.min(0, allowed);
  body.position[axisName] += allowed;
  return allowed !== amount;
}

/**
 * 옆으로 막혔을 때 낮은 턱(반 블록·계단)이면 올라선다: 위로 올렸다가 옆으로 가고 다시 내려 본다.
 * @returns {boolean} 올라서기에 성공했는지
 */
function tryStepUp(body, world, axis, amount) {
  if (body.stepHeight <= 0 || !body.isOnGround) {
    return false;
  }
  const axisName = ['x', 'y', 'z'][axis];
  const start = body.position.clone();
  moveAlongAxis(body, world, 1, body.stepHeight);
  const blocked = moveAlongAxis(body, world, axis, amount);
  moveAlongAxis(body, world, 1, -body.stepHeight - SKIN_BLOCKS);
  const moved = Math.abs(body.position[axisName] - start[axisName]);
  if (blocked && moved < SKIN_BLOCKS * 2) {
    body.position.copy(start);
    return false;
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
    if (moveAlongAxis(body, world, 1, velocity.y * stepDt)) {
      if (velocity.y < 0) {
        body.isOnGround = true;
      }
      velocity.y = 0;
    }
    for (const [axis, axisName] of [[0, 'x'], [2, 'z']]) {
      const amount = velocity[axisName] * stepDt;
      const start = body.position[axisName];
      if (moveAlongAxis(body, world, axis, amount)) {
        // 막힌 만큼 되돌려 턱 올라서기를 시도한다
        const remaining = amount - (body.position[axisName] - start);
        if (!tryStepUp(body, world, axis, remaining)) {
          body.hasHitWall = true;
          velocity[axisName] = 0;
        }
      }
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
