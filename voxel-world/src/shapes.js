/**
 * shapes.js
 * 역할: 정육면체가 아닌 건축 블록(반 블록·계단·울타리·유리판·사다리·문)의 모양.
 *   모양은 "칸 안의 상자 여러 개"로 나타낸다. 상자 = [minX, minY, minZ, maxX, maxY, maxZ] (칸 기준 0~1)
 *   - 그리기 상자(getRenderBoxes): 화면에 그릴 모양
 *   - 충돌 상자(getCollisionBoxes): 몸이 부딪히는 모양 (울타리는 1.5칸 높이라 넘을 수 없다 — 마인크래프트와 같음)
 * 사용처: world.js (메시·충돌), physics.js (충돌), config.js (블록 정의)
 * 의존: 없음
 *
 * 방향(facing): 'n'(-z 북) · 'e'(+x 동) · 's'(+z 남) · 'w'(-x 서)
 *   계단: 높은 쪽이 facing 방향 / 사다리: facing 쪽 벽에 붙는다 / 문: 닫히면 facing 쪽 면에 선다
 */

export const FACINGS = ['n', 'e', 's', 'w'];
const PANEL_THICKNESS = 3 / 16;      // 문 두께
const LADDER_THICKNESS = 1 / 16;
const POST_MIN = 6 / 16;             // 울타리 기둥 (가운데 4/16)
const POST_MAX = 10 / 16;
const PANE_MIN = 7 / 16;             // 유리판 (가운데 2/16)
const PANE_MAX = 9 / 16;
const FENCE_COLLISION_HEIGHT = 1.5;
// 방향 → 이웃 칸 오프셋
export const FACING_OFFSETS = { n: [0, 0, -1], e: [1, 0, 0], s: [0, 0, 1], w: [-1, 0, 0] };

/**
 * 북쪽(n) 기준으로 만든 상자를 facing 방향으로 돌린다. (칸 가운데를 축으로 90도씩)
 * @param {number[]} box
 * @param {string} facing
 */
export function rotateBox([minX, minY, minZ, maxX, maxY, maxZ], facing) {
  switch (facing) {
    case 'e':
      return [1 - maxZ, minY, minX, 1 - minZ, maxY, maxX];
    case 's':
      return [1 - maxX, minY, 1 - maxZ, 1 - minX, maxY, 1 - minZ];
    case 'w':
      return [minZ, minY, 1 - maxX, maxZ, maxY, 1 - minX];
    default:
      return [minX, minY, minZ, maxX, maxY, maxZ];
  }
}

/** 북쪽 기준 모양들 */
const NORTH_STAIRS = [[0, 0, 0, 1, 0.5, 1], [0, 0.5, 0, 1, 1, 0.5]];
const NORTH_LADDER = [[0, 0, 0, 1, 1, LADDER_THICKNESS]];
const NORTH_DOOR_CLOSED = [[0, 0, 0, 1, 1, PANEL_THICKNESS]];
// 열린 문: 경첩을 축으로 90도 돌아 서쪽 면에 선다
const NORTH_DOOR_OPEN = [[0, 0, 0, PANEL_THICKNESS, 1, 1]];

/**
 * 울타리·유리판이 이어질 이웃 방향을 찾는다.
 * @param {(dx: number, dz: number) => boolean} connectsTo - 그 방향 이웃에 이어지는지
 */
function getConnections(connectsTo) {
  return FACINGS.filter((facing) => connectsTo(FACING_OFFSETS[facing][0], FACING_OFFSETS[facing][2]));
}

/** 울타리: 가운데 기둥 + 이어진 방향으로 가로대 두 줄 */
function getFenceBoxes(connections, height) {
  const boxes = [[POST_MIN, 0, POST_MIN, POST_MAX, height, POST_MAX]];
  const rails = height > 1 ? [[0, height]] : [[6 / 16, 9 / 16], [12 / 16, 15 / 16]];
  for (const facing of connections) {
    for (const [railMinY, railMaxY] of rails) {
      const thin = height > 1 ? [POST_MIN, POST_MAX] : [7 / 16, 9 / 16];
      boxes.push(rotateBox([thin[0], railMinY, 0, thin[1], railMaxY, POST_MIN], facing));
    }
  }
  return boxes;
}

/** 유리판: 이어진 방향으로 얇은 판. 이어진 곳이 없으면 십자 모양 */
function getPaneBoxes(connections) {
  const sides = connections.length > 0 ? connections : FACINGS;
  const boxes = [[PANE_MIN, 0, PANE_MIN, PANE_MAX, 1, PANE_MAX]];
  for (const facing of sides) {
    boxes.push(rotateBox([PANE_MIN, 0, 0, PANE_MAX, 1, PANE_MIN], facing));
  }
  return boxes;
}

