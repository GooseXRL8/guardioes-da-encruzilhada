<div align="center">

# Guardiões da Encruzilhada

**Jogo de luta 3D no navegador, feito em TypeScript + Rust/WebAssembly.**
Uma alma aflita foge pela mata à noite, perseguida por obsessores. Escolha um guardião e proteja-a até o amanhecer.

![TypeScript](https://img.shields.io/badge/TypeScript-5.6-3178c6?logo=typescript&logoColor=white)
![Rust](https://img.shields.io/badge/Rust-WASM-b7410e?logo=rust&logoColor=white)
![three.js](https://img.shields.io/badge/three.js-r170-000000?logo=three.js&logoColor=white)
![Vite](https://img.shields.io/badge/Vite-6-646cff?logo=vite&logoColor=white)

### [▶ Jogar no navegador](https://goosexrl8.github.io/guardioes-da-encruzilhada/)
Funciona no computador e no celular (com a tela deitada).

<img src="docs/img/trilha.jpg" width="800" alt="Maria Padilha protegendo o humano na trilha da floresta">

</div>

---

## Sobre

*Guardiões da Encruzilhada* é um beat 'em up em terceira pessoa inspirado nas figuras protetoras da Umbanda: Exus e Pombagiras.

- A **abertura** mostra um homem doente perseguido por obsessores até a floresta.
- O jogador assume um dos **sete guardiões**, cada um com arma, ritmo e golpe especial próprios.
- O objetivo é proteger o humano em **ondas de obsessores** de quatro tipos: rápido, comum, brutamonte e o Obsessor-mor.

Os guardiões são retratados como **protetores com dignidade**: roupas elegantes e rostos calmos ou confiantes. Só os obsessores são criaturas escuras, abstratas e sem símbolos religiosos.

<p align="center">
  <img src="docs/img/escolha.jpg" width="800" alt="Tela de escolha do guardião">
</p>

## Os guardiões

Os personagens **não foram feitos em nenhum programa de 3D nem por IA**. Todos são gerados **inteiramente por código**: malha, esqueleto, textura pintada à mão de forma procedural e animações.

| | Guardião | Estilo | Especial |
|---|---|---|---|
| <img src="docs/img/guardioes/tranca-ruas.png" width="380"> | **Tranca-Ruas**<br>Exu | Forte e equilibrado. Capa em damasco com forro de cetim vermelho, chapéu de aba larga e corrente de ferro. | Corrente de fogo |
| <img src="docs/img/guardioes/marabo.png" width="380"> | **Marabô**<br>Exu | Pesado e implacável. Casaco com abas, ombreiras de ouro e tridente. | Tridente que atravessa |
| <img src="docs/img/guardioes/ze-pilintra.png" width="380"> | **Zé Pilintra**<br>Exu | Rápido nos combos. Terno de linho branco, panamá, sapato bicolor e navalha, com ginga de capoeira. | Navalhada relâmpago |
| <img src="docs/img/guardioes/maria-padilha.png" width="380"> | **Maria Padilha**<br>Pombagira | Alcance e elegância. Corpete com renda, saia rodada vermelha e preta, rosa no cabelo e leque. | Leque de pétalas de fogo |
| <img src="docs/img/guardioes/maria-mulambo.png" width="380"> | **Maria Mulambo**<br>Pombagira | Controle da multidão. Saia de retalhos costurados, xale com franja, turbante e guias de contas. | Rodopio da saia |
| <img src="docs/img/guardioes/rosa-caveira.png" width="380"> | **Rosa Caveira**<br>Pombagira | Golpes devastadores. Maquiagem de caveira, coroa de rosas e foice gravada. | Foice em meia-lua |
| <img src="docs/img/guardioes/cigana.png" width="380"> | **Cigana**<br>Pombagira | Ágil, ataca de longe. Saia de seis faixas, cinto de moedas, lenço e punhal. | Leque de punhais |

### Golpes

Cada guardião tem três golpes leves em combo, um pesado, um especial, esquiva, dano, morte e entrada própria. Os quadros de contato da animação batem com o momento em que o núcleo em Rust aplica o dano.

<p align="center">
  <img src="docs/img/guardioes/tranca-ruas-golpes.png" width="420">
  <img src="docs/img/guardioes/ze-pilintra-golpes.png" width="420">
  <img src="docs/img/guardioes/rosa-caveira-golpes.png" width="420">
  <img src="docs/img/guardioes/cigana-golpes.png" width="420">
</p>

## Como jogar

| Ação | Tecla |
|---|---|
| Mover | `W` `A` `S` `D` |
| Golpe leve (combo de 3) | `J` ou clique esquerdo |
| Golpe pesado | `K` ou clique direito |
| Especial (gasta Axé) | `L` ou `Q` |
| Esquiva | `Espaço` ou `Shift` |
| Pausar | `Esc` ou `P` |
| Pular a abertura | `Enter` |

**No celular:** joystick na esquerda para andar; botões **Leve**, **Pesado**, **Especial** e **Esquiva** na direita; arraste a tela para girar a câmera; toque para pular a abertura.

O Axé enche conforme você acerta os inimigos. Se a aflição do humano chegar ao máximo, a partida está perdida.

<p align="center"><img src="docs/img/padilha-giro.jpg" width="640" alt="Saia da Maria Padilha balançando com física de molas"></p>

## Rodando localmente

**Pré-requisitos:**
- [Node.js](https://nodejs.org) 18 ou mais novo
- [Rust](https://rustup.rs) com o alvo `wasm32-unknown-unknown`
- [wasm-pack](https://rustwasm.github.io/wasm-pack/)

**Instalar e jogar:**

```bash
npm install
npm run dev          # compila o núcleo Rust para WASM e abre o Vite em modo dev
```

| Comando | O que faz |
|---|---|
| `npm run build` | Compila o WASM, checa os tipos e gera o site estático em `dist/` |
| `npm test` | Roda os testes do núcleo Rust |
| `npm run models` | Gera de novo os 9 personagens (`.glb`) a partir do código |
| `npm run models -- cigana` | Gera só um personagem |

No Windows, **`Jogar.bat`** sobe a versão compilada e abre o navegador.

A galeria de conferência dos modelos fica em `galeria.html` e só funciona no modo dev. Ela aceita parâmetros como `?id=cigana&code=4&p=0.3`.

## Arquitetura

```
core/         Rust → WASM: regras do jogo (física, combate, IA, ondas). É a fonte da verdade.
src/          TypeScript + three.js: renderização, animação, HUD e abertura
  main.ts       laço principal; lê o estado do WASM como um Float32Array plano
  models.ts     carrega os GLBs, controlador de animação, molas do tecido, piscar e flash de dano
  cutscene.ts   abertura cinematográfica
  forest.ts     floresta procedural
  touch.ts      controles de toque (joystick e botões) para celular
tools/        gerador procedural dos personagens (Node)
  gen/          esqueleto, formas, atlas UV, pintura, linguagem de animação, exportação GLB
  characters/   um arquivo por personagem: modelo, pintura e golpes
public/models GLBs gerados
```

**Destaques técnicos**
- **O Rust é a autoridade:** toda a lógica roda no WASM. O TypeScript só lê o estado e desenha. As animações de ataque seguem o progresso exportado pelo núcleo, então a pausa de impacto congela a pose no quadro exato.
- **Personagens 100% procedurais:**
  - Corpo contínuo com pesos de até 4 ossos por vértice.
  - Cabeça esculpida a partir de uma esfera deformada.
  - Mãos com dedos.
  - Roupas forradas.
- **Textura pintada no espaço 3D:** cada texel do atlas é calculado a partir da posição e da normal da superfície, com luz e oclusão já pintadas. Os tecidos usam renda, damasco, bordado, retalhos e metal falso, tudo por código.

  <img src="docs/img/atlas-maria-mulambo.png" width="300" alt="Atlas pintado da Maria Mulambo">

- **Tecido com física:** capas, saias, xales, cabelos e correntes usam molas amortecidas que colidem com cápsulas do corpo.
- **Feito para PCs sem placa de vídeo:**
  - 1 material e 1 atlas por personagem, ou seja, 1 draw call.
  - Material Lambert.
  - Resolução dinâmica.
  - Orçamento de triângulos e molas conferido pelo gerador a cada build.
  - Roda em renderização por software (WARP) a cerca de 30 FPS.

## Créditos

Projeto pessoal, desenvolvido com o auxílio do [Claude Code](https://claude.com/claude-code). Todo o conteúdo visual é gerado por código; nenhum modelo, textura ou animação externa foi usado.

Os guardiões são uma homenagem respeitosa às entidades da Umbanda e da Quimbanda.
