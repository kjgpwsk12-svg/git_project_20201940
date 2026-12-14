/**
 * main.js
 * 역할: 시작점. 입장할 세계가 정해져 있으면 게임을, 아니면 타이틀 화면을 연다.
 * 사용처: index.html 에서 <script type="module" src="main.js"> 로 불러온다.
 * 의존: src/world-store.js, src/title-screen.js, src/game.js
 *
 * 흐름: 타이틀 → 싱글플레이 → 세계 선택/새 세계 만들기 → (새로고침) → 게임
 *       게임 → 일시정지 → 저장 후 타이틀로 → (새로고침) → 타이틀
 */
import { WorldStore, takeLaunchRequest } from './src/world-store.js';
import { runTitleScreen } from './src/title-screen.js';
import { runGame } from './src/game.js';

const worldStore = new WorldStore();
const launchWorldId = takeLaunchRequest();
const worldMeta = launchWorldId ? worldStore.getWorld(launchWorldId) : null;

if (worldMeta) {
  // 세계를 만드는 동안 화면이 멈추므로, "불러오는 중"이 먼저 그려지도록 한 박자 쉰다
  document.getElementById('loading-screen').classList.remove('is-hidden');
  setTimeout(() => {
    runGame(worldMeta, worldStore);
    document.getElementById('loading-screen').classList.add('is-hidden');
  }, 30);
} else {
  runTitleScreen(worldStore);
}
