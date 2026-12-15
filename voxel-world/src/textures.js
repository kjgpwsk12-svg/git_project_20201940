/**
 * textures.js
 * 역할: 16×16 픽셀아트 블록 텍스처를 코드로 그려 한 장의 "아틀라스(모음 그림)"로 만든다.
 * 이미지 파일을 쓰지 않으므로 로딩 실패·저작권 걱정이 없다.
 * 사용처: world.js(블록 면 UV), ui.js(단축바 아이콘)
 * 의존: three
 */
import * as THREE from 'three';
import { createRandom } from './noise.js';
import { DYE_COLORS } from './config.js';

// 텍스처 한 칸의 픽셀 크기
export const TILE_SIZE_PX = 16;
// 아틀라스에 넣을 텍스처 이름 (순서 = 가로 위치)
const TILE_NAMES = [
  'grass-top', 'grass-side', 'dirt', 'stone', 'wood-side', 'wood-top',
  'planks', 'brick', 'sand', 'snow', 'leaves',
  'cobblestone', 'coal-ore', 'iron-ore', 'furnace-front', 'furnace-top', 'workbench-top', 'workbench-side',
  'farmland-top', 'wheat-0', 'wheat-1', 'wheat-2', 'wheat-3', 'workbench-front', 'furnace-side',
  // 다이아몬드·바다 업데이트
  'water', 'lava', 'diamond-ore', 'gold-ore', 'diamond-block', 'gold-block', 'gravel', 'glass',
  'tall-grass', 'flower-red', 'flower-yellow', 'seagrass',
  'coral-red', 'coral-yellow', 'coral-blue', 'coral-pink',
  'cactus-side', 'cactus-top', 'chest-front', 'chest-side', 'chest-top',
  // 생활·바이옴 업데이트
  'storage-chest-top', 'storage-chest-side', 'storage-chest-front', 'bed-top', 'bed-side', 'torch',
  'enchant-top', 'enchant-side', 'obsidian', 'ice',
  'spruce-wood-side', 'spruce-wood-top', 'spruce-leaves', 'jungle-wood-side', 'jungle-wood-top', 'jungle-leaves',
  'melon-side', 'melon-top', 'mycelium-top', 'mycelium-side', 'mushroom-cap', 'mushroom-stem', 'mushroom-small',
  // 건축 업데이트
  'door-lower', 'door-upper', 'door-icon', 'ladder',
  // 색깔 업데이트: 16색 양털·색유리 + 수레국화
  ...DYE_COLORS.map((dye) => `wool-${dye.id}`),
  ...DYE_COLORS.map((dye) => `stained-glass-${dye.id}`),
  'flower-blue',
  // 레드스톤 업데이트
  'redstone-ore', 'redstone-dust-off', 'redstone-dust-on', 'lever-handle', 'redstone-lamp-off', 'redstone-lamp-on',
  'lever-icon', 'button-icon', 'plate-icon',
  // 농사 업데이트
  'carrot-0', 'carrot-1', 'carrot-2', 'carrot-3', 'potato-0', 'potato-1', 'potato-2', 'potato-3', 'sugar-cane',
  // 거래 업데이트
  'emerald-ore',
  // 별무리 군도
  'starstone', 'crystal-grass-top', 'crystal-grass-side', 'star-crystal', 'star-gate', 'star-gate-top',
  // 네더
  'netherrack', 'soul-sand', 'glowstone', 'quartz-ore', 'nether-brick', 'nether-portal',
  'nether-wart-0', 'nether-wart-1', 'nether-wart-2', 'nether-wart-3', 'brewing-stand', 'brewing-stand-top',
  // 별무리 군도 재료
  'meteor-ore', 'meteor-ore-top', 'star-block', 'star-lantern',
];

/** 텍스처 이름의 아틀라스 가로 위치(칸 번호) */
export function getTileIndex(tileName) {
  return TILE_NAMES.indexOf(tileName);
}
// 옆 칸 색이 번져 보이지 않도록 UV를 칸 안쪽으로 살짝 줄이는 양(칸 너비 대비)
const UV_INSET = 0.002;

// ===== 1. 그리기 도우미 =====

/**
 * 16진수 색을 [r, g, b]로 바꾼다.
 * @param {number} hexColor - 예: 0x5fa83a
 * @returns {number[]} 0~255 값 세 개
 */
function getRgb(hexColor) {
  return [(hexColor >> 16) & 255, (hexColor >> 8) & 255, hexColor & 255];
}

/**
 * 픽셀 하나를 칠한다. brightness로 밝기를 조절해 자연스러운 얼룩을 만든다.
 */
function paintPixel(pixels, x, y, hexColor, brightness = 1) {
  if (x < 0 || x >= TILE_SIZE_PX || y < 0 || y >= TILE_SIZE_PX) {
    return;
  }
  const [red, green, blue] = getRgb(hexColor);
  const index = (y * TILE_SIZE_PX + x) * 4;
  pixels[index] = Math.min(255, red * brightness);
  pixels[index + 1] = Math.min(255, green * brightness);
  pixels[index + 2] = Math.min(255, blue * brightness);
  pixels[index + 3] = 255;
}

/** 픽셀을 투명하게 비운다. (나뭇잎 틈, 밀 배경) */
function clearPixel(pixels, x, y) {
  pixels[(y * TILE_SIZE_PX + x) * 4 + 3] = 0;
}

/** 색 목록 중 하나를 무작위로 고른다. */
function pickColor(random, colors) {
  return colors[Math.floor(random() * colors.length)];
}

/**
 * 칸 전체를 기본색으로 칠하되 픽셀마다 밝기를 조금씩 다르게 한다.
 * @param {number} variation - 밝기 흔들림 폭 (0.1 = ±10%)
 */
function fillSpeckled(pixels, random, hexColor, variation) {
  for (let y = 0; y < TILE_SIZE_PX; y++) {
    for (let x = 0; x < TILE_SIZE_PX; x++) {
      paintPixel(pixels, x, y, hexColor, 1 + (random() * 2 - 1) * variation);
    }
  }
}

// ===== 2. 텍스처별 그림 =====
// 팔레트: 채도를 살짝 낮춘 밝은 자연색. 모든 텍스처가 같은 톤을 쓰도록 여기서만 색을 정한다

