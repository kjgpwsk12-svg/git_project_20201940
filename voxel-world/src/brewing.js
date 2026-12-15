/**
 * brewing.js
 * 역할: 설치된 양조대들의 내용물(재료·연료·병 3개)과 양조 진행. 화면을 닫아도 계속 끓는다.
 * 사용처: game.js, inventory-screen.js
 * 의존: config.js, items.js, inventory.js
 *
 * 규칙 (마인크래프트와 같음)
 *   - 병 칸에 넣은 병 중 재료와 맞는 것이 있을 때만 끓는다. 한 번에 20초, 재료 1개로 병 3개까지.
 *   - 연료는 불꽃 가루. 1개로 20번 끓일 수 있다.
 *   - 물병 + 지옥 사마귀 → 어색한 물약 → (재료) → 효과 물약
 *     설탕: 신속 · 황금 당근: 야간 투시 · 불꽃 가루: 힘 · 마그마 크림: 화염 저항 · 반짝이는 수박: 치유
 *     별 조각: 부유 (별무리 군도 재료로 만드는 이 게임만의 물약)
 */
import { CONFIG } from './config.js';
import { getItem } from './items.js';
import { createStack } from './inventory.js';

/** 양조대 칸 이름 */
export const BREWING_SLOTS = ['ingredient', 'fuel', 'bottle0', 'bottle1', 'bottle2'];
export const BOTTLE_SLOTS = ['bottle0', 'bottle1', 'bottle2'];
export const BREWING_FUEL = 'flame_powder';

/** 재료 → { 병 → 결과 } */
export const BREWING_RECIPES = {
  nether_wart: { water_bottle: 'awkward_potion' },
  sugar: { awkward_potion: 'potion_swiftness' },
  golden_carrot: { awkward_potion: 'potion_night_vision' },
  flame_powder: { awkward_potion: 'potion_strength' },
  magma_cream: { awkward_potion: 'potion_fire_resistance' },
  glistering_melon: { awkward_potion: 'potion_healing' },
  star_shard: { awkward_potion: 'potion_slow_falling' },
};

/** 양조 재료 칸에 넣을 수 있는 아이템인지 */
export function isBrewingIngredient(itemId) {
  return itemId in BREWING_RECIPES;
}

/** 병 칸에 넣을 수 있는 아이템인지 (물병·물약·유리병) */
export function isBottleItem(itemId) {
  return itemId === 'glass_bottle' || itemId === 'water_bottle' || itemId === 'awkward_potion' || itemId.startsWith('potion_');
}

function createEmptyStand() {
  return { ingredient: null, fuel: null, bottle0: null, bottle1: null, bottle2: null, fuelCharges: 0, brewSec: 0 };
}

export class BrewingManager {
  constructor() {
    // "x,y,z" → 양조대 상태
    this.stands = new Map();
    this.onChange = null;
    this.onBrewed = null;
  }

  getStand(blockKey) {
    if (!this.stands.has(blockKey)) {
      this.stands.set(blockKey, createEmptyStand());
    }
    return this.stands.get(blockKey);
  }

  /** 양조대를 부쉈을 때: 안에 있던 아이템을 돌려준다 */
  removeStand(blockKey) {
    const stand = this.stands.get(blockKey);
    this.stands.delete(blockKey);
    return stand ? BREWING_SLOTS.map((slotName) => stand[slotName]).filter(Boolean) : [];
  }

  /** 재료와 맞는 병이 하나라도 있는지 */
  canBrew(stand) {
    const recipe = stand.ingredient ? BREWING_RECIPES[stand.ingredient.itemId] : null;
    return Boolean(recipe) && BOTTLE_SLOTS.some((slotName) => stand[slotName] && recipe[stand[slotName].itemId]);
  }

  /** 매 프레임: 연료를 넣고, 20초가 지나면 병을 바꾼다 */
  update(dt) {
    let hasChanged = false;
    for (const [blockKey, stand] of this.stands) {
      const canBrew = this.canBrew(stand);
      if (canBrew && stand.fuelCharges <= 0 && stand.fuel) {
        stand.fuelCharges = CONFIG.BREW_FUEL_CHARGES;
        stand.fuel.count -= 1;
        if (stand.fuel.count <= 0) {
          stand.fuel = null;
        }
        hasChanged = true;
      }
      if (canBrew && stand.fuelCharges > 0) {
        stand.brewSec += dt;
        if (stand.brewSec >= CONFIG.BREW_TIME_SEC) {
          this.finishBrewing(stand);
          this.onBrewed?.(blockKey);
          hasChanged = true;
        }
      } else if (stand.brewSec > 0) {
        // 재료를 빼면 처음부터 (마인크래프트와 같음)
        stand.brewSec = 0;
      }
    }
    if (hasChanged) {
      this.onChange?.();
    }
  }

  /** 맞는 병을 모두 결과로 바꾸고, 재료 1개·연료 1회를 쓴다 */
  finishBrewing(stand) {
    const recipe = BREWING_RECIPES[stand.ingredient.itemId];
    for (const slotName of BOTTLE_SLOTS) {
      const resultId = stand[slotName] && recipe[stand[slotName].itemId];
      if (resultId) {
        stand[slotName] = createStack(resultId, 1);
      }
    }
    stand.ingredient.count -= 1;
    if (stand.ingredient.count <= 0) {
      stand.ingredient = null;
    }
    stand.fuelCharges -= 1;
    stand.brewSec = 0;
  }

  // ----- 저장 -----

  toJSON() {
    return Object.fromEntries(this.stands);
  }

  loadFromJSON(data) {
    this.stands.clear();
    for (const [blockKey, saved] of Object.entries(data ?? {})) {
      const stand = createEmptyStand();
      for (const slotName of BREWING_SLOTS) {
        const stack = saved?.[slotName];
        if (stack && getItem(stack.itemId) && Number.isInteger(stack.count) && stack.count > 0) {
          stand[slotName] = createStack(stack.itemId, stack.count);
        }
      }
      stand.fuelCharges = Number(saved?.fuelCharges) || 0;
      stand.brewSec = Number(saved?.brewSec) || 0;
      this.stands.set(blockKey, stand);
    }
  }
}
