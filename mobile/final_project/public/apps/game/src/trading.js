/**
 * trading.js
 * 역할: 주민 거래. 직업마다 거래 목록이 있고, 주민은 거래할수록 경험치가 쌓여 레벨이 오르며 새 거래가 열린다.
 *       거래 화면(목록·레벨 막대)을 그리고, 거래 버튼을 누르면 재료를 내고 물건을 받는다.
 * 사용처: game.js
 * 의존: config.js, items.js, icons.js, ui.js
 *
 * 규칙 (마인크래프트 Java 기준)
 *   - 화폐는 에메랄드. 주민은 물건을 사서(→ 에메랄드) 팔기도 한다(에메랄드 →).
 *   - 주민 레벨 5단계: 신참 · 견습생 · 숙련공 · 전문가 · 달인. 필요한 주민 경험치 0 · 10 · 70 · 150 · 250
 *   - 거래마다 횟수 제한(maxUses)이 있고, 다 쓰면 "품절". 일정 시간마다 다시 채워진다.
 *   - 거래할 때마다 플레이어도 경험치 3~6을 얻는다.
 *   거래 목록(무엇을 얼마에)은 이 게임의 아이템에 맞춰 정했다.
 */
import { CONFIG } from './config.js';
import { getItem } from './items.js';
import { getItemIcon } from './icons.js';
import { getRequiredElement } from './ui.js';

export const VILLAGER_LEVELS = [
  { label: '신참', xp: 0 },
  { label: '견습생', xp: 10 },
  { label: '숙련공', xp: 70 },
  { label: '전문가', xp: 150 },
  { label: '달인', xp: 250 },
];

const item = (itemId, count) => ({ itemId, count });

/**
 * 직업별 거래. level: 이 레벨이 되면 열린다(1~5), give: 플레이어가 내는 것(1~2가지), get: 받는 것,
 * maxUses: 다시 채워지기 전까지 횟수, xp: 주민이 얻는 경험치
 */
export const PROFESSIONS = {
  farmer: {
    label: '농부',
    trades: [
      { level: 1, give: [item('wheat', 20)], get: item('emerald', 1), maxUses: 16, xp: 2 },
      { level: 1, give: [item('emerald', 1)], get: item('bread', 6), maxUses: 16, xp: 1 },
      { level: 2, give: [item('potato', 26)], get: item('emerald', 1), maxUses: 16, xp: 10 },
      { level: 2, give: [item('carrot', 22)], get: item('emerald', 1), maxUses: 16, xp: 10 },
      { level: 3, give: [item('melon', 4)], get: item('emerald', 1), maxUses: 12, xp: 20 },
      { level: 3, give: [item('emerald', 1)], get: item('apple', 4), maxUses: 16, xp: 5 },
      { level: 4, give: [item('emerald', 3)], get: item('cooked_beef', 6), maxUses: 12, xp: 15 },
      { level: 5, give: [item('emerald', 4)], get: item('golden_apple', 1), maxUses: 8, xp: 30 },
    ],
  },
  smith: {
    label: '대장장이',
    trades: [
      { level: 1, give: [item('coal', 15)], get: item('emerald', 1), maxUses: 16, xp: 2 },
      { level: 1, give: [item('emerald', 1)], get: item('stone_pickaxe', 1), maxUses: 12, xp: 1 },
      { level: 2, give: [item('iron_ingot', 4)], get: item('emerald', 1), maxUses: 12, xp: 10 },
      { level: 2, give: [item('emerald', 5)], get: item('iron_helmet', 1), maxUses: 12, xp: 5 },
      { level: 3, give: [item('flint', 30)], get: item('emerald', 1), maxUses: 12, xp: 20 },
      { level: 3, give: [item('emerald', 5)], get: item('shield', 1), maxUses: 12, xp: 10 },
      { level: 4, give: [item('diamond', 1)], get: item('emerald', 1), maxUses: 12, xp: 30 },
      { level: 4, give: [item('emerald', 9)], get: item('iron_chestplate', 1), maxUses: 12, xp: 15 },
      { level: 5, give: [item('emerald', 13), item('diamond', 1)], get: item('diamond_pickaxe', 1), maxUses: 3, xp: 30 },
    ],
  },
  fisherman: {
    label: '어부',
    trades: [
      { level: 1, give: [item('string', 20)], get: item('emerald', 1), maxUses: 16, xp: 2 },
      // 에메랄드 1 + 생선 6 → 구운 생선 6 (마인크래프트와 같은 두 가지 재료 거래)
      { level: 1, give: [item('emerald', 1), item('raw_fish', 6)], get: item('cooked_fish', 6), maxUses: 16, xp: 1 },
      { level: 2, give: [item('raw_fish', 15)], get: item('emerald', 1), maxUses: 16, xp: 10 },
      { level: 2, give: [item('emerald', 3)], get: item('fishing_rod', 1), maxUses: 3, xp: 5 },
      { level: 3, give: [item('ink_sac', 5)], get: item('emerald', 1), maxUses: 12, xp: 20 },
      { level: 4, give: [item('boat', 1)], get: item('emerald', 1), maxUses: 12, xp: 30 },
      { level: 5, give: [item('emerald', 6)], get: item('gold_ingot', 3), maxUses: 12, xp: 30 },
    ],
  },
  jeweler: {
    label: '보석상',
    trades: [
      { level: 1, give: [item('gold_ingot', 3)], get: item('emerald', 1), maxUses: 12, xp: 2 },
      { level: 1, give: [item('emerald', 1)], get: item('redstone', 2), maxUses: 12, xp: 1 },
      { level: 2, give: [item('emerald', 1)], get: item('glass', 4), maxUses: 12, xp: 5 },
      { level: 2, give: [item('redstone', 16)], get: item('emerald', 1), maxUses: 12, xp: 10 },
      { level: 3, give: [item('emerald', 2)], get: item('book', 1), maxUses: 12, xp: 10 },
      { level: 4, give: [item('emerald', 8)], get: item('diamond', 1), maxUses: 6, xp: 15 },
      { level: 5, give: [item('emerald', 10), item('book', 1)], get: item('enchanting_table', 1), maxUses: 3, xp: 30 },
    ],
  },
};