const PAINTERS = {
  'grass-top': (pixels, random) => {
    fillSpeckled(pixels, random, 0x67ad40, 0.14);
    // 듬성듬성 밝은 풀잎
    for (let i = 0; i < 18; i++) {
      paintPixel(pixels, Math.floor(random() * 16), Math.floor(random() * 16), 0x86c75a, 1);
    }
  },
  dirt: (pixels, random) => {
    fillSpeckled(pixels, random, 0x8a5b36, 0.12);
    // 작은 돌 알갱이
    for (let i = 0; i < 10; i++) {
      paintPixel(pixels, Math.floor(random() * 16), Math.floor(random() * 16), 0x6e4628, 1);
    }
  },
  'grass-side': (pixels, random) => {
    PAINTERS.dirt(pixels, random);
    // 윗부분 3~5픽셀을 들쭉날쭉하게 잔디로 덮는다
    for (let x = 0; x < TILE_SIZE_PX; x++) {
      const grassDepth = 3 + Math.floor(random() * 3);
      for (let y = 0; y < grassDepth; y++) {
        paintPixel(pixels, x, y, 0x67ad40, 1 + (random() * 2 - 1) * 0.14);
      }
    }
  },
  stone: (pixels, random) => {
    fillSpeckled(pixels, random, 0x8e8e8e, 0.1);
    // 짧은 금(어두운 선)
    for (let i = 0; i < 5; i++) {
      let x = Math.floor(random() * 16);
      const y = Math.floor(random() * 16);
      const length = 2 + Math.floor(random() * 3);
      for (let step = 0; step < length && x < 16; step++, x++) {
        paintPixel(pixels, x, y, 0x6c6c6c, 1);
      }
    }
  },
  'wood-side': (pixels, random) => {
    // 나무껍질: 세로로 길게 갈라진 골(어두운 줄)이 구불구불 내려가고, 사이사이 밝은 결
    const columnShade = Array.from({ length: TILE_SIZE_PX }, () => 0.88 + random() * 0.2);
    for (let x = 0; x < TILE_SIZE_PX; x++) {
      for (let y = 0; y < TILE_SIZE_PX; y++) {
        paintPixel(pixels, x, y, 0x6e5232, columnShade[x] + (random() * 2 - 1) * 0.05);
      }
    }
    for (const grooveStartX of [1, 5, 8, 12, 14]) {
      let grooveX = grooveStartX;
      for (let y = 0; y < TILE_SIZE_PX; y++) {
        paintPixel(pixels, grooveX, y, 0x45321d, 1);
        if (random() < 0.2) {
          grooveX = (grooveX + (random() < 0.5 ? 1 : -1) + TILE_SIZE_PX) % TILE_SIZE_PX;
        }
      }
    }
    for (let i = 0; i < 10; i++) {
      paintPixel(pixels, Math.floor(random() * 16), Math.floor(random() * 16), 0x8c6a42, 1);
    }
  },
  'wood-top': (pixels, random) => {
    // 자른 단면: 밝은 속살에 동심원 나이테, 가장자리는 껍질
    for (let y = 0; y < TILE_SIZE_PX; y++) {
      for (let x = 0; x < TILE_SIZE_PX; x++) {
        const isBark = x === 0 || y === 0 || x === 15 || y === 15;
        const ringDistance = Math.max(Math.abs(x - 7.5), Math.abs(y - 7.5)) + Math.hypot(x - 7.5, y - 7.5) * 0.15;
        const ringColor = Math.floor(ringDistance) % 2 === 0 ? 0xb8915a : 0xa37e4b;
        paintPixel(pixels, x, y, isBark ? 0x5c4228 : ringColor, 1 + (random() * 2 - 1) * 0.04);
      }
    }
    paintPixel(pixels, 7, 7, 0x8a6538, 1);
    paintPixel(pixels, 8, 8, 0x8a6538, 1);
  },
  planks: (pixels, random) => {
    // 판자 4장을 가로로 쌓은 모양. 판마다 색이 조금씩 다르고, 끝 이음새 위치가 엇갈린다
    const boardColors = [0xb48a52, 0xaa8049, 0xb98f58, 0xa98250];
    const seamXs = [4, 11, 7, 2];
    for (let y = 0; y < TILE_SIZE_PX; y++) {
      const board = Math.floor(y / 4);
      const lineInBoard = y % 4;
      for (let x = 0; x < TILE_SIZE_PX; x++) {
        let color = boardColors[board];
        let shade = 1 + (random() * 2 - 1) * 0.05;
        if (lineInBoard === 3) {
          color = 0x7a5a32;           // 판 사이 틈
        } else if (x === seamXs[board]) {
          color = 0x8a6538;           // 판 끝 이음새
        } else if (lineInBoard === 0) {
          shade += 0.08;              // 판 위쪽 모서리는 빛을 받아 밝게
        } else if (random() < 0.08) {
          shade -= 0.12;              // 나뭇결
        }
        paintPixel(pixels, x, y, color, shade);
      }
    }
  },
  brick: (pixels, random) => {
    // 회색 줄눈 위에 붉은 벽돌을 엇갈려 쌓는다
    for (let y = 0; y < TILE_SIZE_PX; y++) {
      const row = Math.floor(y / 4);
      for (let x = 0; x < TILE_SIZE_PX; x++) {
        const shiftedX = (x + (row % 2) * 4) % 8;
        const isMortar = y % 4 === 3 || shiftedX === 7;
        const color = isMortar ? 0xcfc6b8 : 0xa5463b;
        paintPixel(pixels, x, y, color, 1 + (random() * 2 - 1) * (isMortar ? 0.04 : 0.1));
      }
    }
  },
  sand: (pixels, random) => {
    fillSpeckled(pixels, random, 0xdcc98a, 0.07);
    for (let i = 0; i < 12; i++) {
      paintPixel(pixels, Math.floor(random() * 16), Math.floor(random() * 16), 0xc4ae6e, 1);
    }
  },
  snow: (pixels, random) => {
    fillSpeckled(pixels, random, 0xf2f6fa, 0.03);
    for (let i = 0; i < 8; i++) {
      paintPixel(pixels, Math.floor(random() * 16), Math.floor(random() * 16), 0xd6e4f0, 1);
    }
  },
  leaves: (pixels, random) => {
    // 여러 초록 잎 + 약 20% 는 투명한 틈 (뒤의 잎·하늘이 비쳐 보인다)
    const leafColors = [0x3f8f34, 0x4fa33f, 0x5cb547, 0x35782c, 0x478f38];
    for (let y = 0; y < TILE_SIZE_PX; y++) {
      for (let x = 0; x < TILE_SIZE_PX; x++) {
        if (random() < 0.2) {
          clearPixel(pixels, x, y);
        } else {
          paintPixel(pixels, x, y, pickColor(random, leafColors), 1);
        }
      }
    }
  },
  cobblestone: (pixels, random) => {
    paintCobbles(pixels, random, 0x8a8a8a);
  },
  'coal-ore': (pixels, random) => {
    PAINTERS.stone(pixels, random);
    paintOreClusters(pixels, random, 0x2a2a2a, 0x4d4d4d);
  },
  'iron-ore': (pixels, random) => {
    PAINTERS.stone(pixels, random);
    paintOreClusters(pixels, random, 0xc89a72, 0xe6c3a0);
  },
  'furnace-top': (pixels, random) => {
    fillSpeckled(pixels, random, 0x9c9c9c, 0.05);
    drawBorder(pixels, 0x6e6e6e);
    // 위판 가운데 이음매
    for (let i = 2; i < 14; i++) {
      paintPixel(pixels, i, 7, 0x868686, 1);
    }
  },
  'furnace-side': (pixels, random) => {
    paintStoneBricks(pixels, random, 0x8c8c8c);
  },
  'furnace-front': (pixels, random) => {
    paintStoneBricks(pixels, random, 0x8c8c8c);
    // 위쪽 환기구
    for (let x = 5; x <= 10; x++) {
      paintPixel(pixels, x, 3, 0x5c5c5c, 1);
      paintPixel(pixels, x, 4, 0x2a2420, 1);
    }
    // 불 넣는 입구: 테두리 + 어두운 안쪽 + 아래 창살
    for (let y = 8; y <= 14; y++) {
      for (let x = 3; x <= 12; x++) {
        const isFrame = y === 8 || y === 14 || x === 3 || x === 12;
        paintPixel(pixels, x, y, isFrame ? 0x5a5a5a : 0x1d1916, 1);
      }
    }
    for (let x = 4; x <= 11; x += 2) {
      paintPixel(pixels, x, 12, 0x4a4038, 1);
      paintPixel(pixels, x, 13, 0x4a4038, 1);
    }
  },
  'workbench-top': (pixels, random) => {
    PAINTERS.planks(pixels, random);
    // 상판 테두리(두 줄)와 3×3 작업칸 선
    for (let i = 0; i < TILE_SIZE_PX; i++) {
      for (const edge of [0, 15]) {
        paintPixel(pixels, i, edge, 0x5a4026, 1);
        paintPixel(pixels, edge, i, 0x5a4026, 1);
      }
      for (const edge of [1, 14]) {
        if (i > 0 && i < 15) {
          paintPixel(pixels, i, edge, 0x8f6a3e, 1);
          paintPixel(pixels, edge, i, 0x8f6a3e, 1);
        }
      }
    }
    for (let i = 2; i < 14; i++) {
      for (const line of [6, 10]) {
        paintPixel(pixels, i, line, 0x7a5a32, 1);
        paintPixel(pixels, line, i, 0x7a5a32, 1);
      }
    }
  },
  'workbench-front': (pixels, random) => {
    paintWorkbenchBody(pixels, random);
    // 톱: 회색 톱날(아래쪽에 톱니) + 갈색 손잡이
    for (let x = 3; x <= 10; x++) {
      paintPixel(pixels, x, 6, 0xc8c8c8, 1);
      paintPixel(pixels, x, 7, 0xa8a8a8, 1);
      if (x % 2 === 0) {
        paintPixel(pixels, x, 8, 0x8a8a8a, 1);
      }
    }
    paintPixel(pixels, 11, 6, 0x5a3d22, 1);
    paintPixel(pixels, 12, 6, 0x5a3d22, 1);
    paintPixel(pixels, 11, 7, 0x5a3d22, 1);
    paintPixel(pixels, 12, 7, 0x7a5232, 1);
    // 망치: 손잡이(세로) + 쇠머리
    for (let y = 10; y <= 13; y++) {
      paintPixel(pixels, 6, y, 0x6b4a2b, 1);
    }
    for (let x = 4; x <= 8; x++) {
      paintPixel(pixels, x, 9, 0x7d7d7d, 1);
    }
  },
  'workbench-side': (pixels, random) => {
    paintWorkbenchBody(pixels, random);
    // 선반 위에 놓인 집게와 끌
    for (let y = 6; y <= 12; y++) {
      paintPixel(pixels, 4 + (y > 9 ? 1 : 0), y, 0x8a8a8a, 1);
      paintPixel(pixels, 7 - (y > 9 ? 1 : 0), y, 0x8a8a8a, 1);
    }
    for (let y = 6; y <= 12; y++) {
      paintPixel(pixels, 11, y, y < 9 ? 0xb5b5b5 : 0x6b4a2b, 1);
    }
  },
};

