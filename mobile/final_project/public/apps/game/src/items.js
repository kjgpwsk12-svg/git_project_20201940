/**
 * items.js
 * 역할: 모든 아이템(블록·재료·음식·도구·갑옷) 정의, 블록 채굴 규칙, 채굴 시간·공격력·드롭 계산.
 * 사용처: inventory.js, mining 관련 main.js, icons.js, ui 등
 * 의존: config.js
 *
 * 채굴 시간 공식 (마인크래프트 Java 규칙)
 *   속도 = 1 (맨손·안 맞는 도구) 또는 도구 등급 속도 (맞는 도구)
 *   공중에 떠 있으면 속도 ÷ 5
 *   틱당 피해 = 속도 ÷ 단단함 ÷ (수확 가능하면 30, 아니면 100)
 *   틱당 피해 ≥ 1 이면 즉시 파괴, 아니면 필요한 틱 = 올림(1 ÷ 틱당 피해), 1초 = 20틱
 */
import { CONFIG, BLOCK, BLOCK_INFO, WHEAT_MAX_STAGE, DYE_COLORS } from './config.js';
import { EFFECTS } from './effects.js';

const TICKS_PER_SEC = 20;

// ===== 1. 도구 등급과 능력치 =====

/** 도구 등급: 수확 레벨, 채굴 속도, 내구도, 재료 (마인크래프트 값) */
export const TOOL_TIERS = {
  wooden: { label: '나무', level: 0, speed: 2, durability: 59, material: 'planks', color: 0xa8814f },
  stone: { label: '돌', level: 1, speed: 4, durability: 131, material: 'cobblestone', color: 0x8f8f8f },
  iron: { label: '철', level: 2, speed: 6, durability: 250, material: 'iron_ingot', color: 0xdedede },
  diamond: { label: '다이아몬드', level: 3, speed: 8, durability: 1561, material: 'diamond', color: 0x5fe3d6 },
};

/** 도구 종류별 공격력·공격 속도(초당 휘두르기 횟수) — 마인크래프트 Java 1.9+ 값 */
const TOOL_KINDS = {
  sword: { label: '검', damage: { wooden: 4, stone: 5, iron: 6, diamond: 7 }, attackSpeed: { wooden: 1.6, stone: 1.6, iron: 1.6, diamond: 1.6 } },
  axe: { label: '도끼', damage: { wooden: 7, stone: 9, iron: 9, diamond: 9 }, attackSpeed: { wooden: 0.8, stone: 0.8, iron: 0.9, diamond: 1 } },
  pickaxe: { label: '곡괭이', damage: { wooden: 2, stone: 3, iron: 4, diamond: 5 }, attackSpeed: { wooden: 1.2, stone: 1.2, iron: 1.2, diamond: 1.2 } },
  shovel: { label: '삽', damage: { wooden: 2.5, stone: 3.5, iron: 4.5, diamond: 5.5 }, attackSpeed: { wooden: 1, stone: 1, iron: 1, diamond: 1 } },
  hoe: { label: '괭이', damage: { wooden: 1, stone: 1, iron: 1, diamond: 1 }, attackSpeed: { wooden: 1, stone: 2, iron: 3, diamond: 4 } },
};

/** 맨손 (또는 도구가 아닌 아이템을 들었을 때) */
export const HAND_ATTACK = { damage: 1, attackSpeed: 4 };

/**
 * 갑옷 재질별 부위 능력치: 방어력·내구도·방어 강도(toughness) (마인크래프트 값)
 * 방어 강도가 높을수록 큰 피해를 더 잘 막는다. (다이아몬드만 2)
 */
export const ARMOR_MATERIALS = {
  iron: {
    label: '철', material: 'iron_ingot', color: 0xdedede, toughness: 0,
    pieces: { helmet: [2, 165], chestplate: [6, 240], leggings: [5, 225], boots: [2, 195] },
  },
  diamond: {
    label: '다이아몬드', material: 'diamond', color: 0x5fe3d6, toughness: 2,
    pieces: { helmet: [3, 363], chestplate: [8, 528], leggings: [6, 495], boots: [3, 429] },
  },
  // 별철(별무리 군도): 다이아몬드 갑옷 + 별철 주괴로 강화한다 (isUpgrade). 수치는 마인크래프트 네더라이트와 같다.
  // 네 부위를 모두 입으면 낙하 피해를 받지 않는다 (이 게임만의 세트 효과)
  star: {
    label: '별철', material: 'star_ingot', color: 0x9a88d8, toughness: 3, isUpgrade: true,
    pieces: { helmet: [3, 407], chestplate: [8, 592], leggings: [6, 555], boots: [3, 481] },
  },
};
const ARMOR_PIECE_INFO = {
  helmet: { label: '투구', slot: 'head' },
  chestplate: { label: '흉갑', slot: 'chest' },
  leggings: { label: '레깅스', slot: 'legs' },
  boots: { label: '부츠', slot: 'feet' },
};
export const ARMOR_SLOTS = ['head', 'chest', 'legs', 'feet'];
export const ARMOR_SLOT_LABELS = { head: '머리', chest: '몸통', legs: '다리', feet: '발' };

// ===== 2. 아이템 목록 =====

/**
 * 아이템 id → 정의.
 * 공통: label(표시 이름), maxStack(한 칸 최대 개수), icon(icons.js 그림 종류)
 * 선택: blockId(설치 가능), food({hunger, saturation}), tool, armor, fuelSec(화로 연료 시간)
 */
