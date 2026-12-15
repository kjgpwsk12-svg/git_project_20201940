/**
 * mobs.js
 * 역할: 좀비(적대)와 동물(멧돼지·닭)의 생성·AI·피격·처치·드롭, 블록 몸 모델과 걷기 애니메이션.
 * 사용처: main.js
 * 의존: three, config.js, physics.js
 *
 * 규칙 (마인크래프트 기준)
 *   - 좀비: 체력 20, 밤에만 등장, 낮에 하늘이 보이는 곳에 있으면 불탄다. 공격 간격 1초. 피해량은 난이도별.
 *   - 멧돼지 체력 10(생고기 1~3), 닭 체력 4(생닭 1). 맞으면 몇 초간 도망친다.
 *   - 맞은 몹은 0.5초 동안 다시 맞지 않는다.
 *   - 바다 생물(물고기 3·오징어 10·돌고래 10): 물속을 3D로 헤엄친다. 물 밖에 나오면 퍼덕이며 1초마다 1 피해.
 *     돌고래는 물속의 플레이어를 따라다니고 가끔 수면 위로 뛰어오른다.
 *   - 드라운드(물속 좀비): 밤에 바다에서 생기고 물속에서도 헤엄쳐 쫓아온다. 물속에서는 불타지 않는다.
 *   - 스켈레톤(체력 20): 거리를 두고 2초마다 활을 쏜다. 낮에 불탄다. 뼈·화살을 떨어뜨린다.
 *   - 크리퍼(체력 20): 3칸 안으로 다가오면 1.5초 뒤 터진다(폭발 세기 3). 7칸 넘게 멀어지면 멈춘다. 화약.
 *   - 거미(체력 16): 빠르고 벽을 기어오른다. 실을 떨어뜨린다.
 *   - 적은 어두운 곳(밝기 7 이하)에만 생긴다. 밤의 땅 위, 또는 낮이라도 깜깜한 동굴 속.
 *   - 동물 번식: 좋아하는 먹이를 주면 30초 동안 짝을 찾고, 두 마리가 만나면 새끼가 태어난다. (5분 뒤 다시 가능)
 *     먹이를 손에 들고 있으면 동물이 따라온다. 새끼는 5분 뒤 어른이 된다.
 *   모델은 이 게임만의 디자인이다.
 */
import * as THREE from 'three';
import { CONFIG, BLOCK, DYE_COLORS, getWoolName } from './config.js';
import { SKELETON_PARTS, CREEPER_PARTS, COW_PARTS, STARSHADE_PARTS, CRYSTAL_GOLEM_PARTS, FLAME_SPIRIT_PARTS, ASH_WRAITH_PARTS, createSheepParts, createSpiderParts } from './mob-models.js';
import { createBody, moveBody, approachHorizontalVelocity, isBodyOverlappingCell } from './physics.js';

const HURT_COOLDOWN_SEC = 0.5;
const HIT_FLASH_SEC = 0.2;
const STUN_SEC = 0.35;
const SKY_CHECK_INTERVAL_SEC = 0.5;
const GROAN_HEARING_DISTANCE_BLOCKS = 16;

// ===== 1. 모델 만들기 =====

/**
 * 상자 부위 목록으로 모델을 만든다.
 * part: { size: [w,h,d], position: [x,y,z], color, swing?: 'leftLeg'|'rightLeg'|..., pivotY?, rotationX?, isGlowing? }
 * swing 부위는 위쪽 끝(관절)을 축으로 흔들리도록 그룹 안에 넣는다.
 */
function buildModel(parts) {
  const model = new THREE.Group();
  const materials = [];
  const limbs = {};
  for (const part of parts) {
    const material = part.isGlowing
      ? new THREE.MeshBasicMaterial({ color: part.color })
      : new THREE.MeshLambertMaterial({ color: part.color });
    materials.push(material);
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(...part.size), material);
    if (part.wag) {
      // 꼬리처럼 앞쪽 끝을 축으로 좌우(y축) 또는 위아래(x축)로 흔드는 부위
      const joint = new THREE.Group();
      joint.position.set(part.position[0], part.position[1], part.position[2] + part.size[2] / 2);
      mesh.position.z = -part.size[2] / 2;
      joint.add(mesh);
      joint.userData.axis = part.wagAxis ?? 'y';
      limbs[part.wag] = joint;
      model.add(joint);
    } else if (part.swing) {
      const joint = new THREE.Group();
      joint.position.set(part.position[0], part.position[1] + part.size[1] / 2, part.position[2]);
      mesh.position.y = -part.size[1] / 2;
      joint.add(mesh);
      joint.rotation.x = part.rotationX ?? 0;
      joint.userData.restRotationX = joint.rotation.x;
      joint.userData.tentacleAngle = part.tentacleAngle;
      limbs[part.swing] = joint;
      model.add(joint);
    } else {
      mesh.position.set(...part.position);
      model.add(mesh);
    }
  }
  return { model, materials, limbs };
}

const ZOMBIE_PARTS = [
  { size: [0.5, 0.7, 0.28], position: [0, 1.05, 0], color: 0x7a3b3b },
  { size: [0.5, 0.5, 0.5], position: [0, 1.65, 0], color: 0x8aa07a },
  { size: [0.1, 0.06, 0.02], position: [-0.12, 1.7, 0.26], color: 0xff4433, isGlowing: true },
  { size: [0.1, 0.06, 0.02], position: [0.12, 1.7, 0.26], color: 0xff4433, isGlowing: true },
  { size: [0.2, 0.7, 0.2], position: [-0.12, 0.35, 0], color: 0x3e342c, swing: 'leftLeg' },
  { size: [0.2, 0.7, 0.2], position: [0.12, 0.35, 0], color: 0x3e342c, swing: 'rightLeg' },
  // 팔을 앞으로 뻗은 자세 (아래로 향한 팔을 -90도 회전 → 앞쪽 +z)
  { size: [0.2, 0.7, 0.2], position: [-0.35, 1.0, 0], color: 0x8aa07a, swing: 'leftArm', rotationX: -Math.PI / 2 },
  { size: [0.2, 0.7, 0.2], position: [0.35, 1.0, 0], color: 0x8aa07a, swing: 'rightArm', rotationX: -Math.PI / 2 },
];

const BOAR_PARTS = [
  { size: [0.8, 0.6, 1.2], position: [0, 0.7, 0], color: 0x6b4a32 },
  { size: [0.3, 0.12, 1.0], position: [0, 1.04, -0.05], color: 0x3f2a1a },          // 등의 갈기
  { size: [0.56, 0.5, 0.45], position: [0, 0.78, 0.78], color: 0x5e4029 },          // 머리
  { size: [0.28, 0.2, 0.12], position: [0, 0.68, 1.04], color: 0x9a6a5a },          // 코
  { size: [0.05, 0.16, 0.05], position: [-0.16, 0.66, 1.06], color: 0xf0ead8 },     // 엄니
  { size: [0.05, 0.16, 0.05], position: [0.16, 0.66, 1.06], color: 0xf0ead8 },
  { size: [0.07, 0.07, 0.02], position: [-0.16, 0.9, 1.01], color: 0x111111 },      // 눈
  { size: [0.07, 0.07, 0.02], position: [0.16, 0.9, 1.01], color: 0x111111 },
  { size: [0.2, 0.4, 0.2], position: [-0.25, 0.2, 0.4], color: 0x4a3220, swing: 'leftArm' },
  { size: [0.2, 0.4, 0.2], position: [0.25, 0.2, 0.4], color: 0x4a3220, swing: 'rightArm' },
  { size: [0.2, 0.4, 0.2], position: [-0.25, 0.2, -0.4], color: 0x4a3220, swing: 'leftLeg' },
  { size: [0.2, 0.4, 0.2], position: [0.25, 0.2, -0.4], color: 0x4a3220, swing: 'rightLeg' },
];

const CHICKEN_PARTS = [
  { size: [0.38, 0.36, 0.5], position: [0, 0.48, 0], color: 0xf4f1ea },
  { size: [0.24, 0.32, 0.2], position: [0, 0.78, 0.24], color: 0xf4f1ea },          // 머리
  { size: [0.12, 0.07, 0.12], position: [0, 0.8, 0.4], color: 0xe8a33a },          // 부리
  { size: [0.08, 0.1, 0.04], position: [0, 0.71, 0.36], color: 0xd8342c },         // 볏(턱 아래)
  { size: [0.05, 0.05, 0.02], position: [-0.09, 0.86, 0.345], color: 0x111111 },
  { size: [0.05, 0.05, 0.02], position: [0.09, 0.86, 0.345], color: 0x111111 },
  { size: [0.05, 0.3, 0.3], position: [-0.21, 0.5, 0], color: 0xe6e1d6 },          // 날개
  { size: [0.05, 0.3, 0.3], position: [0.21, 0.5, 0], color: 0xe6e1d6 },
  { size: [0.05, 0.3, 0.05], position: [-0.08, 0.15, 0], color: 0xe8a33a, swing: 'leftLeg' },
  { size: [0.05, 0.3, 0.05], position: [0.08, 0.15, 0], color: 0xe8a33a, swing: 'rightLeg' },
];

// 드라운드: 좀비와 같은 몸에 바닷물에 젖은 청록색 피부·옷, 빛나는 청록 눈
const DROWNED_PARTS = ZOMBIE_PARTS.map((part) => {
  const recolor = { 0x7a3b3b: 0x3f7a74, 0x8aa07a: 0x5f9a8a, 0x3e342c: 0x2a4a50, 0xff4433: 0x7ff0e4 };
  return { ...part, color: recolor[part.color] ?? part.color };
});

