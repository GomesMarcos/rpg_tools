/** Bundled Classic Roll data for the simple character sheet (UI text in pt-BR). */

export interface AbilityData {
  id: string;
  name: string;
  description: string;
  improved: string;
}

export const ABILITIES: readonly AbilityData[] = [
  {
    id: 'weapon-specialization',
    name: 'Especialização em Arma',
    description:
      'Escolha uma arma específica. Em rolagens de ataque com essa arma, receba +1 no resultado. O bônus não altera o dano.',
    improved: 'O bônus nas rolagens de ataque com a arma escolhida passa para +2.',
  },
  {
    id: 'lockpicking',
    name: 'Arrombamento',
    description:
      'Treinamento para abrir fechaduras, desarmar mecanismos e manipular dispositivos. Receba +1 nas rolagens relacionadas.',
    improved: 'O bônus nas rolagens relacionadas a essa habilidade passa para +2.',
  },
  {
    id: 'alchemy',
    name: 'Alquimia',
    description:
      'Conhecimento sobre substâncias e processos alquímicos. Colete ingredientes e produza preparados alquímicos.',
    improved: 'Conhecimentos alquímicos avançados: receba +2 nas rolagens relacionadas a Alquimia.',
  },
  {
    id: 'chaotic-casting',
    name: 'Conjuração Caótica',
    description:
      'Escolha uma magia aleatoriamente e conjure-a normalmente. Cada conjuração causa um Contato com o Caos.',
    improved: 'Escolha uma segunda magia aleatoriamente. Você passa a conhecer e conjurar ambas.',
  },
  {
    id: 'sensitive',
    name: 'Sensitivo',
    description:
      'Percepção incomum para fenômenos sobrenaturais. Receba +1 nas rolagens para perceber, identificar ou interpretar esses fenômenos.',
    improved: 'O bônus nas rolagens relacionadas a essa habilidade passa para +2.',
  },
  {
    id: 'medicine',
    name: 'Medicina',
    description:
      'Treinamento para tratar ferimentos, doenças e outras condições físicas. Receba +1 ao diagnosticar ou tratar.',
    improved: 'O bônus nas rolagens relacionadas a essa habilidade passa para +2.',
  },
  {
    id: 'languages',
    name: 'Idiomas',
    description:
      'Facilidade com idiomas. Escolha um idioma adicional e receba +1 nas rolagens para compreender idiomas e escritas desconhecidos.',
    improved: 'Escolha outro idioma adicional. O bônus nas rolagens passa para +2.',
  },
  {
    id: 'stealth',
    name: 'Furtividade',
    description:
      'Treinamento para se mover sem ser percebido e esconder-se. Receba +1 nas rolagens para agir furtivamente.',
    improved: 'O bônus nas rolagens relacionadas a essa habilidade passa para +2.',
  },
  {
    id: 'preparedness',
    name: 'Preparo',
    description:
      'Uma vez por expedição, declare que trouxe um equipamento comum que não havia sido anotado, se for razoável carregá-lo.',
    improved: 'Você pode utilizar essa habilidade duas vezes por expedição.',
  },
  {
    id: 'craft',
    name: 'Ofício',
    description:
      'Treinamento em um ofício específico escolhido por você. Receba +1 nas rolagens relacionadas e fabrique, repare ou adapte itens do ofício.',
    improved: 'O bônus nas rolagens relacionadas ao seu ofício passa para +2.',
  },
  {
    id: 'scout',
    name: 'Batedor',
    description:
      'Experiência em regiões selvagens: rastros, água, plantas, clima e acampamento. Receba +1 nas rolagens relacionadas.',
    improved:
      'O bônus passa para +2 e você interpreta com maior precisão rastros, recursos naturais e outros sinais do ambiente.',
  },
];

export interface CharacterClassData {
  id: string;
  name: string;
  description: string;
  /** Capability progression by level range. */
  progression: readonly { levels: string; value: string }[];
}

export const CHARACTER_CLASSES: readonly CharacterClassData[] = [
  {
    id: 'specialist',
    name: 'Especialista',
    description:
      'Uma vez por combate, ao acertar um alvo desprevenido, distraído, vulnerável ou incapaz de reagir, adicione o Dano Adicional ao dano causado.',
    progression: [
      { levels: '1-2', value: '+1d6' },
      { levels: '3-4', value: '+2d6' },
      { levels: '5-6', value: '+3d6' },
      { levels: '7-8', value: '+4d6' },
    ],
  },
  {
    id: 'fighter',
    name: 'Combatente',
    description: 'Adicione o Bônus de Ataque correspondente ao seu nível em todas as rolagens de ataque.',
    progression: [
      { levels: '1-2', value: '+1' },
      { levels: '3-4', value: '+2' },
      { levels: '5-6', value: '+3' },
      { levels: '7-8', value: '+4' },
    ],
  },
  {
    id: 'spellcaster',
    name: 'Usuário de Magia',
    description:
      'Comece conhecendo 2 magias, escolhidas ou aleatórias, e aprenda 1 nova magia a cada nível. Adicione seu nível às rolagens de conjuração e ao resultado da Tabela de Caos Mágico.',
    progression: [],
  },
];

export interface WeaponData {
  roll: 1 | 2 | 3 | 4 | 5 | 6;
  name: string;
}

/** 1d6 weapon table (Requirement 6.5). */
export const WEAPONS: readonly WeaponData[] = [
  { roll: 1, name: 'Adaga' },
  { roll: 2, name: 'Espada' },
  { roll: 3, name: 'Machado' },
  { roll: 4, name: 'Lança' },
  { roll: 5, name: 'Arco + 4d6 flechas' },
  { roll: 6, name: 'Porrete ou Bastão' },
];

export const ABILITY_NAMES: readonly string[] = ABILITIES.map((a) => a.name);
export const CHARACTER_CLASS_NAMES: readonly string[] = CHARACTER_CLASSES.map((c) => c.name);