/** 주민 경험치 → 레벨 (1~5) */
export function getVillagerLevel(xp) {
  let level = 1;
  VILLAGER_LEVELS.forEach((info, index) => {
    if (xp >= info.xp) {
      level = index + 1;
    }
  });
  return level;
}

/** 주민에게 거래 기록이 없으면 만든다. (몹 객체에 붙는다) */
export function ensureTradeState(villager) {
  villager.tradeXp ??= 0;
  villager.tradeUses ??= [];
  villager.restockTimer ??= CONFIG.VILLAGER_RESTOCK_SEC;
  return villager;
}

/** 시간이 지나면 품절된 거래가 다시 채워진다. */
export function updateRestock(villager, dt) {
  if (!villager.tradeUses?.some((uses) => uses > 0)) {
    return;
  }
  villager.restockTimer -= dt;
  if (villager.restockTimer <= 0) {
    villager.restockTimer = CONFIG.VILLAGER_RESTOCK_SEC;
    villager.tradeUses = [];
  }
}

export class TradeScreen {
  /**
   * @param {{countItem: Function, removeItem: Function, giveItem: Function, onTraded: Function, onLevelUp: Function}} callbacks
   *   countItem(itemId) → 가진 개수, removeItem(itemId, count), giveItem(itemId, count),
   *   onTraded(), onLevelUp(levelLabel)
   */
  constructor(callbacks) {
    this.callbacks = callbacks;
    this.screen = getRequiredElement('trade-screen');
    this.titleElement = getRequiredElement('trade-title');
    this.levelText = getRequiredElement('trade-level-text');
    this.meterFill = getRequiredElement('trade-meter-fill');
    this.list = getRequiredElement('trade-list');
    this.villager = null;
    this.list.addEventListener('click', (event) => {
      const button = event.target.closest('[data-trade-index]');
      if (button && !button.disabled) {
        this.trade(Number(button.dataset.tradeIndex));
      }
    });
  }

  get isOpen() {
    return this.villager !== null;
  }

  open(villager) {
    this.villager = ensureTradeState(villager);
    this.screen.classList.remove('is-hidden');
    this.render();
  }

  close() {
    this.villager = null;
    this.screen.classList.add('is-hidden');
  }

  /** 지금 주민이 열어 둔 거래 목록 (레벨까지) */
  getOpenTrades() {
    const level = getVillagerLevel(this.villager.tradeXp);
    return PROFESSIONS[this.villager.profession].trades
      .map((trade, index) => ({ trade, index }))
      .filter(({ trade }) => trade.level <= level);
  }

