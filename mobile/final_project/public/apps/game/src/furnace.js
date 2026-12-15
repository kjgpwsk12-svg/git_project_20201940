/**
 * furnace.js
 * 역할: 설치된 화로들의 내용물(재료·연료·결과)과 굽는 진행 상황. 화면을 닫아도 계속 굽는다.
 * 사용처: main.js, inventory-screen.js
 * 의존: config.js, items.js, recipes.js, inventory.js
 *
 * 규칙 (마인크래프트와 같음)
 *   - 재료가 있고 결과 칸에 자리가 있을 때만 연료를 태운다.
 *   - 아이템 1개를 굽는 데 10초. 석탄 1개 = 80초(8개), 판자·통나무 = 15초, 막대기 = 5초.
 *   - 불이 꺼지면 굽던 진행도가 2배 속도로 줄어든다.
 */
import { CONFIG } from './config.js';
import { getItem } from './items.js';
import { SMELTING_RESULTS } from './recipes.js';
import { createStack } from './inventory.js';

/** 화로 칸 이름: input(재료), fuel(연료), output(결과) */
export const FURNACE_SLOTS = ['input', 'fuel', 'output'];

export function isFuel(itemId) {
  return Boolean(getItem(itemId)?.fuelSec);
}

export function isSmeltable(itemId) {
  return itemId in SMELTING_RESULTS;
}

function createEmptyFurnace() {
  return { input: null, fuel: null, output: null, burnLeftSec: 0, burnTotalSec: 0, cookSec: 0 };
}

export class FurnaceManager {
  constructor() {
    // "x,y,z" → 화로 상태
    this.furnaces = new Map();
    this.onChange = null;
  }

  /** 위치의 화로 상태를 돌려준다. 없으면 새로 만든다. */
  getFurnace(blockKey) {
    if (!this.furnaces.has(blockKey)) {
      this.furnaces.set(blockKey, createEmptyFurnace());
    }
    return this.furnaces.get(blockKey);
  }

  /**
   * 화로를 부쉈을 때: 상태를 지우고 안에 있던 아이템을 돌려준다.
   * @returns {object[]} 떨어뜨릴 아이템 칸 목록
   */
  removeFurnace(blockKey) {
    const furnace = this.furnaces.get(blockKey);
    this.furnaces.delete(blockKey);
    return furnace ? FURNACE_SLOTS.map((slotName) => furnace[slotName]).filter(Boolean) : [];
  }

  /** 이 화로가 지금 구울 수 있는 상태인지 (재료가 있고 결과 칸에 자리가 있음) */
  canSmelt(furnace) {
    if (!furnace.input || !isSmeltable(furnace.input.itemId)) {
      return false;
    }
    const resultId = SMELTING_RESULTS[furnace.input.itemId];
    return !furnace.output || (furnace.output.itemId === resultId && furnace.output.count < getItem(resultId).maxStack);
  }

  /** 매 프레임: 모든 화로의 연료를 태우고 굽는다. */
  update(dt) {
    let hasChanged = false;
    for (const furnace of this.furnaces.values()) {
      const canSmelt = this.canSmelt(furnace);
      // 불이 꺼져 있고 구울 게 있으면 연료 하나를 넣는다
      if (furnace.burnLeftSec <= 0 && canSmelt && furnace.fuel) {
        furnace.burnTotalSec = getItem(furnace.fuel.itemId).fuelSec;
        furnace.burnLeftSec = furnace.burnTotalSec;
        furnace.fuel.count -= 1;
        if (furnace.fuel.count <= 0) {
          furnace.fuel = null;
        }
        hasChanged = true;
      }
      const isBurning = furnace.burnLeftSec > 0;
      if (isBurning) {
        furnace.burnLeftSec = Math.max(0, furnace.burnLeftSec - dt);
      }
      if (isBurning && canSmelt) {
        furnace.cookSec += dt;
        if (furnace.cookSec >= CONFIG.SMELT_TIME_SEC) {
          furnace.cookSec = 0;
          this.finishSmelting(furnace);
          hasChanged = true;
        }
      } else {
        furnace.cookSec = Math.max(0, furnace.cookSec - dt * 2);
      }
    }
    if (hasChanged) {
      this.onChange?.();
    }
  }

  /** 재료 1개를 결과 1개로 바꾼다. */
  finishSmelting(furnace) {
    const resultId = SMELTING_RESULTS[furnace.input.itemId];
    furnace.input.count -= 1;
    if (furnace.input.count <= 0) {
      furnace.input = null;
    }
    if (furnace.output) {
      furnace.output.count += 1;
    } else {
      furnace.output = createStack(resultId, 1);
    }
  }

  // ----- 저장 -----

  toJSON() {
    return Object.fromEntries(this.furnaces);
  }

  loadFromJSON(data) {
    this.furnaces.clear();
    for (const [blockKey, saved] of Object.entries(data ?? {})) {
      const furnace = createEmptyFurnace();
      for (const slotName of FURNACE_SLOTS) {
        const stack = saved?.[slotName];
        if (stack && getItem(stack.itemId) && Number.isInteger(stack.count) && stack.count > 0) {
          furnace[slotName] = createStack(stack.itemId, stack.count);
        }
      }
      furnace.burnLeftSec = Number(saved?.burnLeftSec) || 0;
      furnace.burnTotalSec = Number(saved?.burnTotalSec) || 0;
      furnace.cookSec = Number(saved?.cookSec) || 0;
      this.furnaces.set(blockKey, furnace);
    }
  }
}
