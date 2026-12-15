/**
 * lighting.js
 * 역할: 블록 밝기(마인크래프트식 0~15 빛) 계산과, 그 밝기를 화면에 반영하는 재질(셰이더) 수정.
 * 사용처: world.js(청크 메시를 만들 때 빛 계산), game.js(블록 재질에 빛 셰이더 적용)
 * 의존: three, config.js
 *
 * 빛은 두 가지다 (마인크래프트와 같음)
 *   - 하늘빛(sky): 하늘이 보이는 칸은 15. 옆·아래로 퍼지면서 한 칸에 1씩 약해진다. 동굴 속은 0.
 *     실제 밝기는 시간(낮·밤)에 따라 해·달빛이 곱해진다.
 *   - 블록빛(block): 횃불(14)·용암(15)에서 나와 한 칸에 1씩 약해진다. 낮·밤과 상관없이 따뜻한 색으로 밝힌다.
 *
 * 계산 방법: "너비 우선 탐색(BFS)" — 밝은 칸부터 큐에 넣고, 이웃 칸이 (내 빛 - 1)보다 어두우면 밝혀 큐에 넣는다.
 */
import * as THREE from 'three';
import { CONFIG, isBlockOpaque, getBlockLightLevel, getBlockLiquid } from './config.js';

const CHUNK_SIZE = CONFIG.CHUNK_SIZE_BLOCKS;
const WORLD_HEIGHT = CONFIG.WORLD_HEIGHT_BLOCKS;
const MAX_LIGHT = CONFIG.MAX_LIGHT_LEVEL;
const MARGIN = CONFIG.LIGHT_MARGIN_BLOCKS;
// 계산하는 영역: 청크 + 둘레 MARGIN 칸
const REGION_SIZE = CHUNK_SIZE + MARGIN * 2;
const NEIGHBOR_STEPS = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]];
// 횃불빛 색 (따뜻한 주황빛)
const TORCH_LIGHT_COLOR = new THREE.Color(1.0, 0.82, 0.58);

/** 영역 배열에서 칸 번호 */
function getRegionIndex(regionX, y, regionZ) {
  return (y * REGION_SIZE + regionZ) * REGION_SIZE + regionX;
}

/** 청크 배열에서 칸 번호 (world.js 와 같은 규칙) */
function getChunkIndex(localX, y, localZ) {
  return (y * CHUNK_SIZE + localZ) * CHUNK_SIZE + localX;
}

/**
 * 청크 하나(+ 둘레)의 빛을 계산한다.
 * @param {(chunkX: number, chunkZ: number) => Uint8Array|null} getChunkBlocks - 청크 블록 배열 (없으면 null)
 * @param {number} chunkX
 * @param {number} chunkZ
 * @returns {{sky: Uint8Array, block: Uint8Array, sample: (localX: number, y: number, localZ: number) => number[]}}
 */
export function computeChunkLight(getChunkBlocks, chunkX, chunkZ) {
  const cellCount = REGION_SIZE * REGION_SIZE * WORLD_HEIGHT;
  const ids = readRegionBlocks(getChunkBlocks, chunkX, chunkZ, cellCount);
  const sky = new Uint8Array(cellCount);
  const block = new Uint8Array(cellCount);
  spreadLight(ids, sky, seedSkyLight(ids, sky));
  spreadLight(ids, block, seedBlockLight(ids, block));
  return {
    sky,
    block,
    /** 청크 안쪽 칸만 청크 배열 순서로 복사한다. */
    copyChunkPart(targetSky, targetBlock) {
      for (let y = 0; y < WORLD_HEIGHT; y++) {
        for (let localZ = 0; localZ < CHUNK_SIZE; localZ++) {
          const regionStart = getRegionIndex(MARGIN, y, localZ + MARGIN);
          const chunkStart = getChunkIndex(0, y, localZ);
          targetSky.set(sky.subarray(regionStart, regionStart + CHUNK_SIZE), chunkStart);
          targetBlock.set(block.subarray(regionStart, regionStart + CHUNK_SIZE), chunkStart);
        }
      }
    },
    // 청크 안 좌표(-MARGIN ~ 16+MARGIN)의 [하늘빛, 블록빛]. 영역 밖이면 하늘빛 15로 본다
    sample(localX, y, localZ) {
      if (y >= WORLD_HEIGHT) {
        return [MAX_LIGHT, 0];
      }
      if (y < 0) {
        return [0, 0];
      }
      const regionX = localX + MARGIN;
      const regionZ = localZ + MARGIN;
      if (regionX < 0 || regionX >= REGION_SIZE || regionZ < 0 || regionZ >= REGION_SIZE) {
        return [MAX_LIGHT, 0];
      }
      const index = getRegionIndex(regionX, y, regionZ);
      return [sky[index], block[index]];
    },
  };
}

