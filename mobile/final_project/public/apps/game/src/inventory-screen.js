/**
 * inventory-screen.js
 * 역할: 가방 화면. 아이템 칸 옮기기, 갑옷 입기, 격자 조합(가방 2×2 · 작업대 3×3), 레시피 북, 화로, 상자, 마법 부여대, 크리에이티브 목록.
 * 사용처: game.js
 * 의존: config.js, items.js, recipes.js, inventory.js, furnace.js, ui.js, icons.js
 *
 * 마우스 조작 (마인크래프트와 같음)
 *   좌클릭: 칸 전체 집기 / 놓기 / 같은 아이템이면 합치기 / 다르면 바꾸기
 *   우클릭: 반 집기 / 1개씩 놓기
 *   Shift+좌클릭: 단축바 ↔ 가방, 갑옷은 바로 입기, 화로가 열려 있으면 재료·연료 칸으로
 *   결과 칸 클릭: 1번 만들기 · Shift+클릭: 가능한 만큼 만들어 가방에 넣기
 *   창 바깥 클릭: 들고 있던 아이템을 버린다
 *   들고 우클릭 드래그: 지나가는 칸마다 1개씩 놓기
 *   들고 좌클릭 드래그: 지나간 칸들에 고르게 나눠 놓기 (손을 뗄 때)
 *   Shift+좌클릭 드래그: 지나가는 칸마다 빠른 이동
 *   더블클릭: 같은 아이템을 손에 모으기 (한 묶음까지)
 *   칸 위에서 1~9: 그 칸과 단축바 칸 바꾸기 · Q: 1개 버리기 (Ctrl+Q: 묶음째)
 */
import { CONFIG } from './config.js';
import { getItem, ITEMS, ARMOR_SLOTS, ARMOR_SLOT_LABELS } from './items.js';
import {
  RECIPES, fitsInGrid, getIngredientCounts, getRecipeLayout, getRecipeSize, findMatchingRecipe,
} from './recipes.js';
import { HOTBAR_SIZE, SLOT_COUNT, createStack, canMergeStacks } from './inventory.js';
import { isFuel, isSmeltable } from './furnace.js';
import { isBrewingIngredient, isBottleItem, BOTTLE_SLOTS, BREWING_FUEL } from './brewing.js';
import { createSlotElement, renderSlot, getRequiredElement } from './ui.js';
import { getItemIcon } from './icons.js';
import { PlayerPreview } from './player-model.js';
import { CHEST_SLOT_COUNT } from './chests.js';
import { rollEnchantOptions, getEnchantmentLabel, getApplicableEnchantments } from './enchantments.js';

const MAX_CRAFT_REPEAT = 64;       // Shift+클릭으로 한 번에 만드는 최대 횟수
const PREVIEW_ICON_PX = 16;

export class InventoryScreen {
  /**
   * @param {{onDropStack: Function, onFurnaceChange: Function, onCrafted: Function, onChestChange?: Function,
   *   onSmeltTaken?: (itemId: string, count: number) => void, onEnchanted?: Function}} callbacks
   * @param {THREE.Material} blockItemMaterial - 캐릭터 미리보기에서 손에 든 블록 재질
   */
  constructor(callbacks, blockItemMaterial) {
    this.callbacks = callbacks;
    this.screen = getRequiredElement('inventory-screen');
    this.windowTitle = getRequiredElement('inventory-title');
    this.stationTitle = getRequiredElement('station-title');
    this.stationArea = getRequiredElement('station-area');
    this.armorContainer = getRequiredElement('armor-slots');
    this.previewBox = getRequiredElement('preview-box');
    this.mainContainer = getRequiredElement('main-slots');
    this.hotbarContainer = getRequiredElement('hotbar-slots');
    this.sidePanel = getRequiredElement('side-panel');
    this.sideTitle = getRequiredElement('side-title');
    this.sideStatus = getRequiredElement('side-status');
    this.sideContent = getRequiredElement('side-content');
    this.recipeBookToggle = getRequiredElement('recipe-book-toggle');
    this.cursorElement = getRequiredElement('cursor-stack');
    this.cursorSlot = createSlotElement('cursor-slot');
    this.cursorElement.append(this.cursorSlot);
    this.preview = new PlayerPreview(getRequiredElement('player-preview'), blockItemMaterial);
    this.isRecipeBookOpen = true;
    this.getHeldItemId = () => null;
    this.recipeBookToggle.addEventListener('click', () => {
      this.isRecipeBookOpen = !this.isRecipeBookOpen;
      this.updateSidePanelVisibility();
    });

    this.isOpen = false;
    this.inventory = null;
    this.isCreative = false;
    this.gridSize = 2;
    this.furnace = null;
    this.cursor = null;
    this.craftGrid = [];
    this.craftRecipe = null;
    this.recipeBook = null;
    this.slotViews = [];   // { element, ref } — 다시 그릴 칸 목록
    this.hoveredRef = null;  // 마우스를 올린 칸 (숫자키·Q 용)
    this.drag = null;        // 드래그 중: { mode: 'one' | 'split' | 'quick', views: [{element, ref}] }
    window.addEventListener('mouseup', () => this.finishDrag());

    this.screen.addEventListener('mousemove', (event) => {
      this.moveCursor(event);
      this.preview.lookAtPointer(event.clientX, event.clientY);
    });
    this.screen.addEventListener('mousedown', (event) => {
      // 창 바깥(배경)을 클릭하면 들고 있던 아이템을 버린다
      if (event.target === this.screen && this.cursor) {
        this.callbacks.onDropStack(this.cursor);
        this.cursor = null;
        this.render();
      }
    });
  }

