import { RimzaGame } from './game.js';

const FIREBASE_VERSION = '10.12.2';
const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

export function firebaseConfigured() {
  const config = window.RIMZA_FIREBASE_CONFIG;
  return Boolean(config && config.apiKey && config.authDomain && config.projectId && config.appId);
}

async function loadServices() {
  if (!firebaseConfigured()) throw new Error('Firebase is not configured');
  const [appModule, authModule, firestoreModule] = await Promise.all([
    import(`https://www.gstatic.com/firebasejs/${FIREBASE_VERSION}/firebase-app.js`),
    import(`https://www.gstatic.com/firebasejs/${FIREBASE_VERSION}/firebase-auth.js`),
    import(`https://www.gstatic.com/firebasejs/${FIREBASE_VERSION}/firebase-firestore.js`)
  ]);
  const config = window.RIMZA_FIREBASE_CONFIG;
  const app = appModule.getApps().length ? appModule.getApps()[0] : appModule.initializeApp(config);
  const auth = authModule.getAuth(app);
  const db = firestoreModule.getFirestore(app);
  return { appModule, authModule, firestoreModule, app, auth, db };
}

function makeCode() {
  let code = '';
  for (let i = 0; i < 6; i += 1) code += CODE_ALPHABET[Math.floor(Math.random() * CODE_ALPHABET.length)];
  return code;
}

function playerFromUser(user, profile) {
  return {
    uid: user.uid,
    name: profile?.name || user.displayName || 'لاعب ملكي',
    avatar: profile?.avatar || '👑',
    photoURL: user.photoURL || ''
  };
}

export class FirebaseOnline {
  constructor(callbacks = {}) {
    this.callbacks = callbacks;
    this.services = null;
    this.unsubscribeAuth = null;
    this.unsubscribeRoom = null;
    this.currentRoomCode = null;
    this.applyingRequest = false;
  }

  get user() {
    return this.services?.auth.currentUser || null;
  }

  async init() {
    if (!firebaseConfigured()) return false;
    this.services = await loadServices();
    const { authModule } = this.services;
    this.unsubscribeAuth = authModule.onAuthStateChanged(this.services.auth, async user => {
      if (user) {
        const stats = await this.getStats(user.uid).catch(() => null);
        this.callbacks.onAuth?.(user, stats);
      } else {
        this.callbacks.onAuth?.(null, null);
      }
    });
    return true;
  }

  async signIn() {
    this.services = this.services || await loadServices();
    const { authModule } = this.services;
    const provider = new authModule.GoogleAuthProvider();
    provider.setCustomParameters({ prompt: 'select_account' });
    try {
      return await authModule.signInWithPopup(this.services.auth, provider);
    } catch (error) {
      if (error.code === 'auth/popup-blocked' || error.code === 'auth/operation-not-supported-in-this-environment') {
        return authModule.signInWithRedirect(this.services.auth, provider);
      }
      throw error;
    }
  }

  async signOut() {
    if (!this.services) return;
    this.unsubscribeRoom?.();
    this.unsubscribeRoom = null;
    this.currentRoomCode = null;
    await this.services.authModule.signOut(this.services.auth);
  }

  async readyUser() {
    this.services = this.services || await loadServices();
    if (!this.user) throw new Error('Sign in required');
    return this.user;
  }

  async createRoom({ isPublic = false, playerCount = 2, law = 'A', profile = {} } = {}) {
    const user = await this.readyUser();
    const { firestoreModule, db } = this.services;
    const code = makeCode();
    const room = {
      code,
      hostId: user.uid,
      isPublic,
      status: 'waiting',
      playerCount,
      law,
      players: [playerFromUser(user, profile)],
      playerIds: [user.uid],
      createdAt: firestoreModule.serverTimestamp(),
      updatedAt: firestoreModule.serverTimestamp(),
      game: null,
      moveRequest: null,
      lastMoveRequestId: null
    };
    await firestoreModule.setDoc(firestoreModule.doc(db, 'rooms', code), room);
    this.currentRoomCode = code;
    this.subscribeRoom(code);
    return room;
  }

  async joinRoom(code, profile = {}) {
    const user = await this.readyUser();
    const normalized = code.trim().toUpperCase();
    const { firestoreModule, db } = this.services;
    const reference = firestoreModule.doc(db, 'rooms', normalized);
    await firestoreModule.runTransaction(db, async transaction => {
      const snapshot = await transaction.get(reference);
      if (!snapshot.exists()) throw new Error('Room not found');
      const room = snapshot.data();
      if (room.status !== 'waiting') throw new Error('Room is not waiting');
      if (room.players.some(player => player.uid === user.uid)) throw new Error('Already in room');
      if (room.players.length >= room.playerCount) throw new Error('Room is full');
      transaction.update(reference, {
        players: [...room.players, playerFromUser(user, profile)],
        playerIds: [...(room.playerIds || room.players.map(player => player.uid)), user.uid],
        updatedAt: firestoreModule.serverTimestamp()
      });
    });
    this.currentRoomCode = normalized;
    this.subscribeRoom(normalized);
    return normalized;
  }

  async listPublicRooms() {
    this.services = this.services || await loadServices();
    const { firestoreModule, db } = this.services;
    const query = firestoreModule.query(
      firestoreModule.collection(db, 'rooms'),
      firestoreModule.where('isPublic', '==', true),
      firestoreModule.where('status', '==', 'waiting')
    );
    const snapshot = await firestoreModule.getDocs(query);
    return snapshot.docs.map(document => document.data()).sort((a, b) => {
      const aTime = a.createdAt?.toMillis?.() || 0;
      const bTime = b.createdAt?.toMillis?.() || 0;
      return bTime - aTime;
    });
  }

