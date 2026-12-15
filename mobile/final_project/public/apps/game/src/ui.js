/**
 * ui.js
 * 역할: 게임 중 화면 위 HTML(단축바·체력·배고픔·방어·공격 게이지·알림)과 시작·게임 오버 화면.
 *       아이템 칸 그리기(renderSlot)는 가방 화면도 같이 쓴다.
 * 사용처: main.js, inventory-screen.js
 * 의존: items.js, icons.js, inventory.js
 * NOTE: 여기서 찾는 id 는 index.html 과 철자가 같아야 한다.
 */
import { getItem, getMaxDurability } from './items.js';
import { describeEnchantments } from './enchantments.js';
import { getItemIcon, ICON_SIZE_PX } from './icons.js';
import { HOTBAR_SIZE } from './inventory.js';

const LOW_HEALTH_RATIO = 0.3;

/** id 로 요소를 찾고, 없으면 원인을 바로 알 수 있는 오류를 낸다. */
export function getRequiredElement(id) {
  const element = document.getElementById(id);
  if (!element) {
    throw new Error(`index.html 에 id="${id}" 요소가 없습니다.`);
  }
  return element;
}

// ===== 1. 아이템 칸 =====

/** 빈 아이템 칸 요소: 아이콘 캔버스 + 개수 + 내구도 막대 */
export function createSlotElement(extraClass = '') {
  const slot = document.createElement('div');
  slot.className = `item-slot ${extraClass}`.trim();
  const icon = document.createElement('canvas');
  icon.className = 'item-icon';
  icon.width = ICON_SIZE_PX;
  icon.height = ICON_SIZE_PX;
  const count = document.createElement('span');
  count.className = 'item-count';
  const durability = document.createElement('div');
  durability.className = 'item-durability';
  durability.append(document.createElement('div'));
  slot.append(icon, count, durability);
  return slot;
}

/**
 * 칸에 아이템을 그린다.
 * @param {HTMLElement} slot - createSlotElement 로 만든 요소
 * @param {object|null} stack - { itemId, count, durability? }
 * @param {{isInfinite?: boolean}} [options] - 크리에이티브: 개수 대신 무한
 */
export function renderSlot(slot, stack, options = {}) {
  const icon = slot.querySelector('.item-icon');
  const context = icon.getContext('2d');
  context.clearRect(0, 0, icon.width, icon.height);
  const countLabel = slot.querySelector('.item-count');
  const durabilityBar = slot.querySelector('.item-durability');
  // 마법이 붙은 아이템은 보라색으로 빛나고, 이름 옆에 마법 목록을 보여준다
  const enchantText = describeEnchantments(stack);
  slot.classList.toggle('is-enchanted', Boolean(enchantText));
  slot.title = stack ? `${getItem(stack.itemId).label}${enchantText ? ` (${enchantText})` : ''}` : '';
  if (!stack) {
    countLabel.textContent = '';
    durabilityBar.style.display = 'none';
    return;
  }
  context.drawImage(getItemIcon(stack.itemId), 0, 0);
  countLabel.textContent = options.isInfinite || stack.count <= 1 ? '' : String(stack.count);
  const maxDurability = getMaxDurability(stack.itemId);
  const isWorn = maxDurability > 0 && stack.durability < maxDurability;
  durabilityBar.style.display = isWorn ? 'block' : 'none';
  if (isWorn) {
    const ratio = stack.durability / maxDurability;
    // 내구도가 줄수록 초록 → 빨강
    durabilityBar.firstChild.style.width = `${ratio * 100}%`;
    durabilityBar.firstChild.style.background = `hsl(${ratio * 120}, 80%, 50%)`;
  }
}

// ===== 2. 게임 화면 UI =====

