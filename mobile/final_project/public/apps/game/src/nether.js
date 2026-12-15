/**
 * nether.js
 * 역할: 네더 지형. 지옥암 동굴, 용암 바다, 천장에 매달린 발광석, 영혼 모래 골짜기, 지옥 벽돌 요새.
 * 사용처: world.js (지형 만들기), game.js (지옥문 이동·하늘), mobs.js (생성)
 * 의존: config.js, noise.js
 *
 * 만드는 방법: 별무리 군도처럼 따로 세계를 만들지 않고, 아주 먼 서쪽(x -196000 보다 서쪽)을 네더 지형으로 만든다.
 *   - 그래서 블록 저장·청크·몹·빛 계산을 그대로 함께 쓴다. (세계 저장 형식도 그대로)
 *   - 원래 세상 (x, z) ↔ 네더 (NETHER_ORIGIN_X + x/8, z/8). 네더에서 1칸 = 원래 세상 8칸 (마인크래프트와 같음)
 *
 * 지형 (세계 높이 64칸)
 *   - 바닥(높낮이가 있는 지옥암)과 두꺼운 천장 사이가 넓은 동굴이다. 천장이 하늘빛을 막아 어둡다.
 *   - 높이 12 아래의 빈 곳은 용암 바다, 군데군데 바닥과 천장을 잇는 기둥.
 *   - 요새: 80×80 칸마다 절반 확률로, 지옥 벽돌 방(가운데에 지옥 사마귀 밭)과 네 방향 다리.
 */
import { CONFIG, BLOCK, WHEAT_MAX_STAGE } from './config.js';
import { createNoise2D, hashPosition } from './noise.js';

const FORTRESS_CELL = 80;
const FORTRESS_CHANCE = 0.5;
const HALL_HALF = 7;
const BRIDGE_HALF = 2;
const BRIDGE_LENGTH = 30;
const QUARTZ_CHANCE = 0.03;
const GLOWSTONE_CHANCE = 0.018;

/** 월드 x 좌표가 네더 안인지 */
export function isInNether(x) {
  return x <= CONFIG.NETHER_BOUNDARY_X;
}

/** 원래 세상 좌표 → 네더 좌표 (마인크래프트처럼 8분의 1) */
export function toNetherPosition(x, z) {
  const limit = (CONFIG.NETHER_ORIGIN_X - CONFIG.NETHER_BOUNDARY_X) * -CONFIG.NETHER_SCALE - 64;
  const clampedX = Math.max(-limit, Math.min(limit, x));
  return { x: CONFIG.NETHER_ORIGIN_X + Math.floor(clampedX / CONFIG.NETHER_SCALE), z: Math.floor(z / CONFIG.NETHER_SCALE) };
}

/** 네더 좌표 → 원래 세상 좌표 */
export function toOverworldPosition(x, z) {
  return { x: (x - CONFIG.NETHER_ORIGIN_X) * CONFIG.NETHER_SCALE, z: z * CONFIG.NETHER_SCALE };
}

export class NetherGenerator {
  constructor(seed) {
    this.seed = seed;
    this.floorNoise = createNoise2D(seed + 60);
    this.ceilingNoise = createNoise2D(seed + 61);
    this.pillarNoise = createNoise2D(seed + 62);
    this.soulNoise = createNoise2D(seed + 63);
  }

  /**
   * (x, z) 에 가장 가까운 요새 가운데 (없으면 null). 80칸 격자마다 절반 확률로 하나.
   * @returns {{x: number, z: number}|null}
   */
  getFortressAt(worldX, worldZ) {
    const cellX = Math.floor(worldX / FORTRESS_CELL);
    const cellZ = Math.floor(worldZ / FORTRESS_CELL);
    if (hashPosition(cellX, cellZ, this.seed + 64) >= FORTRESS_CHANCE) {
      return null;
    }
    return { x: cellX * FORTRESS_CELL + FORTRESS_CELL / 2, z: cellZ * FORTRESS_CELL + FORTRESS_CELL / 2 };
  }

  /** 몹 생성용: (x, z) 가 요새(방·다리) 근처인지 */
  isNearFortress(worldX, worldZ, distance) {
    const fortress = this.getFortressAt(worldX, worldZ);
    return Boolean(fortress) && Math.hypot(worldX - fortress.x, worldZ - fortress.z) <= distance;
  }

  /**
   * 요새 안이면 그 칸의 블록 계획. (바닥·벽·지붕·밭) 요새가 아니면 null
   * @returns {{deck: number, wallTop: number, roof: boolean, isWart: boolean, isRail: boolean, isPillar: boolean}|null}
   */
  getFortressColumn(worldX, worldZ) {
    const fortress = this.getFortressAt(worldX, worldZ);
    if (!fortress) {
      return null;
    }
    const dx = worldX - fortress.x;
    const dz = worldZ - fortress.z;
    const absX = Math.abs(dx);
    const absZ = Math.abs(dz);
    if (absX <= HALL_HALF && absZ <= HALL_HALF) {
      const isWall = absX === HALL_HALF || absZ === HALL_HALF;
      // 벽 가운데의 문 (폭 3)
      const isDoor = isWall && (absX <= 1 || absZ <= 1);
      return {
        kind: 'hall',
        isWall: isWall && !isDoor,
        isDoor,
        isWart: absX <= 2 && absZ <= 2 && (absX > 0 || absZ > 0),
        isLight: absX === 0 && absZ === 0,
        isPillar: absX === HALL_HALF && absZ === HALL_HALF,
      };
    }
    const isNorthSouth = absX <= BRIDGE_HALF && absZ <= HALL_HALF + BRIDGE_LENGTH;
    const isEastWest = absZ <= BRIDGE_HALF && absX <= HALL_HALF + BRIDGE_LENGTH;
    if (isNorthSouth || isEastWest) {
      const side = isNorthSouth ? absX : absZ;
      const along = isNorthSouth ? absZ : absX;
      return { kind: 'bridge', isRail: side === BRIDGE_HALF, isPillar: side === 0 && along % 6 === 0 };
    }
    return null;
  }

