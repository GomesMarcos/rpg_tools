# Requirements Document

## Introduction

O Solo RPG Offline App é um aplicativo web mobile-first, instalável como PWA, para jogar RPG solo com dados de seis lados (d6) em qualquer lugar, sem conexão com a internet. As regras derivam de dois materiais de Wyrdlands presentes na raiz do repositório:

- **Classic Roll.pdf**: sistema de exploração e fantasia estranha (2d6, Atributos Físico e Mental, Salvaguarda, combate, fuga, encontros, exploração hexagonal, dungeons, progressão, tesouros, magias e criaturas).
- **VrzzN - Oráculo versão digital.pdf**: oráculo sim/não com 2d6 (dado de resposta e dado de evento) e tabelas D66 (Evento, Palavras Aleatórias, Gerador de NPC, Ganchos de História, Gerador de Clima).

O diretório `backend/` contém ferramentas Python existentes: gerador de títulos de aventura por tema (`adventure_names.py`), gerador de nomes com Faker (`character_names_creator.py`), gerador de mapas hexagonais e dungeons com 2d6 e semente (`map_generator.py`) e renderização SVG de hexágonos (`image_test.py`). Essas ferramentas são a referência funcional para os geradores do app. Como o app deve funcionar sem rede, a lógica é portada para o cliente e o backend Python permanece como ferramenta de desenvolvimento e de geração de dados.

Este documento cobre o PRD funcional, os requisitos de arquitetura, o modelo de dados, o fluxo offline-first e as regras de negócio. Os requisitos de MVP estão separados dos requisitos de fases posteriores na Requirement 17.

### Premissas

- O app é de uso individual (um jogador, uma ou mais campanhas). Cooperativo e multiusuário ficam para um next step, se for necessário.
- Idioma da interface e do conteúdo: português do Brasil.
- Os conteúdos de Classic Roll e VrzzN pertencem a Wyrdlands. A inclusão das tabelas no app depende de a licença do material permitir; a Requirement 16 trata desse ponto.
- Sincronização e backup em nuvem são opcionais e não bloqueiam nenhum fluxo de jogo.

## Glossary

- **App**: o aplicativo web PWA Solo RPG Offline App.
- **Service_Worker**: script do navegador que intercepta requisições e serve recursos em cache.
- **Armazenamento_Local**: banco de dados no dispositivo (IndexedDB) onde o App guarda todos os dados do jogador.
- **Motor_de_Dados**: módulo que gera números aleatórios para d6, 2d6, 3d6, d66 e variações.
- **Rolagem**: resultado de uma operação do Motor_de_Dados, com dados individuais, modificadores, total e carimbo de data e hora.
- **D66**: rolagem de dois d6 em que o primeiro dado é a dezena e o segundo é a unidade (valores 11 a 66).
- **Oráculo**: módulo que responde perguntas de sim ou não conforme as regras do VrzzN.
- **Dado_de_Resposta**: primeiro d6 do Oráculo; 1 a 3 significa NÃO e 4 a 6 significa SIM.
- **Dado_de_Evento**: segundo d6 do Oráculo; quando igual ao Dado_de_Resposta, ocorre um Evento.
- **Evento**: acontecimento narrativo obtido na tabela Evento D66.
- **Tabela_Aleatória**: tabela de conteúdo indexada por d6, 2d6 ou D66, com faixas de resultado.
- **Personagem**: ficha do jogador com Atributos (Físico, Mental), Salvaguarda (SV), Pontos de Vida (PV), Habilidade, Arma, Proteção, Classe, Nível e XP.
- **Atributo_Modificador**: modificador de -2 a +2 derivado de uma rolagem 2d6 de Atributo.
- **Salvaguarda (SV)**: valor-alvo de um teste de 2d6 para evitar um perigo grave.
- **Teste**: rolagem 2d6 mais Atributo_Modificador comparada com uma Dificuldade.
- **Dificuldade**: valor-alvo de um Teste (Normal 7, Difícil 10, Extremo 12) ou valor aleatório.
- **Campanha**: conjunto de Personagens, Expedições, Mapas, NPCs, Diário e configurações de um jogo.
- **Expedição**: período de jogo entre a partida de um local seguro e o retorno a um local seguro.
- **Recursos**: contador de suprimentos da Expedição; valores menores são melhores.
- **Mapa_Hexagonal**: mapa de ermos gerado hex a hex, em que cada hex representa 10 km.
- **Mapa_de_Dungeon**: mapa de áreas (salas, passagens, bifurcações) gerado conforme o jogador explora.
- **Semente**: inteiro que inicializa o Motor_de_Dados para reproduzir uma sequência de rolagens.
- **Diário**: registro cronológico de Rolagens, respostas do Oráculo, Eventos e anotações do jogador.
- **Combate**: modo de jogo com Iniciativa, rodadas, ataques, dano e estabilização.
- **Gerador_de_NPC**: módulo que monta um NPC a partir das tabelas do VrzzN.
- **Fila_de_Sincronização**: lista de alterações locais pendentes de envio a um serviço remoto.
- **Serviço_Remoto**: serviço opcional de backup e sincronização.
- **Backup_Local**: arquivo JSON exportado e importado pelo jogador.