/** 물고기: 몸통 + 흔들리는 꼬리지느러미 + 등지느러미. 색은 종류마다 다르다 */
const FISH_VARIANTS = [
  { body: 0xe8833a, stripe: 0xf4f1ea },   // 주황 줄무늬
  { body: 0x4fa3e0, stripe: 0xf2d24a },   // 파랑·노랑
  { body: 0xf2d24a, stripe: 0x2b2b2b },   // 노랑·검정
  { body: 0x9aa8b0, stripe: 0xc8d4de },   // 은빛
];
function createFishParts(variantIndex = 0) {
  const variant = FISH_VARIANTS[variantIndex % FISH_VARIANTS.length];
  return [
    { size: [0.16, 0.24, 0.4], position: [0, 0.15, 0], color: variant.body },
    { size: [0.17, 0.25, 0.06], position: [0, 0.15, 0.04], color: variant.stripe },
    { size: [0.03, 0.08, 0.16], position: [0, 0.3, 0.02], color: variant.body },
    { size: [0.02, 0.05, 0.05], position: [-0.085, 0.19, 0.13], color: 0x111111 },
    { size: [0.02, 0.05, 0.05], position: [0.085, 0.19, 0.13], color: 0x111111 },
    { size: [0.03, 0.24, 0.16], position: [0, 0.15, -0.28], color: variant.stripe, wag: 'tail' },
  ];
}

/** 오징어: 둥근 몸통 + 큰 눈 + 아래로 늘어진 다리 8개 (헤엄칠 때 오므렸다 폈다 한다) */
function createSquidParts() {
  const parts = [
    { size: [0.6, 0.7, 0.6], position: [0, 0.55, 0], color: 0x2f4a6b },
    { size: [0.14, 0.14, 0.02], position: [-0.16, 0.42, 0.31], color: 0xf4f1ea },
    { size: [0.14, 0.14, 0.02], position: [0.16, 0.42, 0.31], color: 0xf4f1ea },
    { size: [0.06, 0.08, 0.02], position: [-0.16, 0.41, 0.325], color: 0x111111 },
    { size: [0.06, 0.08, 0.02], position: [0.16, 0.41, 0.325], color: 0x111111 },
  ];
  for (let index = 0; index < 8; index++) {
    const angle = (index / 8) * Math.PI * 2;
    parts.push({
      size: [0.08, 0.5, 0.08],
      position: [Math.sin(angle) * 0.22, -0.05, Math.cos(angle) * 0.22],
      color: 0x3a5a80,
      swing: `tentacle${index}`,
      tentacleAngle: angle,
    });
  }
  return parts;
}

/** 돌고래: 길쭉한 몸통 + 밝은 배 + 주둥이 + 등·옆 지느러미 + 위아래로 치는 꼬리 */
const DOLPHIN_PARTS = [
  { size: [0.5, 0.45, 1.2], position: [0, 0.3, 0], color: 0x7d93a8 },
  { size: [0.46, 0.1, 1.0], position: [0, 0.1, 0.05], color: 0xc8d4de },
  { size: [0.2, 0.14, 0.32], position: [0, 0.22, 0.74], color: 0x8ea2b6 },
  { size: [0.06, 0.25, 0.25], position: [0, 0.6, -0.05], color: 0x6a8096 },
  { size: [0.25, 0.04, 0.18], position: [-0.32, 0.15, 0.2], color: 0x6a8096 },
  { size: [0.25, 0.04, 0.18], position: [0.32, 0.15, 0.2], color: 0x6a8096 },
  { size: [0.02, 0.06, 0.06], position: [-0.26, 0.36, 0.4], color: 0x111111 },
  { size: [0.02, 0.06, 0.06], position: [0.26, 0.36, 0.4], color: 0x111111 },
  { size: [0.55, 0.06, 0.3], position: [0, 0.3, -0.6], color: 0x6a8096, wag: 'tail', wagAxis: 'x' },
];

/** 주민 직업별 옷 색 */
const VILLAGER_CLOTHES = { farmer: 0x8a6a42, smith: 0x4a4a4f, fisherman: 0x3f6f8a, jeweler: 0x6a3f8a };

/** 마을 주민 모델: 직업마다 옷·모자가 다르다. (팔은 옆에 내리고, 긴 작업복) */
function createVillagerParts(profession) {
  const isSmith = profession === 'smith';
  const clothes = VILLAGER_CLOTHES[profession] ?? VILLAGER_CLOTHES.farmer;
  const parts = [
    { size: [0.5, 0.85, 0.3], position: [0, 1.0, 0], color: clothes },                       // 작업복 몸통
    { size: [0.46, 0.46, 0.46], position: [0, 1.66, 0], color: 0xd9a77c },                    // 머리
    { size: [0.07, 0.07, 0.02], position: [-0.1, 1.68, 0.24], color: 0x2b2b2b },
    { size: [0.07, 0.07, 0.02], position: [0.1, 1.68, 0.24], color: 0x2b2b2b },
    { size: [0.18, 0.06, 0.02], position: [0, 1.56, 0.24], color: 0x8a5a44 },                 // 입
    { size: [0.2, 0.62, 0.2], position: [-0.12, 0.31, 0], color: 0x3e342c, swing: 'leftLeg' },
    { size: [0.2, 0.62, 0.2], position: [0.12, 0.31, 0], color: 0x3e342c, swing: 'rightLeg' },
    { size: [0.16, 0.7, 0.16], position: [-0.34, 1.05, 0], color: clothes, swing: 'leftArm' },
    { size: [0.16, 0.7, 0.16], position: [0.34, 1.05, 0], color: clothes, swing: 'rightArm' },
  ];
  if (isSmith) {
    parts.push({ size: [0.52, 0.65, 0.04], position: [0, 0.95, 0.17], color: 0x5a3d22 });   // 가죽 앞치마
    parts.push({ size: [0.5, 0.1, 0.5], position: [0, 1.86, 0], color: 0x2e2e33 });          // 두건
  } else if (profession === 'fisherman') {
    parts.push({ size: [0.6, 0.06, 0.6], position: [0, 1.88, 0], color: 0xd8c06a });         // 어부 모자 챙
    parts.push({ size: [0.46, 0.12, 0.46], position: [0, 1.95, 0], color: 0xc8a84a });
  } else if (profession === 'jeweler') {
    parts.push({ size: [0.52, 0.12, 0.52], position: [0, 1.9, 0], color: 0x4a2a6a });        // 보석상 둥근 모자
    parts.push({ size: [0.1, 0.1, 0.04], position: [0, 1.2, 0.17], color: 0x5fe3d6, isGlowing: true }); // 가슴의 보석
  } else {
    parts.push({ size: [0.72, 0.05, 0.72], position: [0, 1.88, 0], color: 0xd8b84a });       // 밀짚모자 챙
    parts.push({ size: [0.46, 0.14, 0.46], position: [0, 1.96, 0], color: 0xc8a83a });       // 모자 윗부분
  }
  return parts;
}

// 주민 직업 (거래 목록은 trading.js)
const PROFESSION_ORDER = ['farmer', 'smith', 'jeweler', 'fisherman'];
const VILLAGER_HOME_RADIUS_BLOCKS = 12;
const VILLAGER_SPAWN_DISTANCE_BLOCKS = 56;

// ===== 2. 몹 종류 =====

const randomInt = (min, max) => min + Math.floor(Math.random() * (max - min + 1));

