/**
 * biomes.js
 * 역할: 바이옴(지역 종류) 정하기와 바이옴별 나무·장식 모양.
 *   평원(참나무) · 사막(선인장) · 툰드라(눈·얼음·가문비나무) · 정글(큰 정글나무·수박) · 버섯섬(균사체·큰 버섯) · 바다
 * 사용처: world.js
 * 의존: config.js
 *
 * 바이옴은 큰 노이즈 두 개(온도·습도)로 정한다. 같은 시드면 항상 같은 자리에 같은 바이옴이 생긴다.
 * 버섯섬은 깊은 바다 한가운데에 드물게 솟아오른 섬이다.
 */
import { CONFIG, BLOCK } from './config.js';

export const BIOME = {
  plains: { label: '평원' },
  desert: { label: '사막' },
  tundra: { label: '툰드라' },
  jungle: { label: '정글' },
  mushroom: { label: '버섯섬' },
  ocean: { label: '바다' },
};

// 바이옴을 가르는 노이즈 기준값
const TUNDRA_MAX_TEMPERATURE = -0.35;
const JUNGLE_MIN_TEMPERATURE = 0.1;
const JUNGLE_MIN_HUMIDITY = 0.25;
const HUMIDITY_SCALE_BLOCKS = 240;
const MUSHROOM_SCALE_BLOCKS = 200;
// 바이옴마다 나무가 자랄 확률 (칸마다)
const TREE_CHANCE_BY_BIOME = { plains: CONFIG.TREE_CHANCE, jungle: 0.05, tundra: 0.018, mushroom: 0.008 };
const MELON_CHANCE = 0.006;
const SMALL_MUSHROOM_CHANCE = 0.03;

/**
 * 버섯섬이 솟아오르는 정도 0~1 (바다 깊은 곳 + 버섯 노이즈가 높은 곳)
 * @param {number} oceanShape - 0(땅) ~ 1(깊은 바다)
 * @param {number} mushroomValue - 버섯 노이즈 -1~1
 */
export function getMushroomIslandAmount(oceanShape, mushroomValue) {
  const islandNoise = Math.min(1, Math.max(0, (mushroomValue - 0.45) / 0.12));
  // 땅에서 충분히 먼 깊은 바다에서만 (바닷가 옆에 붙어 생기지 않게)
  const deepOcean = Math.min(1, Math.max(0, (oceanShape - 0.85) / 0.15));
  return islandNoise * deepOcean;
}

/**
 * 바이옴 이름을 고른다.
 * @param {{surfaceHeight: number, temperature: number, humidity: number, islandAmount: number, isDesert: boolean}} info
 */
export function pickBiome({ surfaceHeight, temperature, humidity, islandAmount, isDesert }) {
  if (islandAmount > 0.5 && surfaceHeight > CONFIG.SEA_LEVEL_BLOCKS) {
    return 'mushroom';
  }
  if (surfaceHeight <= CONFIG.SEA_LEVEL_BLOCKS) {
    return 'ocean';
  }
  if (isDesert) {
    return 'desert';
  }
  if (temperature < TUNDRA_MAX_TEMPERATURE) {
    return 'tundra';
  }
  if (temperature > JUNGLE_MIN_TEMPERATURE && humidity > JUNGLE_MIN_HUMIDITY) {
    return 'jungle';
  }
  return 'plains';
}

/** 물이 얼 만큼 추운 곳인지 (툰드라 바다는 수면이 얼음) */
export function isFreezingTemperature(temperature) {
  return temperature < TUNDRA_MAX_TEMPERATURE;
}

export const BIOME_NOISE_SCALE = { humidity: HUMIDITY_SCALE_BLOCKS, mushroom: MUSHROOM_SCALE_BLOCKS };

/** 이 바이옴의 땅 맨 위 블록 (없으면 null → 원래 규칙: 모래·눈·잔디) */
export function getBiomeSurfaceBlock(biome) {
  if (biome === 'mushroom') {
    return BLOCK.MYCELIUM;
  }
  if (biome === 'tundra') {
    return BLOCK.SNOW;
  }
  return null;
}

/** 이 바이옴에서 칸마다 나무가 자랄 확률 */
export function getTreeChance(biome) {
  return TREE_CHANCE_BY_BIOME[biome] ?? 0;
}

/** 나무를 심을 수 있는 땅인지 */
export function isTreeSoil(blockId) {
  return blockId === BLOCK.GRASS || blockId === BLOCK.SNOW || blockId === BLOCK.MYCELIUM;
}

// ===== 바이옴별 나무 =====
// put(x, y, z, blockId): 빈칸이면 놓는다 / putSolid: 무조건 놓는다 (청크 안 좌표)

