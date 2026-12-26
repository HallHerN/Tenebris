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

Quem cria a sala é o admin (Mestre) e controla fases e rodadas; os demais entram pelo código. Crie o banco no Firestore e publique o conteúdo de `firestore.rules` em Firestore Database → Regras.

## Rodada no modo Mestre Guia

1. Dia: cada jogador rola o D4; depois compras e discussão, com cronômetro de 5 minutos.
2. Julgamento: votação.
3. Noite: o Mestre chama cada jogador; o Diabo e o Adorador ficam por último. O Mestre aplica cada ação.

Itens e moedas seguem privacidade diferente: as moedas são públicas, o inventário (`rooms/{code}/inventory`) só é visto pelo dono e pelo Mestre.

## Mestre IA

O Mestre automático é um serviço Node em `server/` (Web Service no Render).

- Root Directory: vazio (usa `src/domain` do repositório)
- Build: `npm install --prefix server`
- Start: `npm start --prefix server`
- Variável: `FIREBASE_SERVICE_ACCOUNT` (JSON da chave de serviço; nunca coloque no Git)

No site, defina `VITE_MASTER_URL` com o endereço do serviço para habilitar o modo.
