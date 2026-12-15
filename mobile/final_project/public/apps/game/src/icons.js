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
    if (item.iconTile) {
      // 문·사다리·유리판: 블록 그림 한 장을 그대로 (정육면체로 그리면 알아보기 어렵다)
      drawFlatTile(canvas.getContext('2d'), item.iconTile);
    } else if (item.blockId !== undefined && BLOCK_INFO[item.blockId].isCross) {
      // 꽃 같은 식물은 정육면체가 아니라 그림 그대로 보여준다
      drawFlatTile(canvas.getContext('2d'), BLOCK_INFO[item.blockId].tiles.side);
    } else if (item.blockId !== undefined && !item.icon) {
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

/** 텍스처 한 칸을 그대로 2배로 키워 그린다. (식물 아이템) */
function drawFlatTile(context, tileName) {
  context.imageSmoothingEnabled = false;
  context.drawImage(atlasCanvas, getTileIndex(tileName) * TILE_SIZE_PX, 0, TILE_SIZE_PX, TILE_SIZE_PX, 0, 0, ICON_SIZE_PX, ICON_SIZE_PX);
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
  goldenApple: (pixels) => {
    pixels.fillCircle(7.5, 9.5, 5, 0xf2cf3a);
    pixels.fillCircle(5.5, 7.5, 1.2, 0xfff7c0);
    pixels.set(8, 3, HANDLE_DARK);
    pixels.set(8, 4, HANDLE_DARK);
    pixels.set(9, 3, 0x4caf50);
    pixels.set(10, 2, 0x4caf50);
  },
  // 다이아몬드: 위가 넓고 아래가 뾰족한 보석 + 빛나는 면
  gem: (pixels, color) => {
    for (let y = 4; y <= 12; y++) {
      const halfWidth = y <= 6 ? 3 + (y - 4) : Math.max(0, 5 - (y - 6) * 0.85);
      for (let x = Math.ceil(7.5 - halfWidth); x <= Math.floor(7.5 + halfWidth); x++) {
        pixels.set(x, y, color);
      }
    }
    pixels.set(5, 5, 0xe8fffc);
    pixels.set(6, 5, 0xe8fffc);
    pixels.set(5, 6, 0xe8fffc);
    pixels.fillRect(4, 7, 8, 1, adjustColor(color, -40));
  },
  inkSac: (pixels) => {
    pixels.fillCircle(7.5, 9, 4.5, 0x1e1e2a);
    pixels.fillRect(6, 3, 3, 3, 0x2e2e3e);
    pixels.set(6, 8, 0x4a4a5e);
  },
  fish: (pixels, color) => {
    for (let y = 0; y < PIXEL_GRID; y++) {
      for (let x = 0; x < PIXEL_GRID; x++) {
        if (Math.hypot((x - 7) / 5, (y - 8) / 3) <= 1) {
          pixels.set(x, y, color);
        }
      }
    }
    // 꼬리지느러미와 눈
    for (let step = 0; step < 3; step++) {
      pixels.set(12 + step, 8 - step - 1, color);
      pixels.set(12 + step, 8 + step, color);
    }
    pixels.set(12, 8, color);
    pixels.set(4, 7, 0x111111);
    pixels.fillRect(5, 10, 5, 1, adjustColor(color, 30));
  },
  bucket: (pixels, color, item) => {
    for (let y = 5; y <= 13; y++) {
      const inset = Math.floor((y - 5) / 4);
      for (let x = 3 + inset; x <= 12 - inset; x++) {
        pixels.set(x, y, color);
      }
    }
    // 손잡이 고리
    for (let x = 4; x <= 11; x++) {
      pixels.set(x, x < 6 || x > 9 ? 3 : 2, 0x8a8a8a);
    }
    // 물 양동이는 윗부분에 물이 보인다
    if (item.liquidColor) {
      pixels.fillRect(4, 5, 8, 2, item.liquidColor);
    }
  },
  // ----- 생활 업데이트 아이콘 -----
  bow: (pixels) => {
    // 휜 활대(나무)와 시위(실)
    for (let step = 0; step <= 10; step++) {
      const bend = Math.round(Math.sin((step / 10) * Math.PI) * 3);
      pixels.set(3 + step - bend, 13 - step - bend, step % 2 ? HANDLE_DARK : HANDLE_LIGHT);
    }
    for (let step = 0; step <= 10; step++) {
      pixels.set(3 + step, 13 - step, 0xe8e4d8);
    }
  },
  arrow: (pixels) => {
    for (let step = 0; step < 10; step++) {
      pixels.set(3 + step, 12 - step, HANDLE_LIGHT);
    }
    // 화살촉(부싯돌)과 깃털
    pixels.fillRect(12, 2, 2, 2, 0x5a5a5a);
    pixels.set(11, 2, 0x7a7a7a);
    pixels.set(14, 4, 0x7a7a7a);
    pixels.fillRect(2, 12, 2, 2, 0xf0f0f0);
    pixels.set(1, 12, 0xd8d8d8);
    pixels.set(3, 14, 0xd8d8d8);
  },
  shield: (pixels) => {
    for (let y = 2; y <= 14; y++) {
      const inset = y > 10 ? y - 10 : 0;
      for (let x = 3 + inset; x <= 12 - inset; x++) {
        const isRim = y === 2 || x === 3 + inset || x === 12 - inset;
        pixels.set(x, y, isRim ? 0x8a8a8a : 0x9a6a3a);
      }
    }
    pixels.fillRect(7, 3, 2, 10, 0xa8a8a8);
  },
  boat: (pixels) => {
    for (let y = 8; y <= 12; y++) {
      const inset = y - 8;
      for (let x = 1 + inset; x <= 14 - inset; x++) {
        pixels.set(x, y, y === 8 ? HANDLE_DARK : HANDLE_LIGHT);
      }
    }
    pixels.fillRect(1, 6, 1, 2, HANDLE_DARK);
    pixels.fillRect(14, 6, 1, 2, HANDLE_DARK);
  },
  fishingRod: (pixels) => {
    drawHandle(pixels, 11);
    // 줄과 미끼
    for (let y = 4; y <= 11; y++) {
      pixels.set(13, y, 0xe8e4d8);
    }
    pixels.set(13, 12, 0xc8342c);
  },
  string: (pixels) => {
    for (let step = 0; step < 12; step++) {
      pixels.set(2 + step, 8 + Math.round(Math.sin(step * 0.9) * 2), 0xf0ece4);
    }
  },
  bone: (pixels) => {
    for (let step = 0; step < 9; step++) {
      pixels.set(4 + step, 11 - step, 0xf0ece0);
      pixels.set(4 + step, 12 - step, 0xe0dcd0);
    }
    pixels.fillCircle(3.5, 12.5, 1.6, 0xf0ece0);
    pixels.fillCircle(12.5, 3.5, 1.6, 0xf0ece0);
  },
  gunpowder: (pixels) => {
    pixels.fillCircle(8, 10, 4.5, 0x5a5a5a);
    pixels.fillCircle(6, 8, 2, 0x7a7a7a);
    pixels.set(10, 11, 0x3a3a3a);
  },
  feather: (pixels) => {
    for (let step = 0; step < 11; step++) {
      pixels.set(3 + step, 13 - step, 0xd8d8d8);
      pixels.set(4 + step, 13 - step, step > 2 ? 0xf4f4f4 : 0xd8d8d8);
      pixels.set(3 + step, 12 - step, step > 2 && step < 10 ? 0xf4f4f4 : null);
    }
  },
  flint: (pixels) => {
    pixels.fillCircle(7.5, 8.5, 4.5, 0x3a3a3e);
    pixels.fillRect(6, 6, 2, 2, 0x5a5a62);
  },
  carrot: (pixels, color, item) => {
    // 비스듬한 주황 뿌리 + 초록 잎 (황금 당근은 금색)
    const rootColor = item?.id === 'golden_carrot' ? 0xf2cf3a : 0xf0862a;
    for (let step = 0; step < 9; step++) {
      const width = step < 3 ? 1 : 2;
      pixels.fillRect(3 + step, 12 - step, width, 2, rootColor);
    }
    pixels.set(6, 9, adjustColor(rootColor, -40));
    pixels.set(9, 6, adjustColor(rootColor, -40));
    pixels.fillRect(12, 2, 2, 2, 0x4fa83a);
    pixels.set(14, 1, 0x4fa83a);
    pixels.set(11, 1, 0x3f8a2a);
  },
  potato: (pixels, color) => {
    pixels.fillCircle(7.5, 8.5, 4.6, color);
    pixels.fillCircle(9, 7.5, 3.2, color);
    pixels.set(6, 8, adjustColor(color, -50));
    pixels.set(9, 10, adjustColor(color, -50));
    pixels.set(10, 6, adjustColor(color, -40));
  },
  leather: (pixels) => {
    pixels.fillRect(3, 4, 10, 9, 0xa8643a);
    pixels.fillRect(2, 6, 12, 5, 0xa8643a);
    pixels.set(3, 4, null);
    pixels.set(12, 12, null);
    pixels.set(6, 7, 0x8a4a2a);
    pixels.set(10, 9, 0x8a4a2a);
  },
  paper: (pixels) => {
    pixels.fillRect(4, 2, 8, 12, 0xf4f4ec);
    for (const y of [5, 7, 9, 11]) {
      pixels.fillRect(5, y, 6, 1, 0xc8c8c0);
    }
  },
  book: (pixels) => {
    pixels.fillRect(3, 3, 10, 11, 0x8a4a2a);
    pixels.fillRect(11, 4, 2, 9, 0xf0ece0);
    pixels.fillRect(3, 3, 1, 11, 0x6a3418);
    pixels.fillRect(5, 6, 4, 1, 0xd8b84a);
  },
  shard: (pixels, color) => {
    for (let step = 0; step < 6; step++) {
      pixels.fillRect(6 + (step % 2), 3 + step * 2, 3, 2, step % 2 ? adjustColor(color, -30) : color);
    }
    pixels.set(7, 4, 0xffffff);
  },
  starCore: (pixels, color) => {
    // 네 갈래 별 + 빛나는 가운데
    pixels.fillCircle(7.5, 7.5, 3.2, color);
    pixels.fillRect(7, 1, 2, 14, adjustColor(color, -20));
    pixels.fillRect(1, 7, 14, 2, adjustColor(color, -20));
    pixels.fillCircle(7.5, 7.5, 1.6, 0xffffff);
  },
  redstone: (pixels) => {
    pixels.fillCircle(7.5, 10, 4.5, 0xb8140e);
    pixels.fillCircle(7, 8, 2.5, 0xe8281a);
    pixels.set(5, 11, 0x7a0a06);
    pixels.set(10, 10, 0xff5a4a);
  },
  // 염료: 작은 가루 주머니 모양 (색은 item.color)
  dye: (pixels, color) => {
    pixels.fillCircle(7.5, 9.5, 4.5, color);
    pixels.fillRect(6, 4, 4, 2, adjustColor(color, -30));
    pixels.fillRect(7, 3, 2, 1, 0x8a6a42);
    pixels.set(6, 8, adjustColor(color, 50));
  },
  boneMeal: (pixels) => {
    pixels.fillCircle(7.5, 9.5, 4.5, 0xeeeee4);
    pixels.set(5, 8, 0xc8c8bc);
    pixels.set(9, 11, 0xc8c8bc);
    pixels.set(8, 7, 0xffffff);
  },
  cocoaBeans: (pixels) => {
    pixels.fillCircle(6, 9, 3, 0x7a4a24);
    pixels.fillCircle(10, 8, 3, 0x8a5a2c);
    pixels.set(10, 8, 0x5a3418);
    pixels.set(6, 9, 0x5a3418);
  },
  shears: (pixels, color) => {
    // 두 날이 X 자로 겹치고 손잡이는 아래쪽
    for (let step = 0; step < 7; step++) {
      pixels.set(8 + step, 7 - step, color);
      pixels.set(9 + step, 8 - step, adjustColor(color, -30));
    }
    pixels.fillRect(8, 7, 2, 2, 0x5a5a5a);
    pixels.fillCircle(5, 11, 2.2, 0x9a3a2a);
    pixels.fillCircle(10, 12, 2.2, 0x9a3a2a);
    pixels.set(5, 11, null);
    pixels.set(10, 12, null);
  },
  melonSlice: (pixels, color, item) => {
    for (let y = 4; y <= 12; y++) {
      for (let x = 2; x <= 13; x++) {
        const distance = Math.hypot((x - 7.5) / 6, (y - 12) / 8);
        if (distance <= 1 && y <= 12) {
          pixels.set(x, y, distance > 0.85 ? 0x3f7a22 : distance > 0.75 ? 0xd8f0b0 : 0xe8443a);
        }
      }
    }
    pixels.set(6, 9, 0x111111);
    pixels.set(9, 8, 0x111111);
    // 반짝이는 수박: 금빛 테두리
    if (item?.isGlistering) {
      for (let x = 2; x <= 13; x++) {
        pixels.set(x, 12, 0xf2cf3a);
      }
      pixels.set(4, 7, 0xfff0a0);
      pixels.set(11, 6, 0xfff0a0);
    }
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
  },  // ----- 네더·물약 -----
  flintSteel: (pixels) => {
    // 쇠고리(C 모양) + 부싯돌
    pixels.fillRect(3, 3, 6, 2, 0xb8b8b8);
    pixels.fillRect(3, 3, 2, 7, 0xb8b8b8);
    pixels.fillRect(3, 8, 6, 2, 0x8a8a8a);
    pixels.fillRect(9, 8, 4, 5, 0x3a3a3e);
    pixels.fillRect(10, 9, 2, 2, 0x5a5a60);
  },
  rod: (pixels, color) => {
    for (let step = 0; step < 11; step++) {
      pixels.set(3 + step, 13 - step, color);
      pixels.set(4 + step, 13 - step, adjustColor(color, -40));
    }
  },
  powder: (pixels, color) => {
    pixels.fillCircle(7.5, 10, 4.5, color);
    pixels.fillCircle(6, 8.5, 2, adjustColor(color, 30));
    pixels.set(10, 11, adjustColor(color, -40));
    pixels.set(5, 12, adjustColor(color, -40));
  },
  magmaCream: (pixels) => {
    pixels.fillCircle(7.5, 8.5, 4.5, 0xe8a020);
    pixels.fillCircle(7.5, 8.5, 2.2, 0x8a2a10);
    pixels.set(6, 6, 0xffe080);
  },
  nugget: (pixels, color) => {
    pixels.fillRect(5, 6, 6, 5, color);
    pixels.fillRect(6, 5, 4, 7, color);
    pixels.set(6, 6, 0xffffff);
  },
  quartz: (pixels) => {
    pixels.fillRect(5, 3, 6, 10, 0xece4dc);
    pixels.fillRect(7, 2, 2, 12, 0xd8ccc0);
    pixels.set(6, 4, 0xffffff);
  },
  wart: (pixels) => {
    pixels.fillCircle(6, 8, 3.2, 0xa8222a);
    pixels.fillCircle(10, 9, 2.6, 0x8a1a22);
    pixels.fillRect(7, 11, 2, 3, 0x6a1218);
  },
  bottle: (pixels) => {
    pixels.fillRect(6, 2, 4, 2, 0x8a6538);
    pixels.fillRect(7, 4, 2, 3, 0xc8e0f0);
    pixels.fillCircle(7.5, 10.5, 4, 0xc8e0f0);
    pixels.fillCircle(7.5, 10.5, 2.5, 0xe8f4fc);
  },
  // 물약: 병 속에 효과 색 물 (color)
  potion: (pixels, color) => {
    pixels.fillRect(6, 2, 4, 2, 0x8a6538);
    pixels.fillRect(7, 4, 2, 3, 0xc8e0f0);
    pixels.fillCircle(7.5, 10.5, 4, 0xc8e0f0);
    pixels.fillCircle(7.5, 11, 3.2, color);
    pixels.set(6, 9, 0xffffff);
  },
  scrap: (pixels, color) => {
    pixels.fillRect(3, 6, 10, 6, color);
    pixels.fillRect(5, 4, 6, 9, adjustColor(color, -20));
    pixels.set(6, 6, 0xd8d0f0);
    pixels.set(9, 9, 0xd8d0f0);
  },
};

/** 색을 밝게(+) 또는 어둡게(-) */
function adjustColor(hexColor, amount) {
  const channel = (shift) => Math.max(0, Math.min(255, ((hexColor >> shift) & 255) + amount));
  return (channel(16) << 16) | (channel(8) << 8) | channel(0);
}

function drawPixelIcon(context, item) {
  const pixels = createPixelCanvas();
  ICON_PAINTERS[item.icon](pixels, item.color ?? 0xcccccc, item);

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