  /**
   * 화면을 연다.
   * @param {{inventory: object, isCreative: boolean, gridSize: number, furnace: object|null, getHeldItemId: () => string|null}} options
   *   gridSize: 2 = 가방(E), 3 = 작업대 / getHeldItemId: 캐릭터 미리보기가 손에 들 아이템
   */
  open({ inventory, isCreative, gridSize, furnace, getHeldItemId, chest = null, enchanting = null, brewing = null }) {
    // chest: 상자 칸 배열 / enchanting: { getLevel(), spendLevels(n), getSeed() } 마법 부여대 / brewing: 양조대 상태
    Object.assign(this, { inventory, isCreative, gridSize, furnace, getHeldItemId, chest, enchanting, brewing, isOpen: true });
    this.enchantStack = null;
    this.craftGrid = new Array(gridSize * gridSize).fill(null);
    this.craftRecipe = null;
    this.screen.classList.remove('is-hidden');
    this.buildSlots();
    this.render();
    if (this.isPlayerInventory()) {
      this.preview.start();
    }
  }

  /** E 로 연 내 가방인지 (작업대·화로가 아니면 캐릭터와 갑옷 칸을 보여준다) */
  isPlayerInventory() {
    return !this.furnace && !this.chest && !this.enchanting && !this.brewing && this.gridSize === 2;
  }

  /** 작업대·가방처럼 조합 격자가 있는 화면인지 */
  hasCraftingGrid() {
    return !this.furnace && !this.chest && !this.enchanting && !this.brewing;
  }

  /** 왼쪽 패널: 크리에이티브 목록은 항상, 레시피 북은 버튼으로 열고 닫는다. 화로에서는 숨긴다 */
  updateSidePanelVisibility() {
    const hasRecipeBook = this.hasCraftingGrid() && !this.isCreativePalette() && !this.isCreative;
    const isVisible = this.isCreativePalette() || (hasRecipeBook && this.isRecipeBookOpen);
    this.sidePanel.classList.toggle('is-hidden', !isVisible);
    this.recipeBookToggle.classList.toggle('is-hidden', !hasRecipeBook);
    this.recipeBookToggle.classList.toggle('is-active', this.isRecipeBookOpen);
  }

  /** 닫는다. 조합 격자와 손에 든 아이템은 가방으로 돌려놓고, 자리가 없으면 버린다. */
  close() {
    if (!this.isOpen) {
      return;
    }
    this.returnCraftGrid();
    // 마법 부여대에 올려 둔 아이템은 가방으로 돌려놓는다
    if (this.enchantStack) {
      this.returnToInventory(this.enchantStack);
      this.enchantStack = null;
    }
    if (this.cursor && !this.isCreativePalette()) {
      this.returnToInventory(this.cursor);
    }
    this.cursor = null;
    this.drag = null;
    this.hoveredRef = null;
    this.isOpen = false;
    this.preview.stop();
    this.screen.classList.add('is-hidden');
  }

  /** 크리에이티브에서 E 로 연 화면 (조합 대신 아이템 목록) */
  isCreativePalette() {
    return this.isCreative && this.gridSize === 2 && this.hasCraftingGrid();
  }

  /** 아이템을 가방에 넣고, 남으면 버린다. */
  returnToInventory(stack) {
    const leftover = this.inventory.addStack(stack);
    if (leftover > 0) {
      this.callbacks.onDropStack({ ...stack, count: leftover });
    }
  }

  // ===== 1. 칸 다루기 (읽기·쓰기·넣을 수 있는지) =====

  createInventoryRef(index) {
    return {
      kind: 'inventory',
      index,
      get: () => this.inventory.slots[index],
      set: (stack) => this.inventory.setSlot(index, stack),
      accepts: () => true,
    };
  }

  createArmorRef(armorIndex) {
    return {
      kind: 'armor',
      get: () => this.inventory.armor[armorIndex],
      set: (stack) => this.inventory.setArmor(armorIndex, stack),
      accepts: (stack) => getItem(stack.itemId).armor?.slot === ARMOR_SLOTS[armorIndex],
    };
  }

  createFurnaceRef(slotName) {
    return {
      kind: 'furnace',
      isOutput: slotName === 'output',
      get: () => this.furnace[slotName],
      set: (stack) => {
        this.furnace[slotName] = stack && stack.count > 0 ? stack : null;
        this.callbacks.onFurnaceChange();
      },
      accepts: (stack) => (slotName === 'fuel' ? isFuel(stack.itemId) : slotName === 'input'),
    };
  }

  /** 양조대 칸: 재료·연료(불꽃 가루)·병 3개 */
  createBrewingRef(slotName) {
    return {
      kind: 'brewing',
      get: () => this.brewing[slotName],
      set: (stack) => {
        this.brewing[slotName] = stack && stack.count > 0 ? stack : null;
        this.callbacks.onBrewingChange?.();
      },
      accepts: (stack) => {
        if (slotName === 'ingredient') {
          return isBrewingIngredient(stack.itemId);
        }
        if (slotName === 'fuel') {
          return stack.itemId === BREWING_FUEL;
        }
        return isBottleItem(stack.itemId);
      },
    };
  }

  createChestRef(slotIndex) {
    return {
      kind: 'chest',
      get: () => this.chest[slotIndex],
      set: (stack) => {
        this.chest[slotIndex] = stack && stack.count > 0 ? stack : null;
        this.callbacks.onChestChange?.();
      },
      accepts: () => true,
    };
  }

  /** 마법 부여대 칸: 마법을 붙일 수 있고 아직 마법이 없는 아이템 하나만 */
  createEnchantRef() {
    return {
      kind: 'enchant',
      get: () => this.enchantStack,
      set: (stack) => {
        this.enchantStack = stack && stack.count > 0 ? stack : null;
      },
      accepts: (stack) => getApplicableEnchantments(stack.itemId).length > 0 && !stack.enchantments && stack.count === 1,
    };
  }

  createCraftRef(cellIndex) {
    return {
      kind: 'craft',
      get: () => this.craftGrid[cellIndex],
      set: (stack) => {
        this.craftGrid[cellIndex] = stack && stack.count > 0 ? stack : null;
        this.updateCraftResult();
      },
      accepts: () => true,
    };
  }

  createCraftOutputRef() {
    return {
      kind: 'craftOutput',
      isOutput: true,
      get: () => (this.craftRecipe ? createStack(this.craftRecipe.result.itemId, this.craftRecipe.result.count) : null),
      set: () => {},
      accepts: () => false,
    };
  }

