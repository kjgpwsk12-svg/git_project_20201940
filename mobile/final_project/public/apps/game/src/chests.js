/**
 * chests.js
 * 역할: 설치한 상자(보관함 27칸)들의 내용물. 위치마다 따로 보관하고 저장한다.
 * 사용처: game.js, inventory-screen.js
 * 의존: items.js, inventory.js
 *
 * 저장: 플레이어 저장의 chests 필드 { "x,y,z": [칸 27개] } (예전 저장에는 없으므로 빈 목록으로 시작)
 */
import { getItem } from './items.js';
import { createStack } from './inventory.js';

export const CHEST_SLOT_COUNT = 27;

export class ChestManager {
  constructor() {
    // "x,y,z" → 칸 배열
    this.chests = new Map();
    // 내용이 바뀌면 부를 함수 (저장 예약)
    this.onChange = null;
  }

  /** 위치의 상자 칸 배열 (없으면 빈 상자를 만든다) */
  getChest(blockKey) {
    if (!this.chests.has(blockKey)) {
      this.chests.set(blockKey, new Array(CHEST_SLOT_COUNT).fill(null));
    }
    return this.chests.get(blockKey);
  }

  /**
   * 상자를 부쉈을 때: 기록을 지우고 안에 있던 아이템 목록을 돌려준다. (그 자리에 떨어뜨린다)
   * @returns {object[]}
   */
  removeChest(blockKey) {
    const slots = this.chests.get(blockKey);
    this.chests.delete(blockKey);
    return slots ? slots.filter(Boolean) : [];
  }

  notifyChange() {
    this.onChange?.();
  }

  toJSON() {
    return Object.fromEntries([...this.chests].filter(([, slots]) => slots.some(Boolean)));
  }

  /** 저장 데이터로 상자를 채운다. 모르는 아이템·잘못된 숫자는 버린다. */
  loadFromJSON(data) {
    this.chests.clear();
    if (!data || typeof data !== 'object') {
      return;
    }
    for (const [blockKey, savedSlots] of Object.entries(data)) {
      if (!Array.isArray(savedSlots)) {
        continue;
      }
      const slots = Array.from({ length: CHEST_SLOT_COUNT }, (_, index) => {
        const stack = savedSlots[index];
        const item = stack && getItem(stack.itemId);
        if (!item || !Number.isInteger(stack.count) || stack.count <= 0) {
          return null;
        }
        return createStack(stack.itemId, Math.min(stack.count, item.maxStack), stack.durability, stack.enchantments);
      });
      this.chests.set(blockKey, slots);
    }
  }
}