/**
 * 작업대 옆면 공통: 판자 몸통 + 위쪽 두꺼운 상판 + 양옆 다리 + 가운데 어두운 공간
 */
function paintWorkbenchBody(pixels, random) {
  PAINTERS.planks(pixels, random);
  for (let y = 0; y < TILE_SIZE_PX; y++) {
    for (let x = 0; x < TILE_SIZE_PX; x++) {
      const isTop = y < 3;
      const isLeg = x < 2 || x > 13;
      if (isTop) {
        paintPixel(pixels, x, y, y === 2 ? 0x4a3420 : 0x6b4a2b, 1 + (random() * 2 - 1) * 0.05);
      } else if (isLeg) {
        paintPixel(pixels, x, y, x === 1 || x === 14 ? 0x5a4026 : 0x6b4a2b, 1);
      } else {
        // 다리 사이 안쪽은 그늘져 어둡게
        paintPixel(pixels, x, y, 0x8a6a42, 0.8 + (random() * 2 - 1) * 0.04);
      }
    }
  }
}

/** 매끈한 돌벽돌: 4줄 높이 벽돌을 엇갈려 쌓는다. (화로 몸통) */
function paintStoneBricks(pixels, random, baseColor) {
  for (let y = 0; y < TILE_SIZE_PX; y++) {
    const row = Math.floor(y / 4);
    for (let x = 0; x < TILE_SIZE_PX; x++) {
      const shiftedX = (x + (row % 2) * 4) % 8;
      const isMortar = y % 4 === 3 || shiftedX === 7;
      const isHighlight = y % 4 === 0 && !isMortar;
      const color = isMortar ? 0x5e5e5e : baseColor;
      paintPixel(pixels, x, y, color, (isHighlight ? 1.1 : 1) + (random() * 2 - 1) * 0.05);
    }
  }
}

// 경작지: 어두운 흙에 가로 고랑
PAINTERS['farmland-top'] = (pixels, random) => {
  fillSpeckled(pixels, random, 0x5e3b22, 0.1);
  for (let y = 0; y < TILE_SIZE_PX; y += 4) {
    for (let x = 0; x < TILE_SIZE_PX; x++) {
      paintPixel(pixels, x, y, 0x3e2614, 1);
    }
  }
};

// 밀 4단계 그림: 투명 배경 위에 줄기를 세운다. 단계가 높을수록 키가 크고 노랗다
const WHEAT_LOOKS = [
  { height: 4, stem: 0x5faa3a, head: 0x5faa3a },
  { height: 8, stem: 0x58a035, head: 0x7cb840 },
  { height: 12, stem: 0x6c9a32, head: 0xa8b840 },
  { height: 15, stem: 0x9a8a3a, head: 0xd8b84a },
];
WHEAT_LOOKS.forEach((look, stageIndex) => {
  PAINTERS[`wheat-${stageIndex}`] = (pixels, random) => {
    // 전체를 투명하게 비운 뒤(알파 0) 줄기만 칠한다
    pixels.fill(0);
    for (const stemX of [1, 4, 7, 10, 13]) {
      const stemHeight = look.height - Math.floor(random() * 3);
      for (let step = 0; step < stemHeight; step++) {
        const isHead = step >= stemHeight - 3 && stageIndex >= 2;
        paintPixel(pixels, stemX + (step % 5 === 4 ? 1 : 0), 15 - step, isHead ? look.head : look.stem, 1);
      }
    }
  };
});

// 당근·감자 4단계: 잎이 무성해지고, 다 자라면 땅 위로 열매 끝이 보인다
function paintRootCrop(pixels, random, stageIndex, leafColor, rootColor) {
  pixels.fill(0);
  const leafHeight = 3 + stageIndex * 3;
  for (const stemX of [2, 6, 10, 13]) {
    const height = leafHeight - Math.floor(random() * 2);
    for (let step = 0; step < height; step++) {
      const x = stemX + (step > height / 2 ? (step % 2 === 0 ? 1 : -1) : 0);
      paintPixel(pixels, x, 15 - step, leafColor, 0.85 + random() * 0.3);
      if (step > 1 && step % 3 === 0) {
        paintPixel(pixels, x + 1, 15 - step, leafColor, 1.1);
      }
    }
    if (stageIndex === 3) {
      paintPixel(pixels, stemX, 15, rootColor, 1);
      paintPixel(pixels, stemX + 1, 15, rootColor, 0.85);
      paintPixel(pixels, stemX, 14, rootColor, 1.1);
    }
  }
}
for (let stageIndex = 0; stageIndex < 4; stageIndex++) {
  PAINTERS[`carrot-${stageIndex}`] = (pixels, random) => paintRootCrop(pixels, random, stageIndex, 0x4fa83a, 0xf0862a);
  PAINTERS[`potato-${stageIndex}`] = (pixels, random) => paintRootCrop(pixels, random, stageIndex, 0x3f9a3a, 0xc8a85a);
}
// 사탕수수: 마디가 있는 연두색 줄기 세 가닥
PAINTERS['sugar-cane'] = (pixels, random) => {
  pixels.fill(0);
  for (const stemX of [3, 7, 11]) {
    const offsetY = Math.floor(random() * 4);
    for (let y = 0; y < TILE_SIZE_PX; y++) {
      const isJoint = (y + offsetY) % 5 === 0;
      paintPixel(pixels, stemX, y, isJoint ? 0x6a9a3a : 0x9ad86a, 1);
      paintPixel(pixels, stemX + 1, y, isJoint ? 0x5a8a2a : 0x7ac04a, 1);
    }
    paintPixel(pixels, stemX + 2, 3 + offsetY, 0x6ab83a, 1);
    paintPixel(pixels, stemX - 1, 9 + (offsetY % 3), 0x6ab83a, 1);
  }
};

// ----- 다이아몬드·바다 업데이트 텍스처 -----

