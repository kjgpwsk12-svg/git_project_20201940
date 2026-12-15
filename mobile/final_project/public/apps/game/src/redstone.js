/**
 * redstone.js
 * 역할: 간단한 레드스톤 회로. 레버·버튼·압력판이 켜지면 레드스톤 가루를 따라 신호가 퍼지고,
 *       신호를 받은 레드스톤 램프는 빛나고 문은 열린다.
 * 사용처: game.js
 * 의존: config.js
 *
 * 규칙 (마인크래프트를 단순하게 따름)
 *   - 신호원: 켜진 레버·버튼·압력판. 신호원은 상하좌우앞뒤 6칸에 신호를 주고,
 *     자기가 붙어 있는 아래 블록도 "강하게" 켜서 그 블록의 6칸 이웃까지 신호를 준다.
 *   - 가루: 신호를 받은 가루는 세기 15. 이어진 가루를 지날 때마다 1씩 약해져 15칸까지 간다.
 *     (옆으로 이어진 가루와, 한 칸 위·아래 계단처럼 놓인 가루로 전한다)
 *     켜진 가루는 자기 아래 블록과 옆 4칸에 신호를 준다.
 *   - 램프: 신호를 받으면 켜진다. 문: 신호가 새로 들어오면 열리고, 끊기면 닫힌다. (손으로 연 문은 그대로)
 *   - 돌 버튼은 1초, 압력판은 아무도 없게 된 뒤 1초 동안 켜져 있다.
 *
 * 블록이 바뀔 때(설치·파괴·켜짐) 그 둘레 16칸만 다시 계산한다.
 */
import { CONFIG, BLOCK_INFO, getDoorBlockId } from './config.js';

const NEIGHBORS = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]];
const SIDES = [[1, 0], [-1, 0], [0, 1], [0, -1]];
const VERTICAL_SCAN_BLOCKS = 8;

function getKey(x, y, z) {
  return `${x},${y},${z}`;
}

/** 레드스톤 계산에 영향을 주는 블록인지 (부품·문) */
function isRelevantBlock(blockId) {
  const info = BLOCK_INFO[blockId];
  return Boolean(info?.redstone || info?.shape === 'door');
}

/** 켜짐 ↔ 꺼짐 블록 번호 (켜짐 = 꺼짐 + 1) */
function getSwitchedId(blockId, isPowered) {
  const info = BLOCK_INFO[blockId];
  if (info.isPowered === isPowered) {
    return blockId;
  }
  return isPowered ? blockId + 1 : blockId - 1;
}

export class RedstoneSystem {
  /**
   * @param {import('./world.js').World} world
   */
  constructor(world) {
    this.world = world;
    this.pendingBoxes = [];
    this.isApplying = false;
    // 저절로 꺼지는 부품(버튼·압력판): 위치 키 → { x, y, z, timeLeft }
    this.timers = new Map();
    // 문이 마지막으로 받던 신호 (신호가 바뀔 때만 문을 움직인다)
    this.doorPower = new Map();
    this.onDoorMoved = null;
  }

  /**
   * world.setBlock 이 블록을 바꿀 때마다 부른다.
   * @param {number} blockId - 새 블록
   * @param {number} previousId - 원래 블록
   */
  notifyChange(x, y, z, blockId, previousId) {
    if (this.isApplying || (!isRelevantBlock(blockId) && !isRelevantBlock(previousId))) {
      return;
    }
    this.pendingBoxes.push({ x, y, z });
  }

  /** 레버: 우클릭으로 켜고 끈다. */
  toggleLever(x, y, z) {
    const blockId = this.world.getBlock(x, y, z);
    this.world.setBlock(x, y, z, getSwitchedId(blockId, !BLOCK_INFO[blockId].isPowered));
  }

  /** 돌 버튼: 누르면 1초 동안 켜진다. @returns {boolean} 눌렸는지 (이미 눌려 있으면 false) */
  pressButton(x, y, z) {
    const blockId = this.world.getBlock(x, y, z);
    if (BLOCK_INFO[blockId].isPowered) {
      return false;
    }
    this.world.setBlock(x, y, z, getSwitchedId(blockId, true));
    this.timers.set(getKey(x, y, z), { x, y, z, timeLeft: CONFIG.STONE_BUTTON_PRESS_SEC });
    return true;
  }

