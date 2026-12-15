/**
 * advancements.js
 * 역할: 도전 과제(진행 목표). 나무 캐기부터 다이아몬드 갑옷까지 "다음에 무엇을 하면 되는지"를 알려 주고,
 *       달성하면 알림을 띄운다. 바다·탐험 과제는 순서와 상관없이 언제든 달성할 수 있다.
 * 사용처: game.js
 * 의존: 없음 (조건 검사에 필요한 값은 game.js 가 넘겨준다)
 *
 * 저장: 플레이어 저장(voxelWorld:world:<id>:player:v2)의 advancements 필드에 달성한 id 목록을 넣는다.
 *       예전 저장에는 이 필드가 없으므로 빈 목록으로 시작한다. (형식을 바꾸지 않고 필드만 더했다)
 */

/**
 * 과제 목록. isMainPath 가 true 인 과제는 순서대로 "다음 목표"에 표시된다. icon: 도전 과제 화면에 그릴 아이템
 * check(context): context = { hasItem(itemId), countItem(itemId), wearsFullArmor(materialId), events: Set }
 */
export const ADVANCEMENTS = [
  { id: 'get_wood', icon: 'wood', label: '나무 캐기', hint: '나무를 맨손으로 캐서 통나무를 얻으세요', isMainPath: true, check: (context) => context.hasItem('wood') },
  { id: 'craft_workbench', icon: 'workbench', label: '작업대 만들기', hint: 'E 가방에서 판자 4개로 작업대를 만드세요', isMainPath: true, check: (context) => context.hasItem('workbench') || context.events.has('placed_workbench') },
  { id: 'wooden_pickaxe', icon: 'wooden_pickaxe', label: '나무 곡괭이', hint: '작업대(우클릭)에서 판자 3 + 막대기 2', isMainPath: true, check: (context) => context.hasItem('wooden_pickaxe') },
  { id: 'stone_pickaxe', icon: 'stone_pickaxe', label: '석기 시대', hint: '돌을 캐서 조약돌로 돌 곡괭이를 만드세요', isMainPath: true, check: (context) => context.hasItem('stone_pickaxe') },
  { id: 'smelt_iron', icon: 'iron_ingot', label: '철 제련', hint: '화로에 철광석과 석탄을 넣어 철괴를 만드세요', isMainPath: true, check: (context) => context.hasItem('iron_ingot') },
  { id: 'iron_pickaxe', icon: 'iron_pickaxe', label: '철 곡괭이', hint: '철괴 3개로 철 곡괭이를 만드세요 (다이아몬드를 캘 수 있다)', isMainPath: true, check: (context) => context.hasItem('iron_pickaxe') },
  { id: 'find_diamond', icon: 'diamond', label: '다이아몬드!', hint: 'Y 14 아래 깊은 곳·동굴에서 다이아몬드 광석을 철 곡괭이로 캐세요', isMainPath: true, check: (context) => context.hasItem('diamond') },
  { id: 'diamond_pickaxe', icon: 'diamond_pickaxe', label: '다이아몬드 곡괭이', hint: '다이아몬드 3개 + 막대기 2개', isMainPath: true, check: (context) => context.hasItem('diamond_pickaxe') },
  { id: 'diamond_armor', icon: 'diamond_chestplate', label: '다이아몬드로 무장', hint: '다이아몬드 갑옷 4부위를 모두 입으세요 (다이아몬드 24개)', isMainPath: true, check: (context) => context.wearsFullArmor('diamond') },
  // ----- 탐험 (순서 없음) -----
  { id: 'catch_fish', icon: 'raw_fish', label: '물고기 잡기', hint: '바다의 물고기를 잡아 보세요', check: (context) => context.hasItem('raw_fish') || context.hasItem('cooked_fish') },
  { id: 'squid_ink', icon: 'ink_sac', label: '먹물 주머니', hint: '오징어를 잡으면 먹물이 나온다 (어부와 교환)', check: (context) => context.hasItem('ink_sac') },
  { id: 'open_treasure', icon: 'gold_block', label: '보물 사냥꾼', hint: '바다 밑이나 동굴의 보물 상자를 여세요', check: (context) => context.events.has('opened_treasure') },
  { id: 'deep_dive', icon: 'water_bucket', label: '깊은 바다', hint: 'Y 3 아래 바닷속까지 잠수하세요', check: (context) => context.events.has('deep_dive') },
  { id: 'golden_apple', icon: 'golden_apple', label: '황금빛 간식', hint: '금괴 8개 + 사과로 황금 사과를 만들어 먹으세요', check: (context) => context.events.has('ate_golden_apple') },
  // ----- 생활 업데이트 -----
  { id: 'light_torch', icon: 'torch', label: '어둠을 밝혀라', hint: '석탄(숯) + 막대기로 횃불을 만들어 놓으세요', check: (context) => context.events.has('placed_torch') },
  { id: 'sweet_dreams', icon: 'bed', label: '꿀잠', hint: '양털 3 + 판자 3 으로 침대를 만들어 밤에 자세요', check: (context) => context.events.has('slept') },
  { id: 'enchanter', icon: 'enchanting_table', label: '마법사', hint: '마법 부여대에서 도구에 마법을 부여하세요 (경험치 레벨 필요)', check: (context) => context.events.has('enchanted') },
  { id: 'sharpshooter', icon: 'bow', label: '명사수', hint: '막대기 + 실로 활을 만들어 화살을 쏘세요', check: (context) => context.events.has('shot_arrow') },
  { id: 'shield_up', icon: 'shield', label: '철벽 방어', hint: '방패를 들고 우클릭으로 공격을 막으세요', check: (context) => context.events.has('blocked_with_shield') },
  { id: 'new_life', icon: 'wheat', label: '새 생명', hint: '동물 두 마리에게 좋아하는 먹이를 주세요 (양-밀, 닭-씨앗, 멧돼지-산딸기)', check: (context) => context.events.has('bred_animals') },
  { id: 'trader', icon: 'emerald', label: '거래 성사', hint: '마을 주민을 우클릭해서 거래해 보세요 (에메랄드는 깊은 곳에서 캐요)', check: (context) => context.events.has('traded') },
  { id: 'nether', icon: 'netherrack', label: '뜨거운 곳으로', hint: '흑요석 틀에 부싯돌과 부시로 불을 붙여 지옥문으로 들어가세요', check: (context) => context.events.has('entered_nether') },
  { id: 'brewer', icon: 'potion_swiftness', label: '물약 장인', hint: '양조대에서 물약을 끓이세요 (물병 + 지옥 사마귀부터)', check: (context) => context.events.has('brewed_potion') },
  { id: 'star_armor', icon: 'star_chestplate', label: '별철 기사', hint: '별무리 군도의 운석으로 별철 갑옷 네 부위를 만들어 입으세요', check: (context) => context.wearsFullArmor('star') },
  { id: 'starfall', icon: 'star_gate', label: '별 너머로', hint: '흑요석 8 + 다이아몬드 1 로 별빛 관문을 만들어 우클릭하세요', check: (context) => context.events.has('entered_starfall') },
  { id: 'star_conqueror', icon: 'star_core', label: '별의 정복자', hint: '별무리 군도의 수정 골렘을 쓰러뜨리세요', check: (context) => context.events.has('defeated_boss') },
  { id: 'rainbow', icon: 'red_dye', label: '알록달록', hint: '꽃으로 염료를 만들어 양에게 우클릭하세요', check: (context) => context.events.has('dyed_sheep') },
  { id: 'sailor', icon: 'boat', label: '뱃사람', hint: '판자 5개로 보트를 만들어 물 위에서 타세요', check: (context) => context.events.has('rode_boat') },
  { id: 'angler', icon: 'fishing_rod', label: '낚시꾼', hint: '낚싯대를 던지고, 찌가 쑥 잠기면 다시 우클릭하세요', check: (context) => context.events.has('caught_with_rod') },
];

