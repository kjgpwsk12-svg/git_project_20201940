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
  SEA_LEVEL_BLOCKS: 11,             // 이 높이까지 낮은 땅은 물로 채워 바다·호수가 된다
  OCEAN_SCALE_BLOCKS: 260,          // 바다 지역 크기 (클수록 큰 바다)
  OCEAN_DEPTH_BLOCKS: 12,           // 바다 지역에서 땅이 내려가는 최대 깊이
  DESERT_SCALE_BLOCKS: 300,         // 사막 지역 크기
  DESERT_THRESHOLD: 0.45,           // 온도 노이즈가 이 값보다 크면 사막
  CACTUS_CHANCE: 0.008,
  TALL_GRASS_CHANCE: 0.14,          // 잔디 위 풀 확률
  FLOWER_CHANCE: 0.02,
  SEAGRASS_CHANCE: 0.3,             // 바다 밑 모래 위 해초 확률
  CORAL_CHANCE: 0.06,
  TREASURE_CHANCE_PER_CHUNK: 0.07,  // 청크마다 보물 상자가 묻혀 있을 확률 (바다 밑·동굴)

  // --- 동굴 (두 층의 구불구불한 굴. 아래층은 다이아몬드 높이까지 내려간다) ---
  CAVE_TUNNEL_WIDTH: 0.075,         // 클수록 굴이 넓고 많아진다
  LAVA_MAX_HEIGHT_BLOCKS: 5,        // 이 높이 이하로 파인 굴 바닥은 용암 웅덩이

  // --- 광석 (청크마다 광맥 수와 크기) ---
  COAL_VEINS_PER_CHUNK: 14,
  COAL_VEIN_SIZE_BLOCKS: 9,
  IRON_VEINS_PER_CHUNK: 9,
  IRON_VEIN_SIZE_BLOCKS: 5,
  IRON_MAX_HEIGHT_BLOCKS: 36,       // 철은 이 높이 아래에서만 나온다 (깊이 파야 한다)
  GOLD_VEINS_PER_CHUNK: 2,
  GOLD_VEIN_SIZE_BLOCKS: 6,
  GOLD_MAX_HEIGHT_BLOCKS: 26,
  DIAMOND_VEINS_PER_CHUNK: 2,       // 다이아몬드는 아주 깊은 곳에 적게 (철 곡괭이 필요)
  DIAMOND_VEIN_SIZE_BLOCKS: 4,
  DIAMOND_MAX_HEIGHT_BLOCKS: 14,

  // --- 플레이어 이동 ---
  PLAYER_SPEED_PER_SEC: 4.3,        // 걷기 (마인크래프트 4.317)
  SPRINT_MULTIPLIER: 1.3,           // 달리기 (5.612)
  SPRINT_MIN_HUNGER: 6,             // 배고픔이 이 이하면 달릴 수 없다
  SNEAK_SPEED_MULTIPLIER: 0.3,      // 웅크리기(Shift) 걷기 속도 배율 (마인크래프트 1.31 ÷ 4.317)
  SNEAK_EYE_DROP_BLOCKS: 0.3,       // 웅크리면 눈높이가 이만큼 내려간다
  SNEAK_EDGE_LOOKAHEAD_SEC: 0.05,
  ITEM_USE_SPEED_MULTIPLIER: 0.2,   // 활 당기기·방패 막기 중 걷기 속도 (마인크래프트 20%)   // 웅크린 채 낭떠러지 끝을 미리 살피는 시간 (떨어지지 않게 멈춘다)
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

  // --- 물·용암 (마인크래프트 값) ---
  MAX_AIR_SEC: 15,                  // 물속에서 숨을 참을 수 있는 시간 (300틱)
  AIR_REFILL_PER_SEC: 4,            // 물 밖에서 숨이 차오르는 빠르기 (약 4초면 가득)
  DROWN_DAMAGE: 2,                  // 숨이 다 떨어지면 1초마다 2 피해
  DROWN_INTERVAL_SEC: 1,
  SWIM_SPEED_MULTIPLIER: 0.55,      // 물속 이동 속도 배율
  SWIM_UP_SPEED_PER_SEC: 3.2,       // Space 로 떠오르는 속도
  WATER_GRAVITY_PER_SEC2: 6,        // 물속에서는 천천히 가라앉는다
  WATER_SINK_SPEED_PER_SEC: 2.2,    // 가라앉는 최대 속도
  LAVA_SPEED_MULTIPLIER: 0.3,
  LAVA_DAMAGE: 4,                   // 용암: 0.5초마다 4 피해
  CACTUS_DAMAGE: 1,
  WATER_FLOW_INTERVAL_SEC: 0.25,    // 부순 자리에 바닷물이 한 칸씩 흘러 들어오는 간격
  WATER_FLOW_CELLS_PER_STEP: 48,    // 한 번에 채우는 최대 칸 수 (너무 많으면 화면이 끊긴다)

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

  // --- 바다 생물 ---
  WATER_MOB_COUNT: 10,              // 주변 물속에 유지할 물고기·오징어·돌고래 수
  WATER_MOB_SPAWN_MIN_DISTANCE_BLOCKS: 8,
  WATER_MOB_SPAWN_MAX_DISTANCE_BLOCKS: 36,
  DRY_DAMAGE_INTERVAL_SEC: 1,       // 물 밖으로 나온 물고기는 1초마다 1 피해

  // --- 효과 ---
  GOLDEN_APPLE_REGEN_SEC: 5,        // 재생 II: 5초 동안 1.25초마다 체력 1
  GOLDEN_APPLE_REGEN_INTERVAL_SEC: 1.25,
  GOLDEN_APPLE_ABSORPTION: 4,       // 흡수: 하트 2칸만큼 추가 보호 (2분)
  GOLDEN_APPLE_ABSORPTION_SEC: 120,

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

  // --- 빛 (마인크래프트 밝기 0~15) ---
  MAX_LIGHT_LEVEL: 15,
  TORCH_LIGHT_LEVEL: 14,            // 횃불 밝기 (마인크래프트 14)
  LAVA_LIGHT_LEVEL: 15,
  LIGHT_MARGIN_BLOCKS: 10,          // 청크 밖 이만큼까지 빛을 계산해 경계에서 끊기지 않게 한다
  MIN_DARKNESS: 0.08,               // 빛이 전혀 없는 동굴의 밝기 (0이면 완전히 깜깜)
  HOSTILE_SPAWN_MAX_LIGHT: 7,       // 이 밝기 이하인 곳에서만 적이 생긴다 (마인크래프트 1.18 이전 값)

  // --- 침대 ---
  SLEEP_FADE_SEC: 1.6,              // 잠드는 화면 어두워짐
  BED_MONSTER_CHECK_BLOCKS: 8,      // 이 거리 안에 적이 있으면 잘 수 없다 (마인크래프트 8칸)
  WAKE_UP_TIME_OF_DAY: 0.26,        // 아침 (해 뜬 직후)

  // --- 새 적: 스켈레톤·크리퍼·거미 (마인크래프트 Java 값) ---
  SKELETON_MAX_HEALTH: 20,
  SKELETON_SHOOT_RANGE_BLOCKS: 15,
  SKELETON_KEEP_DISTANCE_BLOCKS: 7, // 이만큼 떨어져서 활을 쏜다
  SKELETON_SHOOT_INTERVAL_SEC: 2,
  CREEPER_MAX_HEALTH: 20,
  CREEPER_FUSE_SEC: 1.5,            // 다가와서 터지기까지 (30틱)
  CREEPER_FUSE_START_BLOCKS: 3,
  CREEPER_FUSE_CANCEL_BLOCKS: 7,
  CREEPER_EXPLOSION_POWER: 3,       // 폭발 세기 3 (마인크래프트 크리퍼)
  SPIDER_MAX_HEALTH: 16,
  SPIDER_SPEED_PER_SEC: 3.2,
  SPIDER_CLIMB_SPEED_PER_SEC: 2.5,
  CAVE_SPAWN_TRIES: 12,
  LADDER_CLIMB_SPEED_PER_SEC: 2.35, // 사다리 오르기 (마인크래프트 0.1176칸/틱)
  LADDER_MAX_SLIDE_SPEED_PER_SEC: 3,
  STEP_HEIGHT_BLOCKS: 0.6,          // 반 블록·계단을 점프 없이 올라서는 높이 (마인크래프트 0.6)             // 어두운 동굴에 적을 놓아 보는 횟수

  // --- 활·화살 ---
  BOW_FULL_CHARGE_SEC: 1,           // 끝까지 당기는 시간 (20틱)
  ARROW_SPEED_PER_SEC: 50,          // 다 당겼을 때 화살 속도 (3칸/틱 ≈ 60)
  ARROW_GRAVITY_PER_SEC2: 20,
  ARROW_BASE_DAMAGE: 6,             // 다 당겼을 때 피해 (마인크래프트 6, 치명타면 +최대 50%)
  ARROW_STUCK_DESPAWN_SEC: 60,
  ARROW_PICKUP_DISTANCE_BLOCKS: 1.4,
  SKELETON_ARROW_SPEED_PER_SEC: 24,

  // --- 방패 ---
  SHIELD_DURABILITY: 336,
  SHIELD_BLOCK_MIN_DAMAGE_FOR_WEAR: 3, // 이 피해 이상을 막으면 내구도가 (1 + 피해) 줄어든다

  // --- 경험치·마법 부여 (마인크래프트 Java) ---
  XP_PER_HOSTILE: 5,
  XP_ENCHANT_COSTS: [1, 2, 3],      // 마법 부여 세 칸이 쓰는 레벨
  XP_ENCHANT_REQUIRED: [2, 8, 15],  // 마법 부여 세 칸을 고르려면 필요한 레벨
  ORB_SPEED_PER_SEC: 8,

  // --- 동물 번식 ---
  BREED_LOVE_SEC: 30,               // 먹이를 먹고 짝을 찾는 시간 (600틱)
  BREED_COOLDOWN_SEC: 300,          // 새끼를 낳은 뒤 다시 번식할 수 있을 때까지 (6000틱)
  BABY_GROW_SEC: 300,               // 새끼가 어른이 되는 시간 (마인크래프트 20분 → 게임 흐름상 5분)
  // 색깔 업데이트: 양털 깎기·염료·뼛가루
  SHEEP_REGROW_MIN_SEC: 40,         // 깎은 털이 다시 자라는 시간 (마인크래프트는 풀을 먹으면 → 시간으로 단순화)
  SHEEP_REGROW_MAX_SEC: 90,
  COCOA_DROP_CHANCE: 0.05,          // 정글나무 잎에서 코코아 콩이 나올 확률 (이 게임만의 규칙)
  BONE_MEAL_MIN_GROWTH: 2,          // 뼛가루 한 번에 밀이 자라는 단계 (마인크래프트 2~5)
  BONE_MEAL_MAX_GROWTH: 5,
  BONE_MEAL_GRASS_RADIUS: 3,        // 잔디에 뿌리면 주변에 풀·꽃이 돋는 범위
  // 레드스톤 업데이트 (마인크래프트 값)
  REDSTONE_MAX_SIGNAL: 15,          // 가루를 따라 15칸까지 신호가 간다
  REDSTONE_LAMP_LIGHT_LEVEL: 15,
  STONE_BUTTON_PRESS_SEC: 1,        // 돌 버튼은 20틱(1초) 동안 켜진다
  PRESSURE_PLATE_RELEASE_SEC: 1,    // 압력판은 내려온 뒤 20틱 동안 켜져 있다
  REDSTONE_UPDATE_RADIUS_BLOCKS: 16,
  REDSTONE_VEINS_PER_CHUNK: 4,      // 레드스톤 광맥 (Y 16 아래)
  REDSTONE_VEIN_SIZE_BLOCKS: 7,
  REDSTONE_MAX_HEIGHT_BLOCKS: 16,
  // 농사 업데이트
  SUGAR_CANE_MAX_HEIGHT: 3,
  SUGAR_CANE_GROWTH_CHANCE_PER_SEC: 0.02,
  SUGAR_CANE_CHANCE: 0.06,          // 물가 모래·잔디 칸마다 사탕수수가 날 확률
  ZOMBIE_RARE_DROP_CHANCE: 0.025,   // 좀비가 당근·감자·철괴 중 하나를 떨어뜨릴 확률 (마인크래프트 값)
  // 거래 업데이트
  VILLAGER_RESTOCK_SEC: 300,        // 품절된 거래가 다시 채워지는 시간 (마인크래프트는 하루 최대 2번 → 5분)
  EMERALD_ATTEMPTS_PER_CHUNK: 3,    // 에메랄드 광석 (한 칸짜리, Y 32 아래)
  EMERALD_MAX_HEIGHT_BLOCKS: 32,
  TRADE_PLAYER_XP_MIN: 3,           // 거래할 때 플레이어가 얻는 경험치 (마인크래프트 3~6)
  TRADE_PLAYER_XP_MAX: 6,
  // 별무리 군도: 원래 세상에서 아주 먼 동쪽(x 200000)에 떠 있는 섬들. 같은 세계 저장에 함께 저장된다
  STARFALL_ORIGIN_X: 200000,        // 도착 섬 가운데
  STARFALL_ORIGIN_Z: 0,
  STARFALL_BOUNDARY_X: 196000,      // 이 x 보다 동쪽은 모두 군도 지형
  STARFALL_ISLAND_Y: 36,            // 섬 윗면 높이
  STARFALL_ARENA_DISTANCE: 72,      // 도착 섬에서 보스 섬까지 (북쪽)
  STARFALL_MOB_COUNT: 4,            // 별그림자가 동시에 있는 수
  BOSS_MAX_HEALTH: 200,             // 수정 골렘 체력 (마인크래프트 엔더 드래곤과 같음)
  BOSS_SLAM_INTERVAL_SEC: 7,        // 땅 내려찍기 간격
  BOSS_SLAM_RADIUS_BLOCKS: 7,
  BOSS_XP: 100,
  BOSS_TRIGGER_DISTANCE_BLOCKS: 28, // 보스 섬에 이만큼 다가가면 골렘이 깨어난다
  PORTAL_FADE_SEC: 1.2,

  // ----- 네더 (nether.js) -----
  NETHER_ORIGIN_X: -200000,         // 원래 세상 x 0 에 해당하는 네더 x
  NETHER_BOUNDARY_X: -196000,       // 이 x 보다 서쪽은 모두 네더 지형
  NETHER_SCALE: 8,                  // 네더 1칸 = 원래 세상 8칸 (마인크래프트와 같음)
  NETHER_LAVA_LEVEL: 12,            // 이 높이 아래의 빈 곳은 용암 바다
  NETHER_FORTRESS_Y: 26,            // 요새 바닥 높이
  NETHER_PORTAL_ENTER_SEC: 4,       // 지옥문 안에 이만큼 서 있으면 건너간다 (마인크래프트 4초)
  NETHER_AMBIENT_DARKNESS: 0.3,     // 네더는 하늘빛이 없지만 이만큼은 보인다
  NETHER_WRAITH_COUNT: 6,           // 재 망령이 동시에 있는 수
  NETHER_SPIRIT_COUNT: 3,           // 요새 둘레의 불꽃 정령 수
  FIREBALL_SPEED_PER_SEC: 14,
  FIREBALL_DAMAGE: 5,               // 불꽃 정령의 불덩이 (마인크래프트 블레이즈 5)
  FIREBALL_BURN_SEC: 5,
  LAVA_BURN_SEC: 15,                // 용암에서 나오면 15초 동안 탄다 (마인크래프트와 같음)
  SOUL_SAND_SPEED_MULTIPLIER: 0.4,

  // ----- 물약 (brewing.js) -----
  BREW_TIME_SEC: 20,                // 한 번 양조하는 시간 (마인크래프트 20초)
  BREW_FUEL_CHARGES: 20,            // 불꽃 가루 1개로 20번 (마인크래프트와 같음)
  POTION_DURATION_SEC: 180,         // 물약 효과 3분 (마인크래프트와 같음)
  SLOW_FALLING_DURATION_SEC: 90,
  SWIFTNESS_MULTIPLIER: 1.2,        // 신속 I: 이동 속도 +20%
  STRENGTH_BONUS_DAMAGE: 3,         // 힘 I: 공격력 +3 (Java)
  HEALING_AMOUNT: 4,                // 치유 I: 즉시 4 회복
  SLOW_FALL_MAX_SPEED_PER_SEC: 2,   // 부유: 이보다 빨리 떨어지지 않는다

  // ----- 별무리 군도 재료 -----
  METEOR_ORE_CHANCE: 0.003,         // 섬 속 별돌 칸이 운석 광석일 확률 (한 청크에 2개쯤)
  TEMPT_DISTANCE_BLOCKS: 10,        // 먹이를 들고 있으면 따라오는 거리

  // --- 보트 ---
  BOAT_SPEED_PER_SEC: 8,            // 물 위 최고 속도 (마인크래프트 약 8칸/초)
  BOAT_LAND_SPEED_PER_SEC: 1.2,
  BOAT_TURN_SPEED_RAD_PER_SEC: 2.4,
  BOAT_ACCEL_PER_SEC: 1.6,

  // --- 날씨 ---
  WEATHER_CLEAR_MIN_SEC: 300,
  WEATHER_CLEAR_MAX_SEC: 900,
  WEATHER_RAIN_MIN_SEC: 120,
  WEATHER_RAIN_MAX_SEC: 300,
  RAIN_DROP_COUNT: 900,
  RAIN_RADIUS_BLOCKS: 18,

  // --- 낚시 (마인크래프트: 5~30초 기다림, 비 오면 빨라짐) ---
  FISHING_WAIT_MIN_SEC: 5,
  FISHING_WAIT_MAX_SEC: 30,
  FISHING_BITE_WINDOW_SEC: 1.2,
  FISHING_CAST_SPEED_PER_SEC: 12,
  FISHING_MAX_LINE_BLOCKS: 32,

  // --- 미니맵 ---
  MINIMAP_RADIUS_BLOCKS: 48,
  MINIMAP_REFRESH_SEC: 0.5,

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
  peaceful: { label: '평화로움', zombieCount: 0, zombieDamage: 0, arrowDamage: 0, starveMinHealth: 20, isHungerDraining: false },
  easy: { label: '쉬움', zombieCount: 3, zombieDamage: 2.5, arrowDamage: 2, starveMinHealth: 10, isHungerDraining: true },
  normal: { label: '보통', zombieCount: 5, zombieDamage: 3, arrowDamage: 3, starveMinHealth: 1, isHungerDraining: true },
  hard: { label: '어려움', zombieCount: 8, zombieDamage: 4.5, arrowDamage: 4, starveMinHealth: 0, isHungerDraining: true },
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
  // ----- 다이아몬드 업데이트·바다 업데이트에서 추가한 블록 -----
  WATER: 24,
  LAVA: 25,
  DIAMOND_ORE: 26,
  GOLD_ORE: 27,
  DIAMOND_BLOCK: 28,
  GOLD_BLOCK: 29,
  GRAVEL: 30,
  TALL_GRASS: 31,
  FLOWER_RED: 32,
  FLOWER_YELLOW: 33,
  SEAGRASS: 34,
  CORAL_RED: 35,
  CORAL_YELLOW: 36,
  CORAL_BLUE: 37,
  CORAL_PINK: 38,
  CACTUS: 39,
  TREASURE_CHEST: 40,
  GLASS: 41,
  // ----- 생활·바이옴 업데이트 -----
  CHEST: 42,
  BED: 43,
  TORCH: 44,
  ENCHANTING_TABLE: 45,
  ICE: 46,
  SPRUCE_LEAVES: 47,
  JUNGLE_LEAVES: 48,
  MYCELIUM: 49,
  MUSHROOM_CAP: 50,
  MUSHROOM_STEM: 51,
  MUSHROOM_RED: 52,
  SPRUCE_WOOD: 53,
  JUNGLE_WOOD: 54,
  MELON: 55,
  // ----- 건축 업데이트: 정육면체가 아닌 블록 (모양은 shapes.js) -----
  OAK_SLAB: 56,
  COBBLESTONE_SLAB: 57,
  OAK_FENCE: 58,
  GLASS_PANE: 59,
  // 방향이 있는 블록은 방향마다 번호가 따로 있다 (n·e·s·w 순서, 아래 SHAPED_FAMILIES 참고)
  OAK_STAIRS: 60,          // 60~63
  COBBLESTONE_STAIRS: 64,  // 64~67
  LADDER: 68,              // 68~71
  OAK_DOOR: 72,            // 72~87 (방향 4 × 닫힘/열림 × 아래/위)
  // ----- 색깔 업데이트: 염료 16색 (DYE_COLORS 순서) -----
  WOOL: 88,                // 88~103 양털 (88 = 흰색)
  STAINED_GLASS: 104,      // 104~119 색유리
  FLOWER_BLUE: 120,        // 수레국화 (파란 염료)
  // ----- 레드스톤 업데이트: 켜짐/꺼짐마다 번호가 따로 있다 (꺼짐 + 1 = 켜짐) -----
  REDSTONE_ORE: 121,
  REDSTONE_DUST: 122,      // 122 꺼짐, 123 켜짐
  LEVER: 124,              // 124~125
  STONE_BUTTON: 126,       // 126~127
  PRESSURE_PLATE: 128,     // 128~129
  REDSTONE_LAMP: 130,      // 130~131
  // ----- 농사 업데이트 -----
  CARROT_STAGE_0: 132,     // 132~139 당근 0~7단계
  POTATO_STAGE_0: 140,     // 140~147 감자 0~7단계
  SUGAR_CANE: 148,
  OBSIDIAN: 149,
  // ----- 거래 업데이트 -----
  EMERALD_ORE: 150,
  // ----- 별무리 군도 (새 차원) -----
  STARSTONE: 151,
  CRYSTAL_GRASS: 152,
  STAR_CRYSTAL: 153,
  STAR_GATE: 154,
  // ----- 네더 -----
  NETHERRACK: 155,
  SOUL_SAND: 156,
  GLOWSTONE: 157,
  QUARTZ_ORE: 158,
  NETHER_BRICK: 159,
  NETHER_PORTAL: 160,
  NETHER_WART_STAGE_0: 161, // 161~168 지옥 사마귀 0~7단계
  BREWING_STAND: 169,
  // ----- 별무리 군도 재료 -----
  METEOR_ORE: 170,
  STAR_BLOCK: 171,
  STAR_LANTERN: 172,
};

