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

const MAIN_BRANCH_COUNT = 8;        // 가운데에서 바깥으로 뻗는 큰 금 수
const SIDE_BRANCH_CHANCE = 0.3;     // 큰 금 중간에서 잔금이 갈라질 확률
const MAX_DAMAGE_SHADE = 0.22;      // 마지막 단계에서 면 전체가 어두워지는 정도

/**
 * 금 간 무늬 10단계를 미리 그린다.
 * 가운데에서 시작한 큰 금 8갈래가 구불구불 면의 가장자리·모서리까지 뻗고, 중간중간 잔금이 갈라진다.
 * 각 픽셀에 "가운데에서 몇 걸음째인지"를 기록해 두고, 단계가 오를수록 더 먼 픽셀까지 보여준다.
 * → 금이 가운데에서 바깥으로 번져 나가 마지막에는 블록 면 전체가 깨진 것처럼 보인다.
 */
function createCrackTextures() {
  const random = createRandom(77);
  const stepByPixel = new Map();     // "x,y" → 가운데에서 걸음 수 (가장 이른 값)

  // 한 갈래를 그린다: 방향을 조금씩 틀며 면 밖으로 나갈 때까지 한 픽셀씩 나아간다
  function drawBranch(startX, startY, angle, startStep, remainingSteps) {
    let x = startX;
    let y = startY;
    for (let step = 0; step < remainingSteps; step++) {
      const pixelX = Math.round(x);
      const pixelY = Math.round(y);
      if (pixelX < 0 || pixelX >= CRACK_TEXTURE_PX || pixelY < 0 || pixelY >= CRACK_TEXTURE_PX) {
        return;
      }
      const key = `${pixelX},${pixelY}`;
      stepByPixel.set(key, Math.min(stepByPixel.get(key) ?? Infinity, startStep + step));
      if (step > 2 && random() < SIDE_BRANCH_CHANCE / 3) {
        drawBranch(x, y, angle + (random() < 0.5 ? 1 : -1) * (0.7 + random() * 0.6), startStep + step, 6);
      }
      angle += (random() - 0.5) * 0.7;
      x += Math.cos(angle);
      y += Math.sin(angle);
    }
  }
  for (let branch = 0; branch < MAIN_BRANCH_COUNT; branch++) {
    const angle = (branch / MAIN_BRANCH_COUNT) * Math.PI * 2 + random() * 0.5;
    drawBranch(7.5, 7.5, angle, 0, 20);
  }
  const maxStep = Math.max(...stepByPixel.values());

  return Array.from({ length: CRACK_STAGES }, (_, stage) => {
    const canvas = document.createElement('canvas');
    canvas.width = CRACK_TEXTURE_PX;
    canvas.height = CRACK_TEXTURE_PX;
    const context = canvas.getContext('2d');
    const progress = (stage + 1) / CRACK_STAGES;
    // 면 전체가 조금씩 어두워져 블록 전체가 상해 가는 느낌을 준다
    context.fillStyle = `rgba(0, 0, 0, ${progress * MAX_DAMAGE_SHADE})`;
    context.fillRect(0, 0, CRACK_TEXTURE_PX, CRACK_TEXTURE_PX);
    // 마지막 단계에 가장자리까지 닿도록, 단계마다 보이는 걸음 수를 늘린다
    const visibleStep = progress * maxStep;
    context.fillStyle = 'rgba(0, 0, 0, 0.78)';
    for (const [key, step] of stepByPixel) {
      if (step <= visibleStep) {
        const [x, y] = key.split(',').map(Number);
        context.fillRect(x, y, 1, 1);
      }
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
