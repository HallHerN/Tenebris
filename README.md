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