/**
 * 염료 16색 (마인크래프트와 같은 순서·이름). 양털·색유리·염료 아이템이 모두 이 목록으로 만들어진다.
 * id: 아이템 이름에 쓰는 영어 이름, label: 표시 이름, color: 블록 색
 */
export const DYE_COLORS = [
  { id: 'white', label: '흰색', color: 0xf0f0f0 },
  { id: 'orange', label: '주황색', color: 0xf07613 },
  { id: 'magenta', label: '자홍색', color: 0xbd44b3 },
  { id: 'light_blue', label: '하늘색', color: 0x3aafd9 },
  { id: 'yellow', label: '노란색', color: 0xf8c627 },
  { id: 'lime', label: '연두색', color: 0x70b919 },
  { id: 'pink', label: '분홍색', color: 0xed8dac },
  { id: 'gray', label: '회색', color: 0x3e4447 },
  { id: 'light_gray', label: '회백색', color: 0x8e8e86 },
  { id: 'cyan', label: '청록색', color: 0x158991 },
  { id: 'purple', label: '보라색', color: 0x792aac },
  { id: 'blue', label: '파란색', color: 0x35399d },
  { id: 'brown', label: '갈색', color: 0x724728 },
  { id: 'green', label: '초록색', color: 0x546d1b },
  { id: 'red', label: '빨간색', color: 0xa12722 },
  { id: 'black', label: '검은색', color: 0x141519 },
];

