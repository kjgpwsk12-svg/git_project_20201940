/**
 * ui.js
 * 역할: 게임 중 화면 위 HTML(단축바·체력·배고픔·방어·공격 게이지·알림)과 시작·게임 오버 화면.
 *       아이템 칸 그리기(renderSlot)는 가방 화면도 같이 쓴다.
 * 사용처: main.js, inventory-screen.js
 * 의존: items.js, icons.js, inventory.js
 * NOTE: 여기서 찾는 id 는 index.html 과 철자가 같아야 한다.
 */
import { getItem, getMaxDurability } from './items.js';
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
  slot.title = stack ? getItem(stack.itemId).label : '';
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
    this.modeChoices = getRequiredElement('mode-choices');
    this.difficultyChoices = getRequiredElement('difficulty-choices');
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
  setStatus({ health, maxHealth, hunger, maxHunger, armor, isCreative }) {
    this.statusBars.classList.toggle('is-hidden', isCreative);
    this.healthFill.style.width = `${(health / maxHealth) * 100}%`;
    // 체력 1 = 하트 반 칸. 소수(2.5 피해)도 그대로 보여준다
    this.healthText.textContent = `체력 ${Number(health.toFixed(1))} / ${maxHealth}`;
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
  setSelectedChoices(mode, difficultyId) {
    for (const button of this.modeChoices.querySelectorAll('button')) {
      button.classList.toggle('is-selected', button.dataset.mode === mode);
    }
    for (const button of this.difficultyChoices.querySelectorAll('button')) {
      button.classList.toggle('is-selected', button.dataset.difficulty === difficultyId);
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

  setPositionInfo(text) {
    if (this.positionInfo.textContent !== text) {
      this.positionInfo.textContent = text;
    }
  }
}
