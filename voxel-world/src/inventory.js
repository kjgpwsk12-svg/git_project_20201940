/**
 * inventory.js
 * 역할: 가방 데이터. 단축바 9칸 + 가방 27칸 + 갑옷 4칸, 아이템 쌓기·빼기·조합·내구도·저장 형식.
 * 사용처: main.js, inventory-screen.js, item-drops.js
 * 의존: items.js
 *
 * 한 칸(stack) 형식: { itemId: 'planks', count: 12, durability?: 59, enchantments?: { efficiency: 2 } }  (빈칸은 null)
 */
import { getItem, getMaxDurability, ARMOR_SLOTS } from './items.js';
import { sanitizeEnchantments } from './enchantments.js';

export const HOTBAR_SIZE = 9;
export const SLOT_COUNT = 36;

/** 새 칸을 만든다. 도구·갑옷은 내구도를 최대로 채운다. 마법이 있으면 함께 붙인다. */
export function createStack(itemId, count, durability, enchantments) {
  const maxDurability = getMaxDurability(itemId);
  const stack = { itemId, count };
  if (maxDurability > 0) {
    stack.durability = durability ?? maxDurability;
  }
  const validEnchantments = sanitizeEnchantments(enchantments, itemId);
  if (validEnchantments) {
    stack.enchantments = validEnchantments;
  }
  return stack;
}

/** 두 칸이 합쳐질 수 있는지 (같은 아이템 + 쌓을 수 있는 종류) */
export function canMergeStacks(first, second) {
  return Boolean(first && second) && first.itemId === second.itemId && getItem(first.itemId).maxStack > 1;
}

export class Inventory {
  constructor() {
    this.slots = new Array(SLOT_COUNT).fill(null);
    // 갑옷 칸: head, chest, legs, feet 순서
    this.armor = new Array(ARMOR_SLOTS.length).fill(null);
    // 내용이 바뀌면 부를 함수 (화면 갱신·저장 예약)
    this.onChange = null;
  }

  notifyChange() {
    this.onChange?.();
  }

  setSlot(index, stack) {
    this.slots[index] = stack && stack.count > 0 ? stack : null;
    this.notifyChange();
  }

  setArmor(index, stack) {
    this.armor[index] = stack;
    this.notifyChange();
  }

  /**
   * 아이템을 넣는다. 같은 아이템 칸에 먼저 채우고(단축바 → 가방 순), 남으면 빈칸에 넣는다.
   * @returns {number} 자리가 없어 못 넣은 개수
   */
  addStack(stack) {
    const item = getItem(stack.itemId);
    let remaining = stack.count;
    if (item.maxStack > 1) {
      for (const existing of this.slots) {
        if (remaining > 0 && existing?.itemId === stack.itemId && existing.count < item.maxStack) {
          const moved = Math.min(remaining, item.maxStack - existing.count);
          existing.count += moved;
          remaining -= moved;
        }
      }
    }
    for (let index = 0; index < SLOT_COUNT && remaining > 0; index++) {
      if (!this.slots[index]) {
        const moved = Math.min(remaining, item.maxStack);
        this.slots[index] = createStack(stack.itemId, moved, stack.durability, stack.enchantments);
        remaining -= moved;
      }
    }
    if (remaining !== stack.count) {
      this.notifyChange();
    }
    return remaining;
  }

  /** 아이템 id 로 넣는 지름길 */
  addItem(itemId, count) {
    return this.addStack(createStack(itemId, count));
  }

  /** 가방 전체에 이 아이템이 몇 개 있는지 */
  countItem(itemId) {
    return this.slots.reduce((total, stack) => total + (stack?.itemId === itemId ? stack.count : 0), 0);
  }