// 물: 투명도는 재질에서 정하고, 여기서는 잔물결 무늬만 그린다
PAINTERS.water = (pixels, random) => {
  fillSpeckled(pixels, random, 0x3f76e4, 0.05);
  for (let i = 0; i < 7; i++) {
    const startX = Math.floor(random() * 14);
    const y = Math.floor(random() * 16);
    for (let x = startX; x < startX + 3; x++) {
      paintPixel(pixels, x, y, 0x6f9cf0, 1);
    }
  }
};
// 용암: 주황 바탕에 밝은 노란 덩어리와 어두운 껍질
PAINTERS.lava = (pixels, random) => {
  for (let y = 0; y < TILE_SIZE_PX; y++) {
    for (let x = 0; x < TILE_SIZE_PX; x++) {
      const wave = Math.sin(x * 0.8 + y * 0.5) + Math.sin(y * 1.1 - x * 0.3);
      const color = wave > 1 ? 0xffd23a : wave < -1.2 ? 0xb8380f : 0xf07a1a;
      paintPixel(pixels, x, y, color, 1 + (random() * 2 - 1) * 0.06);
    }
  }
};
PAINTERS['diamond-ore'] = (pixels, random) => {
  PAINTERS.stone(pixels, random);
  paintOreClusters(pixels, random, 0x2fb8ad, 0xa8fff6);
};
PAINTERS['gold-ore'] = (pixels, random) => {
  PAINTERS.stone(pixels, random);
  paintOreClusters(pixels, random, 0xd8a820, 0xfff09a);
};
/** 반짝이는 보석·금속 블록: 테두리 + 대각선 빛 */
function paintGemBlock(pixels, random, baseColor, lightColor, darkColor) {
  fillSpeckled(pixels, random, baseColor, 0.04);
  drawBorder(pixels, darkColor);
  for (let i = 2; i < 8; i++) {
    paintPixel(pixels, i, 9 - i, lightColor, 1);
    paintPixel(pixels, i + 5, 14 - i, lightColor, 1);
  }
}
PAINTERS['diamond-block'] = (pixels, random) => paintGemBlock(pixels, random, 0x62dcd0, 0xd8fffb, 0x2a9a90);
PAINTERS['gold-block'] = (pixels, random) => paintGemBlock(pixels, random, 0xf2cf3a, 0xfff7c0, 0xb88a14);
PAINTERS.gravel = (pixels, random) => {
  const stones = [0x8a827c, 0x6e6864, 0xa39a92, 0x5c5653];
  for (let y = 0; y < TILE_SIZE_PX; y++) {
    for (let x = 0; x < TILE_SIZE_PX; x++) {
      paintPixel(pixels, x, y, pickColor(random, stones), 1);
    }
  }
};
// 유리: 테두리와 반사선만 칠하고 안은 투명하게 비운다
PAINTERS.glass = (pixels) => {
  pixels.fill(0);
  drawBorder(pixels, 0xd8eef2);
  for (let i = 3; i < 7; i++) {
    paintPixel(pixels, i, 9 - i, 0xffffff, 1);
  }
  paintPixel(pixels, 11, 12, 0xffffff, 1);
  paintPixel(pixels, 12, 11, 0xffffff, 1);
};
/** 투명 배경 위에 아래에서 위로 휘어 올라가는 풀잎을 그린다. */
function paintBlades(pixels, random, colors, bladeCount, maxHeight) {
  pixels.fill(0);
  for (let blade = 0; blade < bladeCount; blade++) {
    let x = 1 + Math.floor(random() * 14);
    const height = Math.floor(maxHeight * (0.5 + random() * 0.5));
    for (let step = 0; step < height; step++) {
      paintPixel(pixels, x, 15 - step, pickColor(random, colors), 1);
      if (random() < 0.25) {
        x = Math.max(0, Math.min(15, x + (random() < 0.5 ? 1 : -1)));
      }
    }
  }
}
PAINTERS['tall-grass'] = (pixels, random) => paintBlades(pixels, random, [0x5fa83a, 0x6fbd45, 0x4f9431], 9, 13);
PAINTERS.seagrass = (pixels, random) => paintBlades(pixels, random, [0x3f9a4a, 0x2f8a5a, 0x56b060], 6, 16);
/** 꽃: 초록 줄기 + 잎 + 꽃잎 동그라미 + 가운데 */
function paintFlower(pixels, petalColor, centerColor) {
  pixels.fill(0);
  for (let y = 7; y < 16; y++) {
    paintPixel(pixels, 7, y, 0x3f8f34, 1);
  }
  paintPixel(pixels, 6, 11, 0x4fa33f, 1);
  paintPixel(pixels, 5, 10, 0x4fa33f, 1);
  paintPixel(pixels, 8, 12, 0x4fa33f, 1);
  paintPixel(pixels, 9, 11, 0x4fa33f, 1);
  for (const [offsetX, offsetY] of [[0, -2], [2, 0], [0, 2], [-2, 0], [1, -1], [1, 1], [-1, 1], [-1, -1]]) {
    paintPixel(pixels, 7 + offsetX, 5 + offsetY, petalColor, 1);
  }
  paintPixel(pixels, 7, 5, centerColor, 1);
}
PAINTERS['flower-red'] = (pixels) => paintFlower(pixels, 0xd8342c, 0xf2d24a);
PAINTERS['flower-yellow'] = (pixels) => paintFlower(pixels, 0xf2d24a, 0xd88a1a);
PAINTERS['flower-blue'] = (pixels) => paintFlower(pixels, 0x4a6ae0, 0x2a3a9a);
/** 산호: 구멍이 숭숭 뚫린 듯한 얼룩 */
function paintCoral(pixels, random, baseColor) {
  fillSpeckled(pixels, random, baseColor, 0.12);
  for (let i = 0; i < 14; i++) {
    const x = Math.floor(random() * 16);
    const y = Math.floor(random() * 16);
    paintPixel(pixels, x, y, baseColor, 0.6);
    paintPixel(pixels, x + 1, y, baseColor, 1.25);
  }
}
PAINTERS['coral-red'] = (pixels, random) => paintCoral(pixels, random, 0xe0483f);
PAINTERS['coral-yellow'] = (pixels, random) => paintCoral(pixels, random, 0xf0cf3a);
PAINTERS['coral-blue'] = (pixels, random) => paintCoral(pixels, random, 0x3f6fe0);
PAINTERS['coral-pink'] = (pixels, random) => paintCoral(pixels, random, 0xf08ac0);
PAINTERS['cactus-side'] = (pixels, random) => {
  fillSpeckled(pixels, random, 0x4f9a3a, 0.06);
  // 세로 골과 가시
  for (let y = 0; y < TILE_SIZE_PX; y++) {
    for (const x of [0, 5, 10, 15]) {
      paintPixel(pixels, x, y, 0x356f28, 1);
    }
  }
  for (let i = 0; i < 10; i++) {
    paintPixel(pixels, 2 + Math.floor(random() * 3) * 5, Math.floor(random() * 16), 0xe8e4c8, 1);
  }
};
PAINTERS['cactus-top'] = (pixels, random) => {
  fillSpeckled(pixels, random, 0x5fae45, 0.05);
  drawBorder(pixels, 0x356f28);
  paintPixel(pixels, 7, 7, 0x8fd06a, 1);
  paintPixel(pixels, 8, 8, 0x8fd06a, 1);
};
/** 상자 몸통: 짙은 판자 + 철 테두리 */
function paintChestBody(pixels, random) {
  for (let y = 0; y < TILE_SIZE_PX; y++) {
    for (let x = 0; x < TILE_SIZE_PX; x++) {
      const isBand = x < 1 || x > 14 || y < 1 || y > 14;
      const isSeam = y === 5;
      paintPixel(pixels, x, y, isBand ? 0x4a3420 : isSeam ? 0x5a3d22 : 0x9a6a2a, 1 + (random() * 2 - 1) * 0.06);
    }
  }
}
PAINTERS['chest-side'] = (pixels, random) => paintChestBody(pixels, random);
PAINTERS['chest-top'] = (pixels, random) => {
  paintChestBody(pixels, random);
  for (let x = 1; x < 15; x++) {
    paintPixel(pixels, x, 5, 0x9a6a2a, 1);
  }
};
PAINTERS['chest-front'] = (pixels, random) => {
  paintChestBody(pixels, random);
  // 금 자물쇠
  for (let y = 4; y <= 8; y++) {
    for (let x = 6; x <= 9; x++) {
      paintPixel(pixels, x, y, y === 7 && (x === 7 || x === 8) ? 0x5a4410 : 0xf2cf3a, 1);
    }
  }
};

// ===== 생활·바이옴 업데이트 텍스처 =====