/** 가문비나무: 곧은 줄기에 아래가 넓은 원뿔 모양 잎 (툰드라) */
export function placeSpruceTree({ put, putSolid }, { localX, baseY, localZ }, random) {
  const trunkHeight = 6 + Math.floor(random() * 3);
  const topY = baseY + trunkHeight;
  if (topY + 1 >= CONFIG.WORLD_HEIGHT_BLOCKS) {
    return;
  }
  put(localX, topY + 1, localZ, BLOCK.SPRUCE_LEAVES);
  put(localX, topY, localZ, BLOCK.SPRUCE_LEAVES);
  // 위에서 아래로 반지름 1, 2 를 번갈아 넓혀 층층이 원뿔
  for (let layerY = topY - 1, layer = 0; layerY >= baseY + 2; layerY--, layer++) {
    const radius = layer % 2 === 0 ? 1 : Math.min(2, 1 + Math.floor(layer / 3));
    fillLeafDisc(put, localX, layerY, localZ, radius, BLOCK.SPRUCE_LEAVES);
  }
  for (let y = baseY; y < topY; y++) {
    putSolid(localX, y, localZ, BLOCK.SPRUCE_WOOD);
  }
}

/** 정글나무: 아주 높은 줄기, 넓고 빽빽한 잎 두 덩이 (정글) */
export function placeJungleTree({ put, putSolid }, { localX, baseY, localZ }, random) {
  const trunkHeight = 8 + Math.floor(random() * 4);
  const topY = baseY + trunkHeight;
  if (topY + 2 >= CONFIG.WORLD_HEIGHT_BLOCKS) {
    return;
  }
  for (let layerY = topY - 2; layerY <= topY + 1; layerY++) {
    const radius = layerY >= topY ? 2 : 3;
    fillLeafDisc(put, localX, layerY, localZ, radius, BLOCK.JUNGLE_LEAVES);
  }
  // 줄기 중간에 작은 잎 덩이
  fillLeafDisc(put, localX, baseY + Math.floor(trunkHeight / 2), localZ, 1, BLOCK.JUNGLE_LEAVES);
  for (let y = baseY; y < topY; y++) {
    putSolid(localX, y, localZ, BLOCK.JUNGLE_WOOD);
  }
}

/** 큰 빨간 버섯: 흰 줄기 + 넓고 둥근 빨간 갓 (버섯섬) */
export function placeGiantMushroom({ put, putSolid }, { localX, baseY, localZ }, random) {
  const stemHeight = 4 + Math.floor(random() * 2);
  const capY = baseY + stemHeight;
  if (capY + 1 >= CONFIG.WORLD_HEIGHT_BLOCKS) {
    return;
  }
  for (let y = baseY; y < capY; y++) {
    putSolid(localX, y, localZ, BLOCK.MUSHROOM_STEM);
  }
  // 갓 윗면: 5×5 에서 네 귀퉁이를 뺀다
  fillLeafDisc(put, localX, capY, localZ, 2, BLOCK.MUSHROOM_CAP, true);
  // 갓 테두리: 한 칸 아래 가장자리만
  for (let offsetZ = -2; offsetZ <= 2; offsetZ++) {
    for (let offsetX = -2; offsetX <= 2; offsetX++) {
      const isEdge = Math.abs(offsetX) === 2 || Math.abs(offsetZ) === 2;
      const isCorner = Math.abs(offsetX) === 2 && Math.abs(offsetZ) === 2;
      if (isEdge && !isCorner) {
        put(localX + offsetX, capY - 1, localZ + offsetZ, BLOCK.MUSHROOM_CAP);
      }
    }
  }
}

/** 한 층에 정사각형(반지름 radius) 잎을 깐다. 귀퉁이는 비울 수 있다. */
function fillLeafDisc(put, centerX, y, centerZ, radius, blockId, isCornerless = true) {
  for (let offsetZ = -radius; offsetZ <= radius; offsetZ++) {
    for (let offsetX = -radius; offsetX <= radius; offsetX++) {
      const isCorner = Math.abs(offsetX) === radius && Math.abs(offsetZ) === radius;
      if (isCornerless && isCorner && radius > 0) {
        continue;
      }
      put(centerX + offsetX, y, centerZ + offsetZ, blockId);
    }
  }
}

/**
 * 바이옴별 땅 위 장식 (나무 말고)
 * @returns {number|null} 그 칸 위에 놓을 블록 (없으면 null)
 */
export function pickBiomeDecoration(biome, topBlock, roll) {
  if (biome === 'mushroom' && topBlock === BLOCK.MYCELIUM && roll < SMALL_MUSHROOM_CHANCE) {
    return BLOCK.MUSHROOM_RED;
  }
  if (biome === 'jungle' && topBlock === BLOCK.GRASS && roll < MELON_CHANCE) {
    return BLOCK.MELON;
  }
  return null;
}
