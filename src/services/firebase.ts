import { initializeApp, type FirebaseApp } from 'firebase/app';
import {
  getAuth,
  createUserWithEmailAndPassword,
  signInWithEmailAndPassword,
  signOut,
  onAuthStateChanged,
  type Auth,
  type User,
} from 'firebase/auth';
import {
  getFirestore,
  doc,
  getDoc,
  setDoc,
  collection,
  getDocs,
  addDoc,
  query,
  orderBy,
  limit,
  type Firestore,
} from 'firebase/firestore';
import { FIREBASE_CONFIG, isFirebaseConfigured } from '../config/firebaseConfig';
import type {
  CommunityReview,
  MachineSpec,
  MeasurementProfile,
  SewingProject,
  StashItem,
  UserMachine,
} from '../types';

export interface CloudUserData {
  garage: UserMachine[];
  customMachines: MachineSpec[];
  stash: StashItem[];
  projects: SewingProject[];
  measurementProfiles: MeasurementProfile[];
  activeProfileId: string | null;
  updatedAt: string;
}

let app: FirebaseApp | null = null;
let auth: Auth | null = null;
let db: Firestore | null = null;

function ensureInit() {
  if (!isFirebaseConfigured()) return false;
  if (!app) {
    app = initializeApp(FIREBASE_CONFIG);
    auth = getAuth(app);
    db = getFirestore(app);
  }
  return true;
}

export function subscribeAuth(callback: (user: User | null) => void): () => void {
  if (!ensureInit() || !auth) {
    callback(null);
    return () => {};
  }
  return onAuthStateChanged(auth, callback);
}

export async function loginWithEmail(email: string, password: string): Promise<User> {
  if (!ensureInit() || !auth) throw new Error('Firebase ещё не настроен');
  const cred = await signInWithEmailAndPassword(auth, email.trim(), password);
  return cred.user;
}

export async function registerWithEmail(email: string, password: string): Promise<User> {
  if (!ensureInit() || !auth) throw new Error('Firebase ещё не настроен');
  const cred = await createUserWithEmailAndPassword(auth, email.trim(), password);
  return cred.user;
}

export async function loginWithYandexProfile(email: string, yandexId: string): Promise<User> {
  if (!ensureInit() || !auth) throw new Error('Firebase ещё не настроен');
  const safeEmail = email && email.includes('@') ? email.trim() : `ya_${yandexId}@bulavka.app`;
  const derivedPassword = `YaBulavka!_${yandexId}_2026`;
  try {
    const cred = await signInWithEmailAndPassword(auth, safeEmail, derivedPassword);
    return cred.user;
  } catch {
    const cred = await createUserWithEmailAndPassword(auth, safeEmail, derivedPassword);
    return cred.user;
  }
}

export async function logoutAccount(): Promise<void> {
  if (!ensureInit() || !auth) return;
  await signOut(auth);
}

export async function saveUserDataToCloud(uid: string, data: CloudUserData): Promise<void> {
  if (!ensureInit() || !db) return;
  const ref = doc(db, 'users', uid, 'app', 'state');
  await setDoc(ref, data, { merge: true });
}

export async function loadUserDataFromCloud(uid: string): Promise<CloudUserData | null> {
  if (!ensureInit() || !db) return null;
  const ref = doc(db, 'users', uid, 'app', 'state');
  const snap = await getDoc(ref);
  if (!snap.exists()) return null;
  return snap.data() as CloudUserData;
}

export async function loadCloudCommunityReviews(): Promise<CommunityReview[]> {
  if (!ensureInit() || !db) return [];
  const q = query(collection(db, 'community_reviews'), orderBy('createdAt', 'desc'), limit(100));
  const snap = await getDocs(q);
  return snap.docs.map((d) => ({ ...(d.data() as CommunityReview), id: d.id }));
}

export async function publishCloudCommunityReview(
  review: Omit<CommunityReview, 'id'>
): Promise<string | null> {
  if (!ensureInit() || !db) return null;
  const ref = await addDoc(collection(db, 'community_reviews'), review);
  return ref.id;
}