  /** 칸 요소를 만들고 클릭을 연결한다. */
  addSlotView(container, ref, extraClass = '') {
    const element = createSlotElement(extraClass);
    const view = { element, ref };
    element.addEventListener('mousedown', (event) => {
      event.preventDefault();
      this.handleSlotMouseDown(view, event);
      this.render();
    });
    element.addEventListener('mouseenter', () => {
      this.hoveredRef = ref;
      this.handleSlotEnter(view);
    });
    element.addEventListener('mouseleave', () => {
      if (this.hoveredRef === ref) {
        this.hoveredRef = null;
      }
    });
    container.append(element);
    this.slotViews.push(view);
    return element;
  }

  // ===== 2. 화면 만들기 =====

  buildSlots() {
    this.slotViews = [];
    this.recipeBook = null;
    this.armorContainer.replaceChildren();
    this.mainContainer.replaceChildren();
    this.hotbarContainer.replaceChildren();
    this.sideContent.replaceChildren();
    this.stationArea.replaceChildren();
    this.sideStatus.textContent = '';

    // 내 가방(E)에서만 캐릭터를 보여주고, 갑옷 칸은 서바이벌에서만 (크리에이티브는 피해가 없다)
    const showsArmor = this.isPlayerInventory() && !this.isCreative;
    this.armorContainer.classList.toggle('is-hidden', !showsArmor);
    this.previewBox.classList.toggle('is-hidden', !this.isPlayerInventory());
    if (showsArmor) {
      ARMOR_SLOTS.forEach((slotName, armorIndex) => {
        const element = this.addSlotView(this.armorContainer, this.createArmorRef(armorIndex), 'armor-slot');
        element.dataset.placeholder = ARMOR_SLOT_LABELS[slotName];
      });
    }
    for (let index = HOTBAR_SIZE; index < SLOT_COUNT; index++) {
      this.addSlotView(this.mainContainer, this.createInventoryRef(index));
    }
    for (let index = 0; index < HOTBAR_SIZE; index++) {
      this.addSlotView(this.hotbarContainer, this.createInventoryRef(index));
    }

    if (this.furnace) {
      this.buildFurnacePanel();
    } else if (this.chest) {
      this.buildChestPanel();
    } else if (this.enchanting) {
      this.buildEnchantPanel();
    } else if (this.brewing) {
      this.buildBrewingPanel();
    } else {
      this.buildCraftingPanel();
      if (this.isCreativePalette()) {
        this.buildCreativePalette();
      }
    }
    this.updateSidePanelVisibility();
  }

  buildCraftingPanel() {
    const isWorkbench = this.gridSize === 3;
    this.windowTitle.textContent = isWorkbench ? '작업대' : '가방';
    this.stationTitle.textContent = isWorkbench ? '제작 (3×3)' : '제작';
    this.sideTitle.textContent = '레시피 북';
    this.sideStatus.textContent = isWorkbench
      ? '누르면 재료를 격자에 놓습니다. Shift: 가능한 만큼'
      : '가방은 2×2 만 만들 수 있어요. 큰 레시피는 작업대를 우클릭!';

    const area = document.createElement('div');
    area.className = 'crafting-area';
    const grid = document.createElement('div');
    grid.className = `craft-grid grid-${this.gridSize}`;
    for (let cellIndex = 0; cellIndex < this.gridSize * this.gridSize; cellIndex++) {
      this.addSlotView(grid, this.createCraftRef(cellIndex));
    }
    const arrow = document.createElement('div');
    arrow.className = 'craft-arrow';
    arrow.textContent = '➜';
    const output = document.createElement('div');
    output.className = 'craft-output';
    this.addSlotView(output, this.createCraftOutputRef(), 'output-slot');
    area.append(grid, arrow, output);
    this.stationArea.append(area);

    if (!this.isCreative) {
      this.recipeBook = document.createElement('div');
      this.recipeBook.className = 'recipe-book';
      this.sideContent.append(this.recipeBook);
    }
  }

  buildBrewingPanel() {
    this.windowTitle.textContent = '양조대';
    this.stationTitle.textContent = '물약 만들기';
    const panel = document.createElement('div');
    panel.className = 'brew-panel';
    panel.innerHTML = `
      <div class="brew-top">
        <div class="brew-fuel"></div>
        <div class="brew-progress"><div class="brew-progress-fill"></div></div>
        <div class="brew-ingredient"></div>
      </div>
      <div class="brew-bottles"></div>`;
    this.stationArea.append(panel);
    this.addSlotView(panel.querySelector('.brew-fuel'), this.createBrewingRef('fuel'));
    this.addSlotView(panel.querySelector('.brew-ingredient'), this.createBrewingRef('ingredient'));
    for (const slotName of BOTTLE_SLOTS) {
      this.addSlotView(panel.querySelector('.brew-bottles'), this.createBrewingRef(slotName));
    }
    const help = document.createElement('p');
    help.className = 'station-help';
    help.textContent = `왼쪽: 불꽃 가루(연료) · 오른쪽: 재료 · 아래: 병 3개 · 한 번 ${CONFIG.BREW_TIME_SEC}초. 물병 + 지옥 사마귀 → 어색한 물약 → 설탕·황금 당근·불꽃 가루·마그마 크림·반짝이는 수박·별 조각`;
    this.stationArea.append(help);
    this.brewingStatus = document.createElement('p');
    this.brewingStatus.className = 'station-help';
    this.stationArea.append(this.brewingStatus);
  }

  /** 양조 진행 막대와 남은 연료 */
  updateBrewingProgress() {
    if (!this.isOpen || !this.brewing) {
      return;
    }
    const fill = this.stationArea.querySelector('.brew-progress-fill');
    fill.style.height = `${(this.brewing.brewSec / CONFIG.BREW_TIME_SEC) * 100}%`;
    this.brewingStatus.textContent = this.brewing.brewSec > 0
      ? `🫧 끓는 중… (연료 ${this.brewing.fuelCharges}회 남음)`
      : `연료 ${this.brewing.fuelCharges}회 남음 — 재료와 맞는 병이 있으면 끓기 시작합니다`;
  }

