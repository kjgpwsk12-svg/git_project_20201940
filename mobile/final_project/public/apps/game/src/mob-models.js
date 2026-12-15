/**
 * mob-models.js
 * 역할: 생활 업데이트에서 더한 몹(스켈레톤·크리퍼·거미·양)의 블록 몸 모델 부위 목록.
 * 사용처: mobs.js (buildModel 에 넘긴다)
 * 의존: 없음
 *
 * part 형식은 mobs.js 의 buildModel 과 같다.
 *   { size: [w,h,d], position: [x,y,z], color, swing?: 'leftLeg'|'rightLeg'|'leftArm'|'rightArm'|이름, rotationX?, isGlowing? }
 * 모델은 마인크래프트 몹을 참고한 이 게임만의 디자인이다. (+z 가 앞)
 */

const BONE = 0xd8d4c8;
const BONE_DARK = 0xa8a498;

/** 스켈레톤: 가는 뼈 몸, 활을 앞으로 든 팔 */
export const SKELETON_PARTS = [
  { size: [0.4, 0.7, 0.2], position: [0, 1.05, 0], color: BONE_DARK },                       // 갈비뼈 몸통
  { size: [0.44, 0.08, 0.22], position: [0, 1.2, 0.01], color: BONE },
  { size: [0.44, 0.08, 0.22], position: [0, 1.0, 0.01], color: BONE },
  { size: [0.48, 0.48, 0.48], position: [0, 1.64, 0], color: BONE },                         // 머리
  { size: [0.12, 0.1, 0.02], position: [-0.11, 1.66, 0.245], color: 0x1a1a1a },              // 눈구멍
  { size: [0.12, 0.1, 0.02], position: [0.11, 1.66, 0.245], color: 0x1a1a1a },
  { size: [0.2, 0.04, 0.02], position: [0, 1.5, 0.245], color: 0x3a3a3a },                   // 이빨 줄
  { size: [0.12, 0.7, 0.12], position: [-0.1, 0.35, 0], color: BONE, swing: 'leftLeg' },
  { size: [0.12, 0.7, 0.12], position: [0.1, 0.35, 0], color: BONE, swing: 'rightLeg' },
  { size: [0.12, 0.7, 0.12], position: [-0.28, 1.0, 0], color: BONE, swing: 'leftArm', rotationX: -Math.PI / 2 },
  { size: [0.12, 0.7, 0.12], position: [0.28, 1.0, 0], color: BONE, swing: 'rightArm', rotationX: -Math.PI / 2 },
  { size: [0.05, 0.8, 0.05], position: [0.28, 1.0, 0.72], color: 0x7a5a32 },                // 활대
  { size: [0.02, 0.76, 0.02], position: [0.28, 1.0, 0.66], color: 0xe8e4d8 },               // 시위
];

const CREEPER_GREEN = 0x4fae3a;
const CREEPER_DARK = 0x3a8a2a;

/** 크리퍼: 팔이 없는 이끼색 몸통에 다리 4개. 이 게임만의 얼굴(빛나는 노란 눈 + 지그재그 입) */
export const CREEPER_PARTS = [
  { size: [0.5, 0.75, 0.3], position: [0, 0.75, 0], color: CREEPER_GREEN },
  { size: [0.3, 0.12, 0.32], position: [0, 0.95, 0], color: CREEPER_DARK },                 // 몸통 띠 무늬
  { size: [0.5, 0.5, 0.5], position: [0, 1.38, 0], color: CREEPER_GREEN },
  { size: [0.52, 0.08, 0.52], position: [0, 1.6, 0], color: CREEPER_DARK },                 // 머리 위 이끼
  { size: [0.1, 0.06, 0.02], position: [-0.12, 1.47, 0.255], color: 0xf2e04a, isGlowing: true },
  { size: [0.1, 0.06, 0.02], position: [0.12, 1.47, 0.255], color: 0xf2e04a, isGlowing: true },
  { size: [0.06, 0.04, 0.02], position: [-0.15, 1.3, 0.255], color: 0x1a2a12 },              // 지그재그 입
  { size: [0.06, 0.04, 0.02], position: [-0.05, 1.27, 0.255], color: 0x1a2a12 },
  { size: [0.06, 0.04, 0.02], position: [0.05, 1.3, 0.255], color: 0x1a2a12 },
  { size: [0.06, 0.04, 0.02], position: [0.15, 1.27, 0.255], color: 0x1a2a12 },
  { size: [0.2, 0.38, 0.2], position: [-0.13, 0.19, 0.2], color: CREEPER_DARK, swing: 'leftArm' },
  { size: [0.2, 0.38, 0.2], position: [0.13, 0.19, 0.2], color: CREEPER_DARK, swing: 'rightArm' },
  { size: [0.2, 0.38, 0.2], position: [-0.13, 0.19, -0.2], color: CREEPER_DARK, swing: 'leftLeg' },
  { size: [0.2, 0.38, 0.2], position: [0.13, 0.19, -0.2], color: CREEPER_DARK, swing: 'rightLeg' },
];

