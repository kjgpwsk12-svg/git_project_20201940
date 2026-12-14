/**
 * icons.js
 * 역할: 아이템 아이콘(32×32 캔버스)을 만든다.
 *   - 블록: 아틀라스 텍스처로 입체 정육면체(위·왼쪽·오른쪽 면)를 그린다.
 *   - 그 외: 16×16 픽셀아트를 코드로 찍고, 자동으로 외곽선·명암을 넣어 2배로 키운다.
 * 사용처: ui.js, inventory-screen.js, item-drops.js, held-item.js
 * 의존: config.js, textures.js, items.js
 */
import { BLOCK_INFO } from './config.js';
import { atlasCanvas, getTileIndex, TILE_SIZE_PX } from './textures.js';
import { getItem } from './items.js';

export const ICON_SIZE_PX = 32;
const PIXEL_GRID = 16;
const OUTLINE_COLOR = 0x1c1814;
const iconCache = new Map();

/** 텍스처가 바뀌었을 때(사용자 PNG 적용) 아이콘을 다시 만들도록 비운다. */
export function clearIconCache() {
  iconCache.clear();
}

/**
 * 아이템 아이콘 캔버스를 돌려준다. 같은 아이템은 한 번만 그린다.
 * NOTE: 돌려받은 캔버스를 직접 화면에 붙이지 말고 drawImage 로 복사해서 쓴다. (공유 중)
 */
export function getItemIcon(itemId) {
  if (!iconCache.has(itemId)) {
    const canvas = document.createElement('canvas');
    canvas.width = ICON_SIZE_PX;
    canvas.height = ICON_SIZE_PX;
    const item = getItem(itemId);
    if (item.blockId !== undefined) {
      drawBlockCube(canvas.getContext('2d'), BLOCK_INFO[item.blockId]);
    } else {
      drawPixelIcon(canvas.getContext('2d'), item);
    }
    iconCache.set(itemId, canvas);
  }
  return iconCache.get(itemId);
}

// ===== 1. 블록 입체 아이콘 =====

/**
 * 텍스처 한 칸을 평행사변형으로 비틀어 그린다. (setTransform: 가로축·세로축 방향을 지정)
 * @param {number[]} transform - [가로축x, 가로축y, 세로축x, 세로축y, 시작x, 시작y] (16픽셀 기준)
 * @param {number} shade - 덮을 검은색 진하기 (옆면을 어둡게)
 */
function drawFace(context, tileName, transform, shade) {
  const [axisUx, axisUy, axisVx, axisVy, originX, originY] = transform;
  const scale = 1 / TILE_SIZE_PX;
  context.setTransform(axisUx * scale, axisUy * scale, axisVx * scale, axisVy * scale, originX, originY);
  context.drawImage(atlasCanvas, getTileIndex(tileName) * TILE_SIZE_PX, 0, TILE_SIZE_PX, TILE_SIZE_PX, 0, 0, TILE_SIZE_PX, TILE_SIZE_PX);
  if (shade > 0) {
    context.fillStyle = `rgba(0, 0, 0, ${shade})`;
    context.fillRect(0, 0, TILE_SIZE_PX, TILE_SIZE_PX);
  }
}

function drawBlockCube(context, blockInfo) {
  context.imageSmoothingEnabled = false;
  // 위: 마름모, 왼쪽·오른쪽: 아래로 늘어진 평행사변형
  drawFace(context, blockInfo.tiles.top, [14, -7, 14, 7, 2, 9], 0);
  drawFace(context, blockInfo.tiles.front ?? blockInfo.tiles.side, [14, 7, 0, 15, 2, 9], 0.22);
  drawFace(context, blockInfo.tiles.side, [14, -7, 0, 15, 16, 16], 0.4);
  context.setTransform(1, 0, 0, 1, 0, 0);
}

// ===== 2. 픽셀아트 아이콘 =====

/** 16×16 색 배열에 점을 찍는 도우미 */
function createPixelCanvas() {
  const colors = new Array(PIXEL_GRID * PIXEL_GRID).fill(null);
  return {
    colors,
    set(x, y, color) {
      if (x >= 0 && x < PIXEL_GRID && y >= 0 && y < PIXEL_GRID) {
        colors[y * PIXEL_GRID + x] = color;
      }
    },
    get(x, y) {
      return x >= 0 && x < PIXEL_GRID && y >= 0 && y < PIXEL_GRID ? colors[y * PIXEL_GRID + x] : null;
    },
    fillCircle(centerX, centerY, radius, color) {
      for (let y = 0; y < PIXEL_GRID; y++) {
        for (let x = 0; x < PIXEL_GRID; x++) {
          if (Math.hypot(x - centerX, y - centerY) <= radius) {
            this.set(x, y, color);
          }
        }
      }
    },
    fillRect(startX, startY, width, height, color) {
      for (let y = startY; y < startY + height; y++) {
        for (let x = startX; x < startX + width; x++) {
          this.set(x, y, color);
        }
      }
    },
  };
}