/** 영역 안 모든 칸의 블록 번호를 한 배열로 모은다. (청크를 매번 찾지 않도록 기둥 단위로 복사) */
function readRegionBlocks(getChunkBlocks, chunkX, chunkZ, cellCount) {
  const ids = new Uint8Array(cellCount);
  const startX = chunkX * CHUNK_SIZE - MARGIN;
  const startZ = chunkZ * CHUNK_SIZE - MARGIN;
  for (let regionZ = 0; regionZ < REGION_SIZE; regionZ++) {
    for (let regionX = 0; regionX < REGION_SIZE; regionX++) {
      const worldX = startX + regionX;
      const worldZ = startZ + regionZ;
      const sourceChunkX = Math.floor(worldX / CHUNK_SIZE);
      const sourceChunkZ = Math.floor(worldZ / CHUNK_SIZE);
      const blocks = getChunkBlocks(sourceChunkX, sourceChunkZ);
      if (!blocks) {
        continue;
      }
      const localX = worldX - sourceChunkX * CHUNK_SIZE;
      const localZ = worldZ - sourceChunkZ * CHUNK_SIZE;
      for (let y = 0; y < WORLD_HEIGHT; y++) {
        ids[getRegionIndex(regionX, y, regionZ)] = blocks[getChunkIndex(localX, y, localZ)];
      }
    }
  }
  return ids;
}

/**
 * 하늘빛 시작: 기둥 맨 위에서 아래로 내려가며 불투명 블록을 만나기 전까지 15.
 * 물은 한 칸마다 1씩 어두워진다. 옆 칸이 더 어두운 칸만 퍼뜨리기 큐에 넣는다. (계산량 줄이기)
 */
function seedSkyLight(ids, sky) {
  // 기둥마다 하늘빛 15 가 끝나는 높이(그 아래는 어둡다)
  const litBottom = new Int32Array(REGION_SIZE * REGION_SIZE);
  const queue = [];
  for (let regionZ = 0; regionZ < REGION_SIZE; regionZ++) {
    for (let regionX = 0; regionX < REGION_SIZE; regionX++) {
      let light = MAX_LIGHT;
      let y = WORLD_HEIGHT - 1;
      for (; y >= 0 && light > 0; y--) {
        const index = getRegionIndex(regionX, y, regionZ);
        if (isBlockOpaque(ids[index])) {
          break;
        }
        if (getBlockLiquid(ids[index])) {
          light -= 1;
          // 물속은 빛이 줄어드니 옆으로도 퍼뜨린다
          queue.push(index);
        }
        sky[index] = light;
      }
      litBottom[regionZ * REGION_SIZE + regionX] = y + 1;
    }
  }
  // 옆 기둥보다 낮게 내려간 하늘빛만 옆으로 퍼질 수 있다 (나머지는 이웃도 이미 15)
  for (let regionZ = 0; regionZ < REGION_SIZE; regionZ++) {
    for (let regionX = 0; regionX < REGION_SIZE; regionX++) {
      const bottom = litBottom[regionZ * REGION_SIZE + regionX];
      let highestNeighbor = bottom;
      for (const [stepX, stepZ] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const nextX = regionX + stepX;
        const nextZ = regionZ + stepZ;
        if (nextX >= 0 && nextX < REGION_SIZE && nextZ >= 0 && nextZ < REGION_SIZE) {
          highestNeighbor = Math.max(highestNeighbor, litBottom[nextZ * REGION_SIZE + nextX]);
        }
      }
      for (let y = bottom; y < Math.min(highestNeighbor + 1, WORLD_HEIGHT); y++) {
        const index = getRegionIndex(regionX, y, regionZ);
        if (sky[index] > 1) {
          queue.push(index);
        }
      }
    }
  }
  return queue;
}

