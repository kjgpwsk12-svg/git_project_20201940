/**
 * village.js
 * 역할: NPC 마을 설계와 배치. 광장·집·밀밭·흙길을 정하고, 청크를 만들 때 그 청크에 걸친 부분만 블록으로 놓는다.
 * 사용처: world.js(지형 생성), mobs.js(주민 등장 위치)
 * 의존: config.js, noise.js
 *
 * 핵심 아이디어
 * - 월드를 160×160 칸의 "구역"으로 나누고, 구역마다 시드로 마을을 둘지·어디에 둘지 정한다. (같은 시드 = 같은 마을)
 * - 마을은 여러 청크에 걸치므로, 각 청크는 주변 구역의 마을 설계도를 받아 자기 안에 들어오는 칸만 놓는다.
 * - 평평한 곳에만 짓는다. 스폰 구역(0,0)에는 반드시 하나를 찾아 짓는다.
 */
import { CONFIG, BLOCK } from './config.js';
import { createRandom, hashPosition } from './noise.js';

const REGION_SIZE_BLOCKS = 160;
const VILLAGE_CHANCE = 0.4;            // 스폰 구역이 아닌 구역에 마을이 생길 확률
const VILLAGE_RADIUS_BLOCKS = 26;      // 마을 중심에서 가장 먼 건물까지 (나무를 심지 않는 범위)
const MAX_HEIGHT_DIFFERENCE = 6;       // 이보다 울퉁불퉁하면 마을을 짓지 않는다
const SPAWN_MAX_HEIGHT_DIFFERENCE = 14; // 스폰 구역은 더 너그럽게 (처음 시작할 때 마을을 볼 수 있게)
const HOUSE_DISTANCE_MIN = 11;
const HOUSE_DISTANCE_MAX = 15;
// 밭에 심는 작물 (0단계 블록 번호)
const FARM_CROPS = [BLOCK.WHEAT_STAGE_0, BLOCK.CARROT_STAGE_0, BLOCK.POTATO_STAGE_0];
const SPAWN_SEARCH_START = 30;         // 스폰 구역에서 마을을 찾기 시작하는 좌표