export const ITEMS = {};

for (const [blockId, info] of Object.entries(BLOCK_INFO)) {
  // 자라는 밀은 아이템이 아니다 (씨앗을 심어서만 생긴다)
  if (!info.isCrop && !info.isNotItem) {
    ITEMS[info.name] = { id: info.name, label: info.label, maxStack: CONFIG.MAX_STACK, blockId: Number(blockId) };
  }
}
// 나무 블록은 화로 연료로도 쓸 수 있다 (15초 = 아이템 1.5개)
ITEMS.wood.fuelSec = 15;
ITEMS.planks.fuelSec = 15;
ITEMS.workbench.fuelSec = 15;
// 꽃은 블록처럼 놓지만 정육면체가 아니라 그림으로 보인다 (잔디·흙 위에만 심을 수 있다)
ITEMS.flower_red.isPlant = true;
ITEMS.flower_yellow.isPlant = true;
ITEMS.mushroom_red.isPlant = true;
ITEMS.flower_blue.isPlant = true;
// 양털도 연료가 된다 (마인크래프트: 5초)
for (const dye of DYE_COLORS) {
  ITEMS[dye.id === 'white' ? 'wool' : `${dye.id}_wool`].fuelSec = 5;
}
// 새 나무와 상자도 연료가 된다
ITEMS.spruce_wood.fuelSec = 15;
ITEMS.jungle_wood.fuelSec = 15;
ITEMS.chest.fuelSec = 15;
ITEMS.oak_slab.fuelSec = 7.5;
ITEMS.oak_fence.fuelSec = 15;

// 방향이 있는 건축 블록: 아이템은 하나, 놓을 때 바라보는 방향으로 블록 번호를 고른다 (game.js placeShapedBlock)
Object.assign(ITEMS, {
  oak_stairs: { id: 'oak_stairs', label: '참나무 계단', maxStack: CONFIG.MAX_STACK, blockId: BLOCK.OAK_STAIRS, placeFamily: 'stairs', fuelSec: 15 },
  cobblestone_stairs: { id: 'cobblestone_stairs', label: '조약돌 계단', maxStack: CONFIG.MAX_STACK, blockId: BLOCK.COBBLESTONE_STAIRS, placeFamily: 'stairs' },
  ladder: { id: 'ladder', label: '사다리', maxStack: CONFIG.MAX_STACK, blockId: BLOCK.LADDER, placeFamily: 'ladder', iconTile: 'ladder', fuelSec: 15 },
  oak_door: { id: 'oak_door', label: '참나무 문', maxStack: CONFIG.MAX_STACK, blockId: BLOCK.OAK_DOOR, placeFamily: 'door', iconTile: 'door-icon', fuelSec: 10 },
});
ITEMS.glass_pane.iconTile = 'glass';