  buildFurnacePanel() {
    this.windowTitle.textContent = '화로';
    this.stationTitle.textContent = '굽기';
    const panel = document.createElement('div');
    panel.className = 'furnace-panel';
    panel.innerHTML = `
      <div class="furnace-column">
        <div class="furnace-input"></div>
        <div class="furnace-flame"><div class="furnace-flame-fill"></div></div>
        <div class="furnace-fuel"></div>
      </div>
      <div class="furnace-arrow"><div class="furnace-arrow-fill"></div></div>
      <div class="furnace-output"></div>`;
    this.stationArea.append(panel);
    this.addSlotView(panel.querySelector('.furnace-input'), this.createFurnaceRef('input'));
    this.addSlotView(panel.querySelector('.furnace-fuel'), this.createFurnaceRef('fuel'));
    this.addSlotView(panel.querySelector('.furnace-output'), this.createFurnaceRef('output'), 'output-slot');
    const help = document.createElement('p');
    help.className = 'station-help';
    help.textContent = `위: 구울 재료(철광석·금광석·조약돌·모래·통나무·생고기·생선) · 아래: 연료(석탄·숯·나무) · 1개 = ${CONFIG.SMELT_TIME_SEC}초`;
    this.stationArea.append(help);
    this.furnaceStatus = document.createElement('p');
    this.furnaceStatus.className = 'station-help';
    this.stationArea.append(this.furnaceStatus);
  }

  buildChestPanel() {
    this.windowTitle.textContent = '가방';
    this.stationTitle.textContent = `보관함 (${CHEST_SLOT_COUNT}칸)`;
    const grid = document.createElement('div');
    grid.className = 'slot-grid chest-grid';
    for (let slotIndex = 0; slotIndex < CHEST_SLOT_COUNT; slotIndex++) {
      this.addSlotView(grid, this.createChestRef(slotIndex));
    }
    const help = document.createElement('p');
    help.className = 'station-help';
    help.textContent = 'Shift+클릭: 가방 ↔ 상자 바로 옮기기 · 상자를 부수면 안의 물건이 쏟아집니다';
    this.stationArea.append(grid, help);
  }

  /** 마법 부여대: 아이템 칸 1개 + 선택지 3개 (경험치 레벨을 써서 마법을 붙인다) */
  buildEnchantPanel() {
    this.windowTitle.textContent = '가방';
    this.stationTitle.textContent = '마법 부여';
    const panel = document.createElement('div');
    panel.className = 'enchant-panel';
    const slotBox = document.createElement('div');
    slotBox.className = 'enchant-slot';
    this.addSlotView(slotBox, this.createEnchantRef());
    this.enchantOptionsBox = document.createElement('div');
    this.enchantOptionsBox.className = 'enchant-options';
    panel.append(slotBox, this.enchantOptionsBox);
    const help = document.createElement('p');
    help.className = 'station-help';
    help.textContent = '도구·무기·갑옷·활을 올려놓고 마법을 고르세요. 경험치는 몹 사냥·광석 캐기·굽기·번식·낚시로 모읍니다.';
    this.stationArea.append(panel, help);
  }

  /** 마법 부여 선택지 버튼을 다시 그린다. */
  renderEnchantOptions() {
    if (!this.enchanting || !this.enchantOptionsBox) {
      return;
    }
    const options = this.enchantStack ? rollEnchantOptions(this.enchantStack.itemId, this.enchanting.getSeed()) : [];
    const playerLevel = this.enchanting.getLevel();
    const buttons = options.map((option) => {
      const button = document.createElement('button');
      button.type = 'button';
      const canAfford = this.isCreative || playerLevel >= option.requiredLevel;
      button.className = `enchant-option${canAfford ? '' : ' is-locked'}`;
      button.innerHTML = `<strong>${getEnchantmentLabel(option.enchantmentId, option.level)}</strong><span>레벨 ${option.cost} 사용 · ${option.requiredLevel} 이상 필요</span>`;
      button.addEventListener('mousedown', (event) => {
        event.preventDefault();
        if (canAfford && this.enchantStack) {
          this.applyEnchant(option);
        }
      });
      return button;
    });
    if (buttons.length === 0) {
      const empty = document.createElement('p');
      empty.className = 'station-help';
      empty.textContent = '왼쪽 칸에 마법을 붙일 아이템을 올려놓으세요.';
      buttons.push(empty);
    }
    this.enchantOptionsBox.replaceChildren(...buttons);
  }

  /** 고른 마법을 붙이고 레벨을 쓴다. */
  applyEnchant(option) {
    this.enchantStack.enchantments = { [option.enchantmentId]: option.level };
    if (!this.isCreative) {
      this.enchanting.spendLevels(option.cost);
    }
    this.callbacks.onEnchanted?.(this.enchantStack, option);
    this.render();
  }

  buildCreativePalette() {
    this.windowTitle.textContent = '크리에이티브';
    this.sideTitle.textContent = '모든 아이템';
    this.sideStatus.textContent = '클릭하면 한 묶음을 집습니다. Shift+클릭은 가방에 바로 넣기.';
    const grid = document.createElement('div');
    grid.className = 'slot-grid palette-grid';
    for (const itemId of Object.keys(ITEMS)) {
      const element = createSlotElement();
      renderSlot(element, createStack(itemId, 1), { isInfinite: true });
      element.addEventListener('mousedown', (event) => {
        event.preventDefault();
        const fullStack = createStack(itemId, getItem(itemId).maxStack);
        if (event.shiftKey) {
          this.inventory.addStack(fullStack);
        } else {
          this.cursor = fullStack;
        }
        this.render();
      });
      grid.append(element);
    }
    this.sideContent.append(grid);
  }

  // ===== 3. 클릭 처리 =====

