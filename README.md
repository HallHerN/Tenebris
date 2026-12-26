# Tenebris

## Estrutura atual

- `src/App.tsx` e `src/styles.css`: interface provisória; a identidade visual poderá ser substituída sem alterar as regras.
- `src/domain/game.ts`: tipos centrais de personagens, itens, jogadores, salas e fases.
- `src/domain/validateSetup.ts`: validação das configurações da partida com base nas regras já confirmadas.

## Próximas etapas

1. Construir o fluxo de acesso e autenticação.
2. Criar salas e entrada por código.
3. Implementar o painel do Mestre e a configuração das cartas.
4. Integrar persistência e sincronização multiplayer com backend seguro.

As regras ainda não decididas devem permanecer configuráveis ou pendentes, sem serem presumidas no código.

## Regras consolidadas e segurança

Consulte [REGRAS_E_MIGRACAO_FIRESTORE.md](docs/REGRAS_E_MIGRACAO_FIRESTORE.md) para as regras de jogo confirmadas, o fluxo da rodada, a compra aleatória e a migração obrigatória de privacidade.

**Atenção:** o documento é uma especificação técnica, não um arquivo de regras pronto para publicar. Não cole as regras atuais no Firebase como se já estivessem corrigidas: o inventário ainda está no documento público dos jogadores e precisa ser migrado para dados privados, com sorteio executado no servidor.

## Configuração do Firebase (ambiente local)

1. Crie um projeto no Firebase Console e adicione um aplicativo do tipo Web.
2. Em Authentication → Sign-in method, habilite **E-mail/senha**.
3. Copie os dados de configuração do aplicativo Web.
4. Copie `.env.example` para `.env.local` e preencha as variáveis `VITE_FIREBASE_*`.
5. Execute `npm install` e depois `npm run dev`.

As variáveis `VITE_*` são configurações do cliente e ficam visíveis no navegador. A segurança dos dados do jogo deverá ser garantida pelas regras do Firebase e por operações confiáveis no servidor; nunca confiar no cliente para distribuir papéis secretos ou validar ações decisivas.

Para o login com Google, habilite também o provedor **Google** e adicione o domínio do site em Authentication → Settings → Authorized domains.

O acesso permite criar conta (com nome no jogo), entrar com e-mail e senha ou Google e redefinir a senha. Entrada como convidado ainda será implementada. Sem as variáveis do Firebase, a interface informa que a configuração está pendente em vez de simular um login.

## Salas

Quem cria a sala é o admin (Mestre) e controla fases e rodadas; os demais entram pelo código.