/** 이미 칠한 픽셀의 색에 배율을 곱한다. (같은 무늬로 색만 다른 나무·잎을 만든다) */
function tintPixels(pixels, [redScale, greenScale, blueScale]) {
  for (let index = 0; index < pixels.length; index += 4) {
    pixels[index] = Math.min(255, pixels[index] * redScale);
    pixels[index + 1] = Math.min(255, pixels[index + 1] * greenScale);
    pixels[index + 2] = Math.min(255, pixels[index + 2] * blueScale);
  }
}
/** 같은 그림을 그리고 색만 바꾸는 그리기 함수를 만든다. */
function createTintedPainter(baseName, scale) {
  return (pixels, random) => {
    PAINTERS[baseName](pixels, random);
    tintPixels(pixels, scale);
  };
}
// 보관용 상자: 보물 상자보다 밝은 나무색 + 철 걸쇠
PAINTERS['storage-chest-side'] = createTintedPainter('chest-side', [1.18, 1.12, 1.0]);
PAINTERS['storage-chest-top'] = createTintedPainter('chest-top', [1.18, 1.12, 1.0]);
PAINTERS['storage-chest-front'] = (pixels, random) => {
  PAINTERS['storage-chest-side'](pixels, random);
  for (let y = 4; y <= 8; y++) {
    for (let x = 6; x <= 9; x++) {
      paintPixel(pixels, x, y, y === 7 && (x === 7 || x === 8) ? 0x3a3a3a : 0xc8c8c8, 1);
    }
  }
};
// 침대: 위는 빨간 이불 + 흰 베개, 옆은 이불 아래 나무 틀
PAINTERS['bed-top'] = (pixels, random) => {
  fillSpeckled(pixels, random, 0xc8342c, 0.06);
  for (let y = 1; y < 5; y++) {
    for (let x = 2; x < 14; x++) {
      paintPixel(pixels, x, y, 0xf0ece4, 1 + (random() * 2 - 1) * 0.03);
    }
  }
  for (let x = 0; x < TILE_SIZE_PX; x++) {
    paintPixel(pixels, x, 6, 0xa0281f, 1);
  }
};
PAINTERS['bed-side'] = (pixels, random) => {
  PAINTERS.planks(pixels, random);
  for (let y = 0; y < 7; y++) {
    for (let x = 0; x < TILE_SIZE_PX; x++) {
      paintPixel(pixels, x, y, 0xc8342c, 1 + (random() * 2 - 1) * 0.06);
    }
  }
  for (let y = 12; y < TILE_SIZE_PX; y++) {
    for (const x of [2, 3, 12, 13]) {
      paintPixel(pixels, x, y, 0x5c4228, 1);
    }
  }
  for (let y = 12; y < TILE_SIZE_PX; y++) {
    for (let x = 4; x < 12; x++) {
      clearPixel(pixels, x, y);
    }
  }
};
// 횃불: 투명 배경에 나무 막대 + 위쪽 불꽃
PAINTERS.torch = (pixels) => {
  pixels.fill(0);
  for (let y = 6; y < TILE_SIZE_PX; y++) {
    paintPixel(pixels, 7, y, 0x7a5a32, 1);
    paintPixel(pixels, 8, y, 0x5c4228, 1);
  }
  const flame = [[7, 3, 0xfff6c0], [8, 3, 0xffe08a], [7, 4, 0xffd04a], [8, 4, 0xffb030], [7, 5, 0xff8a1a], [8, 5, 0xffa020], [7, 2, 0xffe08a]];
  for (const [x, y, color] of flame) {
    paintPixel(pixels, x, y, color, 1);
  }
};
PAINTERS.obsidian = (pixels, random) => {
  fillSpeckled(pixels, random, 0x1a1028, 0.15);
  for (let i = 0; i < 8; i++) {
    paintPixel(pixels, Math.floor(random() * 16), Math.floor(random() * 16), 0x4a2a6a, 1);
  }
};
// 마법 부여대: 흑요석 받침 + 빨간 천 + 다이아몬드 모서리 + 펼친 책
PAINTERS['enchant-top'] = (pixels, random) => {
  fillSpeckled(pixels, random, 0x8a1f2a, 0.06);
  drawBorder(pixels, 0x5fe3d6);
  for (let y = 5; y < 11; y++) {
    for (let x = 4; x < 12; x++) {
      paintPixel(pixels, x, y, x === 7 || x === 8 ? 0x8a6a42 : 0xf0e8d0, 1);
    }
  }
};
PAINTERS['enchant-side'] = (pixels, random) => {
  PAINTERS.obsidian(pixels, random);
  for (let y = 0; y < 4; y++) {
    for (let x = 0; x < TILE_SIZE_PX; x++) {
      paintPixel(pixels, x, y, 0x8a1f2a, 1 + (random() * 2 - 1) * 0.06);
    }
  }
  for (const x of [0, 15]) {
    for (let y = 0; y < 4; y++) {
      paintPixel(pixels, x, y, 0x5fe3d6, 1);
    }
  }
};
PAINTERS.ice = (pixels, random) => {
  fillSpeckled(pixels, random, 0x9cc8f4, 0.05);
  for (let i = 2; i < 9; i++) {
    paintPixel(pixels, i, 10 - i, 0xe0f2ff, 1);
    paintPixel(pixels, i + 6, 15 - i, 0xe0f2ff, 1);
  }
};
PAINTERS['spruce-wood-side'] = createTintedPainter('wood-side', [0.7, 0.62, 0.58]);
PAINTERS['spruce-wood-top'] = createTintedPainter('wood-top', [0.8, 0.72, 0.66]);
PAINTERS['spruce-leaves'] = createTintedPainter('leaves', [0.75, 0.85, 1.05]);
PAINTERS['jungle-wood-side'] = createTintedPainter('wood-side', [1.15, 1.05, 0.8]);
PAINTERS['jungle-wood-top'] = createTintedPainter('wood-top', [1.08, 1.0, 0.85]);
PAINTERS['jungle-leaves'] = (pixels, random) => {
  // 정글 잎은 더 빽빽하고 진하다 (틈이 적다)
  const leafColors = [0x2f8a22, 0x3f9a2a, 0x4fae32, 0x287a1c];
  for (let y = 0; y < TILE_SIZE_PX; y++) {
    for (let x = 0; x < TILE_SIZE_PX; x++) {
      if (random() < 0.08) {
        clearPixel(pixels, x, y);
      } else {
        paintPixel(pixels, x, y, pickColor(random, leafColors), 1);
      }
    }
  }
};
PAINTERS['melon-side'] = (pixels, random) => {
  fillSpeckled(pixels, random, 0x6aa83a, 0.06);
  for (let y = 0; y < TILE_SIZE_PX; y++) {
    for (const x of [1, 5, 9, 13]) {
      paintPixel(pixels, x, y, 0x3f7a22, 1);
    }
  }
};
PAINTERS['melon-top'] = (pixels, random) => {
  fillSpeckled(pixels, random, 0x7ab84a, 0.06);
  drawBorder(pixels, 0x3f7a22);
  paintPixel(pixels, 7, 7, 0x8a6a3a, 1);
};
PAINTERS['mycelium-top'] = (pixels, random) => {
  fillSpeckled(pixels, random, 0x7a6a7e, 0.1);
  for (let i = 0; i < 14; i++) {
    paintPixel(pixels, Math.floor(random() * 16), Math.floor(random() * 16), 0xa898a8, 1);
  }
};
PAINTERS['mycelium-side'] = (pixels, random) => {
  PAINTERS.dirt(pixels, random);
  for (let x = 0; x < TILE_SIZE_PX; x++) {
    const depth = 2 + Math.floor(random() * 3);
    for (let y = 0; y < depth; y++) {
      paintPixel(pixels, x, y, 0x7a6a7e, 1 + (random() * 2 - 1) * 0.1);
    }
  }
};
PAINTERS['mushroom-cap'] = (pixels, random) => {
  fillSpeckled(pixels, random, 0xc8342c, 0.06);
  for (const [x, y] of [[3, 3], [10, 2], [6, 8], [12, 10], [2, 12], [8, 13]]) {
    for (const [offsetX, offsetY] of [[0, 0], [1, 0], [0, 1], [1, 1]]) {
      paintPixel(pixels, x + offsetX, y + offsetY, 0xf0ece4, 1);
    }
  }
};
PAINTERS['mushroom-stem'] = (pixels, random) => {
  fillSpeckled(pixels, random, 0xe8e0d0, 0.05);
};
PAINTERS['mushroom-small'] = (pixels) => {
  pixels.fill(0);
  for (let y = 9; y < TILE_SIZE_PX; y++) {
    paintPixel(pixels, 7, y, 0xe8e0d0, 1);
    paintPixel(pixels, 8, y, 0xd8d0c0, 1);
  }
  for (let y = 5; y < 9; y++) {
    for (let x = 4 + (y === 5 ? 1 : 0); x < 12 - (y === 5 ? 1 : 0); x++) {
      paintPixel(pixels, x, y, 0xc8342c, 1);
    }
  }
  paintPixel(pixels, 6, 6, 0xf0ece4, 1);
  paintPixel(pixels, 9, 7, 0xf0ece4, 1);
};

