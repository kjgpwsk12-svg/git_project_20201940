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
import { TOOL_TIERS, ARMOR_MATERIALS } from './items.js';
import { DYE_COLORS, getWoolName } from './config.js';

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
// 보석 블록: 9개를 묶어 보관하고, 다시 풀 수 있다
addShaped('diamond_block', 1, ['DDD', 'DDD', 'DDD'], { D: 'diamond' });
addShapeless('diamond', 9, ['diamond_block']);
addShaped('gold_block', 1, ['GGG', 'GGG', 'GGG'], { G: 'gold_ingot' });
addShapeless('gold_ingot', 9, ['gold_block']);
// 황금 사과: 사과 둘레를 금괴 8개로 감싼다
addShaped('golden_apple', 1, ['GGG', 'GAG', 'GGG'], { G: 'gold_ingot', A: 'apple' });
// 양동이: 철괴 3개를 V 모양으로
addShaped('bucket', 1, ['I I', ' I '], { I: 'iron_ingot' });

// ----- 생활 업데이트 (모양은 마인크래프트와 같다) -----
addShapeless('planks', 4, ['spruce_wood']);
addShapeless('planks', 4, ['jungle_wood']);
addShaped('chest', 1, ['PPP', 'P P', 'PPP'], { P: 'planks' });
addShaped('bed', 1, ['WWW', 'PPP'], { W: 'wool', P: 'planks' });
addShaped('torch', 4, ['C', 'S'], { C: 'coal', S: 'stick' });
addShaped('torch', 4, ['C', 'S'], { C: 'charcoal', S: 'stick' });
// 마법 부여대: 마인크래프트는 책 + 다이아 2 + 흑요석 4. 이 게임에는 책·흑요석이 없어 금괴·조약돌로 대신한다
// 마법 부여대: 책 + 다이아몬드 2 + 흑요석 4 (마인크래프트와 같음)
addShaped('enchanting_table', 1, [' B ', 'DOD', 'OOO'], { B: 'book', D: 'diamond', O: 'obsidian' });
addShaped('bow', 1, [' ST', 'S T', ' ST'], { S: 'stick', T: 'string' });
addShaped('arrow', 4, ['F', 'S', 'E'], { F: 'flint', S: 'stick', E: 'feather' });
addShaped('shield', 1, ['PIP', 'PPP', ' P '], { P: 'planks', I: 'iron_ingot' });
addShaped('boat', 1, ['P P', 'PPP'], { P: 'planks' });
addShaped('fishing_rod', 1, ['  S', ' ST', 'S T'], { S: 'stick', T: 'string' });
addShaped('melon', 1, ['MMM', 'MMM', 'MMM'], { M: 'melon_slice' });
// ----- 건축 블록 (마인크래프트와 같은 모양·개수) -----
addShaped('oak_slab', 6, ['PPP'], { P: 'planks' });
addShaped('cobblestone_slab', 6, ['CCC'], { C: 'cobblestone' });
addShaped('oak_stairs', 4, ['P  ', 'PP ', 'PPP'], { P: 'planks' });
addShaped('cobblestone_stairs', 4, ['C  ', 'CC ', 'CCC'], { C: 'cobblestone' });
addShaped('oak_fence', 3, ['PSP', 'PSP'], { P: 'planks', S: 'stick' });
addShaped('glass_pane', 16, ['GGG', 'GGG'], { G: 'glass' });
addShaped('ladder', 3, ['S S', 'SSS', 'S S'], { S: 'stick' });
addShaped('oak_door', 3, ['PP', 'PP', 'PP'], { P: 'planks' });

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
for (const [materialId, material] of Object.entries(ARMOR_MATERIALS)) {
  for (const [piece, pattern] of Object.entries(ARMOR_PATTERNS)) {
    // 별철은 다이아몬드 갑옷을 강화해서 만든다 (아래)
    if (!material.isUpgrade) {
      addShaped(`${materialId}_${piece}`, 1, pattern, { I: material.material });
    }
  }
}

// ----- 색깔 업데이트 (마인크래프트와 같은 레시피) -----
// 기본 염료: 꽃·먹물·코코아·뼛가루에서 (초록은 선인장을 화로에 굽는다)
addShapeless('red_dye', 1, ['flower_red']);
addShapeless('yellow_dye', 1, ['flower_yellow']);
addShapeless('blue_dye', 1, ['flower_blue']);
addShapeless('black_dye', 1, ['ink_sac']);
addShapeless('brown_dye', 1, ['cocoa_beans']);
addShapeless('bone_meal', 3, ['bone']);
addShapeless('white_dye', 1, ['bone_meal']);
// 섞은 염료
addShapeless('orange_dye', 2, ['red_dye', 'yellow_dye']);
addShapeless('pink_dye', 2, ['red_dye', 'white_dye']);
addShapeless('light_blue_dye', 2, ['blue_dye', 'white_dye']);
addShapeless('lime_dye', 2, ['green_dye', 'white_dye']);
addShapeless('gray_dye', 2, ['black_dye', 'white_dye']);
addShapeless('light_gray_dye', 2, ['gray_dye', 'white_dye']);
addShapeless('light_gray_dye', 3, ['black_dye', 'white_dye', 'white_dye']);
addShapeless('cyan_dye', 2, ['blue_dye', 'green_dye']);
addShapeless('purple_dye', 2, ['blue_dye', 'red_dye']);
addShapeless('magenta_dye', 2, ['purple_dye', 'pink_dye']);
addShapeless('magenta_dye', 4, ['blue_dye', 'red_dye', 'red_dye', 'white_dye']);
// 흰 양털 + 염료 = 색 양털, 유리 8개로 염료 1개를 둘러싸면 색유리 8개
for (const dye of DYE_COLORS) {
  if (dye.id !== 'white') {
    addShapeless(getWoolName(dye.id), 1, [`${dye.id}_dye`, 'wool']);
  }
  addShaped(`${dye.id}_stained_glass`, 8, ['GGG', 'GDG', 'GGG'], { G: 'glass', D: `${dye.id}_dye` });
}
// 가위: 철괴 2개를 비스듬히
addShaped('shears', 1, [' I', 'I '], { I: 'iron_ingot' });

