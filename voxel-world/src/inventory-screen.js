/**
 * inventory-screen.js
 * 역할: 가방 화면. 아이템 칸 옮기기, 갑옷 입기, 격자 조합(가방 2×2 · 작업대 3×3), 레시피 북, 화로, 크리에이티브 목록.
 * 사용처: game.js
 * 의존: config.js, items.js, recipes.js, inventory.js, furnace.js, ui.js, icons.js
 *
 * 마우스 조작 (마인크래프트와 같음)
 *   좌클릭: 칸 전체 집기 / 놓기 / 같은 아이템이면 합치기 / 다르면 바꾸기
 *   우클릭: 반 집기 / 1개씩 놓기
 *   Shift+좌클릭: 단축바 ↔ 가방, 갑옷은 바로 입기, 화로가 열려 있으면 재료·연료 칸으로
 *   결과 칸 클릭: 1번 만들기 · Shift+클릭: 가능한 만큼 만들어 가방에 넣기
 *   창 바깥 클릭: 들고 있던 아이템을 버린다
 */
import { CONFIG } from './config.js';
import { getItem, ITEMS, ARMOR_SLOTS, ARMOR_SLOT_LABELS } from './items.js';
import {
  RECIPES, fitsInGrid, getIngredientCounts, getRecipeLayout, getRecipeSize, findMatchingRecipe,
} from './recipes.js';
import { HOTBAR_SIZE, SLOT_COUNT, createStack, canMergeStacks } from './inventory.js';
import { isFuel, isSmeltable } from './furnace.js';
import { createSlotElement, renderSlot, getRequiredElement } from './ui.js';
import { getItemIcon } from './icons.js';
import { PlayerPreview } from './player-model.js';

const MAX_CRAFT_REPEAT = 64;       // Shift+클릭으로 한 번에 만드는 최대 횟수
const PREVIEW_ICON_PX = 16;

export class InventoryScreen {
  /**
   * @param {{onDropStack: (stack: object) => void, onFurnaceChange: () => void, onCrafted: () => void}} callbacks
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
  open({ inventory, isCreative, gridSize, furnace, getHeldItemId }) {
    Object.assign(this, { inventory, isCreative, gridSize, furnace, getHeldItemId, isOpen: true });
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
    return !this.furnace && this.gridSize === 2;
  }

  /** 왼쪽 패널: 크리에이티브 목록은 항상, 레시피 북은 버튼으로 열고 닫는다. 화로에서는 숨긴다 */
  updateSidePanelVisibility() {
    const hasRecipeBook = !this.furnace && !this.isCreativePalette() && !this.isCreative;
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
    if (this.cursor && !this.isCreativePalette()) {
      this.returnToInventory(this.cursor);
    }
    this.cursor = null;
    this.isOpen = false;
    this.preview.stop();
    this.screen.classList.add('is-hidden');
  }

  /** 크리에이티브에서 E 로 연 화면 (조합 대신 아이템 목록) */
  isCreativePalette() {
    return this.isCreative && this.gridSize === 2 && !this.furnace;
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
    element.addEventListener('mousedown', (event) => {
      event.preventDefault();
      this.handleSlotClick(ref, event.button, event.shiftKey);
      this.render();
    });
    container.append(element);
    this.slotViews.push({ element, ref });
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
    help.textContent = `위: 구울 재료(철광석·조약돌·통나무·생고기) · 아래: 연료(석탄·숯·나무) · 1개 = ${CONFIG.SMELT_TIME_SEC}초`;
    this.stationArea.append(help);
    this.furnaceStatus = document.createElement('p');
    this.furnaceStatus.className = 'station-help';
    this.stationArea.append(this.furnaceStatus);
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
    }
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
      ref.set(createStack(cursor.itemId, 1, cursor.durability));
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
      // 갑옷·화로·조합 칸 → 가방
      const leftover = this.inventory.addStack(stack);
      ref.set(leftover > 0 ? { ...stack, count: leftover } : null);
      return;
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
        slots[index] = createStack(stack.itemId, Math.min(remaining, maxStack), stack.durability);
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
    this.updateFurnaceProgress();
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