  /**
   * 매 프레임: 압력판 밟기, 저절로 꺼지는 부품, 밀린 다시 계산.
   * @param {number} dt
   * @param {{x: number, y: number, z: number}[]} feetPositions - 플레이어·몹의 발 위치
   */
  update(dt, feetPositions) {
    const occupiedCells = new Set(feetPositions.map((position) =>
      getKey(Math.floor(position.x), Math.floor(position.y + 0.01), Math.floor(position.z))));
    // 압력판을 밟으면 켜진다
    for (const position of feetPositions) {
      const x = Math.floor(position.x);
      const y = Math.floor(position.y + 0.01);
      const z = Math.floor(position.z);
      const blockId = this.world.getBlock(x, y, z);
      if (BLOCK_INFO[blockId]?.redstone === 'plate' && !BLOCK_INFO[blockId].isPowered) {
        this.world.setBlock(x, y, z, getSwitchedId(blockId, true));
        this.timers.set(getKey(x, y, z), { x, y, z, timeLeft: CONFIG.PRESSURE_PLATE_RELEASE_SEC });
      }
    }
    for (const [key, timer] of this.timers) {
      const blockId = this.world.getBlock(timer.x, timer.y, timer.z);
      const info = BLOCK_INFO[blockId];
      if (!info?.isPowered || (info.redstone !== 'button' && info.redstone !== 'plate')) {
        this.timers.delete(key);
        continue;
      }
      // 압력판 위에 누가 있으면 계속 켜져 있다
      if (info.redstone === 'plate' && occupiedCells.has(key)) {
        timer.timeLeft = CONFIG.PRESSURE_PLATE_RELEASE_SEC;
        continue;
      }
      timer.timeLeft -= dt;
      if (timer.timeLeft <= 0) {
        this.timers.delete(key);
        this.world.setBlock(timer.x, timer.y, timer.z, getSwitchedId(blockId, false));
      }
    }
    if (this.pendingBoxes.length > 0) {
      const changes = this.pendingBoxes;
      this.pendingBoxes = [];
      this.recompute(changes);
    }
  }