export const MOB_TYPES = {
  zombie: {
    label: '좀비', isHostile: true, burnsInSun: true, maxHealth: CONFIG.ZOMBIE_MAX_HEALTH, width: 0.6, height: 1.9,
    walkSpeed: CONFIG.ZOMBIE_SPEED_PER_SEC, panicSpeed: CONFIG.ZOMBIE_SPEED_PER_SEC, parts: ZOMBIE_PARTS,
    particleColor: 0x8aa07a, getDrops: () => [{ itemId: 'rotten_flesh', count: randomInt(0, 2) }, ...getZombieRareDrop()],
  },
  boar: {
    label: '멧돼지', isHostile: false, breedFood: 'berries', maxHealth: 10, width: 0.8, height: 1.0,
    walkSpeed: 1.2, panicSpeed: 3.2, parts: BOAR_PARTS,
    particleColor: 0x6b4a32, getDrops: () => [{ itemId: 'raw_pork', count: randomInt(1, 3) }],
  },
  chicken: {
    label: '닭', isHostile: false, breedFood: 'wheat_seeds', maxHealth: 4, width: 0.4, height: 0.75,
    walkSpeed: 1.0, panicSpeed: 2.8, parts: CHICKEN_PARTS,
    particleColor: 0xf4f1ea, getDrops: () => [{ itemId: 'raw_chicken', count: 1 }, { itemId: 'feather', count: randomInt(0, 2) }],
  },
  sheep: {
    label: '양', isHostile: false, breedFood: 'wheat', maxHealth: 8, width: 0.9, height: 1.3,
    walkSpeed: 1.0, panicSpeed: 2.8, createParts: (info) => createSheepParts(getSheepCoatColor(info)),
    particleColor: 0xf0ece4,
    // 털을 깎인 양은 양털을 떨어뜨리지 않는다 (마인크래프트와 같음)
    getDrops: (mob) => [{ itemId: getWoolName(mob.woolColor), count: mob.isSheared ? 0 : 1 }, { itemId: 'raw_mutton', count: randomInt(1, 2) }],
  },
  // 소: 밀을 좋아한다. 양동이로 우유를 짤 수 있다 (체력·드롭은 마인크래프트 값)
  cow: {
    label: '소', isHostile: false, breedFood: 'wheat', isMilkable: true, maxHealth: 10, width: 0.9, height: 1.4,
    walkSpeed: 1.0, panicSpeed: 2.8, parts: COW_PARTS,
    particleColor: 0x6a4428, getDrops: () => [{ itemId: 'leather', count: randomInt(0, 2) }, { itemId: 'raw_beef', count: randomInt(1, 3) }],
  },
  // ----- 별무리 군도 -----
  // 별그림자: 좀비처럼 쫓아오지만 더 빠르다. 군도에서는 낮에도 나온다
  starshade: {
    label: '별그림자', isHostile: true, maxHealth: 16, width: 0.6, height: 1.95,
    walkSpeed: CONFIG.ZOMBIE_SPEED_PER_SEC * 1.3, panicSpeed: CONFIG.ZOMBIE_SPEED_PER_SEC * 1.3, parts: STARSHADE_PARTS,
    particleColor: 0x8a6ad8, getDrops: () => [{ itemId: 'star_shard', count: randomInt(0, 2) }],
  },
  // 수정 골렘(보스): 강한 주먹(난이도 피해 × 3), 7초마다 땅을 내려찍어 주변을 띄우고,
  // 체력이 절반이 되면 별그림자 3마리를 부른다. 밀려나지 않는다
  crystal_golem: {
    label: '수정 골렘', isHostile: true, isBoss: true, maxHealth: CONFIG.BOSS_MAX_HEALTH, width: 1.6, height: 3.5,
    walkSpeed: 1.7, panicSpeed: 1.7, parts: CRYSTAL_GOLEM_PARTS, damageMultiplier: 3, knockbackScale: 0.1,
    particleColor: 0xc8a8ff,
    getDrops: () => [{ itemId: 'star_core', count: 1 }, { itemId: 'diamond', count: randomInt(3, 5) }, { itemId: 'star_shard', count: randomInt(6, 10) }],
  },
  // ----- 네더 -----
  // 불꽃 정령: 요새 둘레에 떠다니며 불덩이를 쏜다 (마인크래프트 블레이즈 역할: 체력 20, 불꽃 막대 0~1)
  flame_spirit: {
    label: '불꽃 정령', isHostile: true, isRanged: true, projectile: 'fireball', maxHealth: 20, width: 0.6, height: 1.8,
    walkSpeed: CONFIG.ZOMBIE_SPEED_PER_SEC * 0.8, panicSpeed: CONFIG.ZOMBIE_SPEED_PER_SEC * 0.8, parts: FLAME_SPIRIT_PARTS,
    particleColor: 0xffb030, xp: 10, getDrops: () => [{ itemId: 'flame_rod', count: randomInt(0, 1) }],
  },
  // 재 망령: 네더 어디서나 다가와 때린다. 금 조각과 가끔 마그마 크림을 떨어뜨린다
  ash_wraith: {
    label: '재 망령', isHostile: true, maxHealth: 20, width: 0.6, height: 1.95,
    walkSpeed: CONFIG.ZOMBIE_SPEED_PER_SEC, panicSpeed: CONFIG.ZOMBIE_SPEED_PER_SEC, parts: ASH_WRAITH_PARTS,
    particleColor: 0x6a6664,
    getDrops: () => [{ itemId: 'gold_nugget', count: randomInt(0, 2) }, { itemId: 'magma_cream', count: Math.random() < 0.35 ? 1 : 0 }],
  },
  // ----- 새 적 -----
  skeleton: {
    label: '스켈레톤', isHostile: true, burnsInSun: true, isRanged: true, maxHealth: CONFIG.SKELETON_MAX_HEALTH, width: 0.6, height: 1.95,
    walkSpeed: CONFIG.ZOMBIE_SPEED_PER_SEC, panicSpeed: CONFIG.ZOMBIE_SPEED_PER_SEC, parts: SKELETON_PARTS,
    particleColor: 0xd8d4c8, getDrops: () => [{ itemId: 'bone', count: randomInt(0, 2) }, { itemId: 'arrow', count: randomInt(0, 2) }],
  },
  creeper: {
    label: '크리퍼', isHostile: true, isExplosive: true, maxHealth: CONFIG.CREEPER_MAX_HEALTH, width: 0.6, height: 1.65,
    walkSpeed: CONFIG.ZOMBIE_SPEED_PER_SEC * 0.95, panicSpeed: CONFIG.ZOMBIE_SPEED_PER_SEC, parts: CREEPER_PARTS,
    particleColor: 0x4fae3a, getDrops: () => [{ itemId: 'gunpowder', count: randomInt(0, 2) }],
  },
  spider: {
    label: '거미', isHostile: true, canClimb: true, maxHealth: CONFIG.SPIDER_MAX_HEALTH, width: 1.3, height: 0.9,
    walkSpeed: CONFIG.SPIDER_SPEED_PER_SEC, panicSpeed: CONFIG.SPIDER_SPEED_PER_SEC, createParts: createSpiderParts,
    particleColor: 0x2e2622, getDrops: () => [{ itemId: 'string', count: randomInt(0, 2) }],
  },
  villager: {
    label: '주민', isHostile: false, isVillager: true, maxHealth: 20, width: 0.6, height: 1.95,
    walkSpeed: 0.9, panicSpeed: 2.6, createParts: (info) => createVillagerParts(info.profession),
    particleColor: 0x8a6a42, getDrops: () => [],
  },
  // ----- 바다 -----
  drowned: {
    label: '드라운드', isHostile: true, burnsInSun: true, canSwim: true, maxHealth: CONFIG.ZOMBIE_MAX_HEALTH, width: 0.6, height: 1.9,
    walkSpeed: CONFIG.ZOMBIE_SPEED_PER_SEC, swimSpeed: 2.2, panicSpeed: CONFIG.ZOMBIE_SPEED_PER_SEC, parts: DROWNED_PARTS,
    particleColor: 0x5f9a8a,
    getDrops: () => [{ itemId: 'rotten_flesh', count: randomInt(0, 2) }, { itemId: 'gold_ingot', count: Math.random() < 0.08 ? 1 : 0 }],
  },
  fish: {
    label: '물고기', isAquatic: true, maxHealth: 3, width: 0.4, height: 0.3,
    swimSpeed: 1.6, panicSpeed: 3.6, createParts: (info) => createFishParts(info.variant),
    particleColor: 0xe8833a, getDrops: () => [{ itemId: 'raw_fish', count: 1 }],
  },
  squid: {
    label: '오징어', isAquatic: true, maxHealth: 10, width: 0.8, height: 0.8,
    swimSpeed: 0.9, panicSpeed: 3.2, createParts: createSquidParts,
    particleColor: 0x1a1a2a, getDrops: () => [{ itemId: 'ink_sac', count: randomInt(1, 3) }],
  },
  dolphin: {
    label: '돌고래', isAquatic: true, isPlayful: true, maxHealth: 10, width: 0.9, height: 0.6,
    swimSpeed: 3.2, panicSpeed: 5, parts: DOLPHIN_PARTS,
    particleColor: 0x7d93a8, getDrops: () => [{ itemId: 'raw_fish', count: randomInt(0, 1) }],
  },
};
// 돌고래가 플레이어를 따라오는 거리, 뛰어오르는 속도
const DOLPHIN_FOLLOW_DISTANCE_BLOCKS = 14;
const DOLPHIN_LEAP_SPEED_PER_SEC = 7;
const SWIM_TURN_LOOKAHEAD_BLOCKS = 1;
const LAND_MOB_FLOAT_SPEED_PER_SEC = 1.5;
// 밤에 땅 위에 생기는 적의 비율 (마인크래프트 비슷하게: 좀비가 가장 많다)
const HOSTILE_SPAWN_WEIGHTS = [['zombie', 0.4], ['skeleton', 0.25], ['creeper', 0.2], ['spider', 0.15]];
const ANIMAL_TYPES = ['boar', 'chicken', 'sheep', 'cow'];
// 좀비의 드문 드롭: 당근·감자·철괴 중 하나 (마인크래프트 값: 합쳐서 2.5%)
const ZOMBIE_RARE_DROPS = ['carrot', 'potato', 'iron_ingot'];
function getZombieRareDrop() {
  if (Math.random() >= CONFIG.ZOMBIE_RARE_DROP_CHANCE) {
    return [];
  }
  return [{ itemId: ZOMBIE_RARE_DROPS[Math.floor(Math.random() * ZOMBIE_RARE_DROPS.length)], count: 1 }];
}
const SHEARED_SKIN_COLOR = 0xd8c8b4;
// 자연에서 태어나는 양의 털 색 비율 (마인크래프트 값: 흰색 81.836%, 검정·회색·회백색 5%, 갈색 3%, 분홍 0.164%)
const NATURAL_WOOL_WEIGHTS = [['white', 0.81836], ['black', 0.05], ['gray', 0.05], ['light_gray', 0.05], ['brown', 0.03], ['pink', 0.00164]];
const DYE_COLOR_BY_ID = Object.fromEntries(DYE_COLORS.map((dye) => [dye.id, dye.color]));

function pickNaturalWoolColor() {
  let roll = Math.random();
  for (const [colorId, weight] of NATURAL_WOOL_WEIGHTS) {
    roll -= weight;
    if (roll < 0) {
      return colorId;
    }
  }
  return 'white';
}

/** 양 털 모델 색 (흰색은 살짝 크림색으로 — 원래 양 색과 같게) */
function getSheepCoatColor(info) {
  const colorId = info.woolColor ?? 'white';
  return colorId === 'white' ? 0xf0ece4 : DYE_COLOR_BY_ID[colorId];
}
const BABY_SCALE = 0.5;
const BREED_PARTNER_SEARCH_BLOCKS = 8;
const BREED_TOUCH_BLOCKS = 1.3;
const TEMPT_STOP_BLOCKS = 2;

/** 무게(확률)에 따라 적 종류 하나를 고른다. */
function pickHostileType() {
  let roll = Math.random();
  for (const [typeId, weight] of HOSTILE_SPAWN_WEIGHTS) {
    roll -= weight;
    if (roll <= 0) {
      return typeId;
    }
  }
  return 'zombie';
}

