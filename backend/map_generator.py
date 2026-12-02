"""
Inspired on Wyrdlands' Solo RPG system called "Classic Roll" rules.
Check it on https://wyrdlands.itch.io/classic-roll
"""

import random
from abc import ABC, abstractmethod
from types import MappingProxyType


class Terrain:
    range: int
    name: str

    def __repr__(self) -> str:
        return f"{self.__class__.__name__}(name={self.name!r}, range={self.range})"


class EasyTerrain(Terrain):
    def __init__(self, name: str):
        self.name = name
        self.range = 40


class MediumTerrain(Terrain):
    def __init__(self, name: str):
        self.name = name
        self.range = 20


class HardTerrain(Terrain):
    def __init__(self, name: str):
        self.name = name
        self.range = 10


class HarderTerrain(Terrain):
    def __init__(self, name: str):
        self.name = name
        self.range = 5


TERRAIN_CLASS_BY_RANGE: dict[int, type[Terrain]] = {
    40: EasyTerrain,
    20: MediumTerrain,
    10: HardTerrain,
    5: HarderTerrain,
}


# Tabela de afinidade via soma de 2d6: (min_roll, max_roll) -> terreno_destino
ADJACENCY_2D6_RULES: dict[str, tuple[tuple[int, int, str], ...]] = {
    "plain": (
        (2, 3, "swamp"),
        (4, 5, "forest"),
        (6, 9, "plain"),
        (10, 11, "hill"),
        (12, 12, "mountain"),
    ),
    "forest": (
        (2, 3, "swamp"),
        (4, 5, "hill"),
        (6, 8, "forest"),
        (9, 10, "plain"),
        (11, 12, "river"),
    ),
    "hill": (
        (2, 3, "valley" if False else "plain"),
        (4, 5, "forest"),
        (6, 8, "hill"),
        (9, 10, "plateau"),
        (11, 12, "mountain"),
    ),
    "desert": (
        (2, 3, "plateau"),
        (4, 5, "hill"),
        (6, 9, "desert"),
        (10, 11, "plain"),
        (12, 12, "mountain"),
    ),
    "mountain": (
        (2, 3, "volcano"),
        (4, 5, "hill"),
        (6, 8, "mountain"),
        (9, 10, "peaks"),
        (11, 12, "plateau"),
    ),
    "peaks": (
        (2, 3, "plateau"),
        (4, 6, "mountain"),
        (7, 9, "peaks"),
        (10, 11, "mountain"),
        (12, 12, "volcano"),
    ),
    "plateau": (
        (2, 3, "desert"),
        (4, 5, "hill"),
        (6, 8, "plateau"),
        (9, 10, "plain"),
        (11, 12, "mountain"),
    ),
    "swamp": (
        (2, 3, "lake"),
        (4, 5, "river"),
        (6, 8, "swamp"),
        (9, 10, "forest"),
        (11, 12, "plain"),
    ),
    "lake": (
        (2, 3, "swamp"),
        (4, 6, "river"),
        (7, 9, "lake"),
        (10, 11, "plain"),
        (12, 12, "forest"),
    ),
    "river": (
        (2, 3, "swamp"),
        (4, 5, "lake"),
        (6, 8, "river"),
        (9, 10, "plain"),
        (11, 12, "forest"),
    ),
    "ocean": (
        (2, 3, "lake"),
        (4, 5, "river"),
        (6, 9, "ocean"),
        (10, 11, "plain"),
        (12, 12, "swamp"),
    ),
    "volcano": (
        (2, 4, "mountain"),
        (5, 6, "peaks"),
        (7, 8, "volcano"),
        (9, 10, "hill"),
        (11, 12, "plateau"),
    ),
}


