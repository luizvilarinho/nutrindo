# Dados de referência

## `taco-4a-edicao.json`

**Fonte:** NEPA – UNICAMP. *Tabela Brasileira de Composição de Alimentos – TACO*, 4ª edição revisada e ampliada. Campinas: NEPA-UNICAMP, 2011.
A reprodução total ou parcial é permitida desde que a fonte seja citada. Mantenha esta citação em qualquer tela ou material que exiba esses dados.

- Planilha original: https://nepa.unicamp.br/wp-content/uploads/sites/27/2023/10/Taco-4a-Edicao.xlsx
- SHA-256 da planilha usada: `a66b8ec528daeabc63bc2b015fc9bd8c6d76b941c2fc0ed93a4311d449302d14`
- Aba convertida: `CMVCol taco3` (composição centesimal, minerais e vitaminas). Ficaram de fora as abas de ácidos graxos e aminoácidos.
- 597 alimentos em 15 grupos. Valores por 100 g da parte comestível.
- Correções de nome feitas na conversão (`NAME_FIXES` no script):
  - 540: a planilha traz "L". Os valores conferem com a Feijoada, então o nome foi corrigido para "Feijoada".
  - 472 e 474: foi removido do nome o número da nota de rodapé sobre teor alcoólico.
- Conferido contra uma importação antiga da TACO (595 itens): 594 casaram por nome, sem nenhuma divergência em kcal, proteína, carboidrato, gordura e fibra.

O JSON preserva os marcadores da TACO:

| Valor | Significado | Como o seed grava no banco |
|---|---|---|
| número | valor por 100 g | arredondado (2 casas nas colunas principais, 4 no `nutrients`) |
| `"Tr"` | traço (abaixo do limite de arredondamento/quantificação) | `0` |
| `"NA"` | não aplicável (ex.: proteína em óleo) | `0` |
| `"*"` | análise em reavaliação pela TACO | `null` |
| `null` | análise não solicitada | `null` |

Os alimentos sem energia conhecida entram com `status = 'pending'` e não aparecem na busca até alguém completar os valores: iogurte sabor abacaxi (450), leite de vaca desnatado UHT (457), leite de vaca integral (458) e coco verde cru (591).

### Regerar

```bash
cd packages/db
python -I scripts/convert-taco.py caminho/para/Taco-4a-Edicao.xlsx   # requer openpyxl
```

### Importar no banco

```bash
pnpm db:migrate
pnpm db:seed
```