Object.assign(ITEMS, {
  stick: { id: 'stick', label: '막대기', maxStack: CONFIG.MAX_STACK, icon: 'stick', fuelSec: 5 },
  coal: { id: 'coal', label: '석탄', maxStack: CONFIG.MAX_STACK, icon: 'coal', fuelSec: 80 },
  charcoal: { id: 'charcoal', label: '숯', maxStack: CONFIG.MAX_STACK, icon: 'charcoal', fuelSec: 80 },
  iron_ingot: { id: 'iron_ingot', label: '철괴', maxStack: CONFIG.MAX_STACK, icon: 'ingot', color: 0xdedede },
  gold_ingot: { id: 'gold_ingot', label: '금괴', maxStack: CONFIG.MAX_STACK, icon: 'ingot', color: 0xf2cf3a },
  diamond: { id: 'diamond', label: '다이아몬드', maxStack: CONFIG.MAX_STACK, icon: 'gem', color: 0x5fe3d6 },
  // 에메랄드: 주민 거래의 돈
  emerald: { id: 'emerald', label: '에메랄드', maxStack: CONFIG.MAX_STACK, icon: 'gem', color: 0x2ad86a },
  ink_sac: { id: 'ink_sac', label: '먹물 주머니', maxStack: CONFIG.MAX_STACK, icon: 'inkSac' },
  // 양동이: 물을 뜨고 붓는다 (물 양동이는 1개씩만)
  bucket: { id: 'bucket', label: '양동이', maxStack: 16, icon: 'bucket', color: 0xcfcfcf },
  water_bucket: { id: 'water_bucket', label: '물 양동이', maxStack: 1, icon: 'bucket', color: 0xcfcfcf, liquidColor: 0x3f76e4 },
  // 농사: 씨앗은 경작지 위에만 심을 수 있다
  wheat_seeds: { id: 'wheat_seeds', label: '밀 씨앗', maxStack: CONFIG.MAX_STACK, icon: 'seeds', plantsBlock: BLOCK.WHEAT_STAGE_0 },
  wheat: { id: 'wheat', label: '밀', maxStack: CONFIG.MAX_STACK, icon: 'wheat' },
  // 음식: 배고픔 회복량·포화도 (마인크래프트 값)
  apple: { id: 'apple', label: '사과', maxStack: CONFIG.MAX_STACK, icon: 'apple', food: { hunger: 4, saturation: 2.4 } },
  berries: { id: 'berries', label: '산딸기', maxStack: CONFIG.MAX_STACK, icon: 'berries', food: { hunger: 2, saturation: 0.4 } },
  bread: { id: 'bread', label: '빵', maxStack: CONFIG.MAX_STACK, icon: 'bread', food: { hunger: 5, saturation: 6 } },
  raw_pork: { id: 'raw_pork', label: '생 멧돼지 고기', maxStack: CONFIG.MAX_STACK, icon: 'meat', color: 0xe8848a, food: { hunger: 3, saturation: 1.8 } },
  cooked_pork: { id: 'cooked_pork', label: '구운 멧돼지 고기', maxStack: CONFIG.MAX_STACK, icon: 'meat', color: 0xa8643a, food: { hunger: 8, saturation: 12.8 } },
  raw_chicken: { id: 'raw_chicken', label: '생닭', maxStack: CONFIG.MAX_STACK, icon: 'drumstick', color: 0xf2c4b0, food: { hunger: 2, saturation: 1.2 } },
  cooked_chicken: { id: 'cooked_chicken', label: '구운 닭', maxStack: CONFIG.MAX_STACK, icon: 'drumstick', color: 0xc8843e, food: { hunger: 6, saturation: 7.2 } },
  rotten_flesh: { id: 'rotten_flesh', label: '썩은 고기', maxStack: CONFIG.MAX_STACK, icon: 'flesh', food: { hunger: 4, saturation: 0.8 } },
  raw_fish: { id: 'raw_fish', label: '생선', maxStack: CONFIG.MAX_STACK, icon: 'fish', color: 0x8fb0c8, food: { hunger: 2, saturation: 0.4 } },
  cooked_fish: { id: 'cooked_fish', label: '구운 생선', maxStack: CONFIG.MAX_STACK, icon: 'fish', color: 0xc8935a, food: { hunger: 5, saturation: 6 } },
  // ----- 생활 업데이트 -----
  bow: { id: 'bow', label: '활', maxStack: 1, icon: 'bow', ranged: { durability: 384 } },
  arrow: { id: 'arrow', label: '화살', maxStack: CONFIG.MAX_STACK, icon: 'arrow' },
  shield: { id: 'shield', label: '방패', maxStack: 1, icon: 'shield', isShield: true },
  boat: { id: 'boat', label: '보트', maxStack: 1, icon: 'boat' },
  fishing_rod: { id: 'fishing_rod', label: '낚싯대', maxStack: 1, icon: 'fishingRod' },
  string: { id: 'string', label: '실', maxStack: CONFIG.MAX_STACK, icon: 'string' },
  bone: { id: 'bone', label: '뼈', maxStack: CONFIG.MAX_STACK, icon: 'bone' },
  gunpowder: { id: 'gunpowder', label: '화약', maxStack: CONFIG.MAX_STACK, icon: 'gunpowder' },
  feather: { id: 'feather', label: '깃털', maxStack: CONFIG.MAX_STACK, icon: 'feather' },
  flint: { id: 'flint', label: '부싯돌', maxStack: CONFIG.MAX_STACK, icon: 'flint' },
  raw_mutton: { id: 'raw_mutton', label: '생 양고기', maxStack: CONFIG.MAX_STACK, icon: 'meat', color: 0xe8848a, food: { hunger: 2, saturation: 1.2 } },
  cooked_mutton: { id: 'cooked_mutton', label: '구운 양고기', maxStack: CONFIG.MAX_STACK, icon: 'meat', color: 0x9a5a32, food: { hunger: 6, saturation: 9.6 } },
  melon_slice: { id: 'melon_slice', label: '수박 조각', maxStack: CONFIG.MAX_STACK, icon: 'melonSlice', food: { hunger: 2, saturation: 1.2 } },
  // 황금 사과: 먹으면 재생 II(5초)와 흡수(하트 2칸, 2분) — 마인크래프트 값
  golden_apple: { id: 'golden_apple', label: '황금 사과', maxStack: CONFIG.MAX_STACK, icon: 'goldenApple', color: 0xf2cf3a, food: { hunger: 4, saturation: 9.6, isGolden: true } },
});

// ----- 색깔 업데이트: 염료 16색, 뼛가루, 코코아 콩, 가위 -----
// 염료는 양털·유리를 물들이고, 양에게 우클릭하면 양털 색이 바뀐다
for (const dye of DYE_COLORS) {
  ITEMS[`${dye.id}_dye`] = { id: `${dye.id}_dye`, label: `${dye.label} 염료`, maxStack: CONFIG.MAX_STACK, icon: 'dye', color: dye.color, dyeColor: dye.id };
}
Object.assign(ITEMS, {
  // 뼛가루: 흰 염료 재료이자 비료 (밀을 2~5단계 자라게 한다)
  bone_meal: { id: 'bone_meal', label: '뼛가루', maxStack: CONFIG.MAX_STACK, icon: 'boneMeal' },
  cocoa_beans: { id: 'cocoa_beans', label: '코코아 콩', maxStack: CONFIG.MAX_STACK, icon: 'cocoaBeans' },
  // 가위: 양털 깎기 (내구도 238, 마인크래프트 값). 양털 블록도 빨리 캔다
  shears: { id: 'shears', label: '가위', maxStack: 1, icon: 'shears', color: 0xdedede, isShears: true },
});

