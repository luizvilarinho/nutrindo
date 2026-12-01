"""
Converte a planilha oficial da TACO 4a edição (NEPA/UNICAMP) para data/taco-4a-edicao.json.

Uso (a partir de packages/db):
    python -I scripts/convert-taco.py <caminho/Taco-4a-Edicao.xlsx>

Requer: openpyxl (pip install openpyxl)

Fonte: https://nepa.unicamp.br/wp-content/uploads/sites/27/2023/10/Taco-4a-Edicao.xlsx
Só a aba "CMVCol taco3" (composição centesimal, minerais e vitaminas) é convertida.

Valores preservam os marcadores da TACO:
    número  valor por 100 g
    "Tr"    traço (abaixo do limite de arredondamento/quantificação)
    "NA"    não aplicável
    "*"     análise em reavaliação pela TACO
    null    análise não solicitada (célula em branco)
"""

import hashlib
import json
import pathlib
import sys

import openpyxl

SHEET = "CMVCol taco3"
SOURCE_URL = "https://nepa.unicamp.br/wp-content/uploads/sites/27/2023/10/Taco-4a-Edicao.xlsx"

# índice da coluna na planilha -> (chave, unidade)
COLUMNS = {
    2: ("moisture", "%"),
    3: ("energyKcal", "kcal"),
    4: ("energyKj", "kJ"),
    5: ("protein", "g"),
    6: ("fat", "g"),
    7: ("cholesterol", "mg"),
    8: ("carbs", "g"),
    9: ("fiber", "g"),
    10: ("ash", "g"),
    11: ("calcium", "mg"),
    12: ("magnesium", "mg"),
    # 13 repete o número do alimento
    14: ("manganese", "mg"),
    15: ("phosphorus", "mg"),
    16: ("iron", "mg"),
    17: ("sodium", "mg"),
    18: ("potassium", "mg"),
    19: ("copper", "mg"),
    20: ("zinc", "mg"),
    21: ("retinol", "mcg"),
    22: ("re", "mcg"),
    23: ("rae", "mcg"),
    24: ("thiamine", "mg"),
    25: ("riboflavin", "mg"),
    26: ("pyridoxine", "mg"),
    27: ("niacin", "mg"),
    28: ("vitaminC", "mg"),
}

MARKERS = {"Tr", "NA", "*"}

# Correções de nome na planilha oficial, por número do alimento.
NAME_FIXES = {
    472: "Cana, aguardente",  # planilha: "Cana, aguardente 1" (número da nota de rodapé)
    474: "Cerveja, pilsen",  # planilha: "Cerveja, pilsen 2" (número da nota de rodapé)
    540: "Feijoada",  # planilha: "L"; valores e posição conferem com a Feijoada da TACO
}


def clean_text(s):
    return " ".join(str(s).split())


def parse_value(v, where):
    if v is None:
        return None
    if isinstance(v, (int, float)):
        return round(float(v), 4)
    s = str(v).strip()
    if s == "":
        return None
    if s in MARKERS:
        return s
    # erros de digitação conhecidos na planilha, ex.: ",0,02"
    fixed = s.lstrip(",").replace(",", ".")
    try:
        return round(float(fixed), 4)
    except ValueError:
        raise ValueError(f"valor não reconhecido {v!r} em {where}")


def main(xlsx_path):
    path = pathlib.Path(xlsx_path)
    ws = openpyxl.load_workbook(path, read_only=True, data_only=True)[SHEET]

    foods, groups, group = [], [], None
    for i, row in enumerate(ws.iter_rows(values_only=True)):
        if i < 3:
            continue
        c0, c1 = row[0], row[1]
        if isinstance(c0, (int, float)) and c1:
            code = int(c0)
            if row[13] != c0:
                raise ValueError(f"linha {i + 1}: número do alimento divergente")
            if group is None:
                raise ValueError(f"linha {i + 1}: alimento sem grupo")
            values = {
                key: parse_value(row[col], f"alimento {code}, coluna {key}")
                for col, (key, _unit) in COLUMNS.items()
            }
            name = NAME_FIXES.get(code, clean_text(c1))
            foods.append({"code": code, "name": name, "group": group, "values": values})
        elif isinstance(c0, str) and c1 is None:
            label = clean_text(c0)
            # cabeçalhos repetidos a cada página e a legenda não são grupos
            if label.startswith("Número do") or label.startswith("N\ufffdmero") or label == "Legenda":
                if label == "Legenda":
                    break
                continue
            group = label
            groups.append(label)

    codes = [f["code"] for f in foods]
    if len(set(codes)) != len(codes):
        raise ValueError("número de alimento duplicado")

    out = {
        "source": {
            "title": "Tabela Brasileira de Composição de Alimentos - TACO, 4ª edição revisada e ampliada",
            "publisher": "NEPA - UNICAMP",
            "year": 2011,
            "url": SOURCE_URL,
            "sha256": hashlib.sha256(path.read_bytes()).hexdigest(),
            "sheet": SHEET,
            "license": "Reprodução total ou parcial permitida desde que citada a fonte.",
            "nameFixes": {str(k): v for k, v in NAME_FIXES.items()},
            "markers": {
                "Tr": "traço",
                "NA": "não aplicável",
                "*": "análise em reavaliação",
                "null": "análise não solicitada",
            },
        },
        "units": {key: unit for key, unit in COLUMNS.values()},
        "groups": groups,
        "foods": foods,
    }

    dest = pathlib.Path(__file__).resolve().parent.parent / "data" / "taco-4a-edicao.json"
    dest.write_text(json.dumps(out, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
    print(f"{len(foods)} alimentos em {len(groups)} grupos -> {dest}")


if __name__ == "__main__":
    if len(sys.argv) != 2:
        sys.exit(__doc__)
    main(sys.argv[1])
