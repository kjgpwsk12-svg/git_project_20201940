/**
 * player-model.js
 * 역할: 내 캐릭터의 블록 몸 모델(머리·몸·팔·다리), 입은 갑옷·손에 든 아이템 표시, 걷기·휘두르기 애니메이션.
 *       가방 화면의 캐릭터 미리보기(PlayerPreview)도 여기서 만든다.
 * 사용처: game.js(3인칭 시점), inventory-screen.js(미리보기)
 * 의존: three, items.js, item-models.js
 *
 * 디자인: 주황 후드, 회색 바지, 갈색 머리 (이 게임만의 캐릭터). 키 1.8칸, 발바닥이 y=0, 얼굴이 +z.
 */
import * as THREE from 'three';
import { ARMOR_SLOTS, getItem } from './items.js';
import { createItemMesh, isCubeItem } from './item-models.js';

const COLORS = {
  skin: 0xe0ac84,
  hair: 0x4a3020,
  hoodie: 0xd2693c,
  hoodieDark: 0xa84e2a,
  pants: 0x4a4f5c,
  shoes: 0x2b2b2b,
  eye: 0x1e2a44,
  armor: 0xd9d9d9,
};
const MODEL_SCALE = 0.9;           // 1 단위 = 블록 하나. 모델은 높이 2 로 만들고 0.9배 → 1.8칸
const ARMOR_INFLATE = 1.12;        // 갑옷은 몸보다 살짝 크게
const SWING_DURATION_SEC = 0.3;

function createBox(size, color, position) {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(...size), new THREE.MeshLambertMaterial({ color }));
  mesh.position.set(...position);
  return mesh;
}

/** 위쪽 끝(어깨·엉덩이)을 축으로 도는 팔·다리. 관절 그룹 안에 상자를 아래로 붙인다. */
function createLimb(size, color, jointPosition) {
  const joint = new THREE.Group();
  joint.position.set(...jointPosition);
  const limb = createBox(size, color, [0, -size[1] / 2, 0]);
  joint.add(limb);
  return { joint, limb };
}

const HIP_HEIGHT = 0.75;             // 모델 단위, 다리 위·몸통 아래
const CROUCH_LEAN_RAD = 0.5;        // 웅크릴 때 상체를 숙이는 각도
const CROUCH_DROP_BLOCKS = 0.15;    // 웅크릴 때 몸 전체가 내려가는 높이

export class PlayerModel {
  /**
   * @param {THREE.Material} blockItemMaterial - 손에 든 블록 아이템 재질
   */
  constructor(blockItemMaterial) {
    this.blockItemMaterial = blockItemMaterial;
    this.group = new THREE.Group();
    this.body = new THREE.Group();
    this.body.scale.setScalar(MODEL_SCALE);
    this.group.add(this.body);

    // 몸통·머리
    this.torso = createBox([0.5, 0.75, 0.25], COLORS.hoodie, [0, 1.125, 0]);
    this.head = new THREE.Group();
    this.head.position.set(0, 1.5, 0);
    this.head.add(createBox([0.5, 0.5, 0.5], COLORS.skin, [0, 0.25, 0]));
    this.head.add(createBox([0.52, 0.16, 0.52], COLORS.hair, [0, 0.44, 0]));          // 머리카락 윗부분
    this.head.add(createBox([0.52, 0.3, 0.1], COLORS.hair, [0, 0.3, -0.22]));          // 뒷머리
    this.head.add(createBox([0.08, 0.08, 0.02], COLORS.eye, [-0.11, 0.24, 0.255]));
    this.head.add(createBox([0.08, 0.08, 0.02], COLORS.eye, [0.11, 0.24, 0.255]));
    this.body.add(this.torso, this.head);

    // 팔·다리 (오른팔 = 화면에서 캐릭터의 오른쪽, -x)
    this.rightArm = createLimb([0.25, 0.75, 0.25], COLORS.hoodieDark, [-0.375, 1.5, 0]);
    this.leftArm = createLimb([0.25, 0.75, 0.25], COLORS.hoodieDark, [0.375, 1.5, 0]);
    this.rightLeg = createLimb([0.25, 0.75, 0.25], COLORS.pants, [-0.125, 0.75, 0]);
    this.leftLeg = createLimb([0.25, 0.75, 0.25], COLORS.pants, [0.125, 0.75, 0]);
    // 손(팔 끝 피부색)과 신발
    for (const arm of [this.rightArm, this.leftArm]) {
      arm.joint.add(createBox([0.26, 0.15, 0.26], COLORS.skin, [0, -0.68, 0]));
    }
    for (const leg of [this.rightLeg, this.leftLeg]) {
      leg.joint.add(createBox([0.26, 0.12, 0.27], COLORS.shoes, [0, -0.7, 0.005]));
    }
    this.body.add(this.rightArm.joint, this.leftArm.joint, this.rightLeg.joint, this.leftLeg.joint);

    // 손에 든 아이템이 붙는 자리 (오른손 끝)
    this.handPivot = new THREE.Group();
    this.handPivot.position.set(0, -0.68, 0.1);
    this.rightArm.joint.add(this.handPivot);
    this.heldItemId = undefined;

    this.armorMeshes = this.createArmorMeshes();
    this.createUpperBody();
    this.walkPhase = 0;
    this.crouchAmount = 0;
    this.swingTimer = 0;
  }