  canAfford(trade) {
    return trade.give.every((cost) => this.callbacks.countItem(cost.itemId) >= cost.count);
  }

  trade(index) {
    const villager = this.villager;
    const trade = PROFESSIONS[villager.profession].trades[index];
    const uses = villager.tradeUses[index] ?? 0;
    if (!trade || uses >= trade.maxUses || !this.canAfford(trade)) {
      return;
    }
    const levelBefore = getVillagerLevel(villager.tradeXp);
    for (const cost of trade.give) {
      this.callbacks.removeItem(cost.itemId, cost.count);
    }
    this.callbacks.giveItem(trade.get.itemId, trade.get.count);
    villager.tradeUses[index] = uses + 1;
    villager.tradeXp += trade.xp;
    this.callbacks.onTraded();
    const levelAfter = getVillagerLevel(villager.tradeXp);
    if (levelAfter > levelBefore) {
      this.callbacks.onLevelUp(VILLAGER_LEVELS[levelAfter - 1].label);
    }
    this.render();
  }

  render() {
    const villager = this.villager;
    if (!villager) {
      return;
    }
    const profession = PROFESSIONS[villager.profession];
    const level = getVillagerLevel(villager.tradeXp);
    this.titleElement.textContent = `${profession.label} · ${VILLAGER_LEVELS[level - 1].label}`;
    const nextLevel = VILLAGER_LEVELS[level];
    if (nextLevel) {
      const currentFloor = VILLAGER_LEVELS[level - 1].xp;
      this.levelText.textContent = `레벨 ${level} · 다음 레벨(${nextLevel.label})까지 ${nextLevel.xp - villager.tradeXp}`;
      this.meterFill.style.width = `${((villager.tradeXp - currentFloor) / (nextLevel.xp - currentFloor)) * 100}%`;
    } else {
      this.levelText.textContent = '레벨 5 · 최고 레벨';
      this.meterFill.style.width = '100%';
    }
    this.list.replaceChildren(...this.getOpenTrades().map(({ trade, index }) => this.createRow(trade, index)));
    // 아직 잠긴 다음 레벨 거래 수를 알려 준다
    const lockedCount = profession.trades.filter((trade) => trade.level > level).length;
    if (lockedCount > 0) {
      const hint = document.createElement('li');
      hint.className = 'trade-locked';
      hint.textContent = `🔒 거래를 더 하면 새 거래 ${lockedCount}개가 열려요`;
      this.list.append(hint);
    }
  }

  createRow(trade, index) {
    const row = document.createElement('li');
    const uses = this.villager.tradeUses[index] ?? 0;
    const isSoldOut = uses >= trade.maxUses;
    const isAffordable = this.canAfford(trade);
    row.className = `trade-row${isSoldOut ? ' is-sold-out' : ''}`;
    const giveParts = trade.give.flatMap((cost, costIndex) => {
      const cell = createItemCell(cost, this.callbacks.countItem(cost.itemId) >= cost.count);
      return costIndex === 0 ? [cell] : [createText('trade-plus', '+'), cell];
    });
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'menu-button trade-button';
    button.dataset.tradeIndex = String(index);
    button.disabled = isSoldOut || !isAffordable;
    button.textContent = isSoldOut ? '품절' : '거래';
    row.append(
      ...giveParts,
      createText('trade-arrow', '→'),
      createItemCell(trade.get, true),
      createText('trade-stock', `${trade.maxUses - uses}/${trade.maxUses}`),
      button,
    );
    return row;
  }
}

/** 아이템 그림 + 개수 + 이름. 모자라면 빨갛게 */
function createItemCell({ itemId, count }, isEnough) {
  const cell = document.createElement('span');
  cell.className = `trade-item${isEnough ? '' : ' is-missing'}`;
  const icon = document.createElement('canvas');
  const source = getItemIcon(itemId);
  icon.width = source.width;
  icon.height = source.height;
  icon.getContext('2d').drawImage(source, 0, 0);
  const label = getItem(itemId).label;
  cell.title = label;
  cell.append(icon, createText('trade-count', `${label} ×${count}`));
  return cell;
}

function createText(className, text) {
  const span = document.createElement('span');
  span.className = className;
  span.textContent = text;
  return span;
}
