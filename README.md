<div align="center">

# Turno

**Escalas de trabalho num quadro só: arraste turnos, veja a regra que seria ferida antes de soltar e publique a semana quando ela fechar.**

![Angular](https://img.shields.io/badge/Angular_22-0F0F11?style=flat-square&logo=angular&logoColor=white)
![TypeScript](https://img.shields.io/badge/TypeScript-3178C6?style=flat-square&logo=typescript&logoColor=white)
![RxJS](https://img.shields.io/badge/RxJS-B7178C?style=flat-square&logo=reactivex&logoColor=white)
![Playwright](https://img.shields.io/badge/Playwright-2EAD33?style=flat-square&logo=playwright&logoColor=white)
[![CI](https://github.com/betobelch/turno/actions/workflows/ci.yml/badge.svg)](https://github.com/betobelch/turno/actions/workflows/ci.yml)
[![Licença MIT](https://img.shields.io/badge/licen%C3%A7a-MIT-blue?style=flat-square)](LICENSE)

🇧🇷 Português · [🇺🇸 English](README.en.md)

</div>

![Montagem de uma semana: um turno da tarde é colocado na segunda, a manhã seguinte é recusada por falta de descanso e o padrão 5x2 preenche a equipe](docs/montagem.gif)

**[Abrir o Turno](https://turno.bittracos.workers.dev)**: roda no navegador, sem cadastro.

> [!IMPORTANT]
> As regras deste projeto são exemplos configuráveis e **não são orientação jurídica**. Antes de usar em uma operação real, valide cada valor com o RH e o jurídico, conforme a legislação e os acordos coletivos da categoria.

## O problema

Em garagens, hospitais e lojas, a escala costuma viver numa planilha. Ela aceita qualquer coisa: a mesma pessoa em dois lugares, seis horas de descanso entre dois turnos, um posto vazio no domingo. O erro só aparece quando alguém falta. E cada troca combinada no corredor precisa ser conferida de novo, à mão.

## A solução

- **Quadro da semana e do mês**, com arrastar e soltar, cópia, clique ou teclado. Desfazer e refazer valem para tudo.
- **Validação enquanto você arrasta:** as células que feririam uma regra mudam na hora, e a peça diz o motivo. O bloqueio impede; o alerta avisa.
- **Cobertura por turno e posto** no pé do quadro: escalados, necessários, o que falta e o que sobra.
- **Preenchimento em lote:** padrões 5x2, 6x1 e 12x36 com folgas escalonadas, e cópia para a próxima semana.
- **Rascunho, publicada e fechada:** uma semana com bloqueio não publica.
- **Trocas:** o funcionário pede ou oferece um turno, o colega aceita e o gestor aprova. As regras das duas pessoas são conferidas antes.
- **Painel do dia:** quem está trabalhando, quem entra em seguida e onde falta gente.
- **Relatórios** de horas, horas noturnas, folgas e trocas, com CSV, e a escala da semana em uma folha A4.
- **Português e inglês**, tema claro e escuro, histórico de alterações.

## Tecnologias

- **Angular 22** sem Zone.js: componentes standalone, signals, `@if`/`@for`/`@defer` e formulários reativos tipados.
- **Angular CDK** para arrastar, diálogos, menus e foco. O visual é próprio, sem Angular Material.
- **TypeScript 6** estrito e **RxJS** nos fluxos assíncronos.
- **Vitest**, **Angular Testing Library**, **Playwright** e **axe**.
- **ESLint**, **Prettier** e **GitHub Actions**.

### Arquitetura

```text
src/app/
  domain/      regras, cobertura, padrões, trocas e relatórios: TypeScript puro
  core/        cliente da API, sessão, guards, interceptors, idiomas e relógio
    mock/      API simulada, com atraso e falhas configuráveis
  shared/      ímã, campos, diálogos, avisos e ícones
  features/    uma pasta por tela, carregada sob demanda
e2e/           fluxo completo e acessibilidade, sobre o build de produção
docs/          contrato OpenAPI
tools/         verificador de cores e servidor local do build
```

O domínio não conhece o Angular, e o ESLint impede que passe a conhecer. As telas falam só com um cliente HTTP. Na demonstração, quem responde é um interceptor, que confere perfil, situação da semana e regras como um servidor faria. O contrato está em [docs/openapi.yaml](docs/openapi.yaml), e um teste compara as rotas e os campos dele com os do simulador.

### Servidor real

A [Turno API](https://github.com/betobelch/turno-api), em Java e Spring Boot, segue o mesmo contrato. Com ela no ar em `http://localhost:8080`:

```bash
npm run start:api
```

O comando troca o `environment.ts` pelo `environment.api.ts`, que desliga `useMockApi` e define a `apiUrl`. A entrada passa a pedir e-mail e senha, o token vencido é renovado sozinho e o servidor confirma cada regra durante o arraste. Se duas pessoas mexem na mesma semana, a segunda é avisada e nada se perde em silêncio.

Para publicar assim, acrescente o endereço da API ao `connect-src` em `public/_headers`.

### Motor de regras

Cada regra é uma função pura: recebe os turnos de uma pessoa e o contexto, e devolve os problemas. A escolha entre bloquear, alertar ou desligar é da unidade.

| Regra               | O que confere                                       |
| ------------------- | --------------------------------------------------- |
| Descanso mínimo     | Horas entre o fim de um turno e o começo do próximo |
| Descanso semanal    | Um intervalo contínuo sem trabalho na semana        |
| Horas na semana     | Total sem os intervalos                             |
| Dias seguidos       | Sequência de dias com turno                         |
| Habilidade do posto | O que o posto exige e a pessoa não tem              |
| Indisponibilidade   | Período bloqueado no cadastro                       |
| Sobreposição        | Dois turnos ao mesmo tempo. Sempre bloqueia         |

O motor compara o antes e o depois de uma mudança e só acusa o que ela **cria**. Assim, quem encontra uma escala com problemas consegue consertá-la aos poucos.

O dia de um turno é o dia em que ele começa. Todo cálculo usa minutos corridos, então a noite de sábado para domingo cruza a semana sem caso especial.

### Decisões técnicas

- **Signals para o estado, RxJS para o tempo.** O que está na tela é calculado de sinais. Busca com espera, cancelamento de leituras, nova tentativa e atualização periódica são fluxos.
- **Uma classe por tela em vez de uma biblioteca de estado.** O quadro é o único estado complexo, e cabe em um serviço com o que veio do servidor mais uma fila de edições.
- **Edição otimista com fila.** O ímã fica onde você soltou e a gravação segue atrás, em ordem. Se a rede cai, a edição espera; se o servidor recusa, o quadro volta ao que ele diz.
- **CDK sem listas conectadas.** Cada célula ser uma lista de soltar custaria centenas de alvos. O quadro descobre a célula pela posição do ponteiro.
- **O painel do dia para com a aba escondida** e atualiza ao voltar.

### Decisões de design

A referência é o quadro magnético de escala: linhas finas, fundo de lousa e uma peça por turno. A sombra só existe na peça que está na mão. Cada ímã leva sigla e horário, então a cor nunca é a única pista, e as quatro cores principais seguem distintas em simulação de daltonismo (`npm run cores` confere). Bloqueio e alerta têm ícone e texto.

## Resultado

- **O caminho inteiro funciona no navegador:** montar a semana, ver o conflito, corrigir, publicar, oferecer um turno, aceitar e aprovar.
- **96 testes** unitários e de componentes e **33** no navegador, mais **5** com o servidor real.
- **axe sem violações** WCAG 2.2 A e AA em 14 telas, nos temas claro e escuro.
- **Carga inicial de 107 kB** comprimidos, segundo o relatório do build. As telas chegam sob demanda.
- **Arraste fluido:** com 140 células na tela, 95% dos quadros saíram em até 6,6 ms. O mais lento levou 82 ms. Medido uma vez, no Edge, em um computador comum.
- Os testes e o uso no navegador acharam erros que passariam na leitura: períodos bloqueados sobrepostos podiam ser salvos, e sair do quadro antes de ele carregar quebrava a navegação.

## Como rodar

Requer Node.js 24.

```bash
npm install
npm start          # http://localhost:4200
npm test           # testes unitários e de componentes
npm run e2e        # build e testes no navegador
npm run lint
npm run typecheck
npm run cores      # contraste e daltonismo dos ímãs
npm run start:api  # com a Turno API em http://localhost:8080
```

Na primeira vez, `npx playwright install chromium` baixa o navegador dos testes. Com o Edge instalado, `PW_CHANNEL=msedge` dispensa esse passo.

### Perfis de demonstração

A entrada não pede senha. Os dados ficam no seu navegador e podem ser restaurados em **Simulação da API**, onde também se ajustam o atraso e as falhas.

| Perfil        | Quem                          | O que vê                                        |
| ------------- | ----------------------------- | ----------------------------------------------- |
| Administrador | Otávio Lemos                  | Tudo, incluindo cadastros e regras              |
| Gestor        | Marina Teixeira               | Escala, trocas e relatórios do próprio setor    |
| Funcionário   | Caio Nogueira ou outro colega | A própria escala publicada e as próprias trocas |

As semanas acompanham a data de hoje: a passada está fechada, a atual e a próxima publicadas. Daqui a duas semanas há um rascunho com conflitos, e daqui a três uma semana vazia para montar.

### Publicação

O build é estático, em `dist/turno/browser`, e as rotas precisam cair em `index.html`. O [wrangler.jsonc](wrangler.jsonc) já faz isso na Cloudflare.

## Limitações

- **A demonstração publicada não tem servidor.** A sessão dela não oferece segurança real, e os dados ficam em um navegador só.
- Datas e horas não têm fuso, e a mudança para o horário de verão não é considerada.
- As horas noturnas contam o tempo de relógio, sem a hora noturna reduzida e sem descontar o intervalo.
- Uma semana fechada não pode ser reaberta.
- Em inglês, os nomes cadastrados (turnos, postos, cargos) continuam em português.
- Os testes de navegador rodam só em navegadores Chromium. Firefox e Safari não foram testados.

**Próximas versões:** notificações, geração automática de escala e aplicativo móvel.

## Licença

[MIT](LICENSE). Pessoas, unidades e escalas são fictícias. O sistema não pede nem guarda motivo de afastamento: indisponibilidade é só um período bloqueado.

---

Feito por **Roberto Belchior** · [Bit & Traço](https://any.bittracos.workers.dev)
