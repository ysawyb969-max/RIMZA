import { cardPoints, getCard } from './cards.js';

function pick(items, rng) {
  return items[Math.floor(rng() * items.length)];
}

export function chooseBotCard(game, seat, rng = Math.random) {
  const state = game.state;
  const hand = [...state.hands[seat]];
  if (!hand.length) return null;

  if (!state.field.length) {
    const ordinary = hand.filter(id => {
      const rank = getCard(id).rank;
      return rank !== 'joker' && rank !== 'J';
    });
    if (ordinary.length) return pick(ordinary, rng);
    const jacks = hand.filter(id => getCard(id).rank === 'J');
    if (jacks.length) return pick(jacks, rng);
    return pick(hand, rng);
  }

  const captures = hand.filter(id => ['capture', 'basira', 'win'].includes(game.getCardAction(seat, id)));
  const winning = hand.find(id => game.getCardAction(seat, id) === 'win');
  if (winning) return winning;
  if (captures.length) {
    const fieldPoints = state.field.reduce((total, entry) => total + cardPoints(entry.id), 0);
    const ranked = captures.map(id => ({
      id,
      value: fieldPoints + cardPoints(id) + (getCard(id).rank === 'joker' ? -20 : 0)
    })).sort((a, b) => b.value - a.value);
    const best = ranked[0].value;
    const choices = ranked.filter(entry => entry.value === best).map(entry => entry.id);
    return pick(choices, rng);
  }

  const safe = hand.filter(id => {
    const rank = getCard(id).rank;
    return rank !== 'joker' && rank !== 'J';
  });
  const nonJokers = hand.filter(id => getCard(id).rank !== 'joker');
  const pool = safe.length ? safe : (nonJokers.length ? nonJokers : hand);
  return pick(pool, rng);
}