/** 색 id → 그 색 양털 아이템 이름 (흰 양털은 예전 저장과 맞추려고 그냥 'wool') */
export function getWoolName(colorId) {
  return colorId === 'white' ? 'wool' : `${colorId}_wool`;
}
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

  // --- 액체: 지나갈 수 있고(헤엄), 조준되지 않으며, 아이템이 아니다 ---
  [BLOCK.WATER]: { name: 'water', label: '물', tiles: { top: 'water', side: 'water', bottom: 'water' }, particleColor: 0x3f76e4, liquid: 'water', isNotItem: true },
  [BLOCK.LAVA]: { name: 'lava', label: '용암', tiles: { top: 'lava', side: 'lava', bottom: 'lava' }, particleColor: 0xff7a1a, liquid: 'lava', isNotItem: true, isGlowing: true },

  // --- 광석·보석 ---
  [BLOCK.DIAMOND_ORE]: { name: 'diamond_ore', label: '다이아몬드 광석', tiles: { top: 'diamond-ore', side: 'diamond-ore', bottom: 'diamond-ore' }, particleColor: 0x5fe3d6 },
  [BLOCK.GOLD_ORE]: { name: 'gold_ore', label: '금광석', tiles: { top: 'gold-ore', side: 'gold-ore', bottom: 'gold-ore' }, particleColor: 0xf2d24a },
  [BLOCK.DIAMOND_BLOCK]: { name: 'diamond_block', label: '다이아몬드 블록', tiles: { top: 'diamond-block', side: 'diamond-block', bottom: 'diamond-block' }, particleColor: 0x7ff0e4 },
  [BLOCK.GOLD_BLOCK]: { name: 'gold_block', label: '금 블록', tiles: { top: 'gold-block', side: 'gold-block', bottom: 'gold-block' }, particleColor: 0xf6d85a },
  [BLOCK.GRAVEL]: { name: 'gravel', label: '자갈', tiles: { top: 'gravel', side: 'gravel', bottom: 'gravel' }, particleColor: 0x8a827c },
  [BLOCK.GLASS]: { name: 'glass', label: '유리', tiles: { top: 'glass', side: 'glass', bottom: 'glass' }, particleColor: 0xd8eef2, isTransparent: true },

  // --- 식물: X자 그림(isCross)으로 그리고 지나갈 수 있다 ---
  [BLOCK.TALL_GRASS]: { name: 'tall_grass', label: '풀', tiles: { top: 'tall-grass', side: 'tall-grass', bottom: 'tall-grass' }, particleColor: 0x5fa83a, isCross: true, isNotItem: true },
  [BLOCK.FLOWER_RED]: { name: 'flower_red', label: '빨간 꽃', tiles: { top: 'flower-red', side: 'flower-red', bottom: 'flower-red' }, particleColor: 0xd8342c, isCross: true },
  [BLOCK.FLOWER_YELLOW]: { name: 'flower_yellow', label: '노란 꽃', tiles: { top: 'flower-yellow', side: 'flower-yellow', bottom: 'flower-yellow' }, particleColor: 0xf2d24a, isCross: true },
  // 해초: 물에 잠긴 식물 (isWaterlogged: 그 칸은 물로도 취급해 헤엄칠 수 있다)
  [BLOCK.SEAGRASS]: { name: 'seagrass', label: '해초', tiles: { top: 'seagrass', side: 'seagrass', bottom: 'seagrass' }, particleColor: 0x3f9a4a, isCross: true, isWaterlogged: true, isNotItem: true },

  // --- 바다 밑 산호 블록 ---
  [BLOCK.CORAL_RED]: { name: 'coral_red', label: '빨간 산호 블록', tiles: { top: 'coral-red', side: 'coral-red', bottom: 'coral-red' }, particleColor: 0xe0483f },
  [BLOCK.CORAL_YELLOW]: { name: 'coral_yellow', label: '노란 산호 블록', tiles: { top: 'coral-yellow', side: 'coral-yellow', bottom: 'coral-yellow' }, particleColor: 0xf0cf3a },
  [BLOCK.CORAL_BLUE]: { name: 'coral_blue', label: '파란 산호 블록', tiles: { top: 'coral-blue', side: 'coral-blue', bottom: 'coral-blue' }, particleColor: 0x3f6fe0 },
  [BLOCK.CORAL_PINK]: { name: 'coral_pink', label: '분홍 산호 블록', tiles: { top: 'coral-pink', side: 'coral-pink', bottom: 'coral-pink' }, particleColor: 0xf08ac0 },

  // --- 사막·보물 ---
  // 선인장: 닿으면 따끔하다 (isPrickly)
  [BLOCK.CACTUS]: { name: 'cactus', label: '선인장', tiles: { top: 'cactus-top', side: 'cactus-side', bottom: 'cactus-top' }, particleColor: 0x4f9a3a, isPrickly: true },
  // 보물 상자: 우클릭하거나 부수면 안의 보물이 쏟아진다 (바다 밑·동굴에 묻혀 있다)
  // --- 생활 블록 ---
  // 상자: 27칸 보관함 (우클릭으로 연다)
  [BLOCK.CHEST]: { name: 'chest', label: '상자', tiles: { top: 'storage-chest-top', side: 'storage-chest-side', front: 'storage-chest-front', bottom: 'storage-chest-top' }, particleColor: 0xb8844a },
  // 침대: 밤에 자면 아침이 되고, 다시 태어나는 자리가 된다
  [BLOCK.BED]: { name: 'bed', label: '침대', tiles: { top: 'bed-top', side: 'bed-side', bottom: 'planks' }, particleColor: 0xc8342c },
  // 횃불: 십자 그림으로 그리고 빛을 낸다 (lightLevel)
  [BLOCK.TORCH]: { name: 'torch', label: '횃불', tiles: { top: 'torch', side: 'torch', bottom: 'torch' }, particleColor: 0xffc04a, isCross: true, lightLevel: CONFIG.TORCH_LIGHT_LEVEL },
  [BLOCK.ENCHANTING_TABLE]: { name: 'enchanting_table', label: '마법 부여대', tiles: { top: 'enchant-top', side: 'enchant-side', bottom: 'obsidian' }, particleColor: 0x5a2a8a, lightLevel: 7 },

  // --- 바이옴 블록 ---
  [BLOCK.ICE]: { name: 'ice', label: '얼음', tiles: { top: 'ice', side: 'ice', bottom: 'ice' }, particleColor: 0xa8d0f8 },
  [BLOCK.SPRUCE_WOOD]: { name: 'spruce_wood', label: '가문비나무 통나무', tiles: { top: 'spruce-wood-top', side: 'spruce-wood-side', bottom: 'spruce-wood-top' }, particleColor: 0x4a3420 },
  [BLOCK.SPRUCE_LEAVES]: { name: 'spruce_leaves', label: '가문비나무 잎', tiles: { top: 'spruce-leaves', side: 'spruce-leaves', bottom: 'spruce-leaves' }, particleColor: 0x3a6a4a, isTransparent: true },
  [BLOCK.JUNGLE_WOOD]: { name: 'jungle_wood', label: '정글나무 통나무', tiles: { top: 'jungle-wood-top', side: 'jungle-wood-side', bottom: 'jungle-wood-top' }, particleColor: 0x7a5a30 },
  [BLOCK.JUNGLE_LEAVES]: { name: 'jungle_leaves', label: '정글나무 잎', tiles: { top: 'jungle-leaves', side: 'jungle-leaves', bottom: 'jungle-leaves' }, particleColor: 0x3f9a2a, isTransparent: true },
  [BLOCK.MELON]: { name: 'melon', label: '수박', tiles: { top: 'melon-top', side: 'melon-side', bottom: 'melon-top' }, particleColor: 0x6aa83a },
  [BLOCK.MYCELIUM]: { name: 'mycelium', label: '균사체', tiles: { top: 'mycelium-top', side: 'mycelium-side', bottom: 'dirt' }, particleColor: 0x8a7a8a },
  [BLOCK.MUSHROOM_CAP]: { name: 'mushroom_cap', label: '큰 버섯 갓', tiles: { top: 'mushroom-cap', side: 'mushroom-cap', bottom: 'mushroom-stem' }, particleColor: 0xc8342c },
  [BLOCK.MUSHROOM_STEM]: { name: 'mushroom_stem', label: '버섯 줄기', tiles: { top: 'mushroom-stem', side: 'mushroom-stem', bottom: 'mushroom-stem' }, particleColor: 0xe8e0d0 },
  [BLOCK.MUSHROOM_RED]: { name: 'mushroom_red', label: '빨간 버섯', tiles: { top: 'mushroom-small', side: 'mushroom-small', bottom: 'mushroom-small' }, particleColor: 0xd8342c, isCross: true },
  [BLOCK.TREASURE_CHEST]: { name: 'treasure_chest', label: '보물 상자', tiles: { top: 'chest-top', side: 'chest-side', front: 'chest-front', bottom: 'chest-top' }, particleColor: 0x9a6a2a, isNotItem: true },
};

