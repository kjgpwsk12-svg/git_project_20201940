/**
 * tutorial.js
 * 역할: 처음 하는 사람을 위한 단계별 안내. 화면 위쪽 말풍선에 "지금 할 일"과 조작 키를 보여주고,
 *       해내면 "잘했어요!" 후 다음 단계로 넘어간다. H 로 끌 수 있다.
 * 사용처: game.js
 * 의존: ui.js
 *
 * 저장: 플레이어 저장의 tutorialStep (끝까지 했거나 끄면 -1). 예전 저장에는 없으므로 이미 진행한 세계는 끈 상태로 본다.
 */
import { getRequiredElement } from './ui.js';

const DONE_STEP = -1;
const PRAISE_SEC = 1.6;      // "잘했어요!" 를 보여주는 시간
const LAST_TIP_SEC = 10;     // 마지막 안내(조건 없음)를 보여주는 시간

/**
 * 단계 목록. check(context) 가 true 가 되면 다음 단계로.
 * context = { movedDistance, hasItem(itemId), events: Set }
 */
const STEPS = [
  { title: '둘러보기', text: '마우스로 주변을 둘러보고 W·A·S·D 로 걸어 보세요. Space 는 점프!', check: (context) => context.movedDistance > 4 },
  { title: '나무 캐기', text: '나무 줄기를 바라보고 좌클릭을 꾹 누르고 있으면 통나무를 얻어요.', check: (context) => context.hasItem('wood') },
  { title: '판자 만들기', text: 'E 로 가방을 열고, 통나무를 제작 칸에 놓아 판자를 만드세요. (왼쪽 레시피 북을 눌러도 돼요)', check: (context) => context.hasItem('planks') },
  { title: '작업대', text: '판자 4개로 작업대를 만들고, 손에 들고 우클릭해서 땅에 놓으세요.', check: (context) => context.events.has('placed_workbench') },
  { title: '첫 도구', text: '작업대를 우클릭하면 3×3 제작! 판자 3 + 막대기 2 로 나무 곡괭이를 만드세요.', check: (context) => context.hasItem('wooden_pickaxe') },
  { title: '준비 완료!', text: '밤에는 몬스터가 나와요. 횃불·침대를 준비하세요. 오른쪽 위 "다음 목표"와 L(도전 과제)을 참고하세요.', check: null },
];

export class Tutorial {
  /**
   * @param {number|undefined} savedStep - 저장된 단계 (없으면 처음부터)
   * @param {boolean} isNewWorld - 처음 들어온 세계인지 (예전 세계는 안내를 띄우지 않는다)
   */
  constructor(savedStep, isNewWorld) {
    this.panel = getRequiredElement('tutorial-panel');
    this.titleElement = getRequiredElement('tutorial-title');
    this.textElement = getRequiredElement('tutorial-text');
    this.stepElement = getRequiredElement('tutorial-step');
    const isValidStep = Number.isInteger(savedStep) && savedStep >= DONE_STEP && savedStep < STEPS.length;
    this.step = isValidStep ? savedStep : isNewWorld ? 0 : DONE_STEP;
    this.praiseTimer = 0;
    this.lastTipTimer = LAST_TIP_SEC;
    this.onStepChange = null;
    this.render();
  }

  get isActive() {
    return this.step !== DONE_STEP;
  }

  /** H: 안내 끄기 */
  dismiss() {
    this.setStep(DONE_STEP);
  }

  setStep(step) {
    this.step = step;
    this.render();
    this.onStepChange?.();
  }

  /**
   * 매 프레임: 지금 단계를 해냈는지 확인한다.
   * @param {number} dt
   * @param {{movedDistance: number, hasItem: Function, events: Set}} context
   * @param {boolean} isVisible - 서바이벌·게임 중일 때만 보인다
   */
  update(dt, context, isVisible) {
    this.panel.classList.toggle('is-hidden', !this.isActive || !isVisible);
    if (!this.isActive || !isVisible) {
      return;
    }
    if (this.praiseTimer > 0) {
      this.praiseTimer -= dt;
      if (this.praiseTimer <= 0) {
        this.setStep(this.step + 1 < STEPS.length ? this.step + 1 : DONE_STEP);
      }
      return;
    }
    const current = STEPS[this.step];
    if (!current.check) {
      // 마지막 안내는 잠시 보여주고 끝낸다
      this.lastTipTimer -= dt;
      if (this.lastTipTimer <= 0) {
        this.setStep(DONE_STEP);
      }
      return;
    }
    if (current.check(context)) {
      this.praiseTimer = PRAISE_SEC;
      this.panel.classList.add('is-done');
      this.textElement.textContent = '잘했어요! 👍';
    }
  }

  render() {
    this.panel.classList.remove('is-done');
    if (!this.isActive) {
      return;
    }
    const current = STEPS[this.step];
    this.titleElement.textContent = current.title;
    this.textElement.textContent = current.text;
    this.stepElement.textContent = `안내 ${this.step + 1} / ${STEPS.length} · H: 안내 끄기`;
  }

  toJSON() {
    return this.step;
  }
}
