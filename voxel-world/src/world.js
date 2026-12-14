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
 */
import * as THREE from 'three';
import { CONFIG, BLOCK, BLOCK_INFO, WHEAT_MAX_STAGE, isBlockSolid, isBlockOpaque } from './config.js';
import { createNoise2D, createRandom, hashPosition } from './noise.js';
import { getTileUvRange } from './textures.js';
import { VillagePlanner } from './village.js';

const CHUNK_SIZE = CONFIG.CHUNK_SIZE_BLOCKS;
const WORLD_HEIGHT = CONFIG.WORLD_HEIGHT_BLOCKS;
// 모서리 그늘 단계별 밝기: 0 = 양옆이 다 막힘(가장 어두움), 3 = 트임(원래 밝기)
const AO_BRIGHTNESS = [0.5, 0.68, 0.84, 1];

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
   */
  constructor(scene, material, changedBlocksByChunk, seed) {
    this.scene = scene;
    this.material = material;
    this.changedBlocksByChunk = changedBlocksByChunk;
    this.seed = seed;
    this.chunks = new Map();
    this.hillNoise = createNoise2D(seed);
    this.mountainNoise = createNoise2D(seed + 1);
    this.villagePlanner = new VillagePlanner(seed, (x, z) => this.getTerrainHeight(x, z));
    // 블록이 바뀔 때 부를 함수 (main.js 가 저장 예약 함수를 넣는다)
    this.onBlockChanged = null;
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
    // 산 위에는 거친 바위 느낌을 조금 더한다
    const roughness = mountainShape * this.hillNoise(x / 9, z / 9) * 3;
    const height =
      CONFIG.TERRAIN_BASE_HEIGHT_BLOCKS +
      hill * CONFIG.TERRAIN_HILL_HEIGHT_BLOCKS +
      mountainShape * CONFIG.TERRAIN_MOUNTAIN_HEIGHT_BLOCKS +
      roughness;
    return THREE.MathUtils.clamp(Math.floor(height), 1, WORLD_HEIGHT - 10);
  }

  /** 지표면 높이에 따라 맨 위 블록 종류를 고른다. (낮으면 모래, 높으면 눈) */
  getSurfaceBlock(surfaceHeight) {
    if (surfaceHeight <= CONFIG.SAND_MAX_HEIGHT_BLOCKS) {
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
    const blocks = new Uint8Array(CHUNK_SIZE * WORLD_HEIGHT * CHUNK_SIZE);
    const surfaceHeights = new Int32Array(CHUNK_SIZE * CHUNK_SIZE);

    for (let localZ = 0; localZ < CHUNK_SIZE; localZ++) {
      for (let localX = 0; localX < CHUNK_SIZE; localX++) {
        const surfaceHeight = this.getTerrainHeight(chunkX * CHUNK_SIZE + localX, chunkZ * CHUNK_SIZE + localZ);
        surfaceHeights[localZ * CHUNK_SIZE + localX] = surfaceHeight;
        const surfaceBlock = this.getSurfaceBlock(surfaceHeight);
        // 모래 지역은 아래도 모래, 나머지는 흙. 더 깊은 곳은 돌
        const underBlock = surfaceBlock === BLOCK.SAND ? BLOCK.SAND : BLOCK.DIRT;
        for (let y = 0; y <= surfaceHeight; y++) {
          let blockId = BLOCK.STONE;
          if (y === surfaceHeight) {
            blockId = surfaceBlock;
          } else if (y > surfaceHeight - CONFIG.DIRT_DEPTH_BLOCKS) {
            blockId = underBlock;
          }
          blocks[getLocalIndex(localX, y, localZ)] = blockId;
        }
      }
    }

    this.placeOres(blocks, chunkX, chunkZ);
    this.plantTrees(blocks, surfaceHeights, chunkX, chunkZ);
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
   * 잔디 위에 나무를 심는다.
   * NOTE: 잎이 옆 청크로 넘어가지 않도록 청크 가장자리 2칸 안쪽에만 심는다.
   * (넘어가면 옆 청크를 만들 때 잎 일부가 잘려 보인다)
   */
  plantTrees(blocks, surfaceHeights, chunkX, chunkZ) {
    const margin = 2;
    for (let localZ = margin; localZ < CHUNK_SIZE - margin; localZ++) {
      for (let localX = margin; localX < CHUNK_SIZE - margin; localX++) {
        const worldX = chunkX * CHUNK_SIZE + localX;
        const worldZ = chunkZ * CHUNK_SIZE + localZ;
        const surfaceHeight = surfaceHeights[localZ * CHUNK_SIZE + localX];
        const isGrass = blocks[getLocalIndex(localX, surfaceHeight, localZ)] === BLOCK.GRASS;
        if (!isGrass || hashPosition(worldX, worldZ, this.seed) >= CONFIG.TREE_CHANCE) {
          continue;
        }
        // 마을 땅에는 나무를 심지 않는다 (집·길을 가리지 않게)
        if (this.villagePlanner.isInVillage(worldX, worldZ)) {
          continue;
        }
        // 나무마다 모양(줄기 길이·잎 귀퉁이)이 달라지도록 위치로 만든 난수를 쓴다
        const treeRandom = createRandom(Math.floor(hashPosition(worldZ, worldX, this.seed + 7) * 2 ** 31));
        this.placeTree(blocks, { localX, baseY: surfaceHeight + 1, localZ }, treeRandom);
      }
    }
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

  /**
   * 심은 밀을 키운다. 밀은 항상 플레이어가 심은 것이라 "바꾼 블록" 기록에 들어 있으므로 거기서 찾는다.
   * 1초마다 밀 하나하나가 CROP_GROWTH_CHANCE_PER_SEC 확률로 한 단계 자란다.
   */
  updateCrops(dt) {
    this.cropTimerSec = (this.cropTimerSec ?? 0) + dt;
    if (this.cropTimerSec < 1) {
      return;
    }
    this.cropTimerSec -= 1;
    const growing = [];
    for (const [chunkKey, changedBlocks] of this.changedBlocksByChunk) {
      if (!this.chunks.has(chunkKey)) {
        continue;
      }
      for (const [blockKey, blockId] of changedBlocks) {
        const stage = BLOCK_INFO[blockId]?.cropStage;
        if (stage !== undefined && stage < WHEAT_MAX_STAGE && Math.random() < CONFIG.CROP_GROWTH_CHANCE_PER_SEC) {
          growing.push([blockKey, blockId]);
        }
      }
    }
    // 반복 중에 기록을 바꾸지 않도록 모아 두었다가 한 번에 키운다
    for (const [blockKey, blockId] of growing) {
      const [x, y, z] = blockKey.split(',').map(Number);
      this.setBlock(x, y, z, blockId + 1);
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
  setBlock(x, y, z, blockId) {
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
        }
      }
    }
    this.onBlockChanged?.();
    return true;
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

    for (let y = 0; y < WORLD_HEIGHT; y++) {
      for (let localZ = 0; localZ < CHUNK_SIZE; localZ++) {
        for (let localX = 0; localX < CHUNK_SIZE; localX++) {
          const blockId = chunk.blocks[getLocalIndex(localX, y, localZ)];
          if (blockId === BLOCK.AIR) {
            continue;
          }
          if (BLOCK_INFO[blockId].isCrop) {
            this.addCropQuads({ blockId, localX, y, localZ }, { positions, normals, uvs, colors, indices });
            continue;
          }
          for (const face of FACES) {
            const [dirX, dirY, dirZ] = face.dir;
            // 이웃이 완전히 가리면 이 면은 보이지 않으므로 건너뛴다
            if (isBlockOpaque(this.getBlockAround(chunk, localX + dirX, y + dirY, localZ + dirZ))) {
              continue;
            }
            this.addFace({ chunk, face, blockId, localX, y, localZ }, { positions, normals, uvs, colors, indices });
          }
        }
      }
    }

    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geometry.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
    geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
    geometry.setIndex(new THREE.Uint32BufferAttribute(indices, 1));
    geometry.computeBoundingSphere();

    this.removeChunkMesh(chunk);
    chunk.mesh = new THREE.Mesh(geometry, this.material);
    chunk.mesh.position.set(chunk.chunkX * CHUNK_SIZE, 0, chunk.chunkZ * CHUNK_SIZE);
    this.scene.add(chunk.mesh);
    chunk.needsMesh = false;
    chunk.needsUrgentMesh = false;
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
   * @returns {{x: number, y: number, z: number, normal: number[], distance: number} | null}
   */
  raycast(origin, direction, maxDistance) {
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
      // 작물처럼 통과할 수 있는 블록도 조준은 된다
      if (position[1] >= 0 && this.getBlock(position[0], position[1], position[2]) !== BLOCK.AIR) {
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
