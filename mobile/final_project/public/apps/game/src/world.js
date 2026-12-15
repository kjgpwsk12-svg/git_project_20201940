/**
 * world.js
 * 역할: 블록 데이터(청크) 생성·보관, 청크를 화면용 메시로 바꾸기, 블록 조준(레이캐스트).
 * 사용처: main.js, player.js, zombies.js, particles.js
 * 의존: three, config.js, noise.js, textures.js
 *
 * 핵심 아이디어
 * - 월드를 16×16 기둥(청크)으로 나누고, 블록 번호를 Uint8Array 한 줄에 담는다. (빠르고 메모리가 적다)
 * - 블록 하나마다 3D 물체를 만들면 수만 개가 되어 매우 느리다.
 *   PERF: 청크마다 "공기와 맞닿은 면"만 모아 메시 1개로 합친다. 땅속에 가려진 면은 아예 만들지 않는다.
 * - 면의 네 꼭짓점마다 주변 블록 수를 세어 어둡게 칠한다(앰비언트 오클루전). 모서리가 입체적으로 보인다.
 * - 면마다 앞 칸의 빛(하늘빛·블록빛, lighting.js)을 꼭짓점에 넣어 동굴은 어둡고 횃불 주변은 밝게 그린다.
 */
import * as THREE from 'three';
import { CONFIG, BLOCK, BLOCK_INFO, WHEAT_MAX_STAGE, isBlockSolid, isBlockOpaque, getBlockLiquid, isBlockTargetable } from './config.js';
import { createNoise2D, createRandom, hashPosition } from './noise.js';
import { StarfallGenerator, isInStarfall } from './starfall.js';
import { NetherGenerator, isInNether } from './nether.js';
import { getTileUvRange } from './textures.js';
import { VillagePlanner } from './village.js';
import { computeChunkLight, toShaderLight } from './lighting.js';
import { getRenderBoxes, getCollisionBoxes } from './shapes.js';
import {
  BIOME_NOISE_SCALE, getMushroomIslandAmount, pickBiome, getBiomeSurfaceBlock, getTreeChance, isTreeSoil,
  placeSpruceTree, placeJungleTree, placeGiantMushroom, pickBiomeDecoration, isFreezingTemperature,
} from './biomes.js';

const CHUNK_SIZE = CONFIG.CHUNK_SIZE_BLOCKS;
const WORLD_HEIGHT = CONFIG.WORLD_HEIGHT_BLOCKS;
// 모서리 그늘 단계별 밝기: 0 = 양옆이 다 막힘(가장 어두움), 3 = 트임(원래 밝기)
const AO_BRIGHTNESS = [0.5, 0.68, 0.84, 1];
const SEA_LEVEL = CONFIG.SEA_LEVEL_BLOCKS;
// 액체 윗면은 블록보다 조금 낮게 그린다 (찰랑거리는 수면 느낌)
const LIQUID_SURFACE_DROP = 0.12;
// 동굴 층: 높이 중심(baseY)·위아래 흔들림(amp)·굴 무늬 크기(scale). 맨 아래층은 다이아몬드 높이
const CAVE_LAYERS = [
  { baseY: 30, amp: 8, scale: 70 },
  { baseY: 18, amp: 5, scale: 60 },
  { baseY: 7, amp: 3, scale: 50 },
];
const CORAL_BLOCKS = [BLOCK.CORAL_RED, BLOCK.CORAL_YELLOW, BLOCK.CORAL_BLUE, BLOCK.CORAL_PINK];
// 바닷물이 흘러 들어올 때 처음 구멍에서 최대 몇 칸까지 퍼지는지 (동굴 전체가 잠기지 않도록 제한)
const WATER_FLOW_MAX_STEPS = 8;
const WATER_FLOW_MAX_QUEUE = 4000;
const SIDE_DIRECTIONS = [[1, 0, 0], [-1, 0, 0], [0, 0, 1], [0, 0, -1]];

// ===== 1. 좌표 도우미 (좌표 변환은 이 함수들로만 한다) =====

/**
 * 월드 블록 좌표를 청크 좌표로 바꾼다. 음수도 올바르게 내림 처리한다. (-1 → -1번 청크)
 * @param {number} worldValue - 월드 x 또는 z
 * @returns {number}
 */
export function getChunkCoord(worldValue) {
  return Math.floor(worldValue / CHUNK_SIZE);
}

/** 청크 좌표를 Map 키 문자열 "cx,cz"로 만든다. */
export function getChunkKey(chunkX, chunkZ) {
  return `${chunkX},${chunkZ}`;
}

/** 블록 좌표를 Map 키 문자열 "x,y,z"로 만든다. */
export function getBlockKey(x, y, z) {
  return `${x},${y},${z}`;
}

/** 청크 안 좌표(0~15, 높이, 0~15)를 Uint8Array 위치로 바꾼다. */
function getLocalIndex(localX, y, localZ) {
  return (y * CHUNK_SIZE + localZ) * CHUNK_SIZE + localX;
}

// ===== 2. 블록 면 정의 =====

/**
 * 정육면체 6면의 방향·꼭짓점·UV. 꼭짓점 순서는 바깥에서 봤을 때 반시계 방향(앞면)이 되도록 맞췄다.
 * tileKey: BLOCK_INFO.tiles 의 top/side/bottom 중 어느 텍스처를 쓸지
 */
const FACES = [
  { dir: [-1, 0, 0], tileKey: 'side', corners: [[0, 1, 0, 0, 1], [0, 0, 0, 0, 0], [0, 1, 1, 1, 1], [0, 0, 1, 1, 0]] },
  { dir: [1, 0, 0], tileKey: 'side', corners: [[1, 1, 1, 0, 1], [1, 0, 1, 0, 0], [1, 1, 0, 1, 1], [1, 0, 0, 1, 0]] },
  { dir: [0, -1, 0], tileKey: 'bottom', corners: [[1, 0, 1, 1, 0], [0, 0, 1, 0, 0], [1, 0, 0, 1, 1], [0, 0, 0, 0, 1]] },
  { dir: [0, 1, 0], tileKey: 'top', corners: [[0, 1, 1, 1, 1], [1, 1, 1, 0, 1], [0, 1, 0, 1, 0], [1, 1, 0, 0, 0]] },
  // 앞·뒤(±z) 면은 front 텍스처가 있으면 그것을 쓴다 (작업대·화로)
  { dir: [0, 0, -1], tileKey: 'front', corners: [[1, 0, 0, 0, 0], [0, 0, 0, 1, 0], [1, 1, 0, 0, 1], [0, 1, 0, 1, 1]] },
  { dir: [0, 0, 1], tileKey: 'front', corners: [[0, 0, 1, 0, 0], [1, 0, 1, 1, 0], [0, 1, 1, 0, 1], [1, 1, 1, 1, 1]] },
];

// 모양 블록(반 블록·계단 등)용: 면마다 텍스처 가로(u)·세로(v)가 따라가는 축과 뒤집힘을 미리 찾아 둔다
for (const face of FACES) {
  const findAxis = (flagIndex) => {
    for (const axis of [0, 1, 2]) {
      if (face.dir[axis] !== 0) {
        continue;
      }
      if (face.corners.every((corner) => corner[axis] === corner[flagIndex])) {
        return { axis, isFlipped: false };
      }
      if (face.corners.every((corner) => corner[axis] === 1 - corner[flagIndex])) {
        return { axis, isFlipped: true };
      }
    }
    return { axis: 0, isFlipped: false };
  };
  face.uMap = findAxis(3);
  face.vMap = findAxis(4);
}

// 각 꼭짓점의 그늘 계산에 필요한 이웃 칸 3개(옆1, 옆2, 대각선)의 상대 위치를 미리 계산해 둔다
for (const face of FACES) {
  const tangentAxes = [0, 1, 2].filter((axis) => face.dir[axis] === 0);
  face.aoOffsets = face.corners.map((corner) => {
    const sideA = [...face.dir];
    const sideB = [...face.dir];
    sideA[tangentAxes[0]] += corner[tangentAxes[0]] * 2 - 1;
    sideB[tangentAxes[1]] += corner[tangentAxes[1]] * 2 - 1;
    const diagonal = [...face.dir];
    diagonal[tangentAxes[0]] += corner[tangentAxes[0]] * 2 - 1;
    diagonal[tangentAxes[1]] += corner[tangentAxes[1]] * 2 - 1;
    return [sideA, sideB, diagonal];
  });
}

// ===== 3. World 클래스 =====

