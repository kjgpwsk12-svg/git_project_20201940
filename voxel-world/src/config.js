/**
 * config.js
 * 역할: 게임 전체에서 쓰는 설정값, 난이도, 블록 종류 정의를 한곳에 모은다.
 * 사용처: 거의 모든 모듈이 import 한다. 값을 바꿀 때는 이 파일만 고친다.
 *
 * NOTE: 체력·배고픔·피해·채굴 규칙은 마인크래프트 Java 에디션 규칙 값을 따른다.
 *       체력 1 = 하트 반 칸, 최대 체력 20 = 하트 10칸.
 */

// ===== 1. 게임 설정 =====
export const CONFIG = {
  // --- 월드 ---
  CHUNK_SIZE_BLOCKS: 16,
  WORLD_HEIGHT_BLOCKS: 64,
  RENDER_DISTANCE_CHUNKS: 4,        // 클수록 멀리 보이지만 느려짐
  CHUNKS_BUILT_PER_FRAME: 2,        // 많으면 이동 중 화면이 끊김
  DEFAULT_WORLD_SEED: 20261214,     // 예전 저장을 옮길 때와 타이틀 배경에 쓰는 시드 (새 세계는 세계마다 시드가 다르다)

  // --- 지형 모양 ---
  TERRAIN_BASE_HEIGHT_BLOCKS: 12,
  TERRAIN_MOUNTAIN_HEIGHT_BLOCKS: 34,
  TERRAIN_HILL_HEIGHT_BLOCKS: 5,
  TERRAIN_HILL_SCALE_BLOCKS: 40,
  TERRAIN_MOUNTAIN_SCALE_BLOCKS: 220,
  SAND_MAX_HEIGHT_BLOCKS: 10,       // 이 높이 이하 표면은 모래
  SNOW_MIN_HEIGHT_BLOCKS: 33,       // 이 높이 이상 표면은 눈
  DIRT_DEPTH_BLOCKS: 3,
  TREE_CHANCE: 0.012,

  // --- 광석 (청크마다 광맥 수와 크기) ---
  COAL_VEINS_PER_CHUNK: 14,
  COAL_VEIN_SIZE_BLOCKS: 9,
  IRON_VEINS_PER_CHUNK: 9,
  IRON_VEIN_SIZE_BLOCKS: 5,
  IRON_MAX_HEIGHT_BLOCKS: 36,       // 철은 이 높이 아래에서만 나온다 (깊이 파야 한다)

  // --- 플레이어 이동 ---
  PLAYER_SPEED_PER_SEC: 4.3,        // 걷기 (마인크래프트 4.317)
  SPRINT_MULTIPLIER: 1.3,           // 달리기 (5.612)
  SPRINT_MIN_HUNGER: 6,             // 배고픔이 이 이하면 달릴 수 없다
  GROUND_ACCEL_PER_SEC: 14,
  AIR_ACCEL_PER_SEC: 4,
  GRAVITY_PER_SEC2: 28,
  JUMP_SPEED_PER_SEC: 9,            // 점프 높이 약 1.4칸
  MAX_FALL_SPEED_PER_SEC: 40,
  JUMP_BUFFER_SEC: 0.12,
  COYOTE_TIME_SEC: 0.1,
  PLAYER_WIDTH_BLOCKS: 0.6,
  PLAYER_HEIGHT_BLOCKS: 1.8,
  PLAYER_EYE_HEIGHT_BLOCKS: 1.6,
  FALL_LIMIT_BLOCKS: -20,
  CREATIVE_FLY_SPEED_PER_SEC: 10.9,
  DOUBLE_TAP_SEC: 0.3,              // Space 를 이 시간 안에 두 번 누르면 비행 켜기/끄기
  THIRD_PERSON_DISTANCE_BLOCKS: 4,  // 3인칭 카메라가 캐릭터에서 떨어지는 거리

  // --- 사거리 (마인크래프트 Java) ---
  BLOCK_REACH_BLOCKS: 4.5,          // 서바이벌 블록 조준 거리
  CREATIVE_BLOCK_REACH_BLOCKS: 5,
  ATTACK_REACH_BLOCKS: 3,           // 몹 공격 거리

  // --- 체력·피해 ---
  PLAYER_MAX_HEALTH: 20,
  INVINCIBLE_SEC: 0.5,              // 피해 후 무적 (10틱)
  FALL_DAMAGE_SAFE_HEIGHT_BLOCKS: 3, // 3칸 넘게 떨어지면 넘은 1칸당 1 피해

  // --- 배고픔 (마인크래프트 소모도 규칙) ---
  MAX_HUNGER: 20,
  START_SATURATION: 5,
  EXHAUSTION_PER_POINT: 4,          // 소모도 4가 쌓이면 포화도(없으면 배고픔) 1 감소
  MAX_EXHAUSTION: 40,
  SPRINT_EXHAUSTION_PER_BLOCK: 0.1,
  JUMP_EXHAUSTION: 0.05,
  SPRINT_JUMP_EXHAUSTION: 0.2,
  ATTACK_EXHAUSTION: 0.1,
  BREAK_BLOCK_EXHAUSTION: 0.005,
  DAMAGE_EXHAUSTION: 0.1,
  HEAL_EXHAUSTION: 6,               // 체력 1 회복에 드는 소모도
  REGEN_MIN_HUNGER: 18,             // 배고픔 18 이상이면 4초마다 1 회복
  REGEN_INTERVAL_SEC: 4,
  FAST_REGEN_INTERVAL_SEC: 0.5,     // 배고픔 20 + 포화도가 있으면 빠르게 회복
  STARVE_INTERVAL_SEC: 4,           // 배고픔 0 이면 4초마다 1 피해
  PEACEFUL_REGEN_INTERVAL_SEC: 1,

  // --- 채굴 ---
  BREAK_DELAY_SEC: 0.25,            // 블록 하나를 캔 뒤 다음 블록까지 쉬는 시간 (5틱)
  CREATIVE_BREAK_INTERVAL_SEC: 0.25,
  PLACE_REPEAT_SEC: 0.2,            // 우클릭을 누르고 있으면 이 간격으로 계속 놓는다 (4틱)
  EAT_DURATION_SEC: 1.6,            // 음식을 먹는 데 걸리는 시간 (32틱)
  MINING_SOUND_INTERVAL_SEC: 0.22,
  WORKBENCH_SEARCH_BLOCKS: 4,       // 이 거리 안에 작업대가 있으면 작업대 조합 가능

  // --- 아이템 ---
  MAX_STACK: 64,
  ITEM_PICKUP_DISTANCE_BLOCKS: 1.8,
  ITEM_PICKUP_DELAY_SEC: 0.5,
  THROWN_ITEM_PICKUP_DELAY_SEC: 2,
  ITEM_DESPAWN_SEC: 300,

  // --- 화로 ---
  SMELT_TIME_SEC: 10,               // 아이템 1개를 굽는 시간

  // --- 카메라·화면 ---
  FIELD_OF_VIEW_DEG: 75,
  CAMERA_NEAR_BLOCKS: 0.05,
  HEAD_BOB_HEIGHT_BLOCKS: 0.03,     // 걸을 때 시점이 위아래로 흔들리는 정도 (작을수록 덜 어지럽다)
  HEAD_BOB_SPEED: 9,
  SHAKE_MAX_OFFSET_BLOCKS: 0.15,
  SHAKE_DECAY_PER_SEC: 2.2,

  // --- 낮과 밤 ---
  DAY_LENGTH_SEC: 600,              // 하루 10분 (낮 5분 · 밤 5분)
  START_TIME_OF_DAY: 0.3,           // 0=자정, 0.25=해 뜸, 0.5=정오, 0.75=해 짐

  // --- 좀비 ---
  ZOMBIE_MAX_HEALTH: 20,
  ZOMBIE_SPEED_PER_SEC: 2.3,
  ZOMBIE_HIT_DISTANCE_BLOCKS: 0.9,
  ZOMBIE_ATTACK_COOLDOWN_SEC: 1,
  ZOMBIE_BURN_DAMAGE_PER_SEC: 1,    // 낮에 하늘 아래 있으면 불탄다
  ZOMBIE_SPAWN_MIN_DISTANCE_BLOCKS: 18,
  ZOMBIE_SPAWN_MAX_DISTANCE_BLOCKS: 32,
  ZOMBIE_DESPAWN_DISTANCE_BLOCKS: 64,
  ZOMBIE_RESPAWN_DELAY_SEC: 8,
  KNOCKBACK_SPEED_PER_SEC: 7,

  // --- 동물·농사 ---
  ANIMAL_COUNT: 8,                  // 주변에 유지할 동물 수
  ANIMAL_SPAWN_MIN_DISTANCE_BLOCKS: 14,
  ANIMAL_SPAWN_MAX_DISTANCE_BLOCKS: 34,
  ANIMAL_PANIC_SEC: 4,              // 맞으면 이 시간 동안 도망친다
  CROP_GROWTH_CHANCE_PER_SEC: 0.04, // 밀이 1초에 한 단계 자랄 확률 (평균 25초/단계, 약 3분이면 다 자람)

  // --- 파편 효과 ---
  PARTICLES_PER_BREAK: 16,
  PARTICLE_LIFETIME_SEC: 1,
  MAX_PARTICLES: 500,

  // --- 텍스처 ---
  // assets/textures/ 에 넣은 이미지 파일 이름(.png 제외). 없는 파일을 적으면 404 경고가 뜬다
  CUSTOM_TEXTURE_TILES: [],

  // --- 저장 ---
  // 세계 목록과 세계별 저장 키는 src/world-store.js 에서 만든다
  WORLDS_INDEX_KEY: 'voxelWorld:worlds:v1',
  LEGACY_BLOCKS_KEY: 'voxelWorld:changedBlocks:v1', // 세계 선택 기능 이전의 저장 (자동으로 옮긴다)
  LEGACY_PLAYER_KEY: 'voxelWorld:player:v2',
  SAVE_DELAY_MS: 600,
};