## Requirements

### Requirement 1: Instalação e funcionamento offline

**User Story:** Como jogador, quero instalar o App no celular e usá-lo sem conexão, para jogar em qualquer lugar.

#### Acceptance Criteria

1. WHEN o jogador abre o App com conexão pela primeira vez, THE Service_Worker SHALL armazenar em cache todos os recursos estáticos e todas as Tabelas_Aleatórias necessárias para o MVP.
2. WHILE o dispositivo não tem conexão, THE App SHALL disponibilizar todas as funções do MVP, exceto a sincronização com o Serviço_Remoto.
3. WHEN o jogador abre o App após a primeira carga, THE App SHALL exibir a tela inicial em até 2 segundos em um dispositivo móvel de referência sem conexão.
4. THE App SHALL atender aos critérios de instalação de PWA, incluindo manifesto com nome, ícones e modo de exibição standalone.
5. WHEN uma nova versão do App é publicada e o dispositivo tem conexão, THE Service_Worker SHALL baixar a nova versão em segundo plano e solicitar ao jogador a confirmação para atualizar.
6. IF o carregamento de um recurso falha por falta de conexão, THEN THE App SHALL usar a versão em cache e manter o jogo utilizável.

### Requirement 2: Interface mobile-first

**User Story:** Como jogador, quero uma interface pensada para o celular, para operar o App com uma mão durante a sessão.

#### Acceptance Criteria

1. THE App SHALL renderizar todas as telas sem rolagem horizontal em larguras de viewport de 320 px a 1280 px.
2. THE App SHALL dimensionar todos os alvos de toque com no mínimo 44 por 44 pixels CSS.
3. THE App SHALL posicionar as ações principais de rolagem na metade inferior da tela em viewports de largura até 480 px.
4. THE App SHALL oferecer tema claro e tema escuro e SHALL aplicar o tema do sistema por padrão.
5. THE App SHALL atender ao contraste mínimo de 4,5:1 para texto comum, conforme WCAG 2.1 AA.
6. WHERE o jogador ativa a opção de reduzir animações, THE App SHALL exibir o resultado dos dados sem animação.

### Requirement 3: Motor de dados

**User Story:** Como jogador, quero rolar d6, 2d6, 3d6 e D66 no App, para substituir dados físicos.

#### Acceptance Criteria

1. WHEN o jogador solicita uma rolagem de 1d6, 2d6 ou 3d6, THE Motor_de_Dados SHALL produzir cada dado com distribuição uniforme entre 1 e 6.
2. WHEN o jogador solicita um D66, THE Motor_de_Dados SHALL produzir a dezena com o primeiro dado e a unidade com o segundo dado, resultando em um valor entre 11 e 66.
3. WHEN o jogador solicita uma rolagem com vantagem (Mais Fácil ou Mais Difícil), THE Motor_de_Dados SHALL rolar 3d6, descartar o menor dado (Mais Difícil) ou o maior dado (Mais Fácil) e somar os dois restantes, conforme Classic Roll.
4. WHEN uma rolagem é concluída, THE Motor_de_Dados SHALL registrar cada dado individual, os modificadores, o total e o carimbo de data e hora na Rolagem.
5. WHERE o jogador informa uma Semente, THE Motor_de_Dados SHALL produzir a mesma sequência de Rolagens para a mesma Semente.
6. THE Motor_de_Dados SHALL usar uma fonte de números aleatórios do navegador (`crypto.getRandomValues`) quando nenhuma Semente é informada.
7. WHERE o jogador ativa a entrada manual de dados, THE App SHALL aceitar valores de 1 a 6 digitados pelo jogador para cada dado físico rolado.
8. IF o jogador digita um valor fora do intervalo de 1 a 6 na entrada manual, THEN THE App SHALL rejeitar o valor e exibir uma mensagem de erro indicando o intervalo válido.