export class World {
  /**
   * @param {THREE.Scene} scene - 청크 메시를 올릴 장면
   * @param {THREE.Material} material - 모든 청크가 같이 쓰는 블록 재질
   * @param {Map<string, Map<string, number>>} changedBlocksByChunk - 저장된 블록 변경 (청크 키 → 블록 키 → 블록 번호)
   * @param {number} seed - 세계 시드. 같은 시드면 같은 지형·광맥·나무
   * @param {THREE.Material} [waterMaterial] - 반투명 물 재질 (없으면 블록 재질)
   */
  constructor(scene, material, changedBlocksByChunk, seed, waterMaterial = material) {
    this.scene = scene;
    this.material = material;
    this.waterMaterial = waterMaterial;
    this.changedBlocksByChunk = changedBlocksByChunk;
    this.seed = seed;
    this.chunks = new Map();
    this.hillNoise = createNoise2D(seed);
    this.starfall = new StarfallGenerator(seed);
    this.nether = new NetherGenerator(seed);
    this.mountainNoise = createNoise2D(seed + 1);
    this.oceanNoise = createNoise2D(seed + 2);
    this.desertNoise = createNoise2D(seed + 3);
    this.caveNoise = createNoise2D(seed + 4);
    this.caveHeightNoise = createNoise2D(seed + 5);
    // 바이옴: 습도와 버섯섬 노이즈 (온도는 사막 노이즈를 함께 쓴다)
    this.humidityNoise = createNoise2D(seed + 6);
    this.mushroomNoise = createNoise2D(seed + 7);
    // 바닷물 흐름: 부순 자리 옆에 바닷물이 있으면 한 칸씩 채운다
    this.waterFlowQueue = [];
    this.waterFlowTimerSec = 0;
    this.villagePlanner = new VillagePlanner(seed, (x, z) => this.getTerrainHeight(x, z));
    // 블록이 바뀔 때 부를 함수 (main.js 가 저장 예약 함수를 넣는다)
    this.onBlockChanged = null;
    // 바다 한가운데에서 시작하지 않도록, 원점에서 가까운 마른 땅을 시작 지점으로 정한다
    this.spawnPoint = this.findSpawnPoint();
  }

  /**
   * 원점에서 나선형으로 넓혀 가며 바다가 아닌 땅을 찾는다. (지형 계산만 쓰므로 청크가 없어도 된다)
   * @returns {{x: number, z: number}}
   */
  findSpawnPoint() {
    for (let radius = 0; radius <= 256; radius += 4) {
      const stepCount = Math.max(1, Math.floor(radius / 2));
      for (let step = 0; step < stepCount; step++) {
        const angle = (step / stepCount) * Math.PI * 2;
        const x = Math.round(Math.cos(angle) * radius);
        const z = Math.round(Math.sin(angle) * radius);
        const height = this.getTerrainHeight(x, z);
        if (height > SEA_LEVEL + 1 && height < CONFIG.SNOW_MIN_HEIGHT_BLOCKS) {
          return { x: x + 0.5, z: z + 0.5 };
        }
      }
    }
    return { x: 0.5, z: 0.5 };
  }

  // ----- 3-1. 지형 계산 -----

  /**
   * (x, z) 위치의 지표면 높이(가장 위 블록의 y)를 계산한다.
   * 큰 노이즈로 산맥 위치를 정하고, 작은 노이즈로 언덕 굴곡을 더한다.
   */
  getTerrainHeight(x, z) {
    const hillScale = CONFIG.TERRAIN_HILL_SCALE_BLOCKS;
    const hill =
      this.hillNoise(x / hillScale, z / hillScale) * 0.7 +
      this.hillNoise(x / (hillScale / 3), z / (hillScale / 3)) * 0.3;
    const mountainScale = CONFIG.TERRAIN_MOUNTAIN_SCALE_BLOCKS;
    const mountainValue = (this.mountainNoise(x / mountainScale, z / mountainScale) + 1) / 2;
    // 0.35 아래는 평지, 그 위부터 가파르게 솟도록 곡선을 준다
    const mountainShape = Math.pow(Math.max(0, mountainValue - 0.35) / 0.65, 1.5);
    // 바다: 큰 노이즈가 낮은 곳은 땅을 깊이 내린다 (바닷가는 완만하게)
    const oceanScale = CONFIG.OCEAN_SCALE_BLOCKS;
    const oceanValue = this.oceanNoise(x / oceanScale, z / oceanScale);
    const oceanShape = THREE.MathUtils.clamp((-oceanValue - 0.1) / 0.35, 0, 1);
    // 산 위에는 거친 바위 느낌을 조금 더한다
    const roughness = mountainShape * this.hillNoise(x / 9, z / 9) * 3;
    const landHeight =
      CONFIG.TERRAIN_BASE_HEIGHT_BLOCKS +
      hill * CONFIG.TERRAIN_HILL_HEIGHT_BLOCKS +
      (mountainShape * CONFIG.TERRAIN_MOUNTAIN_HEIGHT_BLOCKS + roughness) * (1 - oceanShape) -
      oceanShape * CONFIG.OCEAN_DEPTH_BLOCKS;
    // 버섯섬: 깊은 바다 한가운데에 낮고 둥근 섬이 솟는다
    const islandAmount = getMushroomIslandAmount(oceanShape, this.getMushroomValue(x, z));
    const islandHeight = SEA_LEVEL + 2 + hill * 1.5;
    const height = landHeight + (islandHeight - landHeight) * islandAmount;
    return THREE.MathUtils.clamp(Math.floor(height), 1, WORLD_HEIGHT - 10);
  }

  getMushroomValue(x, z) {
    const scale = BIOME_NOISE_SCALE.mushroom;
    return this.mushroomNoise(x / scale, z / scale);
  }

  /** 온도 노이즈 (-1 추움 ~ 1 더움). 사막 노이즈와 같은 값을 쓴다 */
  getTemperature(x, z) {
    const scale = CONFIG.DESERT_SCALE_BLOCKS;
    return this.desertNoise(x / scale, z / scale);
  }

  /**
   * (x, z) 기둥의 바이옴 이름: 'plains' | 'desert' | 'tundra' | 'jungle' | 'mushroom' | 'ocean'
   * @param {number} [surfaceHeight] - 이미 계산했으면 넘긴다 (다시 계산하지 않게)
   */
  getBiome(x, z, surfaceHeight = this.getTerrainHeight(x, z)) {
    const oceanValue = this.oceanNoise(x / CONFIG.OCEAN_SCALE_BLOCKS, z / CONFIG.OCEAN_SCALE_BLOCKS);
    const oceanShape = THREE.MathUtils.clamp((-oceanValue - 0.1) / 0.35, 0, 1);
    const humidityScale = BIOME_NOISE_SCALE.humidity;
    return pickBiome({
      surfaceHeight,
      temperature: this.getTemperature(x, z),
      humidity: this.humidityNoise(x / humidityScale, z / humidityScale),
      islandAmount: getMushroomIslandAmount(oceanShape, this.getMushroomValue(x, z)),
      isDesert: this.isDesert(x, z, surfaceHeight),
    });
  }

  /** 사막 지역인지 (온도 노이즈가 높은 곳. 산 위는 제외) */
  isDesert(x, z, surfaceHeight) {
    const scale = CONFIG.DESERT_SCALE_BLOCKS;
    return this.desertNoise(x / scale, z / scale) > CONFIG.DESERT_THRESHOLD && surfaceHeight < CONFIG.SNOW_MIN_HEIGHT_BLOCKS - 6;
  }

  /**
   * 지표면 높이에 따라 맨 위 블록 종류를 고른다. (물가·사막은 모래, 높으면 눈, 깊은 바다 밑은 가끔 자갈)
   */
  getSurfaceBlock(surfaceHeight, x = 0, z = 0, biome = null) {
    // 깊은 바다 밑: 노이즈로 자갈 "밭"을 만든다 (칸마다 따로 정하면 바둑판처럼 보인다)
    if (surfaceHeight < SEA_LEVEL - 3 && this.desertNoise(x / 14 + 500, z / 14 + 500) > 0.25) {
      return BLOCK.GRAVEL;
    }
    // 버섯섬은 균사체, 툰드라는 눈 (바닷가 모래보다 먼저)
    const biomeBlock = getBiomeSurfaceBlock(biome);
    if (biomeBlock !== null && (biome === 'mushroom' || surfaceHeight > CONFIG.SAND_MAX_HEIGHT_BLOCKS)) {
      return biomeBlock;
    }
    if (surfaceHeight <= CONFIG.SAND_MAX_HEIGHT_BLOCKS || this.isDesert(x, z, surfaceHeight)) {
      return BLOCK.SAND;
    }
    if (surfaceHeight >= CONFIG.SNOW_MIN_HEIGHT_BLOCKS) {
      return BLOCK.SNOW;
    }
    return BLOCK.GRASS;
  }