// ===== 3. 몹 관리 =====

export class MobManager {
  /**
   * @param {THREE.Scene} scene
   * @param {import('./world.js').World} world
   * @param {{onMobKilled: Function, onGroan: Function, onBurn: Function}} callbacks
   */
  constructor(scene, world, callbacks) {
    this.scene = scene;
    this.world = world;
    this.callbacks = callbacks;
    this.mobs = [];
    this.zombieRespawnTimers = [];
  }

  get zombies() {
    return this.mobs.filter((mob) => mob.type.isHostile);
  }

  /** 모든 몹을 지운다. */
  reset() {
    for (const mob of [...this.mobs]) {
      this.removeMob(mob);
    }
    this.zombieRespawnTimers = [];
  }

  /** 적대 몹만 지운다. (평화로움으로 바꿨을 때) */
  removeHostiles() {
    for (const mob of this.zombies) {
      this.removeMob(mob);
    }
  }

  /**
   * 플레이어 주변 링 모양 범위에 몹을 놓아 본다.
   * @returns {boolean} 성공 여부
   */
  trySpawn(typeId, playerPosition, minDistance, maxDistance) {
    const angle = Math.random() * Math.PI * 2;
    const distance = THREE.MathUtils.lerp(minDistance, maxDistance, Math.random());
    const spawnX = Math.floor(playerPosition.x + Math.cos(angle) * distance) + 0.5;
    const spawnZ = Math.floor(playerPosition.z + Math.sin(angle) * distance) + 0.5;
    const surfaceHeight = this.world.getSurfaceHeight(spawnX, spawnZ);
    // 땅이 없는 기둥(군도의 허공)에는 생기지 않는다
    if (surfaceHeight === null || surfaceHeight <= 1) {
      return false;
    }
    // 적: 버섯섬에는 생기지 않고, 횃불 등으로 밝은 곳(밝기 8 이상)에도 생기지 않는다
    if (MOB_TYPES[typeId].isHostile) {
      const isMushroomIsland = this.world.getBiome?.(spawnX, spawnZ) === 'mushroom';
      const [, blockLight] = this.world.getLightAt(Math.floor(spawnX), surfaceHeight, Math.floor(spawnZ));
      if (isMushroomIsland || blockLight > CONFIG.HOSTILE_SPAWN_MAX_LIGHT) {
        return false;
      }
    }
    // 좀비 자리가 물속이면 드라운드가 대신 생긴다
    const isUnderwater = this.world.getLiquid(spawnX, surfaceHeight, spawnZ) !== null;
    if (isUnderwater) {
      if (typeId !== 'zombie' || this.world.getLiquid(spawnX, surfaceHeight, spawnZ) !== 'water') {
        return false;
      }
      this.spawnMob('drowned', new THREE.Vector3(spawnX, surfaceHeight, spawnZ));
      return true;
    }
    // 동물은 잔디 위에만 생긴다
    const groundBlock = this.world.getBlock(Math.floor(spawnX), surfaceHeight - 1, Math.floor(spawnZ));
    if (!MOB_TYPES[typeId].isHostile && groundBlock !== BLOCK.GRASS) {
      return false;
    }
    this.spawnMob(typeId, new THREE.Vector3(spawnX, surfaceHeight, spawnZ));
    return true;
  }

  /**
   * 네더에 생기기: 플레이어 둘레에서 발 밑이 단단하고(용암 아님) 2칸이 빈 자리를 위에서부터 찾는다.
   */
  trySpawnInNether(typeId, playerPosition) {
    const angle = Math.random() * Math.PI * 2;
    const distance = THREE.MathUtils.lerp(CONFIG.ZOMBIE_SPAWN_MIN_DISTANCE_BLOCKS, CONFIG.ZOMBIE_SPAWN_MAX_DISTANCE_BLOCKS, Math.random());
    const x = Math.floor(playerPosition.x + Math.cos(angle) * distance);
    const z = Math.floor(playerPosition.z + Math.sin(angle) * distance);
    if (!this.world.isChunkLoaded(x, z)) {
      return false;
    }
    // 플레이어보다 조금 위에서부터 바닥까지 내려가며 찾는다 (네더 동굴 바닥은 높이가 들쭉날쭉하다)
    const top = Math.min(CONFIG.WORLD_HEIGHT_BLOCKS - 3, Math.floor(playerPosition.y) + 16);
    const bottom = 2;
    for (let y = top; y >= bottom; y--) {
      const isFloor = this.world.isSolid(x, y - 1, z) && this.world.getBlock(x, y - 1, z) !== BLOCK.LAVA;
      const isOpen = !this.world.isSolid(x, y, z) && !this.world.isSolid(x, y + 1, z) &&
        this.world.getLiquid(x + 0.5, y + 0.5, z + 0.5) === null;
      if (isFloor && isOpen) {
        this.spawnMob(typeId, new THREE.Vector3(x + 0.5, y, z + 0.5));
        return true;
      }
    }
    return false;
  }

  /**
   * @param {string} typeId
   * @param {THREE.Vector3} position
   * @param {{villageId?: string, home?: {x: number, z: number}, profession?: string}} [villagerInfo] - 주민만
   */
  spawnMob(typeId, position, villagerInfo = {}) {
    const type = MOB_TYPES[typeId];
    if (typeId === 'sheep' && !villagerInfo.woolColor) {
      villagerInfo = { ...villagerInfo, woolColor: pickNaturalWoolColor() };
    }
    const parts = type.createParts ? type.createParts(villagerInfo) : type.parts;
    const { model, materials, limbs } = buildModel(parts);
    // 새끼는 몸이 절반 크기
    const sizeScale = villagerInfo.isBaby ? BABY_SCALE : 1;
    model.scale.setScalar(sizeScale);
    const body = createBody({ width: type.width * sizeScale, height: type.height * sizeScale, stepHeight: CONFIG.STEP_HEIGHT_BLOCKS });
    body.position.copy(position);
    model.position.copy(position);
    model.rotation.y = Math.random() * Math.PI * 2;
    this.scene.add(model);
    this.mobs.push({
      typeId, type, body, model, materials, limbs,
      health: type.maxHealth,
      walkPhase: Math.random() * Math.PI * 2,
      hurtCooldown: 0, hitFlashTimer: 0, stunTimer: 0, attackCooldown: 0,
      panicTimer: 0, panicFrom: null,
      wanderTimer: 0, wanderDirection: null,
      groanTimer: 4 + Math.random() * 6,
      skyCheckTimer: 0, isUnderSky: false, burnTimer: 0,
      isInWater: false, dryTimer: 0, leapTimer: 3 + Math.random() * 5, swimDirection: null,
      fuseTimer: 0, loveTimer: 0, breedCooldown: 0, heartTimer: 0, growTimer: 0, isBaby: false,
      ...villagerInfo,
    });
  }

  removeMob(mob) {
    this.scene.remove(mob.model);
    mob.model.traverse((part) => part.geometry?.dispose());
    for (const material of mob.materials) {
      material.dispose();
    }
    this.mobs.splice(this.mobs.indexOf(mob), 1);
  }

  /**
   * 매 프레임: 등장·정리, AI, 공격, 애니메이션.
   * @param {number} dt
   * @param {import('./player.js').Player} player
   * @param {{difficulty: object, isNight: boolean, isDaylight: boolean}} environment
   */
  update(dt, player, environment) {
    this.updateSpawning(dt, player.position, environment);
    for (const mob of [...this.mobs]) {
      const offsetX = player.position.x - mob.body.position.x;
      const offsetZ = player.position.z - mob.body.position.z;
      const distance = Math.hypot(offsetX, offsetZ);
      // 번식으로 태어난 동물은 멀어져도 사라지지 않는다 (청크가 없으면 멈춰 있다)
      const isTooFar = distance > CONFIG.ZOMBIE_DESPAWN_DISTANCE_BLOCKS && !mob.isPersistent;
      if (isTooFar || mob.body.position.y < CONFIG.FALL_LIMIT_BLOCKS) {
        this.removeMob(mob);
        continue;
      }
      if (!this.world.isChunkLoaded(mob.body.position.x, mob.body.position.z)) {
        continue;
      }
      this.updateTimers(mob, dt);
      mob.isInWater = this.world.getLiquid(mob.body.position.x, mob.body.position.y + mob.type.height * 0.5, mob.body.position.z) === 'water';
      let desired;
      if (mob.type.isRanged) {
        desired = this.getSkeletonVelocity(mob, offsetX, offsetZ, distance, player);
      } else if (mob.type.isHostile) {
        desired = mob.fuseTimer > 0 ? { x: 0, z: 0 } : this.getChaseVelocity(mob, offsetX, offsetZ, distance, player);
      } else if (mob.type.isAquatic) {
        desired = this.getSwimVelocity(mob, dt, player);
      } else if (mob.type.breedFood) {
        desired = this.getAnimalVelocity(mob, dt, player, environment.heldItemId, distance);
        this.updateWoolRegrow(mob, dt);
      } else {
        desired = this.getWanderVelocity(mob, dt);
      }
      this.moveMob(mob, dt, desired);
      if (mob.type.isHostile) {
        if (mob.type.isRanged) {
          this.updateSkeletonShooting(mob, player, distance, environment.difficulty);
        } else if (mob.type.isExplosive) {
          if (this.updateCreeperFuse(mob, player, distance, dt)) {
            continue;
          }
        } else {
          this.updateZombieAttack(mob, player, distance, environment.difficulty);
          if (mob.type.isBoss) {
            this.updateBoss(mob, player, distance, dt, environment.difficulty);
          }
        }
        // 비가 오면 불타지 않는다 (마인크래프트와 같음)
        if (mob.type.burnsInSun) {
          this.updateSunBurn(mob, dt, environment.isDaylight && !environment.isRaining);
        }
      }
      this.updateGrowth(mob);
      this.updateAppearance(mob, dt, distance);
      if (mob.health <= 0) {
        this.killMob(mob);
      }
    }
  }

