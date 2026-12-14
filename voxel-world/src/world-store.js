/**
 * world-store.js
 * 역할: 세계(월드) 목록 관리. 세계 만들기·삭제·최근 플레이 기록, 세계별 저장 키, 시드 해석, 입장 요청.
 * 사용처: main.js, title-screen.js, game.js
 * 의존: config.js, storage.js
 *
 * 저장 구조
 *   voxelWorld:worlds:v1                 → 세계 목록 [{ id, name, seed, mode, difficulty, createdAt, lastPlayedAt }]
 *   voxelWorld:world:<id>:blocks:v1      → 그 세계에서 바꾼 블록
 *   voxelWorld:world:<id>:player:v2      → 그 세계의 플레이어·가방·화로 등
 */
import { CONFIG, DIFFICULTY } from './config.js';
import { loadJson, saveJson } from './storage.js';

// 타이틀 화면 → 게임으로 넘어갈 때 "어느 세계에 들어갈지"를 새로고침 너머로 전달하는 키
const LAUNCH_KEY = 'voxelWorld:launchWorldId';
const MAX_NAME_LENGTH = 32;
const INT32_RANGE = 2 ** 32;

/** 세계 하나의 저장 키 */
export function getWorldStorageKeys(worldId) {
  return {
    blocks: `voxelWorld:world:${worldId}:blocks:v1`,
    player: `voxelWorld:world:${worldId}:player:v2`,
  };
}

/**
 * 시드 입력을 숫자로 바꾼다. (마인크래프트와 같은 규칙)
 *   - 비어 있으면 무작위
 *   - 정수면 그 숫자
 *   - 글자면 Java 의 String.hashCode 와 같은 방식으로 숫자로 바꾼다 ("나무" 같은 단어도 시드가 된다)
 * @param {string} text
 * @returns {number} 32비트 정수
 */
export function parseSeed(text) {
  const trimmed = String(text ?? '').trim();
  if (trimmed === '') {
    return Math.floor(Math.random() * INT32_RANGE) - INT32_RANGE / 2;
  }
  if (/^-?\d+$/.test(trimmed)) {
    const number = Number(trimmed);
    if (Number.isSafeInteger(number)) {
      return number | 0;
    }
  }
  let hash = 0;
  for (const char of trimmed) {
    hash = (Math.imul(31, hash) + char.charCodeAt(0)) | 0;
  }
  return hash;
}

/** 새로고침 후 이 세계로 바로 들어가도록 표시한다. */
export function requestLaunch(worldId) {
  try {
    sessionStorage.setItem(LAUNCH_KEY, worldId);
  } catch (error) {
    console.error('세계 입장 정보를 저장하지 못했습니다:', error);
  }
}

/** 입장 요청을 꺼낸다. (한 번 꺼내면 지워진다) */
export function takeLaunchRequest() {
  try {
    const worldId = sessionStorage.getItem(LAUNCH_KEY);
    sessionStorage.removeItem(LAUNCH_KEY);
    return worldId;
  } catch (error) {
    console.warn('세계 입장 정보를 읽지 못했습니다:', error);
    return null;
  }
}

export class WorldStore {
  constructor() {
    const saved = loadJson(CONFIG.WORLDS_INDEX_KEY);
    this.worlds = Array.isArray(saved) ? saved.filter((world) => this.isValidWorld(world)) : [];
    this.migrateLegacySave();
  }

  /** 저장된 세계 정보가 올바른 모양인지 */
  isValidWorld(world) {
    return typeof world?.id === 'string' && typeof world.name === 'string' && Number.isInteger(world.seed)
      && (world.mode === 'survival' || world.mode === 'creative') && world.difficulty in DIFFICULTY;
  }

  save() {
    saveJson(CONFIG.WORLDS_INDEX_KEY, this.worlds);
  }

  /** 세계 선택 기능 이전에 하던 저장이 있으면 "예전 세계"로 옮긴다. */
  migrateLegacySave() {
    const legacyBlocks = loadJson(CONFIG.LEGACY_BLOCKS_KEY);
    const legacyPlayer = loadJson(CONFIG.LEGACY_PLAYER_KEY);
    if (!legacyBlocks && !legacyPlayer) {
      return;
    }
    const world = this.createWorld({
      name: '예전 세계',
      seed: CONFIG.DEFAULT_WORLD_SEED,
      mode: legacyPlayer?.mode === 'creative' ? 'creative' : 'survival',
      difficulty: legacyPlayer?.difficulty in DIFFICULTY ? legacyPlayer.difficulty : 'normal',
    });
    const keys = getWorldStorageKeys(world.id);
    if (legacyBlocks) {
      saveJson(keys.blocks, legacyBlocks);
    }
    if (legacyPlayer) {
      saveJson(keys.player, legacyPlayer);
    }
    try {
      localStorage.removeItem(CONFIG.LEGACY_BLOCKS_KEY);
      localStorage.removeItem(CONFIG.LEGACY_PLAYER_KEY);
    } catch (error) {
      console.warn('예전 저장을 정리하지 못했습니다:', error);
    }
  }

  /** 최근에 플레이한 순서 */
  list() {
    return [...this.worlds].sort((first, second) => (second.lastPlayedAt ?? second.createdAt) - (first.lastPlayedAt ?? first.createdAt));
  }

  getWorld(worldId) {
    return this.worlds.find((world) => world.id === worldId) ?? null;
  }

  /**
   * 새 세계를 만든다.
   * @param {{name: string, seed: number, mode: string, difficulty: string}} options
   */
  createWorld({ name, seed, mode, difficulty }) {
    const now = Date.now();
    const world = {
      id: `${now.toString(36)}-${Math.floor(Math.random() * 1e6).toString(36)}`,
      name: (name || '새로운 세계').slice(0, MAX_NAME_LENGTH),
      seed,
      mode,
      difficulty,
      createdAt: now,
      lastPlayedAt: null,
    };
    this.worlds.push(world);
    this.save();
    return world;
  }

  /** 세계 정보를 고친다. (최근 플레이 시각, 모드·난이도 변경) */
  updateWorld(worldId, changes) {
    const world = this.getWorld(worldId);
    if (world) {
      Object.assign(world, changes);
      this.save();
    }
  }

  /** 세계와 그 저장 데이터를 지운다. */
  deleteWorld(worldId) {
    this.worlds = this.worlds.filter((world) => world.id !== worldId);
    this.save();
    const keys = getWorldStorageKeys(worldId);
    try {
      localStorage.removeItem(keys.blocks);
      localStorage.removeItem(keys.player);
    } catch (error) {
      console.error('세계 저장을 지우지 못했습니다:', error);
    }
  }
}