export class GameUi {
  constructor() {
    this.pauseScreen = getRequiredElement('pause-screen');
    this.pauseWorldName = getRequiredElement('pause-world-name');
    this.resumeButton = getRequiredElement('resume-button');
    this.quitButton = getRequiredElement('quit-button');
    this.worldRuleBadges = getRequiredElement('world-rule-badges');
    this.commandBar = getRequiredElement('command-bar');
    this.commandInput = getRequiredElement('command-input');
    this.gameOverScreen = getRequiredElement('game-over-screen');
    this.gameOverMessage = getRequiredElement('game-over-message');
    this.restartButton = getRequiredElement('restart-button');
    this.hotbar = getRequiredElement('hotbar');
    this.selectedItemLabel = getRequiredElement('selected-item-label');
    this.statusBars = getRequiredElement('status-bars');
    this.healthFill = getRequiredElement('health-fill');
    this.healthText = getRequiredElement('health-text');
    this.hungerFill = getRequiredElement('hunger-fill');
    this.hungerText = getRequiredElement('hunger-text');
    this.armorStatus = getRequiredElement('armor-status');
    this.armorText = getRequiredElement('armor-text');
    this.attackIndicator = getRequiredElement('attack-indicator');
    this.attackFill = getRequiredElement('attack-fill');
    this.actionProgress = getRequiredElement('action-progress');
    this.damageOverlay = getRequiredElement('damage-overlay');
    this.toast = getRequiredElement('toast');
    this.positionInfo = getRequiredElement('position-info');
    this.airBar = getRequiredElement('air-bar');
    this.airFill = getRequiredElement('air-fill');
    this.airText = getRequiredElement('air-text');
    this.underwaterOverlay = getRequiredElement('underwater-overlay');
    this.goalPanel = getRequiredElement('goal-panel');
    this.goalTitle = getRequiredElement('goal-title');
    this.goalHint = getRequiredElement('goal-hint');
    this.goalProgress = getRequiredElement('goal-progress');
    this.advancementPopup = getRequiredElement('advancement-popup');
    this.advancementTitle = getRequiredElement('advancement-title');
    this.advancementButton = getRequiredElement('advancement-button');
    this.advancementScreen = getRequiredElement('advancement-screen');
    this.advancementPath = getRequiredElement('advancement-path');
    this.advancementExplore = getRequiredElement('advancement-explore');
    this.advancementSummaryText = getRequiredElement('advancement-summary-text');
    this.advancementMeterFill = getRequiredElement('advancement-meter-fill');
    this.advancementCloseButton = getRequiredElement('advancement-close');
    // 생활 업데이트
    this.xpBar = getRequiredElement('xp-bar');
    this.xpFill = getRequiredElement('xp-fill');
    this.xpLevel = getRequiredElement('xp-level');
    this.sleepOverlay = getRequiredElement('sleep-overlay');
    this.settingsButton = getRequiredElement('settings-button');
    this.minimapCanvas = getRequiredElement('minimap');
    this.popupTimerId = null;
    this.hotbarSlots = Array.from({ length: HOTBAR_SIZE }, (_, index) => {
      const slot = createSlotElement('hotbar-slot');
      const keyNumber = document.createElement('span');
      keyNumber.className = 'hotbar-key';
      keyNumber.textContent = String(index + 1);
      slot.append(keyNumber);
      this.hotbar.append(slot);
      return slot;
    });
    this.toastTimerId = null;
    this.labelTimerId = null;
  }

  /** 단축바 9칸을 가방 내용으로 다시 그린다. */
  renderHotbar(inventory, selectedIndex, isCreative) {
    this.hotbarSlots.forEach((slot, index) => {
      renderSlot(slot, inventory.slots[index], { isInfinite: isCreative });
      slot.classList.toggle('is-selected', index === selectedIndex);
    });
  }

  /** 고른 아이템 이름을 잠깐 보여준다. */
  showSelectedItemLabel(stack) {
    this.selectedItemLabel.textContent = stack ? getItem(stack.itemId).label : '';
    this.selectedItemLabel.classList.add('is-visible');
    clearTimeout(this.labelTimerId);
    this.labelTimerId = setTimeout(() => this.selectedItemLabel.classList.remove('is-visible'), 1500);
  }