  /** 좀비(밤에만, 난이도별 수)와 동물(항상) 수를 채운다. 한 프레임에 한 번만 시도한다. */
  updateSpawning(dt, playerPosition, environment) {
    this.zombieRespawnTimers = this.zombieRespawnTimers.map((timer) => timer - dt).filter((timer) => timer > 0);
    // 네더: 재 망령은 어디서나, 불꽃 정령은 요새 근처에서. 동굴 바닥에 생긴다
    if (environment.isInNether) {
      const countOf = (typeId) => this.mobs.filter((mob) => mob.typeId === typeId).length;
      if (environment.difficulty.zombieCount > 0) {
        if (countOf('ash_wraith') < CONFIG.NETHER_WRAITH_COUNT) {
          this.trySpawnInNether('ash_wraith', playerPosition);
        }
        if (environment.isNearFortress && countOf('flame_spirit') < CONFIG.NETHER_SPIRIT_COUNT) {
          this.trySpawnInNether('flame_spirit', playerPosition);
        }
      }
      return;
    }
    // 별무리 군도: 동물·주민은 없고, 별그림자만 낮밤 없이 나온다
    if (environment.isInStarfall) {
      const shadeCount = this.mobs.filter((mob) => mob.typeId === 'starshade').length;
      if (environment.difficulty.zombieCount > 0 && shadeCount < CONFIG.STARFALL_MOB_COUNT) {
        this.trySpawn('starshade', playerPosition, CONFIG.ZOMBIE_SPAWN_MIN_DISTANCE_BLOCKS, CONFIG.ZOMBIE_SPAWN_MAX_DISTANCE_BLOCKS);
      }
      return;
    }
    // 밤이거나, 플레이어가 깜깜한 동굴 속이면 적이 생긴다
    const isDarkAround = environment.isNight || environment.isPlayerUnderground;
    const zombieTarget = isDarkAround ? environment.difficulty.zombieCount : 0;
    const zombieShortage = zombieTarget - this.zombies.length - this.zombieRespawnTimers.length;
    if (zombieShortage > 0) {
      if (environment.isPlayerUnderground) {
        this.trySpawnInCave(playerPosition);
      } else {
        this.trySpawn(pickHostileType(), playerPosition, CONFIG.ZOMBIE_SPAWN_MIN_DISTANCE_BLOCKS, CONFIG.ZOMBIE_SPAWN_MAX_DISTANCE_BLOCKS);
      }
      return;
    }
    if (this.trySpawnVillager(playerPosition)) {
      return;
    }
    const waterMobCount = this.mobs.filter((mob) => mob.type.isAquatic).length;
    if (waterMobCount < CONFIG.WATER_MOB_COUNT && this.trySpawnAquatic(playerPosition)) {
      return;
    }
    const animalCount = this.mobs.filter((mob) => !mob.type.isHostile && !mob.type.isVillager && !mob.type.isAquatic).length;
    if (animalCount < CONFIG.ANIMAL_COUNT) {
      const typeId = ANIMAL_TYPES[Math.floor(Math.random() * ANIMAL_TYPES.length)];
      this.trySpawn(typeId, playerPosition, CONFIG.ANIMAL_SPAWN_MIN_DISTANCE_BLOCKS, CONFIG.ANIMAL_SPAWN_MAX_DISTANCE_BLOCKS);
    }
  }

  /**
   * 동굴 속 어두운 빈칸(아래는 땅, 위로 2칸 빔, 밝기 7 이하)에 적을 놓아 본다.
   * @returns {boolean} 성공 여부
   */
  trySpawnInCave(playerPosition) {
    for (let attempt = 0; attempt < CONFIG.CAVE_SPAWN_TRIES; attempt++) {
      const angle = Math.random() * Math.PI * 2;
      const distance = THREE.MathUtils.lerp(10, 24, Math.random());
      const x = Math.floor(playerPosition.x + Math.cos(angle) * distance);
      const z = Math.floor(playerPosition.z + Math.sin(angle) * distance);
      const y = Math.floor(playerPosition.y) + Math.floor(Math.random() * 13) - 6;
      const isStandable = this.world.isSolid(x, y - 1, z) && this.world.getBlock(x, y, z) === BLOCK.AIR && this.world.getBlock(x, y + 1, z) === BLOCK.AIR;
      if (!isStandable) {
        continue;
      }
      const [skyLight, blockLight] = this.world.getLightAt(x, y, z);
      if (Math.max(skyLight, blockLight) > CONFIG.HOSTILE_SPAWN_MAX_LIGHT) {
        continue;
      }
      this.spawnMob(pickHostileType(), new THREE.Vector3(x + 0.5, y, z + 0.5));
      return true;
    }
    return false;
  }

  /** 가까운 마을에 주민이 모자라면 광장에 한 명 등장시킨다. (집 1채 = 주민 1명, 농부·대장장이 번갈아) */
  trySpawnVillager(playerPosition) {
    const villages = this.world.villagePlanner.getVillagesNear(playerPosition.x, playerPosition.z, VILLAGER_SPAWN_DISTANCE_BLOCKS);
    for (const village of villages) {
      const residentCount = this.mobs.filter((mob) => mob.villageId === village.id).length;
      if (residentCount >= village.villagerCount) {
        continue;
      }
      const spawnX = village.centerX + (Math.random() * 6 - 3);
      const spawnZ = village.centerZ + (Math.random() * 6 - 3);
      const surfaceHeight = this.world.getSurfaceHeight(spawnX, spawnZ);
      if (surfaceHeight === null) {
        continue;
      }
      this.spawnMob('villager', new THREE.Vector3(spawnX, surfaceHeight, spawnZ), {
        villageId: village.id,
        home: { x: village.centerX, z: village.centerZ },
        profession: PROFESSION_ORDER[residentCount % PROFESSION_ORDER.length],
      });
      return true;
    }
    return false;
  }

  /**
   * 바다 생물을 물속에 놓아 본다. 물이 2칸 이상 깊은 곳만, 깊은 바다일수록 오징어·돌고래가 나온다.
   * @returns {boolean} 성공 여부
   */
  trySpawnAquatic(playerPosition) {
    const angle = Math.random() * Math.PI * 2;
    const distance = THREE.MathUtils.lerp(CONFIG.WATER_MOB_SPAWN_MIN_DISTANCE_BLOCKS, CONFIG.WATER_MOB_SPAWN_MAX_DISTANCE_BLOCKS, Math.random());
    const spawnX = Math.floor(playerPosition.x + Math.cos(angle) * distance) + 0.5;
    const spawnZ = Math.floor(playerPosition.z + Math.sin(angle) * distance) + 0.5;
    const floorY = this.world.getSurfaceHeight(spawnX, spawnZ);
    if (floorY === null) {
      return false;
    }
    let depth = 0;
    while (this.world.getLiquid(spawnX, floorY + depth, spawnZ) === 'water') {
      depth++;
    }
    if (depth < 2) {
      return false;
    }
    const roll = Math.random();
    let typeId = 'fish';
    if (depth >= 4 && roll < 0.25) {
      typeId = 'squid';
    } else if (depth >= 4 && roll < 0.4) {
      typeId = 'dolphin';
    }
    const spawnY = floorY + Math.random() * (depth - MOB_TYPES[typeId].height - 0.2);
    this.spawnMob(typeId, new THREE.Vector3(spawnX, Math.max(floorY, spawnY), spawnZ), { variant: Math.floor(Math.random() * FISH_VARIANTS.length) });
    return true;
  }

  updateTimers(mob, dt) {
    mob.hurtCooldown = Math.max(0, mob.hurtCooldown - dt);
    mob.hitFlashTimer = Math.max(0, mob.hitFlashTimer - dt);
    mob.stunTimer = Math.max(0, mob.stunTimer - dt);
    mob.attackCooldown = Math.max(0, mob.attackCooldown - dt);
    mob.panicTimer = Math.max(0, mob.panicTimer - dt);
    mob.loveTimer = Math.max(0, mob.loveTimer - dt);
    mob.breedCooldown = Math.max(0, mob.breedCooldown - dt);
    mob.growTimer = Math.max(0, mob.growTimer - dt);
  }

  // ----- 새 적: 스켈레톤·크리퍼 -----

  /** 스켈레톤: 너무 멀면 다가오고, 너무 가까우면 물러나고, 알맞은 거리면 옆으로 돈다. */
  getSkeletonVelocity(mob, offsetX, offsetZ, distance, player) {
    if (player.isCreative || distance === 0) {
      return { x: 0, z: 0 };
    }
    const keep = CONFIG.SKELETON_KEEP_DISTANCE_BLOCKS;
    const towardX = offsetX / distance;
    const towardZ = offsetZ / distance;
    const speed = mob.type.walkSpeed;
    let velocity;
    if (distance > keep + 2) {
      velocity = { x: towardX * speed, z: towardZ * speed };
    } else if (distance < keep - 2) {
      velocity = { x: -towardX * speed, z: -towardZ * speed };
    } else {
      // 옆으로 돌기 (가끔 방향을 바꾼다)
      mob.wanderTimer -= 1 / 60;
      if (mob.wanderTimer <= 0) {
        mob.wanderTimer = 2 + Math.random() * 2;
        mob.strafeSide = Math.random() < 0.5 ? -1 : 1;
      }
      const side = mob.strafeSide ?? 1;
      velocity = { x: -towardZ * side * speed * 0.5, z: towardX * side * speed * 0.5 };
    }
    return velocity;
  }