  /** 아이템을 개수만큼 뺀다. 부족하면 아무것도 빼지 않고 false. */
  removeItem(itemId, count) {
    if (this.countItem(itemId) < count) {
      return false;
    }
    let remaining = count;
    // 가방 뒤쪽부터 빼서 단축바에 든 것을 최대한 남긴다
    for (let index = SLOT_COUNT - 1; index >= 0 && remaining > 0; index--) {
      const stack = this.slots[index];
      if (stack?.itemId === itemId) {
        const taken = Math.min(remaining, stack.count);
        stack.count -= taken;
        remaining -= taken;
        if (stack.count === 0) {
          this.slots[index] = null;
        }
      }
    }
    this.notifyChange();
    return true;
  }

  /** 칸 하나에서 개수만큼 뺀다. (블록 설치·음식 먹기) */
  consumeFromSlot(index, count = 1) {
    const stack = this.slots[index];
    if (!stack) {
      return;
    }
    stack.count -= count;
    this.setSlot(index, stack.count > 0 ? stack : null);
  }

  /**
   * 필요한 재료를 모두 가지고 있는지
   * @param {Map<string, number>} counts - itemId → 필요한 개수
   */
  hasItems(counts) {
    return [...counts].every(([itemId, count]) => this.countItem(itemId) >= count);
  }

  /**
   * 칸에 든 도구·갑옷의 내구도를 줄인다.
   * @returns {boolean} 이번에 부서졌는지
   */
  damageSlotItem(index, amount) {
    const stack = this.slots[index];
    if (stack?.durability === undefined) {
      return false;
    }
    stack.durability -= amount;
    const isBroken = stack.durability <= 0;
    this.setSlot(index, isBroken ? null : stack);
    return isBroken;
  }

  /** 입고 있는 갑옷 방어력 합계 */
  getArmorPoints() {
    return this.armor.reduce((total, stack) => total + (stack ? getItem(stack.itemId).armor.armor : 0), 0);
  }

  /** 입은 갑옷의 방어 강도 합 (다이아몬드 한 부위당 2) */
  getArmorToughness() {
    return this.armor.reduce((total, stack) => total + (stack ? getItem(stack.itemId).armor.toughness ?? 0 : 0), 0);
  }

  /**
   * 피해를 받을 때 입은 갑옷마다 내구도를 줄인다. (마인크래프트: 피해 ÷ 4, 최소 1)
   * @returns {string[]} 부서진 갑옷 이름
   */
  damageArmor(damage) {
    const wear = Math.max(1, Math.floor(damage / 4));
    const brokenLabels = [];
    this.armor.forEach((stack, index) => {
      if (!stack) {
        return;
      }
      stack.durability -= wear;
      if (stack.durability <= 0) {
        brokenLabels.push(getItem(stack.itemId).label);
        this.armor[index] = null;
      }
    });
    this.notifyChange();
    return brokenLabels;
  }

  /** 모든 칸을 비우고, 들어 있던 것을 목록으로 돌려준다. (죽었을 때 떨어뜨리기) */
  takeAll() {
    const stacks = [...this.slots, ...this.armor].filter(Boolean);
    this.slots.fill(null);
    this.armor.fill(null);
    this.notifyChange();
    return stacks;
  }

  // ----- 저장 -----

  toJSON() {
    return { slots: this.slots, armor: this.armor };
  }

  /**
   * 저장 데이터로 가방을 채운다. 모르는 아이템·잘못된 숫자는 버린다.
   * @param {{slots?: any[], armor?: any[]}} data
   */
  loadFromJSON(data) {
    const toValidStack = (stack) => {
      if (!stack || !getItem(stack.itemId) || !Number.isInteger(stack.count) || stack.count <= 0) {
        return null;
      }
      return createStack(stack.itemId, Math.min(stack.count, getItem(stack.itemId).maxStack), stack.durability, stack.enchantments);
    };
    this.slots = Array.from({ length: SLOT_COUNT }, (_, index) => toValidStack(data?.slots?.[index]));
    this.armor = ARMOR_SLOTS.map((slotName, index) => {
      const stack = toValidStack(data?.armor?.[index]);
      return stack && getItem(stack.itemId).armor?.slot === slotName ? stack : null;
    });
    this.notifyChange();
  }
}
