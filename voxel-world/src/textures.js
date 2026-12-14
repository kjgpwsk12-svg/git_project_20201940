/**
 * textures.js
 * 역할: 16×16 픽셀아트 블록 텍스처를 코드로 그려 한 장의 "아틀라스(모음 그림)"로 만든다.
 * 이미지 파일을 쓰지 않으므로 로딩 실패·저작권 걱정이 없다.
 * 사용처: world.js(블록 면 UV), ui.js(단축바 아이콘)
 * 의존: three
 */
import * as THREE from 'three';
import { createRandom } from './noise.js';

// 텍스처 한 칸의 픽셀 크기
export const TILE_SIZE_PX = 16;
// 아틀라스에 넣을 텍스처 이름 (순서 = 가로 위치)
const TILE_NAMES = [
  'grass-top', 'grass-side', 'dirt', 'stone', 'wood-side', 'wood-top',
  'planks', 'brick', 'sand', 'snow', 'leaves',
  'cobblestone', 'coal-ore', 'iron-ore', 'furnace-front', 'furnace-top', 'workbench-top', 'workbench-side',
  'farmland-top', 'wheat-0', 'wheat-1', 'wheat-2', 'wheat-3', 'workbench-front', 'furnace-side',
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