  /** 스켈레톤: 보이는 거리 안이면 2초마다 플레이어를 향해 화살을 쏜다. */
  updateSkeletonShooting(mob, player, distance, difficulty) {
    // 걸으면서도 플레이어 쪽을 바라본다
    mob.model.rotation.y = Math.atan2(player.position.x - mob.body.position.x, player.position.z - mob.body.position.z);
    if (player.isCreative || difficulty.arrowDamage <= 0 || distance > CONFIG.SKELETON_SHOOT_RANGE_BLOCKS || mob.attackCooldown > 0) {
      return;
    }
    const from = mob.body.position.clone();
    from.y += mob.type.height * 0.8;
    const target = player.position.clone();
    target.y += CONFIG.PLAYER_HEIGHT_BLOCKS * 0.6;
    // 벽 너머로는 쏘지 않는다
    const direction = target.clone().sub(from);
    const lineLength = direction.length();
    const wallHit = this.world.raycast(from, direction.normalize(), lineLength);
    if (wallHit) {
      return;
    }
    mob.attackCooldown = CONFIG.SKELETON_SHOOT_INTERVAL_SEC * (0.8 + Math.random() * 0.4);
    this.callbacks.onShootArrow?.(from, target, difficulty.arrowDamage, mob.type.projectile);
  }

  /**
   * 크리퍼: 3칸 안으로 다가오면 쉬익 소리와 함께 불이 붙고, 1.5초 뒤 터진다. 7칸 넘게 멀어지면 꺼진다.
   * @returns {boolean} 이번에 터졌는지 (터지면 몹은 사라진다)
   */
  updateCreeperFuse(mob, player, distance, dt) {
    const isNear = distance < CONFIG.CREEPER_FUSE_START_BLOCKS && Math.abs(player.position.y - mob.body.position.y) < 3;
    if (player.isCreative || player.isDead) {
      mob.fuseTimer = 0;
      return false;
    }
    if (mob.fuseTimer === 0 && isNear) {
      this.callbacks.onFuse?.(mob.body.position);
    }
    if (mob.fuseTimer > 0 || isNear) {
      mob.fuseTimer = distance > CONFIG.CREEPER_FUSE_CANCEL_BLOCKS ? 0 : mob.fuseTimer + dt;
    }
    if (mob.fuseTimer < CONFIG.CREEPER_FUSE_SEC) {
      return false;
    }
    const center = mob.body.position.clone();
    center.y += mob.type.height / 2;
    this.removeMob(mob);
    this.zombieRespawnTimers.push(CONFIG.ZOMBIE_RESPAWN_DELAY_SEC);
    this.callbacks.onExplode?.(center, CONFIG.CREEPER_EXPLOSION_POWER);
    return true;
  }

  // ----- 보스: 수정 골렘 -----

  /**
   * 땅 내려찍기(7초마다, 7칸 안의 플레이어를 띄우고 피해)와 체력 절반일 때 부하 부르기.
   */
  updateBoss(mob, player, distance, dt, difficulty) {
    mob.slamTimer = (mob.slamTimer ?? CONFIG.BOSS_SLAM_INTERVAL_SEC) - dt;
    if (mob.slamTimer <= 0) {
      mob.slamTimer = CONFIG.BOSS_SLAM_INTERVAL_SEC;
      if (distance < CONFIG.BOSS_SLAM_RADIUS_BLOCKS) {
        this.callbacks.onBossSlam?.(mob.body.position);
        if (difficulty.zombieDamage > 0 && !player.isCreative && player.body.isOnGround) {
          player.takeDamage(difficulty.zombieDamage * 2, mob.body.position);
          player.body.velocity.y = CONFIG.JUMP_SPEED_PER_SEC * 1.4;
        }
      }
    }
    if (!mob.hasSummoned && mob.health <= mob.type.maxHealth / 2) {
      mob.hasSummoned = true;
      for (let index = 0; index < 3; index++) {
        const angle = (index / 3) * Math.PI * 2;
        const position = mob.body.position.clone().add(new THREE.Vector3(Math.cos(angle) * 3, 0.5, Math.sin(angle) * 3));
        this.spawnMob('starshade', position, { isPersistent: true });
      }
      this.callbacks.onBossRoar?.(mob.body.position);
    }
  }

  /** 지금 살아 있는 보스 (없으면 null) */
  getBoss() {
    return this.mobs.find((mob) => mob.type.isBoss) ?? null;
  }

  // ----- 동물 번식 -----

  /**
   * 동물에게 먹이를 준다.
   * @returns {'love'|'grow'|null} 'love': 짝 찾기 시작, 'grow': 새끼가 빨리 자람, null: 먹지 않음
   */
  feedAnimal(mob, itemId) {
    if (mob.type.breedFood !== itemId) {
      return null;
    }
    if (mob.isBaby) {
      // 새끼에게 먹이를 주면 남은 성장 시간이 10% 줄어든다 (마인크래프트와 같음)
      mob.growTimer *= 0.9;
      return 'grow';
    }
    if (mob.loveTimer > 0 || mob.breedCooldown > 0) {
      return null;
    }
    mob.loveTimer = CONFIG.BREED_LOVE_SEC;
    return 'love';
  }

  // ----- 양: 염색·털 깎기 -----

  /**
   * 양을 염료로 물들인다.
   * @returns {boolean} 색이 바뀌었는지 (이미 같은 색이면 false — 염료를 쓰지 않는다)
   */
  dyeSheep(mob, colorId) {
    if (mob.typeId !== 'sheep' || mob.woolColor === colorId) {
      return false;
    }
    mob.woolColor = colorId;
    this.paintSheepCoat(mob);
    return true;
  }

  /**
   * 가위로 털을 깎는다. 1~3개의 양털이 나오고, 한동안 뒤에 털이 다시 자란다.
   * @returns {{itemId: string, count: number}|null} 나온 양털 (깎을 수 없으면 null)
   */
  shearSheep(mob) {
    if (mob.typeId !== 'sheep' || mob.isSheared || mob.isBaby) {
      return null;
    }
    mob.isSheared = true;
    mob.woolRegrowTimer = CONFIG.SHEEP_REGROW_MIN_SEC + Math.random() * (CONFIG.SHEEP_REGROW_MAX_SEC - CONFIG.SHEEP_REGROW_MIN_SEC);
    this.paintSheepCoat(mob);
    return { itemId: getWoolName(mob.woolColor), count: randomInt(1, 3) };
  }

  /** 털 부위의 색과 굵기를 지금 상태(색·깎임)에 맞춘다. */
  paintSheepCoat(mob) {
    let partIndex = 0;
    for (const part of createSheepParts(getSheepCoatColor(mob))) {
      if (part.woolPart) {
        mob.materials[partIndex].color.setHex(mob.isSheared ? SHEARED_SKIN_COLOR : part.color);
      }
      partIndex++;
    }
    // 깎인 몸은 조금 가늘어 보이게 (첫 부위 = 몸통)
    const bodyMesh = mob.model.children[0];
    bodyMesh.scale.set(mob.isSheared ? 0.8 : 1, mob.isSheared ? 0.85 : 1, mob.isSheared ? 0.92 : 1);
  }

  /** 깎인 털이 다시 자란다 (마인크래프트는 풀을 뜯어 먹으면 자란다 → 이 게임은 시간으로 단순하게) */
  updateWoolRegrow(mob, dt) {
    if (!mob.isSheared) {
      return;
    }
    mob.woolRegrowTimer -= dt;
    if (mob.woolRegrowTimer <= 0) {
      mob.isSheared = false;
      this.paintSheepCoat(mob);
    }
  }

  /** 동물: 짝 찾기 → 먹이 따라오기 → 돌아다니기 순서로 움직임을 정한다. */
  getAnimalVelocity(mob, dt, player, heldItemId, distance) {
    if (mob.panicTimer > 0) {
      return this.getWanderVelocity(mob, dt);
    }
    if (mob.loveTimer > 0) {
      mob.heartTimer -= dt;
      if (mob.heartTimer <= 0) {
        mob.heartTimer = 0.8;
        this.callbacks.onLove?.(mob.body.position, mob.type.height);
      }
      const partner = this.findBreedPartner(mob);
      if (partner) {
        return this.moveTowardPartner(mob, partner);
      }
    }
    // 좋아하는 먹이를 들고 있으면 따라온다
    if (heldItemId === mob.type.breedFood && distance < CONFIG.TEMPT_DISTANCE_BLOCKS && !player.isDead) {
      if (distance < TEMPT_STOP_BLOCKS) {
        return { x: 0, z: 0 };
      }
      const offsetX = player.position.x - mob.body.position.x;
      const offsetZ = player.position.z - mob.body.position.z;
      return { x: (offsetX / distance) * mob.type.walkSpeed, z: (offsetZ / distance) * mob.type.walkSpeed };
    }
    return this.getWanderVelocity(mob, dt);
  }

  /** 근처(8칸)에 같은 종류로 짝을 찾는 어른 동물 */
  findBreedPartner(mob) {
    return this.mobs.find((other) => other !== mob && other.typeId === mob.typeId && other.loveTimer > 0 && !other.isBaby &&
      other.body.position.distanceTo(mob.body.position) < BREED_PARTNER_SEARCH_BLOCKS) ?? null;
  }

  /** 짝에게 다가가고, 닿으면 새끼를 낳는다. */
  moveTowardPartner(mob, partner) {
    const offset = partner.body.position.clone().sub(mob.body.position);
    const gap = Math.hypot(offset.x, offset.z);
    if (gap < BREED_TOUCH_BLOCKS) {
      const center = mob.body.position.clone().add(partner.body.position).multiplyScalar(0.5);
      for (const parent of [mob, partner]) {
        parent.loveTimer = 0;
        parent.breedCooldown = CONFIG.BREED_COOLDOWN_SEC;
        parent.isPersistent = true;
      }
      // 새끼 양은 엄마·아빠 중 한쪽 털 색을 닮는다
      const woolColor = mob.typeId === 'sheep' ? (Math.random() < 0.5 ? mob : partner).woolColor : undefined;
      this.spawnMob(mob.typeId, center, { isBaby: true, growTimer: CONFIG.BABY_GROW_SEC, isPersistent: true, woolColor });
      this.callbacks.onBred?.(center, mob.type);
      return { x: 0, z: 0 };
    }
    return { x: (offset.x / gap) * mob.type.walkSpeed, z: (offset.z / gap) * mob.type.walkSpeed };
  }

