// 음식 종류 자동 분류
// 대분류(main) + 세부(sub). 같은 세부 종류가 2곳 이상이면 세부 이름으로 묶어서 보여 줌 (예: 스시집 2곳 → "스시")
const FOOD = (() => {
  const MAINS = {
    korean: { label: '한식', icon: '🍚' },
    japanese: { label: '일식', icon: '🍣' },
    chinese: { label: '중식', icon: '🥟' },
    western: { label: '양식', icon: '🍝' },
    asian: { label: '아시안', icon: '🍜' },
    coffee: { label: '커피·카페', icon: '☕' },
    dessert: { label: '디저트·베이커리', icon: '🍰' },
    fastfood: { label: '패스트푸드·분식', icon: '🍔' },
    bar: { label: '술집·바', icon: '🍺' },
    etc: { label: '기타', icon: '🍴' }
  };
  // [세부이름, 대분류, 키워드(이름/OSM cuisine/Google type)]
  const SUBS = [
    ['스시', 'japanese', ['sushi', '스시', '초밥', 'すし', '寿司', '鮨', 'sushi_restaurant']],
    ['라멘', 'japanese', ['ramen', '라멘', '라면집', 'ラーメン', 'ramen_restaurant']],
    ['우동·소바', 'japanese', ['udon', 'soba', '우동', '소바', 'うどん', 'そば']],
    ['돈카츠', 'japanese', ['tonkatsu', '돈카츠', '돈까스', 'とんかつ', 'katsu']],
    ['야키니쿠', 'japanese', ['yakiniku', '야키니쿠', '焼肉']],
    ['이자카야', 'bar', ['izakaya', '이자카야', '居酒屋']],
    ['규동·덮밥', 'japanese', ['donburi', 'gyudon', '규동', '덮밥', '丼']],
    ['오코노미야키', 'japanese', ['okonomiyaki', '오코노미야키', 'お好み焼', 'takoyaki', '타코야키']],
    ['야키토리', 'japanese', ['yakitori', '야키토리', '焼き鳥']],
    ['고기구이', 'korean', ['bbq', 'korean_barbecue', '삼겹', '갈비', '고깃집', '고기', '한우', '목살', 'barbecue', 'barbecue_restaurant']],
    ['국밥·탕', 'korean', ['국밥', '해장국', '곰탕', '설렁탕', '감자탕', '갈비탕', '순대국']],
    ['냉면·국수', 'korean', ['냉면', '칼국수', '국수', '막국수']],
    ['해산물', 'korean', ['seafood', '해산물', '횟집', '조개', '대게', '킹크랩', 'seafood_restaurant', 'fish']],
    ['훠궈·마라', 'chinese', ['hotpot', 'hot_pot', '훠궈', '마라', '火锅', '麻辣']],
    ['딤섬', 'chinese', ['dimsum', 'dim_sum', '딤섬', '点心', '小籠包', '샤오롱바오']],
    ['짜장·짬뽕', 'chinese', ['짜장', '짬뽕', '탕수육', '중화요리', '반점']],
    ['피자', 'western', ['pizza', '피자', 'pizza_restaurant']],
    ['파스타', 'western', ['pasta', 'italian', '파스타', '이탈리안', 'italian_restaurant', 'trattoria']],
    ['스테이크', 'western', ['steak', 'steak_house', '스테이크', 'steakhouse']],
    ['브런치', 'western', ['brunch', '브런치', 'breakfast', 'brunch_restaurant', 'breakfast_restaurant']],
    ['버거', 'fastfood', ['burger', '버거', 'hamburger', 'hamburger_restaurant']],
    ['쌀국수', 'asian', ['pho', '쌀국수', 'vietnamese', 'vietnamese_restaurant', '베트남']],
    ['태국음식', 'asian', ['thai', '팟타이', '태국', 'thai_restaurant', '똠얌']],
    ['카레', 'asian', ['curry', 'indian', '카레', '커리', 'indian_restaurant', 'カレー']],
    ['커피', 'coffee', ['coffee', 'coffee_shop', '커피', '로스터', 'roastery', 'espresso', 'コーヒー', '珈琲', 'starbucks', '스타벅스']],
    ['카페', 'coffee', ['cafe', '카페', 'カフェ', 'tea', '찻집', 'tea_house']],
    ['베이커리', 'dessert', ['bakery', '베이커리', '빵', 'パン', 'boulangerie', 'bakery_shop']],
    ['케이크·디저트', 'dessert', ['dessert', 'cake', '케이크', '디저트', 'pastry', 'dessert_shop', 'dessert_restaurant', 'confectionery', 'patisserie', '마카롱', '와플', '팬케이크']],
    ['아이스크림', 'dessert', ['ice_cream', '아이스크림', 'gelato', '젤라또', 'ice_cream_shop']],
    ['분식', 'fastfood', ['분식', '떡볶이', '김밥', '라볶이']],
    ['치킨', 'fastfood', ['chicken', '치킨', 'fried_chicken']],
    ['맥주·펍', 'bar', ['pub', 'beer', '맥주', '펍', 'brewery', 'bar']],
  ];
  const MAIN_KEYS = [
    ['japanese', ['japanese', '일식', '和食', 'japanese_restaurant']],
    ['korean', ['korean', '한식', 'korean_restaurant', '식당', '밥집']],
    ['chinese', ['chinese', '중식', '중국', 'chinese_restaurant', '中華']],
    ['western', ['western', 'french', 'american', 'spanish', 'mexican', 'mediterranean', 'french_restaurant', 'american_restaurant', 'spanish_restaurant', 'mexican_restaurant', 'greek', 'bistro', '양식', '레스토랑']],
    ['asian', ['asian', 'asian_restaurant', 'indonesian', 'malaysian', 'filipino', 'taiwanese']],
    ['coffee', ['cafe', 'coffee']],
    ['dessert', ['dessert', 'bakery', 'sweets']],
    ['fastfood', ['fast_food', 'fast_food_restaurant', 'snack', 'sandwich', 'sandwich_shop']],
    ['bar', ['bar', 'pub', 'wine_bar', 'night_club']],
  ];
  const norm = s => String(s || '').toLowerCase();

  // name: 가게 이름, tags: cuisine/type 문자열 배열
  function classify(name, tags = []) {
    const hay = [norm(name), ...tags.map(norm)];
    const has = k => hay.some(h => h === k || h.includes(k.toLowerCase()));
    // 구글 장소 종류에 나라별 음식이 있으면 그걸 대분류로 우선 (예: 게 요리 + japanese_restaurant → 일식·해산물)
    const T = tags.map(t => String(t).toLowerCase());
    const TYPE_MAIN = [['japanese', ['japanese_restaurant', 'sushi_restaurant', 'ramen_restaurant', 'japanese']], ['chinese', ['chinese_restaurant', 'chinese']], ['korean', ['korean_restaurant', 'korean']],
      ['western', ['italian_restaurant', 'french_restaurant', 'american_restaurant', 'steak_house', 'pizza_restaurant', 'spanish_restaurant', 'greek_restaurant', 'mediterranean_restaurant', 'italian', 'french', 'pizza']],
      ['asian', ['thai_restaurant', 'vietnamese_restaurant', 'indian_restaurant', 'indonesian_restaurant', 'thai', 'vietnamese', 'indian']]];
    const tm = (TYPE_MAIN.find(([, ks]) => ks.some(k => T.includes(k))) || [])[0];
    for (const [sub, main, keys] of SUBS) if (keys.some(has)) return { main: tm && ['korean', 'western', 'asian', 'japanese', 'chinese'].includes(main) && tm !== main ? tm : main, sub };
    for (const [main, keys] of MAIN_KEYS) if (keys.some(has)) return { main, sub: '' };
    return { main: 'etc', sub: '' };
  }

  // 음식점 목록을 그룹으로 묶음
  function group(places) {
    const subCount = {};
    places.forEach(p => { if (p.foodSub) subCount[p.foodSub] = (subCount[p.foodSub] || 0) + 1; });
    const groups = {};
    places.forEach(p => {
      const main = p.foodMain || 'etc';
      const key = p.foodSub && subCount[p.foodSub] >= 2 ? 'sub:' + p.foodSub : 'main:' + main;
      if (!groups[key]) {
        const m = MAINS[main] || MAINS.etc;
        groups[key] = { key, label: key.startsWith('sub:') ? p.foodSub : m.label, icon: m.icon, parent: key.startsWith('sub:') ? m.label : '', items: [] };
      }
      groups[key].items.push(p);
    });
    return Object.values(groups).sort((a, b) => b.items.length - a.items.length || a.label.localeCompare(b.label, 'ko'));
  }

  const subsOf = main => SUBS.filter(s => s[1] === main).map(s => s[0]);
  return { MAINS, classify, group, subsOf, SUBS };
})();