// ===== 2. 난이도 (마인크래프트 Java 기준) =====
export const DIFFICULTY = {
  peaceful: { label: '평화로움', zombieCount: 0, zombieDamage: 0, starveMinHealth: 20, isHungerDraining: false },
  easy: { label: '쉬움', zombieCount: 3, zombieDamage: 2.5, starveMinHealth: 10, isHungerDraining: true },
  normal: { label: '보통', zombieCount: 5, zombieDamage: 3, starveMinHealth: 1, isHungerDraining: true },
  hard: { label: '어려움', zombieCount: 8, zombieDamage: 4.5, starveMinHealth: 0, isHungerDraining: true },
};

// ===== 3. 블록 종류 =====

// 블록 번호. 0은 빈칸(공기). 청크 데이터(Uint8Array)에 이 숫자를 저장한다
export const BLOCK = {
  AIR: 0,
  GRASS: 1,
  DIRT: 2,
  STONE: 3,
  WOOD: 4,
  PLANKS: 5,
  BRICK: 6,
  SAND: 7,
  SNOW: 8,
  LEAVES: 9,
  WORKBENCH: 10,
  COBBLESTONE: 11,
  COAL_ORE: 12,
  IRON_ORE: 13,
  FURNACE: 14,
  FARMLAND: 15,
  // 밀은 자라는 단계마다 블록 번호가 다르다 (0단계 = 새싹, 7단계 = 다 자람)
  WHEAT_STAGE_0: 16,
  WHEAT_STAGE_7: 23,
};
export const WHEAT_MAX_STAGE = 7;

