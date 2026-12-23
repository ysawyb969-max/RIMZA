import { DECK_IDS, cardPoints, getCard } from './cards.js';

export const WIN_SCORE = 110;
export const HAND_SIZE = 6;
export const FIELD_SIZE = 6;

export function nextSeat(seat, playerCount) {
  return (seat + 1) % playerCount;
}

export function teamOfSeat(seat) {
  return seat % 2;
}

function shuffledDeck(rng) {
  const deck = [...DECK_IDS];
  for (let i = deck.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rng() * (i + 1));
    [deck[i], deck[j]] = [deck[j], deck[i]];
  }
  return deck;
}

function emptyHands(playerCount) {
  return Array.from({ length: playerCount }, () => []);
}

export class RimzaGame {
  constructor(options = {}) {
    const {
      playerCount = 2,
      law = 'A',
      names = [],
      avatars = [],
      rng = Math.random,
      dealer = 0,
      state = null
    } = options;
    this.rng = rng;
    if (state) {
      this.state = state;
      return;
    }
    if (playerCount !== 2 && playerCount !== 4) throw new Error('playerCount must be 2 or 4');
    this.state = {
      playerCount,
      law: law === 'B' ? 'B' : 'A',
      seats: Array.from({ length: playerCount }, (_, seat) => ({
        name: names[seat] || (seat === 0 ? 'أنت' : `بوت ${seat}`),
        avatar: avatars[seat] || (seat === 0 ? '👑' : ['🤴', '👸', '🦅'][seat - 1] || '🎩'),
        isBot: seat !== 0
      })),
      dealer,
      currentTurn: nextSeat(dealer, playerCount),
      round: 1,
      tieBreak: false,
      deck: shuffledDeck(rng),
      hands: emptyHands(playerCount),
      field: [],
      scores: [0, 0],
      captured: emptyHands(playerCount),
      discards: [],
      lastCapturer: null,
      lastAction: null,
      status: 'playing',
      winnerTeam: null,
      log: []
    };
    this.dealInitial();
  }

  static fromJSON(state, rng = Math.random) {
    return new RimzaGame({ state, rng });
  }

  serialize() {
    return JSON.parse(JSON.stringify(this.state));
  }

  dealInitial() {
    for (let card = 0; card < HAND_SIZE; card += 1) {
      for (let seat = 0; seat < this.state.playerCount; seat += 1) {
        const id = this.state.deck.pop();
        if (id) this.state.hands[seat].push(id);
      }
    }
    for (let card = 0; card < FIELD_SIZE; card += 1) {
      const id = this.state.deck.pop();
      if (id) this.pushField(id);
    }
  }

  pushField(id) {
    for (const card of this.state.field) card.faceUp = false;
    this.state.field.push({ id, faceUp: true });
  }

  dealHands() {
    for (let card = 0; card < HAND_SIZE; card += 1) {
      for (let seat = 0; seat < this.state.playerCount; seat += 1) {
        const id = this.state.deck.pop();
        if (id) this.state.hands[seat].push(id);
      }
    }
  }

  getCardAction(seat, cardId) {
    const card = getCard(cardId);
    if (!this.state.hands[seat]?.includes(cardId)) return 'invalid';
    if (!this.state.field.length) return 'play';
    const sole = this.state.field.length === 1 ? getCard(this.state.field[0].id) : null;
    if (sole && sole.rank === card.rank) return card.rank === 'joker' ? 'win' : 'basira';
    const top = this.state.field[this.state.field.length - 1];
    const fieldHasJoker = this.state.field.some(entry => getCard(entry.id).rank === 'joker');
    if (card.rank === 'J') {
      if (this.state.law === 'A') return 'capture';
      if (fieldHasJoker) return 'blocked';
      return getCard(top.id).rank === 'J' ? 'capture' : 'play';
    }
    return getCard(top.id).rank === card.rank ? 'capture' : 'play';
  }

