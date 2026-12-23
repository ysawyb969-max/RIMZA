import test from 'node:test';
import assert from 'node:assert/strict';
import { DECK_IDS, deckPoints } from '../js/cards.js';
import { RimzaGame, nextSeat } from '../js/game.js';
import { chooseBotCard } from '../js/bots.js';

function controlled(options = {}) {
  const {
    law = 'A',
    playerCount = 2,
    hands = [[], []],
    field = [],
    deck = [],
    currentTurn = 0,
    scores = [0, 0],
    lastCapturer = null
  } = options;
  const game = new RimzaGame({ playerCount, law, rng: () => 0.42 });
  game.state.hands = hands.map(hand => [...hand]);
  game.state.field = field.map((id, index) => ({ id, faceUp: index === field.length - 1 }));
  game.state.deck = [...deck];
  game.state.currentTurn = currentTurn;
  game.state.scores = [...scores];
  game.state.lastCapturer = lastCapturer;
  game.state.status = 'playing';
  game.state.winnerTeam = null;
  return game;
}

test('the deck has exactly 54 unique cards and 36 round points', () => {
  assert.equal(DECK_IDS.length, 54);
  assert.equal(new Set(DECK_IDS).size, 54);
  assert.equal(deckPoints(), 36);
});

test('initial deal gives six cards per player and six field cards', () => {
  const two = new RimzaGame({ playerCount: 2, rng: () => 0.42 });
  assert.deepEqual(two.state.hands.map(hand => hand.length), [6, 6]);
  assert.equal(two.state.field.length, 6);
  assert.equal(two.state.deck.length, 36);
  assert.equal(two.state.field.filter(card => card.faceUp).length, 1);

  const four = new RimzaGame({ playerCount: 4, rng: () => 0.42 });
  assert.deepEqual(four.state.hands.map(hand => hand.length), [6, 6, 6, 6]);
  assert.equal(four.state.field.length, 6);
  assert.equal(four.state.deck.length, 24);
});

function throwAndMatch(first, second) {
  const game = controlled({ hands: [[first, '4_hearts'], [second, '4_clubs']] });
  assert.equal(game.playCard(0, first).action.type, 'play');
  assert.deepEqual(game.state.scores, [0, 0]);
  return { game, result: game.playCard(1, second) };
}

test('matching a lone card thrown on an empty field is a basira', () => {
  const { game, result } = throwAndMatch('7_hearts', '7_clubs');
  assert.equal(result.action.type, 'basira');
  assert.deepEqual(game.state.scores, [0, 10]);
  assert.equal(game.state.field.length, 0);
});

test('jack and ace basira use their official bonuses', () => {
  assert.deepEqual(throwAndMatch('J_spades', 'J_hearts').game.state.scores, [0, 22]);
  assert.deepEqual(throwAndMatch('A_spades', 'A_hearts').game.state.scores, [0, 12]);
});

test('matching a lone joker wins the match for the matcher', () => {
  const { game, result } = throwAndMatch('joker_bw', 'joker_color');
  assert.equal(result.action.type, 'jokerWin');
  assert.equal(game.state.status, 'gameOver');
  assert.equal(game.state.winnerTeam, 1);
});

test('matching rank captures the whole field', () => {
  const game = controlled({
    hands: [['5_clubs', '4_hearts'], ['3_hearts', '4_clubs']],
    field: ['9_hearts', '5_hearts']
  });
  const result = game.playCard(0, '5_clubs');
  assert.equal(result.action.type, 'capture');
  assert.deepEqual(result.action.capturedIds, ['9_hearts', '5_hearts', '5_clubs']);
  assert.equal(game.state.field.length, 0);
  assert.equal(game.state.lastCapturer, 0);
});

test('law A lets the jack capture a field containing a joker', () => {
  const game = controlled({
    law: 'A',
    hands: [['J_spades', '4_hearts'], ['3_hearts', '4_clubs']],
    field: ['joker_bw', '5_hearts']
  });
  const result = game.playCard(0, 'J_spades');
  assert.equal(result.action.type, 'capture');
  assert.equal(game.state.scores[0], 11);
  assert.equal(game.state.field.length, 0);
});

test('law B blocks the jack on a field containing a joker', () => {
  const game = controlled({
    law: 'B',
    hands: [['J_spades', '4_hearts'], ['3_hearts', '4_clubs']],
    field: ['joker_bw', '5_hearts']
  });
  const result = game.playCard(0, 'J_spades');
  assert.equal(result.action.type, 'blocked');
  assert.equal(game.state.scores[0], 0);
  assert.equal(game.state.field.length, 3);
});

test('law B lets the jack capture only a matching jack without a joker', () => {
  const game = controlled({
    law: 'B',
    hands: [['J_spades', '4_hearts'], ['3_hearts', '4_clubs']],
    field: ['J_hearts']
  });
  game.playCard(0, 'J_spades');
  assert.equal(game.state.scores[0], 22);
  assert.equal(game.state.field.length, 0);
});

test('law B jack does not capture a non-jack field without a joker', () => {
  const game = controlled({
    law: 'B',
    hands: [['J_spades', '4_hearts'], ['3_hearts', '4_clubs']],
    field: ['5_hearts']
  });
  const result = game.playCard(0, 'J_spades');
  assert.equal(result.action.type, 'play');
  assert.equal(game.state.scores[0], 0);
  assert.equal(game.state.field.length, 2);
});

test('empty hands trigger a new six-card deal while the field remains', () => {
  const game = controlled({
    hands: [[], ['4_hearts']],
    field: ['5_hearts'],
    deck: DECK_IDS.slice(0, 12),
    currentTurn: 1
  });
  game.playCard(1, '4_hearts');
  assert.deepEqual(game.state.hands.map(hand => hand.length), [6, 6]);
  assert.equal(game.state.deck.length, 0);
  assert.equal(game.state.field.length, 2);
  assert.equal(game.state.round, 2);
  assert.equal(game.state.dealer, nextSeat(0, 2));
});

test('remaining field points go to the last capturer and can win the match', () => {
  const game = controlled({
    hands: [[], []],
    field: ['2_clubs'],
    scores: [109, 0],
    lastCapturer: 0
  });
  game.finishRound();
  assert.equal(game.state.scores[0], 111);
  assert.equal(game.state.status, 'gameOver');
  assert.equal(game.state.winnerTeam, 0);
});

test('a tie at 110 or more opens a tie-breaker round', () => {
  const game = controlled({ scores: [110, 110] });
  game.finishRound();
  assert.equal(game.state.status, 'playing');
  assert.equal(game.state.tieBreak, true);
  assert.equal(game.state.deck.length, 36);
  assert.deepEqual(game.state.hands.map(hand => hand.length), [6, 6]);
});

test('bots avoid joker and jack basira when an ordinary card is available', () => {
  const game = controlled({
    hands: [['joker_bw', 'J_spades', '2_hearts'], ['3_hearts']],
    field: []
  });
  assert.equal(chooseBotCard(game, 0, () => 0), '2_hearts');
  game.state.hands[0] = ['joker_bw', 'J_spades'];
  assert.equal(chooseBotCard(game, 0, () => 0), 'J_spades');
});
