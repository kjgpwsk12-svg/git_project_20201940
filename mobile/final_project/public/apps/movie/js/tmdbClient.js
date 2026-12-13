// TMDB(The Movie Database)에서 포스터·배경 이미지·한국어 줄거리·스틸컷·예고편을 가져오는 파일.
// KOBIS 는 사진과 줄거리를 주지 않으므로, KOBIS 영화 제목·개봉연도로 TMDB 를 검색해 정보를 덧붙인다.
// 브라우저는 토큰을 모른다. 우리 서버(server.js)의 /api/tmdb-... 주소만 호출한다.
// TMDB 를 쓰지 못해도(토큰 없음·검색 실패) 사이트는 지금처럼 색상 포스터로 동작한다.

// 이미지 주소 앞부분과 크기 (크기를 바꾸려면 여기만 수정)
const TMDB_IMAGE_BASE = "https://image.tmdb.org/t/p/";
const TMDB_IMAGE_SIZES = { poster: "w500", backdrop: "w1280", still: "w780" };
// 상세 화면에 보여줄 스틸컷 최대 개수
const TMDB_MAX_STILLS = 8;

// 같은 영화를 여러 번 검색하지 않도록 결과(Promise)를 기억해 둔다
const tmdbMemory = { matches: new Map(), details: new Map() };

// 서버의 /api/<endpoint> 를 호출하는 함수. 실패하면 오류를 던진다 (부르는 쪽에서 조용히 무시)
async function callTmdbApi(endpoint, params = {}) {
  const response = await fetch(`api/${endpoint}?${new URLSearchParams(params)}`);   // 상대 주소: /apps/movie/api/...
  if (!response.ok) throw Object.assign(new Error("TMDB 데이터를 가져오지 못했습니다."), { status: response.status });
  return response.json();
}

// TMDB 이미지 경로("/abc.jpg")를 전체 주소로 바꾸는 함수 (경로가 없으면 빈 문자열)
function tmdbImageUrl(path, size) {
  return path ? `${TMDB_IMAGE_BASE}${size}${path}` : "";
}

// 제목 비교용으로 띄어쓰기·기호를 없애고 소문자로 바꾸는 함수 ("미션 임파서블: 7" → "미션임파서블7")
function normalizeTitleForMatch(title) {
  return String(title || "").toLowerCase().replace(/[\s\p{P}\p{S}]/gu, "");
}

// 재개봉·특별판 표시를 떼어 낸 제목을 만드는 함수 ("듄: 파트 2 특별판" → "듄: 파트 2", "임영웅ㅣ아임 히어로" → "임영웅 아임 히어로")
// 떼어 낼 말을 추가하려면 아래 목록에 한 단어 추가
const TITLE_EDITION_WORDS = ["특별판", "재개봉", "리마스터링", "리마스터", "확장판", "감독판", "무삭제판", "디렉터스컷", "IMAX", "4DX", "4K", "3D"];
function cleanEditionTitle(title) {
  let cleaned = String(title || "").replace(/[ㅣ|]/g, " ");
  cleaned = cleaned.replace(/\s*[\[(][^\])]*[\])]\s*$/, "");                 // 끝의 (재개봉) [IMAX] 같은 괄호
  let changed = true;
  while (changed) {                                                              // 끝에 붙은 판 표시를 반복해서 제거
    changed = false;
    for (const word of TITLE_EDITION_WORDS) {
      if (cleaned.trim().endsWith(word)) { cleaned = cleaned.trim().slice(0, -word.length); changed = true; }
    }
  }
  return cleaned.replace(/\s+/g, " ").trim();
}