// ----- 건축 업데이트 -----
/** 문짝: 판자 + 테두리. 윗칸에는 창문 두 개(투명) */
function paintDoor(pixels, random, hasWindow) {
  for (let y = 0; y < TILE_SIZE_PX; y++) {
    for (let x = 0; x < TILE_SIZE_PX; x++) {
      const isFrame = x < 2 || x > 13 || (hasWindow ? y < 2 : y > 13) || y === 8;
      paintPixel(pixels, x, y, isFrame ? 0x7a5a32 : 0xa8804a, 1 + (random() * 2 - 1) * 0.05);
    }
  }
  if (hasWindow) {
    for (const [startX, startY] of [[3, 3], [9, 3]]) {
      for (let y = startY; y < startY + 4; y++) {
        for (let x = startX; x < startX + 4; x++) {
          clearPixel(pixels, x, y);
        }
      }
    }
  } else {
    // 손잡이
    paintPixel(pixels, 12, 3, 0x3a3a3a, 1);
    paintPixel(pixels, 12, 4, 0x3a3a3a, 1);
  }
}
PAINTERS['door-upper'] = (pixels, random) => paintDoor(pixels, random, true);
PAINTERS['door-lower'] = (pixels, random) => paintDoor(pixels, random, false);
// 아이템 아이콘용: 문 전체를 한 칸에 줄여 그린다 (가운데 세로로 긴 문)
PAINTERS['door-icon'] = (pixels, random) => {
  pixels.fill(0);
  for (let y = 0; y < TILE_SIZE_PX; y++) {
    for (let x = 4; x < 12; x++) {
      const isFrame = x === 4 || x === 11 || y === 0 || y === 15 || y === 8;
      const isWindow = y >= 2 && y <= 5 && (x === 6 || x === 9);
      if (!isWindow) {
        paintPixel(pixels, x, y, isFrame ? 0x7a5a32 : 0xa8804a, 1 + (random() * 2 - 1) * 0.05);
      }
    }
  }
  paintPixel(pixels, 10, 10, 0x3a3a3a, 1);
};
// 사다리: 양옆 기둥 + 가로대, 나머지는 투명
PAINTERS.ladder = (pixels, random) => {
  pixels.fill(0);
  for (let y = 0; y < TILE_SIZE_PX; y++) {
    for (const x of [2, 3, 12, 13]) {
      paintPixel(pixels, x, y, 0x8a6538, 1 + (random() * 2 - 1) * 0.06);
    }
  }
  for (const y of [2, 6, 10, 14]) {
    for (let x = 4; x < 12; x++) {
      paintPixel(pixels, x, y, 0xa8804a, 1 + (random() * 2 - 1) * 0.06);
    }
  }
};

/** 칸 가장자리 1픽셀을 색칠한다. */
function drawBorder(pixels, hexColor) {
  for (let i = 0; i < TILE_SIZE_PX; i++) {
    paintPixel(pixels, i, 0, hexColor, 1);
    paintPixel(pixels, i, 15, hexColor, 1);
    paintPixel(pixels, 0, i, hexColor, 1);
    paintPixel(pixels, 15, i, hexColor, 1);
  }
}

/**
 * 크고 작은 둥근 돌이 박힌 무늬. 픽셀마다 가장 가까운 "돌 중심"을 찾아 칠하고,
 * 두 돌의 경계(가장 가까운 두 중심까지 거리가 비슷한 곳)는 어둡게 칠해 틈을 만든다.
 */
function paintCobbles(pixels, random, baseColor) {
  const centers = Array.from({ length: 9 }, () => ({
    x: random() * 16,
    y: random() * 16,
    brightness: 0.85 + random() * 0.3,
  }));
  for (let y = 0; y < TILE_SIZE_PX; y++) {
    for (let x = 0; x < TILE_SIZE_PX; x++) {
      // 타일이 이어 붙을 때 무늬가 끊기지 않도록 가장자리를 넘어가는 거리도 고려한다
      const distances = centers
        .map((center) => {
          const offsetX = Math.min(Math.abs(x - center.x), 16 - Math.abs(x - center.x));
          const offsetY = Math.min(Math.abs(y - center.y), 16 - Math.abs(y - center.y));
          return { center, distance: Math.hypot(offsetX, offsetY) };
        })
        .sort((first, second) => first.distance - second.distance);
      const isCrack = distances[1].distance - distances[0].distance < 1;
      paintPixel(pixels, x, y, isCrack ? 0x4f4f4f : baseColor, isCrack ? 1 : distances[0].center.brightness);
    }
  }
}

/** 돌 위에 광석 알갱이 덩어리 4~5개를 찍는다. */
function paintOreClusters(pixels, random, darkColor, lightColor) {
  const clusterCount = 4 + Math.floor(random() * 2);
  for (let cluster = 0; cluster < clusterCount; cluster++) {
    const startX = 1 + Math.floor(random() * 12);
    const startY = 1 + Math.floor(random() * 12);
    paintPixel(pixels, startX, startY, darkColor, 1);
    paintPixel(pixels, startX + 1, startY, darkColor, 1);
    paintPixel(pixels, startX, startY + 1, darkColor, 1);
    paintPixel(pixels, startX + 1, startY + 1, lightColor, 1);
    if (random() < 0.6) {
      paintPixel(pixels, startX + 2, startY + 1, darkColor, 1);
    }
  }
}

// ----- 색깔 업데이트: 양털·색유리 -----
/** 색을 밝게(1 보다 큼) 또는 어둡게 */
function scaleColor(hexColor, scale) {
  const channel = (shift) => Math.min(255, Math.round(((hexColor >> shift) & 255) * scale));
  return (channel(16) << 16) | (channel(8) << 8) | channel(0);
}
/** 양털: 보송한 얼룩 + 비스듬한 실 결 */
function paintWool(pixels, random, color) {
  fillSpeckled(pixels, random, color, 0.06);
  for (let y = 0; y < TILE_SIZE_PX; y++) {
    for (let x = 0; x < TILE_SIZE_PX; x++) {
      if ((x + y * 2) % 5 === 0) {
        paintPixel(pixels, x, y, color, 0.88);
      } else if ((x * 3 + y) % 7 === 0) {
        paintPixel(pixels, x, y, scaleColor(color, 1.08), 1);
      }
    }
  }
}
/** 색유리: 안쪽은 반투명한 색, 테두리는 진하게, 반사선은 밝게 (물 재질로 그려 뒤가 비친다) */
function paintStainedGlass(pixels, color) {
  const [red, green, blue] = getRgb(color);
  for (let index = 0; index < pixels.length; index += 4) {
    pixels[index] = red;
    pixels[index + 1] = green;
    pixels[index + 2] = blue;
    pixels[index + 3] = 120;
  }
  drawBorder(pixels, scaleColor(color, 0.8));
  for (let i = 3; i < 7; i++) {
    paintPixel(pixels, i, 9 - i, scaleColor(color, 1.6), 1);
  }
  paintPixel(pixels, 11, 12, scaleColor(color, 1.6), 1);
  paintPixel(pixels, 12, 11, scaleColor(color, 1.6), 1);
}
for (const dye of DYE_COLORS) {
  PAINTERS[`wool-${dye.id}`] = (pixels, random) => paintWool(pixels, random, dye.color);
  PAINTERS[`stained-glass-${dye.id}`] = (pixels) => paintStainedGlass(pixels, dye.color);
}

