/**
 * enchantments.js
 * 역할: 마법 부여 종류와 효과 수치, 마법 부여대에서 고를 세 가지 선택지 만들기, 경험치 레벨 계산.
 * 사용처: inventory.js(저장 검사), inventory-screen.js(마법 부여대 화면), game.js(효과 적용), ui.js(이름 표시)
 * 의존: config.js, items.js
 *
 * 칸(stack)에 enchantments: { efficiency: 2, unbreaking: 1 } 처럼 붙는다.
 * 효과 수치는 마인크래프트 Java 값과 같다.
 */
import { CONFIG } from './config.js';
import { getItem } from './items.js';

/**
 * 마법 종류. targets: 붙일 수 있는 아이템 종류
 *   tool(곡괭이·도끼·삽·괭이), sword, armor, bow, any(내구도가 있는 모든 것)
 */
export const ENCHANTMENTS = {
  efficiency: { label: '효율', maxLevel: 5, targets: ['tool'] },
  sharpness: { label: '날카로움', maxLevel: 5, targets: ['sword', 'axe'] },
  protection: { label: '보호', maxLevel: 4, targets: ['armor'] },
  power: { label: '힘', maxLevel: 5, targets: ['bow'] },
  unbreaking: { label: '내구성', maxLevel: 3, targets: ['any'] },
};

const ROMAN_NUMERALS = ['', 'I', 'II', 'III', 'IV', 'V'];

/** "효율 II" 같은 표시 이름 */
export function getEnchantmentLabel(enchantmentId, level) {
  return `${ENCHANTMENTS[enchantmentId].label} ${ROMAN_NUMERALS[level] ?? level}`;
}

/** 칸에 붙은 마법을 "효율 II, 내구성 I" 처럼 한 줄로 */
export function describeEnchantments(stack) {
  return Object.entries(stack?.enchantments ?? {}).map(([id, level]) => getEnchantmentLabel(id, level)).join(', ');
}

/** 이 아이템이 어떤 종류(target)에 속하는지 목록 */
function getItemTargets(item) {
  const targets = [];
  if (item.tool) {
    targets.push(item.tool.kind === 'sword' ? 'sword' : 'tool');
    if (item.tool.kind === 'axe') {
      targets.push('axe');
    }
  }
  if (item.armor) {
    targets.push('armor');
  }
  if (item.ranged) {
    targets.push('bow');
  }
  if (item.tool || item.armor || item.ranged || item.isShield) {
    targets.push('any');
  }
  return targets;
}

/** 이 아이템에 붙일 수 있는 마법 id 목록 */
export function getApplicableEnchantments(itemId) {
  const targets = getItemTargets(getItem(itemId));
  return Object.keys(ENCHANTMENTS).filter((id) => ENCHANTMENTS[id].targets.some((target) => targets.includes(target)));
}

/** 저장 데이터의 마법 목록을 검사한다. (모르는 마법·잘못된 레벨은 버린다) */
export function sanitizeEnchantments(enchantments, itemId) {
  if (!enchantments || typeof enchantments !== 'object') {
    return undefined;
  }
  const allowed = getApplicableEnchantments(itemId);
  const valid = Object.entries(enchantments).filter(
    ([id, level]) => allowed.includes(id) && Number.isInteger(level) && level >= 1 && level <= ENCHANTMENTS[id].maxLevel,
  );
  return valid.length > 0 ? Object.fromEntries(valid) : undefined;
}

/**
 * 마법 부여대 선택지 3개. 같은 아이템 + 같은 시드면 같은 선택지가 나온다. (다시 열어도 바뀌지 않게)
 * @returns {{enchantmentId: string, level: number, cost: number, requiredLevel: number}[]}
 */
export function rollEnchantOptions(itemId, seed) {
  const applicable = getApplicableEnchantments(itemId);
  if (applicable.length === 0) {
    return [];
  }
  return CONFIG.XP_ENCHANT_COSTS.map((cost, optionIndex) => {
    // 시드로 만든 0~1 난수 (사인값의 소수 부분: 같은 시드면 같은 값)
    const wave = Math.sin((seed + optionIndex * 17.31) * 12.9898) * 43758.5453;
    const pick = wave - Math.floor(wave);
    const enchantmentId = applicable[Math.floor(pick * applicable.length)];
    const maxLevel = ENCHANTMENTS[enchantmentId].maxLevel;
    // 아래 칸일수록 높은 레벨 (셋째 칸은 최고 레벨)
    const level = Math.max(1, Math.round((maxLevel * (optionIndex + 1)) / CONFIG.XP_ENCHANT_COSTS.length));
    return { enchantmentId, level, cost, requiredLevel: CONFIG.XP_ENCHANT_REQUIRED[optionIndex] };
  });
}

// ===== 효과 수치 (마인크래프트 Java) =====

/** 효율: 맞는 도구의 채굴 속도에 (레벨² + 1)을 더한다 */
export function getEfficiencyBonus(stack) {
  const level = stack?.enchantments?.efficiency ?? 0;
  return level > 0 ? level * level + 1 : 0;
}

/** 날카로움: 피해 + (0.5 × 레벨 + 0.5) */
export function getSharpnessBonus(stack) {
  const level = stack?.enchantments?.sharpness ?? 0;
  return level > 0 ? 0.5 * level + 0.5 : 0;
}

/** 힘(활): 화살 피해 × (1 + 0.25 × (레벨 + 1)) */
export function getPowerMultiplier(stack) {
  const level = stack?.enchantments?.power ?? 0;
  return level > 0 ? 1 + 0.25 * (level + 1) : 1;
}

/** 내구성: 1 / (레벨 + 1) 확률로만 내구도가 줄어든다 → 이번에 줄어드는지 */
export function shouldUseDurability(stack) {
  const level = stack?.enchantments?.unbreaking ?? 0;
  return Math.random() < 1 / (level + 1);
}

/** 보호: 입은 갑옷 보호 레벨 합(최대 20) × 4% 만큼 피해를 줄인다 */
export function getProtectionReduction(armorStacks) {
  const total = armorStacks.reduce((sum, stack) => sum + (stack?.enchantments?.protection ?? 0), 0);
  return Math.min(20, total) * 0.04;
}

// ===== 경험치 레벨 (마인크래프트 Java 공식) =====

/** 레벨 level 에서 다음 레벨까지 필요한 경험치 */
export function getXpToNextLevel(level) {
  if (level >= 30) {
    return 9 * level - 158;
  }
  if (level >= 15) {
    return 5 * level - 38;
  }
  return 2 * level + 7;
}