  /** 드래그로 놓을 수 있는 칸인지 (결과 칸 제외, 비었거나 같은 아이템이 덜 찬 칸) */
  canDragInto(ref, stack) {
    if (ref.isOutput || ref.kind === 'craftOutput' || !ref.accepts(stack)) {
      return false;
    }
    const slotStack = ref.get();
    return !slotStack || (canMergeStacks(slotStack, stack) && slotStack.count < getItem(stack.itemId).maxStack);
  }

  /** 칸을 누른 순간: 더블클릭 모으기 → 드래그 시작 → 보통 클릭 순서로 처리한다. */
  handleSlotMouseDown(view, event) {
    const { ref } = view;
    const isOrdinarySlot = ref.kind !== 'craftOutput' && !ref.isOutput;
    // 더블클릭: 방금 집은 아이템과 같은 것을 손에 모은다
    if (event.button === 0 && event.detail >= 2 && this.cursor && !event.shiftKey && isOrdinarySlot && !ref.get()) {
      this.gatherToCursor();
      return;
    }
    if (event.button === 0 && event.shiftKey && !this.cursor && isOrdinarySlot) {
      this.drag = { mode: 'quick', views: [view] };
      this.quickMove(ref);
      return;
    }
    if (this.cursor && isOrdinarySlot && this.canDragInto(ref, this.cursor)) {
      if (event.button === 2) {
        this.drag = { mode: 'one', views: [view] };
        this.handleRightClick(ref, ref.get());
        return;
      }
      if (event.button === 0) {
        // 좌클릭은 손을 뗄 때 나눈다 (한 칸만 지나갔으면 보통 클릭과 같다)
        this.drag = { mode: 'split', views: [view] };
        view.element.classList.add('is-drag-target');
        return;
      }
    }
    this.handleSlotClick(ref, event.button, event.shiftKey);
  }

  /** 드래그 중 다른 칸에 마우스가 들어왔을 때 */
  handleSlotEnter(view) {
    const drag = this.drag;
    if (!drag || drag.views.some((visited) => visited.ref === view.ref)) {
      return;
    }
    if (drag.mode === 'quick') {
      if (view.ref.kind !== 'craftOutput' && !view.ref.isOutput && view.ref.get()) {
        drag.views.push(view);
        this.quickMove(view.ref);
        this.render();
      }
      return;
    }
    if (!this.cursor || !this.canDragInto(view.ref, this.cursor)) {
      return;
    }
    if (drag.mode === 'one') {
      drag.views.push(view);
      this.handleRightClick(view.ref, view.ref.get());
      this.render();
    } else if (drag.mode === 'split' && drag.views.length < this.cursor.count) {
      drag.views.push(view);
      view.element.classList.add('is-drag-target');
    }
  }

  /** 마우스를 뗐을 때: 좌클릭 드래그면 지나간 칸들에 고르게 나눈다. */
  finishDrag() {
    const drag = this.drag;
    this.drag = null;
    if (!drag || drag.mode !== 'split' || !this.isOpen) {
      return;
    }
    for (const { element } of drag.views) {
      element.classList.remove('is-drag-target');
    }
    if (!this.cursor) {
      return;
    }
    if (drag.views.length === 1) {
      this.handleLeftClick(drag.views[0].ref, drag.views[0].ref.get());
    } else {
      const cursor = this.cursor;
      const maxStack = getItem(cursor.itemId).maxStack;
      const share = Math.floor(cursor.count / drag.views.length);
      for (const { ref } of drag.views) {
        const slotStack = ref.get();
        const room = maxStack - (slotStack?.count ?? 0);
        const placed = Math.min(share, room);
        if (placed <= 0) {
          continue;
        }
        cursor.count -= placed;
        ref.set(slotStack ? { ...slotStack, count: slotStack.count + placed } : createStack(cursor.itemId, placed, cursor.durability, cursor.enchantments));
      }
      this.cursor = cursor.count > 0 ? cursor : null;
    }
    this.render();
  }

  /** 더블클릭: 가방·격자에서 손에 든 것과 같은 아이템을 한 묶음까지 모은다. (덜 찬 칸부터) */
  gatherToCursor() {
    const cursor = this.cursor;
    const maxStack = getItem(cursor.itemId).maxStack;
    const refs = this.slotViews.map((view) => view.ref)
      .filter((ref) => ref.kind === 'inventory' || ref.kind === 'craft' || ref.kind === 'chest')
      .filter((ref) => canMergeStacks(ref.get(), cursor))
      .sort((first, second) => first.get().count - second.get().count);
    for (const ref of refs) {
      if (cursor.count >= maxStack) {
        break;
      }
      const slotStack = ref.get();
      const moved = Math.min(slotStack.count, maxStack - cursor.count);
      cursor.count += moved;
      ref.set(slotStack.count - moved > 0 ? { ...slotStack, count: slotStack.count - moved } : null);
    }
  }

  /**
   * 마우스를 올린 칸에서 누른 키 (game.js 가 가방이 열려 있을 때 넘겨준다)
   * Digit1~9: 그 칸과 단축바 칸을 바꾼다 · KeyQ: 1개(Ctrl 이면 묶음째) 버린다
   */
  handleKey(code, isCtrl) {
    const ref = this.hoveredRef;
    if (!ref || this.cursor) {
      return;
    }
    if (code.startsWith('Digit')) {
      const hotbarIndex = Number(code.slice(5)) - 1;
      if (hotbarIndex < 0 || hotbarIndex >= HOTBAR_SIZE || ref.kind === 'craftOutput') {
        return;
      }
      const hotbarRef = this.createInventoryRef(hotbarIndex);
      if (hotbarRef.get() === ref.get() || (ref.kind === 'inventory' && ref.index === hotbarIndex)) {
        return;
      }
      const fromSlot = ref.get();
      const fromHotbar = hotbarRef.get();
      if (fromHotbar && !ref.accepts(fromHotbar)) {
        return;
      }
      if (ref.isOutput && fromHotbar) {
        return;
      }
      ref.set(fromHotbar);
      hotbarRef.set(fromSlot);
    } else if (code === 'KeyQ') {
      const slotStack = ref.get();
      if (!slotStack || ref.kind === 'craftOutput') {
        return;
      }
      const dropCount = isCtrl ? slotStack.count : 1;
      this.callbacks.onDropStack({ ...slotStack, count: dropCount });
      ref.set(slotStack.count - dropCount > 0 ? { ...slotStack, count: slotStack.count - dropCount } : null);
    } else {
      return;
    }
    this.render();
  }