// ----- 레드스톤 업데이트 -----
// 레드스톤 광석: 돌 + 빨간 알갱이
PAINTERS['redstone-ore'] = (pixels, random) => {
  PAINTERS.stone(pixels, random);
  for (let i = 0; i < 7; i++) {
    const x = 1 + Math.floor(random() * 13);
    const y = 1 + Math.floor(random() * 13);
    paintPixel(pixels, x, y, 0xd8201a, 1);
    paintPixel(pixels, x + 1, y, 0xa8140e, 1);
    paintPixel(pixels, x, y + 1, 0xff4a3a, 1);
  }
};
// ----- 별무리 군도 -----
PAINTERS.starstone = (pixels, random) => {
  fillSpeckled(pixels, random, 0x5a4a78, 0.12);
  // 반짝이는 작은 점
  for (let i = 0; i < 5; i++) {
    paintPixel(pixels, Math.floor(random() * 16), Math.floor(random() * 16), 0xb8a8e8, 1);
  }
};
PAINTERS['crystal-grass-top'] = (pixels, random) => {
  fillSpeckled(pixels, random, 0x3ab8b0, 0.16);
  for (let i = 0; i < 14; i++) {
    paintPixel(pixels, Math.floor(random() * 16), Math.floor(random() * 16), 0x8af8e8, 1);
  }
};
PAINTERS['crystal-grass-side'] = (pixels, random) => {
  PAINTERS.starstone(pixels, random);
  for (let x = 0; x < TILE_SIZE_PX; x++) {
    const depth = 2 + Math.floor(random() * 3);
    for (let y = 0; y < depth; y++) {
      paintPixel(pixels, x, y, 0x3ab8b0, 0.85 + random() * 0.3);
    }
  }
};
// 별빛 수정: 연보라 결정 무늬 (스스로 빛난다)
PAINTERS['star-crystal'] = (pixels, random) => {
  fillSpeckled(pixels, random, 0xb898f0, 0.1);
  for (let i = 0; i < 4; i++) {
    const startX = Math.floor(random() * 12);
    const startY = Math.floor(random() * 12);
    for (let step = 0; step < 5; step++) {
      paintPixel(pixels, startX + step, startY + step, 0xf4e8ff, 1);
    }
  }
  drawBorder(pixels, 0x8a6ad8);
};
// 별빛 관문: 흑요석 테두리 안에 소용돌이치는 보랏빛
function paintStarGate(pixels, random) {
  for (let y = 0; y < TILE_SIZE_PX; y++) {
    for (let x = 0; x < TILE_SIZE_PX; x++) {
      const distance = Math.hypot(x - 7.5, y - 7.5);
      const swirl = Math.sin(distance * 1.3 + Math.atan2(y - 7.5, x - 7.5) * 2);
      paintPixel(pixels, x, y, swirl > 0.3 ? 0xd8a8ff : 0x6a2ac8, 0.8 + random() * 0.3);
    }
  }
  for (let i = 0; i < TILE_SIZE_PX; i++) {
    for (const edge of [0, 1, 14, 15]) {
      paintPixel(pixels, i, edge, 0x1a0e2a, 1);
      paintPixel(pixels, edge, i, 0x1a0e2a, 1);
    }
  }
}
PAINTERS['star-gate'] = paintStarGate;
PAINTERS['star-gate-top'] = paintStarGate;
// 에메랄드 광석: 돌 + 초록 보석 조각
PAINTERS['emerald-ore'] = (pixels, random) => {
  PAINTERS.stone(pixels, random);
  for (const [x, y] of [[3, 4], [10, 3], [6, 9], [11, 11], [3, 12]]) {
    paintPixel(pixels, x, y, 0x2ad86a, 1);
    paintPixel(pixels, x + 1, y, 0x1a9a4a, 1);
    paintPixel(pixels, x, y + 1, 0x1a9a4a, 1);
    paintPixel(pixels, x + 1, y + 1, 0x6affa8, 1);
  }
};
// 가루: 꺼지면 어두운 빨강, 켜지면 밝은 빨강 (가루 알갱이 얼룩)
PAINTERS['redstone-dust-off'] = (pixels, random) => fillSpeckled(pixels, random, 0x6a0a06, 0.25);
PAINTERS['redstone-dust-on'] = (pixels, random) => fillSpeckled(pixels, random, 0xf02a1a, 0.18);
PAINTERS['lever-handle'] = (pixels, random) => fillSpeckled(pixels, random, 0x8a6538, 0.12);
/** 레드스톤 램프: 테두리 + 격자 무늬 유리 속 (켜지면 노랗게 빛난다) */
function paintLamp(pixels, random, glassColor, frameColor) {
  fillSpeckled(pixels, random, glassColor, 0.1);
  for (let i = 0; i < TILE_SIZE_PX; i++) {
    for (const line of [0, 5, 10, 15]) {
      paintPixel(pixels, i, line, frameColor, 1);
      paintPixel(pixels, line, i, frameColor, 1);
    }
  }
}
PAINTERS['redstone-lamp-off'] = (pixels, random) => paintLamp(pixels, random, 0x5a3418, 0x3a2410);
PAINTERS['redstone-lamp-on'] = (pixels, random) => paintLamp(pixels, random, 0xffd27a, 0xc88a3a);
// 아이템 그림 (손에 든 모양·가방 칸)
PAINTERS['lever-icon'] = (pixels, random) => {
  pixels.fill(0);
  for (let step = 0; step < 8; step++) {
    paintPixel(pixels, 5 + step, 11 - step, 0x8a6538, 1);
    paintPixel(pixels, 6 + step, 11 - step, 0x6a4a28, 1);
  }
  for (let y = 10; y < 15; y++) {
    for (let x = 3; x < 13; x++) {
      paintPixel(pixels, x, y, 0x7d7d7d, 0.85 + random() * 0.3);
    }
  }
};
PAINTERS['button-icon'] = (pixels, random) => {
  pixels.fill(0);
  for (let y = 5; y < 11; y++) {
    for (let x = 4; x < 12; x++) {
      paintPixel(pixels, x, y, 0x9a9a9a, y === 10 ? 0.7 : 0.9 + random() * 0.2);
    }
  }
};
PAINTERS['plate-icon'] = (pixels, random) => {
  pixels.fill(0);
  for (let y = 9; y < 14; y++) {
    for (let x = 1; x < 15; x++) {
      paintPixel(pixels, x, y, 0x9a9a9a, y === 13 ? 0.7 : 0.9 + random() * 0.2);
    }
  }
};