// ----- 농사 업데이트 (음식 수치는 마인크래프트 값) -----
Object.assign(ITEMS, {
  carrot: { id: 'carrot', label: '당근', maxStack: CONFIG.MAX_STACK, icon: 'carrot', food: { hunger: 3, saturation: 3.6 }, plantsBlock: BLOCK.CARROT_STAGE_0 },
  potato: { id: 'potato', label: '감자', maxStack: CONFIG.MAX_STACK, icon: 'potato', color: 0xc8a85a, food: { hunger: 1, saturation: 0.6 }, plantsBlock: BLOCK.POTATO_STAGE_0 },
  baked_potato: { id: 'baked_potato', label: '구운 감자', maxStack: CONFIG.MAX_STACK, icon: 'potato', color: 0xd8a03a, food: { hunger: 5, saturation: 6 } },
  raw_beef: { id: 'raw_beef', label: '생 소고기', maxStack: CONFIG.MAX_STACK, icon: 'meat', color: 0xd8544a, food: { hunger: 3, saturation: 1.8 } },
  cooked_beef: { id: 'cooked_beef', label: '스테이크', maxStack: CONFIG.MAX_STACK, icon: 'meat', color: 0x8a4a2a, food: { hunger: 8, saturation: 12.8 } },
  leather: { id: 'leather', label: '가죽', maxStack: CONFIG.MAX_STACK, icon: 'leather' },
  paper: { id: 'paper', label: '종이', maxStack: CONFIG.MAX_STACK, icon: 'paper' },
  book: { id: 'book', label: '책', maxStack: CONFIG.MAX_STACK, icon: 'book' },
  // 우유: 마시면 몸에 걸린 효과(재생·흡수)가 사라지고 빈 양동이가 남는다
  milk_bucket: { id: 'milk_bucket', label: '우유 양동이', maxStack: 1, icon: 'bucket', color: 0xcfcfcf, liquidColor: 0xf4f4f0, food: { hunger: 0, saturation: 0, isMilk: true } },
});
ITEMS.sugar_cane.isSugarCane = true;

// ----- 별무리 군도 -----
Object.assign(ITEMS, {
  star_shard: { id: 'star_shard', label: '별 조각', maxStack: CONFIG.MAX_STACK, icon: 'shard', color: 0xc8a8ff },
  // 별의 심장: 수정 골렘을 쓰러뜨리면 나온다
  star_core: { id: 'star_core', label: '별의 심장', maxStack: CONFIG.MAX_STACK, icon: 'starCore', color: 0xd8b8ff },
  // 별빛 검: 다이아몬드 검 + 별의 심장. 공격력 8, 내구도 2031 (마인크래프트 네더라이트 검과 같은 수치)
  star_sword: {
    id: 'star_sword', label: '별빛 검', maxStack: 1, icon: 'sword', color: 0xb898f0,
    tool: { kind: 'sword', tier: 'star', level: 4, speed: 9, durability: 2031, damage: 8, attackSpeed: 1.6 },
  },
});

// ----- 별무리 군도 재료와 별철 도구 -----
Object.assign(ITEMS, {
  // 운석 광석을 녹이면 운석 파편, 파편 4 + 별 조각 4 = 별철 주괴
  meteor_scrap: { id: 'meteor_scrap', label: '운석 파편', maxStack: CONFIG.MAX_STACK, icon: 'scrap', color: 0x5a4a6a },
  star_ingot: { id: 'star_ingot', label: '별철 주괴', maxStack: CONFIG.MAX_STACK, icon: 'ingot', color: 0x9a88d8 },
});
// 별철 도구: 다이아몬드 도구 + 별철 주괴 (마인크래프트 네더라이트 도구와 같은 수치: 속도 9, 내구도 2031)
const STAR_TOOLS = { pickaxe: [6, 1.2, '곡괭이'], axe: [10, 1, '도끼'], shovel: [6.5, 1, '삽'], hoe: [1, 4, '괭이'] };
for (const [kind, [damage, attackSpeed, label]] of Object.entries(STAR_TOOLS)) {
  ITEMS[`star_${kind}`] = {
    id: `star_${kind}`, label: `별철 ${label}`, maxStack: 1, icon: kind, color: 0x9a88d8,
    tool: { kind, tier: 'star', level: 4, speed: 9, durability: 2031, damage, attackSpeed },
  };
}