  subscribeRoom(code) {
    this.unsubscribeRoom?.();
    const { firestoreModule, db } = this.services;
    const reference = firestoreModule.doc(db, 'rooms', code);
    this.unsubscribeRoom = firestoreModule.onSnapshot(reference, snapshot => {
      if (!snapshot.exists()) return;
      const room = snapshot.data();
      this.callbacks.onRoom?.(room);
      if (room.hostId === this.user?.uid && room.status === 'playing' && room.moveRequest && !this.applyingRequest) {
        this.applyingRequest = true;
        this.applyHostMove(room, room.moveRequest.cardId, room.moveRequest.id, room.moveRequest.uid)
          .catch(error => this.callbacks.onError?.(error))
          .finally(() => { this.applyingRequest = false; });
      }
    }, error => this.callbacks.onError?.(error));
  }

  async startRoom(room) {
    const user = await this.readyUser();
    if (room.hostId !== user.uid) throw new Error('Only the host can start');
    if (room.players.length !== room.playerCount) throw new Error('Waiting for players');
    const game = new RimzaGame({
      playerCount: room.playerCount,
      law: room.law,
      names: room.players.map(player => player.name),
      avatars: room.players.map(player => player.avatar)
    });
    game.state.seats = room.players.map(player => ({
      name: player.name,
      avatar: player.avatar,
      isBot: false,
      uid: player.uid
    }));
    const { firestoreModule, db } = this.services;
    await firestoreModule.updateDoc(firestoreModule.doc(db, 'rooms', room.code), {
      status: 'playing',
      game: game.serialize(),
      startedAt: firestoreModule.serverTimestamp(),
      updatedAt: firestoreModule.serverTimestamp()
    });
    return game;
  }

  async requestMove(room, cardId) {
    const user = await this.readyUser();
    if (room.hostId === user.uid) return this.applyHostMove(room, cardId);
    const { firestoreModule, db } = this.services;
    await firestoreModule.updateDoc(firestoreModule.doc(db, 'rooms', room.code), {
      moveRequest: {
        id: `${user.uid}_${Date.now()}`,
        uid: user.uid,
        cardId,
        createdAt: firestoreModule.serverTimestamp()
      },
      updatedAt: firestoreModule.serverTimestamp()
    });
    return null;
  }

  async applyHostMove(room, cardId, requestId = null, uid = null) {
    const user = await this.readyUser();
    if (room.hostId !== user.uid) throw new Error('Only the host can apply moves');
    if (requestId && room.lastMoveRequestId === requestId) return null;
    const seat = room.players.findIndex(player => player.uid === (uid || user.uid));
    if (seat < 0) throw new Error('Player is not in room');
    const game = RimzaGame.fromJSON(room.game);
    const result = game.playCard(seat, cardId);
    const { firestoreModule, db } = this.services;
    await firestoreModule.updateDoc(firestoreModule.doc(db, 'rooms', room.code), {
      game: result.state,
      status: result.state.status === 'gameOver' ? 'finished' : 'playing',
      moveRequest: null,
      lastMoveRequestId: requestId,
      updatedAt: firestoreModule.serverTimestamp()
    });
    return result;
  }

  async leaveRoom(room) {
    if (!room || !this.user) return;
    const { firestoreModule, db } = this.services;
    const reference = firestoreModule.doc(db, 'rooms', room.code);
    if (room.hostId === this.user.uid) {
      await firestoreModule.updateDoc(reference, { status: 'closed', updatedAt: firestoreModule.serverTimestamp() });
    } else {
      await firestoreModule.updateDoc(reference, {
        players: room.players.filter(player => player.uid !== this.user.uid),
        playerIds: (room.playerIds || room.players.map(player => player.uid)).filter(uid => uid !== this.user.uid),
        updatedAt: firestoreModule.serverTimestamp()
      });
    }
    this.unsubscribeRoom?.();
    this.unsubscribeRoom = null;
    this.currentRoomCode = null;
  }

  async getStats(uid) {
    this.services = this.services || await loadServices();
    const { firestoreModule, db } = this.services;
    const snapshot = await firestoreModule.getDoc(firestoreModule.doc(db, 'users', uid, 'stats', 'global'));
    return snapshot.exists() ? snapshot.data() : { wins: 0, losses: 0, matches: 0, basiras: 0 };
  }

  async recordResult(uid, { won = false, basiras = 0 } = {}) {
    this.services = this.services || await loadServices();
    const { firestoreModule, db } = this.services;
    const reference = firestoreModule.doc(db, 'users', uid, 'stats', 'global');
    await firestoreModule.runTransaction(db, async transaction => {
      const snapshot = await transaction.get(reference);
      const current = snapshot.exists() ? snapshot.data() : { wins: 0, losses: 0, matches: 0, basiras: 0 };
      transaction.set(reference, {
        wins: (current.wins || 0) + (won ? 1 : 0),
        losses: (current.losses || 0) + (won ? 0 : 1),
        matches: (current.matches || 0) + 1,
        basiras: (current.basiras || 0) + basiras,
        updatedAt: firestoreModule.serverTimestamp()
      });
    });
  }
}