/**
 * 블록마다 이름(저장·아이템 id), 표시 이름, 면별 텍스처, 파편 색.
 * tiles: 위(top)·옆(side)·아래(bottom) 면 텍스처 이름 (textures.js 참고)
 */
export const BLOCK_INFO = {
  [BLOCK.GRASS]: { name: 'grass', label: '잔디 블록', tiles: { top: 'grass-top', side: 'grass-side', bottom: 'dirt' }, particleColor: 0x6cae45 },
  [BLOCK.DIRT]: { name: 'dirt', label: '흙', tiles: { top: 'dirt', side: 'dirt', bottom: 'dirt' }, particleColor: 0x8a5a35 },
  [BLOCK.STONE]: { name: 'stone', label: '돌', tiles: { top: 'stone', side: 'stone', bottom: 'stone' }, particleColor: 0x8d8d8d },
  [BLOCK.WOOD]: { name: 'wood', label: '통나무', tiles: { top: 'wood-top', side: 'wood-side', bottom: 'wood-top' }, particleColor: 0x6b4a2b },
  [BLOCK.PLANKS]: { name: 'planks', label: '판자', tiles: { top: 'planks', side: 'planks', bottom: 'planks' }, particleColor: 0xb48a52 },
  [BLOCK.BRICK]: { name: 'brick', label: '벽돌', tiles: { top: 'brick', side: 'brick', bottom: 'brick' }, particleColor: 0xa5463b },
  [BLOCK.SAND]: { name: 'sand', label: '모래', tiles: { top: 'sand', side: 'sand', bottom: 'sand' }, particleColor: 0xdcc98a },
  [BLOCK.SNOW]: { name: 'snow', label: '눈 블록', tiles: { top: 'snow', side: 'snow', bottom: 'snow' }, particleColor: 0xf2f6fa },
  // 나뭇잎: 틈이 비쳐 보이는 블록(isTransparent). 몸은 막지만 뒤를 완전히 가리지는 않는다
  [BLOCK.LEAVES]: { name: 'leaves', label: '나뭇잎', tiles: { top: 'leaves', side: 'leaves', bottom: 'leaves' }, particleColor: 0x4f9a3a, isTransparent: true },
  // front: 앞·뒤(±z) 면에 쓰는 텍스처 (없으면 side)
  [BLOCK.WORKBENCH]: { name: 'workbench', label: '작업대', tiles: { top: 'workbench-top', side: 'workbench-side', front: 'workbench-front', bottom: 'planks' }, particleColor: 0x9a6e3e },
  [BLOCK.COBBLESTONE]: { name: 'cobblestone', label: '조약돌', tiles: { top: 'cobblestone', side: 'cobblestone', bottom: 'cobblestone' }, particleColor: 0x7d7d7d },
  [BLOCK.COAL_ORE]: { name: 'coal_ore', label: '석탄 광석', tiles: { top: 'coal-ore', side: 'coal-ore', bottom: 'coal-ore' }, particleColor: 0x4a4a4a },
  [BLOCK.IRON_ORE]: { name: 'iron_ore', label: '철광석', tiles: { top: 'iron-ore', side: 'iron-ore', bottom: 'iron-ore' }, particleColor: 0xc9a07a },
  [BLOCK.FURNACE]: { name: 'furnace', label: '화로', tiles: { top: 'furnace-top', side: 'furnace-side', front: 'furnace-front', bottom: 'furnace-top' }, particleColor: 0x6f6f6f },
  [BLOCK.FARMLAND]: { name: 'farmland', label: '경작지', tiles: { top: 'farmland-top', side: 'dirt', bottom: 'dirt' }, particleColor: 0x6e4628 },
};

