import { initializeApp, getApps } from 'firebase/app';
import {
  getAuth,
  GoogleAuthProvider,
  signInWithPopup,
  signInWithRedirect,
  onAuthStateChanged,
  signOut as firebaseSignOut,
  createUserWithEmailAndPassword,
  signInWithEmailAndPassword,
  signInWithCredential,
  updateProfile
} from 'firebase/auth';
import {
  getFirestore,
  doc,
  setDoc,
  getDoc,
  updateDoc,
  collection,
  query,
  where,
  getDocs,
  onSnapshot,
  runTransaction,
  serverTimestamp,
  orderBy,
  limit,
  addDoc,
  arrayUnion,
  arrayRemove,
  increment,
  writeBatch
} from 'firebase/firestore';
import { getStorage, ref as storageRef, uploadBytes, getDownloadURL } from 'firebase/storage';
import { getMessaging, getToken, onMessage, isSupported as isMessagingSupported } from 'firebase/messaging';
import { Capacitor } from '@capacitor/core';
import { FirebaseAuthentication } from '@capacitor-firebase/authentication';
import { FirebaseMessaging } from '@capacitor-firebase/messaging';
import { RimzaGame } from './game.js';

const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
let servicesPromise = null;

export function firebaseConfigured() {
  const config = globalThis.RIMZA_FIREBASE_CONFIG;
  return Boolean(
    config &&
    config.apiKey &&
    config.authDomain &&
    config.projectId &&
    config.appId &&
    config.storageBucket &&
    config.messagingSenderId
  );
}

