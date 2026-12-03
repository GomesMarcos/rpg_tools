"""Renderiza um SVG de hexágono por terreno e por área, nomeado pelo hash do conteúdo.

Reutiliza a geração de terrenos de ``map_generator.py`` e o desenho de hexágonos/ícones
de ``image_test.py`` (importados, não copiados). A saída é determinística.
"""

import contextlib
import hashlib
import io
import json
import os
from pathlib import Path
import random
import sys
import tempfile

from django.conf import settings
from django.core.management.base import BaseCommand
import drawsvg as dw

SIZE = 100
CENTER = SIZE / 2
HEX_RADIUS = 42
BACKGROUND = "#1E293B"

# Terrenos/áreas que têm um ícone em image_test.BIOMAS (chave do bioma de image_test).
IMAGE_TEST_BIOME = {"forest": "floresta", "desert": "deserto", "hill": "colinas"}

# Estilos para terrenos e áreas sem bioma em image_test.py.
EXTRA_STYLES = {
    "plain": ("#90A955", "#4F772D", "#ECF39E"),
    "mountain": ("#6C757D", "#343A40", "#DEE2E6"),
    "peaks": ("#ADB5BD", "#495057", "#F8F9FA"),
    "plateau": ("#B08968", "#7F5539", "#E6CCB2"),
    "swamp": ("#4A5D23", "#283618", "#A7C957"),
    "lake": ("#3A86FF", "#1D4E89", "#BDE0FE"),
    "river": ("#4895EF", "#1D4E89", "#CAF0F8"),
    "ocean": ("#1D4E89", "#0B2545", "#8DA9C4"),
    "volcano": ("#9D0208", "#370617", "#FFBA08"),
    "temple": ("#C9ADA7", "#4A4E69", "#F2E9E4"),
    "light_cave": ("#8D99AE", "#2B2D42", "#EDF2F4"),
    "dark_cave": ("#3D405B", "#14213D", "#8D99AE"),
    "dungeon": ("#4A4E69", "#22223B", "#9A8C98"),
    "crypt": ("#5C415D", "#2D1E2F", "#C8B6CF"),
}


def _load_image_test():
    """Importa image_test.py, que desenha e grava um arquivo ao ser importado.

    Isola os efeitos colaterais: diretório temporário, stdout silenciado e estado
    global de ``random`` restaurado.
    """
    backend_dir = str(Path(settings.BASE_DIR))
    if backend_dir not in sys.path:
        sys.path.insert(0, backend_dir)
    rng_state = random.getstate()
    cwd = os.getcwd()
    try:
        with tempfile.TemporaryDirectory() as tmp:
            os.chdir(tmp)
            with contextlib.redirect_stdout(io.StringIO()):
                import image_test
    finally:
        os.chdir(cwd)
        random.setstate(rng_state)
    return image_test


def render_hex_svg(image_test, name: str) -> str:
    """Desenha um único hexágono para ``name`` e devolve o SVG como texto."""
    biome = IMAGE_TEST_BIOME.get(name)
    if biome:
        style = image_test.BIOMAS[biome]
        fill, border, detail = style["cor"], style["borda"], style["detalhe"]
    else:
        fill, border, detail = EXTRA_STYLES[name]

    d = dw.Drawing(SIZE, SIZE, origin=(0, 0))
    d.append(dw.Rectangle(0, 0, SIZE, SIZE, fill=BACKGROUND))
    vertices = image_test.calcular_vertices_hex(CENTER, CENTER, HEX_RADIUS - 2)
    d.append(
        dw.Lines(*vertices, close=True, fill=fill, stroke=border, stroke_width=2.5)
    )
    if biome:
        image_test.desenhar_icone_bioma(d, CENTER, CENTER, biome, detail)
    else:
        d.append(dw.Circle(CENTER, CENTER, 8, fill=detail, fill_opacity=0.85))
    return d.as_svg()


class Command(BaseCommand):
    help = "Gera SVGs de grid (um por terreno e área) com hash de conteúdo e manifest.json."

    def add_arguments(self, parser):
        parser.add_argument(
            "--output-dir",
            default=str(
                Path(settings.BASE_DIR).parent
                / "frontend"
                / "public"
                / "data"
                / "grids"
            ),
            help="Diretório de saída (padrão: frontend/public/data/grids).",
        )

    def handle(self, *args, **options):
        from map_generator import AbstractMapGenerator

        out = Path(options["output_dir"])
        out.mkdir(parents=True, exist_ok=True)
        image_test = _load_image_test()

        ids = [
            ("terrains", n)
            for n in sorted(
                AbstractMapGenerator.EXTERNAL_TERRAIN_MAX_RANGE_IN_KILOMETERS
            )
        ] + [
            ("areas", n)
            for n in sorted(AbstractMapGenerator.INNER_TERRAIN_MAX_RANGE_IN_KILOMETERS)
        ]

        manifest: dict[str, dict[str, str]] = {"terrains": {}, "areas": {}}
        for kind, name in ids:
            svg = render_hex_svg(image_test, name)
            digest = hashlib.sha256(svg.encode("utf-8")).hexdigest()[:12]
            filename = f"{name}.{digest}.svg"
            (out / filename).write_text(svg, encoding="utf-8")
            manifest[kind][name] = filename

        # Remove SVGs antigos que não pertencem mais ao manifesto.
        keep = {f for group in manifest.values() for f in group.values()}
        for old in out.glob("*.svg"):
            if old.name not in keep:
                old.unlink()

        (out / "manifest.json").write_text(
            json.dumps(manifest, indent=2, sort_keys=True, ensure_ascii=False) + "\n",
            encoding="utf-8",
        )
        self.stdout.write(self.style.SUCCESS(f"{len(keep)} SVGs gerados em {out}"))
