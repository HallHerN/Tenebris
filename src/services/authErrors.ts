const MESSAGES: Record<string, string> = {
  "auth/email-already-in-use": "Este e-mail já possui uma conta.",
  "auth/invalid-email": "Informe um e-mail válido.",
  "auth/weak-password": "A senha precisa ter pelo menos 6 caracteres.",
  "auth/password-does-not-meet-requirements": "A senha não atende aos requisitos de segurança.",
  "auth/invalid-credential": "E-mail ou senha incorretos.",
  "auth/user-disabled": "Esta conta foi desativada.",
  "auth/too-many-requests": "Muitas tentativas. Aguarde um pouco e tente novamente.",
  "auth/network-request-failed": "Sem conexão. Verifique sua internet e tente novamente.",
  "auth/popup-closed-by-user": "A janela de login foi fechada antes de concluir.",
  "auth/cancelled-popup-request": "A janela de login foi fechada antes de concluir.",
  "auth/popup-blocked": "O navegador bloqueou a janela. Permita pop-ups e tente novamente.",
  "auth/unauthorized-domain": "Este domínio ainda não está autorizado no Firebase Authentication.",
  "auth/account-exists-with-different-credential": "Já existe uma conta com este e-mail usando outro método de acesso.",
  "auth/configuration-not-found": "O Authentication ainda não foi ativado no projeto Firebase.",
  "auth/invalid-api-key": "A chave de API do Firebase está incorreta.",
  "auth/api-key-not-valid.-please-pass-a-valid-api-key.": "A chave de API do Firebase está incorreta.",
  "auth/operation-not-allowed": "Este método de acesso não está habilitado no Firebase.",
};

export function authErrorMessage(error: unknown): string {
  const code = (error as { code?: string } | null)?.code ?? "";
  if (MESSAGES[code]) return MESSAGES[code];
  // Mostra o código para permitir identificar falhas ainda não traduzidas.
  return `Não foi possível concluir. Tente novamente.${code ? ` (${code})` : ""}`;
}
