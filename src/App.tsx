import { useEffect, useState, type FormEvent } from "react";
import { onAuthStateChanged, type User } from "firebase/auth";
import { loginWithEmail, loginWithGoogle, logout, registerWithEmail } from "./services/auth";
import { auth, firebaseConfigured } from "./services/firebase";

type AccessMode = "login" | "register";

function App() {
  const [mode, setMode] = useState<AccessMode>("login");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [user, setUser] = useState<User | null>(null);
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState("");

  useEffect(() => {
    if (!auth) return;
    return onAuthStateChanged(auth, setUser);
  }, []);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setFeedback("");
    setBusy(true);
    try {
      if (mode === "register") {
        await registerWithEmail(email, password);
        setFeedback("Conta criada. Você já está conectado.");
      } else {
        await loginWithEmail(email, password);
        setFeedback("Login realizado.");
      }
    } catch (error) {
      const code = (error as { code?: string }).code;
      const messages: Record<string, string> = {
        "auth/email-already-in-use": "Este e-mail já possui uma conta.",
        "auth/invalid-email": "Informe um e-mail válido.",
        "auth/weak-password": "A senha precisa ter pelo menos 6 caracteres.",
        "auth/invalid-credential": "E-mail ou senha incorretos.",
        "auth/too-many-requests": "Muitas tentativas. Aguarde um pouco e tente novamente.",
      };
      setFeedback(messages[code ?? ""] ?? (error instanceof Error ? error.message : "Não foi possível concluir. Tente novamente."));
    } finally {
      setBusy(false);
    }
  }

  async function handleGoogleLogin() {
    setFeedback("");
    setBusy(true);
    try {
      await loginWithGoogle();
      setFeedback("Login com Google realizado.");
    } catch (error) {
      const code = (error as { code?: string }).code;
      const messages: Record<string, string> = {
        "auth/popup-closed-by-user": "A janela de login foi fechada antes de concluir.",
        "auth/popup-blocked": "O navegador bloqueou a janela. Permita pop-ups e tente novamente.",
        "auth/unauthorized-domain": "Este domínio ainda não está autorizado no Firebase Authentication.",
        "auth/account-exists-with-different-credential": "Já existe uma conta com este e-mail usando outro método de acesso.",
        "auth/operation-not-allowed": "O login com Google não está habilitado no Firebase.",
      };
      setFeedback(messages[code ?? ""] ?? (error instanceof Error ? error.message : "Não foi possível entrar com Google."));
    } finally {
      setBusy(false);
    }
  }

  async function handleLogout() {
    setFeedback("");
    try {
      await logout();
      setFeedback("Você saiu da sua conta.");
    } catch {
      setFeedback("Não foi possível sair. Tente novamente.");
    }
  }

  return (
    <main className="landing">
      <div className="grain" aria-hidden="true" />
      <section className="hero" aria-labelledby="game-title">
        <p className="eyebrow">UM JOGO DE ESTRATÉGIA, BLEFE E MISTÉRIO</p>
        <h1 id="game-title">TENEBIS</h1>
        <div className="ornament" aria-hidden="true"><span />✦<span /></div>
        <p className="intro">
          A noite esconde verdades. Entre alianças, suspeitas e escolhas,
          descubra em quem ainda é possível confiar.
        </p>

        {!firebaseConfigured ? (
          <div className="access-panel">
            <h2>ACESSO EM PREPARAÇÃO</h2>
            <p>O sistema de contas já está preparado, mas falta conectar as credenciais do projeto Firebase.</p>
            <p className="setup-hint">Configure as variáveis VITE_FIREBASE no ambiente antes de habilitar o acesso.</p>
          </div>
        ) : user ? (
          <div className="access-panel">
            <h2>VOCÊ ESTÁ CONECTADO</h2>
            <p className="account-email">{user.email}</p>
            <p>O próximo passo será criar ou entrar em uma sala.</p>
            <button className="secondary-button wide-button" type="button" onClick={handleLogout}>Sair da conta</button>
          </div>
        ) : (
          <div className="access-panel">
            <div className="mode-switch" role="tablist" aria-label="Tipo de acesso">
              <button type="button" role="tab" aria-selected={mode === "login"} className={mode === "login" ? "selected" : ""} onClick={() => { setMode("login"); setFeedback(""); }}>Entrar</button>
              <button type="button" role="tab" aria-selected={mode === "register"} className={mode === "register" ? "selected" : ""} onClick={() => { setMode("register"); setFeedback(""); }}>Criar conta</button>
            </div>
            <form onSubmit={handleSubmit}>
              <label htmlFor="email">E-mail</label>
              <input id="email" type="email" autoComplete="email" value={email} onChange={(event) => setEmail(event.target.value)} required />
              <label htmlFor="password">Senha</label>
              <input id="password" type="password" autoComplete={mode === "register" ? "new-password" : "current-password"} minLength={6} value={password} onChange={(event) => setPassword(event.target.value)} required />
              <button className="primary-button wide-button" type="submit" disabled={busy}>{busy ? "Aguarde..." : mode === "register" ? "Criar minha conta" : "Entrar"}</button>
            </form>
            <div className="auth-divider"><span>ou</span></div>
            <button className="google-button wide-button" type="button" onClick={handleGoogleLogin} disabled={busy}>
              <span className="google-mark" aria-hidden="true">G</span>
              {busy ? "Aguarde..." : "Continuar com Google"}
            </button>
          </div>
        )}
        {feedback && <p className="feedback" role="status">{feedback}</p>}
      </section>
      <footer>UMA EXPERIÊNCIA DE MISTÉRIO E SOBREVIVÊNCIA</footer>
    </main>
  );
}

export default App;
