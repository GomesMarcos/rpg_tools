"""Source data for the exported random tables.

Each table is ``{"dice": "d6" | "2d6" | "d66", "entries": [...]}``. Entries carry
``min``/``max`` (inclusive, in dice values; D66 values are two-digit, e.g. 11..66)
plus ``text`` (and optionally ``title``/extra fields).

Content belongs to Wyrdlands (VrzzN and Classic Roll); see ``meta.source``/``meta.page``.
"""

from __future__ import annotations

VRZZN = "VrzzN"
CLASSIC_ROLL = "Classic Roll"

# D66 values grouped in consecutive pairs: 11-12, 13-14, 15-16, 21-22, ...
D66_PAIRS: list[tuple[int, int]] = [
    (tens * 10 + units, tens * 10 + units + 1)
    for tens in range(1, 7)
    for units in (1, 3, 5)
]


def _pairs(texts: list[str]) -> list[dict]:
    assert len(texts) == len(D66_PAIRS), "pair table needs 18 entries"
    return [{"min": lo, "max": hi, "text": t} for (lo, hi), t in zip(D66_PAIRS, texts)]


def _singles(texts: list[str]) -> list[dict]:
    values = [t * 10 + u for t in range(1, 7) for u in range(1, 7)]
    assert len(texts) == len(values), "single table needs 36 entries"
    return [{"min": v, "max": v, "text": t} for v, t in zip(values, texts)]


EVENTS = [
    (
        "Retorno Inesperado",
        "Algo ou alguém do passado volta à cena com impacto imediato.",
    ),
    ("Chegada Repentina", "Um novo personagem, grupo ou criatura aparece no local."),
    (
        "Mudança de Lado",
        "Um NPC ou facção muda drasticamente sua posição ou motivação.",
    ),
    (
        "Tudo a Favor",
        "As coisas fluem de forma surpreendentemente positiva para os protagonistas.",
    ),
    ("Ameaça Emergente", "Um novo perigo ou obstáculo surge de forma direta ou sutil."),
    ("Revelação Chocante", "Um segredo, traição ou verdade escondida vem à tona."),
    ("Obsessão Acelerada", "Um NPC ou entidade age de forma intensa e obsessiva."),
    ("Objeto Crucial", "Um item ou recurso ganha importância inesperada para a trama."),
    (
        "Conexão Oculta",
        "Descobre-se uma ligação significativa entre personagens, eventos ou locais.",
    ),
    (
        "Avanço Rápido",
        "A história salta no tempo ou evolui para a próxima grande cena.",
    ),
    ("Redirecionamento", "A trama principal muda de foco ou ganha nova direção."),
    (
        "Conflito Forçado",
        "Um confronto direto (verbal, físico ou emocional) se torna inevitável.",
    ),
    (
        "Fragmento de Visão",
        "Uma informação, pista ou visão guia os personagens a algo novo.",
    ),
    ("Nova Missão", "Um novo objetivo ou tarefa surge naturalmente da situação."),
    (
        "Local Relevante",
        "Um novo local se revela importante ou é introduzido na narrativa.",
    ),
    ("Cena Paralela", "A história se divide ou intercala com outro ponto de vista."),
    (
        "Encerramento Parcial",
        "Parte da trama se conclui ou chega a uma resolução temporária.",
    ),
    (
        "Ação Determinante",
        "Algo acontece que muda o rumo da narrativa a partir de agora.",
    ),
]