// ===== 건축 블록 (정육면체가 아닌 모양) =====
// 블록 하나에 방향 정보를 넣을 자리가 없어서(Uint8Array), 방향·열림·위아래마다 블록 번호를 따로 둔다.
const SHAPE_FACINGS = ['n', 'e', 's', 'w'];
const FACING_LABELS = { n: '북', e: '동', s: '남', w: '서' };
Object.assign(BLOCK_INFO, {
  [BLOCK.OAK_SLAB]: { name: 'oak_slab', label: '참나무 반 블록', tiles: { top: 'planks', side: 'planks', bottom: 'planks' }, particleColor: 0xb48a52, shape: 'slab', ruleName: 'planks' },
  [BLOCK.COBBLESTONE_SLAB]: { name: 'cobblestone_slab', label: '조약돌 반 블록', tiles: { top: 'cobblestone', side: 'cobblestone', bottom: 'cobblestone' }, particleColor: 0x7d7d7d, shape: 'slab', ruleName: 'cobblestone' },
  [BLOCK.OAK_FENCE]: { name: 'oak_fence', label: '참나무 울타리', tiles: { top: 'planks', side: 'planks', bottom: 'planks' }, particleColor: 0xb48a52, shape: 'fence', ruleName: 'planks' },
  [BLOCK.GLASS_PANE]: { name: 'glass_pane', label: '유리판', tiles: { top: 'glass', side: 'glass', bottom: 'glass' }, particleColor: 0xd8eef2, shape: 'pane', ruleName: 'glass', isTransparent: true },
});
SHAPE_FACINGS.forEach((facing, facingIndex) => {
  const stairsFamilies = [
    [BLOCK.OAK_STAIRS, 'oak_stairs', '참나무 계단', 'planks', 0xb48a52],
    [BLOCK.COBBLESTONE_STAIRS, 'cobblestone_stairs', '조약돌 계단', 'cobblestone', 0x7d7d7d],
  ];
  for (const [baseId, family, label, tile, color] of stairsFamilies) {
    BLOCK_INFO[baseId + facingIndex] = {
      name: `${family}_${facing}`, label, tiles: { top: tile, side: tile, bottom: tile }, particleColor: color,
      shape: 'stairs', facing, family, dropItem: family, ruleName: tile, isNotItem: true,
    };
  }
  BLOCK_INFO[BLOCK.LADDER + facingIndex] = {
    name: `ladder_${facing}`, label: '사다리', tiles: { top: 'ladder', side: 'ladder', bottom: 'ladder' }, particleColor: 0x9a6e3e,
    shape: 'ladder', facing, family: 'ladder', dropItem: 'ladder', ruleName: 'ladder', isTransparent: true, isNotItem: true,
  };
  for (const isOpen of [false, true]) {
    for (const isUpper of [false, true]) {
      const doorTile = isUpper ? 'door-upper' : 'door-lower';
      BLOCK_INFO[getDoorBlockId(facing, isOpen, isUpper)] = {
        name: `oak_door_${facing}_${isOpen ? 'open' : 'closed'}_${isUpper ? 'upper' : 'lower'}`,
        label: `참나무 문 (${FACING_LABELS[facing]})`, tiles: { top: 'planks', side: doorTile, bottom: 'planks' }, particleColor: 0x9a6e3e,
        shape: 'door', facing, isOpen, isUpper, family: 'oak_door', dropItem: 'oak_door', ruleName: 'oak_door', isNotItem: true,
      };
    }
  }
});

