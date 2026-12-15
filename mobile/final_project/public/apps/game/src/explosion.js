/**
 * explosion.js
 * 역할: 폭발(크리퍼). 둥글게 블록을 부수고, 거리에 따라 피해량을 계산한다.
 * 사용처: game.js
 * 의존: config.js
 *
 * 마인크래프트 규칙을 단순하게 따랐다.
 *   - 블록: 세기(power) 반지름 안의 블록이 부서지고, 그중 1/세기 확률로 아이템이 떨어진다.
 *     (실제 마인크래프트는 광선을 여러 갈래로 쏘아 블록마다 저항을 계산한다. 여기서는 둥근 범위만 쓴다)
 *   - 피해: 영향 = 1 − 거리 ÷ (세기 × 2), 피해 = (영향² + 영향) ÷ 2 × 7 × 세기 × 2 + 1
 *     난이도: 쉬움은 피해 ÷ 2 + 1, 어려움은 × 1.5 (마인크래프트와 같음)
 */
import { BLOCK, BLOCK_INFO } from './config.js';

// 이 블록은 폭발로 부서지지 않는다 (액체, 맨 아래 바닥)
const BLAST_PROOF = new Set([BLOCK.WATER, BLOCK.LAVA]);

/**
 * 폭발 범위의 블록을 부순다.
 * @param {import('./world.js').World} world
 * @param {THREE.Vector3} center
 * @param {number} power - 폭발 세기 (크리퍼 3)
 * @param {(blockId: number, x: number, y: number, z: number) => void} onBlockDestroyed - 부서진 블록마다 (아이템 드롭 판단용)
 */
export function destroyBlocksAround(world, center, power, onBlockDestroyed) {
  const radius = power;
  const minY = Math.max(1, Math.floor(center.y - radius));
  for (let y = minY; y <= Math.floor(center.y + radius); y++) {
    for (let z = Math.floor(center.z - radius); z <= Math.floor(center.z + radius); z++) {
      for (let x = Math.floor(center.x - radius); x <= Math.floor(center.x + radius); x++) {
        const distance = Math.hypot(x + 0.5 - center.x, y + 0.5 - center.y, z + 0.5 - center.z);
        // 가장자리는 조금 들쭉날쭉하게 남긴다 (둥근 구덩이가 너무 매끈하지 않게)
        if (distance > radius - Math.random() * 0.8) {
          continue;
        }
        const blockId = world.getBlock(x, y, z);
        if (blockId === BLOCK.AIR || BLAST_PROOF.has(blockId) || !BLOCK_INFO[blockId]) {
          continue;
        }
        world.setBlock(x, y, z, BLOCK.AIR);
        onBlockDestroyed(blockId, x, y, z);
      }
    }
  }
}

/**
 * 거리에 따른 폭발 피해 (난이도 보정 전)
 * @param {number} distance - 폭발 중심에서 몸 중심까지 거리
 * @param {number} power
 */
export function getExplosionDamage(distance, power) {
  const impact = 1 - distance / (power * 2);
  if (impact <= 0) {
    return 0;
  }
  return ((impact * impact + impact) / 2) * 7 * power * 2 + 1;
}

/** 난이도 보정 (마인크래프트: 쉬움 ÷2+1, 보통 그대로, 어려움 ×1.5) */
export function scaleDamageForDifficulty(damage, difficultyId) {
  if (difficultyId === 'easy') {
    return Math.min(damage, damage / 2 + 1);
  }
  if (difficultyId === 'hard') {
    return damage * 1.5;
  }
  return damage;
}
