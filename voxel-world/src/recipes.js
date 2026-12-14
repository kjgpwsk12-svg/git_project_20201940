/**
 * recipes.js
 * 역할: 조합(격자 모양) 레시피와 제련 레시피, 그리고 격자에 놓인 재료가 어떤 레시피인지 찾는 판정.
 * 사용처: inventory-screen.js(조합 격자·레시피 북), furnace.js(제련)
 * 의존: items.js
 *
 * 조합 규칙 (마인크래프트와 같음)
 *   - 모양 레시피(shaped): 재료를 정해진 모양으로 놓아야 한다. 격자 안 어디에 놓아도 되고, 좌우를 뒤집어도 된다.
 *     모양 바깥 칸은 비어 있어야 한다.
 *   - 무순서 레시피(shapeless): 재료 종류·개수만 맞으면 어느 칸에 놓아도 된다.
 *   - 가방 조합 칸은 2×2 라서 2×2 안에 들어가는 레시피만, 작업대는 3×3 까지 모두 만들 수 있다.
 *   - 만들 때마다 재료가 놓인 칸에서 1개씩 줄어든다.
 */
import { TOOL_TIERS } from './items.js';

/**
 * @typedef {{itemId: string, count: number}} ItemAmount
 * @typedef {{result: ItemAmount, pattern?: string[], key?: Object<string,string>, shapeless?: string[]}} Recipe
 */

/** @type {Recipe[]} */
export const RECIPES = [];

/** 모양 레시피를 등록한다. pattern 의 공백(' ')은 빈칸, 나머지 글자는 key 로 아이템을 찾는다. */
function addShaped(resultId, count, pattern, key) {
  // 줄 길이가 다르면 오른쪽을 공백으로 채워 직사각형으로 맞춘다
  const width = Math.max(...pattern.map((row) => row.length));
  RECIPES.push({ result: { itemId: resultId, count }, pattern: pattern.map((row) => row.padEnd(width, ' ')), key });
}

/** 무순서 레시피를 등록한다. */
function addShapeless(resultId, count, ingredients) {
  RECIPES.push({ result: { itemId: resultId, count }, shapeless: ingredients });
}

// ===== 1. 레시피 목록 (모양은 마인크래프트와 같다) =====
addShapeless('planks', 4, ['wood']);
addShaped('stick', 4, ['P', 'P'], { P: 'planks' });
addShaped('workbench', 1, ['PP', 'PP'], { P: 'planks' });
addShaped('furnace', 1, ['CCC', 'C C', 'CCC'], { C: 'cobblestone' });
addShaped('bread', 1, ['WWW'], { W: 'wheat' });
// 벽돌: 점토가 없는 이 게임만의 레시피 (조약돌·모래 엇갈려 2×2)
addShaped('brick', 4, ['CS', 'SC'], { C: 'cobblestone', S: 'sand' });

const TOOL_PATTERNS = {
  pickaxe: ['MMM', ' S ', ' S '],
  axe: ['MM', 'MS', ' S'],
  shovel: ['M', 'S', 'S'],
  sword: ['M', 'M', 'S'],
  hoe: ['MM', ' S', ' S'],
};
for (const [tierId, tier] of Object.entries(TOOL_TIERS)) {
  for (const [kind, pattern] of Object.entries(TOOL_PATTERNS)) {
    addShaped(`${tierId}_${kind}`, 1, pattern, { M: tier.material, S: 'stick' });
  }
}

const ARMOR_PATTERNS = {
  helmet: ['III', 'I I'],
  chestplate: ['I I', 'III', 'III'],
  leggings: ['III', 'I I', 'I I'],
  boots: ['I I', 'I I'],
};
for (const [piece, pattern] of Object.entries(ARMOR_PATTERNS)) {
  addShaped(`iron_${piece}`, 1, pattern, { I: 'iron_ingot' });
}

/** 화로에 넣으면 바뀌는 아이템: 재료 id → 결과 id */
export const SMELTING_RESULTS = {
  iron_ore: 'iron_ingot',
  cobblestone: 'stone',
  wood: 'charcoal',
  raw_pork: 'cooked_pork',
  raw_chicken: 'cooked_chicken',
};

// ===== 2. 레시피 정보 =====

