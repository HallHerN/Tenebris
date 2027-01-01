import { useEffect, useState } from "react";

interface InstallEvent extends Event { prompt: () => Promise<void>; }

// O Android avisa cedo que dá para instalar, às vezes antes de a tela existir.
let pending: InstallEvent | null = null;
window.addEventListener("beforeinstallprompt", (event) => {
  event.preventDefault();
  pending = event as InstallEvent;
});

const installed = () => window.matchMedia("(display-mode: standalone)").matches
  || (navigator as Navigator & { standalone?: boolean }).standalone === true;

export default function InstallApp() {
  const [help, setHelp] = useState(false);
  const [done, setDone] = useState(installed);
  useEffect(() => {
    const finish = () => setDone(true);
    window.addEventListener("appinstalled", finish);
    return () => window.removeEventListener("appinstalled", finish);
  }, []);
  if (done) return null;
  const ios = /iphone|ipad|ipod/i.test(navigator.userAgent);
  async function install() {
    if (!pending) return setHelp((value) => !value);
    const event = pending;
    pending = null;
    await event.prompt();
  }
  return (
    <div className="install-app">
      <button className="secondary-button" type="button" onClick={install}>Instalar app</button>
      {help && (
        <p role="status">{ios
          ? "No iPhone: abra no Safari, toque em Compartilhar e escolha “Adicionar à Tela de Início”."
          : "No Android: abra no Chrome, toque no menu ⋮ e escolha “Instalar app” ou “Adicionar à tela inicial”."}</p>
      )}
    </div>
  );
}