async function loadServices() {
  if (!firebaseConfigured()) throw new Error('Firebase is not configured');
  if (!servicesPromise) {
    servicesPromise = Promise.resolve().then(() => {
      const config = globalThis.RIMZA_FIREBASE_CONFIG;
      const app = getApps().length ? getApps()[0] : initializeApp(config);
      return {
        app,
        auth: getAuth(app),
        db: getFirestore(app),
        storage: getStorage(app)
      };
    });
  }
  return servicesPromise;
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
    this.unsubscribePosts = null;
    this.currentRoomCode = null;
    this.applyingRequest = false;
    this.nativeListenersRegistered = false;
  }

  get user() {
    return this.services?.auth.currentUser || null;
  }

  async init() {
    if (!firebaseConfigured()) return false;
    this.services = await loadServices();
    this.unsubscribeAuth = onAuthStateChanged(this.services.auth, async user => {
      if (user) {
        await this.ensureUserProfile(user).catch(() => {});
        const userStats = await this.getStats(user.uid).catch(() => null);
        this.callbacks.onAuth?.(user, userStats);
      } else {
        this.callbacks.onAuth?.(null, null);
      }
    });
    return true;
  }

  async ensureUserProfile(user, profile = {}) {
    this.services = this.services || await loadServices();
    const reference = doc(this.services.db, 'users', user.uid);
    const snapshot = await getDoc(reference);
    const existing = snapshot.exists() ? snapshot.data() : {};
    const data = {
      uid: user.uid,
      name: profile.name || existing.name || user.displayName || 'لاعب ملكي',
      avatar: profile.avatar || existing.avatar || '👑',
      photoURL: user.photoURL || '',
      lastLoginAt: serverTimestamp()
    };
    if (snapshot.exists()) {
      await updateDoc(reference, data);
    } else {
      await setDoc(reference, { ...data, createdAt: serverTimestamp() });
    }
    return data;
  }

  async signIn() {
    this.services = this.services || await loadServices();
    if (Capacitor.isNativePlatform()) {
      const result = await FirebaseAuthentication.signInWithGoogle({ skipNativeAuth: true });
      const credential = result.credential;
      if (!credential?.idToken && !credential?.accessToken) throw new Error('Google sign-in failed');
      return signInWithCredential(
        this.services.auth,
        GoogleAuthProvider.credential(credential.idToken, credential.accessToken)
      );
    }
    const provider = new GoogleAuthProvider();
    provider.setCustomParameters({ prompt: 'select_account' });
    try {
      return await signInWithPopup(this.services.auth, provider);
    } catch (error) {
      if (error.code === 'auth/popup-blocked' || error.code === 'auth/operation-not-supported-in-this-environment') {
        return signInWithRedirect(this.services.auth, provider);
      }
      throw error;
    }
  }

  async registerWithEmail({ name, email, password, avatar = '👑' }) {
    this.services = this.services || await loadServices();
    const credential = await createUserWithEmailAndPassword(this.services.auth, email, password);
    await updateProfile(credential.user, { displayName: name });
    await this.ensureUserProfile(credential.user, { name, avatar });
    return credential;
  }

  async signInWithEmail({ email, password }) {
    this.services = this.services || await loadServices();
    return signInWithEmailAndPassword(this.services.auth, email, password);
  }

  async signOut() {
    if (!this.services) return;
    this.unsubscribeRoom?.();
    this.unsubscribePosts?.();
    this.unsubscribeRoom = null;
    this.unsubscribePosts = null;
    this.currentRoomCode = null;
    if (Capacitor.isNativePlatform()) await FirebaseAuthentication.signOut().catch(() => {});
    await firebaseSignOut(this.services.auth);
  }

  async readyUser() {
    this.services = this.services || await loadServices();
    if (!this.user) throw new Error('Sign in required');
    return this.user;
  }

  async createRoom({ isPublic = false, playerCount = 2, law = 'A', profile = {} } = {}) {
    const user = await this.readyUser();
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
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
      game: null,
      moveRequest: null,
      lastMoveRequestId: null
    };
    await setDoc(doc(this.services.db, 'rooms', code), room);
    this.currentRoomCode = code;
    this.subscribeRoom(code);
    return room;
  }

  async joinRoom(code, profile = {}) {
    const user = await this.readyUser();
    const normalized = code.trim().toUpperCase();
    const reference = doc(this.services.db, 'rooms', normalized);
    await runTransaction(this.services.db, async transaction => {
      const snapshot = await transaction.get(reference);
      if (!snapshot.exists()) throw new Error('Room not found');
      const room = snapshot.data();
      if (room.status !== 'waiting') throw new Error('Room is not waiting');
      if (room.players.some(player => player.uid === user.uid)) throw new Error('Already in room');
      if (room.players.length >= room.playerCount) throw new Error('Room is full');
      transaction.update(reference, {
        players: [...room.players, playerFromUser(user, profile)],
        playerIds: [...(room.playerIds || room.players.map(player => player.uid)), user.uid],
        updatedAt: serverTimestamp()
      });
    });
    this.currentRoomCode = normalized;
    this.subscribeRoom(normalized);
    return normalized;
  }

  async listPublicRooms() {
    this.services = this.services || await loadServices();
    const roomsQuery = query(
      collection(this.services.db, 'rooms'),
      where('isPublic', '==', true),
      where('status', '==', 'waiting')
    );
    const snapshot = await getDocs(roomsQuery);
    return snapshot.docs.map(document => document.data()).sort((a, b) => {
      const aTime = a.createdAt?.toMillis?.() || 0;
      const bTime = b.createdAt?.toMillis?.() || 0;
      return bTime - aTime;
    });
  }

  subscribeRoom(code) {
    this.unsubscribeRoom?.();
    const reference = doc(this.services.db, 'rooms', code);
    this.unsubscribeRoom = onSnapshot(reference, snapshot => {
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
    await updateDoc(doc(this.services.db, 'rooms', room.code), {
      status: 'playing',
      game: game.serialize(),
      startedAt: serverTimestamp(),
      updatedAt: serverTimestamp()
    });
    return game;
  }

  async requestMove(room, cardId) {
    const user = await this.readyUser();
    if (room.hostId === user.uid) return this.applyHostMove(room, cardId);
    await updateDoc(doc(this.services.db, 'rooms', room.code), {
      moveRequest: {
        id: `${user.uid}_${Date.now()}`,
        uid: user.uid,
        cardId,
        createdAt: serverTimestamp()
      },
      updatedAt: serverTimestamp()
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
    await updateDoc(doc(this.services.db, 'rooms', room.code), {
      game: result.state,
      status: result.state.status === 'gameOver' ? 'finished' : 'playing',
      moveRequest: null,
      lastMoveRequestId: requestId,
      updatedAt: serverTimestamp()
    });
    return result;
  }

  async leaveRoom(room) {
    if (!room || !this.user) return;
    const reference = doc(this.services.db, 'rooms', room.code);
    if (room.hostId === this.user.uid) {
      await updateDoc(reference, { status: 'closed', updatedAt: serverTimestamp() });
    } else {
      await updateDoc(reference, {
        players: room.players.filter(player => player.uid !== this.user.uid),
        playerIds: (room.playerIds || room.players.map(player => player.uid)).filter(uid => uid !== this.user.uid),
        updatedAt: serverTimestamp()
      });
    }
    this.unsubscribeRoom?.();
    this.unsubscribeRoom = null;
    this.currentRoomCode = null;
  }

  async getStats(uid) {
    this.services = this.services || await loadServices();
    const snapshot = await getDoc(doc(this.services.db, 'users', uid, 'stats', 'global'));
    return snapshot.exists() ? snapshot.data() : { wins: 0, losses: 0, matches: 0, basiras: 0 };
  }

  async recordResult(uid, { won = false, basiras = 0 } = {}) {
    this.services = this.services || await loadServices();
    const reference = doc(this.services.db, 'users', uid, 'stats', 'global');
    await runTransaction(this.services.db, async transaction => {
      const snapshot = await transaction.get(reference);
      const current = snapshot.exists() ? snapshot.data() : { wins: 0, losses: 0, matches: 0, basiras: 0 };
      transaction.set(reference, {
        wins: (current.wins || 0) + (won ? 1 : 0),
        losses: (current.losses || 0) + (won ? 0 : 1),
        matches: (current.matches || 0) + 1,
        basiras: (current.basiras || 0) + basiras,
        updatedAt: serverTimestamp()
      });
    });
  }

  async subscribeToPosts(callback) {
    await this.readyUser();
    this.unsubscribePosts?.();
    const postsQuery = query(collection(this.services.db, 'posts'), orderBy('createdAt', 'desc'), limit(30));
    this.unsubscribePosts = onSnapshot(postsQuery, snapshot => {
      callback(snapshot.docs.map(document => ({ id: document.id, ...document.data() })));
    }, error => this.callbacks.onError?.(error));
  }

  async uploadMedia(file) {
    const user = await this.readyUser();
    if (!file || (!file.type.startsWith('image/') && !file.type.startsWith('video/'))) {
      throw new Error('Unsupported media type');
    }
    if (file.size > 50 * 1024 * 1024) throw new Error('Media is too large');
    const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, '_');
    const reference = storageRef(this.services.storage, `users/${user.uid}/media/${Date.now()}_${safeName}`);
    await uploadBytes(reference, file, { contentType: file.type });
    const url = await getDownloadURL(reference);
    return { url, mediaType: file.type.startsWith('image/') ? 'image' : 'video' };
  }

  async createPost({ title, body, mediaFile = null, profile: profileOptions = {} }) {
    const user = await this.readyUser();
    const profile = await this.ensureUserProfile(user, profileOptions);
    let mediaUrl = '';
    let mediaType = null;
    if (mediaFile) {
      const media = await this.uploadMedia(mediaFile);
      mediaUrl = media.url;
      mediaType = media.mediaType;
    }
    if (!title.trim() && !body.trim() && !mediaUrl) throw new Error('Post is empty');
    await addDoc(collection(this.services.db, 'posts'), {
      authorId: user.uid,
      authorName: profile.name,
      authorAvatar: profile.avatar,
      title: title.trim(),
      body: body.trim(),
      mediaUrl,
      mediaType,
      likeCount: 0,
      likedBy: [],
      commentCount: 0,
      createdAt: serverTimestamp()
    });
  }

  async toggleLike(postId) {
    const user = await this.readyUser();
    const postReference = doc(this.services.db, 'posts', postId);
    const likeReference = doc(this.services.db, 'likes', `${postId}_${user.uid}`);
    await runTransaction(this.services.db, async transaction => {
      const postSnapshot = await transaction.get(postReference);
      const likeSnapshot = await transaction.get(likeReference);
      if (!postSnapshot.exists()) throw new Error('Post not found');
      const post = postSnapshot.data();
      if (likeSnapshot.exists()) {
        transaction.delete(likeReference);
        transaction.update(postReference, {
          likeCount: Math.max(0, (post.likeCount || 0) - 1),
          likedBy: arrayRemove(user.uid),
          updatedAt: serverTimestamp()
        });
      } else {
        transaction.set(likeReference, { postId, uid: user.uid, createdAt: serverTimestamp() });
        transaction.update(postReference, {
          likeCount: (post.likeCount || 0) + 1,
          likedBy: arrayUnion(user.uid),
          updatedAt: serverTimestamp()
        });
      }
    });
  }

  async getComments(postId) {
    await this.readyUser();
    const commentsQuery = query(collection(this.services.db, 'posts', postId, 'comments'), orderBy('createdAt', 'asc'));
    const snapshot = await getDocs(commentsQuery);
    return snapshot.docs.map(document => ({ id: document.id, ...document.data() }));
  }

  async addComment(postId, body, { profile: profileOptions = {} } = {}) {
    const user = await this.readyUser();
    if (!body.trim()) throw new Error('Comment is empty');
    const profile = await this.ensureUserProfile(user, profileOptions);
    const batch = writeBatch(this.services.db);
    const commentReference = doc(collection(this.services.db, 'posts', postId, 'comments'));
    batch.set(commentReference, {
      authorId: user.uid,
      authorName: profile.name,
      authorAvatar: profile.avatar,
      body: body.trim(),
      createdAt: serverTimestamp()
    });
    batch.update(doc(this.services.db, 'posts', postId), {
      commentCount: increment(1),
      updatedAt: serverTimestamp()
    });
    await batch.commit();
  }

  async enableNotifications() {
    const user = await this.readyUser();
    if (Capacitor.isNativePlatform()) return this.enableNativeNotifications(user);
    if (!('Notification' in globalThis)) throw new Error('Notifications are not supported');
    const permission = await Notification.requestPermission();
    if (permission !== 'granted') throw new Error('Notification permission denied');
    if (!await isMessagingSupported()) throw new Error('FCM is not supported');
    const config = globalThis.RIMZA_FIREBASE_CONFIG;
    if (!config.messagingVapidKey) throw new Error('Missing VAPID key');
    const registration = await navigator.serviceWorker.register('./firebase-messaging-sw.js');
    const messaging = getMessaging(this.services.app);
    const token = await getToken(messaging, { vapidKey: config.messagingVapidKey, serviceWorkerRegistration: registration });
    if (!token) throw new Error('Could not get FCM token');
    await setDoc(doc(this.services.db, 'users', user.uid, 'fcmTokens', encodeURIComponent(token)), {
      uid: user.uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp()
    });
    onMessage(messaging, payload => this.callbacks.onNotification?.(payload));
    return true;
  }

  async enableNativeNotifications(user) {
    const permission = await FirebaseMessaging.requestPermissions();
    if (permission.receive !== 'granted') throw new Error('Notification permission denied');
    const { token } = await FirebaseMessaging.getToken();
    if (!token) throw new Error('Could not get FCM token');
    const saveToken = async value => setDoc(doc(this.services.db, 'users', user.uid, 'fcmTokens', encodeURIComponent(value)), {
      uid: user.uid,
      platform: 'native',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp()
    });
    await saveToken(token);
    if (!this.nativeListenersRegistered) {
      this.nativeListenersRegistered = true;
      await FirebaseMessaging.addListener('tokenReceived', event => {
        if (event.token) saveToken(event.token).catch(error => this.callbacks.onError?.(error));
      });
      await FirebaseMessaging.addListener('notificationReceived', event => {
        this.callbacks.onNotification?.({ notification: event.notification });
      });
      await FirebaseMessaging.addListener('notificationActionPerformed', event => {
        this.callbacks.onNotification?.({ notification: event.notification });
      });
    }
    return true;
  }
}