const HANDLE_DARK = 0x5a3d22;
const HANDLE_LIGHT = 0x8a6538;

/** 왼쪽 아래에서 오른쪽 위로 가는 2픽셀 굵기 손잡이 */
function drawHandle(pixels, length) {
  for (let step = 0; step < length; step++) {
    pixels.set(2 + step, 14 - step, HANDLE_DARK);
    pixels.set(3 + step, 14 - step, HANDLE_LIGHT);
  }
}

// 아이콘 종류별 그리기. color: 도구·갑옷 재질 색
const ICON_PAINTERS = {
  stick: (pixels) => drawHandle(pixels, 11),
  pickaxe: (pixels, color) => {
    drawHandle(pixels, 8);
    // 손잡이 끝을 가로지르는 휘어진 머리
    for (let x = 4; x <= 13; x++) {
      const y = x - 3;
      pixels.set(x, y - (x === 4 || x === 13 ? -1 : 0), color);
      pixels.set(x + 1, y - 1, color);
    }
  },
  axe: (pixels, color) => {
    drawHandle(pixels, 9);
    for (let y = 1; y <= 7; y++) {
      for (let x = 6; x <= 13; x++) {
        if (Math.hypot(x - 11, y - 3.5) <= 3.4 && x - y >= 3) {
          pixels.set(x, y, color);
        }
      }
    }
  },
  shovel: (pixels, color) => {
    drawHandle(pixels, 8);
    for (let y = 0; y < PIXEL_GRID; y++) {
      for (let x = 0; x < PIXEL_GRID; x++) {
        if (Math.abs(x - 12) + Math.abs(y - 3) <= 3) {
          pixels.set(x, y, color);
        }
      }
    }
  },
  sword: (pixels, color) => {
    // 칼날
    for (let x = 5; x <= 13; x++) {
      pixels.set(x, 15 - x, color);
      pixels.set(x + 1, 15 - x, color);
    }
    // 손잡이 보호대(가로대)와 손잡이
    for (let step = 0; step < 5; step++) {
      pixels.set(3 + step, 8 + step, HANDLE_DARK);
    }
    pixels.set(3, 12, HANDLE_LIGHT);
    pixels.set(2, 13, HANDLE_LIGHT);
    pixels.set(1, 14, HANDLE_DARK);
  },
  hoe: (pixels, color) => {
    drawHandle(pixels, 9);
    // 손잡이 끝에서 옆으로 꺾인 날
    for (let x = 7; x <= 12; x++) {
      pixels.set(x, 3, color);
      pixels.set(x, 4, color);
    }
  },
  seeds: (pixels) => {
    for (const [x, y] of [[5, 6], [9, 5], [7, 9], [11, 9], [4, 11], [9, 12]]) {
      pixels.set(x, y, 0x5f9e3a);
      pixels.set(x + 1, y, 0x3f7a2a);
    }
  },
  wheat: (pixels) => {
    for (let step = 0; step < 10; step++) {
      pixels.set(4 + step, 14 - step, 0x9a7a2a);
    }
    for (const [x, y] of [[9, 5], [11, 3], [7, 7], [12, 6], [10, 8], [13, 2]]) {
      pixels.set(x, y, 0xe0c050);
      pixels.set(x + 1, y + 1, 0xc8a038);
    }
  },
  bread: (pixels) => {
    for (let y = 6; y <= 11; y++) {
      for (let x = 2; x <= 13; x++) {
        if (Math.hypot((x - 7.5) / 6, (y - 8.5) / 3) <= 1) {
          pixels.set(x, y, 0xc8873e);
        }
      }
    }
    for (const x of [5, 8, 11]) {
      pixels.set(x, 7, 0xe8b468);
    }
  },
  meat: (pixels, color) => {
    // 비스듬한 고깃덩어리 + 한쪽으로 튀어나온 뼈
    for (let y = 0; y < PIXEL_GRID; y++) {
      for (let x = 0; x < PIXEL_GRID; x++) {
        if (Math.hypot((x - 7) / 5.5, (y - 8) / 4) <= 1) {
          pixels.set(x, y, color);
        }
      }
    }
    pixels.fillRect(5, 7, 4, 1, adjustColor(color, 35));
    pixels.fillRect(12, 9, 3, 2, 0xf4e6d8);
  },
  drumstick: (pixels, color) => {
    pixels.fillCircle(9.5, 6.5, 4.2, color);
    for (let step = 0; step < 5; step++) {
      pixels.set(5 - step, 10 + step, 0xf4e6d8);
      pixels.set(6 - step, 10 + step, 0xf4e6d8);
    }
  },
  coal: (pixels) => {
    pixels.fillCircle(7.5, 8, 4.6, 0x2b2b2b);
    pixels.fillCircle(6, 6.5, 1.5, 0x4e4e4e);
  },
  charcoal: (pixels) => {
    pixels.fillCircle(7.5, 8, 4.6, 0x3a2e25);
    pixels.fillCircle(6, 6.5, 1.5, 0x5a4a3c);
  },
  ingot: (pixels, color) => {
    for (let y = 6; y <= 10; y++) {
      const inset = y === 6 ? 2 : 0;
      for (let x = 2 + inset; x <= 13 - inset; x++) {
        pixels.set(x, y, color);
      }
    }
  },
  apple: (pixels) => {
    pixels.fillCircle(7.5, 9.5, 5, 0xd8342c);
    pixels.fillCircle(5.5, 7.5, 1.2, 0xff8a80);
    pixels.set(8, 3, HANDLE_DARK);
    pixels.set(8, 4, HANDLE_DARK);
    pixels.set(9, 3, 0x4caf50);
    pixels.set(10, 2, 0x4caf50);
  },
  berries: (pixels) => {
    for (const [x, y] of [[5, 10], [10, 10], [7.5, 6]]) {
      pixels.fillCircle(x, y, 2.4, 0xb0243a);
      pixels.set(Math.floor(x) - 1, Math.floor(y) - 1, 0xff7a8a);
    }
    pixels.set(8, 2, 0x4caf50);
    pixels.set(9, 2, 0x4caf50);
  },
  flesh: (pixels) => {
    pixels.fillCircle(7, 8, 4.5, 0x8a5a3a);
    pixels.fillCircle(10, 10, 3, 0x8a5a3a);
    pixels.set(6, 7, 0x6f8f4a);
    pixels.set(9, 10, 0x6f8f4a);
    pixels.set(11, 9, 0x6f8f4a);
  },
  helmet: (pixels, color) => {
    pixels.fillRect(3, 4, 10, 6, color);
    pixels.fillRect(5, 7, 6, 3, null);
  },
  chestplate: (pixels, color) => {
    pixels.fillRect(2, 2, 12, 4, color);
    pixels.fillRect(6, 2, 4, 2, null);
    pixels.fillRect(4, 6, 8, 8, color);
  },
  leggings: (pixels, color) => {
    pixels.fillRect(3, 2, 10, 3, color);
    pixels.fillRect(3, 5, 4, 9, color);
    pixels.fillRect(9, 5, 4, 9, color);
  },
  boots: (pixels, color) => {
    pixels.fillRect(2, 8, 4, 4, color);
    pixels.fillRect(2, 12, 5, 2, color);
    pixels.fillRect(10, 8, 4, 4, color);
    pixels.fillRect(9, 12, 5, 2, color);
  },
};