// 밀 8단계: 십자 모양 풀(isCrop)로 그리고, 지나갈 수 있으며(통과), 아이템으로는 존재하지 않는다
for (let stage = 0; stage <= WHEAT_MAX_STAGE; stage++) {
  const tileName = `wheat-${Math.floor(stage / 2)}`;
  BLOCK_INFO[BLOCK.WHEAT_STAGE_0 + stage] = {
    name: `wheat_stage_${stage}`,
    label: '밀',
    tiles: { top: tileName, side: tileName, bottom: tileName },
    particleColor: stage === WHEAT_MAX_STAGE ? 0xd8b84a : 0x6fae3e,
    isCrop: true,
    cropStage: stage,
  };
}

/** 그 블록이 몸을 막는지 (밀처럼 지나갈 수 있는 블록은 false) */
export function isBlockSolid(blockId) {
  return blockId !== BLOCK.AIR && !BLOCK_INFO[blockId].isCrop;
}

/** 그 블록이 뒤를 완전히 가리는지 (가리지 않으면 옆 블록 면을 그려야 한다) */
export function isBlockOpaque(blockId) {
  return isBlockSolid(blockId) && !BLOCK_INFO[blockId].isTransparent;
}

// 저장 데이터의 이름('grass')을 블록 번호로 바꾸는 표. 'air'는 부순 칸
export const BLOCK_ID_BY_NAME = { air: BLOCK.AIR };
for (const [id, info] of Object.entries(BLOCK_INFO)) {
  BLOCK_ID_BY_NAME[info.name] = Number(id);
}