const SPIDER_BODY = 0x2e2622;

/** 거미: 넓고 낮은 몸, 빨간 눈, 양옆으로 뻗은 다리 8개 */
export function createSpiderParts() {
  const parts = [
    { size: [0.9, 0.55, 0.9], position: [0, 0.5, -0.4], color: SPIDER_BODY },                // 배
    { size: [0.5, 0.42, 0.45], position: [0, 0.48, 0.25], color: 0x3a302a },                 // 가슴
    { size: [0.5, 0.45, 0.4], position: [0, 0.5, 0.65], color: SPIDER_BODY },                // 머리
    { size: [0.08, 0.08, 0.02], position: [-0.14, 0.58, 0.855], color: 0xff2a2a, isGlowing: true },
    { size: [0.08, 0.08, 0.02], position: [0.14, 0.58, 0.855], color: 0xff2a2a, isGlowing: true },
    { size: [0.06, 0.06, 0.02], position: [-0.06, 0.66, 0.855], color: 0xff2a2a, isGlowing: true },
    { size: [0.06, 0.06, 0.02], position: [0.06, 0.66, 0.855], color: 0xff2a2a, isGlowing: true },
  ];
  // 다리 8개: 몸 양옆으로 길게 뻗는다 (바깥쪽 끝은 땅에 닿게 낮은 마디를 하나 더 붙인다)
  for (const legZ of [0.5, 0.25, 0.0, -0.25]) {
    for (const side of [-1, 1]) {
      parts.push({ size: [0.7, 0.08, 0.08], position: [side * 0.6, 0.55, legZ], color: 0x241e1a });
      parts.push({ size: [0.08, 0.5, 0.08], position: [side * 0.95, 0.3, legZ], color: 0x241e1a });
    }
  }
  return parts;
}

const WOOL = 0xf0ece4;

/** 양: 털 뭉치 몸, 짧은 다리 4개. 털 부위(woolPart)는 염료로 색이 바뀌고 깎으면 짧아진다 */
export function createSheepParts(woolColor = WOOL) {
  return SHEEP_PARTS.map((part) => (part.color === WOOL ? { ...part, color: woolColor, woolPart: true } : part));
}
export const SHEEP_PARTS = [
  { size: [0.75, 0.7, 1.1], position: [0, 0.85, 0], color: WOOL },
  { size: [0.42, 0.42, 0.45], position: [0, 1.05, 0.7], color: 0xc8b8a8 },                  // 얼굴
  { size: [0.48, 0.18, 0.4], position: [0, 1.26, 0.66], color: WOOL },                      // 머리털
  { size: [0.07, 0.07, 0.02], position: [-0.12, 1.08, 0.925], color: 0x111111 },
  { size: [0.07, 0.07, 0.02], position: [0.12, 1.08, 0.925], color: 0x111111 },
  { size: [0.18, 0.5, 0.18], position: [-0.22, 0.25, 0.35], color: 0xc8b8a8, swing: 'leftArm' },
  { size: [0.18, 0.5, 0.18], position: [0.22, 0.25, 0.35], color: 0xc8b8a8, swing: 'rightArm' },
  { size: [0.18, 0.5, 0.18], position: [-0.22, 0.25, -0.35], color: 0xc8b8a8, swing: 'leftLeg' },
  { size: [0.18, 0.5, 0.18], position: [0.22, 0.25, -0.35], color: 0xc8b8a8, swing: 'rightLeg' },
];