// TMDB 검색 결과 중 KOBIS 영화와 가장 잘 맞는 것을 고르는 함수 (점수가 가장 높은 것, 없으면 null)
//  제목이 같으면 +10, 원제(영문)가 같으면 +8, 개봉연도가 같으면 +5 / 1년 차이 +2, 포스터가 있으면 +1
function pickTmdbResult(results, target) {
  const title = normalizeTitleForMatch(target.title);
  const cleanTitle = normalizeTitleForMatch(cleanEditionTitle(target.title));
  const titleEn = normalizeTitleForMatch(target.titleEn);
  let best = null;
  let bestScore = -1;
  results.forEach((result, index) => {
    let score = 0;
    const resultTitle = normalizeTitleForMatch(result.title);
    if (resultTitle === title) score += 10;
    else if (cleanTitle && resultTitle === cleanTitle) score += 9;              // 특별판·재개봉 표시만 다른 경우
    if (titleEn && normalizeTitleForMatch(result.original_title) === titleEn) score += 8;
    const year = Number(String(result.release_date || "").slice(0, 4));
    if (target.year && year) {
      const gap = Math.abs(year - Number(target.year));
      if (gap === 0) score += 5; else if (gap === 1) score += 2;
    }
    if (result.poster_path) score += 1;
    score -= index * 0.01;                     // 점수가 같으면 TMDB 가 먼저 보여준(인기 있는) 결과
    if (score > bestScore) { best = result; bestScore = score; }
  });
  // 제목도 연도도 맞지 않는 결과는 다른 영화일 가능성이 높으므로 쓰지 않는다
  return bestScore >= 5 ? best : null;
}

// TMDB 검색 결과 한 줄을 화면용 요약으로 바꾸는 함수
function summarizeTmdbResult(result) {
  return {
    tmdbId: result.id,
    posterUrl: tmdbImageUrl(result.poster_path, TMDB_IMAGE_SIZES.poster),
    backdropUrl: tmdbImageUrl(result.backdrop_path, TMDB_IMAGE_SIZES.backdrop),
    overview: result.overview || "",
    voteAverage: Number(result.vote_average) || 0,
    voteCount: Number(result.vote_count) || 0
  };
}

// 제목(+영문 제목, 연도)으로 TMDB 영화를 찾는 함수. 결과: 요약 객체 또는 null
// 순서: 한글 제목+연도 → 한글 제목만 → 판 표시를 뗀 제목 → 영문 제목 (재개봉작처럼 연도가 다른 경우 대비)
function findTmdbMovie(target) {
  const key = `${target.title}|${target.year || ""}`;
  if (!tmdbMemory.matches.has(key)) {
    tmdbMemory.matches.set(key, (async () => {
      const attempts = [];
      if (target.year) attempts.push({ query: target.title, primary_release_year: String(target.year) });
      attempts.push({ query: target.title });
      const cleaned = cleanEditionTitle(target.title);
      if (cleaned && cleaned !== target.title) attempts.push({ query: cleaned });
      if (target.titleEn) attempts.push({ query: target.titleEn });
      for (const params of attempts) {
        const data = await callTmdbApi("tmdb-search", params);
        const picked = pickTmdbResult(data.results || [], target);
        if (picked) return summarizeTmdbResult(picked);
      }
      return null;
    })().catch(() => {
      tmdbMemory.matches.delete(key);         // 실패(서버 꺼짐 등)는 기억하지 않아 다음에 다시 시도
      return null;
    }));
  }
  return tmdbMemory.matches.get(key);
}

// 개봉일("2026-09-30") 또는 제작연도에서 연도 숫자를 꺼내는 함수
function pickYear(dateText, fallbackYear) {
  const year = String(dateText || "").slice(0, 4);
  return /^\d{4}$/.test(year) ? year : (fallbackYear || "");
}

// 박스오피스·개봉예정·검색 목록의 항목들에 포스터/배경 주소를 채우는 함수 (원본 객체를 직접 수정)
// 한 편이 실패해도 나머지는 계속 진행하고, 전체가 실패해도 오류를 던지지 않는다
async function attachTmdbImages(items) {
  await Promise.all(items.map(async (item) => {
    const match = await findTmdbMovie({ title: item.title, titleEn: item.titleEn, year: pickYear(item.openDate, item.year) });
    if (!match) return;
    item.tmdbId = match.tmdbId;
    if (!item.posterUrl) item.posterUrl = match.posterUrl;
    item.backdropUrl = match.backdropUrl;
  }));
  return items;
}

// 예고편 목록에서 가장 알맞은 YouTube 예고편 하나를 고르는 함수 (한국어 예고편 우선)
function pickTrailer(videos) {
  const youtube = (videos || []).filter((video) => video.site === "YouTube" && video.key);
  const rank = (video) => (video.iso_639_1 === "ko" ? 0 : 2) + (video.type === "Trailer" ? 0 : 1) + (video.official ? 0 : 0.5);
  const trailer = youtube.sort((a, b) => rank(a) - rank(b))[0];
  return trailer ? { name: trailer.name, url: `https://www.youtube.com/watch?v=${encodeURIComponent(trailer.key)}` } : null;
}

