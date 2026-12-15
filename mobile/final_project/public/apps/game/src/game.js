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
import { CONFIG, DIFFICULTY, BLOCK, BLOCK_INFO, WHEAT_MAX_STAGE, getBlockLiquid, isBlockSolid, isBlockOpaque, getFacingBlockId, getDoorBlockId } from './config.js';
import { getFacingFromDirection, getFacingFromNormal } from './shapes.js';
import { createAtlasTexture, loadCustomTiles } from './textures.js';
import { clearIconCache } from './icons.js';
import { World, getBlockKey } from './world.js';
import { Player } from './player.js';
import { MobManager } from './mobs.js';
import { TradeScreen, PROFESSIONS, updateRestock } from './trading.js';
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
import { AdvancementTracker, ADVANCEMENTS } from './advancements.js';
import { initAudio, sounds, setEffectsVolume, setRainVolume } from './audio.js';
import { BoatManager } from './boats.js';
import { FishingSystem } from './fishing.js';
import { WeatherSystem } from './weather.js';
import { SettingsScreen, loadSettings } from './settings.js';
import { Minimap } from './minimap.js';
import { MusicPlayer } from './music.js';
import { BIOME } from './biomes.js';
import { Tutorial } from './tutorial.js';
import { applyBlockLightShader, blockLightUniforms } from './lighting.js';
import { ChestManager } from './chests.js';
import { RedstoneSystem } from './redstone.js';
import { isInStarfall, isReturnGate, STARFALL_POINTS } from './starfall.js';
import { isInNether, toNetherPosition, toOverworldPosition } from './nether.js';
import { BrewingManager } from './brewing.js';
import { EFFECTS, formatEffectTime } from './effects.js';
import { ArrowSystem } from './projectiles.js';
import { destroyBlocksAround, getExplosionDamage, scaleDamageForDifficulty } from './explosion.js';
import { SMELTING_XP, SMELTING_RESULTS } from './recipes.js';
import {
  getEfficiencyBonus, getSharpnessBonus, getProtectionReduction, shouldUseDurability, getEnchantmentLabel, getPowerMultiplier,
} from './enchantments.js';
import { ITEMS, getItem, getMiningTimeSec, getBlockDrops, getAttackStats, isPreferredTool, ARMOR_SLOTS } from './items.js';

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
// 물속 시야: 짙은 푸른 안개로 가까운 곳만 보인다
const UNDERWATER_FOG_COLOR = new THREE.Color(0x1d4f8a);
const UNDERWATER_FOG_NEAR_BLOCKS = 1;
const UNDERWATER_FOG_FAR_BLOCKS = 22;
const DEEP_DIVE_MAX_Y = 3;
// 광석을 캐면 얻는 경험치 [최소, 최대] (마인크래프트 값)
const ORE_XP = { coal_ore: [0, 2], diamond_ore: [3, 7], redstone_ore: [1, 5], emerald_ore: [3, 7] };
// 화로 결과 → 경험치 (재료 기준 표를 결과 기준으로 뒤집는다)
// 방패가 막는 방향: 바라보는 방향과 공격 방향 사이 각도가 이 값(코사인)보다 작아야 막는다 (약 85도)
const SHIELD_BLOCK_COS = 0.1;
// 이 밝기(하늘빛) 이하인 곳에 있으면 "동굴 속"으로 보고 동굴 적이 생긴다
const UNDERGROUND_MAX_SKY_LIGHT = 3;
const RAIN_SKY_COLOR = new THREE.Color(0x6a7480);   // 비 오는 하늘색
const STARFALL_SKY_COLOR = new THREE.Color(0x2a1a4e); // 별무리 군도의 보랏빛 하늘
const NETHER_FOG_COLOR = new THREE.Color(0x3a0c08);   // 네더의 검붉은 안개
const VILLAGE_MARKER_COLOR = '#f2cf3a';
const FISH_FLIGHT_SEC = 0.7;           // 낚은 물고기가 플레이어에게 날아오는 시간
const BED_MARKER_COLOR = '#e8443a';
const SMELTED_XP = Object.fromEntries(Object.entries(SMELTING_XP).map(([inputId, xp]) => [SMELTING_RESULTS[inputId], xp]));
// 이 블록에는 다른 블록을 덮어 놓을 수 있다 (물·풀)
const REPLACEABLE_BLOCKS = new Set([BLOCK.AIR, BLOCK.WATER, BLOCK.TALL_GRASS, BLOCK.SEAGRASS]);

/**
 * 세계에 들어가 게임을 시작한다.
 * @param {{id: string, name: string, seed: number, mode: string, difficulty: string}} worldMeta - 세계 정보
 * @param {import('./world-store.js').WorldStore} worldStore - 세계 목록 (모드·난이도·최근 플레이 기록)
 */