export class AdvancementTracker {
  /**
   * @param {string[]} [savedIds] - 저장된 달성 목록
   */
  constructor(savedIds = []) {
    const validIds = new Set(ADVANCEMENTS.map((advancement) => advancement.id));
    this.completedIds = new Set(Array.isArray(savedIds) ? savedIds.filter((id) => validIds.has(id)) : []);
    this.events = new Set();
    // 새로 달성했을 때 부를 함수 (알림·소리·저장)
    this.onComplete = null;
  }

  /** 한 번 일어나면 기억해 둘 사건 (보물 상자 열기 등) */
  recordEvent(eventName) {
    this.events.add(eventName);
  }

  /**
   * 모든 과제를 검사해서 새로 달성한 것을 알린다.
   * @param {object} context - ADVANCEMENTS 의 check 에 넘길 값
   */
  update(context) {
    const fullContext = { ...context, events: this.events };
    for (const advancement of ADVANCEMENTS) {
      if (!this.completedIds.has(advancement.id) && advancement.check(fullContext)) {
        this.completedIds.add(advancement.id);
        this.onComplete?.(advancement);
      }
    }
  }

  /** 순서대로 진행하는 과제 중 아직 못 한 첫 과제 (다 했으면 null) */
  getNextGoal() {
    return ADVANCEMENTS.find((advancement) => advancement.isMainPath && !this.completedIds.has(advancement.id)) ?? null;
  }

  /** 순서 과제 진행도: { done, total } */
  getMainProgress() {
    const mainPath = ADVANCEMENTS.filter((advancement) => advancement.isMainPath);
    return { done: mainPath.filter((advancement) => this.completedIds.has(advancement.id)).length, total: mainPath.length };
  }

  isCompleted(id) {
    return this.completedIds.has(id);
  }

  toJSON() {
    return [...this.completedIds];
  }
}
