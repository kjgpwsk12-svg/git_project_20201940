/**
 * game.js
 * 역할: 선택한 세계에 들어가 게임을 진행한다. 장면·빛·낮밤, 입력(채굴·공격·사용·가방), 모듈 연결, 메인 루프, 저장.
 * 사용처: main.js 의 runGame(세계 정보)
 * 의존: Three.js 0.160.0, src/ 아래 모듈들
 *
 * 흐름: 입력 → 갱신(update) → 그리기(render)
 */
import * as THREE from 'three';
import { PointerLockControls } from 'three/addons/controls/PointerLockControls.js';
import { CONFIG, DIFFICULTY, BLOCK, BLOCK_INFO } from './config.js';
import { createAtlasTexture, loadCustomTiles } from './textures.js';
import { clearIconCache } from './icons.js';
import { World, getBlockKey } from './world.js';
import { Player } from './player.js';
import { MobManager, VILLAGER_TRADES } from './mobs.js';
import { ParticleSystem } from './particles.js';
import { ItemDropSystem } from './item-drops.js';
import { HeldItemView } from './held-item.js';
import { PlayerModel } from './player-model.js';
import { clearItemModelCache } from './item-models.js';
import { Sky } from './sky.js';
import { BlockMiner } from './mining.js';
import { Inventory, createStack, HOTBAR_SIZE } from './inventory.js';
import { InventoryScreen } from './inventory-screen.js';
import { FurnaceManager } from './furnace.js';
import { GameUi } from './ui.js';
import { loadChangedBlocks, saveChangedBlocks, loadJson, saveJson, createSaveScheduler } from './storage.js';
import { getWorldStorageKeys } from './world-store.js';
import { initAudio, sounds } from './audio.js';
import { getItem, getMiningTimeSec, getBlockDrops, getAttackStats, ARMOR_SLOTS } from './items.js';

// ===== 화면 설정값 (게임 규칙 값은 config.js) =====
const SKY_COLORS = {
  day: new THREE.Color(0x8fd0f0),
  dusk: new THREE.Color(0xf0a070),
  night: new THREE.Color(0x0d1630),
};
const SUN_DISTANCE_BLOCKS = 120;
const MAX_FRAME_SEC = 0.1;
const DAMAGE_FLASH_DECAY_PER_SEC = 2.5;
const AUTO_SAVE_INTERVAL_SEC = 5;
const CRITICAL_MULTIPLIER = 1.5;       // 떨어지면서 때리면 1.5배 (마인크래프트 치명타)
const CRITICAL_MIN_CHARGE = 0.9;
const EAT_BITE_INTERVAL_SEC = 0.25;
const THROW_SPEED_PER_SEC = 5;
const INVENTORY_GRID_SIZE = 2;         // 가방 조합 칸 2×2
const WORKBENCH_GRID_SIZE = 3;         // 작업대 조합 칸 3×3
const CREATIVE_HOTBAR = ['grass', 'dirt', 'stone', 'cobblestone', 'wood', 'planks', 'brick', 'workbench', 'furnace'];

/**
 * 세계에 들어가 게임을 시작한다.
 * @param {{id: string, name: string, seed: number, mode: string, difficulty: string}} worldMeta - 세계 정보
 * @param {import('./world-store.js').WorldStore} worldStore - 세계 목록 (모드·난이도·최근 플레이 기록)
 */