  handleSlotClick(ref, button, isShift) {
    if (ref.kind === 'craftOutput') {
      this.takeCraftResult(isShift);
      return;
    }
    const slotStack = ref.get();
    if (isShift && button === 0) {
      this.quickMove(ref);
      return;
    }
    if (ref.isOutput) {
      this.takeFromOutput(ref, slotStack);
      return;
    }
    if (button === 0) {
      this.handleLeftClick(ref, slotStack);
    } else if (button === 2) {
      this.handleRightClick(ref, slotStack);
    }
  }

  /** 화로 결과 칸: 넣을 수는 없고 꺼내기만 한다. 같은 아이템을 들고 있으면 합친다. */
  takeFromOutput(ref, slotStack) {
    if (!slotStack) {
      return;
    }
    if (!this.cursor) {
      this.cursor = slotStack;
      ref.set(null);
    } else if (canMergeStacks(this.cursor, slotStack) && this.cursor.count + slotStack.count <= getItem(slotStack.itemId).maxStack) {
      this.cursor.count += slotStack.count;
      ref.set(null);
    } else {
      return;
    }
    // 화로에서 꺼내면 경험치를 받는다 (마인크래프트와 같음)
    this.callbacks.onSmeltTaken?.(slotStack.itemId, slotStack.count);
  }

  handleLeftClick(ref, slotStack) {
    const cursor = this.cursor;
    if (!cursor) {
      if (slotStack) {
        this.cursor = slotStack;
        ref.set(null);
      }
    } else if (!slotStack) {
      if (ref.accepts(cursor)) {
        this.cursor = null;
        ref.set(cursor);
      }
    } else if (canMergeStacks(cursor, slotStack)) {
      const moved = Math.min(cursor.count, getItem(slotStack.itemId).maxStack - slotStack.count);
      slotStack.count += moved;
      cursor.count -= moved;
      this.cursor = cursor.count > 0 ? cursor : null;
      ref.set(slotStack);
    } else if (ref.accepts(cursor)) {
      // 서로 다른 아이템: 바꾼다
      this.cursor = slotStack;
      ref.set(cursor);
    }
  }

  handleRightClick(ref, slotStack) {
    const cursor = this.cursor;
    if (!cursor) {
      if (slotStack) {
        const takenCount = Math.ceil(slotStack.count / 2);
        this.cursor = { ...slotStack, count: takenCount };
        slotStack.count -= takenCount;
        ref.set(slotStack.count > 0 ? slotStack : null);
      }
      return;
    }
    if (!ref.accepts(cursor)) {
      return;
    }
    if (!slotStack) {
      cursor.count -= 1;
      if (cursor.count <= 0) {
        this.cursor = null;
      }
      ref.set(createStack(cursor.itemId, 1, cursor.durability, cursor.enchantments));
    } else if (canMergeStacks(cursor, slotStack) && slotStack.count < getItem(slotStack.itemId).maxStack) {
      cursor.count -= 1;
      if (cursor.count <= 0) {
        this.cursor = null;
      }
      slotStack.count += 1;
      ref.set(slotStack);
    }
  }

  /** Shift+클릭: 알맞은 다른 칸으로 한 번에 옮긴다. */
  quickMove(ref) {
    const stack = ref.get();
    if (!stack) {
      return;
    }
    if (ref.kind !== 'inventory') {
      // 갑옷·화로·조합·상자 칸 → 가방
      const leftover = this.inventory.addStack(stack);
      ref.set(leftover > 0 ? { ...stack, count: leftover } : null);
      if (ref.kind === 'furnace' && ref.isOutput && stack.count > leftover) {
        this.callbacks.onSmeltTaken?.(stack.itemId, stack.count - leftover);
      }
      return;
    }
    // 상자가 열려 있으면 가방 → 상자
    if (this.chest) {
      const leftover = this.moveIntoSlots(stack, this.chest);
      ref.set(leftover > 0 ? { ...stack, count: leftover } : null);
      this.callbacks.onChestChange?.();
      return;
    }
    // 마법 부여대가 열려 있으면 마법을 붙일 수 있는 아이템을 올린다
    if (this.enchanting && !this.enchantStack && this.createEnchantRef().accepts(stack)) {
      this.enchantStack = stack;
      ref.set(null);
      return;
    }
    // 양조대가 열려 있으면 연료·재료·병 칸으로
    if (this.brewing) {
      const targetName = stack.itemId === BREWING_FUEL && (!this.brewing.fuel || canMergeStacks(this.brewing.fuel, stack)) ? 'fuel'
        : isBrewingIngredient(stack.itemId) ? 'ingredient'
          : isBottleItem(stack.itemId) ? BOTTLE_SLOTS.find((slotName) => !this.brewing[slotName]) : null;
      if (targetName) {
        const target = this.brewing[targetName];
        if (!target) {
          const moved = isBottleItem(stack.itemId) ? 1 : stack.count;
          this.brewing[targetName] = { ...stack, count: moved };
          ref.set(stack.count - moved > 0 ? { ...stack, count: stack.count - moved } : null);
        } else if (canMergeStacks(target, stack)) {
          const moved = Math.min(stack.count, getItem(stack.itemId).maxStack - target.count);
          target.count += moved;
          ref.set(stack.count - moved > 0 ? { ...stack, count: stack.count - moved } : null);
        }
        this.callbacks.onBrewingChange?.();
        return;
      }
    }
    const armorSlot = getItem(stack.itemId).armor?.slot;
    if (armorSlot && !this.isCreative) {
      const armorIndex = ARMOR_SLOTS.indexOf(armorSlot);
      if (!this.inventory.armor[armorIndex]) {
        this.inventory.setArmor(armorIndex, stack);
        ref.set(null);
      }
      return;
    }
    if (this.furnace) {
      const targetName = isSmeltable(stack.itemId) ? 'input' : isFuel(stack.itemId) ? 'fuel' : null;
      if (targetName) {
        this.moveIntoFurnace(ref, stack, targetName);
        return;
      }
    }
    // 단축바 ↔ 가방
    const [start, end] = ref.index < HOTBAR_SIZE ? [HOTBAR_SIZE, SLOT_COUNT] : [0, HOTBAR_SIZE];
    const leftover = this.moveIntoRange(stack, start, end);
    ref.set(leftover > 0 ? { ...stack, count: leftover } : null);
  }

