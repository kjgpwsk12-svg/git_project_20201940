/**
 * starfall.js
 * 역할: 새 차원 "별무리 군도". 보랏빛 하늘에 떠 있는 섬들과 보스(수정 골렘)가 사는 곳.
 * 사용처: world.js (지형 만들기), game.js (관문 이동·하늘·보스), mobs.js (생성)
 * 의존: config.js, noise.js
 *
 * 만드는 방법: 차원을 따로 만들지 않고, 원래 세상에서 아주 먼 동쪽(x 196000 이후)을 군도 지형으로 만든다.
 *   - 그래서 블록 저장·청크 불러오기·몹·빛 계산을 그대로 함께 쓴다. (세계 저장 형식도 그대로)
 *   - 관문(별빛 관문)을 우클릭하면 그곳으로 순간이동하고, 도착 섬의 관문으로 돌아온다.
 *
 * 지형
 *   - 섬: 노이즈 값이 큰 곳에 섬이 뜬다. 윗면은 수정 이끼, 아래는 별돌, 아래로 갈수록 뾰족해진다.
 *   - 도착 섬(반지름 9)과 보스 섬(반지름 16)은 항상 있고, 둘 사이를 별돌 다리가 잇는다.
 *   - 섬 위에 별빛 수정 기둥이 드문드문 솟아 빛을 낸다.
 *   - 섬 깊은 곳에 운석 광석이 드물게 박혀 있다 (녹이면 운석 파편 → 별철 주괴 → 별철 장비).
 */
import { CONFIG, BLOCK } from './config.js';
import { createNoise2D, hashPosition } from './noise.js';

const ARRIVAL_RADIUS = 9;
const ARENA_RADIUS = 16;
const ISLAND_THRESHOLD = 0.32;
const SPIRE_CHANCE = 0.006;
const CRYSTAL_ORE_CHANCE = 0.025;

/** 도착 섬 가운데·돌아가는 관문·보스 섬 가운데 (월드 좌표) */
export const STARFALL_POINTS = {
  arrival: { x: CONFIG.STARFALL_ORIGIN_X, z: CONFIG.STARFALL_ORIGIN_Z },
  returnGate: { x: CONFIG.STARFALL_ORIGIN_X, y: CONFIG.STARFALL_ISLAND_Y + 1, z: CONFIG.STARFALL_ORIGIN_Z - 3 },
  arena: { x: CONFIG.STARFALL_ORIGIN_X, z: CONFIG.STARFALL_ORIGIN_Z - CONFIG.STARFALL_ARENA_DISTANCE },
};

/** 월드 x 좌표가 군도 안인지 */
export function isInStarfall(x) {
  return x >= CONFIG.STARFALL_BOUNDARY_X;
}

/** 관문 블록이 돌아가는 관문(도착 섬에 있는 것)인지 — 부술 수 없다 */
export function isReturnGate(x, y, z) {
  const gate = STARFALL_POINTS.returnGate;
  return x === gate.x && y === gate.y && z === gate.z;
}

export class StarfallGenerator {
  constructor(seed) {
    this.seed = seed;
    this.islandNoise = createNoise2D(seed + 40);
    this.heightNoise = createNoise2D(seed + 41);
    this.detailNoise = createNoise2D(seed + 42);
  }