// TMDB 영화 번호로 상세 정보(한국어 줄거리·스틸컷·예고편)를 가져오는 함수. 결과: 객체 또는 null
function getTmdbDetails(tmdbId) {
  if (!tmdbMemory.details.has(tmdbId)) {
    tmdbMemory.details.set(tmdbId, callTmdbApi("tmdb-movie", { id: String(tmdbId) }).then((data) => {
      // 스틸컷: 글자 없는 배경 이미지 우선, 그다음 한국어 이미지
      const backdrops = ((data.images && data.images.backdrops) || [])
        .slice()
        .sort((a, b) => (a.iso_639_1 ? 1 : 0) - (b.iso_639_1 ? 1 : 0) || (b.vote_average || 0) - (a.vote_average || 0));
      return {
        tmdbId: data.id,
        overview: data.overview || "",
        tagline: data.tagline || "",
        posterUrl: tmdbImageUrl(data.poster_path, TMDB_IMAGE_SIZES.poster),
        backdropUrl: tmdbImageUrl(data.backdrop_path, TMDB_IMAGE_SIZES.backdrop),
        voteAverage: Number(data.vote_average) || 0,
        voteCount: Number(data.vote_count) || 0,
        stills: backdrops.slice(0, TMDB_MAX_STILLS).map((image) => tmdbImageUrl(image.file_path, TMDB_IMAGE_SIZES.still)),
        trailer: pickTrailer(data.videos && data.videos.results),
        pageUrl: `https://www.themoviedb.org/movie/${data.id}?language=ko-KR`
      };
    }).catch(() => {
      tmdbMemory.details.delete(tmdbId);
      return null;
    }));
  }
  return tmdbMemory.details.get(tmdbId);
}

// 상세 화면용 영화 객체에 TMDB 정보를 합치는 함수 (원본 객체를 직접 수정)
//  - 운영자가 등록한 포스터·줄거리가 있으면 그것을 우선한다
//  - TMDB 평점은 "TMDB" 출처로 평점 목록에 추가된다 (투표 수가 설정값 이상일 때만)
async function enrichMovieWithTmdb(movie, fallbackYear) {
  let tmdbId = movie.boxOffice && movie.boxOffice.tmdbId;
  if (!tmdbId) {
    const match = await findTmdbMovie({ title: movie.title, titleEn: movie.originalTitle, year: pickYear(movie.releaseDate, fallbackYear) });
    tmdbId = match && match.tmdbId;
  }
  if (!tmdbId) return movie;
  const details = await getTmdbDetails(tmdbId);
  if (!details) return movie;

  movie.tmdbId = details.tmdbId;
  if (!movie.posterUrl) movie.posterUrl = details.posterUrl;
  movie.backdropUrl = details.backdropUrl;
  movie.tagline = details.tagline;
  movie.stills = details.stills;
  if (!movie.synopsis && details.overview) {
    movie.synopsis = details.overview;
    movie.synopsisSource = "TMDB";
  }
  const source = MOVIE_CONFIG.tmdbRatingSource;
  if (details.voteCount >= MOVIE_CONFIG.tmdbMinVotes && !movie.ratings.some((rating) => rating.source === source)) {
    movie.ratings = [...movie.ratings, { source, score: Math.round(details.voteAverage * 10) / 10, count: details.voteCount }];
  }

  // 관련 사이트: 예고편 검색 링크를 실제 예고편으로 바꾸고, TMDB 작품 페이지를 추가한다
  const checkedAt = toDateText(new Date());
  const links = movie.links.slice();
  if (details.trailer) {
    const trailerLink = { type: "예고편", label: `예고편 보기: ${details.trailer.name}`, source: "YouTube", url: details.trailer.url, checkedAt };
    const searchIndex = links.findIndex((link) => link.type === "예고편" && link.url.includes("youtube.com/results"));
    if (searchIndex >= 0) links[searchIndex] = trailerLink;
    else if (!links.some((link) => link.type === "예고편")) links.push(trailerLink);
  }
  if (!links.some((link) => link.url.includes("themoviedb.org"))) {
    links.push({ type: "공식 정보", label: "TMDB 작품 정보", source: "TMDB", url: details.pageUrl, checkedAt });
  }
  movie.links = links;
  return movie;
}