/** 소: 갈색 몸에 크림색 얼룩, 짧은 뿔, 분홍 코 (이 게임만의 디자인) */
const COW_BROWN = 0x6a4428;
const COW_CREAM = 0xe8dcc4;
export const COW_PARTS = [
  { size: [0.85, 0.8, 1.25], position: [0, 0.95, 0], color: COW_BROWN },
  { size: [0.86, 0.42, 0.5], position: [0, 1.0, -0.2], color: COW_CREAM },                   // 몸통 얼룩
  { size: [0.55, 0.5, 0.45], position: [0, 1.2, 0.8], color: COW_BROWN },                    // 머리
  { size: [0.4, 0.22, 0.1], position: [0, 1.04, 1.06], color: 0xd89a8a },                    // 코
  { size: [0.08, 0.16, 0.08], position: [-0.24, 1.5, 0.82], color: 0xe8e0c8 },               // 뿔
  { size: [0.08, 0.16, 0.08], position: [0.24, 1.5, 0.82], color: 0xe8e0c8 },
  { size: [0.07, 0.07, 0.02], position: [-0.15, 1.28, 1.03], color: 0x111111 },              // 눈
  { size: [0.07, 0.07, 0.02], position: [0.15, 1.28, 1.03], color: 0x111111 },
  { size: [0.24, 0.55, 0.24], position: [-0.26, 0.28, 0.4], color: COW_BROWN, swing: 'leftArm' },
  { size: [0.24, 0.55, 0.24], position: [0.26, 0.28, 0.4], color: COW_CREAM, swing: 'rightArm' },
  { size: [0.24, 0.55, 0.24], position: [-0.26, 0.28, -0.4], color: COW_CREAM, swing: 'leftLeg' },
  { size: [0.24, 0.55, 0.24], position: [0.26, 0.28, -0.4], color: COW_BROWN, swing: 'rightLeg' },
];

// ----- 별무리 군도 (이 게임만의 디자인) -----
const SHADE_BODY = 0x2a1a48;
const SHADE_GLOW = 0xc8a8ff;
/** 별그림자: 어두운 보랏빛 몸, 빛나는 눈과 가슴의 별, 팔을 앞으로 뻗고 다가온다 */
export const STARSHADE_PARTS = [
  { size: [0.5, 0.75, 0.3], position: [0, 1.05, 0], color: SHADE_BODY },
  { size: [0.14, 0.14, 0.02], position: [0, 1.15, 0.16], color: SHADE_GLOW, isGlowing: true },
  { size: [0.48, 0.48, 0.48], position: [0, 1.68, 0], color: 0x3a2a5a },
  { size: [0.12, 0.05, 0.02], position: [-0.11, 1.72, 0.25], color: SHADE_GLOW, isGlowing: true },
  { size: [0.12, 0.05, 0.02], position: [0.11, 1.72, 0.25], color: SHADE_GLOW, isGlowing: true },
  { size: [0.18, 0.7, 0.18], position: [-0.12, 0.35, 0], color: SHADE_BODY, swing: 'leftLeg' },
  { size: [0.18, 0.7, 0.18], position: [0.12, 0.35, 0], color: SHADE_BODY, swing: 'rightLeg' },
  { size: [0.16, 0.72, 0.16], position: [-0.34, 1.0, 0], color: 0x3a2a5a, swing: 'leftArm', rotationX: -Math.PI / 2 },
  { size: [0.16, 0.72, 0.16], position: [0.34, 1.0, 0], color: 0x3a2a5a, swing: 'rightArm', rotationX: -Math.PI / 2 },
];

