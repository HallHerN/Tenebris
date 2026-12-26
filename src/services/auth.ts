import {
  createUserWithEmailAndPassword,
  GoogleAuthProvider,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  updateProfile,
  type User,
} from "firebase/auth";
import { auth } from "./firebase";

function requireAuth() {
  if (!auth) {
    throw new Error("O Firebase ainda não foi configurado neste ambiente.");
  }
  return auth;
}

export async function registerWithEmail(name: string, email: string, password: string): Promise<User> {
  const { user } = await createUserWithEmailAndPassword(requireAuth(), email.trim(), password);
  // A conta já existe neste ponto: uma falha ao gravar o nome não pode virar "erro de cadastro".
  await updateProfile(user, { displayName: name.trim() }).catch(() => undefined);
  return user;
}

export function resetPassword(email: string): Promise<void> {
  return sendPasswordResetEmail(requireAuth(), email.trim());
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
