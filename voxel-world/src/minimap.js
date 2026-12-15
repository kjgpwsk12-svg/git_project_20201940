/**
 * minimap.js
 * 역할: 오른쪽 위 미니맵. 주변 땅을 위에서 내려다본 색으로 그리고, 내 위치·방향, 마을, 침대를 표시한다.
 * 사용처: game.js
 * 의존: config.js
 *
 * PERF: 한 번에 전부 그리면 멈칫하므로, 매 프레임 몇 줄씩 나눠서 다시 그린다.
 *       색은 기둥에서 가장 위에 보이는 블록의 파편 색(particleColor)을 쓰고,
 *       북쪽 칸보다 높으면 밝게, 낮으면 어둡게 칠해 지형이 입체적으로 보이게 한다. (마인크래프트 지도와 같은 방법)
 */
import { CONFIG, BLOCK, BLOCK_INFO } from './config.js';

const ROWS_PER_FRAME = 8;
const WATER_COLOR = 0x3f76e4;
const UNKNOWN_COLOR = 0x1a1a1a;

/** 16진수 색에 밝기를 곱해 [r, g, b] 로 */
function shadeColor(hexColor, brightness) {
  return [
    Math.min(255, ((hexColor >> 16) & 255) * brightness),
    Math.min(255, ((hexColor >> 8) & 255) * brightness),
    Math.min(255, (hexColor & 255) * brightness),
  ];
}

export class Minimap {
  /**
   * @param {HTMLCanvasElement} canvas
   * @param {import('./world.js').World} world
   */
  constructor(canvas, world) {
    this.canvas = canvas;
    this.context = canvas.getContext('2d');
    this.world = world;
    this.size = CONFIG.MINIMAP_RADIUS_BLOCKS * 2;
    // 땅 그림 (한 칸 = 한 블록). 화면 캔버스에 늘려 그린다
    this.terrainCanvas = document.createElement('canvas');
    this.terrainCanvas.width = this.size;
    this.terrainCanvas.height = this.size;
    this.terrainContext = this.terrainCanvas.getContext('2d');
    this.image = this.terrainContext.createImageData(this.size, this.size);
    this.nextRow = 0;
    this.centerX = 0;
    this.centerZ = 0;
    this.isVisible = true;
  }

  setVisible(isVisible) {
    this.isVisible = isVisible;
    this.canvas.classList.toggle('is-hidden', !isVisible);
  }

  /** 기둥에서 위에서 내려다볼 때 보이는 블록과 그 높이 */
  getTopBlock(x, z) {
    if (!this.world.isChunkLoaded(x, z)) {
      return null;
    }
    for (let y = CONFIG.WORLD_HEIGHT_BLOCKS - 1; y >= 0; y--) {
      const blockId = this.world.getBlock(x, y, z);
      if (blockId !== BLOCK.AIR && blockId !== BLOCK.TALL_GRASS) {
        return { blockId, y };
      }
    }
    return null;
  }

  /** 땅 그림의 한 줄(z 고정)을 다시 칠한다. */
  paintRow(row) {
    const z = this.centerZ - CONFIG.MINIMAP_RADIUS_BLOCKS + row;
    const data = this.image.data;
    for (let column = 0; column < this.size; column++) {
      const x = this.centerX - CONFIG.MINIMAP_RADIUS_BLOCKS + column;
      const top = this.getTopBlock(x, z);
      const north = this.getTopBlock(x, z - 1);
      let rgb = shadeColor(UNKNOWN_COLOR, 1);
      if (top) {
        const isWater = BLOCK_INFO[top.blockId].liquid === 'water';
        const baseColor = isWater ? WATER_COLOR : BLOCK_INFO[top.blockId].particleColor;
        const slope = north ? Math.sign(top.y - north.y) : 0;
        rgb = shadeColor(baseColor, isWater ? 1 : 1 + slope * 0.18);
      }
      data.set([...rgb, 255], (row * this.size + column) * 4);
    }
  }

  /**
   * 매 프레임: 몇 줄 다시 칠하고, 화면에 그림 + 표시를 그린다.
   * @param {{x: number, z: number}} playerPosition
   * @param {number} yaw - 바라보는 방향 (카메라 rotation.y)
   * @param {{x: number, z: number, color: string}[]} markers - 마을·침대 등
   */
  update(playerPosition, yaw, markers) {
    if (!this.isVisible) {
      return;
    }
    // 한 바퀴 다 칠했을 때 중심을 지금 위치로 옮긴다
    if (this.nextRow === 0) {
      this.centerX = Math.floor(playerPosition.x);
      this.centerZ = Math.floor(playerPosition.z);
    }
    for (let i = 0; i < ROWS_PER_FRAME; i++) {
      this.paintRow(this.nextRow);
      this.nextRow = (this.nextRow + 1) % this.size;
    }
    this.terrainContext.putImageData(this.image, 0, 0);
    this.draw(playerPosition, yaw, markers);
  }

  /** 화면 캔버스에 땅 그림과 표시를 그린다. */
  draw(playerPosition, yaw, markers) {
    const context = this.context;
    const scale = this.canvas.width / this.size;
    context.imageSmoothingEnabled = false;
    // 그림 중심과 지금 위치의 차이만큼 밀어서, 칠하는 도중에도 내가 가운데에 있게 한다
    const shiftX = (this.centerX - playerPosition.x) * scale;
    const shiftZ = (this.centerZ - playerPosition.z) * scale;
    context.fillStyle = '#111';
    context.fillRect(0, 0, this.canvas.width, this.canvas.height);
    context.drawImage(this.terrainCanvas, shiftX, shiftZ, this.canvas.width, this.canvas.height);
    const half = this.canvas.width / 2;
    for (const marker of markers) {
      const markerX = half + (marker.x - playerPosition.x) * scale;
      const markerY = half + (marker.z - playerPosition.z) * scale;
      if (markerX < 4 || markerY < 4 || markerX > this.canvas.width - 4 || markerY > this.canvas.height - 4) {
        continue;
      }
      context.fillStyle = marker.color;
      context.strokeStyle = '#000';
      context.beginPath();
      context.arc(markerX, markerY, 4, 0, Math.PI * 2);
      context.fill();
      context.stroke();
    }
    this.drawPlayerArrow(half, yaw);
    context.fillStyle = '#fff';
    context.font = 'bold 11px sans-serif';
    context.fillText('N', half - 4, 12);
  }

  /** 가운데 흰 화살표: 내가 바라보는 방향 (위쪽이 북쪽 -z) */
  drawPlayerArrow(half, yaw) {
    const context = this.context;
    context.save();
    context.translate(half, half);
    // 카메라 yaw 0 은 -z(북쪽, 지도 위쪽)를 본다. 왼쪽으로 돌면 yaw 가 커진다
    context.rotate(-yaw);
    context.fillStyle = '#fff';
    context.strokeStyle = '#000';
    context.beginPath();
    context.moveTo(0, -7);
    context.lineTo(5, 6);
    context.lineTo(0, 3);
    context.lineTo(-5, 6);
    context.closePath();
    context.fill();
    context.stroke();
    context.restore();
  }
}