RANDOM_WORDS = {
    "1-2": [
        "Dúvida",
        "Distração",
        "Semente",
        "Água",
        "Poluição",
        "Frio",
        "Quente",
        "Morno",
        "Pedra",
        "Terra",
        "Fogo",
        "Areia",
        "Violência",
        "Viagem",
        "Calmaria",
        "Tempo",
        "Perda",
        "Ganho",
        "Recebido",
        "Oferta",
        "Asqueroso",
        "Sorrateiro",
        "Confuso",
        "Mecanismo",
        "Sombras",
        "Incalculável",
        "Destruído",
        "Amaldiçoado",
        "Magia",
        "Mistério",
        "Ar",
        "Vento",
        "Pequeno",
        "Gigante",
        "Novo",
        "Velho",
    ],
    "3-4": [
        "Fuga",
        "Moeda",
        "Mordida",
        "Brilho",
        "Metal",
        "Caminho",
        "Corda",
        "Dor",
        "Medo",
        "Pão",
        "Pechincha",
        "Sapato",
        "Jarra",
        "Pano",
        "Casco",
        "Cajado",
        "Símbolo",
        "Encontro",
        "Subterfúgio",
        "Identificado",
        "Elástico",
        "Dualidade",
        "Radiante",
        "Tagarela",
        "Mentira",
        "Verdade",
        "Torrente",
        "Estrela",
        "Ponta",
        "Corte",
        "Peso",
        "Inversão",
        "Inteiro",
        "Quebrado",
        "Feroz",
        "Atração",
    ],
    "5-6": [
        "Vingar",
        "Indicação",
        "Exaltação",
        "Redução",
        "Maltratado",
        "Cuidado",
        "Excesso",
        "Escassez",
        "Escuro",
        "Claro",
        "Mal",
        "Bom",
        "Liso",
        "Áspero",
        "Vigilante",
        "Nebuloso",
        "Turvo",
        "Fácil",
        "Difícil",
        "Equilíbrio",
        "Barro",
        "Montanha",
        "Neve",
        "Lava",
        "Onda",
        "Certeza",
        "Vida",
        "Morte",
        "Horizonte",
        "Ecos",
        "Raiz",
        "Despertar",
        "Nômade",
        "Véu",
        "Sussurro",
        "Labirinto",
    ],
}

# (id, title, 18 texts); ``page`` is the PDF page of the source document.
NPC_TABLES = {
    "modifier": (
        "Modificador",
        [
            "Misterioso",
            "Arrogante",
            "Medroso",
            "Sarcástico",
            "Sábio",
            "Violento",
            "Manipulador",
            "Eufórico",
            "Doente",
            "Sombrio",
            "Fanático",
            "Culpado",
            "Ambicioso",
            "Paranóico",
            "Carismático",
            "Corrupto",
            "Vingativo",
            "Confuso",
        ],
        4,
    ),
    "role": (
        "Papel",
        [
            "Comerciante",
            "Combatente",
            "Especialista",
            "Ladrão",
            "Nobre",
            "Curandeiro",
            "Caçador",
            "Artista",
            "Seguidor",
            "Capitão",
            "Comunicador",
            "Explorador",
            "Líder",
            "Inventor",
            "Trabalhador",
            "Ermitão",
            "Mensageiro",
            "Guardião",
        ],
        4,
    ),
    "intent": (
        "Intenção (Verbo)",
        [
            "Proteger",
            "Observar",
            "Descobrir",
            "Roubar",
            "Explorar",
            "Esconder",
            "Manipular",
            "Buscar",
            "Ajudar",
            "Controlar",
            "Salvar",
            "Negociar",
            "Fugir",
            "Guiar",
            "Destruir",
            "Criar",
            "Vingar",
            "Unir",
        ],
        4,
    ),
    "desire": (
        "Desejo / Objetivo",
        [
            "Segredo",
            "Objeto raro",
            "Glória",
            "Riqueza",
            "Poder",
            "Sabedoria",
            "Conhecimento",
            "Liberdade",
            "Família",
            "Convicção",
            "Lugar",
            "Destino",
            "Energia / Força",
            "Amor",
            "Justiça",
            "Tradição",
            "Força maior",
            "Sobrevivência",
        ],
        5,
    ),
    "reaction": (
        "Reação Inicial",
        [
            "Hostil",
            "Desconfiado",
            "Neutro",
            "Amigável",
            "Curioso",
            "Medroso",
            "Observador",
            "Submisso",
            "Ofendido",
            "Cordial",
            "Cauteloso",
            "Sedutor",
            "Frio",
            "Impaciente",
            "Protetor",
            "Agressivo",
            "Solícito",
            "Seco",
        ],
        5,
    ),
    "mood": (
        "Humor",
        [
            "Zangado e inquieto",
            "Tranquilo e calmo",
            "Arisco e desconfiado",
            "Animado e falante",
            "Agressivo e impulsivo",
            "Triste e cabisbaixo",
            "Irônico e sarcástico",
            "Entediado e indiferente",
            "Ansioso e agitado",
            "Misterioso e evasivo",
            "Malicioso e zombeteiro",
            "Apressado e nervoso",
            "Confiante e dominante",
            "Melancólico e calado",
            "Curioso e atento",
            "Sonhador e distraído",
            "Brincalhão e leve",
            "Inquieto e paranoico",
        ],
        5,
    ),
}