// ===== 색깔 블록: 양털·색유리 16색 =====
// 색유리(isTranslucent)는 물처럼 반투명 재질로 그려 뒤가 색을 띠고 비쳐 보인다
DYE_COLORS.forEach((dye, colorIndex) => {
  BLOCK_INFO[BLOCK.WOOL + colorIndex] = {
    name: getWoolName(dye.id), label: `${dye.label} 양털`,
    tiles: { top: `wool-${dye.id}`, side: `wool-${dye.id}`, bottom: `wool-${dye.id}` },
    particleColor: dye.color, ruleName: 'wool', dyeColor: dye.id,
  };
  BLOCK_INFO[BLOCK.STAINED_GLASS + colorIndex] = {
    name: `${dye.id}_stained_glass`, label: `${dye.label} 색유리`,
    tiles: { top: `stained-glass-${dye.id}`, side: `stained-glass-${dye.id}`, bottom: `stained-glass-${dye.id}` },
    particleColor: dye.color, ruleName: 'glass', isTransparent: true, isTranslucent: true, dyeColor: dye.id,
  };
});
BLOCK_INFO[BLOCK.FLOWER_BLUE] = {
  name: 'flower_blue', label: '수레국화', tiles: { top: 'flower-blue', side: 'flower-blue', bottom: 'flower-blue' }, particleColor: 0x4a6ae0, isCross: true,
};