### Requirement 4: Oráculo VrzzN

**User Story:** Como jogador, quero fazer perguntas de sim ou não ao Oráculo, para decidir o que acontece na aventura sem um mestre.

#### Acceptance Criteria

1. WHEN o jogador consulta o Oráculo, THE Oráculo SHALL rolar dois d6 distintos, um como Dado_de_Resposta e outro como Dado_de_Evento.
2. WHEN o Dado_de_Resposta resulta em 1, 2 ou 3, THE Oráculo SHALL responder NÃO.
3. WHEN o Dado_de_Resposta resulta em 4, 5 ou 6, THE Oráculo SHALL responder SIM.
4. WHEN o Dado_de_Resposta e o Dado_de_Evento mostram o mesmo número, THE Oráculo SHALL disparar um Evento rolando um D66 na tabela Evento.
5. WHEN o Dado_de_Resposta e o Dado_de_Evento mostram números diferentes, THE Oráculo SHALL responder sem disparar Evento.
6. WHEN o Oráculo conclui uma consulta, THE App SHALL salvar no Diário o texto da pergunta, os dois dados, a resposta e o Evento, quando houver.
7. WHERE o jogador informa um texto de pergunta, THE App SHALL associar o texto à consulta; quando o jogador não informa texto, THE App SHALL registrar a consulta sem pergunta.
8. FOR ALL pares de dados (r, e) com r e e entre 1 e 6, THE Oráculo SHALL responder SIM se e somente se r for maior ou igual a 4 e SHALL disparar Evento se e somente se r for igual a e.

### Requirement 5: Tabelas aleatórias e geradores D66

**User Story:** Como jogador, quero consultar as tabelas do VrzzN, para obter ideias de eventos, palavras, NPCs, ganchos e clima.

#### Acceptance Criteria

1. THE App SHALL disponibilizar offline a tabela Evento D66, a tabela Palavras Aleatórias (colunas 1-2, 3-4 e 5-6), o Gerador de NPC, os Ganchos de História e o Gerador de Clima.
2. WHEN o jogador rola em uma Tabela_Aleatória D66, THE App SHALL exibir o D66 obtido e a entrada correspondente da tabela.
3. WHEN o jogador rola em Palavras Aleatórias, THE App SHALL rolar 1d6 para escolher a coluna e um D66 para escolher a palavra, e SHALL exibir a palavra.
4. WHERE o jogador solicita várias palavras (por padrão 3, como em Classic Roll para anomalias), THE App SHALL rolar a quantidade solicitada e exibir todas as palavras.
5. WHEN o jogador solicita um NPC, THE Gerador_de_NPC SHALL rolar um D66 em cada tabela: Modificador, Papel, Intenção, Desejo/Objetivo, Reação Inicial e Humor, e SHALL exibir os seis resultados.
6. WHEN o jogador solicita um gancho de história, THE App SHALL rolar um D66 em Assunto e um D66 em Acontecimento e SHALL exibir a combinação.
7. THE App SHALL cobrir todos os 36 valores D66 válidos (11 a 66) em cada tabela D66, incluindo faixas de dois valores consecutivos.
8. WHEN o jogador salva o resultado de um gerador, THE App SHALL criar uma entrada no Diário com os valores rolados e o texto resultante.
9. IF um valor rolado não tem entrada na Tabela_Aleatória, THEN THE App SHALL exibir uma mensagem de erro e SHALL registrar o valor no log local de diagnóstico.

### Requirement 6: Criação de personagem

**User Story:** Como jogador, quero criar um personagem seguindo as regras de Classic Roll, para começar a jogar rapidamente.

#### Acceptance Criteria