const GOLEM_STONE = 0x5a4a78;
const GOLEM_CRYSTAL = 0xd8b8ff;
/** 수정 골렘(보스): 별돌로 된 커다란 몸, 어깨와 등에 빛나는 수정, 긴 팔 */
export const CRYSTAL_GOLEM_PARTS = [
  { size: [1.5, 1.3, 0.95], position: [0, 2.15, 0], color: GOLEM_STONE },                       // 몸통
  { size: [1.0, 0.7, 0.8], position: [0, 1.25, 0], color: 0x4a3a68 },                           // 허리
  { size: [0.8, 0.72, 0.72], position: [0, 3.15, 0.1], color: 0x6a5a8a },                       // 머리
  { size: [0.5, 0.1, 0.02], position: [0, 3.2, 0.47], color: GOLEM_CRYSTAL, isGlowing: true },   // 빛나는 눈
  { size: [0.3, 0.55, 0.3], position: [-0.55, 3.0, -0.2], color: GOLEM_CRYSTAL, isGlowing: true }, // 어깨 수정
  { size: [0.3, 0.55, 0.3], position: [0.55, 3.0, -0.2], color: GOLEM_CRYSTAL, isGlowing: true },
  { size: [0.35, 0.8, 0.35], position: [0, 2.6, -0.55], color: GOLEM_CRYSTAL, isGlowing: true },  // 등 수정
  { size: [0.3, 0.3, 0.02], position: [0, 2.25, 0.48], color: GOLEM_CRYSTAL, isGlowing: true },  // 가슴의 핵
  { size: [0.55, 1.2, 0.55], position: [-0.45, 0.6, 0], color: GOLEM_STONE, swing: 'leftLeg' },
  { size: [0.55, 1.2, 0.55], position: [0.45, 0.6, 0], color: GOLEM_STONE, swing: 'rightLeg' },
  { size: [0.48, 1.8, 0.48], position: [-1.0, 1.85, 0], color: 0x6a5a8a, swing: 'leftArm' },
  { size: [0.48, 1.8, 0.48], position: [1.0, 1.85, 0], color: 0x6a5a8a, swing: 'rightArm' },
];

// ----- 네더 (이 게임만의 디자인) -----
const EMBER = 0xffb030;
/** 불꽃 정령: 다리 없이 떠 있는 연기 기둥, 빛나는 머리와 둘레를 도는 불꽃 막대 4개 */
export const FLAME_SPIRIT_PARTS = [
  { size: [0.55, 0.55, 0.55], position: [0, 1.55, 0], color: 0xf0c040, isGlowing: true },
  { size: [0.36, 0.08, 0.02], position: [0, 1.6, 0.28], color: 0x3a1408 },
  { size: [0.3, 0.7, 0.3], position: [0, 0.95, 0], color: 0x5a3a2a },
  { size: [0.18, 0.4, 0.18], position: [0, 0.45, 0], color: 0x3a2a22 },
  { size: [0.12, 0.6, 0.12], position: [0.5, 1.0, 0], color: EMBER, isGlowing: true },
  { size: [0.12, 0.6, 0.12], position: [-0.5, 1.0, 0], color: EMBER, isGlowing: true },
  { size: [0.12, 0.6, 0.12], position: [0, 1.15, 0.5], color: EMBER, isGlowing: true },
  { size: [0.12, 0.6, 0.12], position: [0, 1.15, -0.5], color: EMBER, isGlowing: true },
];

const ASH = 0x5a5654;
/** 재 망령: 잿빛 몸에 불씨가 갈라진 틈으로 비치고, 눈이 주황으로 빛난다 */
export const ASH_WRAITH_PARTS = [
  { size: [0.5, 0.75, 0.3], position: [0, 1.05, 0], color: ASH },
  { size: [0.06, 0.4, 0.02], position: [0.08, 1.05, 0.16], color: EMBER, isGlowing: true },
  { size: [0.48, 0.48, 0.48], position: [0, 1.68, 0], color: 0x6a6664 },
  { size: [0.12, 0.06, 0.02], position: [-0.11, 1.72, 0.25], color: 0xff7a1a, isGlowing: true },
  { size: [0.12, 0.06, 0.02], position: [0.11, 1.72, 0.25], color: 0xff7a1a, isGlowing: true },
  { size: [0.18, 0.7, 0.18], position: [-0.12, 0.35, 0], color: 0x4a4644, swing: 'leftLeg' },
  { size: [0.18, 0.7, 0.18], position: [0.12, 0.35, 0], color: 0x4a4644, swing: 'rightLeg' },
  { size: [0.16, 0.72, 0.16], position: [-0.34, 1.0, 0], color: ASH, swing: 'leftArm', rotationX: -Math.PI / 2 },
  { size: [0.16, 0.72, 0.16], position: [0.34, 1.0, 0], color: ASH, swing: 'rightArm', rotationX: -Math.PI / 2 },
];
