# Diário do Professor

Sistema para professores controlarem **alunos, notas e presença** por semestre.
Funciona direto no navegador, **sem internet e sem instalar nada**. Não usa
bibliotecas externas (só as fontes do Google, que são opcionais).

## Como abrir
- **Mais fácil:** dê dois cliques em `diario-completo.html` (tudo em um só arquivo).
- **Versão organizada:** abra `index.html` (precisa das pastas `css` e `js` ao lado).

## Arquivos
| Arquivo | Para que serve |
|---|---|
| `index.html` | Estrutura da página (topo, abas, janelas). Áreas vazias são preenchidas pelo JavaScript |
| `css/style.css` | Todo o visual: cores, tema claro/escuro, botões, tabelas, celular |
| `js/script.js` | Toda a lógica: dados, médias, frequência, telas, backup e eventos |
| `README.md` | Este guia |
| `diario-completo.html` | Os 3 arquivos juntos em um só (gerado por `compilar.py`) |

## O que o sistema faz
- **Semestres:** criar, trocar, editar as regras (média de aprovação, nota máxima, frequência mínima, total de aulas) e excluir.
- **Alunos:** cadastro com contato e observações, busca, filtro por situação e ficha individual.
- **Notas:** avaliações com pesos, média ponderada e quanto falta para passar.
- **Presença:** registro de aulas, faltas e situação de frequência.
- **Backup:** copiar os dados e restaurá-los depois.
- **Visual:** tema claro/escuro automático e adaptação ao celular.

## Onde ficam os dados
Ficam guardados **no navegador** (`localStorage`, chave `diario_professor_v1`).
Limpar os dados do navegador apaga tudo, então use **Backup** de vez em quando.

## Como mudar o visual
Abra `css/style.css` e edite só as variáveis da seção **1. VARIÁVEIS E TEMAS**.

## Como gerar de novo o arquivo único
Depois de editar qualquer arquivo, rode no terminal: `python3 compilar.py`.