  /** 체력·배고픔·방어 막대. 크리에이티브에서는 숨긴다. */
  setStatus({ health, maxHealth, hunger, maxHunger, armor, isCreative, absorption = 0 }) {
    this.statusBars.classList.toggle('is-hidden', isCreative);
    this.healthFill.style.width = `${(health / maxHealth) * 100}%`;
    // 체력 1 = 하트 반 칸. 소수(2.5 피해)도 그대로 보여준다
    const absorptionText = absorption > 0 ? ` (+${Number(absorption.toFixed(1))})` : '';
    this.healthText.textContent = `체력 ${Number(health.toFixed(1))} / ${maxHealth}${absorptionText}`;
    this.statusBars.classList.toggle('has-absorption', absorption > 0);
    this.statusBars.classList.toggle('is-low-health', health / maxHealth < LOW_HEALTH_RATIO);
    this.hungerFill.style.width = `${(hunger / maxHunger) * 100}%`;
    this.hungerText.textContent = `배고픔 ${hunger} / ${maxHunger}`;
    this.armorStatus.classList.toggle('is-hidden', armor === 0);
    this.armorText.textContent = `방어 ${armor}`;
  }

  /** 공격 게이지: 다시 세게 때릴 수 있을 때까지 조준점 아래에 차오른다. */
  setAttackCharge(ratio) {
    const isCharging = ratio < 1;
    this.attackIndicator.classList.toggle('is-visible', isCharging);
    this.attackFill.style.width = `${ratio * 100}%`;
  }

  /** 먹기처럼 시간이 걸리는 행동의 진행도 (null 이면 숨김) */
  setActionProgress(ratio) {
    this.actionProgress.classList.toggle('is-visible', ratio !== null);
    if (ratio !== null) {
      this.actionProgress.firstElementChild.style.width = `${ratio * 100}%`;
    }
  }

  setDamageFlash(strength) {
    this.damageOverlay.style.opacity = String(strength);
  }

  showPauseScreen(isVisible) {
    this.pauseScreen.classList.toggle('is-hidden', !isVisible);
  }

  setWorldName(name) {
    this.pauseWorldName.textContent = name;
  }

  /** 일시정지 화면의 모드·난이도 버튼 중 고른 것을 강조한다. */
  /**
   * 멈춤 화면의 세계 규칙 안내 (읽기 전용). 게임 안에서 버튼으로 바꾸지 못하게 했다.
   * @param {string} modeLabel @param {string} difficultyLabel @param {boolean} allowsCommands
   */
  setWorldRules(modeLabel, difficultyLabel, allowsCommands) {
    const howToChange = allowsCommands
      ? '바꾸려면 게임 중 T 를 누르고 /gamemode 또는 /difficulty 명령어를 입력하세요.'
      : '바꾸려면 타이틀 → 세계 선택 → 세계 설정에서 고치세요.';
    const badges = [
      { text: modeLabel, kind: 'mode' },
      { text: `난이도 ${difficultyLabel}`, kind: 'difficulty' },
      { text: allowsCommands ? '명령어 켜짐' : '명령어 꺼짐', kind: allowsCommands ? 'on' : 'off' },
    ].map(({ text, kind }) => {
      const badge = document.createElement('span');
      badge.className = `rule-badge is-${kind}`;
      badge.textContent = text;
      return badge;
    });
    this.worldRuleBadges.replaceChildren(...badges);
    this.worldRuleBadges.title = howToChange;
  }

  /** 명령어 입력창 보이기·숨기기 */
  showCommandBar(isVisible, initialText = '') {
    this.commandBar.classList.toggle('is-hidden', !isVisible);
    if (isVisible) {
      this.commandInput.value = initialText;
      this.commandInput.focus();
    } else {
      this.commandInput.blur();
    }
  }

  showGameOver(isVisible, message = '') {
    this.gameOverScreen.classList.toggle('is-hidden', !isVisible);
    this.gameOverMessage.textContent = message;
  }

  showToast(message, durationMs = 2000) {
    this.toast.textContent = message;
    this.toast.classList.add('is-visible');
    clearTimeout(this.toastTimerId);
    this.toastTimerId = setTimeout(() => this.toast.classList.remove('is-visible'), durationMs);
  }

  /** 숨 막대: 숨이 줄었을 때만 보인다. (ratio 1 = 가득) */
  setAir(ratio, isVisible) {
    this.airBar.classList.toggle('is-hidden', !isVisible);
    if (isVisible) {
      this.airFill.style.width = `${ratio * 100}%`;
      // 물방울 10개로 보여준다 (마인크래프트 숨 표시와 같은 단위)
      this.airText.textContent = `숨 ${'●'.repeat(Math.ceil(ratio * 10))}`;
    }
  }