// ===== 레드스톤 블록 (동작은 redstone.js) =====
// redstone: 부품 종류, isPowered: 켜진 상태, isAttached: 아래 블록 위에 붙어 있어 받침이 사라지면 함께 부서진다
// isPassable: 몸이 지나갈 수 있다 (가루·레버·버튼·압력판)
BLOCK_INFO[BLOCK.REDSTONE_ORE] = {
  name: 'redstone_ore', label: '레드스톤 광석', tiles: { top: 'redstone-ore', side: 'redstone-ore', bottom: 'redstone-ore' }, particleColor: 0xc8201a,
};
const REDSTONE_PARTS = [
  [BLOCK.REDSTONE_DUST, 'redstone_dust', '레드스톤 가루', 'dust', ['redstone-dust-off', 'redstone-dust-on'], 0xa8140e, 'redstone'],
  [BLOCK.LEVER, 'lever', '레버', 'lever', ['cobblestone', 'cobblestone'], 0x7d7d7d, 'lever'],
  [BLOCK.STONE_BUTTON, 'stone_button', '돌 버튼', 'button', ['stone', 'stone'], 0x8d8d8d, 'stone_button'],
  [BLOCK.PRESSURE_PLATE, 'stone_pressure_plate', '돌 압력판', 'plate', ['stone', 'stone'], 0x8d8d8d, 'stone_pressure_plate'],
  [BLOCK.REDSTONE_LAMP, 'redstone_lamp', '레드스톤 램프', 'lamp', ['redstone-lamp-off', 'redstone-lamp-on'], 0xb87a3a, 'redstone_lamp'],
];
for (const [baseId, name, label, kind, [offTile, onTile], color, itemName] of REDSTONE_PARTS) {
  for (const isPowered of [false, true]) {
    const tile = isPowered ? onTile : offTile;
    BLOCK_INFO[baseId + (isPowered ? 1 : 0)] = {
      name: isPowered ? `${name}_on` : name, label, tiles: { top: tile, side: tile, bottom: tile }, particleColor: color,
      redstone: kind, isPowered, dropItem: itemName, ruleName: name,
      shape: kind === 'lamp' ? undefined : kind, isAttached: kind !== 'lamp', isPassable: kind !== 'lamp',
      // 가루는 아이템 이름이 'redstone' (가루 블록 자체는 아이템이 아니다), 켜진 상태도 아이템이 아니다
      isNotItem: isPowered || kind === 'dust',
      lightLevel: kind === 'lamp' && isPowered ? CONFIG.REDSTONE_LAMP_LIGHT_LEVEL : 0,
    };
  }
}