1. WHEN o jogador inicia a criação de personagem, THE App SHALL conduzir os 8 passos de Classic Roll em ordem: Atributos, Salvaguarda, Pontos de Vida, Habilidade, Arma, Proteção, Classe e Nome.
2. WHEN o App rola um Atributo, THE App SHALL rolar 2d6 e converter o total em Atributo_Modificador: 2 vale -2; 3 a 4 valem -1; 5 a 9 valem 0; 10 a 11 valem +1; 12 vale +2.
3. THE App SHALL definir a Salvaguarda inicial do Personagem em 9.
4. WHEN o App determina os PV iniciais, THE App SHALL rolar 1d6, somar o Atributo_Modificador de Físico e aplicar o mínimo de 1 PV.
5. WHEN o jogador pede Arma aleatória, THE App SHALL rolar 1d6 na tabela de armas (Adaga, Espada, Machado, Lança, Arco + 4d6 flechas, Porrete ou Bastão).
6. WHEN o jogador pede Proteção aleatória, THE App SHALL rolar 2d6 e definir a Classe de Armadura: 2 a 4 valem 6; 5 a 9 valem 7; 10 a 11 valem 8; 12 vale 9.
7. THE App SHALL oferecer as 11 Habilidades de Classic Roll para escolha, cada uma com sua versão Aprimorada.
8. THE App SHALL oferecer as Classes Especialista, Combatente e Usuário de Magia, com as capacidades de cada uma por nível.
9. WHERE a Classe escolhida é Usuário de Magia, THE App SHALL atribuir 2 magias iniciais, escolhidas pelo jogador ou rolagem aleatória.
10. WHERE a Habilidade escolhida é Conjuração Caótica, THE App SHALL atribuir ao Personagem 1 magia aleatória.
11. WHEN o jogador conclui a criação, THE App SHALL salvar o Personagem no Armazenamento_Local.
12. IF o jogador tenta concluir a criação sem informar nome, THEN THE App SHALL exibir mensagem de erro e SHALL manter a ficha em edição.
13. WHERE o jogador ativa o gerador de nomes, THE App SHALL sugerir nomes a partir de listas embarcadas de nomes e sobrenomes dos locais fr_FR, it_IT, en e pt_BR.

### Requirement 7: Ficha de personagem e estado

**User Story:** Como jogador, quero acompanhar PV, SV, equipamento e Recursos na ficha, para jogar sem papel.

#### Acceptance Criteria

1. THE App SHALL exibir na ficha: nome, Classe, Nível, XP, Físico, Mental, PV atuais e máximos, SV, Habilidade, Arma, Proteção, CA, equipamento, magias e moedas (PO).
2. WHEN o jogador altera um valor da ficha, THE App SHALL salvar a alteração no Armazenamento_Local em até 1 segundo.
3. WHILE os PV atuais do Personagem são iguais ou menores que 0 e maiores que o valor negativo igual ao Nível, THE App SHALL exibir o estado Inconsciente.
4. WHEN os PV do Personagem atingem um valor negativo igual ao Nível, THE App SHALL marcar o Personagem como Morto.
5. WHEN o jogador marca um Personagem como Morto, THE App SHALL bloquear a edição de PV e SHALL manter a ficha disponível para consulta.
6. WHERE o jogador possui mais de um Personagem, THE App SHALL permitir alternar o Personagem ativo da Campanha.

### Requirement 8: Testes, Salvaguarda e Reação

**User Story:** Como jogador, quero resolver Testes, Salvaguardas, Reação e Moral pelo App, para aplicar as regras sem consultar o livro.

#### Acceptance Criteria

1. WHEN o jogador realiza um Teste, THE App SHALL rolar 2d6, somar o Atributo_Modificador escolhido e os modificadores informados, e comparar o total com a Dificuldade.
2. WHEN o total de um Teste é igual ou maior que a Dificuldade, THE App SHALL informar Sucesso.
3. WHEN o total de um Teste é menor que a Dificuldade, THE App SHALL informar Falha.
4. WHERE o jogador escolhe Dificuldade Aleatória, THE App SHALL rolar 2d6 e usar o total como Dificuldade.
5. WHEN o jogador realiza uma Salvaguarda, THE App SHALL rolar 2d6 e informar Sucesso quando o total for igual ou maior que a SV do Personagem.
6. WHEN o jogador pede uma Reação, THE App SHALL rolar 2d6, somar o Mental do Personagem e exibir a faixa: 2 Enfurecida; 3 a 5 Hostil; 6 a 8 Cautelosa; 9 a 11 Receptiva; 12 ou mais Amigável.
7. WHEN o jogador pede um teste de Moral, THE App SHALL rolar 2d6 e informar manutenção quando o total for menor ou igual à Moral, usando Moral 6 quando nenhum valor é informado.
8. WHEN um teste de Moral falha, THE App SHALL rolar 1d6 e exibir: 1 a 3, todo o grupo abandona a situação; 4 a 6, metade do grupo abandona a situação.
9. WHEN o jogador aplica Intimidação, THE App SHALL subtrair o Mental do Personagem da Moral do alvo antes do teste.
10. WHEN o jogador pede um teste de surpresa, THE App SHALL rolar 1d6 por lado e marcar como Surpreendido o lado com resultado 1 ou 2.
11. WHEN o jogador pede a Distância de um encontro, THE App SHALL rolar 2d6 e consultar a coluna Ermos ou Dungeon conforme o ambiente atual.