export function runGame(worldMeta, worldStore) {
  const isDebugMode = new URLSearchParams(window.location.search).has('debug');
  const storageKeys = getWorldStorageKeys(worldMeta.id);

  // ===== 1. 장면·카메라·렌더러·빛 =====
  const scene = new THREE.Scene();
  scene.background = SKY_COLORS.day.clone();
  const chunkViewDistance = CONFIG.RENDER_DISTANCE_CHUNKS * CONFIG.CHUNK_SIZE_BLOCKS;
  scene.fog = new THREE.Fog(scene.background.clone(), chunkViewDistance * 0.45, chunkViewDistance * 0.95);

  const camera = new THREE.PerspectiveCamera(CONFIG.FIELD_OF_VIEW_DEG, window.innerWidth / window.innerHeight, CONFIG.CAMERA_NEAR_BLOCKS, chunkViewDistance * 1.5);
  // 손에 든 아이템이 카메라의 자식이라, 카메라도 장면에 넣어야 함께 그려진다
  scene.add(camera);
  // "눈": 마우스로 돌리는 시선. 실제 카메라는 시점 모드(1인칭·3인칭 뒤·앞)에 따라 눈을 기준으로 놓인다
  const look = new THREE.PerspectiveCamera();

  const renderer = new THREE.WebGLRenderer({ antialias: true });
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  document.body.prepend(renderer.domElement);

  const skyLight = new THREE.HemisphereLight(0xdff2ff, 0x6b5a45, 0.8);
  const sunLight = new THREE.DirectionalLight(0xffffff, 1);
  scene.add(skyLight, sunLight, sunLight.target);
  const sky = new Sky(scene);

  // ===== 2. 저장 데이터 불러오기 =====
  const blockTexture = createAtlasTexture();
  // alphaTest: 밀·나뭇잎의 투명한 부분을 잘라낸다. vertexColors: 모서리 그늘(AO)
  const blockMaterial = new THREE.MeshLambertMaterial({ map: blockTexture, vertexColors: true, alphaTest: 0.5 });
  const itemBlockMaterial = new THREE.MeshLambertMaterial({ map: blockTexture, alphaTest: 0.5 });

  const changedBlocksByChunk = loadChangedBlocks(storageKeys.blocks);
  const worldSaver = createSaveScheduler(() => saveChangedBlocks(storageKeys.blocks, changedBlocksByChunk));
  const world = new World(scene, blockMaterial, changedBlocksByChunk, worldMeta.seed);
  world.onBlockChanged = () => worldSaver.schedule();

  const savedGame = loadJson(storageKeys.player);
  const savedMode = savedGame?.mode ?? worldMeta.mode;
  const savedDifficulty = savedGame?.difficulty ?? worldMeta.difficulty;
  const state = {
    mode: savedMode === 'creative' ? 'creative' : 'survival',
    difficultyId: savedDifficulty in DIFFICULTY ? savedDifficulty : 'normal',
    timeOfDay: Number.isFinite(savedGame?.timeOfDay) ? savedGame.timeOfDay : CONFIG.START_TIME_OF_DAY,
    isPlaying: false,
    isInventoryOpen: false,
    isGameOver: false,
    selectedSlot: 0,
    shakeTrauma: 0,
    damageFlash: 0,
    isLeftDown: false,
    isRightDown: false,
    attackTimer: 10,          // 마지막 공격 후 지난 시간 (처음엔 가득 충전)
    breakDelayTimer: 0,
    creativeBreakTimer: 0,
    useRepeatTimer: 0,
    eatTimer: 0,
    eatBiteTimer: 0,
    miningSoundTimer: 0,
    autoSaveTimer: 0,
    furnaceEffectTimer: 0,
    isNight: false,
    isDaylight: true,
    sunAngle: 0,
    daylight: 1,
    cameraMode: 0,            // 0: 1인칭, 1: 3인칭(뒤), 2: 3인칭(앞)
    isAwaitingResume: false,  // ESC 로 메뉴를 닫고 클릭을 기다리는 중
    lastUnlockTime: 0,
    lastSpacePressTime: 0,
  };
  const keysDown = new Set();

  const survivalInventory = new Inventory();
  const creativeInventory = new Inventory();
  if (savedGame?.inventory) {
    survivalInventory.loadFromJSON(savedGame.inventory);
  }
  if (savedGame?.creativeInventory) {
    creativeInventory.loadFromJSON(savedGame.creativeInventory);
  } else {
    CREATIVE_HOTBAR.forEach((itemId, index) => creativeInventory.setSlot(index, createStack(itemId, 1)));
  }
  const furnaces = new FurnaceManager();
  furnaces.loadFromJSON(savedGame?.furnaces);

  // ===== 3. 게임 객체 =====
  const player = new Player(look, world);
  const savedPosition = savedGame?.player?.position;
  if (Array.isArray(savedPosition) && savedPosition.length === 3 && savedPosition.every(Number.isFinite)) {
    world.update(savedPosition[0], savedPosition[2], true);
    player.body.position.fromArray(savedPosition);
    player.loadFromJSON(savedGame.player);
  } else {
    world.update(0.5, 0.5, true);
    player.respawn();
  }

  const ui = new GameUi();
  const particles = new ParticleSystem(scene, world);
  const drops = new ItemDropSystem(scene, world, itemBlockMaterial);
  drops.onPickup = () => sounds.pickup();
  drops.loadFromJSON(savedGame?.drops, (stack) => Boolean(stack && getItem(stack.itemId) && Number.isInteger(stack.count) && stack.count > 0));
  const heldItem = new HeldItemView(camera, blockTexture);
  // 3인칭 시점에서 보이는 내 캐릭터
  const playerModel = new PlayerModel(itemBlockMaterial);
  playerModel.group.visible = false;
  scene.add(playerModel.group);
  const miner = new BlockMiner(scene);
  const mobs = new MobManager(scene, world, {
    onMobKilled: (type, center, mobDrops) => {
      particles.burst(center, type.particleColor, CONFIG.PARTICLES_PER_BREAK * 2);
      sounds.defeatMob();
      for (const drop of mobDrops) {
        drops.spawn(createStack(drop.itemId, drop.count), center);
      }
    },
    onGroan: () => sounds.zombieGroan(),
    onBurn: (position, height) => {
      if (Math.random() < 0.3) {
        particles.burst(new THREE.Vector3(position.x, position.y + height * Math.random(), position.z), 0xff8a2b, 1);
      }
    },
  });

  const inventoryScreen = new InventoryScreen({
    onDropStack: (stack) => throwStack(stack),
    onFurnaceChange: () => playerSaver.schedule(),
    onCrafted: () => sounds.craft(),
  }, itemBlockMaterial);
  const resumePrompt = document.getElementById('resume-prompt');

  const selectionBox = new THREE.LineSegments(
    new THREE.EdgesGeometry(new THREE.BoxGeometry(1.004, 1.004, 1.004)),
    new THREE.LineBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.6 }),
  );
  selectionBox.visible = false;
  scene.add(selectionBox);

  const controls = new PointerLockControls(look, document.body);

  // ===== 4. 저장 =====
  const playerSaver = createSaveScheduler(() => {
    saveJson(storageKeys.player, {
      version: 2,
      mode: state.mode,
      difficulty: state.difficultyId,
      timeOfDay: state.timeOfDay,
      player: player.toJSON(),
      inventory: survivalInventory.toJSON(),
      creativeInventory: creativeInventory.toJSON(),
      furnaces: furnaces.toJSON(),
      drops: drops.toJSON(),
    });
    worldStore.updateWorld(worldMeta.id, { mode: state.mode, difficulty: state.difficultyId, lastPlayedAt: Date.now() });
  });

  function handleInventoryChange() {
    refreshHotbar();
    inventoryScreen.render();
    playerSaver.schedule();
  }
  survivalInventory.onChange = handleInventoryChange;
  creativeInventory.onChange = handleInventoryChange;
  furnaces.onChange = () => {
    inventoryScreen.render();
    playerSaver.schedule();
  };

  // ===== 5. 모드·난이도·단축바 =====

  function isCreative() {
    return state.mode === 'creative';
  }

  function getActiveInventory() {
    return isCreative() ? creativeInventory : survivalInventory;
  }

  function getSelectedStack() {
    return getActiveInventory().slots[state.selectedSlot];
  }

  function getSelectedItem() {
    const stack = getSelectedStack();
    return stack ? getItem(stack.itemId) : null;
  }

  /** 단축바와 손에 든 아이템을 다시 그린다. */
  function refreshHotbar() {
    ui.renderHotbar(getActiveInventory(), state.selectedSlot, isCreative());
    heldItem.setItem(getSelectedStack()?.itemId ?? null);
  }

  function applyMode(mode) {
    state.mode = mode;
    player.isCreative = mode === 'creative';
    if (!player.isCreative) {
      player.isFlying = false;
    }
    ui.setSelectedChoices(state.mode, state.difficultyId);
    refreshHotbar();
    playerSaver.schedule();
  }

  function applyDifficulty(difficultyId) {
    state.difficultyId = difficultyId;
    player.difficulty = DIFFICULTY[difficultyId];
    if (difficultyId === 'peaceful') {
      mobs.removeHostiles();
    }
    ui.setSelectedChoices(state.mode, state.difficultyId);
    playerSaver.schedule();
  }

  function selectSlot(slotIndex) {
    if (slotIndex === state.selectedSlot) {
      return;
    }
    state.selectedSlot = slotIndex;
    state.eatTimer = 0;
    miner.reset();
    refreshHotbar();
    ui.showSelectedItemLabel(getSelectedStack());
    sounds.selectSlot();
  }

  // ===== 6. 조준 =====

  /** 눈에서 바라보는 방향의 시선. (3인칭이어도 조준은 캐릭터의 눈 기준) */
  function getViewRay() {
    const origin = player.position.clone();
    origin.y += CONFIG.PLAYER_EYE_HEIGHT_BLOCKS;
    const direction = new THREE.Vector3();
    look.getWorldDirection(direction);
    return new THREE.Ray(origin, direction);
  }

  /** 휘두르기: 1인칭 손과 3인칭 캐릭터를 같이 움직인다. */
  function swingHand() {
    heldItem.swing();
    playerModel.swing();
  }

  /** 바라보는 블록(블록 사거리)과 몹(공격 사거리, 블록에 가려지지 않은 것) */
  function findTarget() {
    const ray = getViewRay();
    const blockReach = isCreative() ? CONFIG.CREATIVE_BLOCK_REACH_BLOCKS : CONFIG.BLOCK_REACH_BLOCKS;
    const blockHit = world.raycast(ray.origin, ray.direction, blockReach);
    const attackReach = isCreative() ? CONFIG.CREATIVE_BLOCK_REACH_BLOCKS : CONFIG.ATTACK_REACH_BLOCKS;
    const mobHit = mobs.findHitByRay(ray, Math.min(attackReach, blockHit ? blockHit.distance : Infinity));
    return { ray, blockHit, mobHit };
  }

  // ===== 7. 공격 =====

  /** 공격 충전도 0~1. 공격 쿨다운(1 ÷ 공격 속도)이 지나면 1 */
  function getAttackCharge() {
    return Math.min(1, state.attackTimer / getAttackStats(getSelectedItem()).cooldownSec);
  }

  /** 몹을 때린다. 피해 = 공격력 × (0.2 + 충전도² × 0.8), 떨어지면서 충전도 90% 이상이면 치명타 1.5배 */
  function performAttack(mobHit) {
    const item = getSelectedItem();
    const charge = getAttackCharge();
    let damage = getAttackStats(item).damage * (0.2 + charge * charge * 0.8);
    const isCritical = player.isFalling() && charge > CRITICAL_MIN_CHARGE;
    if (isCritical) {
      damage *= CRITICAL_MULTIPLIER;
    }
    state.attackTimer = 0;
    swingHand();
    if (!mobs.damageMob(mobHit.mob, player.position, damage)) {
      return;
    }
    if (isCritical) {
      sounds.criticalHit();
      const center = mobHit.mob.body.position.clone();
      center.y += mobHit.mob.type.height * 0.7;
      particles.burst(center, 0xffffff, 8);
    }
    if (mobHit.mob.type.isHostile) {
      sounds.hitMob();
    } else {
      sounds.animalHurt();
    }
    player.addExhaustion(CONFIG.ATTACK_EXHAUSTION);
    // 내구도: 검은 1, 다른 도구로 때리면 2 (마인크래프트 규칙)
    if (item?.tool && !isCreative()) {
      damageSelectedTool(item.tool.kind === 'sword' ? 1 : 2);
    }
  }

  /** 허공에 휘둘러도 공격 쿨다운은 다시 시작된다 (마인크래프트 규칙) */
  function swingAtAir() {
    state.attackTimer = 0;
    swingHand();
    sounds.swing();
  }

  function damageSelectedTool(amount) {
    const label = getSelectedItem()?.label;
    if (survivalInventory.damageSlotItem(state.selectedSlot, amount)) {
      sounds.toolBreak();
      ui.showToast(`${label}이(가) 부서졌습니다`);
    }
  }

  // ===== 8. 블록 캐기 =====

  /** 블록을 부순다: 아이템 드롭, 화로 내용물, 위에 심은 밀, 도구 내구도, 소모도 */
  function breakBlock(hit) {
    const blockId = world.getBlock(hit.x, hit.y, hit.z);
    const item = getSelectedItem();
    const center = new THREE.Vector3(hit.x + 0.5, hit.y + 0.5, hit.z + 0.5);
    world.setBlock(hit.x, hit.y, hit.z, BLOCK.AIR);
    particles.burst(center, BLOCK_INFO[blockId].particleColor);
    sounds.breakBlock();

    if (blockId === BLOCK.FURNACE) {
      drops.scatter(furnaces.removeFurnace(getBlockKey(hit.x, hit.y, hit.z)), center);
    }
    if (!isCreative()) {
      for (const drop of getBlockDrops(blockId, item)) {
        drops.spawn(createStack(drop.itemId, drop.count), center);
      }
      if (item?.tool && getMiningTimeSec(blockId, null, true) > 0) {
        damageSelectedTool(item.tool.kind === 'sword' ? 2 : 1);
      }
      player.addExhaustion(CONFIG.BREAK_BLOCK_EXHAUSTION);
    }
    // 받침이 사라진 밀은 함께 부서진다
    const blockAbove = world.getBlock(hit.x, hit.y + 1, hit.z);
    if (BLOCK_INFO[blockAbove]?.isCrop) {
      breakBlock({ x: hit.x, y: hit.y + 1, z: hit.z });
    }
  }

  /** 좌클릭을 누르고 있는 동안: 몹이 보이면 충전될 때마다 공격, 블록이면 계속 캔다. */
  function updateMining(dt) {
    state.breakDelayTimer = Math.max(0, state.breakDelayTimer - dt);
    if (!state.isLeftDown) {
      miner.reset();
      return;
    }
    const { blockHit, mobHit } = findTarget();
    if (mobHit) {
      miner.reset();
      if (getAttackCharge() >= 1) {
        performAttack(mobHit);
      }
      return;
    }
    // y = 0 은 월드 바닥이라 부수지 못한다
    if (!blockHit || blockHit.y <= 0) {
      miner.reset();
      return;
    }
    if (isCreative()) {
      state.creativeBreakTimer -= dt;
      if (state.creativeBreakTimer <= 0) {
        state.creativeBreakTimer = CONFIG.CREATIVE_BREAK_INTERVAL_SEC;
        swingHand();
        breakBlock(blockHit);
      }
      return;
    }
    if (state.breakDelayTimer > 0) {
      return;
    }
    const blockId = world.getBlock(blockHit.x, blockHit.y, blockHit.z);
    const miningTimeSec = getMiningTimeSec(blockId, getSelectedItem(), player.body.isOnGround);
    state.miningSoundTimer -= dt;
    if (state.miningSoundTimer <= 0) {
      state.miningSoundTimer = CONFIG.MINING_SOUND_INTERVAL_SEC;
      sounds.mineTick();
      particles.burst(new THREE.Vector3(blockHit.x + 0.5, blockHit.y + 0.5, blockHit.z + 0.5), BLOCK_INFO[blockId].particleColor, 2);
    }
    if (miner.update(dt, blockHit, miningTimeSec)) {
      breakBlock(blockHit);
      // 다음 블록까지 5틱 쉰다 (마인크래프트 규칙)
      state.breakDelayTimer = CONFIG.BREAK_DELAY_SEC;
    }
  }

  // ===== 9. 우클릭 사용 =====

  /**
   * 우클릭: 작업대·화로 열기 → 갑옷 입기 → 괭이질 → 씨앗 심기 → 블록 놓기 순서로 시도한다.
   * (음식은 누르고 있는 동안 updateEating 에서 처리)
   * @param {boolean} isFirstPress - 처음 누른 순간인지 (열기·입기는 누를 때만)
   */
  function useSelectedItem(isFirstPress) {
    const { blockHit, mobHit } = findTarget();
    const stack = getSelectedStack();
    const item = stack ? getItem(stack.itemId) : null;
    const targetId = blockHit ? world.getBlock(blockHit.x, blockHit.y, blockHit.z) : BLOCK.AIR;

    if (isFirstPress && mobHit?.mob.type.isVillager) {
      talkToVillager(mobHit.mob);
      return;
    }
    if (isFirstPress && targetId === BLOCK.WORKBENCH) {
      openInventory({ gridSize: WORKBENCH_GRID_SIZE });
      return;
    }
    if (isFirstPress && targetId === BLOCK.FURNACE) {
      openInventory({ furnaceKey: getBlockKey(blockHit.x, blockHit.y, blockHit.z) });
      return;
    }
    if (!item || item.food) {
      return;
    }
    if (isFirstPress && item.armor && !isCreative()) {
      equipSelectedArmor(stack, item);
      return;
    }
    if (!blockHit) {
      return;
    }
    const isAboveFree = world.getBlock(blockHit.x, blockHit.y + 1, blockHit.z) === BLOCK.AIR;
    if (item.tool?.kind === 'hoe' && (targetId === BLOCK.GRASS || targetId === BLOCK.DIRT) && isAboveFree && blockHit.normal[1] !== -1) {
      world.setBlock(blockHit.x, blockHit.y, blockHit.z, BLOCK.FARMLAND);
      swingHand();
      sounds.placeBlock();
      if (!isCreative()) {
        damageSelectedTool(1);
      }
      return;
    }
    if (item.plantsBlock !== undefined) {
      if (targetId === BLOCK.FARMLAND && blockHit.normal[1] === 1 && isAboveFree) {
        world.setBlock(blockHit.x, blockHit.y + 1, blockHit.z, item.plantsBlock);
        consumeSelected();
        swingHand();
        sounds.placeBlock();
      }
      return;
    }
    if (item.blockId !== undefined) {
      placeBlock(blockHit, item.blockId);
    }
  }

  /**
   * 주민과 대화한다. 교환할 재료를 가지고 있으면 바로 바꿔 주고, 없으면 무엇이 필요한지 알려준다.
   */
  function talkToVillager(villager) {
    const trade = VILLAGER_TRADES[villager.profession];
    const giveLabel = `${getItem(trade.give.itemId).label} ${trade.give.count}개`;
    const getLabel = `${getItem(trade.get.itemId).label} ${trade.get.count}개`;
    // 주민이 플레이어를 바라본다
    villager.model.rotation.y = Math.atan2(player.position.x - villager.body.position.x, player.position.z - villager.body.position.z);
    if (!isCreative() && survivalInventory.countItem(trade.give.itemId) >= trade.give.count) {
      survivalInventory.removeItem(trade.give.itemId, trade.give.count);
      const leftover = survivalInventory.addStack(createStack(trade.get.itemId, trade.get.count));
      if (leftover > 0) {
        throwStack(createStack(trade.get.itemId, leftover));
      }
      sounds.craft();
      ui.showToast(`${trade.label}: 고마워요! (${giveLabel} → ${getLabel})`, 2500);
      return;
    }
    const greetings = ['안녕하세요, 여행자님!', '밤에는 좀비를 조심하세요.', '우리 마을에 잘 오셨어요.', '밀은 괭이로 간 땅에 심으면 잘 자라요.'];
    const greeting = greetings[Math.floor(Math.random() * greetings.length)];
    ui.showToast(`${trade.label}: ${greeting} ${giveLabel}를 가져오면 ${getLabel}로 바꿔 드려요.`, 3500);
  }

  /** 조준한 면의 바깥쪽 칸에 블록을 놓는다. */
  function placeBlock(blockHit, blockId) {
    const targetX = blockHit.x + blockHit.normal[0];
    const targetY = blockHit.y + blockHit.normal[1];
    const targetZ = blockHit.z + blockHit.normal[2];
    const isOccupied =
      world.getBlock(targetX, targetY, targetZ) !== BLOCK.AIR ||
      player.isOverlappingCell(targetX, targetY, targetZ) ||
      mobs.isAnyMobOverlappingCell(targetX, targetY, targetZ);
    if (isOccupied || !world.setBlock(targetX, targetY, targetZ, blockId)) {
      return;
    }
    consumeSelected();
    swingHand();
    sounds.placeBlock();
  }

  /** 서바이벌에서만 손에 든 아이템 1개를 쓴다. */
  function consumeSelected() {
    if (!isCreative()) {
      survivalInventory.consumeFromSlot(state.selectedSlot, 1);
    }
  }

  /** 손에 든 갑옷을 입는다. 이미 입고 있으면 서로 바꾼다. */
  function equipSelectedArmor(stack, item) {
    const armorIndex = ARMOR_SLOTS.indexOf(item.armor.slot);
    const previous = survivalInventory.armor[armorIndex];
    survivalInventory.setArmor(armorIndex, stack);
    survivalInventory.setSlot(state.selectedSlot, previous);
    sounds.equip();
  }

  /** 우클릭을 누르고 있으면 음식을 1.6초 동안 먹는다. 다 먹으면 배고픔·포화도가 찬다. */
  function updateEating(dt) {
    const item = getSelectedItem();
    const isEating = state.isRightDown && Boolean(item?.food) && player.canEat();
    if (!isEating) {
      state.eatTimer = 0;
      ui.setActionProgress(null);
      return false;
    }
    state.eatTimer += dt;
    state.eatBiteTimer -= dt;
    if (state.eatBiteTimer <= 0) {
      state.eatBiteTimer = EAT_BITE_INTERVAL_SEC;
      sounds.eatBite();
      const mouthPosition = getViewRay().at(0.4, new THREE.Vector3());
      mouthPosition.y -= 0.2;
      particles.burst(mouthPosition, item.color ?? 0xd8342c, 3);
    }
    ui.setActionProgress(state.eatTimer / CONFIG.EAT_DURATION_SEC);
    if (state.eatTimer >= CONFIG.EAT_DURATION_SEC) {
      player.eat(item.food);
      consumeSelected();
      sounds.eatFinish();
      state.eatTimer = 0;
    }
    return true;
  }

  /** 우클릭을 누르고 있으면 일정 간격으로 계속 놓는다. */
  function updateUsing(dt) {
    if (!state.isRightDown) {
      return;
    }
    state.useRepeatTimer -= dt;
    if (state.useRepeatTimer <= 0) {
      state.useRepeatTimer = CONFIG.PLACE_REPEAT_SEC;
      useSelectedItem(false);
    }
  }

  // ===== 10. 가방·버리기 =====

  /**
   * 가방 화면을 연다. 마우스 잠금을 풀어 커서를 쓸 수 있게 한다.
   * @param {{gridSize?: number, furnaceKey?: string}} [options] - gridSize 2: 가방(E), 3: 작업대
   */
  function openInventory({ gridSize = INVENTORY_GRID_SIZE, furnaceKey = null } = {}) {
    state.isInventoryOpen = true;
    state.isPlaying = false;
    state.isLeftDown = false;
    state.isRightDown = false;
    keysDown.clear();
    miner.reset();
    inventoryScreen.open({
      inventory: getActiveInventory(),
      isCreative: isCreative(),
      gridSize,
      furnace: furnaceKey ? furnaces.getFurnace(furnaceKey) : null,
      getHeldItemId: () => getSelectedStack()?.itemId ?? null,
    });
    controls.unlock();
  }

  function closeInventory() {
    inventoryScreen.close();
    state.isInventoryOpen = false;
    controls.lock();
  }

  /** 아이템을 눈앞으로 던진다. */
  function throwStack(stack) {
    const ray = getViewRay();
    const velocity = ray.direction.clone().multiplyScalar(THROW_SPEED_PER_SEC);
    velocity.y += 2;
    drops.spawn(stack, ray.at(0.6, new THREE.Vector3()), velocity, CONFIG.THROWN_ITEM_PICKUP_DELAY_SEC);
  }

  /** Q: 손에 든 아이템 1개를 버린다. */
  function dropSelectedItem() {
    const stack = getSelectedStack();
    if (!stack || isCreative()) {
      return;
    }
    throwStack(createStack(stack.itemId, 1, stack.durability));
    survivalInventory.consumeFromSlot(state.selectedSlot, 1);
  }

  // ===== 11. 피해·죽음·재시작·나가기 =====

  /** 갑옷 피해 감소 (마인크래프트, 강인함 0): 피해 × (1 − min(20, max(방어/5, 방어 − 피해/2)) / 25) */
  player.absorbDamage = (damage) => {
    const armorPoints = survivalInventory.getArmorPoints();
    if (armorPoints === 0) {
      return damage;
    }
    const reduction = Math.min(20, Math.max(armorPoints / 5, armorPoints - damage / 2)) / 25;
    for (const brokenLabel of survivalInventory.damageArmor(damage)) {
      ui.showToast(`${brokenLabel}이(가) 부서졌습니다`);
      sounds.toolBreak();
    }
    return damage * (1 - reduction);
  };

  player.onDamaged = () => {
    sounds.hurt();
    state.shakeTrauma = Math.min(1, state.shakeTrauma + 0.5);
    state.damageFlash = 1;
    if (player.isDead && !state.isGameOver) {
      handleDeath();
    }
  };

  /** 죽음: 가방·갑옷 아이템이 그 자리에 떨어진다. */
  function handleDeath() {
    state.isGameOver = true;
    state.isPlaying = false;
    state.isLeftDown = false;
    state.isRightDown = false;
    const deathCenter = player.position.clone();
    deathCenter.y += 1;
    const lostStacks = survivalInventory.takeAll();
    drops.scatter(lostStacks, deathCenter);
    sounds.gameOver();
    const message = lostStacks.length > 0
      ? `가방의 아이템이 쓰러진 자리(X ${Math.floor(deathCenter.x)}, Z ${Math.floor(deathCenter.z)})에 떨어졌습니다. 5분 안에 주우러 가세요.`
      : '다시 도전해 보세요.';
    ui.showPauseScreen(false);
    ui.showGameOver(true, message);
    controls.unlock();
    playerSaver.flush();
  }

  function restartGame() {
    if (!state.isGameOver) {
      return;
    }
    state.isGameOver = false;
    state.damageFlash = 0;
    state.shakeTrauma = 0;
    // 시작 지점 주변 청크를 먼저 준비해야 땅 위에 설 수 있다
    world.update(0.5, 0.5, true);
    player.respawn();
    ui.showGameOver(false);
    initAudio();
    controls.lock();
  }

  /** 저장하고 타이틀 화면으로 돌아간다. (입장 표시 없이 새로고침 → 타이틀) */
  function saveAndQuit() {
    worldSaver.flush();
    playerSaver.flush();
    window.location.reload();
  }

  // ===== 12. 입력 연결 =====

  ui.modeChoices.addEventListener('click', (event) => {
    if (event.target.dataset?.mode) {
      applyMode(event.target.dataset.mode);
    }
  });
  ui.difficultyChoices.addEventListener('click', (event) => {
    if (event.target.dataset?.difficulty) {
      applyDifficulty(event.target.dataset.difficulty);
    }
  });
  // NOTE: 마우스 잠금은 사용자 클릭 안에서만 요청할 수 있다
  ui.resumeButton.addEventListener('click', () => {
    initAudio();
    controls.lock();
  });
  ui.quitButton.addEventListener('click', saveAndQuit);
  ui.restartButton.addEventListener('click', restartGame);

  controls.addEventListener('lock', () => {
    state.isPlaying = !state.isGameOver;
    state.isInventoryOpen = false;
    state.isAwaitingResume = false;
    ui.showPauseScreen(false);
    resumePrompt.classList.add('is-hidden');
  });

  controls.addEventListener('unlock', () => {
    state.isPlaying = false;
    state.isLeftDown = false;
    state.isRightDown = false;
    state.lastUnlockTime = performance.now();
    keysDown.clear();
    if (!state.isGameOver && !state.isInventoryOpen) {
      ui.showPauseScreen(true);
      playerSaver.flush();
    }
  });

  // 다시 잠그기에 실패하면(브라우저 제한) 이어 하기 안내를 띄워 다시 클릭하게 한다
  document.addEventListener('pointerlockerror', () => {
    if (state.isGameOver || state.isPlaying) {
      return;
    }
    inventoryScreen.close();
    state.isInventoryOpen = false;
    showResumePrompt();
  });

  /**
   * 일시정지 메뉴를 닫고 "클릭하면 계속" 안내를 띄운다.
   * NOTE: 브라우저는 ESC 키로 마우스 잠금을 다시 켜는 것을 막는다(보안 규칙). 그래서 ESC 는 메뉴만 닫고,
   *       실제로 이어 하는 것은 다음 클릭에서 한다.
   */
  function showResumePrompt() {
    state.isAwaitingResume = true;
    ui.showPauseScreen(false);
    resumePrompt.classList.remove('is-hidden');
  }

  resumePrompt.addEventListener('mousedown', () => {
    initAudio();
    controls.lock();
  });

  /** F5 / V: 1인칭 → 3인칭(뒤) → 3인칭(앞) */
  function cycleCameraMode() {
    state.cameraMode = (state.cameraMode + 1) % 3;
    const labels = ['1인칭', '3인칭 (뒤)', '3인칭 (앞)'];
    ui.showToast(`시점: ${labels[state.cameraMode]}`, 1200);
  }

  document.addEventListener('keydown', (event) => {
    // F5 는 브라우저 새로고침이라 게임 중에는 막고 시점 변경으로 쓴다
    if (event.code === 'F5' && (state.isPlaying || state.isAwaitingResume)) {
      event.preventDefault();
    }
    if (state.isGameOver && event.code === 'Enter') {
      restartGame();
      return;
    }
    if (state.isInventoryOpen) {
      if (event.code === 'KeyE' || event.code === 'Escape') {
        closeInventory();
      }
      return;
    }
    // 일시정지 중 ESC: 메뉴를 닫고 클릭하면 이어 한다 (방금 ESC 로 멈춘 그 키 입력은 무시)
    const isPauseVisible = !ui.pauseScreen.classList.contains('is-hidden');
    const isFreshUnlock = performance.now() - state.lastUnlockTime < 300;
    if (event.code === 'Escape' && isPauseVisible && !state.isGameOver && !isFreshUnlock) {
      showResumePrompt();
      return;
    }
    if (!state.isPlaying) {
      return;
    }
    keysDown.add(event.code);
    if (event.code === 'Space') {
      player.requestJump();
      // 크리에이티브: Space 를 빠르게 두 번 누르면 비행 켜기/끄기 (마인크래프트와 같음)
      if (isCreative() && !event.repeat) {
        const now = performance.now();
        if (now - state.lastSpacePressTime < CONFIG.DOUBLE_TAP_SEC * 1000) {
          player.toggleFlying();
          ui.showToast(player.isFlying ? '비행 켜짐 (Space 위 · Shift 아래)' : '비행 꺼짐', 1200);
          state.lastSpacePressTime = 0;
        } else {
          state.lastSpacePressTime = now;
        }
      }
    } else if (event.code === 'F5' || event.code === 'KeyV') {
      cycleCameraMode();
    } else if (event.code.startsWith('Digit')) {
      const slotIndex = Number(event.code.slice(5)) - 1;
      if (slotIndex >= 0 && slotIndex < HOTBAR_SIZE) {
        selectSlot(slotIndex);
      }
    } else if (event.code === 'KeyE') {
      openInventory();
    } else if (event.code === 'KeyQ') {
      dropSelectedItem();
    } else if (event.code === 'KeyF' && isCreative()) {
      player.toggleFlying();
      ui.showToast(player.isFlying ? '비행 켜짐 (Space 위 · Shift 아래)' : '비행 꺼짐', 1200);
    }
  });

  document.addEventListener('keyup', (event) => keysDown.delete(event.code));
  window.addEventListener('blur', () => {
    keysDown.clear();
    state.isLeftDown = false;
    state.isRightDown = false;
  });

  document.addEventListener('mousedown', (event) => {
    if (!state.isPlaying) {
      return;
    }
    if (event.button === 0) {
      state.isLeftDown = true;
      const { blockHit, mobHit } = findTarget();
      // 처음 누른 순간: 몹이면 충전도와 관계없이 바로 때린다 (약하게 맞을 수 있다)
      if (mobHit) {
        performAttack(mobHit);
      } else if (!blockHit) {
        swingAtAir();
      }
      state.creativeBreakTimer = 0;
    } else if (event.button === 2) {
      state.isRightDown = true;
      state.useRepeatTimer = CONFIG.PLACE_REPEAT_SEC;
      useSelectedItem(true);
    }
  });

  document.addEventListener('mouseup', (event) => {
    if (event.button === 0) {
      state.isLeftDown = false;
    } else if (event.button === 2) {
      state.isRightDown = false;
    }
  });

  document.addEventListener('contextmenu', (event) => event.preventDefault());

  document.addEventListener('wheel', (event) => {
    if (state.isPlaying) {
      selectSlot((state.selectedSlot + Math.sign(event.deltaY) + HOTBAR_SIZE) % HOTBAR_SIZE);
    }
  });

  window.addEventListener('resize', () => {
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(window.innerWidth, window.innerHeight);
  });

  window.addEventListener('beforeunload', () => {
    worldSaver.flush();
    playerSaver.flush();
  });

  // ===== 13. 매 프레임 갱신 =====

  /** 낮과 밤: 하늘색·안개·햇빛. 좀비가 나오는 밤, 좀비가 타는 낮을 판단한다. */
  function updateSky(dt) {
    state.timeOfDay = (state.timeOfDay + dt / CONFIG.DAY_LENGTH_SEC) % 1;
    const sunAngle = (state.timeOfDay - 0.25) * Math.PI * 2;
    const sunHeight = Math.sin(sunAngle);
    const daylight = THREE.MathUtils.smoothstep(sunHeight, -0.2, 0.3);
    const duskAmount = Math.max(0, 1 - Math.abs(sunHeight) / 0.3) * 0.6;
    state.isNight = sunHeight < -0.05;
    state.isDaylight = sunHeight > 0.1;

    state.sunAngle = sunAngle;
    state.daylight = daylight;

    scene.background.copy(SKY_COLORS.night).lerp(SKY_COLORS.day, daylight).lerp(SKY_COLORS.dusk, duskAmount);
    scene.fog.color.copy(scene.background);
    const isMoon = sunHeight < 0;
    sunLight.position.set(
      player.position.x + Math.cos(sunAngle) * SUN_DISTANCE_BLOCKS * (isMoon ? -1 : 1),
      player.position.y + Math.abs(sunHeight) * SUN_DISTANCE_BLOCKS + 10,
      player.position.z + SUN_DISTANCE_BLOCKS * 0.25,
    );
    sunLight.target.position.copy(player.position);
    sunLight.color.setHex(isMoon ? 0x9fb4ff : 0xfff4e0);
    // 밤에는 달빛만 희미하게 (낮과 확실히 구분되도록 어둡게)
    sunLight.intensity = isMoon ? 0.18 : 0.2 + daylight;
    skyLight.intensity = 0.2 + 0.7 * daylight;
  }

  /** 3인칭 카메라 거리: 캐릭터와 카메라 사이에 블록이 있으면 그 앞까지 당긴다. */
  function getClearCameraDistance(eyePosition, direction) {
    const point = new THREE.Vector3();
    for (let distance = 0.3; distance <= CONFIG.THIRD_PERSON_DISTANCE_BLOCKS; distance += 0.1) {
      point.copy(eyePosition).addScaledVector(direction, distance);
      if (world.isSolid(Math.floor(point.x), Math.floor(point.y), Math.floor(point.z))) {
        return Math.max(0.3, distance - 0.3);
      }
    }
    return CONFIG.THIRD_PERSON_DISTANCE_BLOCKS;
  }

  /**
   * 실제로 그리는 카메라를 시점 모드에 맞춰 놓는다.
   * 1인칭: 눈 그대로 / 3인칭 뒤: 눈 뒤쪽 / 3인칭 앞: 눈 앞쪽에서 내 얼굴을 바라봄
   */
  function updateViewCamera() {
    camera.position.copy(look.position);
    camera.quaternion.copy(look.quaternion);
    const isThirdPerson = state.cameraMode !== 0;
    heldItem.setVisible(!isThirdPerson);
    playerModel.group.visible = isThirdPerson;
    if (!isThirdPerson) {
      return;
    }
    const forward = new THREE.Vector3();
    look.getWorldDirection(forward);
    const direction = state.cameraMode === 1 ? forward.clone().negate() : forward;
    camera.position.addScaledVector(direction, getClearCameraDistance(look.position, direction));
    if (state.cameraMode === 2) {
      // 앞에서 볼 때: 좌우는 반대로 돌리고, 위아래는 뒤집어 얼굴을 바라본다
      const euler = new THREE.Euler().setFromQuaternion(look.quaternion, 'YXZ');
      euler.y += Math.PI;
      euler.x = -euler.x;
      camera.quaternion.setFromEuler(euler);
    }
  }

  /** 3인칭 캐릭터: 위치·방향·걷기·갑옷·손에 든 아이템 */
  function updatePlayerModel(dt, isUsing) {
    if (!playerModel.group.visible) {
      return;
    }
    const euler = new THREE.Euler().setFromQuaternion(look.quaternion, 'YXZ');
    playerModel.group.position.copy(player.position);
    // 모델은 +z 를 보고, 카메라는 -z 를 보므로 반 바퀴 돌린다
    playerModel.group.rotation.y = euler.y + Math.PI;
    playerModel.setArmor(isCreative() ? [] : survivalInventory.armor);
    playerModel.setHeldItem(getSelectedStack()?.itemId ?? null);
    playerModel.update(dt, { speed: player.getWalkSpeed(), headPitch: euler.x, isUsing });
  }

  function updateScreenEffects(dt, { isUsing, isEating, isActive }) {
    state.shakeTrauma = Math.max(0, state.shakeTrauma - CONFIG.SHAKE_DECAY_PER_SEC * dt);
    state.damageFlash = Math.max(0, state.damageFlash - DAMAGE_FLASH_DECAY_PER_SEC * dt);
    const shakeSize = state.shakeTrauma * state.shakeTrauma * CONFIG.SHAKE_MAX_OFFSET_BLOCKS;
    const shakeOffset = new THREE.Vector3(
      (Math.random() * 2 - 1) * shakeSize,
      (Math.random() * 2 - 1) * shakeSize,
      (Math.random() * 2 - 1) * shakeSize,
    );
    player.updateCamera(dt, shakeOffset, isActive);
    updateViewCamera();
    heldItem.update(dt, { isUsing, isEating, walkCycle: player.walkCycle, walkAmount: player.walkAmount ?? 0, isActive });
    if (isActive) {
      updatePlayerModel(dt, isUsing);
    }
    sky.update(camera.position, state.sunAngle, state.daylight);
    ui.setDamageFlash(state.damageFlash);
  }

  /** 불타는 화로 앞에서 불꽃·연기가 피어오른다. (가까운 화로만) */
  function updateFurnaceEffects(dt) {
    state.furnaceEffectTimer -= dt;
    if (state.furnaceEffectTimer > 0) {
      return;
    }
    state.furnaceEffectTimer = 0.25;
    for (const [blockKey, furnace] of furnaces.furnaces) {
      if (furnace.burnLeftSec <= 0) {
        continue;
      }
      const [x, y, z] = blockKey.split(',').map(Number);
      if (Math.hypot(x - player.position.x, z - player.position.z) > 32) {
        continue;
      }
      // 앞면은 ±z 쪽 두 면
      for (const frontZ of [z - 0.05, z + 1.05]) {
        particles.burst(new THREE.Vector3(x + 0.5, y + 0.35, frontZ), 0xff8a2b, 1);
      }
      particles.burst(new THREE.Vector3(x + 0.5, y + 1.1, z + 0.5), 0x8a8a8a, 1);
    }
  }

  function updateSelectionBox() {
    const blockHit = state.isPlaying ? findTarget().blockHit : null;
    selectionBox.visible = Boolean(blockHit);
    if (blockHit) {
      selectionBox.position.set(blockHit.x + 0.5, blockHit.y + 0.5, blockHit.z + 0.5);
    }
  }

  function updateHud() {
    ui.setStatus({
      health: player.health,
      maxHealth: CONFIG.PLAYER_MAX_HEALTH,
      hunger: player.hunger,
      maxHunger: CONFIG.MAX_HUNGER,
      armor: survivalInventory.getArmorPoints(),
      isCreative: isCreative(),
    });
    ui.setAttackCharge(state.isPlaying ? getAttackCharge() : 1);
    const totalMinutes = Math.floor(state.timeOfDay * 24 * 60);
    const clock = `${String(Math.floor(totalMinutes / 60)).padStart(2, '0')}:${String(totalMinutes % 60).padStart(2, '0')}`;
    const { x, y, z } = player.position;
    const modeLabel = isCreative() ? '크리에이티브' : `서바이벌 · ${DIFFICULTY[state.difficultyId].label}`;
    const flyLabel = player.isFlying ? ' · 비행' : '';
    ui.setPositionInfo(`${worldMeta.name}  ·  X ${Math.floor(x)}  Y ${Math.floor(y)}  Z ${Math.floor(z)}  ·  ${clock}  ·  ${modeLabel}${flyLabel}`);
  }

  const frameClock = new THREE.Clock();

  function gameLoop() {
    requestAnimationFrame(gameLoop);
    const dt = Math.min(frameClock.getDelta(), MAX_FRAME_SEC);
    // 가방을 열어도 세상은 계속 움직인다 (마인크래프트와 같음). 일시정지·게임 오버에서만 멈춘다
    const isWorldRunning = state.isPlaying || state.isInventoryOpen;

    world.update(player.position.x, player.position.z);
    let isEating = false;
    if (isWorldRunning) {
      player.update(dt, keysDown);
      mobs.update(dt, player, { difficulty: DIFFICULTY[state.difficultyId], isNight: state.isNight, isDaylight: state.isDaylight });
      updateSky(dt);
      world.updateCrops(dt);
      furnaces.update(dt);
      updateFurnaceEffects(dt);
      state.attackTimer += dt;
      updateMining(dt);
      isEating = updateEating(dt);
      if (!isEating) {
        updateUsing(dt);
      }
      drops.update(dt, player.position, isCreative() || player.isDead ? null : survivalInventory);
      state.autoSaveTimer += dt;
      if (state.autoSaveTimer >= AUTO_SAVE_INTERVAL_SEC) {
        state.autoSaveTimer = 0;
        playerSaver.schedule();
      }
    }
    if (state.isInventoryOpen) {
      inventoryScreen.updateFurnaceProgress();
    }
    particles.update(dt);
    updateScreenEffects(dt, { isUsing: state.isLeftDown && state.isPlaying, isEating, isActive: isWorldRunning });
    updateSelectionBox();
    updateHud();
    renderer.render(scene, camera);
  }

  // ===== 14. 시작 =====
  applyMode(state.mode);
  applyDifficulty(state.difficultyId);
  loadCustomTiles(CONFIG.CUSTOM_TEXTURE_TILES, blockTexture, () => {
    clearIconCache();
    clearItemModelCache();
    refreshHotbar();
  });
  updateSky(0);
  updateViewCamera();
  ui.setWorldName(worldMeta.name);
  ui.showPauseScreen(true);
  gameLoop();

  // ===== 15. 디버그 (주소 끝에 ?debug 를 붙였을 때만) =====
  // 자동 테스트에서 마우스 잠금 없이 게임 상태를 확인·조작할 수 있게 연다
  if (isDebugMode) {
    window.voxelDebug = {
      THREE, world, player, mobs, drops, particles, furnaces, state, camera, look, keysDown, worldMeta,
      survivalInventory, creativeInventory, inventoryScreen, heldItem, playerModel,
      findTarget, performAttack, breakBlock, useSelectedItem, updateSky, selectSlot, cycleCameraMode, talkToVillager,
      openInventory, closeInventory, applyMode, applyDifficulty, getAttackCharge, saveAndQuit,
      startWithoutPointerLock() {
        state.isPlaying = true;
        ui.showPauseScreen(false);
      },
    };
  }
}