  /** 물속 화면 막의 진하기 (0 = 물 밖) */
  setUnderwater(strength) {
    this.underwaterOverlay.style.opacity = String(strength);
  }

  /** 오른쪽 위 다음 목표. goal 이 null 이면 모든 목표 완료 */
  setGoal(goal, progress, isVisible) {
    this.goalPanel.classList.toggle('is-hidden', !isVisible);
    if (!isVisible) {
      return;
    }
    const title = goal ? goal.label : '모든 목표 완료!';
    const hint = goal ? goal.hint : '바다를 탐험하고 보물을 찾아보세요';
    if (this.goalTitle.textContent !== title) {
      this.goalTitle.textContent = title;
      this.goalHint.textContent = hint;
    }
    this.goalProgress.textContent = `(${progress.done}/${progress.total})`;
  }

  /** 도전 과제 달성 알림을 4초 동안 보여준다. */
  showAdvancement(label) {
    this.advancementTitle.textContent = label;
    this.advancementPopup.classList.add('is-visible');
    clearTimeout(this.popupTimerId);
    this.popupTimerId = setTimeout(() => this.advancementPopup.classList.remove('is-visible'), 4000);
  }

  showAdvancementScreen(isVisible) {
    this.advancementScreen.classList.toggle('is-hidden', !isVisible);
  }

  /**
   * 도전 과제 화면을 그린다: 위쪽 "모험의 길"(순서 과제, 지금 할 단계는 금색), 아래쪽 "탐험"(순서 없음).
   * @param {object[]} advancements - ADVANCEMENTS
   * @param {(id: string) => boolean} isCompleted
   * @param {string|null} currentId - 지금 해야 할 순서 과제
   */
  renderAdvancementScreen(advancements, isCompleted, currentId) {
    const createCard = (advancement, stepNumber) => {
      const card = document.createElement('li');
      const isDone = isCompleted(advancement.id);
      const isCurrent = advancement.id === currentId;
      card.className = `advancement-card${isDone ? ' is-done' : ''}${isCurrent ? ' is-current' : ''}`;
      const icon = document.createElement('canvas');
      icon.className = 'advancement-icon';
      icon.width = ICON_SIZE_PX;
      icon.height = ICON_SIZE_PX;
      icon.getContext('2d').drawImage(getItemIcon(advancement.icon), 0, 0);
      const text = document.createElement('div');
      text.className = 'advancement-text';
      const title = document.createElement('strong');
      title.textContent = stepNumber ? `${stepNumber}. ${advancement.label}` : advancement.label;
      const hint = document.createElement('span');
      hint.textContent = advancement.hint;
      text.append(title, hint);
      const stateLabel = document.createElement('span');
      stateLabel.className = 'advancement-state';
      stateLabel.textContent = isDone ? '✔ 달성' : isCurrent ? '▶ 지금 목표' : '잠김';
      card.append(icon, text, stateLabel);
      return card;
    };
    const mainPath = advancements.filter((advancement) => advancement.isMainPath);
    const explore = advancements.filter((advancement) => !advancement.isMainPath);
    this.advancementPath.replaceChildren(...mainPath.map((advancement, index) => createCard(advancement, index + 1)));
    this.advancementExplore.replaceChildren(...explore.map((advancement) => createCard(advancement, 0)));
    const doneCount = advancements.filter((advancement) => isCompleted(advancement.id)).length;
    this.advancementSummaryText.textContent = `달성 ${doneCount} / ${advancements.length}`;
    this.advancementMeterFill.style.width = `${(doneCount / advancements.length) * 100}%`;
  }

  /** 경험치 막대: 레벨 숫자와 다음 레벨까지 진행도 */
  setXp(level, progress, isVisible) {
    this.xpBar.classList.toggle('is-hidden', !isVisible);
    this.xpFill.style.width = `${progress * 100}%`;
    this.xpLevel.textContent = level > 0 ? String(level) : '';
  }

  /** 잠들 때 화면을 검게 (0~1) */
  setSleepFade(strength) {
    this.sleepOverlay.style.opacity = String(strength);
  }

  setPositionInfo(text) {
    if (this.positionInfo.textContent !== text) {
      this.positionInfo.textContent = text;
    }
  }
}
