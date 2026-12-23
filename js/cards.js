export const SUITS = Object.freeze({
  hearts: { symbol: '♥', name: 'القلوب', color: 'red' },
  diamonds: { symbol: '♦', name: 'الديناري', color: 'red' },
  clubs: { symbol: '♣', name: 'السباتي', color: 'black' },
  spades: { symbol: '♠', name: 'البستوني', color: 'black' }
});

export const RANKS = Object.freeze(['2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K', 'A']);

export const RANK_NAMES = Object.freeze({
  A: 'آس',
  K: 'ملك',
  Q: 'ملكة',
  J: 'ولد',
  '10': 'عشرة',
  '9': 'تسعة',
  '8': 'ثمنة',
  '7': 'سبعة',
  '6': 'ستة',
  '5': 'خمسة',
  '4': 'أربعة',
  '3': 'ثلاثة',
  '2': 'اثنان'
});

const SPECIAL_POINTS = Object.freeze({
  '2_clubs': 2,
  '3_clubs': 3,
  '10_diamonds': 3
});

export function cardPoints(id) {
  if (id === 'joker_bw' || id === 'joker_color') return 10;
  if (SPECIAL_POINTS[id] !== undefined) return SPECIAL_POINTS[id];
  const [rank] = id.split('_');
  if (rank === 'J' || rank === 'A') return 1;
  return 0;
}

function makeCard(id) {
  if (id === 'joker_bw' || id === 'joker_color') {
    return Object.freeze({
      id,
      rank: 'joker',
      suit: 'joker',
      symbol: '🃏',
      color: 'joker',
      name: id === 'joker_bw' ? 'جوكر أبيض وأسود' : 'جوكر ملوّن',
      points: 10,
      image: id === 'joker_bw' ? 'assets/joker_bw.svg' : 'assets/joker_color.svg'
    });
  }
  const [rank, suit] = id.split('_');
  const suitInfo = SUITS[suit];
  return Object.freeze({
    id,
    rank,
    suit,
    symbol: suitInfo.symbol,
    color: suitInfo.color,
    name: `${RANK_NAMES[rank]} ${suitInfo.name}`,
    points: cardPoints(id)
  });
}

export const DECK_IDS = Object.freeze((() => {
  const ids = [];
  for (const suit of Object.keys(SUITS)) {
    for (const rank of RANKS) ids.push(`${rank}_${suit}`);
  }
  ids.push('joker_bw', 'joker_color');
  return ids;
})());

export const CARD_BY_ID = new Map(DECK_IDS.map(id => [id, makeCard(id)]));

export function getCard(id) {
  const card = CARD_BY_ID.get(id);
  if (!card) throw new Error(`Unknown card: ${id}`);
  return card;
}

export function isJoker(id) {
  return getCard(id).rank === 'joker';
}

export function isJack(id) {
  return getCard(id).rank === 'J';
}

export function deckPoints() {
  return DECK_IDS.reduce((total, id) => total + cardPoints(id), 0);
}