  /** 지형 기둥: 바닥 높이·천장 아래 높이 (기둥이면 꽉 찬다) */
  getTerrain(worldX, worldZ) {
    const floorTop = 15 + Math.round(this.floorNoise(worldX * 0.03, worldZ * 0.03) * 6 + this.floorNoise(worldX * 0.11, worldZ * 0.11) * 2);
    const ceilingBottom = 46 + Math.round(this.ceilingNoise(worldX * 0.04, worldZ * 0.04) * 5);
    const isPillar = this.pillarNoise(worldX * 0.05, worldZ * 0.05) > 0.62;
    return { floorTop, ceilingBottom, isPillar };
  }

  /**
   * 청크 블록을 만든다. (world.js 가 저장된 변경을 그 뒤에 덮어쓴다)
   * @param {{chunkSize: number, worldHeight: number, getLocalIndex: Function}} layout
   */
  generate(chunkX, chunkZ, { chunkSize, worldHeight, getLocalIndex }) {
    const blocks = new Uint8Array(chunkSize * worldHeight * chunkSize);
    for (let localZ = 0; localZ < chunkSize; localZ++) {
      for (let localX = 0; localX < chunkSize; localX++) {
        const worldX = chunkX * chunkSize + localX;
        const worldZ = chunkZ * chunkSize + localZ;
        const set = (y, blockId) => {
          blocks[getLocalIndex(localX, y, localZ)] = blockId;
        };
        this.fillTerrainColumn(set, worldX, worldZ, worldHeight);
        const fortress = this.getFortressColumn(worldX, worldZ);
        if (fortress) {
          this.fillFortressColumn(set, fortress);
        }
      }
    }
    return blocks;
  }

  /** 지옥암 바닥·천장, 용암 바다, 영혼 모래, 석영 광석, 발광석 */
  fillTerrainColumn(set, worldX, worldZ, worldHeight) {
    const { floorTop, ceilingBottom, isPillar } = this.getTerrain(worldX, worldZ);
    const isSoulValley = this.soulNoise(worldX * 0.02, worldZ * 0.02) > 0.38;
    for (let y = 0; y < worldHeight; y++) {
      const isSolid = y <= floorTop || y >= ceilingBottom || isPillar;
      if (!isSolid) {
        if (y <= CONFIG.NETHER_LAVA_LEVEL) {
          set(y, BLOCK.LAVA);
        }
        continue;
      }
      let blockId = BLOCK.NETHERRACK;
      if (y === 0 || y === worldHeight - 1) {
        blockId = BLOCK.OBSIDIAN; // 맨 아래·맨 위는 뚫리지 않게 (흑요석)
      } else if (isSoulValley && !isPillar && y >= floorTop - 2 && y <= floorTop && floorTop > CONFIG.NETHER_LAVA_LEVEL) {
        blockId = BLOCK.SOUL_SAND;
      } else if (hashPosition(worldX * 13 + y, worldZ * 7 - y, this.seed + 65) < QUARTZ_CHANCE) {
        blockId = BLOCK.QUARTZ_ORE;
      }
      set(y, blockId);
    }
    // 천장에 매달린 발광석 덩어리 (1~3칸)
    if (!isPillar && hashPosition(worldX, worldZ, this.seed + 66) < GLOWSTONE_CHANCE) {
      const length = 1 + Math.floor(hashPosition(worldZ, worldX, this.seed + 67) * 3);
      for (let y = ceilingBottom; y > ceilingBottom - 1 - length && y > floorTop + 2; y--) {
        set(y, BLOCK.GLOWSTONE);
      }
    }
  }

  /** 요새: 지옥 벽돌 바닥(높이 26)과 그 위를 비운 방·다리 */
  fillFortressColumn(set, fortress) {
    const deck = CONFIG.NETHER_FORTRESS_Y;
    if (fortress.kind === 'hall') {
      const roof = deck + 5;
      set(deck, fortress.isWart ? BLOCK.SOUL_SAND : BLOCK.NETHER_BRICK);
      for (let y = deck + 1; y < roof; y++) {
        const isDoorGap = fortress.isDoor && y <= deck + 3;
        set(y, fortress.isWall || (fortress.isDoor && !isDoorGap) ? BLOCK.NETHER_BRICK : BLOCK.AIR);
      }
      if (fortress.isWart) {
        set(deck + 1, BLOCK.NETHER_WART_STAGE_0 + WHEAT_MAX_STAGE);
      }
      set(roof, fortress.isLight ? BLOCK.GLOWSTONE : BLOCK.NETHER_BRICK);
    } else {
      set(deck, BLOCK.NETHER_BRICK);
      set(deck + 1, fortress.isRail ? BLOCK.NETHER_BRICK : BLOCK.AIR);
      for (let y = deck + 2; y <= deck + 4; y++) {
        set(y, BLOCK.AIR);
      }
    }
    // 받침 기둥: 바닥까지 내려간다
    if (fortress.isPillar) {
      for (let y = 1; y < deck; y++) {
        set(y, BLOCK.NETHER_BRICK);
      }
    }
  }
}