// ----- 네더 -----
Object.assign(ITEMS, {
  // 부싯돌과 부시: 흑요석 틀 안쪽을 우클릭하면 지옥문이 열린다 (64번 쓰면 부서진다)
  flint_and_steel: { id: 'flint_and_steel', label: '부싯돌과 부시', maxStack: 1, icon: 'flintSteel', isFireStarter: true },
  // 불꽃 막대: 불꽃 정령이 떨어뜨린다. 양조대 재료, 연료로 120초
  flame_rod: { id: 'flame_rod', label: '불꽃 막대', maxStack: CONFIG.MAX_STACK, icon: 'rod', color: 0xf0b030, fuelSec: 120 },
  flame_powder: { id: 'flame_powder', label: '불꽃 가루', maxStack: CONFIG.MAX_STACK, icon: 'powder', color: 0xf0a020 },
  magma_cream: { id: 'magma_cream', label: '마그마 크림', maxStack: CONFIG.MAX_STACK, icon: 'magmaCream' },
  gold_nugget: { id: 'gold_nugget', label: '금 조각', maxStack: CONFIG.MAX_STACK, icon: 'nugget', color: 0xf2cf3a },
  quartz: { id: 'quartz', label: '석영', maxStack: CONFIG.MAX_STACK, icon: 'quartz' },
  glowstone_dust: { id: 'glowstone_dust', label: '발광 가루', maxStack: CONFIG.MAX_STACK, icon: 'powder', color: 0xf0d870 },
  // 지옥 사마귀: 영혼 모래에 심는다. 모든 물약의 시작
  nether_wart: { id: 'nether_wart', label: '지옥 사마귀', maxStack: CONFIG.MAX_STACK, icon: 'wart', plantsBlock: BLOCK.NETHER_WART_STAGE_0, plantsOn: BLOCK.SOUL_SAND },
  // 물약 재료 (마인크래프트와 같은 재료)
  sugar: { id: 'sugar', label: '설탕', maxStack: CONFIG.MAX_STACK, icon: 'powder', color: 0xf8f8f8 },
  golden_carrot: { id: 'golden_carrot', label: '황금 당근', maxStack: CONFIG.MAX_STACK, icon: 'carrot', color: 0xf2cf3a, food: { hunger: 6, saturation: 14.4 } },
  glistering_melon: { id: 'glistering_melon', label: '반짝이는 수박', maxStack: CONFIG.MAX_STACK, icon: 'melonSlice', isGlistering: true },
  glass_bottle: { id: 'glass_bottle', label: '유리병', maxStack: CONFIG.MAX_STACK, icon: 'bottle' },
  // 마실 수 있는 병: food.potion 이 효과. 다 마시면 유리병이 남는다
  water_bottle: { id: 'water_bottle', label: '물병', maxStack: 1, icon: 'potion', color: 0x3f76e4, food: { hunger: 0, saturation: 0, isDrink: true } },
  awkward_potion: { id: 'awkward_potion', label: '어색한 물약', maxStack: 1, icon: 'potion', color: 0x5a6ad8, food: { hunger: 0, saturation: 0, isDrink: true } },
});
for (const [effectId, effect] of Object.entries(EFFECTS)) {
  ITEMS[`potion_${effectId}`] = {
    id: `potion_${effectId}`, label: `${effect.label}의 물약`, maxStack: 1, icon: 'potion', color: effect.color,
    food: { hunger: 0, saturation: 0, isDrink: true, potion: effectId },
  };
}

// ----- 레드스톤 업데이트 -----
Object.assign(ITEMS, {
  // 레드스톤 가루: 바닥에 뿌리면 신호를 전하는 줄이 된다
  redstone: { id: 'redstone', label: '레드스톤 가루', maxStack: CONFIG.MAX_STACK, icon: 'redstone', blockId: BLOCK.REDSTONE_DUST },
});
ITEMS.lever.iconTile = 'lever-icon';
ITEMS.stone_button.iconTile = 'button-icon';
ITEMS.stone_pressure_plate.iconTile = 'plate-icon';

for (const [tierId, tier] of Object.entries(TOOL_TIERS)) {
  for (const [kind, stats] of Object.entries(TOOL_KINDS)) {
    const itemId = `${tierId}_${kind}`;
    ITEMS[itemId] = {
      id: itemId,
      label: `${tier.label} ${stats.label}`,
      maxStack: 1,
      icon: kind,
      color: tier.color,
      tool: {
        kind,
        tier: tierId,
        level: tier.level,
        speed: tier.speed,
        durability: tier.durability,
        damage: stats.damage[tierId],
        attackSpeed: stats.attackSpeed[tierId],
      },
      // 나무 도구는 연료로 쓸 수 있다
      fuelSec: tierId === 'wooden' ? 10 : undefined,
    };
  }
}

for (const [materialId, material] of Object.entries(ARMOR_MATERIALS)) {
  for (const [piece, [armorPoints, durability]] of Object.entries(material.pieces)) {
    const itemId = `${materialId}_${piece}`;
    const pieceInfo = ARMOR_PIECE_INFO[piece];
    ITEMS[itemId] = {
      id: itemId,
      label: `${material.label} ${pieceInfo.label}`,
      maxStack: 1,
      icon: piece,
      color: material.color,
      armor: { slot: pieceInfo.slot, armor: armorPoints, toughness: material.toughness, durability },
    };
  }
}

/**
 * 아이템 정의를 돌려준다. 없는 id 면 undefined (저장 데이터 검증용)
 * @param {string} itemId
 */
export function getItem(itemId) {
  return ITEMS[itemId];
}

/** 아이템의 최대 내구도 (도구·갑옷이 아니면 0) */
export function getMaxDurability(itemId) {
  const item = ITEMS[itemId];
  return item?.tool?.durability ?? item?.armor?.durability ?? item?.ranged?.durability ?? DURABILITY_EXTRA[itemId] ?? 0;
}

// 도구·갑옷이 아니지만 닳는 아이템 (마인크래프트 값)
const DURABILITY_EXTRA = { shield: CONFIG.SHIELD_DURABILITY, fishing_rod: 64, shears: 238, flint_and_steel: 64 };

// ===== 3. 블록 채굴 규칙 =====

/**
 * 블록 이름 → 단단함(hardness), 잘 맞는 도구(tool), 필요한 수확 레벨(harvestLevel, 없으면 맨손 가능)
 * 단단함은 마인크래프트 Java 값. 수확 레벨: 0=나무 이상, 1=돌 이상, 2=철 이상
 */