  /**
   * 웅크리기 자세용: 몸통·머리·팔(+가슴 갑옷)을 엉덩이 높이(0.75)를 축으로 도는 묶음으로 옮긴다.
   * 묶음을 앞으로 기울이면 상체가 숙여진다.
   */
  createUpperBody() {
    this.upperBody = new THREE.Group();
    this.upperBody.position.set(0, HIP_HEIGHT, 0);
    const upperParts = [this.torso, this.head, this.rightArm.joint, this.leftArm.joint, this.armorMeshes.chest[0]];
    for (const part of upperParts) {
      part.position.y -= HIP_HEIGHT;
      this.upperBody.add(part);
    }
    this.body.add(this.upperBody);
  }

  /** 갑옷 4부위: 평소엔 숨겨 두고 입으면 보인다. */
  createArmorMeshes() {
    // 부위마다 재질을 따로 두어 입은 갑옷 재질(철·다이아몬드) 색으로 칠한다
    this.armorMaterials = {};
    let material = null;
    const armorBox = (size, position, parent) => {
      const mesh = new THREE.Mesh(new THREE.BoxGeometry(...size.map((value) => value * ARMOR_INFLATE)), material);
      mesh.position.set(...position);
      mesh.visible = false;
      parent.add(mesh);
      return mesh;
    };
    const useSlotMaterial = (slotName) => {
      material = new THREE.MeshLambertMaterial({ color: COLORS.armor });
      this.armorMaterials[slotName] = material;
    };
    useSlotMaterial('head');
    const head = [armorBox([0.5, 0.5, 0.5], [0, 0.27, 0], this.head)];
    useSlotMaterial('chest');
    const chest = [
        armorBox([0.5, 0.75, 0.25], [0, 1.125, 0], this.body),
        armorBox([0.25, 0.4, 0.25], [0, -0.2, 0], this.rightArm.joint),
        armorBox([0.25, 0.4, 0.25], [0, -0.2, 0], this.leftArm.joint),
    ];
    useSlotMaterial('legs');
    const legs = [
        armorBox([0.25, 0.55, 0.25], [0, -0.28, 0], this.rightLeg.joint),
        armorBox([0.25, 0.55, 0.25], [0, -0.28, 0], this.leftLeg.joint),
    ];
    useSlotMaterial('feet');
    const feet = [
        armorBox([0.25, 0.2, 0.25], [0, -0.66, 0], this.rightLeg.joint),
        armorBox([0.25, 0.2, 0.25], [0, -0.66, 0], this.leftLeg.joint),
    ];
    return { head, chest, legs, feet };
  }

  /** 입은 갑옷을 반영한다. @param {(object|null)[]} armorStacks - head, chest, legs, feet 순서 */
  setArmor(armorStacks) {
    ARMOR_SLOTS.forEach((slotName, index) => {
      const stack = armorStacks[index];
      for (const mesh of this.armorMeshes[slotName]) {
        mesh.visible = Boolean(stack);
      }
      if (stack) {
        this.armorMaterials[slotName].color.setHex(getItem(stack.itemId).color ?? COLORS.armor);
      }
    });
  }

  /** 손에 든 아이템을 바꾼다. */
  setHeldItem(itemId) {
    if (itemId === this.heldItemId) {
      return;
    }
    this.heldItemId = itemId;
    this.handPivot.clear();
    if (!itemId) {
      return;
    }
    const mesh = createItemMesh(itemId, this.blockItemMaterial);
    if (isCubeItem(itemId)) {
      mesh.scale.setScalar(0.3);
      mesh.position.set(0, -0.05, 0.1);
    } else {
      // 손잡이를 쥐고 날이 앞쪽 위로 향하게 (아이콘의 왼쪽 아래가 손잡이)
      mesh.scale.setScalar(0.7);
      mesh.rotation.set(0, -Math.PI / 2, Math.PI / 4 - Math.PI / 2);
      mesh.position.set(0, 0.05, 0.22);
    }
    this.handPivot.add(mesh);
  }

  /** 한 번 휘두른다. */
  swing() {
    this.swingTimer = SWING_DURATION_SEC;
  }