### Requirement 9: Combate

**User Story:** Como jogador, quero conduzir combates rodada a rodada, para resolver lutas rapidamente.

#### Acceptance Criteria

1. WHEN o jogador inicia um Combate, THE App SHALL rolar 1d6 para cada lado e definir que o lado com menor resultado age primeiro na primeira rodada.
2. WHEN a primeira rodada termina, THE App SHALL alternar a ordem de ação dos lados a cada rodada seguinte.
3. IF os dois lados empatam na Iniciativa, THEN THE App SHALL marcar a primeira rodada como simultânea e SHALL fazer os Personagens agirem primeiro a partir da segunda rodada.
4. WHEN o jogador realiza um ataque, THE App SHALL rolar 2d6, somar o Físico e os bônus aplicáveis, e informar acerto quando o total for igual ou maior que a CA do alvo.
5. WHERE a Classe do Personagem é Combatente, THE App SHALL somar o Bônus de Ataque do Nível (+1 nos níveis 1-2, +2 nos 3-4, +3 nos 5-6 e +4 nos 7-8).
6. WHERE o ataque usa a arma escolhida em Especialização em Arma, THE App SHALL somar +1 (+2 na versão Aprimorada) à rolagem de ataque.
7. WHEN um ataque acerta, THE App SHALL rolar o dano: 1d3 para Arma Improvisada, 1d6 para Arma Comum, 2d6 para Arma Extraordinária.
8. WHERE a Classe é Especialista e o alvo está desprevenido, distraído, vulnerável ou incapaz de reagir, THE App SHALL somar o Dano Adicional do Nível (+1d6 nos níveis 1-2, +2d6 nos 3-4, +3d6 nos 5-6 e +4d6 nos 7-8) uma vez por Combate.
9. WHEN os PV de um Personagem chegam a 0, THE App SHALL marcar o Personagem como Inconsciente e SHALL realizar uma Salvaguarda ao final de cada rodada.
10. WHEN a Salvaguarda de um Personagem Inconsciente tem Sucesso, THE App SHALL marcar o Personagem como Estabilizado.
11. WHEN a Salvaguarda de um Personagem Inconsciente falha, THE App SHALL reduzir 1 PV e SHALL repetir a Salvaguarda ao final da rodada seguinte.
12. WHEN um Personagem Estabilizado sofre dano e permanece com 0 PV ou menos, THE App SHALL remover o estado Estabilizado.
13. WHEN o jogador declara a fuga, THE App SHALL rolar 2d6, somar os modificadores de situação informados e exibir: 2 a 5 Falha; 6 a 8 Escapa com custo; 9 a 11 Escapa; 12 ou mais Escapa com vantagem.
14. WHEN o resultado da fuga é Escapa com custo ou Escapa com vantagem, THE App SHALL rolar 1d6 na tabela de Consequência ou Benefício correspondente.
15. THE App SHALL manter o estado do Combate (rodada, lado ativo, PV dos oponentes) no Armazenamento_Local, de modo que o Combate continue após fechar e reabrir o App.

### Requirement 10: Exploração hexagonal e Recursos

**User Story:** Como jogador, quero explorar os ermos hex a hex com geração automática, para viajar e descobrir lugares sem preparar um mapa.

#### Acceptance Criteria