/** 레시피가 차지하는 가로·세로 칸 수 */
export function getRecipeSize(recipe) {
  if (recipe.shapeless) {
    const cellCount = recipe.shapeless.length;
    return { width: Math.min(cellCount, 3), height: Math.ceil(cellCount / 3) };
  }
  return { width: recipe.pattern[0].length, height: recipe.pattern.length };
}

/** 이 레시피가 gridSize×gridSize 격자에 들어가는지 (2×2 가방 / 3×3 작업대) */
export function fitsInGrid(recipe, gridSize) {
  if (recipe.shapeless) {
    return recipe.shapeless.length <= gridSize * gridSize;
  }
  const { width, height } = getRecipeSize(recipe);
  return width <= gridSize && height <= gridSize;
}

/** 레시피 한 번에 필요한 재료 개수: itemId → 개수 */
export function getIngredientCounts(recipe) {
  const counts = new Map();
  const itemIds = recipe.shapeless ?? recipe.pattern.join('').split('').filter((char) => char !== ' ').map((char) => recipe.key[char]);
  for (const itemId of itemIds) {
    counts.set(itemId, (counts.get(itemId) ?? 0) + 1);
  }
  return counts;
}

/**
 * 레시피를 격자 왼쪽 위부터 채울 때 칸별 아이템 (레시피 북 자동 채우기용)
 * @returns {(string|null)[]} 길이 gridSize×gridSize
 */
export function getRecipeLayout(recipe, gridSize) {
  const layout = new Array(gridSize * gridSize).fill(null);
  if (recipe.shapeless) {
    recipe.shapeless.forEach((itemId, index) => {
      layout[index] = itemId;
    });
    return layout;
  }
  recipe.pattern.forEach((row, rowIndex) => {
    [...row].forEach((char, columnIndex) => {
      layout[rowIndex * gridSize + columnIndex] = char === ' ' ? null : recipe.key[char];
    });
  });
  return layout;
}

// ===== 3. 격자 판정 =====

/**
 * 격자에 놓인 아이템으로 만들 수 있는 레시피를 찾는다.
 * @param {(string|null)[]} gridItemIds - 칸마다 아이템 id (빈칸 null), 길이 gridSize×gridSize
 * @param {number} gridSize - 2 또는 3
 * @returns {Recipe|null}
 */
export function findMatchingRecipe(gridItemIds, gridSize) {
  const filledCells = [];
  gridItemIds.forEach((itemId, index) => {
    if (itemId) {
      filledCells.push({ row: Math.floor(index / gridSize), column: index % gridSize, itemId });
    }
  });
  if (filledCells.length === 0) {
    return null;
  }
  // 재료가 놓인 부분만 잘라낸 직사각형 (격자 안 어디에 놓아도 같은 모양으로 본다)
  const minRow = Math.min(...filledCells.map((cell) => cell.row));
  const maxRow = Math.max(...filledCells.map((cell) => cell.row));
  const minColumn = Math.min(...filledCells.map((cell) => cell.column));
  const maxColumn = Math.max(...filledCells.map((cell) => cell.column));
  const height = maxRow - minRow + 1;
  const width = maxColumn - minColumn + 1;
  const area = Array.from({ length: height }, (_, row) =>
    Array.from({ length: width }, (_, column) => gridItemIds[(minRow + row) * gridSize + minColumn + column]));
  const placedIds = filledCells.map((cell) => cell.itemId).sort();

  return RECIPES.find((recipe) => {
    if (recipe.shapeless) {
      const needed = [...recipe.shapeless].sort();
      return needed.length === placedIds.length && needed.every((itemId, index) => itemId === placedIds[index]);
    }
    if (recipe.pattern.length !== height || recipe.pattern[0].length !== width) {
      return false;
    }
    return matchesPattern(recipe, area, false) || matchesPattern(recipe, area, true);
  }) ?? null;
}

/** 잘라낸 영역이 레시피 모양과 칸마다 같은지 (isMirrored: 좌우 뒤집어 비교) */
function matchesPattern(recipe, area, isMirrored) {
  const width = recipe.pattern[0].length;
  return recipe.pattern.every((patternRow, row) =>
    [...patternRow].every((_, column) => {
      const char = patternRow[isMirrored ? width - 1 - column : column];
      const expected = char === ' ' ? null : recipe.key[char];
      return (area[row][column] ?? null) === expected;
    }));
}