// ----- 농사 업데이트 (마인크래프트와 같은 레시피) -----
addShaped('paper', 3, ['SSS'], { S: 'sugar_cane' });
addShapeless('book', 1, ['paper', 'paper', 'paper', 'leather']);

// ----- 별무리 군도 -----
// 별빛 관문: 흑요석 8개로 다이아몬드를 둘러싼다 (이 게임만의 레시피)
addShaped('star_gate', 1, ['OOO', 'ODO', 'OOO'], { O: 'obsidian', D: 'diamond' });
addShaped('star_crystal', 1, ['SS', 'SS'], { S: 'star_shard' });
addShapeless('star_sword', 1, ['diamond_sword', 'star_core']);
// 별철: 운석 파편 4 + 별 조각 4 → 주괴 (마인크래프트 네더라이트처럼 파편 + 다른 재료)
addShaped('star_ingot', 1, ['MSM', 'S S', 'MSM'], { M: 'meteor_scrap', S: 'star_shard' });
addShaped('star_block', 1, ['III', 'III', 'III'], { I: 'star_ingot' });
addShapeless('star_ingot', 9, ['star_block']);
// 별철 장비: 다이아몬드 장비 + 별철 주괴 (강화)
for (const kind of ['pickaxe', 'axe', 'shovel', 'hoe']) {
  addShapeless(`star_${kind}`, 1, [`diamond_${kind}`, 'star_ingot']);
}
for (const piece of ['helmet', 'chestplate', 'leggings', 'boots']) {
  addShapeless(`star_${piece}`, 1, [`diamond_${piece}`, 'star_ingot']);
}
// 별빛 등불: 유리로 별빛 수정을 감싼다 (밝기 15)
addShaped('star_lantern', 1, [' G ', 'GCG', ' G '], { G: 'glass', C: 'star_crystal' });

// ----- 네더·물약 (마인크래프트와 같은 레시피) -----
addShapeless('flint_and_steel', 1, ['iron_ingot', 'flint']);
addShapeless('flame_powder', 2, ['flame_rod']);
addShaped('brewing_stand', 1, [' R ', 'CCC'], { R: 'flame_rod', C: 'cobblestone' });
addShaped('glass_bottle', 3, ['G G', ' G '], { G: 'glass' });
addShapeless('sugar', 1, ['sugar_cane']);
addShapeless('gold_nugget', 9, ['gold_ingot']);
addShaped('gold_ingot', 1, ['NNN', 'NNN', 'NNN'], { N: 'gold_nugget' });
addShaped('golden_carrot', 1, ['NNN', 'NCN', 'NNN'], { N: 'gold_nugget', C: 'carrot' });
addShaped('glistering_melon', 1, ['NNN', 'NMN', 'NNN'], { N: 'gold_nugget', M: 'melon_slice' });
addShaped('glowstone', 1, ['DD', 'DD'], { D: 'glowstone_dust' });
// 지옥 벽돌: 이 게임에서는 지옥암 4개로 바로 만든다 (마인크래프트는 구운 벽돌 아이템 4개)
addShaped('nether_brick', 1, ['NN', 'NN'], { N: 'netherrack' });

// ----- 레드스톤 업데이트 -----
addShaped('lever', 1, ['S', 'C'], { S: 'stick', C: 'cobblestone' });
addShapeless('stone_button', 1, ['stone']);
addShaped('stone_pressure_plate', 1, ['SS'], { S: 'stone' });
// 레드스톤 램프: 레드스톤 4 + 발광석 (네더 업데이트로 마인크래프트 레시피로 바꿨다)
addShaped('redstone_lamp', 1, [' R ', 'RGR', ' R '], { R: 'redstone', G: 'glowstone' });

/** 화로에 넣으면 바뀌는 아이템: 재료 id → 결과 id */
export const SMELTING_RESULTS = {
  iron_ore: 'iron_ingot',
  cobblestone: 'stone',
  wood: 'charcoal',
  raw_pork: 'cooked_pork',
  raw_chicken: 'cooked_chicken',
  gold_ore: 'gold_ingot',
  raw_fish: 'cooked_fish',
  sand: 'glass',
  raw_mutton: 'cooked_mutton',
  spruce_wood: 'charcoal',
  jungle_wood: 'charcoal',
  cactus: 'green_dye',
  redstone_ore: 'redstone',
  potato: 'baked_potato',
  raw_beef: 'cooked_beef',
  meteor_ore: 'meteor_scrap',
  quartz_ore: 'quartz',
};

/** 화로에서 꺼낼 때 1개당 얻는 경험치 (마인크래프트 값) */
export const SMELTING_XP = {
  iron_ore: 0.7, gold_ore: 1, cobblestone: 0.1, wood: 0.15, spruce_wood: 0.15, jungle_wood: 0.15, sand: 0.1,
  raw_pork: 0.35, raw_chicken: 0.35, raw_fish: 0.35, raw_mutton: 0.35, cactus: 1, redstone_ore: 0.7, potato: 0.35, raw_beef: 0.35,
  meteor_ore: 2, quartz_ore: 0.2,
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
