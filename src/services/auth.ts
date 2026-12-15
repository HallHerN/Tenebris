import {
  createUserWithEmailAndPassword,
  GoogleAuthProvider,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  type User,
} from "firebase/auth";
import { auth } from "./firebase";

function requireAuth() {
  if (!auth) {
    throw new Error("O Firebase ainda não foi configurado neste ambiente.");
  }
  return auth;
}

export function registerWithEmail(email: string, password: string): Promise<User> {
  return createUserWithEmailAndPassword(requireAuth(), email.trim(), password)
    .then((credential) => credential.user);
}

export function loginWithEmail(email: string, password: string): Promise<User> {
  return signInWithEmailAndPassword(requireAuth(), email.trim(), password)
    .then((credential) => credential.user);
}

export function loginWithGoogle(): Promise<User> {
  const provider = new GoogleAuthProvider();
  provider.setCustomParameters({ prompt: "select_account" });
  return signInWithPopup(requireAuth(), provider)
    .then((credential) => credential.user);
}

export function logout(): Promise<void> {
  return signOut(requireAuth());
}
