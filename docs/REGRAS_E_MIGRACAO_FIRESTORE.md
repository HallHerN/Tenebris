# TENEBRIS — regras da partida e migração de segurança

> Estado: especificação consolidada; implementação e testes ainda pendentes. Este documento NÃO substitui as regras atualmente publicadas no Firestore.

## Regras confirmadas

### Loja e inventário
- Comprar é uma ação única: o jogador toca em **Comprar item**, paga exatamente 3 moedas e recebe uma carta sorteada aleatoriamente do conjunto de itens habilitados para a partida.
- O jogador não escolhe o item.
- Cada jogador pode carregar no máximo um item por vez.
- A carta do item deve ter apresentação visual equivalente à carta de personagem.
- O item e os detalhes do inventário são privados: somente o dono e o Mestre podem consultá-los.
- A lista pública da sala pode mostrar nome, estado e moedas, mas nunca item, papel ou informação privada.
- A compra só pode ocorrer durante a janela simultânea de compras e discussão.
- O sorteio, o débito e a gravação do item precisam ser atômicos e executados por backend confiável. O cliente não escolhe nem envia o item sorteado.

### Ciclo de rodada
1. Noite: o Mestre conduz as ações dos personagens com habilidades, em qualquer ordem.
2. Diabo e Adorador são chamados juntos e obrigatoriamente por último; um conhece a identidade do outro.
3. Encerradas as ações, começa o dia e são revelados os resultados da noite, incluindo mortes e ressurreições.
4. Todos os jogadores vivos e aptos rolam o D4; o resultado concede moedas, respeitando o limite de 5.
5. Quando todos terminarem a rolagem, começam simultaneamente compras e discussão.
6. A duração da discussão é definida pelo Mestre na criação da sala. O padrão desejado é 5 minutos, podendo ser menor ou maior conforme a configuração.
7. O cronômetro é autoritativo no servidor, igual para todos e não reinicia nem pausa se alguém desconectar.
8. Ao zerar, a discussão termina e a partida segue para a etapa seguinte definida pelas regras de votação/julgamento e, depois, noite.

### Habilidades citadas
- Anjo: pode escolher um personagem morto para reviver; habilidade utilizável uma única vez por partida.
- Caçador: pode escolher um personagem ativo sem conhecer sua identidade, eliminá-lo durante a noite e a vítima será submetida a julgamento no dia seguinte, conforme o livro básico.
- O Mestre controla a ordem das demais chamadas noturnas, exceto Diabo e Adorador, que ficam sempre por último.
- A identidade dos personagens e as ações noturnas permanecem privadas, exceto o conhecimento mútuo entre Diabo e Adorador.

## Migração obrigatória do Firestore

A estrutura atual da branch não cumpre o segredo dos itens:
- `rooms/{code}/players/{uid}` contém o campo `item`.
- A leitura dessa coleção é permitida aos participantes da sala.
- `Room.tsx` lista `player.item` publicamente.
- `purchaseRoomItem(code, uid, item)` recebe o item escolhido pelo cliente.

As regras do Firestore não oferecem ocultação por campo. A migração deve separar:
- `rooms/{code}/players/{uid}`: dados públicos mínimos (nome, estado, moedas, presença e dados públicos da rodada).
- `rooms/{code}/privatePlayers/{uid}`: inventário e outros dados privados, leitura somente pelo próprio jogador e Mestre.
- `rooms/{code}/roles/{uid}`: papel secreto, leitura somente pelo próprio jogador e Mestre.
- Eventos e ações noturnas: escritos e validados por backend, com leitura filtrada conforme o papel/permissão.
- Sorteio de item, cobrança das moedas, limite de inventário, morte/ressurreição, uso único de habilidades e cronômetro: operações confiáveis no servidor.

## Por que as regras novas ainda não devem ser coladas

Trocar somente `firestore.rules` agora bloquearia partes do cliente atual ou deixaria a informação secreta exposta. Primeiro é necessário migrar os caminhos de leitura/escrita do cliente e implementar as operações confiáveis do backend; depois, atualizar os testes do Emulator Suite e só então publicar as regras.

**Não publique este documento como regras do Firestore.** A versão pronta para colar será entregue após a migração e os testes de segurança.