  /** 새끼가 다 자라면 어른 크기로 */
  updateGrowth(mob) {
    if (!mob.isBaby || mob.growTimer > 0) {
      return;
    }
    mob.isBaby = false;
    mob.model.scale.setScalar(1);
    mob.body.halfWidth = mob.type.width / 2;
    mob.body.height = mob.type.height;
  }

  /** 좀비: 플레이어를 향해 걷는다. 드라운드는 물속에서 위아래로도 헤엄쳐 쫓는다. 크리에이티브 플레이어는 쫓지 않는다. */
  getChaseVelocity(mob, offsetX, offsetZ, distance, player) {
    const isClose = distance < CONFIG.ZOMBIE_HIT_DISTANCE_BLOCKS * 0.8;
    if (player.isCreative || isClose || distance === 0) {
      return { x: 0, z: 0, y: 0 };
    }
    if (mob.type.canSwim && mob.isInWater) {
      const offsetY = player.position.y - mob.body.position.y;
      const length = Math.hypot(offsetX, offsetY, offsetZ);
      const speed = mob.type.swimSpeed;
      return { x: (offsetX / length) * speed, y: (offsetY / length) * speed, z: (offsetZ / length) * speed };
    }
    return {
      x: (offsetX / distance) * mob.type.walkSpeed,
      z: (offsetZ / distance) * mob.type.walkSpeed,
    };
  }

  /**
   * 바다 생물: 물속을 3D로 돌아다닌다.
   *   - 물 밖: 퍼덕이며 1초마다 1 피해
   *   - 맞으면: 공격한 쪽 반대로 빠르게 도망
   *   - 돌고래: 물속 플레이어를 따라오고, 수면 근처에서 가끔 뛰어오른다
   *   - 그 외: 방향을 바꿔 가며 헤엄치되, 앞이 물이 아니면 돌아선다
   */
  getSwimVelocity(mob, dt, player) {
    const { body, type } = mob;
    if (!mob.isInWater) {
      if (body.isOnGround) {
        mob.dryTimer += dt;
        if (mob.dryTimer >= CONFIG.DRY_DAMAGE_INTERVAL_SEC) {
          mob.dryTimer = 0;
          mob.health -= 1;
          mob.hitFlashTimer = HIT_FLASH_SEC;
          body.velocity.y = 3 + Math.random() * 2;
        }
      }
      return { x: 0, z: 0 };
    }
    mob.dryTimer = 0;
    const position = body.position;
    if (mob.panicTimer > 0 && mob.panicFrom) {
      const awayX = position.x - mob.panicFrom.x;
      const awayZ = position.z - mob.panicFrom.z;
      const length = Math.hypot(awayX, awayZ) || 1;
      return { x: (awayX / length) * type.panicSpeed, y: -0.5, z: (awayZ / length) * type.panicSpeed };
    }
    const isAtSurface = this.world.getLiquid(position.x, position.y + type.height + 0.3, position.z) !== 'water';
    if (type.isPlayful) {
      mob.leapTimer -= dt;
      if (mob.leapTimer <= 0 && isAtSurface) {
        mob.leapTimer = 4 + Math.random() * 6;
        body.velocity.y = DOLPHIN_LEAP_SPEED_PER_SEC;
        this.callbacks.onSplash?.(position);
        return { x: Math.sin(mob.model.rotation.y) * type.swimSpeed * 1.5, z: Math.cos(mob.model.rotation.y) * type.swimSpeed * 1.5 };
      }
      const toPlayer = new THREE.Vector3().subVectors(player.position, position);
      toPlayer.y += 1;
      const playerDistance = toPlayer.length();
      if (player.liquid === 'water' && playerDistance < DOLPHIN_FOLLOW_DISTANCE_BLOCKS && playerDistance > 2.5) {
        toPlayer.multiplyScalar(type.swimSpeed / playerDistance);
        return { x: toPlayer.x, y: toPlayer.y, z: toPlayer.z };
      }
    }
    mob.wanderTimer -= dt;
    // 앞이 물이 아니면(벽·물 밖) 새 방향을 고른다
    const direction = mob.swimDirection;
    const isBlockedAhead = direction && this.world.getLiquid(
      position.x + direction.x * SWIM_TURN_LOOKAHEAD_BLOCKS,
      position.y + type.height * 0.5 + direction.y * SWIM_TURN_LOOKAHEAD_BLOCKS,
      position.z + direction.z * SWIM_TURN_LOOKAHEAD_BLOCKS,
    ) !== 'water';
    if (mob.wanderTimer <= 0 || !direction || isBlockedAhead) {
      const angle = isBlockedAhead ? Math.atan2(-direction.x, -direction.z) + (Math.random() - 0.5) * 2 : Math.random() * Math.PI * 2;
      mob.swimDirection = { x: Math.sin(angle), y: (Math.random() - 0.5) * 0.8, z: Math.cos(angle) };
      mob.wanderTimer = 1.5 + Math.random() * 3;
    }
    const swim = mob.swimDirection;
    // 수면 위로 나가지 않도록 위로 향하면 아래로 돌린다
    if (isAtSurface && swim.y > 0) {
      swim.y = -0.3;
    }
    return { x: swim.x * type.swimSpeed, y: swim.y * type.swimSpeed, z: swim.z * type.swimSpeed };
  }

  /** 동물: 맞았으면 도망치고, 아니면 가끔 아무 방향으로 걷다 멈춘다. */
  getWanderVelocity(mob, dt) {
    if (mob.panicTimer > 0 && mob.panicFrom) {
      const awayX = mob.body.position.x - mob.panicFrom.x;
      const awayZ = mob.body.position.z - mob.panicFrom.z;
      const length = Math.hypot(awayX, awayZ) || 1;
      return { x: (awayX / length) * mob.type.panicSpeed, z: (awayZ / length) * mob.type.panicSpeed };
    }
    // 주민은 마을에서 너무 멀어지면 광장 쪽으로 돌아간다
    if (mob.home) {
      const homeX = mob.home.x - mob.body.position.x;
      const homeZ = mob.home.z - mob.body.position.z;
      const homeDistance = Math.hypot(homeX, homeZ);
      if (homeDistance > VILLAGER_HOME_RADIUS_BLOCKS) {
        return { x: (homeX / homeDistance) * mob.type.walkSpeed, z: (homeZ / homeDistance) * mob.type.walkSpeed };
      }
    }
    mob.wanderTimer -= dt;
    if (mob.wanderTimer <= 0) {
      // 60% 확률로 1~3초 걷고, 아니면 2~6초 쉰다
      const isWalking = Math.random() < 0.6;
      const angle = Math.random() * Math.PI * 2;
      mob.wanderDirection = isWalking ? { x: Math.cos(angle), z: Math.sin(angle) } : null;
      mob.wanderTimer = isWalking ? 1 + Math.random() * 2 : 2 + Math.random() * 4;
    }
    if (!mob.wanderDirection) {
      return { x: 0, z: 0 };
    }
    return { x: mob.wanderDirection.x * mob.type.walkSpeed, z: mob.wanderDirection.z * mob.type.walkSpeed };
  }

  /**
   * 원하는 속도로 움직이고, 움직이는 방향을 바라본다.
   *   - 헤엄치는 몹(바다 생물·드라운드)이 물속이면: 중력 없이 위아래 속도도 따라간다
   *   - 물에 빠진 땅 몹: 수면으로 떠오르고, 벽에 막히면 기어오른다
   *   - 그 외: 중력, 막히면 점프
   */
  moveMob(mob, dt, desired) {
    const { body, type } = mob;
    const isSwimmer = type.isAquatic || type.canSwim;
    if (mob.stunTimer === 0) {
      const accel = type.isAquatic && !mob.isInWater ? 2 : CONFIG.GROUND_ACCEL_PER_SEC;
      approachHorizontalVelocity(body.velocity, desired.x, desired.z, accel, dt);
      if (Math.hypot(desired.x, desired.z) > 0.1) {
        mob.model.rotation.y = Math.atan2(desired.x, desired.z);
      }
    }
    if (isSwimmer && mob.isInWater) {
      const blend = 1 - Math.exp(-4 * dt);
      body.velocity.y += ((desired.y ?? 0) - body.velocity.y) * blend;
      if (type.canSwim && body.hasHitWall) {
        body.velocity.y = Math.max(body.velocity.y, CONFIG.JUMP_SPEED_PER_SEC * 0.6);
      }
    } else if (mob.isInWater) {
      body.velocity.y = Math.min(body.velocity.y + 10 * dt, LAND_MOB_FLOAT_SPEED_PER_SEC);
      if (body.hasHitWall) {
        body.velocity.y = CONFIG.JUMP_SPEED_PER_SEC * 0.7;
      }
    } else {
      if (type.canClimb && body.hasHitWall) {
        // 거미: 벽에 막히면 벽을 타고 올라간다
        body.velocity.y = CONFIG.SPIDER_CLIMB_SPEED_PER_SEC;
      } else {
        if (body.hasHitWall && body.isOnGround && !type.isAquatic) {
          body.velocity.y = CONFIG.JUMP_SPEED_PER_SEC;
        }
        body.velocity.y = Math.max(body.velocity.y - CONFIG.GRAVITY_PER_SEC2 * dt, -CONFIG.MAX_FALL_SPEED_PER_SEC);
      }
    }
    moveBody(body, this.world, dt);
    mob.model.position.copy(body.position);
    // 바다 생물은 오르내리는 방향으로 몸을 살짝 기울인다
    if (type.isAquatic) {
      const horizontalSpeed = Math.hypot(body.velocity.x, body.velocity.z);
      const targetPitch = -Math.atan2(body.velocity.y, horizontalSpeed + 0.5) * 0.6;
      mob.model.rotation.x = THREE.MathUtils.lerp(mob.model.rotation.x, targetPitch, 1 - Math.exp(-6 * dt));
    }
    // 용암에 빠진 몹은 0.5초마다 4 피해
    if (this.world.getLiquid(body.position.x, body.position.y + 0.2, body.position.z) === 'lava' && mob.hurtCooldown === 0) {
      mob.health -= CONFIG.LAVA_DAMAGE;
      mob.hurtCooldown = HURT_COOLDOWN_SEC;
      mob.hitFlashTimer = HIT_FLASH_SEC;
      this.callbacks.onBurn(body.position, type.height);
    }
  }