const BLOCK_RULES = {
  grass: { hardness: 0.6, tool: 'shovel' },
  dirt: { hardness: 0.5, tool: 'shovel' },
  sand: { hardness: 0.5, tool: 'shovel' },
  snow: { hardness: 0.2, tool: 'shovel', harvestLevel: 0 },
  leaves: { hardness: 0.2, tool: 'hoe' },
  farmland: { hardness: 0.6, tool: 'shovel' },
  wood: { hardness: 2, tool: 'axe' },
  planks: { hardness: 2, tool: 'axe' },
  workbench: { hardness: 2.5, tool: 'axe' },
  stone: { hardness: 1.5, tool: 'pickaxe', harvestLevel: 0 },
  cobblestone: { hardness: 2, tool: 'pickaxe', harvestLevel: 0 },
  brick: { hardness: 2, tool: 'pickaxe', harvestLevel: 0 },
  coal_ore: { hardness: 3, tool: 'pickaxe', harvestLevel: 0 },
  iron_ore: { hardness: 3, tool: 'pickaxe', harvestLevel: 1 },
  furnace: { hardness: 3.5, tool: 'pickaxe', harvestLevel: 0 },
  // 금·다이아몬드는 철 곡괭이 이상이어야 얻는다
  gold_ore: { hardness: 3, tool: 'pickaxe', harvestLevel: 2 },
  diamond_ore: { hardness: 3, tool: 'pickaxe', harvestLevel: 2 },
  gold_block: { hardness: 3, tool: 'pickaxe', harvestLevel: 2 },
  diamond_block: { hardness: 5, tool: 'pickaxe', harvestLevel: 2 },
  gravel: { hardness: 0.6, tool: 'shovel' },
  glass: { hardness: 0.3, tool: null },
  emerald_ore: { hardness: 3, tool: 'pickaxe', harvestLevel: 2 },
  starstone: { hardness: 1.5, tool: 'pickaxe', harvestLevel: 0 },
  crystal_grass: { hardness: 0.6, tool: 'shovel' },
  star_crystal: { hardness: 0.3, tool: null },
  star_gate: { hardness: 5, tool: 'pickaxe', harvestLevel: 2 },
  // 네더 (마인크래프트 값)
  netherrack: { hardness: 0.4, tool: 'pickaxe', harvestLevel: 0 },
  soul_sand: { hardness: 0.5, tool: 'shovel' },
  glowstone: { hardness: 0.3, tool: null },
  quartz_ore: { hardness: 3, tool: 'pickaxe', harvestLevel: 0 },
  nether_brick: { hardness: 2, tool: 'pickaxe', harvestLevel: 0 },
  nether_portal: { hardness: 0, tool: null },
  brewing_stand: { hardness: 0.5, tool: 'pickaxe', harvestLevel: 0 },
  // 별무리 군도 재료: 운석 광석은 다이아몬드 곡괭이 이상 (마인크래프트 고대 잔해와 같은 단단함)
  meteor_ore: { hardness: 30, tool: 'pickaxe', harvestLevel: 3 },
  star_block: { hardness: 50, tool: 'pickaxe', harvestLevel: 3 },
  star_lantern: { hardness: 0.3, tool: null },
  // 흑요석: 다이아몬드 곡괭이로만 (마인크래프트 값)
  obsidian: { hardness: 50, tool: 'pickaxe', harvestLevel: 3 },
  // 레드스톤 (마인크래프트 값). 광석은 철 곡괭이 이상
  redstone_ore: { hardness: 3, tool: 'pickaxe', harvestLevel: 2 },
  redstone_dust: { hardness: 0, tool: null },
  lever: { hardness: 0.5, tool: null },
  stone_button: { hardness: 0.5, tool: 'pickaxe' },
  stone_pressure_plate: { hardness: 0.5, tool: 'pickaxe', harvestLevel: 0 },
  redstone_lamp: { hardness: 0.3, tool: null },
  // 양털: 가위로 캐면 빠르다 (가위 속도 5, 마인크래프트 값)
  wool: { hardness: 0.8, tool: 'shears' },
  cactus: { hardness: 0.4, tool: null },
  treasure_chest: { hardness: 2.5, tool: 'axe' },
  coral_red: { hardness: 1.5, tool: 'pickaxe', harvestLevel: 0 },
  coral_yellow: { hardness: 1.5, tool: 'pickaxe', harvestLevel: 0 },
  coral_blue: { hardness: 1.5, tool: 'pickaxe', harvestLevel: 0 },
  coral_pink: { hardness: 1.5, tool: 'pickaxe', harvestLevel: 0 },
  // 생활·바이옴 업데이트
  chest: { hardness: 2.5, tool: 'axe' },
  bed: { hardness: 0.2, tool: null },
  enchanting_table: { hardness: 5, tool: 'pickaxe', harvestLevel: 0 },
  ice: { hardness: 0.5, tool: 'pickaxe' },
  spruce_wood: { hardness: 2, tool: 'axe' },
  jungle_wood: { hardness: 2, tool: 'axe' },
  spruce_leaves: { hardness: 0.2, tool: 'hoe' },
  jungle_leaves: { hardness: 0.2, tool: 'hoe' },
  melon: { hardness: 1, tool: 'axe' },
  mycelium: { hardness: 0.6, tool: 'shovel' },
  mushroom_cap: { hardness: 0.2, tool: 'axe' },
  mushroom_stem: { hardness: 0.2, tool: 'axe' },
  ladder: { hardness: 0.4, tool: 'axe' },
  oak_door: { hardness: 3, tool: 'axe' },
};
// 물속에서 캐면 5배 느리다 (마인크래프트: 물갈퀴 마법 없이)
const UNDERWATER_MINING_PENALTY = 5;
// 검은 나뭇잎 같은 식물만 1.5배 빠르게 벤다
const SWORD_PLANT_SPEED = 1.5;
const SHEARS_WOOL_SPEED = 5;
const SHEARS_LEAVES_SPEED = 15;
// 공중에서는 5배 느리게 캔다
const AIRBORNE_MINING_PENALTY = 5;