  /** 바뀐 칸들 둘레의 회로를 다시 계산해서 가루·램프·문 상태를 맞춘다. */
  recompute(changes) {
    const radius = CONFIG.REDSTONE_UPDATE_RADIUS_BLOCKS;
    const minX = Math.min(...changes.map((change) => change.x)) - radius;
    const maxX = Math.max(...changes.map((change) => change.x)) + radius;
    const minZ = Math.min(...changes.map((change) => change.z)) - radius;
    const maxZ = Math.max(...changes.map((change) => change.z)) + radius;
    const minY = Math.max(0, Math.min(...changes.map((change) => change.y)) - VERTICAL_SCAN_BLOCKS);
    const maxY = Math.min(CONFIG.WORLD_HEIGHT_BLOCKS - 1, Math.max(...changes.map((change) => change.y)) + VERTICAL_SCAN_BLOCKS);

    // 1) 영역 안의 부품 모으기
    const parts = [];
    const dustByKey = new Map();
    for (let y = minY; y <= maxY; y++) {
      for (let z = minZ; z <= maxZ; z++) {
        for (let x = minX; x <= maxX; x++) {
          const blockId = this.world.getBlock(x, y, z);
          if (!isRelevantBlock(blockId)) {
            continue;
          }
          const part = { x, y, z, blockId, info: BLOCK_INFO[blockId], key: getKey(x, y, z) };
          parts.push(part);
          if (part.info.redstone === 'dust') {
            dustByKey.set(part.key, part);
          }
        }
      }
    }

    // 2) 신호원이 직접 주는 신호 (6칸 + 붙어 있는 아래 블록의 6칸)
    const powered = new Set();
    const markAround = (x, y, z) => {
      for (const [offsetX, offsetY, offsetZ] of NEIGHBORS) {
        powered.add(getKey(x + offsetX, y + offsetY, z + offsetZ));
      }
    };
    for (const part of parts) {
      const kind = part.info.redstone;
      if (part.info.isPowered && (kind === 'lever' || kind === 'button' || kind === 'plate')) {
        markAround(part.x, part.y, part.z);
        markAround(part.x, part.y - 1, part.z);
      }
    }

    // 3) 가루를 따라 신호 퍼뜨리기 (세기 15에서 한 칸마다 1씩 줄어든다)
    const strength = new Map();
    const queue = [];
    for (const [key, dust] of dustByKey) {
      if (powered.has(key)) {
        strength.set(key, CONFIG.REDSTONE_MAX_SIGNAL);
        queue.push(dust);
      }
    }
    while (queue.length > 0) {
      const dust = queue.shift();
      const nextStrength = strength.get(dust.key) - 1;
      if (nextStrength <= 0) {
        continue;
      }
      for (const [offsetX, offsetZ] of SIDES) {
        for (const offsetY of [0, 1, -1]) {
          const neighborKey = getKey(dust.x + offsetX, dust.y + offsetY, dust.z + offsetZ);
          const neighbor = dustByKey.get(neighborKey);
          if (neighbor && (strength.get(neighborKey) ?? 0) < nextStrength) {
            strength.set(neighborKey, nextStrength);
            queue.push(neighbor);
          }
        }
      }
    }
    // 켜진 가루는 아래 블록과 옆 4칸에 신호를 준다
    for (const [key, dust] of dustByKey) {
      if ((strength.get(key) ?? 0) > 0) {
        powered.add(getKey(dust.x, dust.y - 1, dust.z));
        for (const [offsetX, offsetZ] of SIDES) {
          powered.add(getKey(dust.x + offsetX, dust.y, dust.z + offsetZ));
        }
      }
    }

    // 4) 결과 적용 (여기서 바꾸는 블록은 다시 계산을 부르지 않는다)
    this.isApplying = true;
    for (const part of parts) {
      const kind = part.info.redstone;
      if (kind === 'dust') {
        this.setPowered(part, (strength.get(part.key) ?? 0) > 0);
      } else if (kind === 'lamp') {
        this.setPowered(part, powered.has(part.key));
      } else if ((kind === 'button' || kind === 'plate') && part.info.isPowered && !this.timers.has(part.key)) {
        // 불러온 저장에서 켜진 채 남은 버튼·압력판은 다시 꺼지도록 타이머를 건다
        this.timers.set(part.key, { x: part.x, y: part.y, z: part.z, timeLeft: CONFIG.STONE_BUTTON_PRESS_SEC });
      } else if (part.info.shape === 'door' && !part.info.isUpper) {
        this.updateDoor(part, powered);
      }
    }
    this.isApplying = false;
  }

  setPowered(part, isPowered) {
    const nextId = getSwitchedId(part.blockId, isPowered);
    if (nextId !== part.blockId) {
      this.world.setBlock(part.x, part.y, part.z, nextId);
    }
  }

  /** 문: 아래·위 칸 중 하나라도 신호를 받으면 열고, 신호가 끊기면 닫는다. 신호가 그대로면 건드리지 않는다. */
  updateDoor(part, powered) {
    const isPowered = powered.has(part.key) || powered.has(getKey(part.x, part.y + 1, part.z));
    const wasPowered = this.doorPower.get(part.key) ?? false;
    this.doorPower.set(part.key, isPowered);
    if (isPowered === wasPowered || part.info.isOpen === isPowered) {
      return;
    }
    const { facing } = part.info;
    this.world.setBlock(part.x, part.y, part.z, getDoorBlockId(facing, isPowered, false));
    if (BLOCK_INFO[this.world.getBlock(part.x, part.y + 1, part.z)]?.shape === 'door') {
      this.world.setBlock(part.x, part.y + 1, part.z, getDoorBlockId(facing, isPowered, true));
    }
    this.onDoorMoved?.(part);
  }
}

