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
import { CONFIG, BLOCK, BLOCK_INFO, WHEAT_MAX_STAGE } from './config.js';

const TICKS_PER_SEC = 20;

// ===== 1. 도구 등급과 능력치 =====

/** 도구 등급: 수확 레벨, 채굴 속도, 내구도, 재료 (마인크래프트 값) */
export const TOOL_TIERS = {
  wooden: { label: '나무', level: 0, speed: 2, durability: 59, material: 'planks', color: 0xa8814f },
  stone: { label: '돌', level: 1, speed: 4, durability: 131, material: 'cobblestone', color: 0x8f8f8f },
  iron: { label: '철', level: 2, speed: 6, durability: 250, material: 'iron_ingot', color: 0xdedede },
};

/** 도구 종류별 공격력·공격 속도(초당 휘두르기 횟수) — 마인크래프트 Java 1.9+ 값 */
const TOOL_KINDS = {
  sword: { label: '검', damage: { wooden: 4, stone: 5, iron: 6 }, attackSpeed: { wooden: 1.6, stone: 1.6, iron: 1.6 } },
  axe: { label: '도끼', damage: { wooden: 7, stone: 9, iron: 9 }, attackSpeed: { wooden: 0.8, stone: 0.8, iron: 0.9 } },
  pickaxe: { label: '곡괭이', damage: { wooden: 2, stone: 3, iron: 4 }, attackSpeed: { wooden: 1.2, stone: 1.2, iron: 1.2 } },
  shovel: { label: '삽', damage: { wooden: 2.5, stone: 3.5, iron: 4.5 }, attackSpeed: { wooden: 1, stone: 1, iron: 1 } },
  hoe: { label: '괭이', damage: { wooden: 1, stone: 1, iron: 1 }, attackSpeed: { wooden: 1, stone: 2, iron: 3 } },
};

/** 맨손 (또는 도구가 아닌 아이템을 들었을 때) */
export const HAND_ATTACK = { damage: 1, attackSpeed: 4 };

/** 철 갑옷: 방어력·내구도 (마인크래프트 값) */
const ARMOR_PIECES = {
  helmet: { label: '철 투구', slot: 'head', armor: 2, durability: 165 },
  chestplate: { label: '철 흉갑', slot: 'chest', armor: 6, durability: 240 },
  leggings: { label: '철 레깅스', slot: 'legs', armor: 5, durability: 225 },
  boots: { label: '철 부츠', slot: 'feet', armor: 2, durability: 195 },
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
  if (!info.isCrop) {
    ITEMS[info.name] = { id: info.name, label: info.label, maxStack: CONFIG.MAX_STACK, blockId: Number(blockId) };
  }
}
// 나무 블록은 화로 연료로도 쓸 수 있다 (15초 = 아이템 1.5개)
ITEMS.wood.fuelSec = 15;
ITEMS.planks.fuelSec = 15;
ITEMS.workbench.fuelSec = 15;

Object.assign(ITEMS, {
  stick: { id: 'stick', label: '막대기', maxStack: CONFIG.MAX_STACK, icon: 'stick', fuelSec: 5 },
  coal: { id: 'coal', label: '석탄', maxStack: CONFIG.MAX_STACK, icon: 'coal', fuelSec: 80 },
  charcoal: { id: 'charcoal', label: '숯', maxStack: CONFIG.MAX_STACK, icon: 'charcoal', fuelSec: 80 },
  iron_ingot: { id: 'iron_ingot', label: '철괴', maxStack: CONFIG.MAX_STACK, icon: 'ingot' },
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
});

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

for (const [piece, armor] of Object.entries(ARMOR_PIECES)) {
  const itemId = `iron_${piece}`;
  ITEMS[itemId] = { id: itemId, label: armor.label, maxStack: 1, icon: piece, color: TOOL_TIERS.iron.color, armor };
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
  return item?.tool?.durability ?? item?.armor?.durability ?? 0;
}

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
};
// 검은 나뭇잎 같은 식물만 1.5배 빠르게 벤다
const SWORD_PLANT_SPEED = 1.5;
// 공중에서는 5배 느리게 캔다
const AIRBORNE_MINING_PENALTY = 5;

// 밀(작물)은 단단함 0: 무엇으로든 즉시 부서진다
const CROP_RULE = { hardness: 0, tool: null };

function getBlockRule(blockId) {
  const info = BLOCK_INFO[blockId];
  return info.isCrop ? CROP_RULE : BLOCK_RULES[info.name];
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
  return Boolean(heldItem?.tool) && heldItem.tool.kind === getBlockRule(blockId).tool;
}

/**
 * 블록을 캐는 데 걸리는 시간(초). 0 이면 즉시 파괴.
 * @param {number} blockId
 * @param {object|null} heldItem
 * @param {boolean} isOnGround - 공중이면 5배 느려진다
 */
export function getMiningTimeSec(blockId, heldItem, isOnGround) {
  const rule = getBlockRule(blockId);
  if (rule.hardness === 0) {
    return 0;
  }
  let speed = 1;
  if (isPreferredTool(blockId, heldItem)) {
    speed = heldItem.tool.speed;
  } else if (heldItem?.tool?.kind === 'sword' && BLOCK_INFO[blockId].name === 'leaves') {
    speed = SWORD_PLANT_SPEED;
  }
  if (!isOnGround) {
    speed /= AIRBORNE_MINING_PENALTY;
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
    // 다 자란 밀: 밀 1 + 씨앗 1~3, 덜 자란 밀: 씨앗 1
    return info.cropStage === WHEAT_MAX_STAGE
      ? [{ itemId: 'wheat', count: 1 }, { itemId: 'wheat_seeds', count: 1 + Math.floor(Math.random() * 3) }]
      : [{ itemId: 'wheat_seeds', count: 1 }];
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
    case 'leaves': {
      // 나뭇잎 블록 자체는 나오지 않고, 가끔 막대기·사과가 나온다
      const drops = [];
      if (Math.random() < 0.05) {
        drops.push({ itemId: 'apple', count: 1 });
      }
      if (Math.random() < 0.04) {
        drops.push({ itemId: 'stick', count: 1 + Math.floor(Math.random() * 2) });
      }
      return drops;
    }
    default:
      return [{ itemId: name, count: 1 }];
  }
}

/**
 * 들고 있는 아이템의 공격력과 공격 쿨다운(초).
 * 쿨다운 = 1 ÷ 공격 속도 (맨손 0.25초, 검 0.625초, 도끼 약 1.1~1.25초)
 */
export function getAttackStats(heldItem) {
  const stats = heldItem?.tool ?? HAND_ATTACK;
  return { damage: stats.damage, cooldownSec: 1 / stats.attackSpeed };
}
