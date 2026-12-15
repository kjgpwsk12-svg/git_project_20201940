/**
 * storage.js
 * 역할: localStorage 저장·불러오기. 월드는 "바꾼 블록"만, 플레이어는 모드·난이도·가방·체력·위치 등을 저장한다.
 * 사용처: main.js
 * 의존: config.js, world.js
 *
 * 블록 저장 형식 (키: CONFIG.STORAGE_KEY)
 *   { "version": 1, "blocks": { "10,5,-3": "brick", "11,5,-3": "air" } }   ("air" = 원래 있던 블록을 부순 칸)
 * NOTE: 형식을 바꾸면 기존 저장이 깨지므로 키의 버전(v1, v2)을 올린다.
 */
import { CONFIG, BLOCK, BLOCK_INFO, BLOCK_ID_BY_NAME } from './config.js';
// CONFIG 는 저장 지연 시간(SAVE_DELAY_MS)에 쓴다
import { getChunkCoord, getChunkKey } from './world.js';

const SAVE_FORMAT_VERSION = 1;

/**
 * 저장된 블록 변경을 불러온다. 없거나 깨졌으면 빈 기록.
 * @param {string} storageKey - 세계별 블록 저장 키 (world-store.js 의 getWorldStorageKeys)
 * @returns {Map<string, Map<string, number>>} 청크 키 → (블록 키 → 블록 번호)
 */
export function loadChangedBlocks(storageKey) {
  const changedBlocksByChunk = new Map();
  const saved = loadJson(storageKey);
  for (const [blockKey, blockName] of Object.entries(saved?.blocks ?? {})) {
    const blockId = BLOCK_ID_BY_NAME[blockName];
    const coords = blockKey.split(',').map(Number);
    // 저장 데이터도 사용자 입력처럼 믿지 않고 확인한다
    if (blockId === undefined || coords.length !== 3 || !coords.every(Number.isInteger)) {
      console.warn(`잘못된 저장 항목을 건너뜁니다: ${blockKey}=${blockName}`);
      continue;
    }
    const chunkKey = getChunkKey(getChunkCoord(coords[0]), getChunkCoord(coords[2]));
    if (!changedBlocksByChunk.has(chunkKey)) {
      changedBlocksByChunk.set(chunkKey, new Map());
    }
    changedBlocksByChunk.get(chunkKey).set(blockKey, blockId);
  }
  return changedBlocksByChunk;
}

/** 블록 변경 전체를 저장한다. */
export function saveChangedBlocks(storageKey, changedBlocksByChunk) {
  const blocks = {};
  for (const changedBlocks of changedBlocksByChunk.values()) {
    for (const [blockKey, blockId] of changedBlocks) {
      blocks[blockKey] = blockId === BLOCK.AIR ? 'air' : BLOCK_INFO[blockId].name;
    }
  }
  saveJson(storageKey, { version: SAVE_FORMAT_VERSION, blocks });
}

/**
 * JSON 을 읽는다. 없거나 깨졌으면 null (게임은 새로 시작한다)
 * @param {string} key
 */
export function loadJson(key) {
  try {
    const text = localStorage.getItem(key);
    return text ? JSON.parse(text) : null;
  } catch (error) {
    console.warn(`저장 데이터(${key})를 읽지 못해 새로 시작합니다:`, error);
    return null;
  }
}

/** JSON 으로 저장한다. 실패해도(저장 공간 부족·시크릿 모드) 게임은 계속된다. */
export function saveJson(key, data) {
  try {
    localStorage.setItem(key, JSON.stringify(data));
  } catch (error) {
    console.error(`저장하지 못했습니다(${key}):`, error);
  }
}

/**
 * 저장을 잠깐 미뤘다가 한 번에 하는 "저장 예약기". 짧은 시간에 여러 번 바뀌어도 저장은 한 번.
 * @param {() => void} saveFunction - 실제로 저장하는 함수
 */
export function createSaveScheduler(saveFunction) {
  let timerId = null;
  let isEnabled = true;
  return {
    schedule() {
      if (!isEnabled) {
        return;
      }
      clearTimeout(timerId);
      timerId = setTimeout(() => {
        timerId = null;
        saveFunction();
      }, CONFIG.SAVE_DELAY_MS);
    },
    // 창을 닫을 때처럼 기다릴 수 없을 때 바로 저장
    flush() {
      if (!isEnabled) {
        return;
      }
      clearTimeout(timerId);
      timerId = null;
      saveFunction();
    },
    // 초기화 직후 다시 저장되지 않도록 끈다
    disable() {
      clearTimeout(timerId);
      isEnabled = false;
    },
  };
}