  /**
   * 청크 하나의 블록 데이터를 만든다: 지형 → 나무 → 저장된 변경 사항 적용.
   * @returns {Uint8Array}
   */
  generateChunkBlocks(chunkX, chunkZ) {
    // 먼 동쪽은 별무리 군도 (떠 있는 섬들)
    if (isInNether(chunkX * CHUNK_SIZE)) {
      const netherBlocks = this.nether.generate(chunkX, chunkZ, { chunkSize: CHUNK_SIZE, worldHeight: WORLD_HEIGHT, getLocalIndex });
      this.applySavedChanges(netherBlocks, chunkX, chunkZ);
      return netherBlocks;
    }
    if (isInStarfall(chunkX * CHUNK_SIZE)) {
      const starfallBlocks = this.starfall.generate(chunkX, chunkZ, { chunkSize: CHUNK_SIZE, worldHeight: WORLD_HEIGHT, getLocalIndex });
      this.applySavedChanges(starfallBlocks, chunkX, chunkZ);
      return starfallBlocks;
    }
    const blocks = new Uint8Array(CHUNK_SIZE * WORLD_HEIGHT * CHUNK_SIZE);
    const surfaceHeights = new Int32Array(CHUNK_SIZE * CHUNK_SIZE);
    // 기둥마다 바이옴을 한 번만 계산해 나무·장식에서 다시 쓴다
    const biomes = new Array(CHUNK_SIZE * CHUNK_SIZE);

    for (let localZ = 0; localZ < CHUNK_SIZE; localZ++) {
      for (let localX = 0; localX < CHUNK_SIZE; localX++) {
        const worldX = chunkX * CHUNK_SIZE + localX;
        const worldZ = chunkZ * CHUNK_SIZE + localZ;
        const surfaceHeight = this.getTerrainHeight(worldX, worldZ);
        surfaceHeights[localZ * CHUNK_SIZE + localX] = surfaceHeight;
        const biome = this.getBiome(worldX, worldZ, surfaceHeight);
        biomes[localZ * CHUNK_SIZE + localX] = biome;
        const surfaceBlock = this.getSurfaceBlock(surfaceHeight, worldX, worldZ, biome);
        // 모래·자갈 지역은 아래도 같은 블록, 나머지는 흙. 더 깊은 곳은 돌
        const underBlock = surfaceBlock === BLOCK.SAND || surfaceBlock === BLOCK.GRAVEL ? surfaceBlock : BLOCK.DIRT;
        for (let y = 0; y <= surfaceHeight; y++) {
          let blockId = BLOCK.STONE;
          if (y === surfaceHeight) {
            blockId = surfaceBlock;
          } else if (y > surfaceHeight - CONFIG.DIRT_DEPTH_BLOCKS) {
            blockId = underBlock;
          }
          blocks[getLocalIndex(localX, y, localZ)] = blockId;
        }
        // 바다·호수: 해수면보다 낮은 땅 위는 물로 채운다
        for (let y = surfaceHeight + 1; y <= SEA_LEVEL; y++) {
          blocks[getLocalIndex(localX, y, localZ)] = BLOCK.WATER;
        }
        // 추운 곳의 바다는 수면이 언다
        if (surfaceHeight < SEA_LEVEL && isFreezingTemperature(this.getTemperature(worldX, worldZ))) {
          blocks[getLocalIndex(localX, SEA_LEVEL, localZ)] = BLOCK.ICE;
        }
      }
    }

    this.placeOres(blocks, chunkX, chunkZ);
    this.carveCaves(blocks, surfaceHeights, chunkX, chunkZ);
    this.plantTrees(blocks, surfaceHeights, chunkX, chunkZ, biomes);
    this.placeDecorations(blocks, surfaceHeights, chunkX, chunkZ, biomes);
    this.placeTreasure(blocks, surfaceHeights, chunkX, chunkZ);
    // 마을: 이 청크에 걸친 집·밭·길만 놓는다 (월드 좌표 → 청크 안이면 놓기)
    this.villagePlanner.applyToChunk(chunkX, chunkZ, (x, y, z, blockId) => {
      const localX = x - chunkX * CHUNK_SIZE;
      const localZ = z - chunkZ * CHUNK_SIZE;
      if (localX >= 0 && localX < CHUNK_SIZE && localZ >= 0 && localZ < CHUNK_SIZE && y > 0 && y < WORLD_HEIGHT) {
        blocks[getLocalIndex(localX, y, localZ)] = blockId;
      }
    });
    this.applySavedChanges(blocks, chunkX, chunkZ);
    return blocks;
  }

