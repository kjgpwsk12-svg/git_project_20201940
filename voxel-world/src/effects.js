/**
 * effects.js
 * 역할: 물약 효과 목록 (이름·색·시간). 플레이어 효과, 물약 아이템, 화면 표시가 함께 쓴다.
 * 사용처: items.js (물약), player.js (효과 적용), game.js (화면 표시)
 * 의존: config.js
 *
 * 효과 (마인크래프트 Java 값)
 *   신속 I: 이동 속도 +20% · 힘 I: 근접 공격력 +3 · 야간 투시: 어두운 곳도 밝게
 *   화염 저항: 용암·불 피해 없음 · 치유 I: 즉시 4 회복
 *   부유(별무리 군도 고유): 천천히 떨어지고 낙하 피해가 없다
 */
import { CONFIG } from './config.js';

/** 효과 id → { label, color(물약 색), durationSec(0 이면 즉시 효과) } */
export const EFFECTS = {
  swiftness: { label: '신속', color: 0x7cafc6, durationSec: CONFIG.POTION_DURATION_SEC },
  strength: { label: '힘', color: 0x932423, durationSec: CONFIG.POTION_DURATION_SEC },
  night_vision: { label: '야간 투시', color: 0x1f1fa1, durationSec: CONFIG.POTION_DURATION_SEC },
  fire_resistance: { label: '화염 저항', color: 0xe49a3a, durationSec: CONFIG.POTION_DURATION_SEC },
  healing: { label: '치유', color: 0xf82423, durationSec: 0 },
  slow_falling: { label: '부유', color: 0xd8c8ff, durationSec: CONFIG.SLOW_FALLING_DURATION_SEC },
};

/** 남은 초를 "2:31" 처럼 */
export function formatEffectTime(seconds) {
  const total = Math.max(0, Math.ceil(seconds));
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, '0')}`;
}
