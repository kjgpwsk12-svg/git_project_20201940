/**
 * title-screen.js
 * 역할: 타이틀 화면. 뒤에서 세계 풍경이 천천히 돌고, 싱글플레이 → 세계 선택 → 새 세계 만들기 → 입장.
 * 사용처: main.js
 * 의존: three, config.js, world.js, textures.js, storage.js, world-store.js, ui.js
 *
 * 세계에 들어갈 때는 "이 세계로 입장" 표시를 남기고 페이지를 새로고침한다.
 * 새로고침하면 타이틀 화면의 풍경을 깨끗이 정리하고 게임만 새로 시작할 수 있다.
 */
import * as THREE from 'three';
import { CONFIG, DIFFICULTY } from './config.js';
import { World } from './world.js';
import { createAtlasTexture } from './textures.js';
import { loadChangedBlocks } from './storage.js';
import { getWorldStorageKeys, parseSeed, requestLaunch } from './world-store.js';
import { getRequiredElement } from './ui.js';

const PANORAMA_HEIGHT_ABOVE_GROUND = 12;
const PANORAMA_TURN_SPEED_PER_SEC = 0.05;
const PANORAMA_RENDER_DISTANCE_CHUNKS = 4;

/**
 * 타이틀 화면을 시작한다.
 * @param {import('./world-store.js').WorldStore} worldStore
 */
export function runTitleScreen(worldStore) {
  document.body.classList.add('is-title');
  const menu = new TitleMenu(worldStore);
  menu.showScreen('title-screen');
  // 마지막으로 플레이한 세계(없으면 기본 시드)를 배경으로 보여준다
  const backgroundWorld = worldStore.list()[0];
  startPanorama(backgroundWorld);
}

// ===== 1. 배경 풍경 =====

function startPanorama(worldMeta) {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x8fd0f0);
  const viewDistance = PANORAMA_RENDER_DISTANCE_CHUNKS * CONFIG.CHUNK_SIZE_BLOCKS;
  scene.fog = new THREE.Fog(0x8fd0f0, viewDistance * 0.4, viewDistance * 0.95);
  scene.add(new THREE.HemisphereLight(0xdff2ff, 0x6b5a45, 0.9));
  const sunLight = new THREE.DirectionalLight(0xfff4e0, 1);
  sunLight.position.set(60, 120, 30);
  scene.add(sunLight);

  const camera = new THREE.PerspectiveCamera(70, window.innerWidth / window.innerHeight, 0.1, viewDistance * 1.5);
  const renderer = new THREE.WebGLRenderer({ antialias: true });
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  document.body.prepend(renderer.domElement);

  const material = new THREE.MeshLambertMaterial({ map: createAtlasTexture(), vertexColors: true, alphaTest: 0.5 });
  const changedBlocks = worldMeta ? loadChangedBlocks(getWorldStorageKeys(worldMeta.id).blocks) : new Map();
  const world = new World(scene, material, changedBlocks, worldMeta?.seed ?? CONFIG.DEFAULT_WORLD_SEED);
  world.update(0.5, 0.5, true);
  const groundHeight = world.getSurfaceHeight(0.5, 0.5) ?? CONFIG.TERRAIN_BASE_HEIGHT_BLOCKS;
  camera.position.set(0.5, groundHeight + PANORAMA_HEIGHT_ABOVE_GROUND, 0.5);

  window.addEventListener('resize', () => {
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(window.innerWidth, window.innerHeight);
  });

  const clock = new THREE.Clock();
  let yaw = 0;
  function renderPanorama() {
    requestAnimationFrame(renderPanorama);
    yaw += clock.getDelta() * PANORAMA_TURN_SPEED_PER_SEC;
    camera.rotation.set(-0.18, yaw, 0, 'YXZ');
    renderer.render(scene, camera);
  }
  renderPanorama();
}

// ===== 2. 메뉴 =====

const MENU_SCREEN_IDS = ['title-screen', 'world-select-screen', 'create-world-screen'];