  moveIntoFurnace(ref, stack, targetName) {
    const target = this.furnace[targetName];
    if (!target) {
      this.furnace[targetName] = stack;
      ref.set(null);
    } else if (canMergeStacks(target, stack)) {
      const moved = Math.min(stack.count, getItem(stack.itemId).maxStack - target.count);
      target.count += moved;
      ref.set(stack.count - moved > 0 ? { ...stack, count: stack.count - moved } : null);
    }
    this.callbacks.onFurnaceChange();
  }

  /**
   * 칸 배열(상자)에 넣는다. 같은 아이템 칸 먼저, 그다음 빈칸.
   * @returns {number} 못 넣은 개수
   */
  moveIntoSlots(stack, slots) {
    const maxStack = getItem(stack.itemId).maxStack;
    let remaining = stack.count;
    for (let index = 0; index < slots.length && remaining > 0; index++) {
      if (canMergeStacks(slots[index], stack) && slots[index].count < maxStack) {
        const moved = Math.min(remaining, maxStack - slots[index].count);
        slots[index].count += moved;
        remaining -= moved;
      }
    }
    for (let index = 0; index < slots.length && remaining > 0; index++) {
      if (!slots[index]) {
        slots[index] = createStack(stack.itemId, Math.min(remaining, maxStack), stack.durability, stack.enchantments);
        remaining -= slots[index].count;
      }
    }
    return remaining;
  }

  /** 가방의 [start, end) 칸에 넣는다. 같은 아이템 칸 먼저, 그다음 빈칸. @returns 못 넣은 개수 */
  moveIntoRange(stack, start, end) {
    const slots = this.inventory.slots;
    const maxStack = getItem(stack.itemId).maxStack;
    let remaining = stack.count;
    for (let index = start; index < end && remaining > 0; index++) {
      if (canMergeStacks(slots[index], stack) && slots[index].count < maxStack) {
        const moved = Math.min(remaining, maxStack - slots[index].count);
        slots[index].count += moved;
        remaining -= moved;
      }
    }
    for (let index = start; index < end && remaining > 0; index++) {
      if (!slots[index]) {
        slots[index] = createStack(stack.itemId, Math.min(remaining, maxStack), stack.durability, stack.enchantments);
        remaining -= slots[index].count;
      }
    }
    this.inventory.notifyChange();
    return remaining;
  }

  // ===== 4. 조합 =====

  /** 격자 내용으로 레시피를 다시 찾는다. (칸이 바뀔 때마다) */
  updateCraftResult() {
    const itemIds = this.craftGrid.map((stack) => stack?.itemId ?? null);
    this.craftRecipe = findMatchingRecipe(itemIds, this.gridSize);
  }

  /** 재료 칸마다 1개씩 쓴다. */
  consumeCraftGrid() {
    this.craftGrid = this.craftGrid.map((stack) => {
      if (!stack) {
        return null;
      }
      stack.count -= 1;
      return stack.count > 0 ? stack : null;
    });
    this.updateCraftResult();
  }

  /** 결과 칸 클릭: 손으로 집기(같은 아이템이면 쌓기) 또는 Shift 로 가능한 만큼 가방에 넣기 */
  takeCraftResult(isShift) {
    const recipe = this.craftRecipe;
    if (!recipe) {
      return;
    }
    if (isShift) {
      for (let repeat = 0; repeat < MAX_CRAFT_REPEAT && this.craftRecipe === recipe; repeat++) {
        const result = createStack(recipe.result.itemId, recipe.result.count);
        this.consumeCraftGrid();
        const leftover = this.inventory.addStack(result);
        if (leftover > 0) {
          // 가방이 꽉 찼다: 남은 것은 버리고 멈춘다
          this.callbacks.onDropStack({ ...result, count: leftover });
          break;
        }
      }
    } else {
      const result = createStack(recipe.result.itemId, recipe.result.count);
      if (!this.cursor) {
        this.cursor = result;
      } else if (canMergeStacks(this.cursor, result) && this.cursor.count + result.count <= getItem(result.itemId).maxStack) {
        this.cursor.count += result.count;
      } else {
        return;
      }
      this.consumeCraftGrid();
    }
    this.callbacks.onCrafted();
  }

  /** 격자에 있는 재료를 가방으로 돌려놓는다. */
  returnCraftGrid() {
    for (const stack of this.craftGrid) {
      if (stack) {
        this.returnToInventory(stack);
      }
    }
    this.craftGrid = this.craftGrid.map(() => null);
    this.updateCraftResult();
  }

  /** 이 아이템이 가방 + 격자에 모두 몇 개 있는지 */
  getAvailableCount(itemId) {
    const inGrid = this.craftGrid.reduce((total, stack) => total + (stack?.itemId === itemId ? stack.count : 0), 0);
    return this.inventory.countItem(itemId) + inGrid;
  }