// ----- 레드스톤 부품 (바닥에만 붙는다, 방향 없음) -----
const PX = 1 / 16;
/** 상자에 그 상자만의 텍스처를 붙인다 (레버 손잡이처럼 다른 재질인 부분) */
function withTile(box, tile) {
  return Object.assign(box, { tile });
}

/** 레드스톤 가루: 가운데 점 + 이어진 방향으로 줄. 이어진 곳이 없으면 십자, 한쪽만 이어지면 곧은 줄 */
function getDustBoxes(connections) {
  let sides = connections;
  if (connections.length === 0) {
    sides = FACINGS;
  } else if (connections.length === 1) {
    const opposite = FACINGS[(FACINGS.indexOf(connections[0]) + 2) % 4];
    sides = [connections[0], opposite];
  }
  const boxes = [[6 * PX, 0, 6 * PX, 10 * PX, PX, 10 * PX]];
  for (const facing of sides) {
    boxes.push(rotateBox([6 * PX, 0, 0, 10 * PX, PX, 6 * PX], facing));
  }
  return boxes;
}

/** 레버: 조약돌 받침 + 손잡이 (꺼짐: 북쪽으로 기울어짐 / 켜짐: 남쪽) */
function getLeverBoxes(isPowered) {
  const handleZ = isPowered ? [9 * PX, 11 * PX] : [5 * PX, 7 * PX];
  return [
    [5 * PX, 0, 4 * PX, 11 * PX, 3 * PX, 12 * PX],
    withTile([7 * PX, 3 * PX, handleZ[0], 9 * PX, 10 * PX, handleZ[1]], 'lever-handle'),
  ];
}

function getRedstoneBoxes(info, connectsTo) {
  switch (info.shape) {
    case 'dust':
      return getDustBoxes(getConnections(connectsTo));
    case 'lever':
      return getLeverBoxes(info.isPowered);
    case 'button':
      // 눌리면 납작해진다
      return [[5 * PX, 0, 6 * PX, 11 * PX, (info.isPowered ? 1 : 2) * PX, 10 * PX]];
    case 'plate':
      return [[PX, 0, PX, 15 * PX, (info.isPowered ? 0.5 : 1) * PX, 15 * PX]];
    default:
      return null;
  }
}

/**
 * 블록 모양의 상자 목록
 * @param {object} info - BLOCK_INFO 항목 (shape, facing, isOpen)
 * @param {(dx: number, dz: number) => boolean} connectsTo - 울타리·유리판 이웃 확인
 * @param {boolean} isCollision - true 면 충돌 상자 (울타리는 1.5칸 높이)
 */
function getBoxes(info, connectsTo, isCollision) {
  switch (info.shape) {
    case 'slab':
      return [[0, 0, 0, 1, 0.5, 1]];
    case 'stairs':
      return NORTH_STAIRS.map((box) => rotateBox(box, info.facing));
    case 'ladder':
      return NORTH_LADDER.map((box) => rotateBox(box, info.facing));
    case 'door':
      return (info.isOpen ? NORTH_DOOR_OPEN : NORTH_DOOR_CLOSED).map((box) => rotateBox(box, info.facing));
    case 'fence':
      return getFenceBoxes(getConnections(connectsTo), isCollision ? FENCE_COLLISION_HEIGHT : 1);
    case 'pane':
      return getPaneBoxes(getConnections(connectsTo));
    case 'dust':
    case 'lever':
    case 'button':
    case 'plate':
      return getRedstoneBoxes(info, connectsTo);
    default:
      return [[0, 0, 0, 1, 1, 1]];
  }
}

export function getRenderBoxes(info, connectsTo) {
  return getBoxes(info, connectsTo, false);
}

/** 충돌 상자. 사다리는 지나갈 수 있어 상자가 없다 (대신 올라간다) */
export function getCollisionBoxes(info, connectsTo) {
  if (info.shape === 'ladder' || info.isPassable) {
    return [];
  }
  return getBoxes(info, connectsTo, true);
}

/**
 * 시선 방향(카메라 앞쪽 벡터)을 가장 가까운 동서남북으로 바꾼다.
 * @param {{x: number, z: number}} direction
 */
export function getFacingFromDirection(direction) {
  if (Math.abs(direction.x) > Math.abs(direction.z)) {
    return direction.x > 0 ? 'e' : 'w';
  }
  return direction.z > 0 ? 's' : 'n';
}

/** 칸 면 방향(조준한 면의 법선) → facing. 위·아래 면이면 null */
export function getFacingFromNormal([normalX, , normalZ]) {
  if (normalX === 1) {
    return 'w';
  }
  if (normalX === -1) {
    return 'e';
  }
  if (normalZ === 1) {
    return 'n';
  }
  if (normalZ === -1) {
    return 's';
  }
  return null;
}