class AbstractMapGenerator(ABC):
    TYPE_CHOICES = ("hexa", "square")
    EXTERNAL_TERRAIN_MAX_RANGE_IN_KILOMETERS = MappingProxyType(
        {
            "plain": 40,
            "forest": 20,
            "hill": 20,
            "desert": 20,
            "mountain": 10,
            "peaks": 10,
            "plateau": 10,
            "swamp": 10,
            "lake": 10,
            "river": 10,
            "ocean": 10,
            "volcano": 5,
        }
    )

    INNER_TERRAIN_MAX_RANGE_IN_KILOMETERS = MappingProxyType(
        {
            "temple": 10,
            "light_cave": 10,
            "dark_cave": 5,
            "dungeon": 5,
            "crypt": 5,
        }
    )

    def __init__(self, type: str, seed: int | None = None):
        if type not in self.TYPE_CHOICES:
            raise ValueError(
                f"Tipo de mapa inválido: {type!r}. Use {self.TYPE_CHOICES}."
            )
        self.type = type
        self._rng = random.Random(seed)

    def roll_2d6(self) -> int:
        return self._rng.randint(1, 6) + self._rng.randint(1, 6)

    def build_terrain(self, terrain_name: str) -> Terrain:
        if terrain_name not in self.EXTERNAL_TERRAIN_MAX_RANGE_IN_KILOMETERS:
            raise ValueError(f"Terreno desconhecido: {terrain_name!r}")
        max_range = self.EXTERNAL_TERRAIN_MAX_RANGE_IN_KILOMETERS[terrain_name]
        terrain_cls = TERRAIN_CLASS_BY_RANGE[max_range]
        return terrain_cls(name=terrain_name)

    def generate_adjacent_terrain(
        self,
        current_terrain: str | Terrain,
        roll: int | None = None,
    ) -> Terrain:
        """Gera um terreno adjacente com base no terreno atual e em uma rolagem 2d6."""
        source_name = (
            current_terrain.name
            if isinstance(current_terrain, Terrain)
            else current_terrain
        )
        if source_name not in ADJACENCY_2D6_RULES:
            raise ValueError(f"Sem regra 2d6 definida para o terreno: {source_name!r}")

        total = self.roll_2d6() if roll is None else roll
        if not 2 <= total <= 12:
            raise ValueError(
                f"A soma de 2d6 deve estar entre 2 e 12, recebido: {total}"
            )

        for min_val, max_val, target_name in ADJACENCY_2D6_RULES[source_name]:
            if min_val <= total <= max_val:
                return self.build_terrain(target_name)

        raise RuntimeError(
            f"Faixa 2d6 não coberta para {source_name!r} com rolagem {total}"
        )

    @abstractmethod
    def generate_map(self, initial_terrain: str): ...

    @abstractmethod
    def generate_dungeon(self, size: int | None = None): ...


class HexaMapGenerator(AbstractMapGenerator):
    def __init__(self, seed: int | None = None):
        super().__init__(type="hexa", seed=seed)

    def generate_map(
        self, initial_terrain: str = "plain", steps: int = 6
    ) -> list[Terrain]:
        current = self.build_terrain(initial_terrain)
        path = [current]
        for _ in range(steps):
            current = self.generate_adjacent_terrain(current)
            path.append(current)
        return path

    def generate_dungeon(self, size: int | None = None):
        pass


class SquareMapGenerator(AbstractMapGenerator):
    def __init__(self, seed: int | None = None):
        super().__init__(type="square", seed=seed)

    def generate_map(
        self, initial_terrain: str = "plain", steps: int = 6
    ) -> list[Terrain]:
        current = self.build_terrain(initial_terrain)
        path = [current]
        for _ in range(steps):
            current = self.generate_adjacent_terrain(current)
            path.append(current)
        return path

    def generate_dungeon(self, size: int | None = None):
        pass


if __name__ == "__main__":
    seed = random.randint(0, 9999)
    print(f"Gerando mapa com seed aleatória: {seed}")
    grid_type = input("Escolha o tipo de mapa (hexa ou square): ").strip().lower()
    if grid_type not in AbstractMapGenerator.TYPE_CHOICES:
        print(f"Tipo de mapa inválido: {grid_type!r}. Usando 'hexa' por padrão.")
        grid_type = "hexa"
    if grid_type == "hexa":
        gen = HexaMapGenerator(seed=seed)
    else:
        gen = SquareMapGenerator(seed=seed)
    start_terrain = input(
        "Digite o terreno inicial (ex: plain, forest, hill): "
    ).strip()
    terrain = gen.build_terrain(start_terrain)
    amount_of_rolls = int(
        input("Digite a quantidade de rolagens 2d6 para gerar terrenos adjacentes: ")
    )
    amount_of_rolls = max(1, amount_of_rolls)
    for i in range(amount_of_rolls):
        roll = gen.roll_2d6()
        print(
            f"  2d6={roll:2d} -> {gen.generate_adjacent_terrain(start_terrain, roll=roll)}"
        )

    print("\nSequência gerada aleatoriamente em mapa hexagonal:")
    print(gen.generate_map(initial_terrain=start_terrain, steps=6))