// 밀·꽃·풀 같은 식물은 단단함 0: 무엇으로든 즉시 부서진다
const CROP_RULE = { hardness: 0, tool: null };

function getBlockRule(blockId) {
  const info = BLOCK_INFO[blockId];
  // 모양 블록은 재료 블록(판자·조약돌)의 규칙을 그대로 쓴다 (ruleName)
  return info.isCross ? CROP_RULE : BLOCK_RULES[info.ruleName ?? info.name];
}

/**
 * 들고 있는 아이템으로 블록을 "수확"(아이템을 얻음)할 수 있는지.
 * @param {number} blockId
 * @param {object|null} heldItem - ITEMS 정의 (맨손이면 null)
 */
export function canHarvestBlock(blockId, heldItem) {
  const rule = getBlockRule(blockId);
  if (rule.harvestLevel === undefined) {
    return true;
  }
  return heldItem?.tool?.kind === rule.tool && heldItem.tool.level >= rule.harvestLevel;
}

/** 들고 있는 도구가 이 블록에 잘 맞는 도구인지 (도구 내구도 계산에도 쓴다) */
export function isPreferredTool(blockId, heldItem) {
  const ruleTool = getBlockRule(blockId).tool;
  if (heldItem?.isShears) {
    return ruleTool === 'shears' || ruleTool === 'hoe';
  }
  return Boolean(heldItem?.tool) && heldItem.tool.kind === ruleTool;
}

/**
 * 블록을 캐는 데 걸리는 시간(초). 0 이면 즉시 파괴.
 * @param {number} blockId
 * @param {object|null} heldItem
 * @param {boolean} isOnGround - 공중이면 5배 느려진다
 */
export function getMiningTimeSec(blockId, heldItem, isOnGround, isUnderwater = false) {
  const rule = getBlockRule(blockId);
  if (rule.hardness === 0) {
    return 0;
  }
  let speed = 1;
  if (isPreferredTool(blockId, heldItem)) {
    // 가위: 양털 5배, 나뭇잎 15배 (마인크래프트 값)
    speed = heldItem.isShears ? (getBlockRule(blockId).tool === 'shears' ? SHEARS_WOOL_SPEED : SHEARS_LEAVES_SPEED) : heldItem.tool.speed;
  } else if (heldItem?.tool?.kind === 'sword' && BLOCK_INFO[blockId].name === 'leaves') {
    speed = SWORD_PLANT_SPEED;
  }
  if (!isOnGround) {
    speed /= AIRBORNE_MINING_PENALTY;
  }
  if (isUnderwater) {
    speed /= UNDERWATER_MINING_PENALTY;
  }
  const damagePerTick = speed / rule.hardness / (canHarvestBlock(blockId, heldItem) ? 30 : 100);
  if (damagePerTick >= 1) {
    return 0;
  }
  return Math.ceil(1 / damagePerTick) / TICKS_PER_SEC;
}

/**
 * 블록을 부쉈을 때 나오는 아이템 목록.
 * @param {number} blockId
 * @param {object|null} heldItem
 * @returns {{itemId: string, count: number}[]}
 */