export function runGame(worldMeta, worldStore) {
  const isDebugMode = new URLSearchParams(window.location.search).has('debug');
  const storageKeys = getWorldStorageKeys(worldMeta.id);
  // 설정(시야 거리 등)은 세계를 만들기 전에 읽어야 처음부터 그 거리만큼 불러온다
  const settings = loadSettings();
  CONFIG.RENDER_DISTANCE_CHUNKS = settings.renderDistance;

  // ===== 1. 장면·카메라·렌더러·빛 =====
  const scene = new THREE.Scene();
  scene.background = SKY_COLORS.day.clone();
  // 설정에서 시야 거리를 바꾸면 다시 계산한다
  let chunkViewDistance = CONFIG.RENDER_DISTANCE_CHUNKS * CONFIG.CHUNK_SIZE_BLOCKS;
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
  // 물: 반투명. 물속에서 올려다봐도 수면이 보이도록 양면을 그리고, 뒤의 물체를 가리지 않게 깊이 기록을 끈다
  const waterMaterial = new THREE.MeshLambertMaterial({
    map: blockTexture, vertexColors: true, transparent: true, opacity: 0.72, depthWrite: false, side: THREE.DoubleSide,
  });

  // 동굴은 어둡게, 횃불 주변은 밝게 (꼭짓점 빛 → 셰이더)
  applyBlockLightShader(blockMaterial);
  applyBlockLightShader(waterMaterial);

  const changedBlocksByChunk = loadChangedBlocks(storageKeys.blocks);
  const worldSaver = createSaveScheduler(() => saveChangedBlocks(storageKeys.blocks, changedBlocksByChunk));
  const world = new World(scene, blockMaterial, changedBlocksByChunk, worldMeta.seed, waterMaterial);
  // 레드스톤: 블록이 바뀌면 둘레 회로를 다시 계산한다
  const redstone = new RedstoneSystem(world);
  redstone.onDoorMoved = () => sounds.placeBlock();
  world.onBlockChanged = (x, y, z, blockId, previousId) => {
    worldSaver.schedule();
    redstone.notifyChange(x, y, z, blockId, previousId);
    // 지옥문 틀(흑요석)이나 지옥문 한 칸이 사라지면 이어진 지옥문이 모두 꺼진다 (마인크래프트와 같음)
    if ((previousId === BLOCK.OBSIDIAN || previousId === BLOCK.NETHER_PORTAL) && blockId !== BLOCK.NETHER_PORTAL) {
      breakConnectedPortal(x, y, z);
    }
  };

  const savedGame = loadJson(storageKeys.player);
  // 모드·난이도는 세계 정보(세계 선택 → 세계 설정)가 기준이다. 예전 저장처럼 세계 정보에 없으면 플레이어 저장을 쓴다
  const savedMode = worldMeta.mode ?? savedGame?.mode;
  const savedDifficulty = worldMeta.difficulty ?? savedGame?.difficulty;
  const state = {
    mode: savedMode === 'creative' ? 'creative' : 'survival',
    difficultyId: savedDifficulty in DIFFICULTY ? savedDifficulty : 'normal',
    timeOfDay: Number.isFinite(savedGame?.timeOfDay) ? savedGame.timeOfDay : CONFIG.START_TIME_OF_DAY,
    isPlaying: false,
    isInventoryOpen: false,
    isAdvancementOpen: false,
    isTradeOpen: false,
    isAdvancementFromPause: false,  // 멈춤 화면에서 열었으면 닫을 때 멈춤 화면으로 돌아간다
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
    isAwaitingLock: false,    // 게임은 진행 중이지만 마우스 잠금을 아직 못 잡음 (ESC 로 닫았을 때) → 다음 클릭에서 잡는다
    awaitingLockSince: 0,
    lastUnlockTime: 0,
    lastEscapeResumeTime: 0,  // ESC 로 게임에 돌아온 시각 (직후의 잠금 풀림은 멈춤으로 보지 않는다)
    lastSpacePressTime: 0,
    lastForwardPressTime: 0,  // W 두 번 누르기(달리기) 판정
    isHudHidden: false,       // F1
    isInfoVisible: false,     // F3 좌표 정보
    isLeaving: false,         // 일부러 새로고침할 때는 "나가시겠습니까" 확인을 띄우지 않는다
    isSettingsOpen: false,
    isCommandOpen: false,     // 명령어 입력창이 열려 있는지
    wasHeadInWater: false,
    bubbleTimer: 0,
    // 마법 부여 선택지 시드 (마법을 붙일 때마다 바뀐다)
    enchantSeed: Number.isFinite(savedGame?.enchantSeed) ? savedGame.enchantSeed : Math.floor(Math.random() * 100000),
    sleepTimer: 0,            // 0 보다 크면 잠드는 중 (화면이 어두워진다)
    wakeFadeTimer: 0,         // 깨어날 때 화면이 다시 밝아지는 시간
    isInStarfall: false,      // 별무리 군도에 있는지
    portalFadeTimer: 0,       // 관문을 지난 뒤 화면이 밝아지는 시간
    isSnapToSurface: false,   // 순간이동 뒤 땅 위에 세워야 하는지
    isInNether: false,        // 네더에 있는지
    portalTimer: 0,           // 지옥문 안에 서 있은 시간
    isPortalExitNeeded: false, // 건너온 뒤 지옥문에서 한 번 나가야 다시 건너갈 수 있다
    pendingNetherArrival: null, // 네더에 막 도착: 청크가 준비되면 지옥문을 찾거나 만든다
    effectHudTimer: 0,
    smeltXpRemainder: 0,      // 화로 경험치의 소수 부분 (1 이 모이면 준다)
    bowCharge: 0,             // 활을 당긴 시간 (초)
    isBlocking: false,        // 방패로 막는 중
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
  // 양조대 (네더 업데이트에서 더한 저장 필드 brewingStands)
  const brewing = new BrewingManager();
  brewing.loadFromJSON(savedGame?.brewingStands);
  const advancements = new AdvancementTracker(savedGame?.advancements);
  // 상자 보관함 (위치마다 27칸)
  const chests = new ChestManager();
  chests.loadFromJSON(savedGame?.chests);

  // ===== 3. 게임 객체 =====
  // 날씨: 맑음 ↔ 비(툰드라는 눈)
  const weather = new WeatherSystem(scene, world);
  weather.loadFromJSON(savedGame?.weather);
  const player = new Player(look, world);
  const savedPosition = savedGame?.player?.position;
  if (Array.isArray(savedPosition) && savedPosition.length === 3 && savedPosition.every(Number.isFinite)) {
    world.update(savedPosition[0], savedPosition[2], true);
    player.body.position.fromArray(savedPosition);
    player.loadFromJSON(savedGame.player);
  } else {
    world.update(world.spawnPoint.x, world.spawnPoint.z, true);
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
    onMobKilled: (type, center, mobDrops, killedMob) => {
      particles.burst(center, type.particleColor, CONFIG.PARTICLES_PER_BREAK * 2);
      sounds.defeatMob();
      for (const drop of mobDrops) {
        drops.spawn(createStack(drop.itemId, drop.count), center);
      }
      if (type.isBoss) {
        player.bossDefeated = true;
        grantXp(CONFIG.BOSS_XP, center);
        recordAdvancementEvent('defeated_boss');
        ui.showToast('수정 골렘을 쓰러뜨렸다! 별의 심장을 얻었습니다', 3500);
        sounds.levelUp();
        playerSaver.schedule();
        return;
      }
      // 경험치: 적 5, 동물·물고기 1~3 (마인크래프트 값). 새끼는 경험치가 없다
      if (!type.isVillager && !isCreative() && !killedMob?.isBaby) {
        grantXp(type.isHostile ? type.xp ?? CONFIG.XP_PER_HOSTILE : 1 + Math.floor(Math.random() * 3), center);
      }
    },
    onGroan: (typeId) => {
      const groans = { zombie: sounds.zombieGroan, drowned: sounds.zombieGroan, skeleton: sounds.skeletonRattle, spider: sounds.spiderHiss };
      groans[typeId]?.();
    },
    onShootArrow: (from, target, damage, projectile) => (projectile === 'fireball' ? shootFireball(from, target) : shootMobArrow(from, target, damage)),
    onFuse: (position) => {
      if (position.distanceTo(player.position) < 16) {
        sounds.creeperFuse();
      }
    },
    onExplode: (center, power) => handleExplosion(center, power),
    // 수정 골렘: 땅 내려찍기·부하 부르기
    onBossSlam: (position) => {
      particles.burst(new THREE.Vector3(position.x, position.y + 0.2, position.z), 0xc8a8ff, 30);
      sounds.explosion();
    },
    onBossRoar: () => ui.showToast('수정 골렘이 별그림자를 불러냈다!', 2200),
    // 짝을 찾는 동물 머리 위 하트, 새끼가 태어날 때
    onLove: (position, height) => particles.burst(new THREE.Vector3(position.x, position.y + height + 0.3, position.z), 0xff5a8a, 2),
    onBred: (center) => {
      particles.burst(new THREE.Vector3(center.x, center.y + 1, center.z), 0xff5a8a, 12);
      sounds.breed();
      grantXp(1 + Math.floor(Math.random() * 7), center);
      recordAdvancementEvent('bred_animals');
    },
    // 돌고래가 수면 위로 뛰어오를 때
    onSplash: (position) => {
      if (position.distanceTo(player.position) < 24) {
        sounds.splash();
      }
      particles.burst(new THREE.Vector3(position.x, position.y + 0.5, position.z), 0xbfe6ff, 6);
    },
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
    onChestChange: () => playerSaver.schedule(),
    onBrewingChange: () => playerSaver.schedule(),
    // 화로에서 꺼낸 만큼 경험치 (1개당 소수 → 모아서 정수로)
    onSmeltTaken: (itemId, count) => {
      const total = (SMELTED_XP[itemId] ?? 0) * count + state.smeltXpRemainder;
      state.smeltXpRemainder = total % 1;
      grantXp(Math.floor(total));
    },
    onEnchanted: (stack, option) => {
      sounds.enchant();
      state.enchantSeed = Math.floor(Math.random() * 100000);
      ui.showToast(`${getItem(stack.itemId).label}에 ${getEnchantmentLabel(option.enchantmentId, option.level)} 마법을 부여했습니다!`, 2200);
      recordAdvancementEvent('enchanted');
      playerSaver.schedule();
    },
  }, itemBlockMaterial);
  chests.onChange = () => playerSaver.schedule();
  // 보트·낚시·미니맵·배경 음악
  const boats = new BoatManager(scene, world);
  boats.loadFromJSON(savedGame?.boats);
  const fishing = new FishingSystem(scene, world, {
    onBite: (position) => {
      sounds.fishBite();
      particles.burst(position, 0xbfe6ff, 8);
    },
    onLand: (position) => particles.burst(position, 0xbfe6ff, 3),
  });
  const minimap = new Minimap(ui.minimapCanvas, world);
  // 처음 하는 사람용 안내: 저장이 없는(새) 세계에서만 처음부터 보여준다
  const tutorial = new Tutorial(savedGame?.tutorialStep, !savedGame);
  tutorial.onStepChange = () => playerSaver.schedule();
  const music = new MusicPlayer();

  // 날아가는 화살 (플레이어 활·스켈레톤 활)
  const arrows = new ArrowSystem(scene, world, {
    onHitMob: (mob, damage, fromPosition) => {
      if (mobs.damageMob(mob, fromPosition, damage)) {
        sounds.arrowHit();
        (mob.type.isHostile ? sounds.hitMob : sounds.animalHurt)();
      }
    },
    onHitPlayer: (damage, fromPosition, hit) => {
      // 불덩이: 맞으면 불이 붙는다 (화염 저항이면 피해도 없다)
      if (hit?.isFireball) {
        if (player.takeDamage(damage, fromPosition, { isFireball: true })) {
          player.setOnFire(CONFIG.FIREBALL_BURN_SEC);
        }
        return;
      }
      player.takeDamage(damage, fromPosition, { isArrow: true });
    },
    onFireballBurst: (position) => particles.burst(position, 0xffb030, 10),
    // 박힌 화살 줍기: 가방에 자리가 있으면 true
    onPickup: () => {
      if (isCreative() || survivalInventory.addStack(createStack('arrow', 1)) > 0) {
        return false;
      }
      sounds.pickup();
      return true;
    },
    onStick: (position) => {
      if (position.distanceTo(player.position) < 16) {
        sounds.arrowHit();
      }
    },
  });
  const resumePrompt = document.getElementById('resume-prompt');
  const infoPanel = document.getElementById('info-panel');

  const selectionBox = new THREE.LineSegments(
    new THREE.EdgesGeometry(new THREE.BoxGeometry(1.004, 1.004, 1.004)),
    new THREE.LineBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.6 }),
  );
  selectionBox.visible = false;
  scene.add(selectionBox);

  const controls = new PointerLockControls(look, document.body);
  // 잠금 실패는 ESC 로 닫았을 때 늘 생기는 정상 상황이라, 라이브러리의 빨간 오류 출력을 끈다 (아래 requestMouseLock 이 처리)
  if (controls._onPointerlockError) {
    document.removeEventListener('pointerlockerror', controls._onPointerlockError);
  }

  /**
   * 마우스 잠금을 요청한다. 실패(ESC 직후·클릭 없이 요청)해도 오류를 내지 않고, 다음 클릭에서 다시 잡도록 표시만 한다.
   * NOTE: 최신 브라우저의 requestPointerLock 은 Promise 를 돌려주므로 실패를 catch 로 받는다.
   */
  function requestMouseLock() {
    try {
      const request = document.body.requestPointerLock();
      request?.catch?.(() => {
        state.isAwaitingLock = state.isPlaying;
      });
    } catch (error) {
      state.isAwaitingLock = state.isPlaying;
    }
  }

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
      brewingStands: brewing.toJSON(),
      drops: drops.toJSON(),
      advancements: advancements.toJSON(),
      chests: chests.toJSON(),
      enchantSeed: state.enchantSeed,
      boats: boats.toJSON(),
      tutorialStep: tutorial.toJSON(),
      weather: weather.toJSON(),
    });
    worldStore.updateWorld(worldMeta.id, { mode: state.mode, difficulty: state.difficultyId, lastPlayedAt: Date.now() });
  });

  function handleInventoryChange() {
    refreshHotbar();
    inventoryScreen.render();
    playerSaver.schedule();
    checkAdvancements();
  }

  // ----- 도전 과제 -----

  /** 서바이벌 가방·갑옷을 보고 새로 달성한 과제가 있는지 확인한다. (크리에이티브는 세지 않는다) */
  function checkAdvancements() {
    if (isCreative()) {
      return;
    }
    advancements.update({
      hasItem: (itemId) => survivalInventory.countItem(itemId) > 0 || survivalInventory.armor.some((stack) => stack?.itemId === itemId),
      wearsFullArmor: (materialId) => survivalInventory.armor.every((stack) => stack?.itemId.startsWith(`${materialId}_`)),
    });
  }

  advancements.onComplete = (advancement) => {
    ui.showAdvancement(advancement.label);
    sounds.advancement();
    playerSaver.schedule();
  };

  /**
   * 도전 과제 화면을 연다. 멈춤 화면 버튼으로 열면 닫을 때 멈춤 화면으로, 게임 중 L 로 열면 게임으로 돌아간다.
   * 보는 동안 세상은 멈춘다. (멈춤 화면처럼)
   */
  function openAdvancementScreen({ fromPause = false } = {}) {
    state.isAdvancementOpen = true;
    state.isAdvancementFromPause = fromPause;
    state.isPlaying = false;
    state.isAwaitingLock = false;
    state.isLeftDown = false;
    state.isRightDown = false;
    keysDown.clear();
    miner.reset();
    ui.showPauseScreen(false);
    ui.renderAdvancementScreen(ADVANCEMENTS, (id) => advancements.isCompleted(id), advancements.getNextGoal()?.id ?? null);
    ui.showAdvancementScreen(true);
    controls.unlock();
  }

  function closeAdvancementScreen({ isFromEscape = false } = {}) {
    state.isAdvancementOpen = false;
    ui.showAdvancementScreen(false);
    if (state.isAdvancementFromPause) {
      ui.showPauseScreen(true);
    } else {
      resumePlaying({ isFromEscape });
    }
  }

  /** 사건(보물 상자 열기 등)을 기록하고 바로 과제를 확인한다. */
  function recordAdvancementEvent(eventName) {
    advancements.recordEvent(eventName);
    checkAdvancements();
  }
  survivalInventory.onChange = handleInventoryChange;
  creativeInventory.onChange = handleInventoryChange;
  furnaces.onChange = () => {
    inventoryScreen.render();
    playerSaver.schedule();
  };
  brewing.onChange = () => {
    inventoryScreen.render();
    playerSaver.schedule();
  };
  brewing.onBrewed = (blockKey) => {
    const [x, y, z] = blockKey.split(',').map(Number);
    if (player.position.distanceTo(new THREE.Vector3(x, y, z)) < 16) {
      sounds.splash();
    }
    particles.burst(new THREE.Vector3(x + 0.5, y + 0.9, z + 0.5), 0xc8a8ff, 8);
    recordAdvancementEvent('brewed_potion');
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

  /** 멈춤 화면의 세계 규칙 안내를 다시 쓴다. (모드·난이도는 읽기 전용) */
  function refreshWorldRules() {
    ui.setWorldRules(isCreative() ? '크리에이티브' : '서바이벌', DIFFICULTY[state.difficultyId].label, allowsCommands());
  }

  /** 이 세계에서 명령어를 쓸 수 있는지 (세계를 만들 때·세계 설정에서 정한다) */
  function allowsCommands() {
    return Boolean(worldStore.getWorld(worldMeta.id)?.allowCommands ?? worldMeta.allowCommands);
  }

  function applyMode(mode) {
    state.mode = mode;
    player.isCreative = mode === 'creative';
    if (!player.isCreative) {
      player.isFlying = false;
    }
    refreshWorldRules();
    refreshHotbar();
    playerSaver.schedule();
  }

  function applyDifficulty(difficultyId) {
    state.difficultyId = difficultyId;
    player.difficulty = DIFFICULTY[difficultyId];
    if (difficultyId === 'peaceful') {
      mobs.removeHostiles();
    }
    refreshWorldRules();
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
    origin.y += player.eyeHeight;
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

  /** 바라보는 블록 번호 (없으면 공기) */
  function getTargetBlockId() {
    const { blockHit } = findTarget();
    return blockHit ? world.getBlock(blockHit.x, blockHit.y, blockHit.z) : BLOCK.AIR;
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
    // 날카로움 마법은 충전도에 비례해 더해진다
    // 힘 물약: 공격력 +3 (충전도 계산 전에 더한다, 마인크래프트와 같음)
    const baseDamage = getAttackStats(item).damage + (player.hasEffect('strength') ? CONFIG.STRENGTH_BONUS_DAMAGE : 0);
    let damage = baseDamage * (0.2 + charge * charge * 0.8) + getSharpnessBonus(getSelectedStack()) * charge;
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
    // 내구성 마법: 일정 확률로 닳지 않는다
    if (!shouldUseDurability(getSelectedStack())) {
      return;
    }
    const label = getSelectedItem()?.label;
    if (survivalInventory.damageSlotItem(state.selectedSlot, amount)) {
      sounds.toolBreak();
      ui.showToast(`${label}이(가) 부서졌습니다`);
    }
  }

  // ----- 7-2. 활·방패·폭발 -----

  /**
   * 활: 우클릭을 누르고 있으면 당기고, 놓으면 쏜다. (화살이 있어야 한다, 크리에이티브는 없어도 된다)
   * @returns {number} 당긴 정도 0~1 (손 모양에 쓴다)
   */
  function updateBow(dt) {
    const item = getSelectedItem();
    const hasArrow = isCreative() || survivalInventory.countItem('arrow') > 0;
    const isDrawing = state.isRightDown && state.isPlaying && item?.id === 'bow' && hasArrow;
    if (isDrawing) {
      state.bowCharge += dt;
      const drawRatio = Math.min(1, state.bowCharge / CONFIG.BOW_FULL_CHARGE_SEC);
      ui.setActionProgress(drawRatio);
      return drawRatio;
    }
    if (state.bowCharge > 0) {
      if (item?.id === 'bow' && hasArrow) {
        releaseBow(state.bowCharge);
      }
      state.bowCharge = 0;
      ui.setActionProgress(null);
    }
    return 0;
  }

  /** 활을 놓아 화살을 쏜다. 세기 = (f² + 2f) ÷ 3 (마인크래프트 공식, f = 당긴 시간 비율) */
  function releaseBow(chargeSec) {
    const ratio = Math.min(1, chargeSec / CONFIG.BOW_FULL_CHARGE_SEC);
    const power = (ratio * ratio + ratio * 2) / 3;
    if (power < 0.1) {
      return;
    }
    const ray = getViewRay();
    const velocity = ray.direction.clone().multiplyScalar(CONFIG.ARROW_SPEED_PER_SEC * power);
    let damage = CONFIG.ARROW_BASE_DAMAGE * power * getPowerMultiplier(getSelectedStack());
    // 끝까지 당기면 치명타: 피해에 무작위로 최대 (피해 ÷ 2 + 2) 더한다
    if (power >= 1) {
      damage += Math.random() * (damage / 2 + 2);
    }
    arrows.shoot(ray.at(0.6, new THREE.Vector3()), velocity, { fromPlayer: true, damage, canPickup: !isCreative() });
    sounds.bowShoot();
    if (!isCreative()) {
      survivalInventory.removeItem('arrow', 1);
      damageSelectedTool(1);
    }
    recordAdvancementEvent('shot_arrow');
  }

  /** 스켈레톤이 쏘는 화살: 중력으로 떨어질 만큼 조금 위를 겨누고, 약간 빗나가게 쏜다. */
  function shootMobArrow(from, target, damage) {
    const offset = target.clone().sub(from);
    const horizontal = Math.hypot(offset.x, offset.z);
    const speed = CONFIG.SKELETON_ARROW_SPEED_PER_SEC;
    const flightSec = horizontal / speed;
    offset.y += 0.5 * CONFIG.ARROW_GRAVITY_PER_SEC2 * flightSec * flightSec;
    const velocity = offset.normalize().multiplyScalar(speed);
    velocity.x += (Math.random() - 0.5) * 1.2;
    velocity.y += (Math.random() - 0.5) * 0.8;
    velocity.z += (Math.random() - 0.5) * 1.2;
    arrows.shoot(from, velocity, { fromPlayer: false, damage, canPickup: false });
    if (from.distanceTo(player.position) < 20) {
      sounds.bowShoot();
    }
  }

  /** 불꽃 정령의 불덩이: 중력 없이 곧게 날아간다 (난이도와 상관없이 5 피해, 마인크래프트와 같음) */
  function shootFireball(from, target) {
    const velocity = target.clone().sub(from).normalize().multiplyScalar(CONFIG.FIREBALL_SPEED_PER_SEC);
    velocity.x += (Math.random() - 0.5) * 0.8;
    velocity.z += (Math.random() - 0.5) * 0.8;
    arrows.shoot(from, velocity, { fromPlayer: false, damage: CONFIG.FIREBALL_DAMAGE, canPickup: false, isFireball: true });
    if (from.distanceTo(player.position) < 24) {
      sounds.fireball();
    }
  }

  /**
   * 방패: 우클릭을 누르고 있는 동안 앞쪽에서 오는 공격(몹·화살·폭발)을 막는다. (마인크래프트와 같음)
   * 3 이상의 피해를 막으면 방패가 (1 + 피해) 만큼 닳는다.
   */
  player.tryBlockDamage = (amount, sourcePosition) => {
    if (!state.isBlocking || !sourcePosition) {
      return false;
    }
    const lookDirection = new THREE.Vector3();
    look.getWorldDirection(lookDirection);
    const toSource = sourcePosition.clone().sub(player.position);
    lookDirection.y = 0;
    toSource.y = 0;
    if (lookDirection.normalize().dot(toSource.normalize()) < SHIELD_BLOCK_COS) {
      return false;
    }
    sounds.shieldBlock();
    if (amount >= CONFIG.SHIELD_BLOCK_MIN_DAMAGE_FOR_WEAR) {
      damageSelectedTool(1 + Math.floor(amount));
    }
    recordAdvancementEvent('blocked_with_shield');
    return true;
  };

  /** 방패를 든 채 우클릭을 누르고 있으면 막기 */
  function updateShield() {
    state.isBlocking = state.isRightDown && state.isPlaying && Boolean(getSelectedItem()?.isShield);
    return state.isBlocking;
  }

  /**
   * 폭발 (크리퍼): 블록을 부수고, 1/세기 확률로 아이템을 떨어뜨리고, 주변 플레이어·몹에게 피해를 준다.
   */
  function handleExplosion(center, power) {
    sounds.explosion();
    particles.burst(center, 0xdddddd, 40);
    particles.burst(center, 0x555555, 30);
    state.shakeTrauma = Math.min(1, state.shakeTrauma + 0.9 * Math.max(0, 1 - center.distanceTo(player.position) / 24));
    const explosionTool = getItem('diamond_pickaxe');
    destroyBlocksAround(world, center, power, (blockId, x, y, z) => {
      const blockCenter = new THREE.Vector3(x + 0.5, y + 0.5, z + 0.5);
      if (blockId === BLOCK.FURNACE) {
        drops.scatter(furnaces.removeFurnace(getBlockKey(x, y, z)), blockCenter);
      } else if (blockId === BLOCK.BREWING_STAND) {
        drops.scatter(brewing.removeStand(getBlockKey(x, y, z)), blockCenter);
      } else if (blockId === BLOCK.CHEST) {
        drops.scatter(chests.removeChest(getBlockKey(x, y, z)), blockCenter);
      }
      if (Math.random() < 1 / power) {
        for (const drop of getBlockDrops(blockId, explosionTool)) {
          drops.spawn(createStack(drop.itemId, drop.count), blockCenter);
        }
      }
    });
    // 피해: 몸 가운데까지의 거리로 계산
    const playerCenter = player.position.clone();
    playerCenter.y += CONFIG.PLAYER_HEIGHT_BLOCKS / 2;
    const playerDamage = scaleDamageForDifficulty(getExplosionDamage(playerCenter.distanceTo(center), power), state.difficultyId);
    if (playerDamage > 0) {
      player.takeDamage(playerDamage, center, { isExplosion: true });
    }
    for (const mob of [...mobs.mobs]) {
      const mobDamage = getExplosionDamage(mob.body.position.distanceTo(center), power);
      if (mobDamage > 0) {
        mobs.damageMob(mob, center, mobDamage);
      }
    }
  }

  // ===== 8. 블록 캐기 =====

  /** 블록을 부순다: 아이템 드롭, 화로 내용물, 위에 심은 밀, 도구 내구도, 소모도 */
  function breakBlock(hit) {
    const blockId = world.getBlock(hit.x, hit.y, hit.z);
    // 군도의 돌아가는 관문은 부술 수 없다 (부수면 돌아갈 길이 없어진다)
    if (blockId === BLOCK.STAR_GATE && isReturnGate(hit.x, hit.y, hit.z)) {
      ui.showToast('돌아가는 관문은 부술 수 없어요', 1500);
      return;
    }
    const item = getSelectedItem();
    const center = new THREE.Vector3(hit.x + 0.5, hit.y + 0.5, hit.z + 0.5);
    world.setBlock(hit.x, hit.y, hit.z, BLOCK.AIR);
    particles.burst(center, BLOCK_INFO[blockId].particleColor);
    sounds.breakBlock();

    if (blockId === BLOCK.FURNACE) {
      drops.scatter(furnaces.removeFurnace(getBlockKey(hit.x, hit.y, hit.z)), center);
    }
    if (blockId === BLOCK.CHEST) {
      drops.scatter(chests.removeChest(getBlockKey(hit.x, hit.y, hit.z)), center);
    }
    if (blockId === BLOCK.BREWING_STAND) {
      drops.scatter(brewing.removeStand(getBlockKey(hit.x, hit.y, hit.z)), center);
    }
    // 문은 2칸짜리: 한쪽을 부수면 다른 쪽도 사라진다 (아이템은 1개만)
    if (BLOCK_INFO[blockId].shape === 'door') {
      const partnerY = BLOCK_INFO[blockId].isUpper ? hit.y - 1 : hit.y + 1;
      if (BLOCK_INFO[world.getBlock(hit.x, partnerY, hit.z)]?.shape === 'door') {
        world.setBlock(hit.x, partnerY, hit.z, BLOCK.AIR);
      }
    }
    // 해초는 물에 잠긴 식물이라 부수면 그 자리에 물이 남는다
    if (BLOCK_INFO[blockId].isWaterlogged) {
      world.setBlock(hit.x, hit.y, hit.z, BLOCK.WATER);
    }
    // 보물 상자는 크리에이티브에서도 보물이 나온다 (탐험 보상)
    if (blockId === BLOCK.TREASURE_CHEST) {
      sounds.chestOpen();
      for (const drop of getBlockDrops(blockId, null)) {
        drops.spawn(createStack(drop.itemId, drop.count), center);
      }
      particles.burst(center, 0xf2cf3a, 12);
      recordAdvancementEvent('opened_treasure');
      return;
    }
    if (!isCreative()) {
      for (const drop of getBlockDrops(blockId, item)) {
        drops.spawn(createStack(drop.itemId, drop.count), center);
      }
      if (item?.tool && getMiningTimeSec(blockId, null, true) > 0) {
        damageSelectedTool(item.tool.kind === 'sword' ? 2 : 1);
      } else if (item?.isShears && isPreferredTool(blockId, item)) {
        damageSelectedTool(1);
      }
      // 광석 경험치 (수확할 수 있는 도구로 캤을 때만)
      const oreXp = ORE_XP[BLOCK_INFO[blockId].name];
      if (oreXp && getBlockDrops(blockId, item).length > 0) {
        grantXp(oreXp[0] + Math.floor(Math.random() * (oreXp[1] - oreXp[0] + 1)), center);
      }
      player.addExhaustion(CONFIG.BREAK_BLOCK_EXHAUSTION);
    }
    // 받침이 사라진 밀·꽃·풀·해초·선인장은 함께 부서진다
    const blockAbove = world.getBlock(hit.x, hit.y + 1, hit.z);
    if (BLOCK_INFO[blockAbove]?.isCross || BLOCK_INFO[blockAbove]?.isAttached || blockAbove === BLOCK.CACTUS) {
      breakBlock({ x: hit.x, y: hit.y + 1, z: hit.z });
    }
  }

  /** 효율 마법: 맞는 도구면 속도에 (레벨² + 1)을 더한 만큼 빨리 캔다 */
  function getEnchantedMiningTime(blockId, baseTimeSec) {
    const item = getSelectedItem();
    const bonus = getEfficiencyBonus(getSelectedStack());
    if (bonus === 0 || !item?.tool || !isPreferredTool(blockId, item)) {
      return baseTimeSec;
    }
    return baseTimeSec * (item.tool.speed / (item.tool.speed + bonus));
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
    // 물속에서는 바닥에 서 있어도 5배, 떠 있으면 또 5배 느리다 (마인크래프트 규칙)
    const miningTimeSec = getEnchantedMiningTime(blockId, getMiningTimeSec(blockId, getSelectedItem(), player.body.isOnGround, player.isHeadInWater));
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

  /**
   * 휠 클릭(블록 고르기): 바라보는 블록을 손에 든다.
   * 서바이벌: 단축바에 있으면 그 칸을 고르고, 가방에 있으면 지금 칸과 바꾼다. 크리에이티브: 한 묶음을 꺼내 든다.
   */
  function pickTargetBlock() {
    const { blockHit } = findTarget();
    if (!blockHit) {
      return;
    }
    const blockId = world.getBlock(blockHit.x, blockHit.y, blockHit.z);
    // 방향이 있는 블록(계단·문 등)은 공통 아이템(dropItem)을 고른다
    const dropItemId = BLOCK_INFO[blockId]?.dropItem;
    const pickedItem = dropItemId ? ITEMS[dropItemId] : Object.values(ITEMS).find((candidate) => candidate.blockId === blockId);
    if (!pickedItem) {
      return;
    }
    const inventory = getActiveInventory();
    const foundIndex = inventory.slots.findIndex((stack) => stack?.itemId === pickedItem.id);
    if (foundIndex >= 0 && foundIndex < HOTBAR_SIZE) {
      selectSlot(foundIndex);
      return;
    }
    if (foundIndex >= 0) {
      const current = inventory.slots[state.selectedSlot];
      inventory.setSlot(state.selectedSlot, inventory.slots[foundIndex]);
      inventory.setSlot(foundIndex, current);
    } else if (isCreative()) {
      // 빈 단축바 칸이 있으면 거기에, 없으면 지금 칸에 넣는다
      const emptyIndex = inventory.slots.slice(0, HOTBAR_SIZE).findIndex((stack) => !stack);
      const targetIndex = emptyIndex >= 0 ? emptyIndex : state.selectedSlot;
      inventory.setSlot(targetIndex, createStack(pickedItem.id, pickedItem.maxStack));
      selectSlot(targetIndex);
    } else {
      return;
    }
    refreshHotbar();
    ui.showSelectedItemLabel(getSelectedStack());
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

    // 마인크래프트처럼 웅크린 채(Shift) 아이템을 들고 우클릭하면 작업대·화로를 열지 않고 그 옆에 블록을 놓는다
    const isSneakUse = player.isSneaking && Boolean(item);
    // 보트 타기: 보트가 블록보다 가까이 있으면
    if (isFirstPress && !player.vehicle) {
      const reach = isCreative() ? CONFIG.CREATIVE_BLOCK_REACH_BLOCKS : CONFIG.BLOCK_REACH_BLOCKS;
      const boatHit = boats.findHitByRay(getViewRay(), reach);
      if (boatHit && boatHit.distance < (blockHit?.distance ?? Infinity)) {
        mountBoat(boatHit.boat);
        return;
      }
    }
    if (isFirstPress && item?.id === 'boat') {
      placeBoat();
      return;
    }
    if (isFirstPress && item?.id === 'fishing_rod') {
      useFishingRod();
      return;
    }
    // 양: 염료로 물들이기 · 가위로 털 깎기
    if (isFirstPress && mobHit?.mob.typeId === 'sheep' && item?.dyeColor) {
      if (mobs.dyeSheep(mobHit.mob, item.dyeColor)) {
        recordAdvancementEvent('dyed_sheep');
        consumeSelected();
        swingHand();
        particles.burst(mobHit.mob.body.position.clone().setY(mobHit.mob.body.position.y + 1), item.color, 8);
      }
      return;
    }
    if (isFirstPress && mobHit?.mob.typeId === 'sheep' && item?.isShears) {
      const wool = mobs.shearSheep(mobHit.mob);
      if (wool) {
        const center = mobHit.mob.body.position.clone().setY(mobHit.mob.body.position.y + 1);
        drops.spawn(createStack(wool.itemId, wool.count), center);
        swingHand();
        sounds.shear();
        if (!isCreative()) {
          damageSelectedTool(1);
        }
      }
      return;
    }
    // 소: 빈 양동이로 우유 짜기
    if (isFirstPress && mobHit?.mob.type.isMilkable && !mobHit.mob.isBaby && item?.id === 'bucket') {
      sounds.bucketFill();
      swingHand();
      if (!isCreative()) {
        survivalInventory.consumeFromSlot(state.selectedSlot, 1);
        const leftover = survivalInventory.addStack(createStack('milk_bucket', 1));
        if (leftover > 0) {
          throwStack(createStack('milk_bucket', leftover));
        }
      }
      return;
    }
    // 동물에게 좋아하는 먹이 주기 (번식)
    if (isFirstPress && mobHit && item && mobHit.mob.type.breedFood === item.id) {
      const result = mobs.feedAnimal(mobHit.mob, item.id);
      if (result) {
        consumeSelected();
        swingHand();
        sounds.eatBite();
        const head = mobHit.mob.body.position.clone();
        head.y += mobHit.mob.type.height;
        particles.burst(head, result === 'love' ? 0xff5a8a : 0x9dff5a, 6);
        return;
      }
    }
    if (isFirstPress && mobHit?.mob.type.isVillager && !isSneakUse) {
      talkToVillager(mobHit.mob);
      return;
    }
    if (isFirstPress && targetId === BLOCK.WORKBENCH && !isSneakUse) {
      openInventory({ gridSize: WORKBENCH_GRID_SIZE });
      return;
    }
    if (isFirstPress && targetId === BLOCK.FURNACE && !isSneakUse) {
      openInventory({ furnaceKey: getBlockKey(blockHit.x, blockHit.y, blockHit.z) });
      return;
    }
    if (isFirstPress && targetId === BLOCK.CHEST && !isSneakUse) {
      sounds.chestOpen();
      openInventory({ chestKey: getBlockKey(blockHit.x, blockHit.y, blockHit.z) });
      return;
    }
    if (isFirstPress && targetId === BLOCK.BREWING_STAND && !isSneakUse) {
      openInventory({ brewingKey: getBlockKey(blockHit.x, blockHit.y, blockHit.z) });
      return;
    }
    if (isFirstPress && targetId === BLOCK.ENCHANTING_TABLE && !isSneakUse) {
      openInventory({ isEnchanting: true });
      return;
    }
    if (isFirstPress && targetId === BLOCK.BED && !isSneakUse) {
      useBed(blockHit);
      return;
    }
    // 별빛 관문: 군도로 건너가거나 돌아온다
    if (isFirstPress && targetId === BLOCK.STAR_GATE && !isSneakUse) {
      useStarGate();
      return;
    }
    // 레드스톤: 레버는 켜고 끄고, 버튼은 1초 동안 눌린다
    if (isFirstPress && BLOCK_INFO[targetId]?.redstone === 'lever' && !isSneakUse) {
      redstone.toggleLever(blockHit.x, blockHit.y, blockHit.z);
      swingHand();
      sounds.click();
      return;
    }
    if (isFirstPress && BLOCK_INFO[targetId]?.redstone === 'button' && !isSneakUse) {
      if (redstone.pressButton(blockHit.x, blockHit.y, blockHit.z)) {
        swingHand();
        sounds.click();
      }
      return;
    }
    if (isFirstPress && BLOCK_INFO[targetId]?.shape === 'door' && !isSneakUse) {
      toggleDoor(blockHit.x, blockHit.y, blockHit.z);
      return;
    }
    // 보물 상자: 열면 보물이 쏟아지고 상자는 사라진다
    if (isFirstPress && targetId === BLOCK.TREASURE_CHEST && !isSneakUse) {
      swingHand();
      breakBlock(blockHit);
      ui.showToast('보물 상자를 열었습니다!', 1800);
      return;
    }
    // 당근·감자는 음식이지만 경작지를 조준하면 심는다 (마인크래프트와 같음)
    if (!item || (item.food && !isPlantingOnFarmland(item, targetId))) {
      return;
    }
    // 유리병: 물을 조준하면 물병이 된다 (물은 줄지 않는다, 마인크래프트와 같음)
    if (isFirstPress && item.id === 'glass_bottle') {
      fillGlassBottle();
      return;
    }
    // 부싯돌과 부시: 흑요석 틀 안쪽을 누르면 지옥문이 열린다
    if (isFirstPress && item.isFireStarter && blockHit) {
      swingHand();
      if (tryLightPortal(blockHit)) {
        sounds.portal();
        if (!isCreative()) {
          damageSelectedTool(1);
        }
      } else {
        ui.showToast(state.isInStarfall ? '이곳에서는 지옥문이 열리지 않아요' : '흑요석 틀(가로 4 × 세로 5, 안쪽 2×3) 안쪽을 눌러야 지옥문이 열려요', 2200);
      }
      return;
    }
    if (isFirstPress && (item.id === 'bucket' || item.id === 'water_bucket')) {
      useBucket(item);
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
    if (isFirstPress && item.id === 'bone_meal') {
      useBoneMeal(blockHit, targetId);
      return;
    }
    if (item.tool?.kind === 'hoe' && (targetId === BLOCK.GRASS || targetId === BLOCK.DIRT) && isAboveFree && blockHit.normal[1] !== -1) {
      world.setBlock(blockHit.x, blockHit.y, blockHit.z, BLOCK.FARMLAND);
      swingHand();
      sounds.placeBlock();
      if (!isCreative()) {
        damageSelectedTool(1);
      }
      return;
    }
    // 꽃: 잔디·흙 윗면에만 심는다
    if (item.isPlant) {
      const isGoodSoil = targetId === BLOCK.GRASS || targetId === BLOCK.DIRT;
      const aboveId = world.getBlock(blockHit.x, blockHit.y + 1, blockHit.z);
      if (isGoodSoil && blockHit.normal[1] === 1 && (aboveId === BLOCK.AIR || aboveId === BLOCK.TALL_GRASS)) {
        world.setBlock(blockHit.x, blockHit.y + 1, blockHit.z, item.blockId);
        consumeSelected();
        swingHand();
        sounds.placeBlock();
      }
      return;
    }
    // 사탕수수: 물과 맞닿은 모래·흙·잔디 위, 또는 사탕수수 위에만
    if (item.isSugarCane) {
      const [x, y, z] = [blockHit.x + blockHit.normal[0], blockHit.y + blockHit.normal[1], blockHit.z + blockHit.normal[2]];
      if (canPlaceAt(x, y, z, BLOCK.SUGAR_CANE) && world.canSugarCaneStay(x, y, z) && world.setBlock(x, y, z, BLOCK.SUGAR_CANE)) {
        consumeSelected();
        swingHand();
        sounds.placeBlock();
      }
      return;
    }
    if (item.plantsBlock !== undefined) {
      // 씨앗·당근·감자는 경작지에, 지옥 사마귀는 영혼 모래에
      if (targetId === (item.plantsOn ?? BLOCK.FARMLAND) && blockHit.normal[1] === 1 && isAboveFree) {
        world.setBlock(blockHit.x, blockHit.y + 1, blockHit.z, item.plantsBlock);
        consumeSelected();
        swingHand();
        sounds.placeBlock();
      }
      return;
    }
    if (item.blockId !== undefined) {
      placeBlock(blockHit, item.blockId, item);
    }
  }

  // ----- 네더: 지옥문 -----

  /**
   * 부싯돌과 부시로 누른 흑요석 틀 안쪽이 지옥문 틀인지 확인하고, 맞으면 안쪽을 지옥문으로 채운다.
   * 틀: 안쪽 가로 2~21 × 세로 3~21 이 비어 있고, 둘레(모서리 빼고)가 모두 흑요석. 가로 방향은 x 축 또는 z 축.
   * @returns {boolean} 지옥문이 열렸는지
   */
  function tryLightPortal(blockHit) {
    if (state.isInStarfall) {
      return false;
    }
    const startX = blockHit.x + blockHit.normal[0];
    const startY = blockHit.y + blockHit.normal[1];
    const startZ = blockHit.z + blockHit.normal[2];
    if (world.getBlock(startX, startY, startZ) !== BLOCK.AIR) {
      return false;
    }
    for (const [axisX, axisZ] of [[1, 0], [0, 1]]) {
      const cells = findPortalInterior(startX, startY, startZ, axisX, axisZ);
      if (cells) {
        for (const [x, y, z] of cells) {
          world.setBlock(x, y, z, BLOCK.NETHER_PORTAL);
        }
        return true;
      }
    }
    return false;
  }

  /** 한 방향(axis)으로 틀 안쪽 칸 목록을 찾는다. 틀이 아니면 null */
  function findPortalInterior(startX, startY, startZ, axisX, axisZ) {
    const isAir = (x, y, z) => world.getBlock(x, y, z) === BLOCK.AIR;
    const isFrame = (x, y, z) => world.getBlock(x, y, z) === BLOCK.OBSIDIAN;
    let bottomY = startY;
    while (isAir(startX, bottomY - 1, startZ) && startY - bottomY < 21) {
      bottomY--;
    }
    let left = 0;
    while (isAir(startX - axisX * (left + 1), bottomY, startZ - axisZ * (left + 1)) && left < 21) {
      left++;
    }
    const originX = startX - axisX * left;
    const originZ = startZ - axisZ * left;
    let width = 0;
    while (isAir(originX + axisX * width, bottomY, originZ + axisZ * width) && width < 22) {
      width++;
    }
    let height = 0;
    while (isAir(originX, bottomY + height, originZ) && height < 22) {
      height++;
    }
    if (width < 2 || width > 21 || height < 3 || height > 21) {
      return null;
    }
    const cells = [];
    for (let column = -1; column <= width; column++) {
      const x = originX + axisX * column;
      const z = originZ + axisZ * column;
      for (let row = -1; row <= height; row++) {
        const y = bottomY + row;
        const isCorner = (column === -1 || column === width) && (row === -1 || row === height);
        const isEdge = column === -1 || column === width || row === -1 || row === height;
        if (isCorner) {
          continue;
        }
        if (isEdge ? !isFrame(x, y, z) : !isAir(x, y, z)) {
          return null;
        }
        if (!isEdge) {
          cells.push([x, y, z]);
        }
      }
    }
    return cells;
  }

  /** (x, y, z) 둘레에 이어진 지옥문 칸을 모두 지운다 */
  function breakConnectedPortal(x, y, z) {
    if (state.isBreakingPortal) {
      return;
    }
    state.isBreakingPortal = true;
    const queue = [[x, y, z]];
    const seen = new Set();
    while (queue.length > 0 && seen.size < 1000) {
      const [cellX, cellY, cellZ] = queue.pop();
      for (const [offsetX, offsetY, offsetZ] of [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]]) {
        const nextX = cellX + offsetX;
        const nextY = cellY + offsetY;
        const nextZ = cellZ + offsetZ;
        const key = getBlockKey(nextX, nextY, nextZ);
        if (!seen.has(key) && world.getBlock(nextX, nextY, nextZ) === BLOCK.NETHER_PORTAL) {
          seen.add(key);
          world.setBlock(nextX, nextY, nextZ, BLOCK.AIR);
          queue.push([nextX, nextY, nextZ]);
        }
      }
    }
    state.isBreakingPortal = false;
  }

  /** 몸이 지옥문 칸에 들어 있는지 (발 또는 머리) */
  function isPlayerInPortal() {
    const { x, y, z } = player.position;
    return [y + 0.1, y + 1.2].some((cellY) => world.getBlock(Math.floor(x), Math.floor(cellY), Math.floor(z)) === BLOCK.NETHER_PORTAL);
  }

  /**
   * 매 프레임: 지옥문 안에 4초(크리에이티브 0.5초) 서 있으면 건너간다. 화면이 점점 보랏빛으로.
   * 네더에 막 도착했으면 청크가 준비될 때까지 기다렸다가 근처 지옥문을 찾고, 없으면 새로 만든다.
   */
  function updateNether(dt) {
    state.isInNether = isInNether(player.position.x);
    if (state.pendingNetherArrival) {
      finishNetherArrival();
    }
    const isInPortal = isPlayerInPortal();
    if (!isInPortal) {
      state.isPortalExitNeeded = false;
    }
    const enterSec = isCreative() ? 0.5 : CONFIG.NETHER_PORTAL_ENTER_SEC;
    if (isInPortal && !state.isPortalExitNeeded) {
      state.portalTimer += dt;
      if (state.portalTimer >= enterSec) {
        state.portalTimer = 0;
        state.isPortalExitNeeded = true;
        travelThroughPortal();
      }
    } else {
      state.portalTimer = Math.max(0, state.portalTimer - dt * 2);
    }
    portalOverlay.style.opacity = String(Math.min(1, state.portalTimer / enterSec) * 0.85);
  }
  const portalOverlay = document.getElementById('portal-overlay');

  /** 지옥문으로 건너가기: 원래 세상 → 네더(8분의 1 자리), 네더 → 들어갔던 지옥문 */
  function travelThroughPortal() {
    if (state.isInNether) {
      const back = player.netherReturnPoint;
      if (back) {
        teleportPlayer(back.x, back.y, back.z);
      } else {
        const overworld = toOverworldPosition(player.position.x, player.position.z);
        teleportPlayer(overworld.x + 0.5, null, overworld.z + 0.5);
      }
      ui.showToast('원래 세상으로 돌아왔습니다', 2000);
      return;
    }
    player.netherReturnPoint = { x: player.position.x, y: player.position.y, z: player.position.z };
    const target = toNetherPosition(player.position.x, player.position.z);
    teleportPlayer(target.x + 0.5, CONFIG.NETHER_FORTRESS_Y + 10, target.z + 0.5);
    state.pendingNetherArrival = target;
    recordAdvancementEvent('entered_nether');
    ui.showToast('네더 — 뜨거운 지옥암 동굴. 침대는 터지고 물은 증발합니다', 3200);
  }

  /** 네더 도착: 둘레 8칸 안에 지옥문이 있으면 그 앞에, 없으면 흑요석 지옥문을 새로 만들고 그 앞에 선다 */
  function finishNetherArrival() {
    const target = state.pendingNetherArrival;
    const radius = 8;
    const isReady = [[-radius, -radius], [radius, -radius], [-radius, radius], [radius, radius]]
      .every(([offsetX, offsetZ]) => world.isChunkLoaded(target.x + offsetX, target.z + offsetZ));
    if (!isReady) {
      player.body.velocity.set(0, 0, 0);
      player.body.position.set(target.x + 0.5, CONFIG.NETHER_FORTRESS_Y + 10, target.z + 0.5);
      return;
    }
    state.pendingNetherArrival = null;
    let best = null;
    for (let offsetZ = -radius; offsetZ <= radius; offsetZ++) {
      for (let offsetX = -radius; offsetX <= radius; offsetX++) {
        for (let y = 2; y < CONFIG.WORLD_HEIGHT_BLOCKS - 2; y++) {
          const isPortal = world.getBlock(target.x + offsetX, y, target.z + offsetZ) === BLOCK.NETHER_PORTAL;
          const distance = Math.hypot(offsetX, offsetZ);
          if (isPortal && world.getBlock(target.x + offsetX, y - 1, target.z + offsetZ) !== BLOCK.NETHER_PORTAL && (!best || distance < best.distance)) {
            best = { x: target.x + offsetX, y, z: target.z + offsetZ, distance };
          }
        }
      }
    }
    if (best) {
      placePlayerAt(best.x + 0.5, best.y, best.z + 0.5);
      state.isPortalExitNeeded = true;
      return;
    }
    const floorY = buildNetherPortal(target.x, target.z);
    placePlayerAt(target.x + 0.5, floorY, target.z + 1.5);
  }

  function placePlayerAt(x, y, z) {
    player.body.position.set(x, y, z);
    player.body.velocity.set(0, 0, 0);
    player.fallStartY = null;
  }

  /**
   * 네더에 지옥문을 만든다: 가로 4 × 세로 5 흑요석 틀 + 안쪽 2×3 지옥문 + 앞뒤로 설 수 있는 흑요석 발판.
   * 높이는 그 자리 바닥(용암 위) 또는 요새 높이. @returns {number} 지옥문 바닥 높이
   */
  function buildNetherPortal(baseX, baseZ) {
    let floorY = CONFIG.NETHER_FORTRESS_Y + 1;
    for (let y = CONFIG.NETHER_LAVA_LEVEL + 2; y < CONFIG.WORLD_HEIGHT_BLOCKS - 8; y++) {
      const isGround = world.isSolid(baseX, y - 1, baseZ) && [0, 1, 2, 3].every((up) => world.getBlock(baseX, y + up, baseZ) === BLOCK.AIR);
      if (isGround) {
        floorY = y;
        break;
      }
    }
    for (let offsetX = -1; offsetX <= 2; offsetX++) {
      for (let offsetZ = -1; offsetZ <= 1; offsetZ++) {
        world.setBlock(baseX + offsetX, floorY - 1, baseZ + offsetZ, BLOCK.OBSIDIAN);
        for (let up = 0; up <= 3; up++) {
          const isFrame = offsetZ === 0 && (offsetX === -1 || offsetX === 2 || up === 3);
          const isPortal = offsetZ === 0 && !isFrame;
          world.setBlock(baseX + offsetX, floorY + up, baseZ + offsetZ, isFrame ? BLOCK.OBSIDIAN : isPortal ? BLOCK.NETHER_PORTAL : BLOCK.AIR);
        }
      }
    }
    return floorY;
  }

  /** 유리병으로 물 뜨기 */
  function fillGlassBottle() {
    const ray = getViewRay();
    const reach = isCreative() ? CONFIG.CREATIVE_BLOCK_REACH_BLOCKS : CONFIG.BLOCK_REACH_BLOCKS;
    const liquidHit = world.raycast(ray.origin, ray.direction, reach, { includeLiquids: true });
    if (!liquidHit || world.getBlock(liquidHit.x, liquidHit.y, liquidHit.z) !== BLOCK.WATER) {
      return;
    }
    sounds.bucketFill();
    swingHand();
    if (!isCreative()) {
      survivalInventory.consumeFromSlot(state.selectedSlot, 1);
      const leftover = survivalInventory.addStack(createStack('water_bottle', 1));
      if (leftover > 0) {
        throwStack(createStack('water_bottle', leftover));
      }
    }
  }

  /** 화면 왼쪽 위의 물약 효과 목록과 불타는 화면 */
  function updateEffectHud(dt) {
    fireOverlay.classList.toggle('is-burning', player.fireSec > 0);
    state.effectHudTimer -= dt;
    if (state.effectHudTimer > 0) {
      return;
    }
    state.effectHudTimer = 0.25;
    const chips = Object.entries(player.effects).map(([effectId, seconds]) => {
      const effect = EFFECTS[effectId];
      const color = `#${effect.color.toString(16).padStart(6, '0')}`;
      return `<div class="effect-chip" style="--effect-color: ${color}">${effect.label} ${formatEffectTime(seconds)}</div>`;
    });
    effectList.innerHTML = state.isHudHidden ? '' : chips.join('');
  }
  const fireOverlay = document.getElementById('fire-overlay');
  const effectList = document.getElementById('effect-list');

  // 별철 갑옷 네 부위를 모두 입으면 낙하 피해가 없다 (이 게임만의 세트 효과)
  player.hasFallProtection = () => !isCreative() && survivalInventory.armor.every((stack) => stack?.itemId.startsWith('star_'));

  // ----- 별무리 군도 -----

  /**
   * 별빛 관문: 원래 세상 → 군도 도착 섬, 군도 → 들어오기 전 자리.
   * 순간이동한 뒤 청크가 준비될 때까지 몸은 멈춰 있다 (player.update 가 청크를 기다린다).
   */
  function useStarGate() {
    swingHand();
    if (state.isInStarfall) {
      const back = player.returnPoint;
      if (back) {
        teleportPlayer(back.x, back.y, back.z);
      } else {
        const { x, z } = player.getRespawnPoint();
        teleportPlayer(x, null, z);
      }
      ui.showToast('원래 세상으로 돌아왔습니다', 2200);
      return;
    }
    player.returnPoint = { x: player.position.x, y: player.position.y, z: player.position.z };
    const { arrival } = STARFALL_POINTS;
    teleportPlayer(arrival.x + 0.5, CONFIG.STARFALL_ISLAND_Y + 1, arrival.z + 0.5);
    recordAdvancementEvent('entered_starfall');
    ui.showToast(player.bossDefeated ? '별무리 군도' : '별무리 군도 — 북쪽 다리 끝에서 수정 골렘이 잠들어 있다…', 3500);
  }

  /**
   * 플레이어를 옮긴다. y 가 null 이면 청크가 준비된 뒤 그 자리 땅 위에 세운다.
   */
  function teleportPlayer(x, y, z) {
    player.vehicle = null;
    player.body.position.set(x, y ?? CONFIG.WORLD_HEIGHT_BLOCKS - 2, z);
    player.body.velocity.set(0, 0, 0);
    player.fallStartY = null;
    state.isSnapToSurface = y === null;
    state.portalFadeTimer = CONFIG.PORTAL_FADE_SEC;
    sounds.portal();
    playerSaver.schedule();
  }

  /** 관문 이동 뒤: 화면이 밝아지고, 필요하면 땅 위에 세운다. 군도에서는 보스가 깨어난다. */
  function updateStarfall(dt) {
    state.isInStarfall = isInStarfall(player.position.x);
    if (state.isSnapToSurface && world.isChunkLoaded(player.position.x, player.position.z)) {
      state.isSnapToSurface = false;
      const surface = world.getSurfaceHeight(player.position.x, player.position.z);
      player.body.position.y = surface ?? player.body.position.y;
      player.body.velocity.set(0, 0, 0);
    }
    if (state.portalFadeTimer > 0 && state.sleepTimer <= 0 && !(state.wakeFadeTimer > 0)) {
      state.portalFadeTimer -= dt;
      ui.setSleepFade(Math.max(0, state.portalFadeTimer) / CONFIG.PORTAL_FADE_SEC);
    }
    updateBoss();
  }

  /** 보스 섬에 다가가면 수정 골렘이 깨어나고, 싸우는 동안 화면 위에 체력 막대가 보인다. */
  function updateBoss() {
    let boss = mobs.getBoss();
    const { arena } = STARFALL_POINTS;
    const arenaDistance = Math.hypot(player.position.x - arena.x, player.position.z - arena.z);
    const canWake = state.isInStarfall && !player.bossDefeated && !boss && !isCreative() &&
      arenaDistance < CONFIG.BOSS_TRIGGER_DISTANCE_BLOCKS && world.isChunkLoaded(arena.x, arena.z);
    if (canWake) {
      mobs.spawnMob('crystal_golem', new THREE.Vector3(arena.x + 0.5, CONFIG.STARFALL_ISLAND_Y + 1, arena.z + 0.5), { isPersistent: true });
      boss = mobs.getBoss();
      ui.showToast('수정 골렘이 깨어났다!', 2500);
      sounds.explosion();
    }
    const isBarVisible = Boolean(boss) && boss.body.position.distanceTo(player.position) < 48;
    bossBar.classList.toggle('is-hidden', !isBarVisible);
    if (isBarVisible) {
      bossFill.style.width = `${Math.max(0, boss.health / boss.type.maxHealth) * 100}%`;
    }
  }
  const bossBar = document.getElementById('boss-bar');
  const bossFill = document.getElementById('boss-fill');

  /** 심을 수 있는 음식(당근·감자)으로 경작지를 조준했는지 */
  function isPlantingOnFarmland(item, targetId) {
    return item?.plantsBlock !== undefined && targetId === (item.plantsOn ?? BLOCK.FARMLAND);
  }

  /**
   * 뼛가루: 밀은 2~5단계 자라고, 잔디에 뿌리면 주변에 풀·꽃이 돋는다. (마인크래프트와 같음)
   * @param {{x: number, y: number, z: number}} blockHit
   * @param {number} targetId
   */
  function useBoneMeal(blockHit, targetId) {
    const info = BLOCK_INFO[targetId];
    let isUsed = false;
    if (info?.isCrop && info.cropStage < WHEAT_MAX_STAGE && info.cropType !== 'nether_wart') {
      const growth = CONFIG.BONE_MEAL_MIN_GROWTH + Math.floor(Math.random() * (CONFIG.BONE_MEAL_MAX_GROWTH - CONFIG.BONE_MEAL_MIN_GROWTH + 1));
      world.setBlock(blockHit.x, blockHit.y, blockHit.z, info.cropBase + Math.min(WHEAT_MAX_STAGE, info.cropStage + growth));
      isUsed = true;
    } else if (targetId === BLOCK.GRASS && world.getBlock(blockHit.x, blockHit.y + 1, blockHit.z) === BLOCK.AIR) {
      const radius = CONFIG.BONE_MEAL_GRASS_RADIUS;
      const plants = [BLOCK.TALL_GRASS, BLOCK.TALL_GRASS, BLOCK.TALL_GRASS, BLOCK.FLOWER_RED, BLOCK.FLOWER_YELLOW, BLOCK.FLOWER_BLUE];
      for (let attempt = 0; attempt < 12; attempt++) {
        const x = blockHit.x + Math.round((Math.random() * 2 - 1) * radius);
        const z = blockHit.z + Math.round((Math.random() * 2 - 1) * radius);
        for (const y of [blockHit.y, blockHit.y + 1, blockHit.y - 1]) {
          if (world.getBlock(x, y, z) === BLOCK.GRASS && world.getBlock(x, y + 1, z) === BLOCK.AIR) {
            world.setBlock(x, y + 1, z, plants[Math.floor(Math.random() * plants.length)]);
            break;
          }
        }
      }
      isUsed = true;
    }
    if (!isUsed) {
      return;
    }
    consumeSelected();
    swingHand();
    particles.burst(new THREE.Vector3(blockHit.x + 0.5, blockHit.y + 1.1, blockHit.z + 0.5), 0x9dff5a, 10);
  }

  /**
   * 주민과 대화한다. 교환할 재료를 가지고 있으면 바로 바꿔 주고, 없으면 무엇이 필요한지 알려준다.
   */
  function talkToVillager(villager) {
    const professionLabel = PROFESSIONS[villager.profession].label;
    // 주민이 플레이어를 바라본다
    villager.model.rotation.y = Math.atan2(player.position.x - villager.body.position.x, player.position.z - villager.body.position.z);
    if (!isCreative()) {
      openTradeScreen(villager);
      return;
    }
    const greetings = [
      '안녕하세요, 여행자님!', '밤에는 좀비를 조심하세요.', '우리 마을에 잘 오셨어요.', '밀은 괭이로 간 땅에 심으면 잘 자라요.',
      '다이아몬드는 아주 깊은 곳, Y 14 아래에 있대요.', '바다 밑에 보물 상자가 묻혀 있다는 소문이 있어요.', '깊은 동굴의 용암을 조심하세요!',
    ];
    const greeting = greetings[Math.floor(Math.random() * greetings.length)];
    ui.showToast(`${professionLabel}: ${greeting} (거래는 서바이벌에서 할 수 있어요)`, 3500);
  }

  // ----- 주민 거래 화면 -----
  const tradeScreen = new TradeScreen({
    countItem: (itemId) => survivalInventory.countItem(itemId),
    removeItem: (itemId, count) => survivalInventory.removeItem(itemId, count),
    giveItem: (itemId, count) => {
      const leftover = survivalInventory.addStack(createStack(itemId, count));
      if (leftover > 0) {
        throwStack(createStack(itemId, leftover));
      }
    },
    onTraded: () => {
      sounds.craft();
      // 거래할 때마다 플레이어도 경험치 3~6
      const xp = CONFIG.TRADE_PLAYER_XP_MIN + Math.floor(Math.random() * (CONFIG.TRADE_PLAYER_XP_MAX - CONFIG.TRADE_PLAYER_XP_MIN + 1));
      grantXp(xp, player.position.clone());
      recordAdvancementEvent('traded');
      playerSaver.schedule();
    },
    onLevelUp: (levelLabel) => {
      sounds.levelUp();
      ui.showToast(`주민이 ${levelLabel}(으)로 성장했어요! 새 거래가 열렸습니다`, 2500);
    },
  });

  /** 거래 화면을 연다. 보는 동안 세상은 멈춘다 (도전 과제 화면과 같음) */
  function openTradeScreen(villager) {
    state.isTradeOpen = true;
    state.isPlaying = false;
    state.isAwaitingLock = false;
    state.isLeftDown = false;
    state.isRightDown = false;
    keysDown.clear();
    miner.reset();
    ui.showPauseScreen(false);
    tradeScreen.open(villager);
    controls.unlock();
  }

  function closeTradeScreen({ isFromEscape = false } = {}) {
    state.isTradeOpen = false;
    tradeScreen.close();
    resumePlaying({ isFromEscape });
  }

  /**
   * 양동이: 빈 양동이로 물을 조준하면 물을 뜨고, 물 양동이는 조준한 면 바깥에 물을 붓는다.
   * NOTE: 뜬 자리가 바다면 옆의 바닷물이 다시 흘러 들어온다 (무한한 바다).
   */
  function useBucket(item) {
    const ray = getViewRay();
    const reach = isCreative() ? CONFIG.CREATIVE_BLOCK_REACH_BLOCKS : CONFIG.BLOCK_REACH_BLOCKS;
    if (item.id === 'bucket') {
      const liquidHit = world.raycast(ray.origin, ray.direction, reach, { includeLiquids: true });
      if (!liquidHit || world.getBlock(liquidHit.x, liquidHit.y, liquidHit.z) !== BLOCK.WATER) {
        return;
      }
      world.setBlock(liquidHit.x, liquidHit.y, liquidHit.z, BLOCK.AIR);
      sounds.bucketFill();
      swingHand();
      if (!isCreative()) {
        survivalInventory.consumeFromSlot(state.selectedSlot, 1);
        const leftover = survivalInventory.addStack(createStack('water_bucket', 1));
        if (leftover > 0) {
          throwStack(createStack('water_bucket', leftover));
        }
      }
      return;
    }
    const blockHit = world.raycast(ray.origin, ray.direction, reach);
    if (!blockHit) {
      return;
    }
    const targetX = blockHit.x + blockHit.normal[0];
    const targetY = blockHit.y + blockHit.normal[1];
    const targetZ = blockHit.z + blockHit.normal[2];
    const targetId = world.getBlock(targetX, targetY, targetZ);
    // 네더에서는 물이 바로 증발한다 (마인크래프트와 같음)
    if (state.isInNether) {
      sounds.sizzle();
      particles.burst(new THREE.Vector3(targetX + 0.5, targetY + 0.5, targetZ + 0.5), 0xdddddd, 12);
      if (!isCreative()) {
        survivalInventory.setSlot(state.selectedSlot, createStack('bucket', 1));
      }
      return;
    }
    // 용암에 물을 부으면 흑요석이 된다 (마인크래프트와 같음)
    if (targetId === BLOCK.LAVA) {
      world.setBlock(targetX, targetY, targetZ, BLOCK.OBSIDIAN);
      sounds.sizzle();
    } else if ((targetId !== BLOCK.AIR && targetId !== BLOCK.TALL_GRASS) || !world.setBlock(targetX, targetY, targetZ, BLOCK.WATER)) {
      return;
    } else {
      // 부은 물과 맞닿은 용암도 흑요석이 된다
      for (const [offsetX, offsetY, offsetZ] of [[1, 0, 0], [-1, 0, 0], [0, 0, 1], [0, 0, -1], [0, -1, 0]]) {
        if (world.getBlock(targetX + offsetX, targetY + offsetY, targetZ + offsetZ) === BLOCK.LAVA) {
          world.setBlock(targetX + offsetX, targetY + offsetY, targetZ + offsetZ, BLOCK.OBSIDIAN);
          sounds.sizzle();
        }
      }
    }
    sounds.splash();
    swingHand();
    if (!isCreative()) {
      survivalInventory.setSlot(state.selectedSlot, createStack('bucket', 1));
    }
  }

  /**
   * 방향이 있는 건축 블록: 놓을 블록 번호를 정한다.
   *   계단·문: 플레이어가 바라보는 방향 / 사다리: 조준한 벽 면 (위·아랫면에는 못 붙인다)
   * @returns {number|null} 놓을 수 없으면 null
   */
  function resolveShapedBlockId(item, blockHit) {
    const lookDirection = new THREE.Vector3();
    look.getWorldDirection(lookDirection);
    if (item.placeFamily === 'stairs') {
      return getFacingBlockId(item.blockId, getFacingFromDirection(lookDirection));
    }
    if (item.placeFamily === 'ladder') {
      const facing = getFacingFromNormal(blockHit.normal);
      return facing ? getFacingBlockId(item.blockId, facing) : null;
    }
    if (item.placeFamily === 'door') {
      return getDoorBlockId(getFacingFromDirection(lookDirection), false, false);
    }
    return item.blockId;
  }

  /** 칸이 비어 있어 블록을 놓을 수 있는지 (몸이 겹치면 안 되는 블록이면 몸도 확인) */
  function canPlaceAt(x, y, z, blockId) {
    if (!REPLACEABLE_BLOCKS.has(world.getBlock(x, y, z))) {
      return false;
    }
    if (!isBlockSolid(blockId)) {
      return true;
    }
    return !player.isOverlappingCell(x, y, z) && !mobs.isAnyMobOverlappingCell(x, y, z);
  }

  /** 문 열기·닫기: 아래·위 칸을 함께 바꾼다. */
  function toggleDoor(x, y, z) {
    const info = BLOCK_INFO[world.getBlock(x, y, z)];
    const lowerY = info.isUpper ? y - 1 : y;
    const isOpen = !info.isOpen;
    world.setBlock(x, lowerY, z, getDoorBlockId(info.facing, isOpen, false));
    if (BLOCK_INFO[world.getBlock(x, lowerY + 1, z)]?.shape === 'door') {
      world.setBlock(x, lowerY + 1, z, getDoorBlockId(info.facing, isOpen, true));
    }
    swingHand();
    sounds.placeBlock();
  }

  /** 조준한 면의 바깥쪽 칸에 블록을 놓는다. (물·풀이 있는 칸은 덮어 놓을 수 있다) */
  function placeBlock(blockHit, itemBlockId, item = null) {
    const blockId = item?.placeFamily ? resolveShapedBlockId(item, blockHit) : itemBlockId;
    if (blockId === null) {
      return;
    }
    let targetX = blockHit.x + blockHit.normal[0];
    let targetY = blockHit.y + blockHit.normal[1];
    let targetZ = blockHit.z + blockHit.normal[2];
    // 풀을 조준하고 놓으면 풀 자리에 놓는다 (마인크래프트와 같음)
    if (world.getBlock(blockHit.x, blockHit.y, blockHit.z) === BLOCK.TALL_GRASS) {
      [targetX, targetY, targetZ] = [blockHit.x, blockHit.y, blockHit.z];
    }
    // 레드스톤 가루·레버·버튼·압력판은 단단한 블록의 윗면에만 놓는다
    if (BLOCK_INFO[blockId].isAttached && !isBlockOpaque(world.getBlock(targetX, targetY - 1, targetZ))) {
      return;
    }
    // 문은 위 칸도 비어 있어야 한다 (2칸짜리)
    const isDoor = item?.placeFamily === 'door';
    const isOccupied = !canPlaceAt(targetX, targetY, targetZ, blockId) || (isDoor && !canPlaceAt(targetX, targetY + 1, targetZ, blockId));
    if (isOccupied || !world.setBlock(targetX, targetY, targetZ, blockId)) {
      return;
    }
    if (isDoor) {
      world.setBlock(targetX, targetY + 1, targetZ, blockId + 1);
    }
    consumeSelected();
    swingHand();
    sounds.placeBlock();
    if (blockId === BLOCK.WORKBENCH) {
      recordAdvancementEvent('placed_workbench');
    }
    if (blockId === BLOCK.TORCH) {
      recordAdvancementEvent('placed_torch');
    }
  }

  /**
   * 침대: 밤이면 잠들어 아침이 되고, 낮이든 밤이든 다시 태어나는 자리를 침대로 정한다.
   * 근처(8칸)에 적이 있으면 잘 수 없다. (마인크래프트와 같음)
   */
  function useBed(blockHit) {
    // 네더에서 침대를 쓰면 터진다 (마인크래프트와 같음)
    if (state.isInNether) {
      world.setBlock(blockHit.x, blockHit.y, blockHit.z, BLOCK.AIR);
      handleExplosion(new THREE.Vector3(blockHit.x + 0.5, blockHit.y + 0.5, blockHit.z + 0.5), 5);
      ui.showToast('네더에서는 침대가 터져요!', 2000);
      return;
    }
    if (state.isInStarfall) {
      ui.showToast('별무리 군도에서는 잠들 수 없어요', 1800);
      return;
    }
    const bedKey = getBlockKey(blockHit.x, blockHit.y, blockHit.z);
    player.spawnPoint = { x: blockHit.x + 0.5, z: blockHit.z + 0.5, bedKey };
    playerSaver.schedule();
    if (!state.isNight) {
      ui.showToast('다시 태어나는 자리를 정했습니다. 잠은 밤에만 잘 수 있어요.', 2200);
      return;
    }
    const bedCenter = new THREE.Vector3(blockHit.x + 0.5, blockHit.y, blockHit.z + 0.5);
    const isMonsterNear = mobs.zombies.some((mob) => mob.body.position.distanceTo(bedCenter) < CONFIG.BED_MONSTER_CHECK_BLOCKS);
    if (isMonsterNear) {
      ui.showToast('근처에 몬스터가 있어 잘 수 없습니다!', 2000);
      return;
    }
    state.sleepTimer = CONFIG.SLEEP_FADE_SEC;
    player.body.velocity.set(0, 0, 0);
    ui.showToast('잠드는 중...', 1400);
  }

  /** 잠드는 중: 화면이 검게 어두워졌다가 아침이 되면 다시 밝아진다. */
  function updateSleep(dt) {
    if (state.sleepTimer > 0) {
      state.sleepTimer -= dt;
      ui.setSleepFade(1 - Math.max(0, state.sleepTimer) / CONFIG.SLEEP_FADE_SEC);
      if (state.sleepTimer <= 0) {
        state.timeOfDay = CONFIG.WAKE_UP_TIME_OF_DAY;
        weather?.clearForMorning();
        mobs.removeHostiles();
        state.wakeFadeTimer = CONFIG.SLEEP_FADE_SEC;
        recordAdvancementEvent('slept');
        ui.showToast('좋은 아침입니다!', 2000);
      }
      return;
    }
    if (state.wakeFadeTimer > 0) {
      state.wakeFadeTimer -= dt;
      ui.setSleepFade(Math.max(0, state.wakeFadeTimer) / CONFIG.SLEEP_FADE_SEC);
    }
  }

  /**
   * 경험치를 준다. 레벨이 오르면 소리와 알림.
   * @param {number} points
   * @param {THREE.Vector3} [fromPosition] - 경험치가 나온 곳 (초록 반짝이)
   */
  function grantXp(points, fromPosition) {
    if (points <= 0 || isCreative()) {
      return;
    }
    const gained = player.addXp(points);
    sounds.xpOrb();
    if (fromPosition) {
      particles.burst(fromPosition, 0x9dff5a, Math.min(8, 2 + points));
    }
    if (gained > 0) {
      sounds.levelUp();
      ui.showToast(`레벨 업! 경험치 레벨 ${player.xpLevel}`, 1500);
    }
    playerSaver.schedule();
  }

  // ----- 보트 -----

  /** 보트 놓기: 조준한 물(또는 땅) 위에 플레이어가 보는 방향으로 놓는다. */
  function placeBoat() {
    const ray = getViewRay();
    const reach = isCreative() ? CONFIG.CREATIVE_BLOCK_REACH_BLOCKS : CONFIG.BLOCK_REACH_BLOCKS;
    const hit = world.raycast(ray.origin, ray.direction, reach, { includeLiquids: true });
    if (!hit || hit.normal[1] === -1) {
      return;
    }
    const isWater = world.getBlock(hit.x, hit.y, hit.z) === BLOCK.WATER;
    const placeY = isWater ? hit.y + 1 - 0.12 : hit.y + 1;
    const euler = new THREE.Euler().setFromQuaternion(look.quaternion, 'YXZ');
    // 모델의 앞(+z)이 시선 방향(-z 기준 yaw)을 보도록 반 바퀴 돌린다
    boats.place(new THREE.Vector3(hit.x + 0.5, placeY, hit.z + 0.5), euler.y + Math.PI);
    consumeSelected();
    swingHand();
    sounds.placeBlock();
  }

  function mountBoat(boat) {
    player.vehicle = boat;
    player.isFlying = false;
    ui.showToast('W·S: 앞뒤 · A·D: 방향 · Shift: 내리기', 2500);
    recordAdvancementEvent('rode_boat');
  }

  /** 보트에서 내린다: 보트 위로 살짝 올라서게 한다. */
  function dismountBoat() {
    const boat = player.vehicle;
    player.vehicle = null;
    if (boat) {
      player.body.position.copy(boat.body.position);
      player.body.position.y += 0.7;
      player.body.velocity.set(0, 2, 0);
    }
  }

  /** 좌클릭으로 보트를 부순다. 서바이벌이면 보트 아이템이 나온다. @returns {boolean} 부쉈는지 */
  function tryBreakBoat() {
    const ray = getViewRay();
    const boatHit = boats.findHitByRay(ray, CONFIG.ATTACK_REACH_BLOCKS + 1);
    const { blockHit, mobHit } = findTarget();
    const otherDistance = Math.min(blockHit?.distance ?? Infinity, mobHit?.distance ?? Infinity);
    if (!boatHit || boatHit.distance > otherDistance) {
      return false;
    }
    if (player.vehicle === boatHit.boat) {
      dismountBoat();
    }
    const center = boatHit.boat.body.position.clone();
    center.y += 0.4;
    boats.remove(boatHit.boat);
    swingHand();
    sounds.breakBlock();
    particles.burst(center, 0x9a6e3e, 10);
    if (!isCreative()) {
      drops.spawn(createStack('boat', 1), center);
    }
    return true;
  }

  /** 보트를 탄 동안: W·S·A·D 로 젓고, 플레이어를 자리에 앉힌다. */
  function updateBoats(dt) {
    const input = { forward: 0, turn: 0 };
    if (player.vehicle && state.isPlaying) {
      input.forward = Number(keysDown.has('KeyW')) - Number(keysDown.has('KeyS'));
      input.turn = Number(keysDown.has('KeyA')) - Number(keysDown.has('KeyD'));
    }
    if (player.vehicle && !boats.boats.includes(player.vehicle)) {
      player.vehicle = null;
    }
    if (boats.update(dt, player.vehicle, input)) {
      sounds.boatPaddle();
    }
    if (player.vehicle) {
      player.body.position.copy(boats.getSeatPosition(player.vehicle));
    }
  }

  // ----- 낚시 -----

  /** 낚싯대 우클릭: 던지기 / 감기(입질 중이면 낚기) */
  function useFishingRod() {
    swingHand();
    if (!fishing.isCast) {
      const ray = getViewRay();
      fishing.cast(getRodTip(), ray.direction);
      sounds.swing();
      return;
    }
    const caught = fishing.reel();
    sounds.reel();
    if (!caught) {
      return;
    }
    // 낚은 것이 포물선을 그리며 플레이어 품으로 날아온다 (날아오는 시간을 정하고 거꾸로 속도를 구한다)
    const target = player.position.clone();
    target.y += 1;
    const velocity = target.sub(caught.position).divideScalar(FISH_FLIGHT_SEC);
    velocity.y += 0.5 * CONFIG.GRAVITY_PER_SEC2 * FISH_FLIGHT_SEC;
    drops.spawn(createStack(caught.itemId, caught.count), caught.position, velocity, 0);
    grantXp(1 + Math.floor(Math.random() * 6), caught.position);
    recordAdvancementEvent('caught_with_rod');
    if (caught.isTreasure) {
      ui.showToast(`보물을 낚았다! ${getItem(caught.itemId).label}`, 2200);
    }
    if (!isCreative()) {
      damageSelectedTool(1);
    }
  }

  /** 낚싯줄이 시작되는 손끝 위치 */
  function getRodTip() {
    const ray = getViewRay();
    const right = new THREE.Vector3().crossVectors(ray.direction, new THREE.Vector3(0, 1, 0)).normalize();
    return ray.at(0.7, new THREE.Vector3()).addScaledVector(right, 0.3).add(new THREE.Vector3(0, -0.2, 0));
  }

  function updateFishing(dt) {
    // 낚싯대를 내려놓으면 줄을 거둔다
    if (fishing.isCast && getSelectedItem()?.id !== 'fishing_rod') {
      fishing.removeBobber();
    }
    fishing.update(dt, getRodTip(), weather.isRaining());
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
    const targetId = item?.plantsBlock !== undefined ? getTargetBlockId() : BLOCK.AIR;
    const isEating = state.isRightDown && Boolean(item?.food) && player.canEatFood(item.food) && !isPlantingOnFarmland(item, targetId);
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
      if (item.food.isDrink) {
        // 물약·물병을 다 마시면 유리병이 남는다
        if (!isCreative()) {
          survivalInventory.setSlot(state.selectedSlot, createStack('glass_bottle', 1));
        }
        if (item.food.potion) {
          ui.showToast(`${EFFECTS[item.food.potion].label} 효과!`, 1500);
          recordAdvancementEvent('drank_potion');
        }
      }
      if (item.food.isMilk) {
        // 우유를 다 마시면 빈 양동이가 남는다
        survivalInventory.setSlot(state.selectedSlot, createStack('bucket', 1));
        ui.showToast('효과가 모두 사라졌습니다', 1500);
      }
      if (item.food.isGolden) {
        recordAdvancementEvent('ate_golden_apple');
        ui.showToast('재생 · 흡수 효과!', 1500);
      }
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
  function openInventory({ gridSize = INVENTORY_GRID_SIZE, furnaceKey = null, chestKey = null, isEnchanting = false, brewingKey = null } = {}) {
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
      chest: chestKey ? chests.getChest(chestKey) : null,
      brewing: brewingKey ? brewing.getStand(brewingKey) : null,
      enchanting: isEnchanting ? {
        getLevel: () => player.xpLevel,
        spendLevels: (levels) => player.spendLevels(levels),
        getSeed: () => state.enchantSeed,
      } : null,
      getHeldItemId: () => getSelectedStack()?.itemId ?? null,
    });
    controls.unlock();
  }

  /**
   * @param {{isFromEscape?: boolean}} [options] - ESC 로 닫았으면 마우스 잠금은 바로 요청하지 않는다 (resumePlaying 참고)
   */
  function closeInventory({ isFromEscape = false } = {}) {
    inventoryScreen.close();
    state.isInventoryOpen = false;
    resumePlaying({ isFromEscape });
  }

  /**
   * 게임을 바로 이어 한다. (멈춤 화면을 띄우지 않는다)
   * NOTE: 브라우저 보안 규칙상 ESC 키로는 마우스 잠금을 다시 걸 수 없다. E 로 닫으면 바로 잠기고,
   *       ESC 로 닫았으면 게임은 그대로 진행하면서 다음 클릭 한 번에 조용히 잠근다. (그 클릭은 블록을 캐지 않는다)
   */
  function resumePlaying({ isFromEscape = false } = {}) {
    if (state.isGameOver) {
      return;
    }
    state.isPlaying = true;
    state.isAwaitingLock = true;
    state.awaitingLockSince = performance.now();
    state.lastEscapeResumeTime = isFromEscape ? performance.now() : 0;
    ui.showPauseScreen(false);
    // ESC 키 입력 중에 잠금을 걸면 브라우저가 그 ESC 를 "잠금 풀기"로 처리해 곧바로 멈춤 화면이 뜰 수 있다.
    // 그래서 ESC 로 돌아올 때는 잠금을 요청하지 않고, 다음 키 입력(WASD 등)이나 클릭에서 잠근다.
    if (!isFromEscape) {
      requestMouseLock();
    }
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
    throwStack(createStack(stack.itemId, 1, stack.durability, stack.enchantments));
    survivalInventory.consumeFromSlot(state.selectedSlot, 1);
  }

  // ===== 11. 피해·죽음·재시작·나가기 =====

  /**
   * 갑옷 피해 감소 (마인크래프트 Java):
   *   피해 × (1 − min(20, max(방어/5, 방어 − 피해 ÷ (2 + 방어강도/4))) / 25)
   *   방어 강도(toughness)는 다이아몬드 갑옷 부위당 2. 강도가 높을수록 큰 피해도 잘 막는다.
   */
  player.absorbDamage = (damage) => {
    const armorPoints = survivalInventory.getArmorPoints();
    if (armorPoints === 0) {
      return damage * (1 - getProtectionReduction(survivalInventory.armor));
    }
    const toughness = survivalInventory.getArmorToughness();
    const reduction = Math.min(20, Math.max(armorPoints / 5, armorPoints - damage / (2 + toughness / 4))) / 25;
    for (const brokenLabel of survivalInventory.damageArmor(damage)) {
      ui.showToast(`${brokenLabel}이(가) 부서졌습니다`);
      sounds.toolBreak();
    }
    // 보호 마법: 갑옷 감소 뒤에 레벨 합 × 4% 를 더 줄인다
    return damage * (1 - reduction) * (1 - getProtectionReduction(survivalInventory.armor));
  };

  player.onSplash = () => {
    sounds.splash();
    const splashCenter = player.position.clone();
    splashCenter.y += 0.5;
    particles.burst(splashCenter, 0xbfe6ff, 10);
  };

  player.onDamaged = (damage, cause) => {
    if (cause.isLava) {
      sounds.sizzle();
    }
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
    player.vehicle = null;
    fishing.removeBobber();
    state.isPlaying = false;
    state.isLeftDown = false;
    state.isRightDown = false;
    const deathCenter = player.position.clone();
    deathCenter.y += 1;
    const lostStacks = survivalInventory.takeAll();
    drops.scatter(lostStacks, deathCenter);
    // 경험치도 잃는다 (마인크래프트: 일부만 구슬로 떨어진다 → 이 게임은 단순하게 모두 잃는다)
    player.resetXp();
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
    arrows.clear();
    state.shakeTrauma = 0;
    // 침대가 부서졌으면 세계 시작 지점으로 (마인크래프트: "침대가 없거나 막혀 있습니다")
    const bedPoint = player.spawnPoint;
    if (bedPoint) {
      world.update(bedPoint.x, bedPoint.z, true);
      const [bedX, bedY, bedZ] = (bedPoint.bedKey ?? '').split(',').map(Number);
      if (!bedPoint.bedKey || world.getBlock(bedX, bedY, bedZ) !== BLOCK.BED) {
        player.spawnPoint = null;
        ui.showToast('침대가 없어 처음 자리에서 다시 시작합니다', 2500);
      }
    }
    // 다시 태어날 자리 주변 청크를 먼저 준비해야 땅 위에 설 수 있다
    const respawnPoint = player.getRespawnPoint();
    world.update(respawnPoint.x, respawnPoint.z, true);
    player.respawn();
    ui.showGameOver(false);
    initAudio();
    requestMouseLock();
  }

  /** 저장하고 타이틀 화면으로 돌아간다. (입장 표시 없이 새로고침 → 타이틀) */
  function saveAndQuit() {
    worldSaver.flush();
    playerSaver.flush();
    state.isLeaving = true;
    window.location.reload();
  }

  // ----- 명령어 (마인크래프트처럼 "명령어 허용" 세계에서만) -----

  // 명령어 값의 다른 이름들 (숫자·한글·줄임말)
  const MODE_ALIASES = { survival: 'survival', s: 'survival', 0: 'survival', 서바이벌: 'survival', creative: 'creative', c: 'creative', 1: 'creative', 크리에이티브: 'creative' };
  const DIFFICULTY_ALIASES = {
    peaceful: 'peaceful', p: 'peaceful', 0: 'peaceful', 평화로움: 'peaceful',
    easy: 'easy', e: 'easy', 1: 'easy', 쉬움: 'easy',
    normal: 'normal', n: 'normal', 2: 'normal', 보통: 'normal',
    hard: 'hard', h: 'hard', 3: 'hard', 어려움: 'hard',
  };

  function openCommandBar(initialText) {
    state.isCommandOpen = true;
    state.isPlaying = false;
    state.isLeftDown = false;
    state.isRightDown = false;
    keysDown.clear();
    miner.reset();
    controls.unlock();
    ui.showCommandBar(true, initialText);
  }

  function closeCommandBar({ isFromEscape }) {
    state.isCommandOpen = false;
    ui.showCommandBar(false);
    resumePlaying({ isFromEscape });
  }

  /**
   * 명령어를 실행한다. 결과는 알림으로 보여준다.
   *   /gamemode <survival|creative>  ·  /difficulty <peaceful|easy|normal|hard>  ·  /help
   */
  function runCommand(text) {
    const [name, argument] = text.trim().replace(/^\//, '').split(/\s+/);
    if (!name) {
      return;
    }
    const command = name.toLowerCase();
    if (command === 'help') {
      ui.showToast('/gamemode survival|creative · /difficulty peaceful|easy|normal|hard', 4000);
      return;
    }
    if (command !== 'gamemode' && command !== 'difficulty') {
      ui.showToast(`알 수 없는 명령어입니다: /${name}  (/help 로 목록 보기)`, 3000);
      return;
    }
    if (!allowsCommands()) {
      ui.showToast('이 세계는 명령어가 허용되지 않았습니다. (타이틀 → 세계 선택 → 세계 설정에서 켤 수 있어요)', 3500);
      return;
    }
    const value = (command === 'gamemode' ? MODE_ALIASES : DIFFICULTY_ALIASES)[argument?.toLowerCase()];
    if (!value) {
      ui.showToast(command === 'gamemode' ? '사용법: /gamemode survival 또는 /gamemode creative' : '사용법: /difficulty peaceful|easy|normal|hard', 3000);
      return;
    }
    if (command === 'gamemode') {
      applyMode(value);
      ui.showToast(`게임 모드를 ${value === 'creative' ? '크리에이티브' : '서바이벌'}(으)로 바꿨습니다`, 2500);
    } else {
      applyDifficulty(value);
      ui.showToast(`난이도를 ${DIFFICULTY[value].label}(으)로 바꿨습니다`, 2500);
    }
    playerSaver.flush();
  }

  // ----- 설정 -----

  /** 설정 값을 게임에 바로 적용한다. */
  function applySettings(currentSettings) {
    CONFIG.RENDER_DISTANCE_CHUNKS = currentSettings.renderDistance;
    chunkViewDistance = currentSettings.renderDistance * CONFIG.CHUNK_SIZE_BLOCKS;
    camera.far = chunkViewDistance * 1.5;
    camera.fov = currentSettings.fov;
    camera.updateProjectionMatrix();
    controls.pointerSpeed = currentSettings.sensitivity;
    setEffectsVolume(currentSettings.volume / 100);
    music.setVolume(currentSettings.music / 100);
    minimap.setVisible(currentSettings.showMinimap);
    weather.isEnabled = currentSettings.isWeatherOn;
  }
  const settingsScreen = new SettingsScreen(settings, applySettings);

  function openSettingsScreen() {
    state.isSettingsOpen = true;
    ui.showPauseScreen(false);
    settingsScreen.show(true);
  }

  function closeSettingsScreen() {
    state.isSettingsOpen = false;
    settingsScreen.show(false);
    ui.showPauseScreen(true);
  }

  // ===== 12. 입력 연결 =====

  // 명령어 입력창: Enter 실행, ESC 닫기
  ui.commandInput.addEventListener('keydown', (event) => {
    event.stopPropagation();
    if (event.key === 'Enter') {
      const text = ui.commandInput.value;
      closeCommandBar({ isFromEscape: false });
      runCommand(text);
    } else if (event.key === 'Escape') {
      closeCommandBar({ isFromEscape: true });
    }
  });
  // NOTE: 마우스 잠금은 사용자 클릭 안에서만 요청할 수 있다
  ui.resumeButton.addEventListener('click', () => {
    initAudio();
    resumePlaying();
  });
  ui.quitButton.addEventListener('click', saveAndQuit);
  ui.advancementButton.addEventListener('click', () => openAdvancementScreen({ fromPause: true }));
  ui.settingsButton.addEventListener('click', openSettingsScreen);
  settingsScreen.closeButton.addEventListener('click', closeSettingsScreen);
  ui.advancementCloseButton.addEventListener('click', () => {
    initAudio();
    closeAdvancementScreen();
  });
  ui.restartButton.addEventListener('click', restartGame);
  document.getElementById('trade-close').addEventListener('click', () => {
    initAudio();
    closeTradeScreen();
  });

  controls.addEventListener('lock', () => {
    state.isPlaying = !state.isGameOver;
    state.isInventoryOpen = false;
    state.isAwaitingLock = false;
    ui.showPauseScreen(false);
  });

  controls.addEventListener('unlock', () => {
    state.isLeftDown = false;
    state.isRightDown = false;
    state.lastUnlockTime = performance.now();
    keysDown.clear();
    // ESC 로 돌아온 직후 브라우저가 잠금을 다시 풀었으면 멈추지 않고 다음 입력에서 다시 잠근다
    const isRightAfterEscapeResume = performance.now() - state.lastEscapeResumeTime < 1000;
    if (state.isPlaying && isRightAfterEscapeResume && !state.isGameOver) {
      state.isAwaitingLock = true;
      state.awaitingLockSince = performance.now();
      return;
    }
    state.isPlaying = false;
    state.isAwaitingLock = false;
    if (!state.isGameOver && !state.isInventoryOpen && !state.isAdvancementOpen && !state.isCommandOpen && !state.isTradeOpen) {
      ui.showPauseScreen(true);
      playerSaver.flush();
    }
  });

  // 잠그기에 실패해도(ESC 로 닫았을 때·브라우저 제한) 게임은 멈추지 않는다. 다음 클릭에서 다시 잡는다
  document.addEventListener('pointerlockerror', () => {
    if (!state.isGameOver && !state.isInventoryOpen && state.isPlaying) {
      state.isAwaitingLock = true;
    }
  });

  /** 마우스 시점이 아직 안 잡혔을 때만 작은 안내를 보여준다. (E 로 닫아 바로 잠기면 깜빡이지 않게 잠깐 기다린다) */
  function updateResumeHint() {
    const isWaiting = state.isAwaitingLock && !controls.isLocked && performance.now() - state.awaitingLockSince > 400;
    resumePrompt.classList.toggle('is-hidden', !isWaiting);
  }

  /** F3: 좌표·바라보는 방향·FPS (0.25초마다 갱신) */
  function updateInfoPanel(dt) {
    state.infoFrameCount = (state.infoFrameCount ?? 0) + 1;
    state.infoTimer = (state.infoTimer ?? 0) + dt;
    if (!state.isInfoVisible || state.infoTimer < 0.25) {
      return;
    }
    const fps = Math.round(state.infoFrameCount / state.infoTimer);
    state.infoTimer = 0;
    state.infoFrameCount = 0;
    const { x, y, z } = player.position;
    const forward = new THREE.Vector3();
    look.getWorldDirection(forward);
    const facing = Math.abs(forward.x) > Math.abs(forward.z)
      ? (forward.x > 0 ? '동쪽 (+X)' : '서쪽 (-X)')
      : (forward.z > 0 ? '남쪽 (+Z)' : '북쪽 (-Z)');
    const target = findTarget().blockHit;
    const targetName = target ? BLOCK_INFO[world.getBlock(target.x, target.y, target.z)]?.label ?? '?' : '-';
    infoPanel.textContent = [
      `Voxel World  ${fps} fps`,
      `XYZ: ${x.toFixed(1)} / ${y.toFixed(1)} / ${z.toFixed(1)}`,
      `블록: ${Math.floor(x)} ${Math.floor(y)} ${Math.floor(z)}  ·  청크: ${Math.floor(x / CONFIG.CHUNK_SIZE_BLOCKS)} ${Math.floor(z / CONFIG.CHUNK_SIZE_BLOCKS)}`,
      `방향: ${facing}`,
      `바라보는 블록: ${targetName}${target ? ` (${target.x} ${target.y} ${target.z})` : ''}`,
      `바이옴: ${BIOME[world.getBiome(Math.floor(x), Math.floor(z))].label}  ·  날씨: ${weather.isRaining() ? (weather.precipitation === 'snow' ? '눈' : '비') : '맑음'}`,
      `밝기: 하늘 ${world.getLightAt(Math.floor(x), Math.floor(y + 1), Math.floor(z))[0]} · 블록 ${world.getLightAt(Math.floor(x), Math.floor(y + 1), Math.floor(z))[1]}  ·  경험치 레벨 ${player.xpLevel}`,
      `상태: ${player.vehicle ? '보트 ' : ''}${player.isSneaking ? '웅크림 ' : ''}${player.isSprinting ? '달리기 ' : ''}${player.isFlying ? '비행 ' : ''}${player.liquid ? '물속 ' : ''}`.trim(),
    ].join('\n');
  }

  /** F5 / V: 1인칭 → 3인칭(뒤) → 3인칭(앞) */
  function cycleCameraMode() {
    state.cameraMode = (state.cameraMode + 1) % 3;
    const labels = ['1인칭', '3인칭 (뒤)', '3인칭 (앞)'];
    ui.showToast(`시점: ${labels[state.cameraMode]}`, 1200);
  }

  document.addEventListener('keydown', (event) => {
    // F5 는 브라우저 새로고침이라 게임 중에는 막고 시점 변경으로 쓴다
    // F1·F3 도 브라우저 기본 동작(도움말·찾기)을 막는다
    if ((event.code === 'F5' || event.code === 'F1' || event.code === 'F3') && state.isPlaying) {
      event.preventDefault();
    }
    if (state.isGameOver && event.code === 'Enter') {
      restartGame();
      return;
    }
    if (state.isInventoryOpen) {
      if (event.code === 'KeyE' || event.code === 'Escape') {
        closeInventory({ isFromEscape: event.code === 'Escape' });
      } else {
        // 마우스를 올린 칸에서 1~9: 단축바와 바꾸기, Q: 버리기 (inventory-screen.js)
        inventoryScreen.handleKey(event.code, event.ctrlKey);
      }
      return;
    }
    // 명령어 입력 중에는 입력창이 키를 받는다 (입력창 밖을 눌러 초점을 잃었으면 ESC 로 닫는다)
    if (state.isCommandOpen) {
      if (event.code === 'Escape') {
        closeCommandBar({ isFromEscape: true });
      }
      return;
    }
    if (state.isSettingsOpen) {
      if (event.code === 'Escape') {
        closeSettingsScreen();
      }
      return;
    }
    if (state.isTradeOpen) {
      if (event.code === 'KeyE' || event.code === 'Escape') {
        closeTradeScreen({ isFromEscape: event.code === 'Escape' });
      }
      return;
    }
    if (state.isAdvancementOpen) {
      if (event.code === 'KeyL' || event.code === 'Escape') {
        closeAdvancementScreen({ isFromEscape: event.code === 'Escape' });
      }
      return;
    }
    // 일시정지 중 ESC: 바로 게임으로 돌아간다 (방금 ESC 로 멈춘 그 키 입력은 무시)
    const isPauseVisible = !ui.pauseScreen.classList.contains('is-hidden');
    const isFreshUnlock = performance.now() - state.lastUnlockTime < 300;
    if (event.code === 'Escape' && isPauseVisible && !state.isGameOver && !isFreshUnlock) {
      initAudio();
      resumePlaying({ isFromEscape: true });
      return;
    }
    if (!state.isPlaying) {
      return;
    }
    // 시점을 아직 못 잡았으면 ESC 가 아닌 아무 키(WASD 등)로도 잠근다. (키 입력은 그대로 게임에도 쓰인다)
    if (state.isAwaitingLock && !controls.isLocked && event.code !== 'Escape') {
      initAudio();
      requestMouseLock();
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
    } else if ((event.code === 'ControlLeft' || event.code === 'ControlRight') && !event.repeat) {
      player.requestSprint();
    } else if (event.code === 'KeyW' && !event.repeat) {
      // W 를 빠르게 두 번 누르면 달리기 (마인크래프트와 같음)
      const now = performance.now();
      if (now - state.lastForwardPressTime < CONFIG.DOUBLE_TAP_SEC * 1000) {
        player.requestSprint();
        state.lastForwardPressTime = 0;
      } else {
        state.lastForwardPressTime = now;
      }
    } else if (event.code === 'F1') {
      event.preventDefault();
      state.isHudHidden = !state.isHudHidden;
      document.body.classList.toggle('is-hud-hidden', state.isHudHidden);
    } else if (event.code === 'F3') {
      event.preventDefault();
      state.isInfoVisible = !state.isInfoVisible;
      infoPanel.classList.toggle('is-hidden', !state.isInfoVisible);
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
    } else if (event.code === 'KeyL' && !event.repeat) {
      openAdvancementScreen();
    } else if ((event.code === 'KeyT' || event.code === 'Slash') && !event.repeat) {
      // T: 빈 입력창, /: "/" 가 들어간 입력창 (마인크래프트와 같음)
      event.preventDefault();
      openCommandBar(event.code === 'Slash' ? '/' : '');
    } else if (event.code === 'KeyH' && !event.repeat && tutorial.isActive) {
      tutorial.dismiss();
      ui.showToast('안내를 껐습니다', 1200);
    } else if (event.code === 'KeyM' && !event.repeat) {
      settingsScreen.setValue('showMinimap', !settings.showMinimap);
      ui.showToast(settings.showMinimap ? '미니맵 켜짐' : '미니맵 꺼짐', 1000);
    } else if ((event.code === 'ShiftLeft' || event.code === 'ShiftRight') && player.vehicle) {
      dismountBoat();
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
    // 마우스 시점을 아직 못 잡았으면 이 클릭은 잠그는 데만 쓴다 (블록을 캐거나 놓지 않는다)
    if (state.isPlaying && state.isAwaitingLock && !controls.isLocked) {
      initAudio();
      requestMouseLock();
      return;
    }
    if (!state.isPlaying) {
      return;
    }
    if (event.button === 0) {
      if (tryBreakBoat()) {
        return;
      }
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
    } else if (event.button === 1) {
      event.preventDefault();
      pickTargetBlock();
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

  window.addEventListener('beforeunload', (event) => {
    worldSaver.flush();
    playerSaver.flush();
    // 게임 중 Ctrl+W(달리기 키와 겹침)로 탭이 닫히지 않게 한 번 묻는다
    if (state.isPlaying && controls.isLocked && !state.isLeaving) {
      event.preventDefault();
      event.returnValue = '';
    }
  });

  // ===== 13. 매 프레임 갱신 =====

  /** 플레이어 머리 위치가 하늘빛이 거의 없는 곳(동굴 속)인지 */
  function isPlayerUnderground() {
    const headY = Math.floor(player.position.y + 1);
    const [skyLight] = world.getLightAt(Math.floor(player.position.x), headY, Math.floor(player.position.z));
    return skyLight <= UNDERGROUND_MAX_SKY_LIGHT;
  }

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
    // 비: 하늘이 잿빛으로, 햇빛이 약하게
    const rain = weather.getStrength();
    if (rain > 0) {
      scene.background.lerp(RAIN_SKY_COLOR.clone().multiplyScalar(0.3 + 0.7 * daylight), rain * 0.7);
      scene.fog.color.copy(scene.background);
      sunLight.intensity *= 1 - 0.55 * rain;
      skyLight.intensity *= 1 - 0.3 * rain;
    }
    if (state.isInNether) {
      scene.background.copy(NETHER_FOG_COLOR);
      scene.fog.color.copy(NETHER_FOG_COLOR);
      sunLight.color.setHex(0xffa080);
      sunLight.intensity = 0.35;
      skyLight.intensity = 0.55;
    }
    // 가장 어두운 밝기: 야간 투시면 어디서나 환하게, 네더는 조금 밝게
    blockLightUniforms.minDarkness.value = player.hasEffect('night_vision') ? 1
      : state.isInNether ? CONFIG.NETHER_AMBIENT_DARKNESS : CONFIG.MIN_DARKNESS;
    if (state.isInStarfall) {
      scene.background.copy(STARFALL_SKY_COLOR);
      scene.fog.color.copy(STARFALL_SKY_COLOR);
      sunLight.color.setHex(0xd8c8ff);
      sunLight.intensity = 0.65;
      skyLight.intensity = 0.6;
    }
    updateUnderwaterView(daylight);
  }

  /** 빗소리: 비가 올수록 크게, 동굴 속이면 작게, 눈은 거의 소리가 없다 */
  function updateRainSound() {
    const isSnow = weather.precipitation === 'snow';
    const shelter = isPlayerUnderground() ? 0.15 : 1;
    setRainVolume(weather.getStrength() * shelter * (isSnow ? 0.1 : 1));
  }

  /** 튜토리얼: 걸은 거리와 가방·사건으로 단계를 확인한다. */
  function updateTutorial(dt) {
    const position = player.position;
    state.tutorialMoved = (state.tutorialMoved ?? 0) + (state.lastTutorialPosition ? position.distanceTo(state.lastTutorialPosition) : 0);
    state.lastTutorialPosition = position.clone();
    tutorial.update(dt, {
      movedDistance: state.tutorialMoved,
      hasItem: (itemId) => survivalInventory.countItem(itemId) > 0,
      events: advancements.events,
    }, !isCreative() && state.isPlaying && !state.isHudHidden);
  }

  /** 미니맵: 마을(노란 점)과 침대(빨간 점)를 표시한다. */
  function updateMinimap() {
    if (!settings.showMinimap || state.isHudHidden) {
      return;
    }
    const euler = new THREE.Euler().setFromQuaternion(look.quaternion, 'YXZ');
    const markers = world.villagePlanner
      .getVillagesNear(player.position.x, player.position.z, CONFIG.MINIMAP_RADIUS_BLOCKS * 1.5)
      .map((village) => ({ x: village.centerX, z: village.centerZ, color: VILLAGE_MARKER_COLOR }));
    if (player.spawnPoint) {
      markers.push({ x: player.spawnPoint.x, z: player.spawnPoint.z, color: BED_MARKER_COLOR });
    }
    minimap.update(player.position, euler.y, markers);
  }



  /** 눈(카메라)이 물속이면 푸른 안개로 가까운 곳만 보이게 하고, 화면에 푸른 막을 씌운다. */
  function updateUnderwaterView(daylight) {
    const isEyeInWater = getBlockLiquid(world.getBlock(Math.floor(camera.position.x), Math.floor(camera.position.y), Math.floor(camera.position.z))) === 'water';
    if (isEyeInWater) {
      scene.fog.color.copy(UNDERWATER_FOG_COLOR).multiplyScalar(0.35 + 0.65 * daylight);
      scene.background.copy(scene.fog.color);
      scene.fog.near = UNDERWATER_FOG_NEAR_BLOCKS;
      scene.fog.far = UNDERWATER_FOG_FAR_BLOCKS;
    } else if (state.isInNether) {
      // 네더: 짙은 안개로 멀리가 흐리다
      scene.fog.near = 6;
      scene.fog.far = chunkViewDistance * 0.6;
    } else {
      scene.fog.near = chunkViewDistance * 0.45;
      scene.fog.far = chunkViewDistance * 0.95;
    }
    ui.setUnderwater(isEyeInWater ? 1 : 0);
  }

  /** 물속에서 숨을 내쉬는 거품, 깊은 바다 과제 */
  function updateUnderwaterEffects(dt) {
    if (!player.isHeadInWater) {
      state.wasHeadInWater = false;
      return;
    }
    state.wasHeadInWater = true;
    state.bubbleTimer -= dt;
    if (state.bubbleTimer <= 0) {
      state.bubbleTimer = 1.5 + Math.random() * 2;
      const mouth = getViewRay().at(0.5, new THREE.Vector3());
      particles.burst(mouth, 0xdff4ff, 3);
      sounds.bubble();
    }
    if (player.position.y < DEEP_DIVE_MAX_Y && !isCreative()) {
      recordAdvancementEvent('deep_dive');
    }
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
    heldItem.setVisible(!isThirdPerson && !state.isHudHidden);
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
    playerModel.update(dt, { speed: player.getWalkSpeed(), headPitch: euler.x, isUsing, isSneaking: player.isSneaking });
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
    heldItem.update(dt, {
      isUsing, isEating, walkCycle: player.walkCycle, walkAmount: player.walkAmount ?? 0, isActive,
      isBlocking: state.isBlocking, drawProgress: state.bowDrawRatio ?? 0,
    });
    if (isActive) {
      updatePlayerModel(dt, isUsing);
    }
    // 별무리 군도는 늘 별이 보이는 보랏빛 하늘
    sky.group.visible = !state.isInNether;
    if (state.isInStarfall) {
      sky.update(camera.position, -Math.PI / 2, 0);
    } else {
      sky.update(camera.position, state.sunAngle, state.daylight);
    }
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
      absorption: player.absorption,
    });
    const airRatio = player.air / CONFIG.MAX_AIR_SEC;
    ui.setAir(airRatio, !isCreative() && (player.isHeadInWater || airRatio < 1));
    ui.setGoal(advancements.getNextGoal(), advancements.getMainProgress(), !isCreative() && !state.isGameOver);
    ui.setAttackCharge(state.isPlaying ? getAttackCharge() : 1);
    ui.setXp(player.xpLevel, player.getXpProgress(), !isCreative() && !state.isGameOver);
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
      mobs.update(dt, player, {
        difficulty: DIFFICULTY[state.difficultyId],
        isNight: state.isNight,
        isDaylight: state.isDaylight,
        isRaining: weather?.isRaining() ?? false,
        heldItemId: getSelectedStack()?.itemId ?? null,
        isPlayerUnderground: isPlayerUnderground(),
        isInStarfall: state.isInStarfall,
        isInNether: state.isInNether,
        isNearFortress: state.isInNether && world.nether.isNearFortress(player.position.x, player.position.z, 40),
      });
      updateStarfall(dt);
      updateNether(dt);
      updateEffectHud(dt);
      // 품절된 주민 거래는 시간이 지나면 다시 채워진다
      for (const mob of mobs.mobs) {
        if (mob.type.isVillager) {
          updateRestock(mob, dt);
        }
      }
      // 압력판은 플레이어와 몹이 밟는다
      redstone.update(dt, [player.position, ...mobs.mobs.map((mob) => mob.body.position)]);
      updateSky(dt);
      world.updateCrops(dt);
      world.updateWaterFlow(dt);
      updateUnderwaterEffects(dt);
      updateSleep(dt);
      updateBoats(dt);
      updateFishing(dt);
      weather.update(dt, camera.position);
      updateRainSound();
      music.update(dt, state.isNight || state.isInStarfall || state.isInNether || isPlayerUnderground() ? 'night' : 'day');
      furnaces.update(dt);
      brewing.update(dt);
      updateFurnaceEffects(dt);
      state.attackTimer += dt;
      updateMining(dt);
      isEating = updateEating(dt);
      const bowDraw = updateBow(dt);
      const isBlocking = updateShield();
      state.bowDrawRatio = bowDraw;
      // 활을 당기거나 방패를 들면 천천히 걷는다 (마인크래프트: 아이템 사용 중 속도 20%)
      player.isUsingItem = bowDraw > 0 || isBlocking;
      if (!isEating && bowDraw === 0 && !isBlocking) {
        updateUsing(dt);
      }
      arrows.update(dt, player, mobs);
      updateTutorial(dt);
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
    updateResumeHint();
    updateInfoPanel(dt);
    updateMinimap();
    renderer.render(scene, camera);
  }

  // ===== 14. 시작 =====
  applySettings(settings);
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
  checkAdvancements();
  ui.showPauseScreen(true);
  gameLoop();

  // ===== 15. 디버그 (주소 끝에 ?debug 를 붙였을 때만) =====
  // 자동 테스트에서 마우스 잠금 없이 게임 상태를 확인·조작할 수 있게 연다
  if (isDebugMode) {
    window.voxelDebug = {
      THREE, world, player, mobs, drops, particles, furnaces, brewing, blockLightUniforms, state, camera, look, keysDown, worldMeta, controls,
      survivalInventory, creativeInventory, inventoryScreen, heldItem, playerModel,
      findTarget, performAttack, breakBlock, useSelectedItem, updateSky, selectSlot, cycleCameraMode, talkToVillager,
      openInventory, closeInventory, applyMode, applyDifficulty, getAttackCharge, saveAndQuit,
      chests, grantXp, useBed, arrows, handleExplosion, releaseBow, boats, fishing, weather, minimap, music, settings,
      runCommand, openCommandBar, closeCommandBar, tutorial, toggleDoor, placeBlock, redstone, tradeScreen, openTradeScreen, closeTradeScreen,
      mountBoat, dismountBoat, placeBoat, useFishingRod, openSettingsScreen, closeSettingsScreen, isPlayerUnderground,
      advancements, checkAdvancements, useBucket, openAdvancementScreen, closeAdvancementScreen, BLOCK, createStack,
      startWithoutPointerLock() {
        state.isPlaying = true;
        ui.showPauseScreen(false);
      },
    };
  }
}