  /**
   * 기둥 하나의 섬 정보: 윗면 높이·두께 (섬이 없으면 null)
   * @returns {{top: number, thickness: number, isPlaza: boolean}|null}
   */
  getColumn(worldX, worldZ) {
    const { arrival, arena } = STARFALL_POINTS;
    const arrivalDistance = Math.hypot(worldX - arrival.x, worldZ - arrival.z);
    const arenaDistance = Math.hypot(worldX - arena.x, worldZ - arena.z);
    const baseY = CONFIG.STARFALL_ISLAND_Y;
    // 도착 섬·보스 섬: 평평한 광장
    if (arrivalDistance <= ARRIVAL_RADIUS || arenaDistance <= ARENA_RADIUS) {
      const edge = arrivalDistance <= ARRIVAL_RADIUS ? 1 - arrivalDistance / ARRIVAL_RADIUS : 1 - arenaDistance / ARENA_RADIUS;
      return { top: baseY, thickness: 3 + Math.round(edge * 12), isPlaza: true };
    }
    // 두 섬을 잇는 다리 (폭 3)
    const isOnBridge = Math.abs(worldX - arrival.x) <= 1 && worldZ < arrival.z && worldZ > arena.z;
    if (isOnBridge) {
      return { top: baseY, thickness: 1, isPlaza: true, isBridge: true };
    }
    const value = this.islandNoise(worldX * 0.022, worldZ * 0.022) + this.detailNoise(worldX * 0.09, worldZ * 0.09) * 0.18;
    if (value < ISLAND_THRESHOLD) {
      return null;
    }
    const strength = Math.min(1, (value - ISLAND_THRESHOLD) / 0.35);
    const top = baseY + Math.round(this.heightNoise(worldX * 0.03, worldZ * 0.03) * 6);
    return { top, thickness: 2 + Math.round(strength * 16), isPlaza: false };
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
        const column = this.getColumn(worldX, worldZ);
        if (!column) {
          continue;
        }
        const bottom = Math.max(1, column.top - column.thickness);
        for (let y = bottom; y <= column.top; y++) {
          let blockId = y === column.top && !column.isBridge ? BLOCK.CRYSTAL_GRASS : BLOCK.STARSTONE;
          // 섬 속에 별빛 수정이 박혀 있다
          if (blockId === BLOCK.STARSTONE && y < column.top - 1 && hashPosition(worldX * 31 + y, worldZ, this.seed + 43) < CRYSTAL_ORE_CHANCE) {
            blockId = BLOCK.STAR_CRYSTAL;
          } else if (blockId === BLOCK.STARSTONE && y < column.top - 3 && hashPosition(worldX * 17 - y, worldZ * 5 + y, this.seed + 46) < CONFIG.METEOR_ORE_CHANCE) {
            // 운석 광석: 섬 깊은 곳에만 (별철 장비의 재료)
            blockId = BLOCK.METEOR_ORE;
          }
          blocks[getLocalIndex(localX, y, localZ)] = blockId;
        }
        // 별빛 수정 기둥 (광장 밖의 섬에만)
        if (!column.isPlaza && hashPosition(worldX, worldZ, this.seed + 44) < SPIRE_CHANCE) {
          const height = 2 + Math.floor(hashPosition(worldZ, worldX, this.seed + 45) * 4);
          for (let y = column.top + 1; y <= Math.min(worldHeight - 1, column.top + height); y++) {
            blocks[getLocalIndex(localX, y, localZ)] = BLOCK.STAR_CRYSTAL;
          }
        }
      }
    }
    this.placeLandmarks(blocks, chunkX, chunkZ, { chunkSize, getLocalIndex });
    return blocks;
  }

  /** 돌아가는 관문과 보스 섬 둘레의 수정 기둥 8개 */
  placeLandmarks(blocks, chunkX, chunkZ, { chunkSize, getLocalIndex }) {
    const setIfInside = (x, y, z, blockId) => {
      const localX = x - chunkX * chunkSize;
      const localZ = z - chunkZ * chunkSize;
      if (localX >= 0 && localX < chunkSize && localZ >= 0 && localZ < chunkSize) {
        blocks[getLocalIndex(localX, y, localZ)] = blockId;
      }
    };
    const { returnGate, arena } = STARFALL_POINTS;
    setIfInside(returnGate.x, returnGate.y, returnGate.z, BLOCK.STAR_GATE);
    for (let index = 0; index < 8; index++) {
      // 반 칸씩 비켜 세워 다리 입구(남쪽)를 막지 않는다
      const angle = ((index + 0.5) / 8) * Math.PI * 2;
      const pillarX = Math.round(arena.x + Math.cos(angle) * (ARENA_RADIUS - 3));
      const pillarZ = Math.round(arena.z + Math.sin(angle) * (ARENA_RADIUS - 3));
      for (let y = CONFIG.STARFALL_ISLAND_Y + 1; y <= CONFIG.STARFALL_ISLAND_Y + 4; y++) {
        setIfInside(pillarX, y, pillarZ, y === CONFIG.STARFALL_ISLAND_Y + 4 ? BLOCK.STAR_CRYSTAL : BLOCK.STARSTONE);
      }
    }
  }
}