export function getBlockDrops(blockId, heldItem) {
  if (!canHarvestBlock(blockId, heldItem)) {
    return [];
  }
  const info = BLOCK_INFO[blockId];
  if (info.isCrop) {
    const isRipe = info.cropStage === WHEAT_MAX_STAGE;
    if (info.cropType !== 'wheat') {
      // 당근·감자: 다 자라면 2~5개, 덜 자라면 1개 (마인크래프트와 같음)
      return [{ itemId: info.cropType, count: isRipe ? 2 + Math.floor(Math.random() * 4) : 1 }];
    }
    // 다 자란 밀: 밀 1 + 씨앗 1~3, 덜 자란 밀: 씨앗 1
    return isRipe
      ? [{ itemId: 'wheat', count: 1 }, { itemId: 'wheat_seeds', count: 1 + Math.floor(Math.random() * 3) }]
      : [{ itemId: 'wheat_seeds', count: 1 }];
  }
  // 색유리는 유리처럼 깨지면 사라진다
  if (info.isTranslucent) {
    return [];
  }
  const name = info.name;
  switch (name) {
    case 'grass': {
      // 이 게임에는 키 큰 풀이 없어서, 잔디 블록에서 씨앗(12.5%)과 산딸기(5%)가 나온다
      const drops = [{ itemId: 'dirt', count: 1 }];
      if (Math.random() < 0.125) {
        drops.push({ itemId: 'wheat_seeds', count: 1 });
      }
      if (Math.random() < 0.05) {
        drops.push({ itemId: 'berries', count: 1 });
      }
      return drops;
    }
    case 'farmland':
      return [{ itemId: 'dirt', count: 1 }];
    case 'stone':
      return [{ itemId: 'cobblestone', count: 1 }];
    case 'coal_ore':
      return [{ itemId: 'coal', count: 1 }];
    case 'diamond_ore':
      return [{ itemId: 'diamond', count: 1 }];
    case 'crystal_grass':
      return [{ itemId: 'starstone', count: 1 }];
    case 'star_crystal':
      // 별 조각 2~4개 (마인크래프트 발광석처럼)
      return [{ itemId: 'star_shard', count: 2 + Math.floor(Math.random() * 3) }];
    case 'emerald_ore':
      return [{ itemId: 'emerald', count: 1 }];
    case 'glowstone':
      // 발광 가루 2~4개 (마인크래프트와 같음)
      return [{ itemId: 'glowstone_dust', count: 2 + Math.floor(Math.random() * 3) }];
    case 'quartz_ore':
      return [{ itemId: 'quartz', count: 1 }];
    case 'redstone_ore':
      // 레드스톤 가루 4~5개 (마인크래프트와 같음)
      return [{ itemId: 'redstone', count: 4 + Math.floor(Math.random() * 2) }];
    case 'tall_grass':
      // 풀: 12.5% 확률로 밀 씨앗 (마인크래프트와 같음)
      return Math.random() < 0.125 ? [{ itemId: 'wheat_seeds', count: 1 }] : [];
    case 'seagrass':
    case 'glass':
      // 유리는 깨지면 사라진다 (마인크래프트와 같음)
      return [];
    case 'treasure_chest':
      return rollTreasureLoot();
    case 'gravel':
      // 자갈: 10% 확률로 부싯돌 (마인크래프트와 같음)
      return [{ itemId: Math.random() < 0.1 ? 'flint' : 'gravel', count: 1 }];
    case 'ice':
    case 'glass_pane':
      // 얼음·유리판은 깨면 사라진다 (마인크래프트와 같음)
      return [];
    case 'mycelium':
      return [{ itemId: 'dirt', count: 1 }];
    case 'melon':
      // 수박: 조각 3~7개
      return [{ itemId: 'melon_slice', count: 3 + Math.floor(Math.random() * 5) }];
    case 'mushroom_cap':
      // 큰 버섯 갓: 0~2개의 작은 버섯
      return [{ itemId: 'mushroom_red', count: Math.floor(Math.random() * 3) }];
    case 'spruce_leaves':
    case 'jungle_leaves': {
      if (heldItem?.isShears) {
        return [{ itemId: name, count: 1 }];
      }
      const drops = Math.random() < 0.04 ? [{ itemId: 'stick', count: 1 + Math.floor(Math.random() * 2) }] : [];
      // 코코아 콩: 이 게임에서는 정글나무 잎에서 가끔 나온다 (마인크래프트는 정글나무 줄기에 열린다)
      if (name === 'jungle_leaves' && Math.random() < CONFIG.COCOA_DROP_CHANCE) {
        drops.push({ itemId: 'cocoa_beans', count: 1 });
      }
      return drops;
    }
    case 'leaves': {
      // 나뭇잎 블록 자체는 나오지 않고, 가끔 막대기·사과가 나온다
      const drops = [];
      if (heldItem?.isShears) {
        // 가위로 자르면 나뭇잎 블록 그대로 (마인크래프트와 같음)
        return [{ itemId: 'leaves', count: 1 }];
      }
      if (Math.random() < 0.05) {
        drops.push({ itemId: 'apple', count: 1 });
      }
      if (Math.random() < 0.04) {
        drops.push({ itemId: 'stick', count: 1 + Math.floor(Math.random() * 2) });
      }
      return drops;
    }
    default:
      // 방향이 있는 블록(계단·사다리·문)은 공통 아이템으로 돌아온다
      return [{ itemId: info.dropItem ?? name, count: 1 }];
  }
}

/**
 * 보물 상자 안의 보물을 무작위로 정한다. 항상 2가지 이상 나온다.
 * 다이아몬드를 바다·동굴 탐험으로도 얻을 수 있게 해 준다.
 */
export function rollTreasureLoot() {
  const table = [
    { itemId: 'iron_ingot', chance: 0.7, min: 1, max: 4 },
    { itemId: 'gold_ingot', chance: 0.5, min: 1, max: 3 },
    { itemId: 'diamond', chance: 0.35, min: 1, max: 2 },
    { itemId: 'golden_apple', chance: 0.15, min: 1, max: 1 },
    { itemId: 'bread', chance: 0.5, min: 2, max: 4 },
    { itemId: 'coal', chance: 0.5, min: 3, max: 8 },
    { itemId: 'cooked_fish', chance: 0.4, min: 2, max: 5 },
  ];
  const loot = table
    .filter((entry) => Math.random() < entry.chance)
    .map((entry) => ({ itemId: entry.itemId, count: entry.min + Math.floor(Math.random() * (entry.max - entry.min + 1)) }));
  while (loot.length < 2) {
    loot.push({ itemId: 'iron_ingot', count: 2 });
  }
  return loot;
}

/**
 * 들고 있는 아이템의 공격력과 공격 쿨다운(초).
 * 쿨다운 = 1 ÷ 공격 속도 (맨손 0.25초, 검 0.625초, 도끼 약 1.1~1.25초)
 */
export function getAttackStats(heldItem) {
  const stats = heldItem?.tool ?? HAND_ATTACK;
  return { damage: stats.damage, cooldownSec: 1 / stats.attackSpeed };
}