/** 값을 최소~최대 사이로 자른다. */
function clampValue(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

/** 두 직사각형(여유 1칸 포함)이 겹치는지 */
function isOverlapping(first, second) {
  return first.x - 1 < second.x + second.width && second.x - 1 < first.x + first.width
    && first.z - 1 < second.z + second.depth && second.z - 1 < first.z + first.depth;
}

export class VillagePlanner {
  /**
   * @param {number} seed - 세계 시드
   * @param {(x: number, z: number) => number} getTerrainHeight - 원래 지형 높이 (world.js)
   */
  constructor(seed, getTerrainHeight) {
    this.seed = seed;
    this.getTerrainHeight = getTerrainHeight;
    this.villageByRegion = new Map();
  }

  // ===== 1. 마을 찾기 =====

  /** 구역의 마을 설계도 (없으면 null). 한 번 계산하면 기억해 둔다. */
  getRegionVillage(regionX, regionZ) {
    const key = `${regionX},${regionZ}`;
    if (!this.villageByRegion.has(key)) {
      this.villageByRegion.set(key, this.planVillage(regionX, regionZ));
    }
    return this.villageByRegion.get(key);
  }

  /** (x, z) 에서 distance 안에 중심이 있는 마을들 */
  getVillagesNear(x, z, distance) {
    const villages = [];
    const minRegionX = Math.floor((x - distance - VILLAGE_RADIUS_BLOCKS) / REGION_SIZE_BLOCKS);
    const maxRegionX = Math.floor((x + distance + VILLAGE_RADIUS_BLOCKS) / REGION_SIZE_BLOCKS);
    const minRegionZ = Math.floor((z - distance - VILLAGE_RADIUS_BLOCKS) / REGION_SIZE_BLOCKS);
    const maxRegionZ = Math.floor((z + distance + VILLAGE_RADIUS_BLOCKS) / REGION_SIZE_BLOCKS);
    for (let regionX = minRegionX; regionX <= maxRegionX; regionX++) {
      for (let regionZ = minRegionZ; regionZ <= maxRegionZ; regionZ++) {
        const village = this.getRegionVillage(regionX, regionZ);
        if (village && Math.hypot(village.centerX - x, village.centerZ - z) <= distance) {
          villages.push(village);
        }
      }
    }
    return villages;
  }

  /** 이 칸이 마을 땅인지 (나무를 심지 않는다) */
  isInVillage(x, z) {
    return this.getVillagesNear(x, z, VILLAGE_RADIUS_BLOCKS).length > 0;
  }

  /**
   * 마을 자리의 울퉁불퉁한 정도 (가장 높은 곳 − 가장 낮은 곳). 모래·눈 지역이면 Infinity.
   */
  getSiteRoughness(centerX, centerZ) {
    const heights = [];
    for (let offsetX = -16; offsetX <= 16; offsetX += 8) {
      for (let offsetZ = -16; offsetZ <= 16; offsetZ += 8) {
        heights.push(this.getTerrainHeight(centerX + offsetX, centerZ + offsetZ));
      }
    }
    const lowest = Math.min(...heights);
    const highest = Math.max(...heights);
    // 눈 덮인 산꼭대기에는 짓지 않는다 (모래 분지에는 사막 마을처럼 지어도 된다)
    // 바다·호수 위에도 짓지 않는다 (집이 물에 잠긴다)
    const isGoodGround = highest < CONFIG.SNOW_MIN_HEIGHT_BLOCKS - 3 && lowest > CONFIG.SEA_LEVEL_BLOCKS + 1;
    return isGoodGround ? highest - lowest : Infinity;
  }

  /** 구역 안에서 마을 자리를 찾고, 있으면 설계도를 만든다. */
  planVillage(regionX, regionZ) {
    const random = createRandom(Math.floor(hashPosition(regionX, regionZ, this.seed + 500) * 2 ** 31));
    const isSpawnRegion = regionX === 0 && regionZ === 0;
    if (!isSpawnRegion && random() > VILLAGE_CHANCE) {
      return null;
    }
    const originX = regionX * REGION_SIZE_BLOCKS;
    const originZ = regionZ * REGION_SIZE_BLOCKS;
    const margin = VILLAGE_RADIUS_BLOCKS + 4;
    // 스폰 구역은 가까운 곳부터 넓혀 가며 찾고, 다른 구역은 무작위 자리 몇 군데만 본다
    const candidates = [];
    if (isSpawnRegion) {
      // 스폰(0,0) 가까운 곳부터 고리 모양으로 넓혀 가며 찾는다 (구역 안쪽으로만)
      for (let ring = 0; ring < 8; ring++) {
        for (let step = 0; step < 12; step++) {
          const angle = (step / 12) * Math.PI * 2;
          const x = clampValue(SPAWN_SEARCH_START + Math.cos(angle) * ring * 8, 8, REGION_SIZE_BLOCKS - margin);
          const z = clampValue(SPAWN_SEARCH_START + Math.sin(angle) * ring * 8, 8, REGION_SIZE_BLOCKS - margin);
          candidates.push([x, z]);
        }
      }
    } else {
      for (let attempt = 0; attempt < 6; attempt++) {
        candidates.push([originX + margin + random() * (REGION_SIZE_BLOCKS - margin * 2), originZ + margin + random() * (REGION_SIZE_BLOCKS - margin * 2)]);
      }
    }
    // 가장 평평한 후보를 고른다. 스폰 구역은 조금 울퉁불퉁해도 짓는다 (기초를 조약돌로 메운다)
    const scoredSites = candidates
      .map(([x, z]) => [Math.floor(x), Math.floor(z)])
      .map(([x, z]) => ({ x, z, roughness: this.getSiteRoughness(x, z) }))
      .sort((first, second) => first.roughness - second.roughness);
    const bestSite = scoredSites[0];
    const roughnessLimit = isSpawnRegion ? SPAWN_MAX_HEIGHT_DIFFERENCE : MAX_HEIGHT_DIFFERENCE;
    if (!bestSite || bestSite.roughness > roughnessLimit) {
      return null;
    }
    return this.createLayout(bestSite.x, bestSite.z, random, `${regionX},${regionZ}`);
  }

  /** 마을 설계도: 광장을 가운데 두고, 둘레에 집과 밭을 놓고, 광장에서 각 문까지 흙길을 낸다. */
  createLayout(centerX, centerZ, random, villageId) {
    const plaza = { type: 'plaza', x: centerX - 2, z: centerZ - 2, width: 5, depth: 5 };
    const structures = [plaza];
    const houseCount = 4 + Math.floor(random() * 3);
    const slotCount = houseCount + 2;
    const angleOffset = random() * Math.PI * 2;
    for (let slot = 0; slot < slotCount; slot++) {
      const isFarm = slot % Math.ceil(slotCount / 2) === 1;
      const isBigHouse = !isFarm && random() < 0.35;
      const width = isFarm || isBigHouse ? 7 : 5;
      const depth = 5;
      const angle = angleOffset + (slot / slotCount) * Math.PI * 2;
      const distance = HOUSE_DISTANCE_MIN + random() * (HOUSE_DISTANCE_MAX - HOUSE_DISTANCE_MIN);
      const middleX = centerX + Math.cos(angle) * distance;
      const middleZ = centerZ + Math.sin(angle) * distance;
      const structure = {
        type: isFarm ? 'farm' : 'house',
        x: Math.round(middleX - width / 2),
        z: Math.round(middleZ - depth / 2),
        width,
        depth,
        roofBlock: random() < 0.5 ? BLOCK.PLANKS : BLOCK.BRICK,
        hasFurnace: isBigHouse,
      };
      if (structures.some((other) => isOverlapping(structure, other))) {
        continue;
      }
      structure.doorSide = this.getDoorSide(structure, centerX, centerZ);
      structures.push(structure);
    }
    for (const structure of structures) {
      structure.baseY = this.getAverageHeight(structure);
    }
    const pathCells = structures.filter((structure) => structure.type === 'house')
      .flatMap((house) => this.getPathCells(centerX, centerZ, this.getDoorFront(house)));
    return {
      id: villageId,
      centerX: centerX + 0.5,
      centerZ: centerZ + 0.5,
      baseY: plaza.baseY,
      structures,
      pathCells,
      villagerCount: structures.filter((structure) => structure.type === 'house').length,
    };
  }

  /** 문은 광장 쪽 벽에 낸다. */
  getDoorSide(structure, centerX, centerZ) {
    const offsetX = centerX - (structure.x + structure.width / 2);
    const offsetZ = centerZ - (structure.z + structure.depth / 2);
    if (Math.abs(offsetX) > Math.abs(offsetZ)) {
      return offsetX > 0 ? 'east' : 'west';
    }
    return offsetZ > 0 ? 'south' : 'north';
  }

  /** 문 바로 바깥 칸 (길이 이어지는 곳) */
  getDoorFront(house) {
    const middleX = house.x + Math.floor(house.width / 2);
    const middleZ = house.z + Math.floor(house.depth / 2);
    switch (house.doorSide) {
      case 'east': return [house.x + house.width, middleZ];
      case 'west': return [house.x - 1, middleZ];
      case 'south': return [middleX, house.z + house.depth];
      default: return [middleX, house.z - 1];
    }
  }

  /** 광장 → 문 앞까지 ㄱ자 길 */
  getPathCells(centerX, centerZ, [targetX, targetZ]) {
    const cells = [];
    const stepX = Math.sign(targetX - centerX);
    for (let x = centerX; x !== targetX; x += stepX) {
      cells.push([x, centerZ]);
    }
    const stepZ = Math.sign(targetZ - centerZ);
    for (let z = centerZ; z !== targetZ; z += stepZ) {
      cells.push([targetX, z]);
    }
    cells.push([targetX, targetZ]);
    return cells;
  }

  /** 건물 바닥 높이 = 네 귀퉁이와 가운데 지형 높이의 평균 */
  getAverageHeight({ x, z, width, depth }) {
    const samples = [[x, z], [x + width - 1, z], [x, z + depth - 1], [x + width - 1, z + depth - 1], [x + (width >> 1), z + (depth >> 1)]];
    const total = samples.reduce((sum, [sampleX, sampleZ]) => sum + this.getTerrainHeight(sampleX, sampleZ), 0);
    return Math.round(total / samples.length);
  }

  // ===== 2. 청크에 블록 놓기 =====

  /**
   * 이 청크에 걸친 마을 부분을 블록으로 놓는다.
   * @param {(x: number, y: number, z: number, blockId: number) => void} setBlock - 월드 좌표로 놓기 (청크 밖은 무시됨)
   */
  applyToChunk(chunkX, chunkZ, setBlock) {
    const size = CONFIG.CHUNK_SIZE_BLOCKS;
    const middleX = chunkX * size + size / 2;
    const middleZ = chunkZ * size + size / 2;
    const minX = chunkX * size;
    const minZ = chunkZ * size;
    const isInsideChunk = (x, z) => x >= minX && x < minX + size && z >= minZ && z < minZ + size;
    // PERF: 이 청크에 걸치는 길·건물만 계산한다 (지형 높이 계산이 비싸다)
    const touchesChunk = (structure) => structure.x - 1 < minX + size && structure.x + structure.width + 1 > minX
      && structure.z - 1 < minZ + size && structure.z + structure.depth + 1 > minZ;
    for (const village of this.getVillagesNear(middleX, middleZ, VILLAGE_RADIUS_BLOCKS + size)) {
      for (const [x, z] of village.pathCells) {
        if (isInsideChunk(x, z)) {
          this.placePath(x, z, setBlock);
        }
      }
      for (const structure of village.structures.filter(touchesChunk)) {
        if (structure.type === 'house') {
          this.placeHouse(structure, setBlock);
        } else if (structure.type === 'farm') {
          this.placeFarm(structure, setBlock);
        } else {
          this.placePlaza(structure, setBlock);
        }
      }
    }
  }

  /** 길: 지면을 흙으로 바꾸고 위를 비운다. */
  placePath(x, z, setBlock) {
    const ground = this.getTerrainHeight(x, z);
    setBlock(x, ground, z, BLOCK.DIRT);
    for (let y = ground + 1; y <= ground + 3; y++) {
      setBlock(x, y, z, BLOCK.AIR);
    }
  }

  /** 건물 자리: 위를 비우고, 바닥 아래로 조약돌 기초를 채워 공중에 뜨지 않게 한다. */
  prepareFootprint({ x, z, width, depth, baseY }, floorBlock, setBlock) {
    for (let offsetX = -1; offsetX <= width; offsetX++) {
      for (let offsetZ = -1; offsetZ <= depth; offsetZ++) {
        for (let y = baseY + 1; y <= baseY + 9; y++) {
          setBlock(x + offsetX, y, z + offsetZ, BLOCK.AIR);
        }
      }
    }
    for (let offsetX = 0; offsetX < width; offsetX++) {
      for (let offsetZ = 0; offsetZ < depth; offsetZ++) {
        const ground = this.getTerrainHeight(x + offsetX, z + offsetZ);
        for (let y = Math.min(ground + 1, baseY - 2); y < baseY; y++) {
          setBlock(x + offsetX, y, z + offsetZ, BLOCK.COBBLESTONE);
        }
        setBlock(x + offsetX, baseY, z + offsetZ, floorBlock);
      }
    }
  }

  placeHouse(house, setBlock) {
    const { x, z, width, depth, baseY, doorSide, roofBlock } = house;
    this.prepareFootprint(house, BLOCK.COBBLESTONE, setBlock);
    const middleX = Math.floor(width / 2);
    const middleZ = Math.floor(depth / 2);
    // 벽: 모서리는 통나무 기둥, 나머지는 판자. 문·창문은 비운다
    for (let offsetX = 0; offsetX < width; offsetX++) {
      for (let offsetZ = 0; offsetZ < depth; offsetZ++) {
        const isEdgeX = offsetX === 0 || offsetX === width - 1;
        const isEdgeZ = offsetZ === 0 || offsetZ === depth - 1;
        if (!isEdgeX && !isEdgeZ) {
          continue;
        }
        const isCorner = isEdgeX && isEdgeZ;
        const side = offsetX === 0 ? 'west' : offsetX === width - 1 ? 'east' : offsetZ === 0 ? 'north' : 'south';
        const isWallMiddle = (side === 'west' || side === 'east') ? offsetZ === middleZ : offsetX === middleX;
        for (let level = 1; level <= 3; level++) {
          const isDoor = side === doorSide && isWallMiddle && level <= 2;
          const isWindow = side !== doorSide && isWallMiddle && level === 2 && !isCorner;
          const blockId = isDoor || isWindow ? BLOCK.AIR : isCorner ? BLOCK.WOOD : BLOCK.PLANKS;
          setBlock(x + offsetX, baseY + level, z + offsetZ, blockId);
        }
      }
    }
    // 지붕: 한 칸 밖으로 나온 처마부터 한 층씩 좁아지는 피라미드
    for (let layer = 0; ; layer++) {
      const startX = -1 + layer;
      const endX = width - layer;
      const startZ = -1 + layer;
      const endZ = depth - layer;
      if (startX > endX || startZ > endZ) {
        break;
      }
      for (let offsetX = startX; offsetX <= endX; offsetX++) {
        for (let offsetZ = startZ; offsetZ <= endZ; offsetZ++) {
          setBlock(x + offsetX, baseY + 4 + layer, z + offsetZ, layer === 0 ? BLOCK.WOOD : roofBlock);
        }
      }
    }
    // 집 안 살림: 작업대, 큰 집은 화로도
    setBlock(x + 1, baseY + 1, z + 1, BLOCK.WORKBENCH);
    if (house.hasFurnace) {
      setBlock(x + width - 2, baseY + 1, z + 1, BLOCK.FURNACE);
    }
  }

  placeFarm(farm, setBlock) {
    const { x, z, width, depth, baseY } = farm;
    this.prepareFootprint(farm, BLOCK.FARMLAND, setBlock);
    for (let offsetX = 0; offsetX < width; offsetX++) {
      for (let offsetZ = 0; offsetZ < depth; offsetZ++) {
        const isBorder = offsetX === 0 || offsetX === width - 1 || offsetZ === 0 || offsetZ === depth - 1;
        if (isBorder) {
          setBlock(x + offsetX, baseY, z + offsetZ, BLOCK.WOOD);
        } else {
          // 작물은 거의 다 자란 상태로 심어 둔다 (위치마다 단계가 조금씩 다르게). 줄마다 밀·당근·감자
          const stage = 4 + Math.floor(hashPosition(x + offsetX, z + offsetZ, this.seed + 3) * 4);
          const cropBase = FARM_CROPS[Math.floor(hashPosition(x, z + offsetX, this.seed + 5) * FARM_CROPS.length)];
          setBlock(x + offsetX, baseY + 1, z + offsetZ, cropBase + stage);
        }
      }
    }
  }

  /** 광장: 조약돌 바닥 가운데 통나무 기둥과 판자 갓 */
  placePlaza(plaza, setBlock) {
    this.prepareFootprint(plaza, BLOCK.COBBLESTONE, setBlock);
    const middleX = plaza.x + 2;
    const middleZ = plaza.z + 2;
    for (let level = 1; level <= 3; level++) {
      setBlock(middleX, plaza.baseY + level, middleZ, BLOCK.WOOD);
    }
    for (let offsetX = -1; offsetX <= 1; offsetX++) {
      for (let offsetZ = -1; offsetZ <= 1; offsetZ++) {
        setBlock(middleX + offsetX, plaza.baseY + 4, middleZ + offsetZ, BLOCK.PLANKS);
      }
    }
  }
}