  /**
   * 돌 속에 석탄·철 광맥을 심는다. 광맥 하나는 시작점에서 한 칸씩 무작위로 뻗어 나가며 돌만 바꾼다.
   * 청크 좌표로 만든 시드를 쓰므로 같은 청크는 항상 같은 광맥이 나온다.
   */
  placeOres(blocks, chunkX, chunkZ) {
    const random = createRandom(Math.floor(hashPosition(chunkX, chunkZ, this.seed + 99) * 2 ** 31));
    const veinTypes = [
      { blockId: BLOCK.COAL_ORE, count: CONFIG.COAL_VEINS_PER_CHUNK, size: CONFIG.COAL_VEIN_SIZE_BLOCKS, maxY: WORLD_HEIGHT - 1 },
      { blockId: BLOCK.IRON_ORE, count: CONFIG.IRON_VEINS_PER_CHUNK, size: CONFIG.IRON_VEIN_SIZE_BLOCKS, maxY: CONFIG.IRON_MAX_HEIGHT_BLOCKS },
      { blockId: BLOCK.GOLD_ORE, count: CONFIG.GOLD_VEINS_PER_CHUNK, size: CONFIG.GOLD_VEIN_SIZE_BLOCKS, maxY: CONFIG.GOLD_MAX_HEIGHT_BLOCKS },
      { blockId: BLOCK.DIAMOND_ORE, count: CONFIG.DIAMOND_VEINS_PER_CHUNK, size: CONFIG.DIAMOND_VEIN_SIZE_BLOCKS, maxY: CONFIG.DIAMOND_MAX_HEIGHT_BLOCKS },
      // 맨 뒤에 붙여서 예전 광맥 위치는 그대로 둔다
      { blockId: BLOCK.REDSTONE_ORE, count: CONFIG.REDSTONE_VEINS_PER_CHUNK, size: CONFIG.REDSTONE_VEIN_SIZE_BLOCKS, maxY: CONFIG.REDSTONE_MAX_HEIGHT_BLOCKS },
      { blockId: BLOCK.EMERALD_ORE, count: CONFIG.EMERALD_ATTEMPTS_PER_CHUNK, size: 1, maxY: CONFIG.EMERALD_MAX_HEIGHT_BLOCKS },
    ];
    const directions = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]];
    for (const vein of veinTypes) {
      for (let veinIndex = 0; veinIndex < vein.count; veinIndex++) {
        let x = Math.floor(random() * CHUNK_SIZE);
        let y = 1 + Math.floor(random() * (vein.maxY - 1));
        let z = Math.floor(random() * CHUNK_SIZE);
        for (let step = 0; step < vein.size; step++) {
          const index = getLocalIndex(x, y, z);
          if (blocks[index] === BLOCK.STONE) {
            blocks[index] = vein.blockId;
          }
          const [stepX, stepY, stepZ] = directions[Math.floor(random() * directions.length)];
          x = THREE.MathUtils.clamp(x + stepX, 0, CHUNK_SIZE - 1);
          y = THREE.MathUtils.clamp(y + stepY, 1, vein.maxY);
          z = THREE.MathUtils.clamp(z + stepZ, 0, CHUNK_SIZE - 1);
        }
      }
    }
  }

  /**
   * 동굴을 판다. 층마다 2D 노이즈 값이 0 근처인 "가는 띠"를 따라 구불구불한 굴이 생기고,
   * 굴의 높이는 또 다른 노이즈로 천천히 오르내린다. 칸마다 계산하므로 청크 경계에서도 굴이 이어진다.
   * - 맨 아래층(다이아몬드 높이)의 바닥 근처는 용암 웅덩이가 된다.
   * - 바다 밑·바닷가에서는 파지 않는다 (물이 굴로 쏟아지는 것을 막는다)
   */
  carveCaves(blocks, surfaceHeights, chunkX, chunkZ) {
    for (let localZ = 0; localZ < CHUNK_SIZE; localZ++) {
      for (let localX = 0; localX < CHUNK_SIZE; localX++) {
        const surfaceHeight = surfaceHeights[localZ * CHUNK_SIZE + localX];
        if (surfaceHeight <= SEA_LEVEL + 3) {
          continue;
        }
        const worldX = chunkX * CHUNK_SIZE + localX;
        const worldZ = chunkZ * CHUNK_SIZE + localZ;
        CAVE_LAYERS.forEach((layer, layerIndex) => {
          const offset = layerIndex * 1000;
          const tunnelValue = Math.abs(this.caveNoise((worldX + offset) / layer.scale, (worldZ - offset) / layer.scale));
          if (tunnelValue >= CONFIG.CAVE_TUNNEL_WIDTH) {
            return;
          }
          // 바닷가 바로 옆이면 파지 않는다 (이웃 칸이 바다인지 지형 계산으로 확인)
          const isNearSea = [[3, 0], [-3, 0], [0, 3], [0, -3]].some(
            ([offsetX, offsetZ]) => this.getTerrainHeight(worldX + offsetX, worldZ + offsetZ) <= SEA_LEVEL + 1,
          );
          if (isNearSea) {
            return;
          }
          const centerY = Math.round(layer.baseY + this.caveHeightNoise((worldX + offset) / 90, (worldZ + offset) / 90) * layer.amp);
          // 띠 한가운데는 높게(3칸), 가장자리는 낮게(2칸) 파서 굴 단면이 둥글게 보인다
          const topY = centerY + (tunnelValue < CONFIG.CAVE_TUNNEL_WIDTH * 0.5 ? 2 : 1);
          for (let y = Math.max(1, centerY - 1); y <= Math.min(topY, surfaceHeight); y++) {
            const index = getLocalIndex(localX, y, localZ);
            if (blocks[index] === BLOCK.WATER) {
              continue;
            }
            blocks[index] = y <= CONFIG.LAVA_MAX_HEIGHT_BLOCKS ? BLOCK.LAVA : BLOCK.AIR;
          }
        });
      }
    }
  }

  /**
   * 잔디 위에 나무를 심는다.
   * NOTE: 잎이 옆 청크로 넘어가지 않도록 청크 가장자리 2칸 안쪽에만 심는다.
   * (넘어가면 옆 청크를 만들 때 잎 일부가 잘려 보인다)
   */
  plantTrees(blocks, surfaceHeights, chunkX, chunkZ, biomes) {
    // 정글나무 잎은 반지름 3 이라 가장자리 3칸 안쪽에만 심는다
    const margin = 3;
    const builders = this.createTreeBuilders(blocks);
    for (let localZ = margin; localZ < CHUNK_SIZE - margin; localZ++) {
      for (let localX = margin; localX < CHUNK_SIZE - margin; localX++) {
        const worldX = chunkX * CHUNK_SIZE + localX;
        const worldZ = chunkZ * CHUNK_SIZE + localZ;
        const surfaceHeight = surfaceHeights[localZ * CHUNK_SIZE + localX];
        const biome = biomes[localZ * CHUNK_SIZE + localX];
        const isSoil = isTreeSoil(blocks[getLocalIndex(localX, surfaceHeight, localZ)]);
        if (!isSoil || hashPosition(worldX, worldZ, this.seed) >= getTreeChance(biome)) {
          continue;
        }
        // 마을 땅에는 나무를 심지 않는다 (집·길을 가리지 않게)
        if (this.villagePlanner.isInVillage(worldX, worldZ)) {
          continue;
        }
        // 나무마다 모양(줄기 길이·잎 귀퉁이)이 달라지도록 위치로 만든 난수를 쓴다
        const treeRandom = createRandom(Math.floor(hashPosition(worldZ, worldX, this.seed + 7) * 2 ** 31));
        const spot = { localX, baseY: surfaceHeight + 1, localZ };
        if (biome === 'tundra') {
          placeSpruceTree(builders, spot, treeRandom);
        } else if (biome === 'jungle') {
          placeJungleTree(builders, spot, treeRandom);
        } else if (biome === 'mushroom') {
          placeGiantMushroom(builders, spot, treeRandom);
        } else {
          this.placeTree(blocks, spot, treeRandom);
        }
      }
    }
  }

  /** 바이옴 나무 함수(biomes.js)가 쓸 블록 놓기 도우미: put = 빈칸에만, putSolid = 무조건 */
  createTreeBuilders(blocks) {
    const isInside = (x, y, z) => x >= 0 && x < CHUNK_SIZE && z >= 0 && z < CHUNK_SIZE && y > 0 && y < WORLD_HEIGHT;
    return {
      put: (x, y, z, blockId) => {
        if (isInside(x, y, z) && blocks[getLocalIndex(x, y, z)] === BLOCK.AIR) {
          blocks[getLocalIndex(x, y, z)] = blockId;
        }
      },
      putSolid: (x, y, z, blockId) => {
        if (isInside(x, y, z)) {
          blocks[getLocalIndex(x, y, z)] = blockId;
        }
      },
    };
  }

  /**
   * 참나무 모양 나무를 놓는다. (마인크래프트 참나무와 같은 구조)
   *   줄기 4~6칸, 잎은 위에서 4층:
   *   - 아래 두 층: 5×5, 네 귀퉁이는 50% 확률로 비움
   *   - 위 두 층: 3×3, 맨 위층은 귀퉁이를 비운 십자 모양
   * 이미 블록이 있는 칸은 덮어쓰지 않고, 잎이 생겨도 줄기는 맨 위층 바로 아래까지 이어진다.
   */
  placeTree(blocks, { localX, baseY, localZ }, random) {
    const trunkHeight = 4 + Math.floor(random() * 3);
    const topY = baseY + trunkHeight;   // 잎의 맨 위층
    if (topY >= WORLD_HEIGHT) {
      return;
    }
    for (let layerY = topY - 3; layerY <= topY; layerY++) {
      const layerFromTop = topY - layerY;
      const radius = layerFromTop >= 2 ? 2 : 1;
      for (let offsetZ = -radius; offsetZ <= radius; offsetZ++) {
        for (let offsetX = -radius; offsetX <= radius; offsetX++) {
          const isCorner = Math.abs(offsetX) === radius && Math.abs(offsetZ) === radius;
          const isTopLayer = layerFromTop === 0;
          // 맨 위층은 십자, 나머지 층 귀퉁이는 절반 확률로 비워 자연스럽게
          if (isCorner && (isTopLayer || random() < 0.5)) {
            continue;
          }
          const index = getLocalIndex(localX + offsetX, layerY, localZ + offsetZ);
          if (blocks[index] === BLOCK.AIR) {
            blocks[index] = BLOCK.LEAVES;
          }
        }
      }
    }
    for (let y = baseY; y < topY; y++) {
      blocks[getLocalIndex(localX, y, localZ)] = BLOCK.WOOD;
    }
  }

  /**
   * 땅 위·물속 장식: 풀과 꽃, 사막의 선인장, 바다 밑 해초와 산호.
   * 칸마다 시드로 정한 값(hashPosition)을 쓰므로 같은 세계는 항상 같은 자리에 같은 장식이 생긴다.
   */
  placeDecorations(blocks, surfaceHeights, chunkX, chunkZ, biomes) {
    for (let localZ = 0; localZ < CHUNK_SIZE; localZ++) {
      for (let localX = 0; localX < CHUNK_SIZE; localX++) {
        const worldX = chunkX * CHUNK_SIZE + localX;
        const worldZ = chunkZ * CHUNK_SIZE + localZ;
        const topY = surfaceHeights[localZ * CHUNK_SIZE + localX];
        if (topY + 3 >= WORLD_HEIGHT) {
          continue;
        }
        const topBlock = blocks[getLocalIndex(localX, topY, localZ)];
        const aboveIndex = getLocalIndex(localX, topY + 1, localZ);
        const above = blocks[aboveIndex];
        const roll = hashPosition(worldX, worldZ, this.seed + 11);
        const pick = hashPosition(worldZ, worldX, this.seed + 13);

        if (above === BLOCK.WATER) {
          // 바다 밑: 물이 2칸 이상 깊으면 해초, 4칸 이상이면 가끔 산호 블록
          const isDeepEnough = blocks[getLocalIndex(localX, topY + 2, localZ)] === BLOCK.WATER;
          const isReefDepth = topY <= SEA_LEVEL - 4;
          if (isReefDepth && roll < CONFIG.CORAL_CHANCE) {
            blocks[aboveIndex] = CORAL_BLOCKS[Math.floor(pick * CORAL_BLOCKS.length)];
          } else if (isDeepEnough && (topBlock === BLOCK.SAND || topBlock === BLOCK.GRAVEL) && roll < CONFIG.CORAL_CHANCE + CONFIG.SEAGRASS_CHANCE) {
            blocks[aboveIndex] = BLOCK.SEAGRASS;
          }
          continue;
        }
        if (above !== BLOCK.AIR) {
          continue;
        }
        // 사탕수수: 물과 맞닿은 모래·잔디·흙 위에 1~3칸
        const isCaneSoil = topBlock === BLOCK.SAND || topBlock === BLOCK.GRASS || topBlock === BLOCK.DIRT;
        if (isCaneSoil && roll > 1 - CONFIG.SUGAR_CANE_CHANCE && this.isNextToWaterInChunk(blocks, localX, topY, localZ)) {
          const caneHeight = 1 + Math.floor(pick * CONFIG.SUGAR_CANE_MAX_HEIGHT);
          for (let y = topY + 1; y <= topY + caneHeight; y++) {
            blocks[getLocalIndex(localX, y, localZ)] = BLOCK.SUGAR_CANE;
          }
          continue;
        }
        // 바이옴 장식: 버섯섬의 작은 버섯, 정글의 수박
        const biomeDecoration = pickBiomeDecoration(biomes[localZ * CHUNK_SIZE + localX], topBlock, roll);
        if (biomeDecoration !== null) {
          blocks[aboveIndex] = biomeDecoration;
          continue;
        }
        if (topBlock === BLOCK.SAND && topY > SEA_LEVEL + 1 && roll < CONFIG.CACTUS_CHANCE) {
          // 선인장 1~3칸 (옆에 다른 블록이 없는 사막 모래 위)
          const cactusHeight = 1 + Math.floor(pick * 3);
          for (let y = topY + 1; y <= topY + cactusHeight; y++) {
            blocks[getLocalIndex(localX, y, localZ)] = BLOCK.CACTUS;
          }
        } else if (topBlock === BLOCK.GRASS && roll < CONFIG.FLOWER_CHANCE + CONFIG.TALL_GRASS_CHANCE) {
          if (this.villagePlanner.isInVillage(worldX, worldZ)) {
            continue;
          }
          const isFlower = roll < CONFIG.FLOWER_CHANCE;
          // 꽃: 빨강 40% · 노랑 40% · 파랑(수레국화) 20%
          blocks[aboveIndex] = isFlower ? (pick < 0.4 ? BLOCK.FLOWER_RED : pick < 0.8 ? BLOCK.FLOWER_YELLOW : BLOCK.FLOWER_BLUE) : BLOCK.TALL_GRASS;
        }
      }
    }
  }

  /**
   * 청크마다 낮은 확률로 보물 상자를 묻는다: 청크 가운데가 바다면 바다 밑, 아니면 깊은 동굴 바닥.
   */
  placeTreasure(blocks, surfaceHeights, chunkX, chunkZ) {
    if (hashPosition(chunkX, chunkZ, this.seed + 77) >= CONFIG.TREASURE_CHANCE_PER_CHUNK) {
      return;
    }
    const localX = 4 + Math.floor(hashPosition(chunkZ, chunkX, this.seed + 78) * 8);
    const localZ = 4 + Math.floor(hashPosition(chunkX, chunkZ, this.seed + 79) * 8);
    const topY = surfaceHeights[localZ * CHUNK_SIZE + localX];
    const aboveIndex = getLocalIndex(localX, topY + 1, localZ);
    if (getBlockLiquid(blocks[aboveIndex]) === 'water') {
      blocks[aboveIndex] = BLOCK.TREASURE_CHEST;
      return;
    }
    // 동굴 바닥: 아래는 단단하고 그 칸은 비어 있는 곳 (지표에서 4칸 이상 아래)
    for (let y = 2; y < topY - 4; y++) {
      const index = getLocalIndex(localX, y, localZ);
      if (blocks[index] === BLOCK.AIR && isBlockSolid(blocks[getLocalIndex(localX, y - 1, localZ)])) {
        blocks[index] = BLOCK.TREASURE_CHEST;
        return;
      }
    }
  }

  /** localStorage 에서 불러온, 플레이어가 바꾼 블록을 청크 데이터에 덮어쓴다. */
  applySavedChanges(blocks, chunkX, chunkZ) {
    const changedBlocks = this.changedBlocksByChunk.get(getChunkKey(chunkX, chunkZ));
    if (!changedBlocks) {
      return;
    }
    for (const [blockKey, blockId] of changedBlocks) {
      const [x, y, z] = blockKey.split(',').map(Number);
      blocks[getLocalIndex(x - chunkX * CHUNK_SIZE, y, z - chunkZ * CHUNK_SIZE)] = blockId;
    }
  }

  // ----- 3-2. 블록 읽기·쓰기 -----

  /**
   * 월드 좌표의 블록 번호를 돌려준다. 아직 만들지 않은 청크는 공기로 본다.
   * NOTE: y < 0 은 뚫을 수 없는 바닥으로 보고 돌을 돌려준다.
   */
  getBlock(x, y, z) {
    if (y < 0) {
      return BLOCK.STONE;
    }
    if (y >= WORLD_HEIGHT) {
      return BLOCK.AIR;
    }
    const chunkX = getChunkCoord(x);
    const chunkZ = getChunkCoord(z);
    const chunk = this.chunks.get(getChunkKey(chunkX, chunkZ));
    if (!chunk) {
      return BLOCK.AIR;
    }
    return chunk.blocks[getLocalIndex(x - chunkX * CHUNK_SIZE, y, z - chunkZ * CHUNK_SIZE)];
  }

  /** 그 칸에 블록이 있어 지나갈 수 없는지. (밀 같은 작물은 지나갈 수 있다) */
  isSolid(x, y, z) {
    return isBlockSolid(this.getBlock(x, y, z));
  }

  /** 그 칸의 액체: 'water' | 'lava' | null (실수 좌표도 받는다) */
  getLiquid(x, y, z) {
    if (y < 0) {
      return null;
    }
    return getBlockLiquid(this.getBlock(Math.floor(x), Math.floor(y), Math.floor(z)));
  }

  // ----- 바닷물 흐름 -----

  /**
   * 해수면 아래 칸이 비었는데 옆이나 위가 물이면, 잠시 뒤 물이 흘러 들어오도록 예약한다.
   * NOTE: 실제 마인크래프트처럼 물 높이를 계산하지 않고 "바닷물이 빈칸을 채운다"만 단순하게 따라 했다.
   */
  queueWaterCheck(x, y, z, steps = 0) {
    if (y > SEA_LEVEL || y < 1 || this.waterFlowQueue.length >= WATER_FLOW_MAX_QUEUE) {
      return;
    }
    this.waterFlowQueue.push({ x, y, z, steps });
  }

  /** 예약된 칸을 조금씩 물로 채우고, 채운 칸 둘레(옆·아래)를 다시 예약한다. */
  updateWaterFlow(dt) {
    this.waterFlowTimerSec += dt;
    if (this.waterFlowTimerSec < CONFIG.WATER_FLOW_INTERVAL_SEC || this.waterFlowQueue.length === 0) {
      return;
    }
    this.waterFlowTimerSec = 0;
    const batch = this.waterFlowQueue.splice(0, CONFIG.WATER_FLOW_CELLS_PER_STEP);
    for (const { x, y, z, steps } of batch) {
      if (this.getBlock(x, y, z) !== BLOCK.AIR || !this.isChunkLoaded(x, z)) {
        continue;
      }
      const hasWaterNeighbor = [[0, 1, 0], ...SIDE_DIRECTIONS].some(
        ([offsetX, offsetY, offsetZ]) => this.getLiquid(x + offsetX, y + offsetY, z + offsetZ) === 'water',
      );
      if (!hasWaterNeighbor) {
        continue;
      }
      this.setBlock(x, y, z, BLOCK.WATER, { isFlow: true });
      if (steps >= WATER_FLOW_MAX_STEPS) {
        continue;
      }
      for (const [offsetX, offsetY, offsetZ] of [[0, -1, 0], ...SIDE_DIRECTIONS]) {
        if (this.getBlock(x + offsetX, y + offsetY, z + offsetZ) === BLOCK.AIR) {
          this.queueWaterCheck(x + offsetX, y + offsetY, z + offsetZ, steps + 1);
        }
      }
    }
  }

  /**
   * 심은 밀을 키운다. 밀은 항상 플레이어가 심은 것이라 "바꾼 블록" 기록에 들어 있으므로 거기서 찾는다.
   * 1초마다 밀 하나하나가 CROP_GROWTH_CHANCE_PER_SEC 확률로 한 단계 자란다.
   */
  /** 청크 안에서 (x, y, z) 의 동서남북 칸 중 물이 있는지 (사탕수수 자리) */
  isNextToWaterInChunk(blocks, localX, y, localZ) {
    return [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([offsetX, offsetZ]) => {
      const x = localX + offsetX;
      const z = localZ + offsetZ;
      return x >= 0 && x < CHUNK_SIZE && z >= 0 && z < CHUNK_SIZE && blocks[getLocalIndex(x, y, z)] === BLOCK.WATER;
    });
  }

  /** 사탕수수를 놓을 수 있는 자리인지: 아래가 사탕수수이거나, 물과 맞닿은 모래·흙·잔디 */
  canSugarCaneStay(x, y, z) {
    const below = this.getBlock(x, y - 1, z);
    if (below === BLOCK.SUGAR_CANE) {
      return true;
    }
    if (below !== BLOCK.SAND && below !== BLOCK.GRASS && below !== BLOCK.DIRT) {
      return false;
    }
    return [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([offsetX, offsetZ]) => this.getLiquid(x + offsetX + 0.5, y - 1 + 0.5, z + offsetZ + 0.5) === 'water');
  }

  updateCrops(dt) {
    this.cropTimerSec = (this.cropTimerSec ?? 0) + dt;
    if (this.cropTimerSec < 1) {
      return;
    }
    this.cropTimerSec -= 1;
    const growing = [];
    const caneTops = [];
    for (const [chunkKey, changedBlocks] of this.changedBlocksByChunk) {
      if (!this.chunks.has(chunkKey)) {
        continue;
      }
      for (const [blockKey, blockId] of changedBlocks) {
        const stage = BLOCK_INFO[blockId]?.cropStage;
        if (stage !== undefined && stage < WHEAT_MAX_STAGE && Math.random() < CONFIG.CROP_GROWTH_CHANCE_PER_SEC) {
          growing.push([blockKey, blockId]);
        } else if (blockId === BLOCK.SUGAR_CANE && Math.random() < CONFIG.SUGAR_CANE_GROWTH_CHANCE_PER_SEC) {
          caneTops.push(blockKey);
        }
      }
    }
    // 반복 중에 기록을 바꾸지 않도록 모아 두었다가 한 번에 키운다
    for (const [blockKey, blockId] of growing) {
      const [x, y, z] = blockKey.split(',').map(Number);
      this.setBlock(x, y, z, blockId + 1);
    }
    // 사탕수수: 맨 위 칸 위로 한 칸씩, 3칸까지 자란다 (심은 사탕수수만)
    for (const blockKey of caneTops) {
      const [x, y, z] = blockKey.split(',').map(Number);
      let height = 1;
      while (this.getBlock(x, y - height, z) === BLOCK.SUGAR_CANE) {
        height++;
      }
      if (height < CONFIG.SUGAR_CANE_MAX_HEIGHT && this.getBlock(x, y + 1, z) === BLOCK.AIR) {
        this.setBlock(x, y + 1, z, BLOCK.SUGAR_CANE);
      }
    }
  }

  /** 월드 좌표 (x, z)가 들어 있는 청크 데이터가 준비되었는지. (안 됐으면 물리 계산을 멈춘다) */
  isChunkLoaded(x, z) {
    return this.chunks.has(getChunkKey(getChunkCoord(Math.floor(x)), getChunkCoord(Math.floor(z))));
  }

  /**
   * 블록을 바꾸고, 변경 기록을 남기고, 다시 그려야 할 청크를 표시한다.
   * @returns {boolean} 바꾸기에 성공했는지
   */
  setBlock(x, y, z, blockId, { isFlow = false } = {}) {
    if (y < 0 || y >= WORLD_HEIGHT) {
      return false;
    }
    const chunkX = getChunkCoord(x);
    const chunkZ = getChunkCoord(z);
    const chunkKey = getChunkKey(chunkX, chunkZ);
    const chunk = this.chunks.get(chunkKey);
    if (!chunk) {
      return false;
    }
    const localX = x - chunkX * CHUNK_SIZE;
    const localZ = z - chunkZ * CHUNK_SIZE;
    const previousId = chunk.blocks[getLocalIndex(localX, y, localZ)];
    chunk.blocks[getLocalIndex(localX, y, localZ)] = blockId;

    // 저장용 변경 기록 (변경된 블록만 저장한다)
    if (!this.changedBlocksByChunk.has(chunkKey)) {
      this.changedBlocksByChunk.set(chunkKey, new Map());
    }
    this.changedBlocksByChunk.get(chunkKey).set(getBlockKey(x, y, z), blockId);

    // 경계에 있는 블록이면 옆 청크의 면·그늘도 바뀌므로 같이 다시 그린다
    for (let offsetZ = -1; offsetZ <= 1; offsetZ++) {
      for (let offsetX = -1; offsetX <= 1; offsetX++) {
        const isTouchingX = offsetX === 0 || (offsetX === -1 && localX === 0) || (offsetX === 1 && localX === CHUNK_SIZE - 1);
        const isTouchingZ = offsetZ === 0 || (offsetZ === -1 && localZ === 0) || (offsetZ === 1 && localZ === CHUNK_SIZE - 1);
        const neighbor = this.chunks.get(getChunkKey(chunkX + offsetX, chunkZ + offsetZ));
        if (isTouchingX && isTouchingZ && neighbor) {
          neighbor.needsUrgentMesh = true;
        } else if (neighbor && this.isWithinLightReach(localX, localZ, offsetX, offsetZ)) {
          // 빛(횃불·그림자)은 옆 청크까지 번지므로 가까운 옆 청크도 조금 뒤에 다시 그린다
          neighbor.needsMesh = true;
        }
      }
    }
    this.onBlockChanged?.(x, y, z, blockId, previousId);
    // 해수면 아래 블록을 비우면 옆의 바닷물이 흘러 들어온다
    if (blockId === BLOCK.AIR && !isFlow) {
      this.queueWaterCheck(x, y, z);
    }
    return true;
  }

  /** 청크 안 위치(localX, localZ)의 빛이 offset 방향 옆 청크까지 닿는지 */
  isWithinLightReach(localX, localZ, offsetX, offsetZ) {
    const reach = CONFIG.LIGHT_MARGIN_BLOCKS;
    const isNearX = offsetX === 0 || (offsetX === -1 && localX < reach) || (offsetX === 1 && localX >= CHUNK_SIZE - reach);
    const isNearZ = offsetZ === 0 || (offsetZ === -1 && localZ < reach) || (offsetZ === 1 && localZ >= CHUNK_SIZE - reach);
    return isNearX && isNearZ;
  }

  /**
   * 그 칸의 빛 [하늘빛, 블록빛] (0~15). 아직 메시를 만들지 않은 청크는 하늘빛 15로 본다.
   * (적이 어두운 곳에만 생기게 할 때 쓴다)
   */
  getLightAt(x, y, z) {
    const chunkX = getChunkCoord(x);
    const chunkZ = getChunkCoord(z);
    const chunk = this.chunks.get(getChunkKey(chunkX, chunkZ));
    if (!chunk?.skyLight || y < 0 || y >= WORLD_HEIGHT) {
      return [y < 0 ? 0 : CONFIG.MAX_LIGHT_LEVEL, 0];
    }
    const index = getLocalIndex(x - chunkX * CHUNK_SIZE, y, z - chunkZ * CHUNK_SIZE);
    return [chunk.skyLight[index], chunk.blockLight[index]];
  }

  /**
   * (x, z) 기둥에서 서 있을 수 있는 높이(가장 위 블록의 윗면 y)를 찾는다.
   * @returns {number|null} 청크가 없으면 null
   */
  getSurfaceHeight(x, z) {
    if (!this.isChunkLoaded(x, z)) {
      return null;
    }
    for (let y = WORLD_HEIGHT - 1; y >= 0; y--) {
      if (this.isSolid(Math.floor(x), y, Math.floor(z))) {
        return y + 1;
      }
    }
    return 0;
  }

  // ----- 3-3. 청크 불러오기·정리 -----

  /** 청크 데이터를 만들어 등록한다. (메시는 나중에 따로 만든다) */
  createChunk(chunkX, chunkZ) {
    const chunk = {
      chunkX,
      chunkZ,
      blocks: this.generateChunkBlocks(chunkX, chunkZ),
      mesh: null,
      needsMesh: true,
      needsUrgentMesh: false,
    };
    this.chunks.set(getChunkKey(chunkX, chunkZ), chunk);
    return chunk;
  }

  /** 8방향 이웃 청크 데이터가 모두 있는지. (있어야 경계 면과 그늘을 정확히 계산할 수 있다) */
  hasAllNeighbors(chunk) {
    for (let offsetZ = -1; offsetZ <= 1; offsetZ++) {
      for (let offsetX = -1; offsetX <= 1; offsetX++) {
        if (!this.chunks.has(getChunkKey(chunk.chunkX + offsetX, chunk.chunkZ + offsetZ))) {
          return false;
        }
      }
    }
    return true;
  }

  /**
   * 매 프레임 호출: 플레이어 주변 청크를 만들고, 메시를 만들고, 먼 청크를 정리한다.
   * PERF: 한 프레임에 만드는 청크 수를 제한해 이동 중에도 화면이 멈추지 않게 한다.
   *
   * @param {number} playerX
   * @param {number} playerZ
   * @param {boolean} isInitialLoad - true면 제한 없이 한 번에 모두 만든다 (시작 화면용)
   */
  update(playerX, playerZ, isInitialLoad = false) {
    const centerX = getChunkCoord(Math.floor(playerX));
    const centerZ = getChunkCoord(Math.floor(playerZ));
    const renderDistance = CONFIG.RENDER_DISTANCE_CHUNKS;
    const buildLimit = isInitialLoad ? Infinity : CONFIG.CHUNKS_BUILT_PER_FRAME;

    // 1) 데이터: 그리는 범위보다 1칸 넓게 준비한다 (경계 계산용)
    const missingChunks = [];
    for (let offsetZ = -renderDistance - 1; offsetZ <= renderDistance + 1; offsetZ++) {
      for (let offsetX = -renderDistance - 1; offsetX <= renderDistance + 1; offsetX++) {
        if (!this.chunks.has(getChunkKey(centerX + offsetX, centerZ + offsetZ))) {
          missingChunks.push({ chunkX: centerX + offsetX, chunkZ: centerZ + offsetZ, distance: offsetX * offsetX + offsetZ * offsetZ });
        }
      }
    }
    // 가까운 청크부터 만든다
    missingChunks.sort((first, second) => first.distance - second.distance);
    // 데이터 생성은 메시보다 가벼우므로 2배까지 허용
    for (const missing of missingChunks.slice(0, buildLimit * 2)) {
      this.createChunk(missing.chunkX, missing.chunkZ);
    }

    // 2) 메시: 원 모양 범위 안, 이웃이 준비된 청크만
    const meshCandidates = [];
    for (const chunk of this.chunks.values()) {
      const offsetX = chunk.chunkX - centerX;
      const offsetZ = chunk.chunkZ - centerZ;
      const distance = offsetX * offsetX + offsetZ * offsetZ;
      const isInRange = distance <= (renderDistance + 0.5) * (renderDistance + 0.5);
      if (chunk.needsUrgentMesh && chunk.mesh) {
        // 블록을 바꾼 청크는 즉시 다시 그린다 (기다리면 반응이 늦어 보인다)
        this.buildChunkMesh(chunk);
      } else if (chunk.needsMesh && isInRange && this.hasAllNeighbors(chunk)) {
        meshCandidates.push({ chunk, distance });
      }
    }
    meshCandidates.sort((first, second) => first.distance - second.distance);
    for (const candidate of meshCandidates.slice(0, buildLimit)) {
      this.buildChunkMesh(candidate.chunk);
    }

    // 3) 정리: 충분히 멀어진 청크는 메모리에서 지운다 (바꾼 블록은 changedBlocksByChunk 에 남아 있다)
    for (const [chunkKey, chunk] of this.chunks) {
      const isFar = Math.max(Math.abs(chunk.chunkX - centerX), Math.abs(chunk.chunkZ - centerZ)) > renderDistance + 2;
      if (isFar) {
        this.removeChunkMesh(chunk);
        this.chunks.delete(chunkKey);
      }
    }
  }

  /** 청크 메시를 장면에서 빼고 GPU 메모리를 돌려준다. */
  removeChunkMesh(chunk) {
    if (!chunk.mesh) {
      return;
    }
    this.scene.remove(chunk.mesh);
    chunk.mesh.geometry.dispose();
    chunk.mesh = null;
    if (chunk.waterMesh) {
      this.scene.remove(chunk.waterMesh);
      chunk.waterMesh.geometry.dispose();
      chunk.waterMesh = null;
    }
  }

  // ----- 3-4. 메시 만들기 -----

  /** 청크 안 좌표로 블록을 읽는다. 청크 밖이면 월드에서 읽는다. (안쪽은 빠른 길) */
  getBlockAround(chunk, localX, y, localZ) {
    if (y < 0) {
      return BLOCK.STONE;
    }
    if (y >= WORLD_HEIGHT) {
      return BLOCK.AIR;
    }
    if (localX >= 0 && localX < CHUNK_SIZE && localZ >= 0 && localZ < CHUNK_SIZE) {
      return chunk.blocks[getLocalIndex(localX, y, localZ)];
    }
    return this.getBlock(chunk.chunkX * CHUNK_SIZE + localX, y, chunk.chunkZ * CHUNK_SIZE + localZ);
  }

  /** 청크의 보이는 면만 모아 메시 하나를 만든다. (기존 메시는 교체) */
  buildChunkMesh(chunk) {
    const positions = [];
    const normals = [];
    const uvs = [];
    const colors = [];
    const indices = [];
    const lights = [];
    // 물은 반투명 재질로 따로 그려야 해서 버퍼를 나눈다
    const waterBuffers = { positions: [], normals: [], uvs: [], colors: [], indices: [], lights: [] };
    // 빛 계산 (청크 + 둘레). 면마다 앞 칸의 빛을 꼭짓점에 넣는다
    const light = computeChunkLight((sourceX, sourceZ) => this.chunks.get(getChunkKey(sourceX, sourceZ))?.blocks ?? null, chunk.chunkX, chunk.chunkZ);
    this.storeChunkLight(chunk, light);

    for (let y = 0; y < WORLD_HEIGHT; y++) {
      for (let localZ = 0; localZ < CHUNK_SIZE; localZ++) {
        for (let localX = 0; localX < CHUNK_SIZE; localX++) {
          const blockId = chunk.blocks[getLocalIndex(localX, y, localZ)];
          if (blockId === BLOCK.AIR) {
            continue;
          }
          const info = BLOCK_INFO[blockId];
          const mainBuffers = { positions, normals, uvs, colors, indices, lights, light };
          if (info.liquid) {
            // 용암은 불투명하게(블록 재질), 물은 반투명하게(물 재질) 그린다
            this.addLiquidFaces({ chunk, blockId, localX, y, localZ }, info.liquid === 'water' ? { ...waterBuffers, light } : mainBuffers);
            continue;
          }
          if (info.shape) {
            this.addShapedBlock({ chunk, blockId, localX, y, localZ }, mainBuffers);
            continue;
          }
          if (info.isCross) {
            this.addCropQuads({ blockId, localX, y, localZ }, mainBuffers);
            // 해초처럼 물에 잠긴 식물은 그 칸의 물도 함께 그린다
            if (info.isWaterlogged) {
              this.addLiquidFaces({ chunk, blockId: BLOCK.WATER, localX, y, localZ }, { ...waterBuffers, light });
            }
            continue;
          }
          // 색유리는 물과 같은 반투명 재질로 그린다
          const faceBuffers = info.isTranslucent ? { ...waterBuffers, light } : mainBuffers;
          for (const face of FACES) {
            const [dirX, dirY, dirZ] = face.dir;
            const neighborId = this.getBlockAround(chunk, localX + dirX, y + dirY, localZ + dirZ);
            // 이웃이 완전히 가리면 이 면은 보이지 않으므로 건너뛴다. 유리끼리(같은 색유리끼리) 맞닿은 면도 그리지 않는다
            const isSameGlass = neighborId === blockId && (blockId === BLOCK.GLASS || info.isTranslucent);
            if (isBlockOpaque(neighborId) || isSameGlass) {
              continue;
            }
            this.addFace({ chunk, face, blockId, localX, y, localZ }, faceBuffers);
          }
        }
      }
    }

    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geometry.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
    geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
    geometry.setAttribute('light', new THREE.Float32BufferAttribute(lights, 2));
    geometry.setIndex(new THREE.Uint32BufferAttribute(indices, 1));
    geometry.computeBoundingSphere();

    this.removeChunkMesh(chunk);
    chunk.mesh = new THREE.Mesh(geometry, this.material);
    chunk.mesh.position.set(chunk.chunkX * CHUNK_SIZE, 0, chunk.chunkZ * CHUNK_SIZE);
    this.scene.add(chunk.mesh);
    if (waterBuffers.indices.length > 0) {
      chunk.waterMesh = new THREE.Mesh(this.createGeometry(waterBuffers), this.waterMaterial);
      chunk.waterMesh.position.copy(chunk.mesh.position);
      // 반투명은 불투명한 땅을 모두 그린 뒤에 그려야 뒤가 비쳐 보인다
      chunk.waterMesh.renderOrder = 1;
      this.scene.add(chunk.waterMesh);
    }
    chunk.needsMesh = false;
    chunk.needsUrgentMesh = false;
  }

  /**
   * 모양 블록(반 블록·계단·울타리·유리판·사다리·문): 상자마다 6면을 그린다.
   * 칸 경계에 붙은 면은 옆이 불투명 블록이면 가려져서 그리지 않는다. 텍스처는 상자 크기만큼만 잘라 쓴다.
   */
  addShapedBlock({ chunk, blockId, localX, y, localZ }, buffers) {
    const info = BLOCK_INFO[blockId];
    const connectsTo = (offsetX, offsetZ) => this.isShapeConnection(info, this.getBlockAround(chunk, localX + offsetX, y, localZ + offsetZ));
    for (const box of getRenderBoxes(info, connectsTo)) {
      for (const face of FACES) {
        const normalAxis = face.dir.findIndex((value) => value !== 0);
        const isPositive = face.dir[normalAxis] > 0;
        const facePlane = isPositive ? box[normalAxis + 3] : box[normalAxis];
        const isOnCellEdge = isPositive ? facePlane >= 1 : facePlane <= 0;
        const [dirX, dirY, dirZ] = face.dir;
        if (isOnCellEdge && isBlockOpaque(this.getBlockAround(chunk, localX + dirX, y + dirY, localZ + dirZ))) {
          continue;
        }
        // 레버 손잡이처럼 상자만의 텍스처가 있으면 그것을 쓴다
        const tiles = box.tile ? { side: box.tile } : info.tiles;
        this.addBoxFace({ face, box, tiles, localX, y, localZ }, buffers);
        const lightOffset = isOnCellEdge ? face.dir : [0, 0, 0];
        this.pushFaceLight(buffers, localX + lightOffset[0], y + lightOffset[1], localZ + lightOffset[2]);
      }
    }
  }

  /** 상자의 면 하나 (꼭짓점 4개 + 삼각형 2개) */
  addBoxFace({ face, box, tiles, localX, y, localZ }, buffers) {
    const { uStart, uEnd } = getTileUvRange(tiles[face.tileKey] ?? tiles.side);
    const firstVertex = buffers.positions.length / 3;
    for (const corner of face.corners) {
      // 꼭짓점의 0/1 을 상자의 min/max 로 바꾼다
      const point = [0, 1, 2].map((axis) => (corner[axis] === 1 ? box[axis + 3] : box[axis]));
      const uFraction = face.uMap.isFlipped ? 1 - point[face.uMap.axis] : point[face.uMap.axis];
      const vFraction = face.vMap.isFlipped ? 1 - point[face.vMap.axis] : point[face.vMap.axis];
      buffers.positions.push(localX + point[0], y + point[1], localZ + point[2]);
      buffers.normals.push(...face.dir);
      buffers.uvs.push(uStart + uFraction * (uEnd - uStart), vFraction);
      buffers.colors.push(1, 1, 1);
    }
    buffers.indices.push(firstVertex, firstVertex + 1, firstVertex + 2, firstVertex + 2, firstVertex + 1, firstVertex + 3);
  }

  /** 울타리·유리판이 옆 블록과 이어지는지 (같은 종류이거나, 꽉 찬 블록) */
  isShapeConnection(info, neighborId) {
    const neighbor = BLOCK_INFO[neighborId];
    if (!neighbor) {
      return false;
    }
    if (info.shape === 'pane') {
      return neighbor.shape === 'pane' || neighborId === BLOCK.GLASS || neighbor.isTranslucent || isBlockOpaque(neighborId);
    }
    if (info.shape === 'dust') {
      // 레드스톤 가루는 가루·레드스톤 부품 쪽으로만 줄이 이어진다
      return Boolean(neighbor.redstone);
    }
    return neighbor.shape === info.shape || isBlockOpaque(neighborId);
  }

  /**
   * 그 칸의 충돌 상자들 (월드 좌표). 꽉 찬 블록은 상자 1개, 모양 블록은 모양대로, 지나갈 수 있으면 없음.
   * @returns {number[][]}
   */
  getCollisionBoxesAt(x, y, z) {
    const blockId = this.getBlock(x, y, z);
    if (!isBlockSolid(blockId)) {
      return [];
    }
    const info = BLOCK_INFO[blockId];
    const localBoxes = info.shape
      ? getCollisionBoxes(info, (offsetX, offsetZ) => this.isShapeConnection(info, this.getBlock(x + offsetX, y, z + offsetZ)))
      : [[0, 0, 0, 1, 1, 1]];
    return localBoxes.map((box) => [box[0] + x, box[1] + y, box[2] + z, box[3] + x, box[4] + y, box[5] + z]);
  }

  /** 계산한 빛에서 이 청크 안쪽 부분만 떼어 보관한다. (getLightAt 용) */
  storeChunkLight(chunk, light) {
    chunk.skyLight = new Uint8Array(CHUNK_SIZE * WORLD_HEIGHT * CHUNK_SIZE);
    chunk.blockLight = new Uint8Array(CHUNK_SIZE * WORLD_HEIGHT * CHUNK_SIZE);
    light.copyChunkPart(chunk.skyLight, chunk.blockLight);
  }

  /** 한 칸의 빛을 꼭짓점 4개에 넣는다. */
  pushFaceLight(buffers, localX, y, localZ) {
    const [skyLevel, blockLevel] = buffers.light.sample(localX, y, localZ);
    for (let corner = 0; corner < 4; corner++) {
      buffers.lights.push(toShaderLight(skyLevel), toShaderLight(blockLevel));
    }
  }

  /** 꼭짓점 버퍼로 BufferGeometry 를 만든다. */
  createGeometry({ positions, normals, uvs, colors, indices, lights }) {
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geometry.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
    geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
    geometry.setAttribute('light', new THREE.Float32BufferAttribute(lights, 2));
    geometry.setIndex(new THREE.Uint32BufferAttribute(indices, 1));
    geometry.computeBoundingSphere();
    return geometry;
  }

  /**
   * 액체 한 칸의 면을 그린다. 같은 액체끼리 맞닿은 면과 불투명 블록에 가린 면은 그리지 않는다.
   * 위에 같은 액체가 없으면 윗부분을 살짝 낮춰 수면처럼 보이게 한다. 그늘(AO)은 넣지 않는다.
   */
  addLiquidFaces({ chunk, blockId, localX, y, localZ }, buffers) {
    const liquid = BLOCK_INFO[blockId].liquid;
    const { uStart, uEnd } = getTileUvRange(BLOCK_INFO[blockId].tiles.side);
    const isSurface = getBlockLiquid(this.getBlockAround(chunk, localX, y + 1, localZ)) !== liquid;
    for (const face of FACES) {
      const [dirX, dirY, dirZ] = face.dir;
      const neighborId = this.getBlockAround(chunk, localX + dirX, y + dirY, localZ + dirZ);
      if (getBlockLiquid(neighborId) === liquid || isBlockOpaque(neighborId)) {
        continue;
      }
      const firstVertex = buffers.positions.length / 3;
      for (const [cornerX, cornerY, cornerZ, cornerU, cornerV] of face.corners) {
        const height = cornerY === 1 && isSurface ? 1 - LIQUID_SURFACE_DROP : cornerY;
        buffers.positions.push(localX + cornerX, y + height, localZ + cornerZ);
        buffers.normals.push(...face.dir);
        buffers.uvs.push(uStart + cornerU * (uEnd - uStart), cornerV);
        buffers.colors.push(1, 1, 1);
      }
      this.pushFaceLight(buffers, localX, y + (isSurface ? 1 : 0), localZ);
      buffers.indices.push(firstVertex, firstVertex + 1, firstVertex + 2, firstVertex + 2, firstVertex + 1, firstVertex + 3);
    }
  }

  /** 면 하나(사각형 = 삼각형 2개)의 꼭짓점 데이터를 배열에 추가한다. */
  addFace({ chunk, face, blockId, localX, y, localZ }, buffers) {
    const tiles = BLOCK_INFO[blockId].tiles;
    const { uStart, uEnd } = getTileUvRange(tiles[face.tileKey] ?? tiles.side);
    const firstVertex = buffers.positions.length / 3;
    const brightness = [];

    face.corners.forEach(([cornerX, cornerY, cornerZ, cornerU, cornerV], cornerIndex) => {
      buffers.positions.push(localX + cornerX, y + cornerY, localZ + cornerZ);
      buffers.normals.push(...face.dir);
      buffers.uvs.push(uStart + cornerU * (uEnd - uStart), cornerV);
      // 꼭짓점 주변 세 칸이 막힌 정도로 그늘 단계를 정한다
      const [sideA, sideB, diagonal] = face.aoOffsets[cornerIndex].map(
        ([offsetX, offsetY, offsetZ]) => isBlockOpaque(this.getBlockAround(chunk, localX + offsetX, y + offsetY, localZ + offsetZ)),
      );
      const aoLevel = sideA && sideB ? 0 : 3 - (Number(sideA) + Number(sideB) + Number(diagonal));
      const light = AO_BRIGHTNESS[aoLevel];
      brightness.push(light);
      buffers.colors.push(light, light, light);
    });

    // 빛: 이 면이 바라보는 앞 칸의 밝기
    this.pushFaceLight(buffers, localX + face.dir[0], y + face.dir[1], localZ + face.dir[2]);
    // 그늘이 한쪽 대각선으로 몰리면 사각형을 나누는 대각선을 바꿔 줄무늬가 생기지 않게 한다
    if (brightness[0] + brightness[3] > brightness[1] + brightness[2]) {
      buffers.indices.push(firstVertex, firstVertex + 1, firstVertex + 3, firstVertex, firstVertex + 3, firstVertex + 2);
    } else {
      buffers.indices.push(firstVertex, firstVertex + 1, firstVertex + 2, firstVertex + 2, firstVertex + 1, firstVertex + 3);
    }
  }

  /**
   * 작물을 X자로 엇갈린 두 장의 그림으로 그린다. 양쪽에서 보이도록 앞·뒷면을 모두 만든다.
   * 그림의 투명한 부분은 재질의 alphaTest 로 잘라낸다.
   */
  addCropQuads({ blockId, localX, y, localZ }, buffers) {
    const { uStart, uEnd } = getTileUvRange(BLOCK_INFO[blockId].tiles.side);
    const inset = 0.15;
    const planes = [
      [[inset, inset], [1 - inset, 1 - inset]],
      [[1 - inset, inset], [inset, 1 - inset]],
    ];
    for (const [[startX, startZ], [endX, endZ]] of planes) {
      const firstVertex = buffers.positions.length / 3;
      const corners = [[startX, 0, startZ, 0, 0], [endX, 0, endZ, 1, 0], [startX, 1, startZ, 0, 1], [endX, 1, endZ, 1, 1]];
      for (const [cornerX, cornerY, cornerZ, cornerU, cornerV] of corners) {
        buffers.positions.push(localX + cornerX, y + cornerY, localZ + cornerZ);
        buffers.normals.push(0, 1, 0);
        buffers.uvs.push(uStart + cornerU * (uEnd - uStart), cornerV);
        buffers.colors.push(1, 1, 1);
      }
      this.pushFaceLight(buffers, localX, y, localZ);
      buffers.indices.push(
        firstVertex, firstVertex + 1, firstVertex + 2, firstVertex + 2, firstVertex + 1, firstVertex + 3,
        firstVertex, firstVertex + 2, firstVertex + 1, firstVertex + 2, firstVertex + 3, firstVertex + 1,
      );
    }
  }

  // ----- 3-5. 조준 -----

  /**
   * 시선 방향으로 한 칸씩 따라가며 처음 만나는 블록을 찾는다. (복셀 DDA 알고리즘)
   * Three.js Raycaster 보다 빠르고, 어느 면을 맞혔는지(normal)를 정확히 알 수 있다.
   *
   * @param {THREE.Vector3} origin - 시작점 (눈 위치)
   * @param {THREE.Vector3} direction - 길이 1인 방향
   * @param {number} maxDistance - 최대 거리
   * @param {{includeLiquids?: boolean}} [options] - true 면 물·용암도 맞힌다 (양동이로 물 뜨기)
   * @returns {{x: number, y: number, z: number, normal: number[], distance: number} | null}
   */
  raycast(origin, direction, maxDistance, { includeLiquids = false } = {}) {
    const position = [Math.floor(origin.x), Math.floor(origin.y), Math.floor(origin.z)];
    const start = [origin.x, origin.y, origin.z];
    const dir = [direction.x, direction.y, direction.z];
    const step = dir.map(Math.sign);
    // 각 축에서 다음 칸 경계까지의 거리, 한 칸을 지나는 데 필요한 거리
    const nextBoundary = [0, 1, 2].map((axis) => {
      if (dir[axis] === 0) {
        return Infinity;
      }
      const boundary = dir[axis] > 0 ? position[axis] + 1 - start[axis] : start[axis] - position[axis];
      return boundary / Math.abs(dir[axis]);
    });
    const cellSize = dir.map((value) => (value === 0 ? Infinity : 1 / Math.abs(value)));
    let normal = [0, 0, 0];
    let distance = 0;

    while (distance <= maxDistance) {
      // 작물처럼 통과할 수 있는 블록도 조준은 된다. 물·용암은 시선이 지나간다
      const blockId = position[1] >= 0 ? this.getBlock(position[0], position[1], position[2]) : BLOCK.AIR;
      const isLiquidHit = includeLiquids && BLOCK_INFO[blockId]?.liquid;
      if (isBlockTargetable(blockId) || isLiquidHit) {
        return { x: position[0], y: position[1], z: position[2], normal, distance };
      }
      // 가장 가까운 경계가 있는 축으로 한 칸 이동
      let axis = 0;
      if (nextBoundary[1] < nextBoundary[axis]) {
        axis = 1;
      }
      if (nextBoundary[2] < nextBoundary[axis]) {
        axis = 2;
      }
      position[axis] += step[axis];
      distance = nextBoundary[axis];
      nextBoundary[axis] += cellSize[axis];
      normal = [0, 0, 0];
      normal[axis] = -step[axis];
    }
    return null;
  }
}