/** 계단·사다리처럼 방향마다 번호가 있는 블록: 기준 번호 + 방향 → 블록 번호 */
export function getFacingBlockId(baseId, facing) {
  return baseId + SHAPE_FACINGS.indexOf(facing);
}

/** 문 블록 번호: 방향 · 열림 · 위/아래 칸 */
export function getDoorBlockId(facing, isOpen, isUpper) {
  return BLOCK.OAK_DOOR + SHAPE_FACINGS.indexOf(facing) * 4 + (isOpen ? 2 : 0) + (isUpper ? 1 : 0);
}

// 작물 8단계 (밀·당근·감자): 십자 모양 풀(isCrop)로 그리고, 지나갈 수 있으며(통과), 아이템으로는 존재하지 않는다
// 그림은 4가지 (두 단계마다 하나). cropBase: 0단계 블록 번호
const CROP_TYPES = [
  ['wheat', '밀', BLOCK.WHEAT_STAGE_0, 0xd8b84a],
  ['carrot', '당근', BLOCK.CARROT_STAGE_0, 0xf0962a],
  ['potato', '감자', BLOCK.POTATO_STAGE_0, 0xc8a85a],
  // 지옥 사마귀: 영혼 모래 위에만 자란다 (뼛가루가 듣지 않는다)
  ['nether_wart', '지옥 사마귀', BLOCK.NETHER_WART_STAGE_0, 0xa8222a],
];
for (const [cropType, label, cropBase, ripeColor] of CROP_TYPES) {
  for (let stage = 0; stage <= WHEAT_MAX_STAGE; stage++) {
    const tileName = `${cropType.replace('_', '-')}-${Math.floor(stage / 2)}`;
    BLOCK_INFO[cropBase + stage] = {
      // 밀은 예전 저장과 맞추려고 이름을 그대로 둔다
      name: cropType === 'wheat' ? `wheat_stage_${stage}` : `${cropType}_stage_${stage}`,
      label,
      tiles: { top: tileName, side: tileName, bottom: tileName },
      particleColor: stage === WHEAT_MAX_STAGE ? ripeColor : 0x6fae3e,
      isCrop: true,
      isCross: true,
      cropStage: stage,
      cropType,
      cropBase,
    };
  }
}
// 사탕수수: 물가의 모래·흙·잔디 위에 3칸까지 자란다. 종이의 재료
BLOCK_INFO[BLOCK.SUGAR_CANE] = {
  name: 'sugar_cane', label: '사탕수수', tiles: { top: 'sugar-cane', side: 'sugar-cane', bottom: 'sugar-cane' }, particleColor: 0x8ac85a, isCross: true,
};
// 에메랄드 광석: 깊은 돌 속에 한 칸씩 박혀 있다. 주민 거래의 돈(에메랄드)
BLOCK_INFO[BLOCK.EMERALD_ORE] = {
  name: 'emerald_ore', label: '에메랄드 광석', tiles: { top: 'emerald-ore', side: 'emerald-ore', bottom: 'emerald-ore' }, particleColor: 0x2ad86a,
};
// ----- 별무리 군도 블록 (이 게임만의 차원, starfall.js) -----
Object.assign(BLOCK_INFO, {
  [BLOCK.STARSTONE]: { name: 'starstone', label: '별돌', tiles: { top: 'starstone', side: 'starstone', bottom: 'starstone' }, particleColor: 0x6a5a8a },
  [BLOCK.CRYSTAL_GRASS]: { name: 'crystal_grass', label: '수정 이끼', tiles: { top: 'crystal-grass-top', side: 'crystal-grass-side', bottom: 'starstone' }, particleColor: 0x5ad8c8 },
  // 별빛 수정: 스스로 빛나는 블록. 깨면 별 조각이 나온다
  [BLOCK.STAR_CRYSTAL]: { name: 'star_crystal', label: '별빛 수정', tiles: { top: 'star-crystal', side: 'star-crystal', bottom: 'star-crystal' }, particleColor: 0xc8a8ff, lightLevel: 12 },
  // 별빛 관문: 우클릭하면 별무리 군도로 (군도에서는 원래 세상으로) 건너간다
  [BLOCK.STAR_GATE]: { name: 'star_gate', label: '별빛 관문', tiles: { top: 'star-gate-top', side: 'star-gate', bottom: 'obsidian' }, particleColor: 0x8a4ae8, lightLevel: 11 },
});
// ----- 네더 블록 (nether.js) -----
Object.assign(BLOCK_INFO, {
  [BLOCK.NETHERRACK]: { name: 'netherrack', label: '지옥암', tiles: { top: 'netherrack', side: 'netherrack', bottom: 'netherrack' }, particleColor: 0x7a2a26 },
  // 영혼 모래: 밟으면 느려진다. 지옥 사마귀를 심는 흙
  [BLOCK.SOUL_SAND]: { name: 'soul_sand', label: '영혼 모래', tiles: { top: 'soul-sand', side: 'soul-sand', bottom: 'soul-sand' }, particleColor: 0x5a4434 },
  [BLOCK.GLOWSTONE]: { name: 'glowstone', label: '발광석', tiles: { top: 'glowstone', side: 'glowstone', bottom: 'glowstone' }, particleColor: 0xf0d080, lightLevel: 15 },
  [BLOCK.QUARTZ_ORE]: { name: 'quartz_ore', label: '석영 광석', tiles: { top: 'quartz-ore', side: 'quartz-ore', bottom: 'quartz-ore' }, particleColor: 0xe8dcd0 },
  [BLOCK.NETHER_BRICK]: { name: 'nether_brick', label: '지옥 벽돌', tiles: { top: 'nether-brick', side: 'nether-brick', bottom: 'nether-brick' }, particleColor: 0x3a1418 },
  // 지옥문: 흑요석 틀 안에 부싯돌과 부시로 불을 붙이면 생긴다. 들어가 서 있으면 네더로 건너간다
  [BLOCK.NETHER_PORTAL]: {
    name: 'nether_portal', label: '지옥문', tiles: { top: 'nether-portal', side: 'nether-portal', bottom: 'nether-portal' },
    particleColor: 0x8a2ae8, lightLevel: 11, isTranslucent: true, isPassable: true, isNotItem: true,
  },
  // 양조대: 물약을 만든다 (불꽃 가루가 연료)
  [BLOCK.BREWING_STAND]: { name: 'brewing_stand', label: '양조대', tiles: { top: 'brewing-stand-top', side: 'brewing-stand', bottom: 'cobblestone' }, particleColor: 0x8a8a8a, lightLevel: 1, isTransparent: true },
  // ----- 별무리 군도 재료 -----
  // 운석 광석: 섬 깊은 곳에 드물게 박혀 있다. 녹이면 운석 파편
  [BLOCK.METEOR_ORE]: { name: 'meteor_ore', label: '운석 광석', tiles: { top: 'meteor-ore-top', side: 'meteor-ore', bottom: 'meteor-ore-top' }, particleColor: 0x4a3a5a },
  [BLOCK.STAR_BLOCK]: { name: 'star_block', label: '별철 블록', tiles: { top: 'star-block', side: 'star-block', bottom: 'star-block' }, particleColor: 0x9a88d8 },
  [BLOCK.STAR_LANTERN]: { name: 'star_lantern', label: '별빛 등불', tiles: { top: 'star-lantern', side: 'star-lantern', bottom: 'star-lantern' }, particleColor: 0xe8d8ff, lightLevel: 15 },
});