  /**
   * 애니메이션
   * @param {number} dt
   * @param {{speed: number, headPitch?: number, isUsing?: boolean, isSneaking?: boolean}} motion - speed: 걷는 속도(블록/초)
   */
  update(dt, { speed, headPitch = 0, isUsing = false, isSneaking = false }) {
    // 웅크리기: 상체를 숙이고 몸을 조금 낮춘다 (부드럽게)
    this.crouchAmount = THREE.MathUtils.lerp(this.crouchAmount, isSneaking ? 1 : 0, 1 - Math.exp(-14 * dt));
    this.upperBody.rotation.x = CROUCH_LEAN_RAD * this.crouchAmount;
    this.body.position.y = -CROUCH_DROP_BLOCKS * this.crouchAmount;
    this.rightLeg.joint.position.z = -0.12 * this.crouchAmount;
    this.leftLeg.joint.position.z = -0.12 * this.crouchAmount;
    this.walkPhase += dt * speed * 2.2;
    const walkAmount = Math.min(1, speed / 4);
    const swing = Math.sin(this.walkPhase) * 0.8 * walkAmount;
    this.rightLeg.joint.rotation.x = swing;
    this.leftLeg.joint.rotation.x = -swing;
    this.leftArm.joint.rotation.x = swing * 0.8;

    if (isUsing && this.swingTimer === 0) {
      this.swingTimer = SWING_DURATION_SEC;
    }
    this.swingTimer = Math.max(0, this.swingTimer - dt);
    const swingProgress = 1 - this.swingTimer / SWING_DURATION_SEC;
    const attack = this.swingTimer > 0 ? Math.sin(swingProgress * Math.PI) : 0;
    // 아이템을 들고 있으면 팔을 살짝 앞으로 들고, 휘두를 때 위에서 아래로 내려친다
    const holdAngle = this.heldItemId ? -0.35 : 0;
    this.rightArm.joint.rotation.x = holdAngle - swing * 0.8 * (1 - attack) - attack * 1.6;
    this.rightArm.joint.rotation.z = attack * 0.3;
    // 상체를 숙인 만큼 고개는 반대로 들어 시선 방향을 유지한다
    this.head.rotation.x = THREE.MathUtils.clamp(-headPitch, -1.2, 1.2) - this.upperBody.rotation.x;
  }
}

/**
 * 가방 화면의 캐릭터 미리보기. 작은 캔버스에 따로 그리고, 캐릭터가 마우스를 바라본다.
 */
export class PlayerPreview {
  /**
   * @param {HTMLCanvasElement} canvas
   * @param {THREE.Material} blockItemMaterial
   */
  constructor(canvas, blockItemMaterial) {
    this.canvas = canvas;
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.setSize(canvas.clientWidth || canvas.width, canvas.clientHeight || canvas.height, false);
    this.scene = new THREE.Scene();
    this.scene.add(new THREE.HemisphereLight(0xffffff, 0x666666, 1.1));
    const light = new THREE.DirectionalLight(0xffffff, 0.8);
    light.position.set(2, 3, 4);
    this.scene.add(light);
    this.camera = new THREE.PerspectiveCamera(30, canvas.width / canvas.height, 0.1, 20);
    this.camera.position.set(0, 1.05, 4.4);
    this.camera.lookAt(0, 0.9, 0);
    this.model = new PlayerModel(blockItemMaterial);
    this.scene.add(this.model.group);
    this.lookTarget = { x: 0, y: 0 };
    this.animationId = null;
    this.clock = new THREE.Clock();
  }

  /** 마우스 위치(화면 좌표)를 받아 캐릭터가 그쪽을 보게 한다. */
  lookAtPointer(clientX, clientY) {
    const rect = this.canvas.getBoundingClientRect();
    this.lookTarget.x = THREE.MathUtils.clamp((clientX - (rect.left + rect.width / 2)) / 220, -1, 1);
    this.lookTarget.y = THREE.MathUtils.clamp((clientY - (rect.top + rect.height * 0.25)) / 260, -1, 1);
  }

  /** 갑옷·손에 든 아이템을 맞춘다. */
  setEquipment(armorStacks, heldItemId) {
    this.model.setArmor(armorStacks);
    this.model.setHeldItem(heldItemId);
  }

  start() {
    if (this.animationId !== null) {
      return;
    }
    this.clock.getDelta();
    const renderFrame = () => {
      this.animationId = requestAnimationFrame(renderFrame);
      const dt = Math.min(this.clock.getDelta(), 0.1);
      this.model.group.rotation.y = this.lookTarget.x * 0.6;
      this.model.head.rotation.y = this.lookTarget.x * 0.5;
      this.model.update(dt, { speed: 0, headPitch: -this.lookTarget.y * 0.8 });
      this.renderer.render(this.scene, this.camera);
    };
    renderFrame();
  }

  stop() {
    cancelAnimationFrame(this.animationId);
    this.animationId = null;
  }
}