/** 색을 밝게(+) 또는 어둡게(-) */
function adjustColor(hexColor, amount) {
  const channel = (shift) => Math.max(0, Math.min(255, ((hexColor >> shift) & 255) + amount));
  return (channel(16) << 16) | (channel(8) << 8) | channel(0);
}

function drawPixelIcon(context, item) {
  const pixels = createPixelCanvas();
  ICON_PAINTERS[item.icon](pixels, item.color ?? 0xcccccc);

  // 명암: 위가 비어 있으면 밝게, 아래가 비어 있으면 어둡게 → 입체감
  const shaded = pixels.colors.map((color, index) => {
    if (color === null) {
      return null;
    }
    const x = index % PIXEL_GRID;
    const y = Math.floor(index / PIXEL_GRID);
    if (pixels.get(x, y - 1) === null) {
      return adjustColor(color, 40);
    }
    if (pixels.get(x, y + 1) === null) {
      return adjustColor(color, -45);
    }
    return color;
  });

  // 외곽선: 빈칸 중 상하좌우에 색이 있는 칸
  const imageData = context.createImageData(PIXEL_GRID, PIXEL_GRID);
  shaded.forEach((color, index) => {
    const x = index % PIXEL_GRID;
    const y = Math.floor(index / PIXEL_GRID);
    const isOutline = color === null &&
      [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([offsetX, offsetY]) => pixels.get(x + offsetX, y + offsetY) !== null);
    const finalColor = color ?? (isOutline ? OUTLINE_COLOR : null);
    if (finalColor !== null) {
      imageData.data.set([(finalColor >> 16) & 255, (finalColor >> 8) & 255, finalColor & 255, 255], index * 4);
    }
  });

  // 16×16 으로 그린 뒤 픽셀을 유지한 채 2배로 키운다
  const smallCanvas = document.createElement('canvas');
  smallCanvas.width = PIXEL_GRID;
  smallCanvas.height = PIXEL_GRID;
  smallCanvas.getContext('2d').putImageData(imageData, 0, 0);
  context.imageSmoothingEnabled = false;
  context.drawImage(smallCanvas, 0, 0, ICON_SIZE_PX, ICON_SIZE_PX);
}