  playCard(seat, cardId) {
    const state = this.state;
    if (state.status !== 'playing') throw new Error('The game is not active');
    if (seat !== state.currentTurn) throw new Error('It is not this player turn');
    const hand = state.hands[seat];
    const cardIndex = hand.indexOf(cardId);
    if (cardIndex < 0) throw new Error('Card is not in hand');
    const card = getCard(cardId);
    hand.splice(cardIndex, 1);
    const team = teamOfSeat(seat);

    // الباصرة: مطابقة الورقة الوحيدة التي رُميت على ميدان فارغ
    const sole = state.field.length === 1 ? getCard(state.field[0].id) : null;
    if (sole && sole.rank === card.rank) {
      const capturedIds = [state.field[0].id, cardId];
      state.field.length = 0;
      state.captured[seat].push(...capturedIds);
      state.lastCapturer = seat;
      if (card.rank === 'joker') {
        state.status = 'gameOver';
        state.winnerTeam = team;
        state.lastAction = { type: 'jokerWin', seat, cardId, winnerTeam: team };
        state.log.push(state.lastAction);
        return { ok: true, action: state.lastAction, state: this.serialize() };
      }
      const bonus = card.rank === 'J' ? 20 : 10;
      const points = capturedIds.reduce((total, id) => total + cardPoints(id), 0);
      const gained = bonus + points;
      state.scores[team] += gained;
      state.lastAction = { type: 'basira', seat, cardId, capturedIds, bonus, points, gained };
      state.log.push(state.lastAction);
      const action = state.lastAction;
      this.afterMove();
      return { ok: true, action, state: this.serialize() };
    }

    const top = state.field[state.field.length - 1];
    const fieldHasJoker = state.field.some(entry => getCard(entry.id).rank === 'joker');
    let captures = false;
    let blocked = false;
    if (card.rank === 'J') {
      if (state.law === 'A') {
        captures = Boolean(top);
      } else {
        captures = Boolean(top) && !fieldHasJoker && getCard(top.id).rank === 'J';
        blocked = fieldHasJoker;
      }
    } else {
      captures = Boolean(top) && getCard(top.id).rank === card.rank;
    }

    if (captures) {
      const capturedIds = state.field.map(entry => entry.id);
      state.field.length = 0;
      capturedIds.push(cardId);
      state.captured[seat].push(...capturedIds);
      const points = capturedIds.reduce((total, id) => total + cardPoints(id), 0);
      state.scores[team] += points;
      state.lastCapturer = seat;
      state.lastAction = { type: 'capture', seat, cardId, capturedIds, points };
    } else {
      this.pushField(cardId);
      state.lastAction = { type: blocked ? 'blocked' : 'play', seat, cardId };
    }
    state.log.push(state.lastAction);
    const action = state.lastAction;
    this.afterMove();
    return { ok: true, action, state: this.serialize() };
  }

  afterMove() {
    const state = this.state;
    if (state.status === 'gameOver') return;
    if (state.hands.every(hand => hand.length === 0)) {
      if (state.deck.length) {
        state.dealer = nextSeat(state.dealer, state.playerCount);
        state.currentTurn = nextSeat(state.dealer, state.playerCount);
        state.round += 1;
        this.dealHands();
        state.lastAction = { type: 'redeal', round: state.round, dealer: state.dealer };
      } else {
        this.finishRound();
      }
      return;
    }
    state.currentTurn = nextSeat(state.currentTurn, state.playerCount);
  }

  finishRound() {
    const state = this.state;
    const remainingIds = [
      ...state.field.map(entry => entry.id),
      ...state.hands.flat(),
      ...state.deck
    ];
    let points = 0;
    if (state.lastCapturer !== null) {
      points = remainingIds.reduce((total, id) => total + cardPoints(id), 0);
      state.scores[teamOfSeat(state.lastCapturer)] += points;
      state.captured[state.lastCapturer].push(...remainingIds);
    } else {
      state.discards.push(...remainingIds);
    }
    state.field.length = 0;
    state.hands = emptyHands(state.playerCount);
    state.deck.length = 0;
    state.lastAction = { type: 'roundEnd', remainingIds, points, lastCapturer: state.lastCapturer };
    state.log.push(state.lastAction);

    const [first, second] = state.scores;
    if (first >= WIN_SCORE || second >= WIN_SCORE) {
      if (first === second) {
        this.startNewRound(true);
        return;
      }
      state.status = 'gameOver';
      state.winnerTeam = first > second ? 0 : 1;
      state.lastAction = { type: 'gameOver', winnerTeam: state.winnerTeam };
      state.log.push(state.lastAction);
      return;
    }
    this.startNewRound(false);
  }

  startNewRound(tieBreak = false) {
    const state = this.state;
    state.round += 1;
    state.dealer = nextSeat(state.dealer, state.playerCount);
    state.currentTurn = nextSeat(state.dealer, state.playerCount);
    state.tieBreak = tieBreak;
    state.deck = shuffledDeck(this.rng);
    state.hands = emptyHands(state.playerCount);
    state.field = [];
    state.captured = emptyHands(state.playerCount);
    state.discards = [];
    state.lastCapturer = null;
    state.status = 'playing';
    state.winnerTeam = null;
    this.dealInitial();
    state.lastAction = { type: 'roundStart', round: state.round, tieBreak: state.tieBreak };
    state.log.push(state.lastAction);
  }
}
