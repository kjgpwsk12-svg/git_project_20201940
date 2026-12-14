/**
 * mining.js
 * 역할: 좌클릭을 누르고 있는 동안 블록을 캐는 진행도와, 블록에 점점 금이 가는 모습.
 * 사용처: main.js
 * 의존: three, noise.js
 *
 * 규칙: 조준한 블록이 바뀌면 진행도가 처음부터 다시 시작한다. (마인크래프트와 같음)
 */
import * as THREE from 'three';
import { createRandom } from './noise.js';

const CRACK_STAGES = 10;
const CRACK_TEXTURE_PX = 16;
const OVERLAY_SIZE_BLOCKS = 1.004; // 블록 면보다 살짝 크게 덮어 깜빡임 방지

/** 금 간 무늬 10단계를 미리 그린다. 단계가 올라갈수록 금이 더 많이 뻗어 있다. */
function createCrackTextures() {
  const random = createRandom(77);
  // 가운데 근처에서 시작해 사방으로 뻗는 금 픽셀들을 순서대로 기록
  const crackPixels = [];
  for (let branch = 0; branch < 7; branch++) {
    let x = 6 + Math.floor(random() * 4);
    let y = 6 + Math.floor(random() * 4);
    for (let step = 0; step < 12; step++) {
      crackPixels.push([x, y, branch * 12 + step]);
      x = THREE.MathUtils.clamp(x + Math.floor(random() * 3) - 1, 0, 15);
      y = THREE.MathUtils.clamp(y + Math.floor(random() * 3) - 1, 0, 15);
    }
  }
  // 금이 고르게 번지도록 "갈래 안 순서"를 기준으로 정렬
  crackPixels.sort((first, second) => (first[2] % 12) - (second[2] % 12));

  return Array.from({ length: CRACK_STAGES }, (_, stage) => {
    const canvas = document.createElement('canvas');
    canvas.width = CRACK_TEXTURE_PX;
    canvas.height = CRACK_TEXTURE_PX;
    const context = canvas.getContext('2d');
    context.fillStyle = 'rgba(0, 0, 0, 0.75)';
    const visibleCount = Math.ceil(((stage + 1) / CRACK_STAGES) * crackPixels.length);
    for (const [x, y] of crackPixels.slice(0, visibleCount)) {
      context.fillRect(x, y, 1, 1);
    }
    const texture = new THREE.CanvasTexture(canvas);
    texture.magFilter = THREE.NearestFilter;
    texture.minFilter = THREE.NearestFilter;
    texture.generateMipmaps = false;
    return texture;
  });
}

export class BlockMiner {
  constructor(scene) {
    this.crackTextures = createCrackTextures();
    this.overlay = new THREE.Mesh(
      new THREE.BoxGeometry(OVERLAY_SIZE_BLOCKS, OVERLAY_SIZE_BLOCKS, OVERLAY_SIZE_BLOCKS),
      new THREE.MeshBasicMaterial({ map: this.crackTextures[0], transparent: true, depthWrite: false }),
    );
    this.overlay.visible = false;
    scene.add(this.overlay);
    this.targetKey = null;
    this.progress = 0;
  }

  /** 진행도를 버리고 금 표시를 숨긴다. (클릭을 뗐을 때, 다른 블록을 볼 때) */
  reset() {
    this.targetKey = null;
    this.progress = 0;
    this.overlay.visible = false;
  }

  /**
   * 한 프레임 캔다.
   * @param {number} dt
   * @param {{x: number, y: number, z: number}} target - 조준 중인 블록
   * @param {number} miningTimeSec - 다 캐는 데 걸리는 시간 (0 = 즉시)
   * @returns {boolean} 이번 프레임에 다 캤는지
   */
  update(dt, target, miningTimeSec) {
    const targetKey = `${target.x},${target.y},${target.z}`;
    if (targetKey !== this.targetKey) {
      this.targetKey = targetKey;
      this.progress = 0;
    }
    this.progress = miningTimeSec === 0 ? 1 : this.progress + dt / miningTimeSec;
    if (this.progress >= 1) {
      this.reset();
      return true;
    }
    const stage = Math.min(CRACK_STAGES - 1, Math.floor(this.progress * CRACK_STAGES));
    this.overlay.material.map = this.crackTextures[stage];
    this.overlay.position.set(target.x + 0.5, target.y + 0.5, target.z + 0.5);
    this.overlay.visible = true;
    return false;
  }
}