  /**
   * 레시피 북: 재료를 가방에서 꺼내 격자에 모양대로 놓는다.
   * @param {boolean} isMaximum - true 면 가진 재료로 만들 수 있는 최대 묶음만큼 놓는다
   */
  autoFillRecipe(recipe, isMaximum) {
    if (!fitsInGrid(recipe, this.gridSize)) {
      return;
    }
    this.returnCraftGrid();
    const counts = getIngredientCounts(recipe);
    const possibleSets = Math.min(...[...counts].map(([itemId, need]) => Math.floor(this.inventory.countItem(itemId) / need)));
    const setCount = Math.min(isMaximum ? possibleSets : 1, CONFIG.MAX_STACK);
    if (setCount < 1) {
      return;
    }
    for (const [itemId, need] of counts) {
      this.inventory.removeItem(itemId, need * setCount);
    }
    this.craftGrid = getRecipeLayout(recipe, this.gridSize).map((itemId) => (itemId ? createStack(itemId, setCount) : null));
    this.updateCraftResult();
  }

  // ===== 5. 그리기 =====

  /** 모든 칸과 레시피 북을 다시 그린다. (가방이 바뀔 때마다) */
  render() {
    if (!this.isOpen) {
      return;
    }
    for (const { element, ref } of this.slotViews) {
      const isInfinite = this.isCreative && ref.kind === 'inventory';
      renderSlot(element, ref.get(), { isInfinite });
      element.classList.toggle('has-result', ref.kind === 'craftOutput' && Boolean(this.craftRecipe));
    }
    renderSlot(this.cursorSlot, this.cursor);
    this.cursorElement.classList.toggle('is-hidden', !this.cursor);
    this.renderRecipeBook();
    this.renderEnchantOptions();
    this.updateFurnaceProgress();
    this.updateBrewingProgress();
    if (this.isPlayerInventory()) {
      this.preview.setEquipment(this.inventory.armor, this.getHeldItemId());
    }
  }

  renderRecipeBook() {
    if (!this.recipeBook) {
      return;
    }
    const rows = RECIPES.map((recipe) => {
      const fits = fitsInGrid(recipe, this.gridSize);
      const hasAll = [...getIngredientCounts(recipe)].every(([itemId, need]) => this.getAvailableCount(itemId) >= need);
      return { recipe, fits, canCraft: fits && hasAll };
    }).sort((first, second) => Number(second.canCraft) - Number(first.canCraft) || Number(second.fits) - Number(first.fits));
    this.recipeBook.replaceChildren(...rows.map((row) => this.createRecipeRow(row)));
  }

  createRecipeRow({ recipe, fits, canCraft }) {
    const row = document.createElement('div');
    row.className = `recipe-row${canCraft ? ' is-craftable' : ''}${fits ? '' : ' is-locked'}`;
    row.title = fits ? '누르면 재료를 격자에 놓습니다 (Shift: 최대)' : '작업대(3×3)에서만 만들 수 있습니다';

    // 레시피 모양 미리보기 (작은 격자)
    const { width } = getRecipeSize(recipe);
    const preview = document.createElement('div');
    preview.className = 'recipe-preview';
    preview.style.gridTemplateColumns = `repeat(${width}, ${PREVIEW_ICON_PX + 4}px)`;
    // 모양 레시피는 모양 그대로, 무순서 레시피는 재료를 차례로 보여준다
    const previewCells = recipe.shapeless
      ?? recipe.pattern.flatMap((patternRow) => [...patternRow].map((char) => (char === ' ' ? null : recipe.key[char])));
    for (const itemId of previewCells) {
      const cell = document.createElement('canvas');
      cell.width = PREVIEW_ICON_PX;
      cell.height = PREVIEW_ICON_PX;
      cell.className = 'preview-cell';
      if (itemId) {
        const context = cell.getContext('2d');
        context.imageSmoothingEnabled = false;
        context.drawImage(getItemIcon(itemId), 0, 0, PREVIEW_ICON_PX, PREVIEW_ICON_PX);
      }
      preview.append(cell);
    }

    const resultIcon = document.createElement('canvas');
    resultIcon.width = 32;
    resultIcon.height = 32;
    resultIcon.className = 'item-icon';
    resultIcon.getContext('2d').drawImage(getItemIcon(recipe.result.itemId), 0, 0);

    const info = document.createElement('div');
    info.className = 'recipe-info';
    const title = document.createElement('strong');
    title.textContent = `${getItem(recipe.result.itemId).label}${recipe.result.count > 1 ? ` ×${recipe.result.count}` : ''}`;
    const detail = document.createElement('span');
    detail.className = 'recipe-ingredients';
    for (const [itemId, need] of getIngredientCounts(recipe)) {
      const part = document.createElement('span');
      const owned = this.getAvailableCount(itemId);
      part.className = owned >= need ? 'has-enough' : 'is-missing';
      part.textContent = `${getItem(itemId).label} ${owned}/${need}`;
      detail.append(part);
    }
    if (!fits) {
      const badge = document.createElement('span');
      badge.className = 'workbench-badge';
      badge.textContent = '작업대 필요';
      detail.append(badge);
    }
    info.append(title, detail);
    row.append(preview, resultIcon, info);
    row.addEventListener('mousedown', (event) => {
      event.preventDefault();
      if (fits) {
        this.autoFillRecipe(recipe, event.shiftKey);
        this.render();
      }
    });
    return row;
  }

  /** 화로 불꽃(남은 연료)과 화살표(굽는 진행도) 막대 */
  updateFurnaceProgress() {
    if (!this.isOpen || !this.furnace) {
      return;
    }
    const flame = this.stationArea.querySelector('.furnace-flame-fill');
    const arrow = this.stationArea.querySelector('.furnace-arrow-fill');
    const burnRatio = this.furnace.burnTotalSec > 0 ? this.furnace.burnLeftSec / this.furnace.burnTotalSec : 0;
    flame.style.height = `${burnRatio * 100}%`;
    arrow.style.width = `${(this.furnace.cookSec / CONFIG.SMELT_TIME_SEC) * 100}%`;
    this.furnaceStatus.textContent = this.furnace.burnLeftSec > 0
      ? `🔥 불타는 중 (연료 ${Math.ceil(this.furnace.burnLeftSec)}초 남음)`
      : '꺼짐 — 재료와 연료를 넣으면 불이 붙습니다';
  }

  moveCursor(event) {
    this.cursorElement.style.transform = `translate(${event.clientX - 22}px, ${event.clientY - 22}px)`;
  }
}
