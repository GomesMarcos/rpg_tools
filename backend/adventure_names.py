import random
from dataclasses import dataclass


@dataclass(frozen=True)
class ThemePool:
    nouns_m: tuple[str, ...]
    nouns_f: tuple[str, ...]
    adjectives_m: tuple[str, ...]
    adjectives_f: tuple[str, ...]
    places_m: tuple[str, ...]
    places_f: tuple[str, ...]
    concepts: tuple[str, ...]


THEMES: dict[str, ThemePool] = {
    "fantasia": ThemePool(
        nouns_m=("Códice", "Trono", "Labirinto", "Eclipse", "Juramento"),
        nouns_f=("Cidadela", "Lâmina", "Coroa", "Chama", "Profecia"),
        adjectives_m=("Esquecido", "Sombrio", "Dourado", "Quebrado", "Eterno"),
        adjectives_f=("Esquecida", "Sombria", "Dourada", "Quebrada", "Eterna"),
        places_m=("Vale das Cinzas", "Abismo de Ferro", "Reino Submerso"),
        places_f=("Torre de Vidro", "Floresta dos Sussurros", "Costa das Marés"),
        concepts=("os Mortos", "o Amanhecer", "a Ruína", "as Estrelas", "o Silêncio"),
    ),
    "misterio": ThemePool(
        nouns_m=("Segredo", "Dossiê", "Fantasma", "Sinal", "Círculo"),
        nouns_f=("Sombra", "Carta", "Névoa", "Chave", "Confissão"),
        adjectives_m=("Oculto", "Gelado", "Inquieto", "Perdido", "Noturno"),
        adjectives_f=("Oculta", "Gelada", "Inquieta", "Perdida", "Noturna"),
        places_m=("Casarão Abandonado", "Beco da chuva", "Porto Velho"),
        places_f=("Mansão dos Espelhos", "Estação Deserta", "Rua sem Nome"),
        concepts=(
            "a Meia-Noite",
            "as Testemunhas",
            "a Verdade",
            "o Passado",
            "os Ausentes",
        ),
    ),
    "scifi": ThemePool(
        nouns_m=("Protocolo", "Reator", "Vazio", "Núcleo", "Eco"),
        nouns_f=("Estação", "Colônia", "Órbita", "Sonda", "Anomalia"),
        adjectives_m=("Corrompido", "Silencioso", "Orbitais", "Autônomo", "Perdido"),
        adjectives_f=("Corrompida", "Silenciosa", "Orbital", "Autônoma", "Perdida"),
        places_m=("Setor Zero", "Cinturão de Asteroides", "Subsolo Criogênico"),
        places_f=("Nave à Deriva", "Lua de Cobalto", "Estação de Quarentena"),
        concepts=("o Horizonte", "as Máquinas", "o Sinal", "a Gravidade", "o Vácuo"),
    ),
}


def generate_adventure_title(
    theme: str = "fantasia", rng: random.Random | None = None
) -> str:
    """Gera um título de aventura de RPG respeitando gênero e tema."""
    rng = rng or random.Random()
    pool = THEMES.get(theme, THEMES["fantasia"])
    use_fem = rng.choice([False, True])

    if use_fem:
        noun = rng.choice(pool.nouns_f)
        adj = rng.choice(pool.adjectives_f)
        article_def = "A"
    else:
        noun = rng.choice(pool.nouns_m)
        adj = rng.choice(pool.adjectives_m)
        article_def = "O"

    pattern = rng.choice(["of_concept", "of_place", "adj_noun", "quest_for"])

    if pattern == "of_concept":
        return f"{article_def} {noun} de {rng.choice(pool.concepts)}"
    if pattern == "of_place":
        if rng.choice([False, True]):
            place = rng.choice(pool.places_m)
            return f"{article_def} {noun} do {place}"
        place = rng.choice(pool.places_f)
        return f"{article_def} {noun} da {place}"
    if pattern == "adj_noun":
        return f"{article_def} {noun} {adj}"
    return f"O Chamado de {rng.choice(pool.concepts)}"


def generate_campaign_hook(
    theme: str = "fantasia", seed: int | None = None
) -> dict[str, str]:
    """Gera título, gancho inicial e ameaça central para a mesa."""
    rng = random.Random(seed)
    title = generate_adventure_title(theme=theme, rng=rng)
    pool = THEMES.get(theme, THEMES["fantasia"])
    target = rng.choice(pool.places_m + pool.places_f)
    threat = rng.choice(pool.concepts)
    hook = (
        f"Os personagens são convocados até {target} antes que "
        f"{threat} altere o equilíbrio da região."
    )
    return {"tema": theme, "titulo": title, "gancho": hook}


if __name__ == "__main__":
    rng = random.Random(42)
    theme = input("Escolha um tema (fantasia, misterio, scifi): ").strip().lower()
    for _ in range(5):
        print(generate_adventure_title(theme, rng))

    print("---")
    print(generate_campaign_hook(theme=theme, seed=7))