class TitleMenu {
  constructor(worldStore) {
    this.worldStore = worldStore;
    this.selectedWorldId = null;
    this.newWorldMode = 'survival';
    this.newWorldDifficulty = 'normal';

    this.worldList = getRequiredElement('world-list');
    this.playWorldButton = getRequiredElement('play-world-button');
    this.deleteWorldButton = getRequiredElement('delete-world-button');
    this.worldNameInput = getRequiredElement('world-name-input');
    this.worldSeedInput = getRequiredElement('world-seed-input');
    this.createModeChoices = getRequiredElement('create-mode-choices');
    this.createDifficultyChoices = getRequiredElement('create-difficulty-choices');
    this.howToPanel = getRequiredElement('howto-panel');

    getRequiredElement('singleplayer-button').addEventListener('click', () => this.openWorldSelect());
    getRequiredElement('howto-button').addEventListener('click', () => this.howToPanel.classList.toggle('is-hidden'));
    getRequiredElement('world-select-back').addEventListener('click', () => this.showScreen('title-screen'));
    getRequiredElement('create-world-button').addEventListener('click', () => this.openCreateWorld());
    getRequiredElement('create-world-cancel').addEventListener('click', () => this.openWorldSelect());
    getRequiredElement('create-world-confirm').addEventListener('click', () => this.createWorld());
    this.playWorldButton.addEventListener('click', () => this.launchWorld(this.selectedWorldId));
    this.deleteWorldButton.addEventListener('click', () => this.deleteSelectedWorld());
    this.createModeChoices.addEventListener('click', (event) => {
      if (event.target.dataset.mode) {
        this.newWorldMode = event.target.dataset.mode;
        this.renderCreateChoices();
      }
    });
    this.createDifficultyChoices.addEventListener('click', (event) => {
      if (event.target.dataset.difficulty) {
        this.newWorldDifficulty = event.target.dataset.difficulty;
        this.renderCreateChoices();
      }
    });
    this.worldNameInput.addEventListener('keydown', (event) => {
      if (event.key === 'Enter') {
        this.createWorld();
      }
    });
    // ESC: 한 단계 뒤로
    document.addEventListener('keydown', (event) => {
      if (event.key !== 'Escape') {
        return;
      }
      if (this.currentScreenId === 'create-world-screen') {
        this.openWorldSelect();
      } else if (this.currentScreenId === 'world-select-screen') {
        this.showScreen('title-screen');
      }
    });
  }

  showScreen(screenId) {
    this.currentScreenId = screenId;
    for (const id of MENU_SCREEN_IDS) {
      getRequiredElement(id).classList.toggle('is-hidden', id !== screenId);
    }
  }

  openWorldSelect() {
    this.showScreen('world-select-screen');
    this.renderWorldList();
  }

  renderWorldList() {
    const worlds = this.worldStore.list();
    if (!worlds.some((world) => world.id === this.selectedWorldId)) {
      this.selectedWorldId = worlds[0]?.id ?? null;
    }
    if (worlds.length === 0) {
      const empty = document.createElement('p');
      empty.className = 'world-list-empty';
      empty.textContent = '아직 세계가 없습니다. "새 세계 만들기"로 시작하세요.';
      this.worldList.replaceChildren(empty);
    } else {
      this.worldList.replaceChildren(...worlds.map((world) => this.createWorldEntry(world)));
    }
    this.playWorldButton.disabled = !this.selectedWorldId;
    this.deleteWorldButton.disabled = !this.selectedWorldId;
  }

  createWorldEntry(world) {
    const entry = document.createElement('button');
    entry.type = 'button';
    entry.className = `world-entry${world.id === this.selectedWorldId ? ' is-selected' : ''}`;
    const name = document.createElement('strong');
    name.textContent = world.name;
    const detail = document.createElement('span');
    const modeLabel = world.mode === 'creative' ? '크리에이티브' : '서바이벌';
    const playedAt = world.lastPlayedAt ? new Date(world.lastPlayedAt).toLocaleString('ko-KR') : '아직 플레이하지 않음';
    detail.textContent = `${modeLabel} · ${DIFFICULTY[world.difficulty].label} · 시드 ${world.seed} · ${playedAt}`;
    entry.append(name, detail);
    entry.addEventListener('click', () => {
      this.selectedWorldId = world.id;
      this.renderWorldList();
    });
    // 두 번 누르면 바로 입장
    entry.addEventListener('dblclick', () => this.launchWorld(world.id));
    return entry;
  }

  openCreateWorld() {
    this.showScreen('create-world-screen');
    this.worldNameInput.value = `새로운 세계 ${this.worldStore.worlds.length + 1}`;
    this.worldSeedInput.value = '';
    this.newWorldMode = 'survival';
    this.newWorldDifficulty = 'normal';
    this.renderCreateChoices();
    this.worldNameInput.focus();
    this.worldNameInput.select();
  }

  renderCreateChoices() {
    for (const button of this.createModeChoices.querySelectorAll('button')) {
      button.classList.toggle('is-selected', button.dataset.mode === this.newWorldMode);
    }
    for (const button of this.createDifficultyChoices.querySelectorAll('button')) {
      button.classList.toggle('is-selected', button.dataset.difficulty === this.newWorldDifficulty);
    }
  }

  createWorld() {
    const world = this.worldStore.createWorld({
      name: this.worldNameInput.value.trim(),
      seed: parseSeed(this.worldSeedInput.value),
      mode: this.newWorldMode,
      difficulty: this.newWorldDifficulty,
    });
    this.launchWorld(world.id);
  }

  deleteSelectedWorld() {
    const world = this.worldStore.getWorld(this.selectedWorldId);
    if (world && window.confirm(`"${world.name}" 세계를 삭제할까요? 되돌릴 수 없습니다.`)) {
      this.worldStore.deleteWorld(world.id);
      this.selectedWorldId = null;
      this.renderWorldList();
    }
  }

  /** 세계에 들어간다: 표시를 남기고 새로고침하면 main.js 가 게임을 시작한다. */
  launchWorld(worldId) {
    if (!worldId) {
      return;
    }
    getRequiredElement('loading-screen').classList.remove('is-hidden');
    this.worldStore.updateWorld(worldId, { lastPlayedAt: Date.now() });
    requestLaunch(worldId);
    window.location.reload();
  }
}