  /** 좀비가 닿으면 1초 간격으로 공격한다. */
  updateZombieAttack(mob, player, distance, difficulty) {
    const heightGap = Math.abs(player.position.y - mob.body.position.y);
    // 몸이 넓은 거미는 조금 더 멀리서 닿는다
    const reach = CONFIG.ZOMBIE_HIT_DISTANCE_BLOCKS + (mob.type.width - 0.6) / 2;
    const isTouching = distance < reach && heightGap < 1.5;
    if (isTouching && mob.attackCooldown === 0 && difficulty.zombieDamage > 0) {
      mob.attackCooldown = CONFIG.ZOMBIE_ATTACK_COOLDOWN_SEC;
      // 거미는 좀비보다 약하다 (마인크래프트: 보통 2, 어려움 3)
      const damage = (mob.type.canClimb ? Math.max(2, difficulty.zombieDamage - 1) : difficulty.zombieDamage) * (mob.type.damageMultiplier ?? 1);
      player.takeDamage(damage, mob.body.position);
    }
  }

  /** 낮에 머리 위로 하늘이 보이면 1초에 1씩 불탄다. (하늘 확인은 0.5초마다) */
  updateSunBurn(mob, dt, isDaylight) {
    mob.skyCheckTimer -= dt;
    if (mob.skyCheckTimer <= 0) {
      mob.skyCheckTimer = SKY_CHECK_INTERVAL_SEC;
      const { x, y, z } = mob.body.position;
      const headY = Math.floor(y + mob.type.height);
      mob.isUnderSky = true;
      for (let checkY = headY; checkY < CONFIG.WORLD_HEIGHT_BLOCKS; checkY++) {
        if (this.world.isSolid(Math.floor(x), checkY, Math.floor(z))) {
          mob.isUnderSky = false;
          break;
        }
      }
    }
    // 물속에서는 불이 붙지 않는다
    if (!isDaylight || !mob.isUnderSky || mob.isInWater) {
      mob.burnTimer = 0;
      return;
    }
    mob.burnTimer += dt;
    if (mob.burnTimer >= 1) {
      mob.burnTimer -= 1;
      mob.health -= CONFIG.ZOMBIE_BURN_DAMAGE_PER_SEC;
      mob.hitFlashTimer = HIT_FLASH_SEC;
    }
    this.callbacks.onBurn(mob.body.position, mob.type.height);
  }

  /** 걷기 애니메이션, 피격 번쩍임, 좀비 울음소리 */
  updateAppearance(mob, dt, distance) {
    if (mob.type.isAquatic) {
      this.updateSwimAnimation(mob, dt);
    }
    const speed = Math.hypot(mob.body.velocity.x, mob.body.velocity.z);
    mob.walkPhase += dt * speed * 5;
    const swing = Math.sin(mob.walkPhase) * Math.min(1, speed) * 0.6;
    const { leftLeg, rightLeg, leftArm, rightArm } = mob.limbs;
    if (leftLeg) {
      leftLeg.rotation.x = leftLeg.userData.restRotationX + swing;
      rightLeg.rotation.x = rightLeg.userData.restRotationX - swing;
    }
    if (leftArm) {
      // 네발짐승은 앞다리가 뒷다리와 반대로, 좀비는 팔을 살짝만 흔든다
      const armSwing = mob.type.isHostile ? swing * 0.3 : -swing;
      leftArm.rotation.x = leftArm.userData.restRotationX + armSwing;
      rightArm.rotation.x = rightArm.userData.restRotationX - armSwing;
    }
    const flashStrength = mob.hitFlashTimer > 0 ? 0.7 : 0;
    // 크리퍼는 터지기 직전 하얗게 깜빡이며 부푼다
    const fuseRatio = mob.fuseTimer / CONFIG.CREEPER_FUSE_SEC;
    const fuseFlash = mob.fuseTimer > 0 && Math.sin(mob.fuseTimer * 18) > 0 ? 0.6 : 0;
    for (const material of mob.materials) {
      material.emissive?.setRGB(Math.max(flashStrength, fuseFlash), fuseFlash, fuseFlash);
    }
    if (mob.type.isExplosive) {
      mob.model.scale.setScalar(1 + fuseRatio * 0.18);
    }
    if (mob.type.isHostile) {
      mob.groanTimer -= dt;
      if (mob.groanTimer <= 0) {
        mob.groanTimer = 4 + Math.random() * 6;
        if (distance < GROAN_HEARING_DISTANCE_BLOCKS) {
          this.callbacks.onGroan(mob.typeId);
        }
      }
    }
  }

  /** 꼬리 흔들기(물고기 좌우·돌고래 위아래)와 오징어 다리 오므렸다 펴기 */
  updateSwimAnimation(mob, dt) {
    const speed = mob.body.velocity.length();
    // 물 밖에서 퍼덕일 때는 빠르게 흔든다
    const beatPerSec = mob.isInWater ? 4 + speed * 3 : 14;
    mob.walkPhase += dt * beatPerSec;
    const tail = mob.limbs.tail;
    if (tail) {
      tail.rotation[tail.userData.axis] = Math.sin(mob.walkPhase) * 0.5;
    }
    const spread = 0.25 + Math.sin(mob.walkPhase * 0.5) * 0.25;
    for (const [name, joint] of Object.entries(mob.limbs)) {
      if (name.startsWith('tentacle')) {
        const angle = joint.userData.tentacleAngle;
        joint.rotation.x = -Math.cos(angle) * spread;
        joint.rotation.z = Math.sin(angle) * spread;
      }
    }
  }

  /**
   * 시선에 맞는 가장 가까운 몹
   * @param {THREE.Ray} ray
   * @param {number} maxDistance
   * @returns {{mob: object, distance: number} | null}
   */
  findHitByRay(ray, maxDistance) {
    const box = new THREE.Box3();
    const hitPoint = new THREE.Vector3();
    let nearest = null;
    for (const mob of this.mobs) {
      const { position } = mob.body;
      const halfWidth = mob.body.halfWidth;
      box.min.set(position.x - halfWidth, position.y, position.z - halfWidth);
      box.max.set(position.x + halfWidth, position.y + mob.body.height, position.z + halfWidth);
      if (!ray.intersectBox(box, hitPoint)) {
        continue;
      }
      const distance = ray.origin.distanceTo(hitPoint);
      if (distance <= maxDistance && (!nearest || distance < nearest.distance)) {
        nearest = { mob, distance };
      }
    }
    return nearest;
  }

  /**
   * 몹을 때린다.
   * @returns {boolean} 피해가 들어갔는지 (맞은 직후 0.5초 무적이면 false)
   */
  damageMob(mob, attackerPosition, damage) {
    if (mob.hurtCooldown > 0) {
      return false;
    }
    mob.health -= damage;
    mob.hurtCooldown = HURT_COOLDOWN_SEC;
    mob.hitFlashTimer = HIT_FLASH_SEC;
    mob.stunTimer = STUN_SEC;
    mob.panicTimer = CONFIG.ANIMAL_PANIC_SEC;
    mob.panicFrom = attackerPosition.clone();
    const pushX = mob.body.position.x - attackerPosition.x;
    const pushZ = mob.body.position.z - attackerPosition.z;
    const pushLength = Math.hypot(pushX, pushZ) || 1;
    // 보스는 거의 밀려나지 않는다
    const knockback = CONFIG.KNOCKBACK_SPEED_PER_SEC * (mob.type.knockbackScale ?? 1);
    mob.body.velocity.set(
      (pushX / pushLength) * knockback,
      CONFIG.JUMP_SPEED_PER_SEC * 0.45 * (mob.type.knockbackScale ?? 1),
      (pushZ / pushLength) * knockback,
    );
    if (mob.health <= 0) {
      this.killMob(mob);
    }
    return true;
  }

  /** 쓰러진 몹: 지우고, 드롭은 main.js 가 떨어뜨린다. */
  killMob(mob) {
    if (!this.mobs.includes(mob)) {
      return;
    }
    const center = mob.body.position.clone();
    center.y += mob.type.height / 2;
    this.removeMob(mob);
    if (mob.type.isHostile) {
      this.zombieRespawnTimers.push(CONFIG.ZOMBIE_RESPAWN_DELAY_SEC);
    }
    // 새끼는 아무것도 떨어뜨리지 않는다
    const drops = mob.isBaby ? [] : mob.type.getDrops(mob).filter((drop) => drop.count > 0);
    this.callbacks.onMobKilled(mob.type, center, drops, mob);
  }

  isAnyMobOverlappingCell(x, y, z) {
    return this.mobs.some((mob) => isBodyOverlappingCell(mob.body, x, y, z));
  }
}