// 흑요석: 용암에 물을 부으면 생긴다. 다이아몬드 곡괭이로만 캘 수 있다
BLOCK_INFO[BLOCK.OBSIDIAN] = {
  name: 'obsidian', label: '흑요석', tiles: { top: 'obsidian', side: 'obsidian', bottom: 'obsidian' }, particleColor: 0x1a0e2a,
};

/** 그 블록이 몸을 막는지 (밀·꽃 같은 식물과 물·용암은 지나갈 수 있어 false) */
export function isBlockSolid(blockId) {
  if (blockId === BLOCK.AIR) {
    return false;
  }
  const info = BLOCK_INFO[blockId];
  // 사다리는 지나갈 수 있다 (붙어서 오르내린다)
  return !info.isCross && !info.liquid && info.shape !== 'ladder' && !info.isPassable;
}

/**
 * 그 칸의 액체 종류: 'water' | 'lava' | null
 * 해초처럼 물에 잠긴 식물 칸도 물로 본다.
 */
export function getBlockLiquid(blockId) {
  const info = BLOCK_INFO[blockId];
  if (!info) {
    return null;
  }
  return info.liquid ?? (info.isWaterlogged ? 'water' : null);
}

/** 그 블록이 내는 빛 (횃불 14, 용암 15, 나머지 0) */
export function getBlockLightLevel(blockId) {
  if (blockId === BLOCK.LAVA) {
    return CONFIG.LAVA_LIGHT_LEVEL;
  }
  return BLOCK_INFO[blockId]?.lightLevel ?? 0;
}

/** 조준(클릭)할 수 있는 블록인지. 공기와 액체는 시선이 지나간다 */
export function isBlockTargetable(blockId) {
  return blockId !== BLOCK.AIR && !BLOCK_INFO[blockId].liquid;
}

/** 그 블록이 뒤를 완전히 가리는지 (가리지 않으면 옆 블록 면을 그려야 한다) */
export function isBlockOpaque(blockId) {
  // 반 블록·계단 같은 모양 블록은 옆 블록을 다 가리지 못한다
  return isBlockSolid(blockId) && !BLOCK_INFO[blockId].isTransparent && !BLOCK_INFO[blockId].shape;
}

// 저장 데이터의 이름('grass')을 블록 번호로 바꾸는 표. 'air'는 부순 칸
export const BLOCK_ID_BY_NAME = { air: BLOCK.AIR };
for (const [id, info] of Object.entries(BLOCK_INFO)) {
  BLOCK_ID_BY_NAME[info.name] = Number(id);
}