HOOK_TABLES = {
    "subject": (
        "Assunto",
        [
            "Um local esquecido",
            "Objeto incomum",
            "Um estranho visitante",
            "Uma figura desconhecida",
            "Um sinal distante",
            "Um som inexplicável",
            "Um símbolo desconhecido",
            "Objeto importante perdido",
            "Um animal incomum",
            "Estrutura escondida",
            "Um registro bloqueado",
            "Um grupo misterioso",
            "Uma identidade escondida",
            "Uma voz distante",
            "Mapa incompleto",
            "Um lugar isolado",
            "Um rastro recente",
            "Um reflexo estranho",
        ],
    ),
    "occurrence": (
        "Acontecimento",
        [
            "Apareceu do nada",
            "Desapareceu sem vestígios",
            "É evitado por todos",
            "Atrai sonhos estranhos",
            "Fala de forma incompreensível",
            "Está sempre em movimento",
            "Surge apenas à noite",
            "Reage à presença humana",
            "Nunca está no mesmo lugar",
            "Brilhou em um momento incomum",
            "Causa desconforto aos animais",
            "Foi escondido há muito tempo",
            "Revela imagens ao toque",
            "Ecoa vozes distantes",
            "Atrai pessoas incomuns",
            "Emite calor sem razão",
            "Imita sons conhecidos",
            "Está ligado a algo maior",
        ],
    ),
}

WEATHER = [
    "Céu carregado e opressivo",
    "Neblina rasteira cobre tudo",
    "Calor sufocante e seco",
    "Vento gelado assobiando",
    "Garoa persistente e fria",
    "Ar parado e pesado",
    "Chuva fina e constante",
    "Noite mais escura que o comum",
    "Cheiro estranho no ar",
    "Céu estrelado e silencioso",
    "Tempestade distante ecoando",
    "Céu limpo com brilho incomum",
    "Vento quente e irregular",
    "Nuvens se movem de forma estranha",
    "Barulhos distantes e sem fonte",
    "Neve silenciosa e densa",
    "Umidade grudando na pele",
    "Clarão súbito no horizonte",
    "Pó fino no ar",
    "Animais silenciosos e ausentes",
    "Calor abafado vindo da terra",
    "Raios cortam o céu em silêncio",
    "O céu parece errado",
    "Bruma incomum surge do chão",
    "Vento gira em círculos breves",
    "Sons distantes levados pelo vento",
    "Chão úmido sem ter chovido",
    "Frio cortante repentino",
    "Céu sem nuvens, mas escuro",
    "O ar vibra levemente",
    "Odores doces e desconhecidos",
    "Gotas caem sem nuvens visíveis",
    "Cor incomum no céu",
    "Poeira cobrindo tudo ao redor",
    "Flashes de luz sem som",
    "Sombra parece se mover sozinha",
]

# Classic Roll lookup tables used by the MVP (PDF pages of "Classic Roll.pdf").
ATTRIBUTE_MODIFIER = [
    {"min": 2, "max": 2, "modifier": -2},
    {"min": 3, "max": 4, "modifier": -1},
    {"min": 5, "max": 9, "modifier": 0},
    {"min": 10, "max": 11, "modifier": 1},
    {"min": 12, "max": 12, "modifier": 2},
]

WEAPONS = [
    {"min": 1, "max": 1, "text": "Adaga"},
    {"min": 2, "max": 2, "text": "Espada"},
    {"min": 3, "max": 3, "text": "Machado"},
    {"min": 4, "max": 4, "text": "Lança"},
    {"min": 5, "max": 5, "text": "Arco + 4d6 flechas"},
    {"min": 6, "max": 6, "text": "Porrete ou Bastão"},
]

ARMOR = [
    {"min": 2, "max": 4, "text": "Sem proteção", "armorClass": 6},
    {"min": 5, "max": 9, "text": "Proteção Leve", "armorClass": 7},
    {"min": 10, "max": 11, "text": "Proteção Relevante", "armorClass": 8},
    {"min": 12, "max": 12, "text": "Proteção Relevante + Escudo", "armorClass": 9},
]


def events_entries() -> list[dict]:
    return [
        {"min": lo, "max": hi, "title": title, "text": text}
        for (lo, hi), (title, text) in zip(D66_PAIRS, EVENTS)
    ]


def single_entries(texts: list[str]) -> list[dict]:
    return _singles(texts)


def pair_entries(texts: list[str]) -> list[dict]:
    return _pairs(texts)