1. WHEN o jogador inicia uma região, THE App SHALL definir o terreno do hex inicial por escolha ou rolagem 1d6 (Planície, Floresta, Pântano, Montanha, Colina, Deserto) e SHALL gerar os 6 hex vizinhos a partir do hex superior em sentido horário.
2. WHEN o jogador avança para um hex desconhecido, THE App SHALL rolar 2d6 na tabela do terreno de referência e SHALL marcar o novo terreno no Mapa_Hexagonal.
3. THE App SHALL exibir o Mapa_Hexagonal como SVG com um ícone por terreno, com pan e zoom por gestos de toque.
4. WHEN o jogador define o terreno e o tipo de caminho, THE App SHALL informar o deslocamento diário: Planícies 4 hex; Colinas, Florestas e Desertos 2 hex; Montanhas e Pântanos 1 hex; Estradas e trilhas conhecidas +1 hex.
5. WHEN o jogador registra a passagem de um dia, THE App SHALL realizar 2 verificações de Encontro com 1d6: Planícies em 1; Colinas, Florestas e Desertos em 1 a 2; Montanhas e Pântanos em 1 a 3.
6. WHEN uma verificação de Encontro resulta em encontro, THE App SHALL rolar 2d6 na tabela Descobertas dos Ermos (2 Anomalia; 3 Cidade; 4-5 Ruína; 6-8 Criatura; 9-10 NPC; 11 Perigo; 12 Recurso).
7. WHEN o jogador encerra o dia, THE App SHALL rolar 1d6 e aumentar Recursos em 1 quando o resultado for igual ou menor que o valor atual de Recursos.
8. WHEN o jogador encerra o dia com descanso ininterrupto, THE App SHALL somar 1 PV a cada Personagem ferido; WHEN o descanso é um dia inteiro sem atividade exaustiva, THE App SHALL somar 2 PV.
9. IF o descanso é interrompido por combate, fuga, viagem ou atividade exaustiva, THEN THE App SHALL registrar recuperação de 0 PV para aquele período.
10. THE App SHALL salvar cada hex gerado (coordenada, terreno, características e anotações) no Armazenamento_Local.
11. FOR ALL Mapas_Hexagonais gerados com a mesma Semente e a mesma sequência de movimentos, THE App SHALL gerar os mesmos terrenos (propriedade de reprodutibilidade).

### Requirement 11: Exploração de dungeons

**User Story:** Como jogador, quero explorar dungeons geradas aos poucos, para jogar locais fechados sem preparação.

#### Acceptance Criteria

1. WHEN o jogador avança por um caminho desconhecido, THE App SHALL rolar 2d6 em Estrutura (2 Fim; 3 Acesso Vertical; 4-5 Passagem; 6-8 Sala; 9-10 Passagem; 11 Bifurcação; 12 Área Incomum).
2. WHEN a Estrutura é Sala, Passagem ou Área Incomum, THE App SHALL rolar 1d6 para Tamanho (1-2 Pequena; 3-5 Média; 6 Grande) e registrar o tempo (1 turno, ou 2 turnos para Grande).
3. WHEN a Estrutura é Sala ou Área Incomum, THE App SHALL rolar 1d6 para o número de novas saídas (1-2 zero; 3-5 uma; 6 duas).
4. WHEN a Estrutura é Bifurcação, THE App SHALL rolar 1d6 para o número de novos caminhos (1-4 dois; 5-6 três).
5. WHEN a Estrutura exige conteúdo, THE App SHALL rolar 2d6 em Conteúdo da Área (2 Anomalia; 3-4 Tesouro ou Recurso; 5 Perigo; 6-8 Vazio; 9-10 Vestígio ou Pista; 11 Criatura; 12 Dois Conteúdos).
6. WHEN o conteúdo é Tesouro ou Recurso, THE App SHALL rolar 1d6 na tabela correspondente e SHALL remeter às tabelas de Moedas, Tesouros Comuns ou Itens Mágicos quando indicado.
7. WHEN o jogador completa 6 turnos na dungeon, THE App SHALL realizar uma rolagem de Recursos.
8. THE App SHALL exibir o Mapa_de_Dungeon como grafo de áreas conectadas e SHALL salvar cada área no Armazenamento_Local.
9. WHEN uma Passagem termina, THE App SHALL rolar novamente em Estrutura para continuar aquele caminho.

### Requirement 12: Progressão, tesouro e entre expedições

**User Story:** Como jogador, quero registrar XP, tesouros e preparação de expedições, para evoluir meu personagem entre as aventuras.

#### Acceptance Criteria