// ----- 네더 -----
PAINTERS.netherrack = (pixels, random) => {
  fillSpeckled(pixels, random, 0x6e2622, 0.16);
  // 붉은 살결 같은 얼룩
  for (let i = 0; i < 16; i++) {
    paintPixel(pixels, Math.floor(random() * 16), Math.floor(random() * 16), random() < 0.5 ? 0x8a3430 : 0x4a1614, 1);
  }
};
// 영혼 모래: 어두운 갈색 모래 속에 희미한 얼굴 무늬
PAINTERS['soul-sand'] = (pixels, random) => {
  fillSpeckled(pixels, random, 0x52402e, 0.14);
  for (const [faceX, faceY] of [[3, 3], [10, 9]]) {
    paintPixel(pixels, faceX, faceY, 0x2a1e14, 1);
    paintPixel(pixels, faceX + 2, faceY, 0x2a1e14, 1);
    paintPixel(pixels, faceX + 1, faceY + 2, 0x2a1e14, 1);
    paintPixel(pixels, faceX + 1, faceY + 3, 0x2a1e14, 1);
  }
};
PAINTERS.glowstone = (pixels, random) => {
  fillSpeckled(pixels, random, 0xc89848, 0.12);
  for (let i = 0; i < 26; i++) {
    paintPixel(pixels, Math.floor(random() * 16), Math.floor(random() * 16), random() < 0.6 ? 0xffe8a0 : 0x8a6428, 1);
  }
};
PAINTERS['quartz-ore'] = (pixels, random) => {
  PAINTERS.netherrack(pixels, random);
  paintOreClusters(pixels, random, 0xd8ccc0, 0xfff8f0);
};
// 지옥 벽돌: 검붉은 작은 벽돌
PAINTERS['nether-brick'] = (pixels, random) => {
  for (let y = 0; y < TILE_SIZE_PX; y++) {
    const row = Math.floor(y / 4);
    for (let x = 0; x < TILE_SIZE_PX; x++) {
      const shiftedX = (x + (row % 2) * 4) % 8;
      const isMortar = y % 4 === 3 || shiftedX === 7;
      paintPixel(pixels, x, y, isMortar ? 0x1a080a : 0x40161a, 1 + (random() * 2 - 1) * 0.12);
    }
  }
};
// 지옥문: 보랏빛 물결 (반투명으로 그려진다)
PAINTERS['nether-portal'] = (pixels, random) => {
  for (let y = 0; y < TILE_SIZE_PX; y++) {
    for (let x = 0; x < TILE_SIZE_PX; x++) {
      const wave = Math.sin(x * 0.9 + Math.sin(y * 0.7) * 2) + Math.cos(y * 0.6 - x * 0.3);
      paintPixel(pixels, x, y, wave > 0.6 ? 0xd890ff : wave > -0.4 ? 0x8a2ae8 : 0x5a10b0, 0.9 + random() * 0.2);
    }
  }
};
// 지옥 사마귀 4단계: 붉은 혹이 점점 커진다
for (let stageIndex = 0; stageIndex < 4; stageIndex++) {
  PAINTERS[`nether-wart-${stageIndex}`] = (pixels, random) => {
    pixels.fill(0);
    for (const stemX of [3, 7, 11]) {
      const height = 3 + stageIndex * 2 - Math.floor(random() * 2);
      for (let step = 0; step < height; step++) {
        paintPixel(pixels, stemX + (step % 3 === 2 ? 1 : 0), 15 - step, 0x8a1a22, 0.85 + random() * 0.3);
      }
      const knobY = 15 - height;
      const knobSize = 1 + stageIndex;
      for (let offsetY = 0; offsetY < knobSize; offsetY++) {
        for (let offsetX = -1; offsetX < knobSize; offsetX++) {
          paintPixel(pixels, stemX + offsetX, knobY + offsetY, stageIndex === 3 ? 0xc8303a : 0xa02430, 0.85 + random() * 0.3);
        }
      }
    }
  };
}
// 양조대: 옆은 막대와 병 받침, 위는 둥근 받침대
PAINTERS['brewing-stand'] = (pixels, random) => {
  pixels.fill(0);
  for (let y = 1; y < 15; y++) {
    paintPixel(pixels, 7, y, 0xc8a040, 1);
    paintPixel(pixels, 8, y, 0x8a6a28, 1);
  }
  for (let x = 1; x < 15; x++) {
    paintPixel(pixels, x, 15, 0x7a7a7a, 1 + (random() - 0.5) * 0.2);
    paintPixel(pixels, x, 14, 0x9a9a9a, 1 + (random() - 0.5) * 0.2);
  }
  for (const bottleX of [2, 12]) {
    for (let y = 9; y < 14; y++) {
      paintPixel(pixels, bottleX, y, 0xb8d8f0, 1);
      paintPixel(pixels, bottleX + 1, y, 0x88a8d0, 1);
    }
  }
};
PAINTERS['brewing-stand-top'] = (pixels, random) => {
  fillSpeckled(pixels, random, 0x8a8a8a, 0.1);
  for (let y = 0; y < TILE_SIZE_PX; y++) {
    for (let x = 0; x < TILE_SIZE_PX; x++) {
      if (Math.hypot(x - 7.5, y - 7.5) < 2.5) {
        paintPixel(pixels, x, y, 0xc8a040, 1);
      }
    }
  }
};
// ----- 별무리 군도 재료 -----
// 운석 광석: 별돌 속에 검보라 쇳덩이와 은빛 결
PAINTERS['meteor-ore'] = (pixels, random) => {
  PAINTERS.starstone(pixels, random);
  for (let i = 0; i < 5; i++) {
    const startX = 1 + Math.floor(random() * 11);
    const startY = 1 + Math.floor(random() * 11);
    for (let offset = 0; offset < 9; offset++) {
      paintPixel(pixels, startX + (offset % 3), startY + Math.floor(offset / 3), offset === 4 ? 0xd8d0f0 : 0x2a2238, 1);
    }
  }
};
PAINTERS['meteor-ore-top'] = (pixels, random) => {
  PAINTERS['meteor-ore'](pixels, random);
  drawBorder(pixels, 0x2a2238);
};
PAINTERS['star-block'] = (pixels, random) => {
  fillSpeckled(pixels, random, 0x8a78c8, 0.08);
  for (let i = 1; i < 15; i++) {
    paintPixel(pixels, i, 1, 0xc8b8f8, 1);
    paintPixel(pixels, 1, i, 0xc8b8f8, 1);
  }
  drawBorder(pixels, 0x4a3a78);
  for (const [x, y] of [[5, 5], [10, 7], [7, 11]]) {
    paintPixel(pixels, x, y, 0xffffff, 1);
  }
};
// 별빛 등불: 유리 틀 속에 빛나는 별 조각
PAINTERS['star-lantern'] = (pixels, random) => {
  fillSpeckled(pixels, random, 0xe8dcff, 0.06);
  for (let y = 0; y < TILE_SIZE_PX; y++) {
    for (let x = 0; x < TILE_SIZE_PX; x++) {
      const distance = Math.abs(x - 7.5) + Math.abs(y - 7.5);
      if (distance < 4) {
        paintPixel(pixels, x, y, 0xffffff, 1);
      } else if (distance < 6) {
        paintPixel(pixels, x, y, 0xc8a8ff, 1);
      }
    }
  }
  drawBorder(pixels, 0x6a5a8a);
};

// ===== 3. 아틀라스 만들기 =====

/**
 * 모든 텍스처를 가로 한 줄로 이어 붙인 캔버스를 만든다.
 * @returns {HTMLCanvasElement}
 */
function createAtlasCanvas() {
  const canvas = document.createElement('canvas');
  canvas.width = TILE_SIZE_PX * TILE_NAMES.length;
  canvas.height = TILE_SIZE_PX;
  const context = canvas.getContext('2d');
  TILE_NAMES.forEach((tileName, tileIndex) => {
    const imageData = context.createImageData(TILE_SIZE_PX, TILE_SIZE_PX);
    // 텍스처마다 시드를 달리해 같은 무늬가 반복되지 않게 한다
    PAINTERS[tileName](imageData.data, createRandom(1000 + tileIndex * 97));
    context.putImageData(imageData, tileIndex * TILE_SIZE_PX, 0);
  });
  return canvas;
}

// 모듈을 처음 불러올 때 한 번만 만든다
export const atlasCanvas = createAtlasCanvas();

/**
 * 블록 면에 쓸 Three.js 텍스처를 만든다.
 * NearestFilter: 픽셀을 흐리게 섞지 않고 또렷한 네모로 보이게 한다 (복셀 느낌의 핵심)
 * @returns {THREE.CanvasTexture}
 */
export function createAtlasTexture() {
  const texture = new THREE.CanvasTexture(atlasCanvas);
  texture.magFilter = THREE.NearestFilter;
  texture.minFilter = THREE.NearestFilter;
  // 밉맵을 쓰면 멀리서 옆 칸 색이 섞이므로 끈다
  texture.generateMipmaps = false;
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

/**
 * 텍스처 이름의 가로 UV 범위를 돌려준다. (세로는 아틀라스가 한 줄이라 항상 0~1)
 * @param {string} tileName - 예: 'grass-top'
 * @returns {{uStart: number, uEnd: number}}
 */
export function getTileUvRange(tileName) {
  const tileIndex = TILE_NAMES.indexOf(tileName);
  const tileCount = TILE_NAMES.length;
  return {
    uStart: (tileIndex + UV_INSET) / tileCount,
    uEnd: (tileIndex + 1 - UV_INSET) / tileCount,
  };
}

/**
 * assets/textures/ 에 있는 이미지(예: GPT로 만든 grass-top.png)로 아틀라스 칸을 덮어쓴다.
 * 이미지는 16×16으로 줄여 그리므로 어떤 크기의 그림이든 같은 픽셀아트 느낌이 된다.
 * 불러오기에 실패한 칸은 코드로 그린 기본 텍스처를 그대로 쓴다.
 *
 * @param {string[]} tileNames - 교체할 텍스처 이름 목록 (CONFIG.CUSTOM_TEXTURE_TILES)
 * @param {THREE.Texture} texture - 다시 그려야 할 블록 텍스처
 * @param {() => void} onUpdated - 아틀라스가 바뀐 뒤 실행할 함수 (단축바 아이콘 갱신 등)
 */
export function loadCustomTiles(tileNames, texture, onUpdated) {
  const context = atlasCanvas.getContext('2d');
  // 줄일 때 주변 픽셀 색을 평균내어 부드러운 픽셀아트가 되게 한다
  context.imageSmoothingEnabled = true;
  for (const tileName of tileNames) {
    const tileIndex = TILE_NAMES.indexOf(tileName);
    if (tileIndex < 0) {
      console.warn(`알 수 없는 텍스처 이름이라 건너뜁니다: ${tileName}`);
      continue;
    }
    const image = new Image();
    image.onload = () => {
      context.drawImage(image, tileIndex * TILE_SIZE_PX, 0, TILE_SIZE_PX, TILE_SIZE_PX);
      texture.needsUpdate = true;
      onUpdated();
    };
    image.onerror = () => {
      console.warn(`텍스처 이미지를 불러오지 못해 기본 텍스처를 씁니다: ${tileName}.png`);
    };
    image.src = `assets/textures/${tileName}.png`;
  }
}