/** 빛을 내는 블록(횃불·용암)을 큐에 넣는다. */
function seedBlockLight(ids, block) {
  const queue = [];
  for (let index = 0; index < ids.length; index++) {
    const emitted = ids[index] === 0 ? 0 : getBlockLightLevel(ids[index]);
    if (emitted > 0) {
      block[index] = emitted;
      queue.push(index);
    }
  }
  return queue;
}

/** 칸 번호 → [x, y, z] 를 돌려준다. */
function splitIndex(index) {
  const regionX = index % REGION_SIZE;
  const regionZ = Math.floor(index / REGION_SIZE) % REGION_SIZE;
  const y = Math.floor(index / (REGION_SIZE * REGION_SIZE));
  return [regionX, y, regionZ];
}

/** 너비 우선 탐색으로 빛을 퍼뜨린다. 불투명 블록은 빛이 들어가지 않는다. */
function spreadLight(ids, light, queue) {
  for (let head = 0; head < queue.length; head++) {
    const index = queue[head];
    const nextLight = light[index] - 1;
    if (nextLight <= 0) {
      continue;
    }
    const [regionX, y, regionZ] = splitIndex(index);
    for (const [stepX, stepY, stepZ] of NEIGHBOR_STEPS) {
      const nextX = regionX + stepX;
      const nextY = y + stepY;
      const nextZ = regionZ + stepZ;
      if (nextX < 0 || nextX >= REGION_SIZE || nextZ < 0 || nextZ >= REGION_SIZE || nextY < 0 || nextY >= WORLD_HEIGHT) {
        continue;
      }
      const nextIndex = getRegionIndex(nextX, nextY, nextZ);
      if (light[nextIndex] >= nextLight || isBlockOpaque(ids[nextIndex])) {
        continue;
      }
      light[nextIndex] = nextLight;
      queue.push(nextIndex);
    }
  }
}

/**
 * 모든 블록 재질이 함께 쓰는 셰이더 값. minDarkness 를 바꾸면 곧바로 모든 블록의 "가장 어두운 밝기"가 바뀐다.
 * (네더는 조금 밝게, 야간 투시 물약은 1 = 어디서나 환하게)
 */
export const blockLightUniforms = { minDarkness: { value: CONFIG.MIN_DARKNESS } };

/**
 * 블록 재질이 꼭짓점의 빛(light 속성: 하늘빛, 블록빛 0~1)을 쓰도록 셰이더를 고친다.
 *   최종 색 = max(햇빛·달빛 조명 × 하늘빛 밝기, 텍스처 색 × 횃불색 × 블록빛 밝기)
 *   밝기 곡선은 마인크래프트처럼 한 단계마다 0.8배씩 어두워진다.
 * @param {THREE.Material} material
 */
export function applyBlockLightShader(material) {
  material.onBeforeCompile = (shader) => {
    shader.uniforms.torchColor = { value: TORCH_LIGHT_COLOR };
    shader.uniforms.minDarkness = blockLightUniforms.minDarkness;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec2 light;\nvarying vec2 vLight;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvLight = light;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec2 vLight;\nuniform vec3 torchColor;\nuniform float minDarkness;')
      .replace('#include <opaque_fragment>', `
        float skyBrightness = mix(minDarkness, 1.0, pow(0.8, (1.0 - vLight.x) * 15.0));
        float torchBrightness = vLight.y > 0.0 ? pow(0.8, (1.0 - vLight.y) * 15.0) : 0.0;
        outgoingLight = max(outgoingLight * skyBrightness, diffuseColor.rgb * torchColor * torchBrightness);
        #include <opaque_fragment>`);
  };
  // 같은 셰이더 코드를 쓰는 다른 재질과 캐시가 섞이지 않게 이름표를 단다
  material.customProgramCacheKey = () => 'voxel-block-light';
  material.needsUpdate = true;
}

/** 빛 단계(0~15)를 셰이더 값(0~1)으로 */
export function toShaderLight(level) {
  return level / MAX_LIGHT;
}
