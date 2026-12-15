/**
 * held-item.js
 * 역할: 1인칭 화면 오른쪽 아래의 내 팔과 손에 쥔 아이템, 그리고 휘두르기·아이템 바꾸기·걷기·먹기 동작.
 * 사용처: game.js
 * 의존: three, item-models.js
 *
 * 휘두르기는 마인크래프트 1인칭처럼 "빠르게 들어 올렸다가 호를 그리며 내려치는" 곡선을 쓴다.
 *   진행도 p(0→1)에 대해 sin(√p·π), sin(p²·π) 를 섞으면 시작은 빠르고 끝은 부드러워진다.
 * NOTE: 카메라의 자식으로 붙여 시점과 함께 움직인다. 벽에 붙어도 파묻히지 않도록
 *       depthTest 를 끄고 가장 나중에 그린다(renderOrder).
 *       재질을 transparent 로 두는 이유: Three.js 는 불투명 물체를 먼저, 반투명(물)을 나중에 그린다.
 *       손이 불투명 단계에 있으면 뒤에 그려지는 물이 손을 덮어 손이 비쳐 보인다. 반투명 단계에 넣으면
 *       renderOrder 가 가장 커서 물보다도 나중에 그려진다. (opacity 1 이라 실제로 비치지는 않는다)
 */
import * as THREE from 'three';
import { getBlockItemGeometry, getItemVoxelGeometry, isCubeItem } from './item-models.js';

const REST_POSITION = new THREE.Vector3(0.36, -0.34, -0.52);
const SWING_DURATION_SEC = 0.3;
const EQUIP_DURATION_SEC = 0.22;
const SLEEVE_COLOR = 0xa84e2a;   // player-model.js 의 후드 색과 맞춘다
const SKIN_COLOR = 0xe0ac84;
const RENDER_ON_TOP = 999;
const IDLE_BREATH_HEIGHT = 0.003;   // 가만히 있을 때 손이 아주 살짝 오르내린다
const TOOL_HOLD_SIZE = 0.42;        // 1인칭에서 보이는 도구 크기
const BLOCK_HOLD_SIZE = 0.15;
// 아이콘(크기 1, 가운데 원점)에서 손잡이를 쥐는 위치: 16×16 그림의 왼쪽 아래 (약 3, 13 픽셀)
const GRIP_PIXEL = { x: (3 - 8) / 16, y: (8 - 13) / 16 };