1. WHEN o jogador registra criaturas superadas, THE App SHALL calcular 10 XP por Dado de Vida da criatura.
2. WHEN o jogador registra um tesouro levado a um local seguro, THE App SHALL calcular 1 XP por PO recuperada.
3. WHEN o jogador registra uma descoberta, THE App SHALL oferecer os valores de XP: 20 (informação menor), 50 (nova possibilidade), 100 (altera os rumos da expedição) e 200 (altera significativamente a campanha).
4. WHEN o jogador conclui uma Expedição, THE App SHALL somar o XP da Expedição, dividir igualmente entre os Personagens participantes e descartar o resto.
5. WHEN o XP acumulado de um Personagem atinge o limite do próximo Nível (1.000, 2.000, 4.000, 8.000, 16.000, 32.000 e 64.000 XP para os níveis 2 a 8), THE App SHALL oferecer a subida de nível.
6. WHEN o Personagem sobe de nível, THE App SHALL rolar 1d6 e somar o resultado aos PV máximos.
7. WHEN o Personagem sobe para um Nível par, THE App SHALL reduzir a SV em 1 até o mínimo de 5 e SHALL oferecer escolha entre nova Habilidade e aprimoramento de Habilidade existente.
8. WHERE a Classe é Usuário de Magia, THE App SHALL oferecer 1 nova magia a cada subida de nível.
9. WHEN o jogador prepara uma Expedição a partir da segunda, THE App SHALL oferecer Preparação Básica (300 PO, Recursos 3), Planejada (600 PO, Recursos 2) ou Completa (1.000 PO, Recursos 1) e SHALL debitar o valor das moedas do grupo.
10. IF o grupo não possui PO suficientes para a preparação escolhida, THEN THE App SHALL recusar a escolha e SHALL exibir o saldo disponível.
11. WHEN o jogador pede um tesouro, THE App SHALL rolar nas tabelas de Moedas, Tesouros Comuns ou Itens Mágicos de Classic Roll e SHALL adicionar o resultado ao inventário.

### Requirement 13: Magias e Caos Mágico

**User Story:** Como jogador, quero conjurar magias com as regras de Classic Roll, para usar Contato com o Caos nas aventuras.

#### Acceptance Criteria

1. WHEN o jogador conjura uma magia, THE App SHALL exigir a escolha de um efeito e uma dificuldade da descrição da magia e SHALL rolar 2d6 mais Mental.
2. WHERE a Classe é Usuário de Magia, THE App SHALL somar o Nível à rolagem de conjuração.
3. WHEN o total da conjuração é igual ou maior que a dificuldade escolhida, THE App SHALL informar a magia como conjurada.
4. WHEN o resultado natural dos 2d6 está dentro da faixa de Contato com o Caos da magia (por padrão 2 a 4), THE App SHALL rolar na tabela Caos Mágico, independentemente do sucesso da conjuração.
5. WHERE a Classe é Usuário de Magia, THE App SHALL somar o Nível ao resultado da tabela Caos Mágico.
6. WHEN o jogador insiste em conjurar a mesma magia após uma falha, THE App SHALL aumentar em 1 o limite superior da faixa de Contato com o Caos a cada tentativa consecutiva, até o máximo de 2 a 12.
7. WHEN a conjuração tem sucesso ou o jogador desiste, THE App SHALL restaurar a faixa de Contato com o Caos da magia ao valor normal.

### Requirement 14: Diário e Campanhas

**User Story:** Como jogador, quero um diário automático da sessão, para retomar a história depois.

#### Acceptance Criteria

1. THE App SHALL permitir criar, renomear, abrir e excluir Campanhas.
2. WHEN o jogador executa uma Rolagem, uma consulta ao Oráculo ou um gerador, THE App SHALL oferecer salvar o resultado no Diário da Campanha ativa.
3. THE App SHALL permitir ao jogador adicionar, editar e excluir anotações de texto no Diário.
4. THE App SHALL exibir as entradas do Diário em ordem cronológica, com busca por texto e filtro por tipo (Oráculo, Rolagem, Evento, NPC, Anotação, Combate).
5. WHERE o jogador usa o gerador de títulos de aventura, THE App SHALL gerar títulos com os temas fantasia, mistério e sci-fi, respeitando o gênero gramatical, conforme `backend/adventure_names.py`.
6. WHEN o jogador exclui uma Campanha, THE App SHALL solicitar confirmação e SHALL excluir os dados vinculados à Campanha.
7. IF o jogador cancela a confirmação de exclusão, THEN THE App SHALL manter todos os dados da Campanha sem alteração.

### Requirement 15: Persistência, backup e sincronização opcional

**User Story:** Como jogador, quero que meus dados fiquem salvos no aparelho e possam ser exportados, para não perder minha campanha.

#### Acceptance Criteria

