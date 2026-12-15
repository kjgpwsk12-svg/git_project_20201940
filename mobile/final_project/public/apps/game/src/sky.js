/**
 * sky.js
 * 역할: 하늘의 해·달·별. 시간에 따라 해가 동쪽에서 떠서 서쪽으로 지고, 밤에는 달과 별이 보인다.
 * 사용처: game.js
 * 의존: three, noise.js
 *
 * NOTE: 하늘 물체는 시점을 따라다니고, 깊이를 기록하지 않은 채 가장 먼저 그린다.
 *       그래서 지형이 항상 그 위에 그려져 "산 뒤로 해가 지는" 것처럼 보인다.
 */
import * as THREE from 'three';
import { createRandom } from './noise.js';

const SKY_DISTANCE = 70;      // 카메라가 그리는 최대 거리보다 가깝게 둔다
const SUN_SIZE = 12;
const MOON_SIZE = 9;
const STAR_COUNT = 450;
const SKY_RENDER_ORDER = -100;

/** 네모난 해 그림: 밝은 가운데 + 부드러운 빛 테두리 */
function createSunTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 32;
  canvas.height = 32;
  const context = canvas.getContext('2d');
  context.fillStyle = 'rgba(255, 220, 120, 0.25)';
  context.fillRect(0, 0, 32, 32);
  context.fillStyle = 'rgba(255, 236, 160, 0.6)';
  context.fillRect(5, 5, 22, 22);
  context.fillStyle = '#fff8d8';
  context.fillRect(9, 9, 14, 14);
  return createPixelTexture(canvas);
}

/** 네모난 달 그림: 회백색 + 어두운 크레이터 몇 개 */
function createMoonTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 16;
  canvas.height = 16;
  const context = canvas.getContext('2d');
  context.fillStyle = '#e8ecf4';
  context.fillRect(2, 2, 12, 12);
  context.fillStyle = '#b8c0d0';
  for (const [x, y, size] of [[4, 5, 2], [9, 4, 3], [6, 10, 2], [11, 10, 1]]) {
    context.fillRect(x, y, size, size);
  }
  return createPixelTexture(canvas);
}

function createPixelTexture(canvas) {
  const texture = new THREE.CanvasTexture(canvas);
  texture.magFilter = THREE.NearestFilter;
  texture.minFilter = THREE.NearestFilter;
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

/**
 * 하늘에만 쓰는 재질: 안개·깊이의 영향을 받지 않는다.
 * NOTE: 반투명(transparent)으로 만들면 지형보다 나중에 그려져 지평선 아래의 달이 땅 위에 보인다.
 *       그래서 불투명 단계에서 가장 먼저 그리고(renderOrder), 그림의 빈 곳은 alphaTest 로 잘라낸다.
 */
function createSkyMaterial(map) {
  return new THREE.MeshBasicMaterial({
    map, alphaTest: 0.1, fog: false, depthWrite: false, depthTest: false, side: THREE.DoubleSide,
  });
}

export class Sky {
  /** @param {THREE.Scene} scene */
  constructor(scene) {
    this.group = new THREE.Group();
    scene.add(this.group);

    this.sun = new THREE.Mesh(new THREE.PlaneGeometry(SUN_SIZE, SUN_SIZE), createSkyMaterial(createSunTexture()));
    this.moon = new THREE.Mesh(new THREE.PlaneGeometry(MOON_SIZE, MOON_SIZE), createSkyMaterial(createMoonTexture()));

    // 별: 하늘 반구에 고르게 흩뿌린 점
    const random = createRandom(4242);
    const starPositions = [];
    for (let i = 0; i < STAR_COUNT; i++) {
      const angle = random() * Math.PI * 2;
      const height = random() * 0.95 + 0.05;
      const radius = Math.sqrt(1 - height * height);
      starPositions.push(Math.cos(angle) * radius * SKY_DISTANCE, height * SKY_DISTANCE, Math.sin(angle) * radius * SKY_DISTANCE);
    }
    const starGeometry = new THREE.BufferGeometry();
    starGeometry.setAttribute('position', new THREE.Float32BufferAttribute(starPositions, 3));
    // 별도 불투명 단계에서 그리고, 밝기는 색으로 조절한다 (위 NOTE 참고)
    this.stars = new THREE.Points(starGeometry, new THREE.PointsMaterial({
      color: 0xffffff, size: 1.6, sizeAttenuation: false, fog: false, depthWrite: false, depthTest: false,
    }));

    for (const object of [this.stars, this.sun, this.moon]) {
      object.renderOrder = SKY_RENDER_ORDER;
      this.group.add(object);
    }
  }

  /**
   * @param {THREE.Vector3} viewPosition - 카메라 위치 (하늘이 따라온다)
   * @param {number} sunAngle - 해의 각도 (0 = 동쪽 지평선, π/2 = 머리 위)
   * @param {number} daylight - 0(밤)~1(낮)
   */
  update(viewPosition, sunAngle, daylight) {
    this.group.position.copy(viewPosition);
    // 해는 동쪽(+x)에서 떠서 머리 위를 지나 서쪽(-x)으로 진다. 달은 정반대
    const sunDirection = new THREE.Vector3(Math.cos(sunAngle), Math.sin(sunAngle), 0.25).normalize();
    this.sun.position.copy(sunDirection).multiplyScalar(SKY_DISTANCE);
    this.moon.position.copy(sunDirection).multiplyScalar(-SKY_DISTANCE);
    // 판이 항상 카메라를 바라보게 (lookAt 은 월드 좌표를 받으므로 그룹 위치를 먼저 반영한다)
    this.group.updateMatrixWorld();
    this.sun.lookAt(viewPosition);
    this.moon.lookAt(viewPosition);
    // 지평선 아래로 내려간 해·달은 숨긴다
    this.sun.visible = sunDirection.y > -0.15;
    this.moon.visible = sunDirection.y < 0.15;
    const starBrightness = Math.max(0, 1 - daylight * 2.5);
    this.stars.visible = starBrightness > 0;
    this.stars.material.color.setScalar(starBrightness);
    this.stars.rotation.y = sunAngle * 0.1;
  }
}