export class HeldItemView {
  /**
   * @param {THREE.Camera} camera
   * @param {THREE.Texture} blockTexture - 블록 아틀라스
   */
  constructor(camera, blockTexture) {
    this.root = new THREE.Group();
    this.root.position.copy(REST_POSITION);
    camera.add(this.root);

    // 화면 위에 항상 보이도록 깊이 검사를 끈 재질들
    const onTop = { depthTest: false, transparent: true };
    this.blockMaterial = new THREE.MeshLambertMaterial({ map: blockTexture, alphaTest: 0.5, ...onTop });
    this.voxelMaterial = new THREE.MeshLambertMaterial({ vertexColors: true, ...onTop });
    const sleeveMaterial = new THREE.MeshLambertMaterial({ color: SLEEVE_COLOR, ...onTop });
    const skinMaterial = new THREE.MeshLambertMaterial({ color: SKIN_COLOR, ...onTop });

    // 팔: 손(원점)에서 뒤쪽 아래(+z, -y)로 뻗어 화면 밖으로 이어진다
    this.arm = new THREE.Group();
    const sleeve = new THREE.Mesh(new THREE.BoxGeometry(0.15, 0.15, 0.6), sleeveMaterial);
    sleeve.position.z = 0.36;
    const hand = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.16, 0.12), skinMaterial);
    hand.position.z = 0.02;
    this.arm.add(sleeve, hand);
    this.arm.rotation.set(0.55, 0.3, 0, 'YXZ');
    this.root.add(this.arm);

    // 아이템을 쥐는 점 (손 위치). 아이템은 이 점을 축으로 돌려 세운다
    this.itemPivot = new THREE.Group();
    this.itemPivot.position.set(0.0, 0.03, -0.02);
    this.root.add(this.itemPivot);
    this.itemMesh = null;
    this.currentItemId = undefined;

    this.swingTimer = 0;
    this.equipProgress = 1;
    this.elapsedSec = 0;
    this.setRenderOrder(this.root);
  }

  setRenderOrder(object) {
    object.traverse((part) => {
      part.renderOrder = RENDER_ON_TOP;
    });
  }

  /** 들고 있는 아이템을 바꾼다. 바뀌면 손을 내렸다가 다시 올린다. */
  setItem(itemId) {
    if (itemId === this.currentItemId) {
      return;
    }
    this.currentItemId = itemId;
    this.equipProgress = 0;
    this.itemPivot.clear();
    this.itemMesh = null;
    if (!itemId) {
      return;
    }
    if (isCubeItem(itemId)) {
      // 블록: 손바닥 위에 비스듬히 올려 든 작은 정육면체
      this.itemMesh = new THREE.Mesh(getBlockItemGeometry(itemId), this.blockMaterial);
      this.itemMesh.scale.setScalar(BLOCK_HOLD_SIZE);
      this.itemMesh.position.set(0, BLOCK_HOLD_SIZE * 0.6, 0);
      this.itemPivot.rotation.set(0.1, 0.75, 0);
    } else {
      // 도구·재료: 아이콘의 손잡이 픽셀이 쥐는 점에 오도록 옮긴 뒤,
      // 날 끝이 화면 왼쪽 위(앞쪽)를 향하게 세우고 살짝 비스듬히 돌린다
      this.itemMesh = new THREE.Mesh(getItemVoxelGeometry(itemId), this.voxelMaterial);
      this.itemMesh.scale.setScalar(TOOL_HOLD_SIZE);
      this.itemMesh.position.set(-GRIP_PIXEL.x * TOOL_HOLD_SIZE, -GRIP_PIXEL.y * TOOL_HOLD_SIZE, 0);
      this.itemPivot.rotation.set(0.2, -0.3, Math.PI / 2 - 0.45, 'YXZ');
    }
    this.itemPivot.add(this.itemMesh);
    this.setRenderOrder(this.itemPivot);
  }

  /** 한 번 휘두른다. (공격·블록 놓기) */
  swing() {
    this.swingTimer = SWING_DURATION_SEC;
  }

  /**
   * @param {number} dt
   * @param {{isUsing: boolean, isEating: boolean, walkCycle: number, walkAmount: number, isActive: boolean}} motion
   *   isUsing: 캐는 중(휘두르기 반복), walkCycle·walkAmount: 걷기 흔들림, isActive: 일시정지면 false (움직임 멈춤)
   */
  update(dt, { isUsing, isEating, walkCycle, walkAmount, isActive, isBlocking = false, drawProgress = 0 }) {
    if (!isActive) {
      return;
    }
    this.elapsedSec += dt;
    this.equipProgress = Math.min(1, this.equipProgress + dt / EQUIP_DURATION_SEC);
    this.swingTimer = Math.max(0, this.swingTimer - dt);
    if (isUsing && !isEating && this.swingTimer === 0) {
      this.swingTimer = SWING_DURATION_SEC;
    }

    // 휘두르기 곡선 (마인크래프트 1인칭과 같은 모양)
    const progress = this.swingTimer > 0 ? 1 - this.swingTimer / SWING_DURATION_SEC : 0;
    const fastCurve = Math.sin(Math.sqrt(progress) * Math.PI);
    const slowCurve = Math.sin(progress * progress * Math.PI);
    const swingX = -0.22 * fastCurve;
    const swingY = 0.12 * Math.sin(Math.sqrt(progress) * Math.PI * 2);
    const swingZ = -0.12 * slowCurve;

    // 걷기: 8자 모양으로 살짝 흔들림 / 가만히: 숨쉬기 / 바꿀 때: 아래에서 올라옴
    const bobX = Math.sin(walkCycle) * 0.012 * walkAmount;
    const bobY = -Math.abs(Math.cos(walkCycle)) * 0.016 * walkAmount;
    const breathY = Math.sin(this.elapsedSec * 1.6) * IDLE_BREATH_HEIGHT;
    const equipY = -(1 - this.equipProgress) * 0.45;

    // 먹기: 손을 입 쪽(가운데)으로 가져와 오물오물
    const eatX = isEating ? -0.24 : 0;
    const eatY = isEating ? 0.08 + Math.abs(Math.sin(this.elapsedSec * 14)) * 0.03 : 0;

    // 방패 막기: 가운데로 끌어와 세운다 / 활 당기기: 당긴 만큼 가운데·앞으로, 살짝 떨림
    const blockX = isBlocking ? -0.2 : 0;
    const blockY = isBlocking ? 0.06 : 0;
    const drawShake = drawProgress >= 1 ? Math.sin(this.elapsedSec * 40) * 0.004 : 0;
    const drawX = -0.18 * drawProgress;
    const drawZ = 0.06 * drawProgress;

    this.root.position.set(
      REST_POSITION.x + swingX + bobX + eatX + blockX + drawX + drawShake,
      REST_POSITION.y + swingY + bobY + breathY + equipY + eatY + blockY,
      REST_POSITION.z + swingZ + drawZ,
    );
    this.root.rotation.set(
      -fastCurve * 0.9 + (isEating ? 0.5 : 0) + (isBlocking ? 0.3 : 0),
      slowCurve * -0.35 + (isEating ? 0.6 : 0) + (isBlocking ? 0.9 : 0) + drawProgress * 0.5,
      fastCurve * -0.3,
    );
  }

  setVisible(isVisible) {
    this.root.visible = isVisible;
  }
}