1. THE App SHALL gravar todos os dados de Campanha, Personagem, mapas e Diário no Armazenamento_Local.
2. WHEN o jogador exporta um Backup_Local, THE App SHALL gerar um arquivo JSON com versão de esquema e todos os dados da Campanha selecionada.
3. WHEN o jogador importa um Backup_Local válido, THE App SHALL restaurar a Campanha e SHALL pedir ao jogador que escolha entre substituir ou criar uma cópia quando já existir uma Campanha com o mesmo identificador.
4. IF o arquivo importado tem JSON inválido ou versão de esquema desconhecida, THEN THE App SHALL rejeitar o arquivo, exibir mensagem de erro descritiva e manter os dados atuais sem alteração.
5. FOR ALL Campanhas válidas, exportar e depois importar o Backup_Local SHALL produzir uma Campanha equivalente à original (propriedade de ida e volta).
6. WHEN o esquema de dados muda em uma nova versão do App, THE App SHALL migrar os dados existentes para o novo esquema sem perda de dados.
7. IF o Armazenamento_Local atinge a cota do navegador, THEN THE App SHALL informar o jogador, manter os dados já gravados e oferecer exportação de Backup_Local.
8. WHEN o App é aberto, THE App SHALL solicitar armazenamento persistente ao navegador (`navigator.storage.persist`).
9. WHERE o jogador ativa a sincronização, THE App SHALL registrar cada alteração local na Fila_de_Sincronização.
10. WHERE a sincronização está ativa AND o dispositivo recupera a conexão, THE App SHALL enviar a Fila_de_Sincronização ao Serviço_Remoto em ordem cronológica.
11. IF o envio de uma alteração ao Serviço_Remoto falha, THEN THE App SHALL manter a alteração na Fila_de_Sincronização e SHALL repetir o envio com intervalo crescente.
12. IF a mesma entidade foi alterada localmente e no Serviço_Remoto, THEN THE App SHALL preservar as duas versões e SHALL solicitar ao jogador a escolha da versão a manter.
13. WHILE o dispositivo não tem conexão, THE App SHALL manter a sincronização suspensa e SHALL permitir todas as funções de jogo.

### Requirement 16: Conteúdo, licença e reutilização do backend

**User Story:** Como mantenedor, quero que o conteúdo das regras e os geradores do backend sejam reaproveitados com segurança, para evitar retrabalho e problemas de licença.

#### Acceptance Criteria

1. THE App SHALL armazenar as Tabelas_Aleatórias e dados de regras em arquivos de dados versionados (JSON), separados do código.
2. THE App SHALL referenciar a origem de cada tabela (Classic Roll ou VrzzN, com página) nos metadados do arquivo de dados.
3. THE App SHALL exibir a atribuição "Por Wyrdlands" e a menção às obras Classic Roll e VrzzN na tela Sobre.
4. THE App SHALL reproduzir em português os algoritmos de `map_generator.py` (terreno por 2d6, tabelas de adjacência, Semente) no código cliente, sem depender de chamadas ao backend Python.
5. WHEN o mantenedor executa o script de exportação de dados, THE backend SHALL gerar os arquivos JSON de tabelas usados pelo App.
6. IF a licença dos PDFs não autoriza redistribuir o texto das tabelas, THEN THE App SHALL permitir que o jogador importe seu próprio arquivo de tabelas em JSON, no formato documentado, e SHALL funcionar com os dados importados.
7. THE App SHALL funcionar sem o diretório `backend/venv`, sem o arquivo `backend/.env` e sem qualquer variável de ambiente do backend.

### Requirement 17: Escopo por fase e requisitos não funcionais

**User Story:** Como mantenedor, quero fases claras e metas de qualidade, para entregar o MVP e evoluir com segurança.

#### Acceptance Criteria

1. THE App SHALL entregar no MVP: Requirements 1 a 8, 14, 15 (itens 1 a 8) e 16.
2. THE App SHALL entregar na Fase 2: Requirements 9, 10, 11, 12 e 13.
3. THE App SHALL entregar na Fase 3: sincronização com o Serviço_Remoto (Requirement 15, itens 9 a 13), criaturas (Criatuário) e geração de ilustrações de mapa em SVG por tema.
4. WHEN o jogador executa uma rolagem, THE App SHALL exibir o resultado em até 100 ms em um dispositivo móvel de referência.
5. THE App SHALL manter o tamanho dos recursos iniciais em cache abaixo de 5 MB, sem contar imagens opcionais.
6. THE App SHALL funcionar nas duas últimas versões estáveis dos navegadores Chrome, Firefox e Safari, em Android e iOS.
7. THE App SHALL manter todos os dados do jogador no dispositivo e SHALL enviar dados ao Serviço_Remoto somente quando o jogador ativa a sincronização.
8. THE App SHALL expor todos os controles por rótulos acessíveis a leitores de tela (atributos ARIA ou rótulos nativos).
9. THE App SHALL registrar em log local de diagnóstico os erros de execução, sem enviar o log a servidores.
10. THE App SHALL cobrir com testes automatizados as regras de Requirements 3, 4, 6, 8, 9, 12 e 15, incluindo as propriedades indicadas nos critérios.
