import math
import random

import drawsvg as dw

# --- Configurações Gerais ---
LARGURA, ALTURA = 900, 650
COLUNAS = 11
LINHAS = 8
RAIO_HEX = 42  # Tamanho de cada hexágono
MARGEM_X = 90
MARGEM_Y = 85

# Paleta de cores moderna para os biomas
BIOMAS = {
    "floresta": {"cor": "#2D6A4F", "borda": "#1B4332", "detalhe": "#74C69D"},
    "deserto": {"cor": "#E9C46A", "borda": "#D4A373", "detalhe": "#F4A261"},
    "colinas": {"cor": "#A3B18A", "borda": "#588157", "detalhe": "#3A5A40"},
}


def calcular_vertices_hex(cx, cy, raio):
    """Retorna os 6 vértices de um hexágono com ponta para cima (pointy-top)."""
    pontos = []
    for i in range(6):
        angulo_rad = math.radians(60 * i - 30)
        px = cx + raio * math.cos(angulo_rad)
        py = cy + raio * math.sin(angulo_rad)
        pontos.extend([px, py])
    return pontos


def desenhar_icone_bioma(d, cx, cy, tipo, cor_detalhe):
    """Desenha um ícone vetorial minimalista no centro do hexágono."""
    if tipo == "floresta":
        # Desenha duas pequenas árvores estilizadas (triângulos)
        for dx, dy, escala in [(-8, 4, 0.8), (7, -2, 1.0)]:
            x, y = cx + dx, cy + dy
            d.append(
                dw.Lines(
                    x,
                    y - 14 * escala,
                    x - 9 * escala,
                    y + 6 * escala,
                    x + 9 * escala,
                    y + 6 * escala,
                    close=True,
                    fill=cor_detalhe,
                )
            )

    elif tipo == "deserto":
        # Desenha dunas suaves (linhas curvas)
        p = dw.Path(
            stroke=cor_detalhe, stroke_width=2.5, fill="none", stroke_linecap="round"
        )
        p.M(cx - 15, cy + 4).Q(cx - 5, cy - 5, cx + 5, cy + 4).T(cx + 18, cy + 2)
        d.append(p)
        p2 = dw.Path(
            stroke=cor_detalhe, stroke_width=2, fill="none", stroke_linecap="round"
        )
        p2.M(cx - 10, cy + 11).Q(cx, cy + 4, cx + 12, cy + 11)
        d.append(p2)

    elif tipo == "colinas":
        # Desenha dois morros arredondados sobrepostos
        p1 = dw.Path(
            stroke=cor_detalhe, stroke_width=2.5, fill="none", stroke_linecap="round"
        )
        p1.M(cx - 18, cy + 8).Q(cx - 5, cy - 10, cx + 8, cy + 8)
        d.append(p1)
        p2 = dw.Path(
            stroke=cor_detalhe, stroke_width=2.5, fill="none", stroke_linecap="round"
        )
        p2.M(cx - 4, cy + 8).Q(cx + 8, cy - 6, cx + 19, cy + 8)
        d.append(p2)


# --- Criação do Desenho ---
d = dw.Drawing(LARGURA, ALTURA, origin=(0, 0))

# Fundo escuro suave para destacar o mapa
d.append(dw.Rectangle(0, 0, LARGURA, ALTURA, fill="#1E293B"))

# Medidas matemáticas para encaixe perfeito dos hexágonos (pointy-top)
largura_hex = math.sqrt(3) * RAIO_HEX
altura_hex = 2 * RAIO_HEX
espaco_horiz = largura_hex
espaco_vert = altura_hex * 0.75

# Semente fixa para reproduzir o mesmo mapa (remova para mapas sempre aleatórios)
random.seed(42)
tipos_biomas = list(BIOMAS.keys())

for linha in range(LINHAS):
    for coluna in range(COLUNAS):
        # Desloca linhas ímpares para encaixar o grid
        deslocamento_x = (largura_hex / 2) if (linha % 2 == 1) else 0
        cx = MARGEM_X + coluna * espaco_horiz + deslocamento_x
        cy = MARGEM_Y + linha * espaco_vert

        # Escolhe um bioma aleatório
        bioma_atual = random.choice(tipos_biomas)
        estilo = BIOMAS[bioma_atual]

        # Desenha o hexágono (com leve redução no raio para criar um vão elegante)
        vertices = calcular_vertices_hex(cx, cy, RAIO_HEX - 2)
        d.append(
            dw.Lines(
                *vertices,
                close=True,
                fill=estilo["cor"],
                stroke=estilo["borda"],
                stroke_width=2.5,
            )
        )

        # Adiciona o ícone do bioma
        desenhar_icone_bioma(d, cx, cy, bioma_atual, estilo["detalhe"])

# Salva o arquivo vetorial
d.save_svg("mapa_hexagonal.svg")
print("Mapa gerado com sucesso: mapa_hexagonal.svg")
