# Quebra-cabeça com gestos

Projeto da N2 de Processamento Digital de Imagens e Computação Gráfica (PUC Goiás).

Um cubo 3D com um quebra-cabeça em cada face, montado com a mão diante da webcam. O jogador tira uma foto (ou importa uma imagem), o OpenCV.js cria seis versões dela, uma por face do cubo, e cada face é cortada em peças embaralhadas. Com a mão, o jogador move um cursor sobre a face, faz o gesto de pegar sobre uma peça e o gesto de soltar sobre outra casa, e as duas peças trocam de lugar. O cubo é girado com o mouse, e ao terminar uma face a câmera vai sozinha para a próxima. Tudo roda no navegador, sem servidor.

**Jogar online:** https://eax11.github.io/computacao-grafica-quebra-cabeca/ (permitir o uso da câmera).

![Cubo com a face original de frente](docs/capturas/1-cubo-de-frente.png)

## Integrantes

- Eliel Alexander Lima Barcelos
- Matheus Alves Severino

## Como executar

É preciso ter o Node.js 20.19 ou mais recente (ou 22.12 em diante).

```bash
npm install
npm run dev
```

Abrir o endereço que aparece no terminal (normalmente `http://localhost:5173`) e permitir o uso da câmera. A webcam só funciona em `localhost` ou em HTTPS.

Para gerar e conferir a versão final:

```bash
npm run build
npm run preview
```

O jogo abre com uma imagem de exemplo e já dá para jogar com o mouse: clicar numa peça pega, clicar noutra casa troca as duas, Esc devolve a peça segurada, arrastar gira o cubo e a roda do mouse aproxima ou afasta. Para jogar com a mão:

1. Em "Opções", escolher "Mão" em "Controle".
2. Em "Treinar modelo", segurar "Gravar gesto de pegar" por uns 5 segundos fazendo o gesto de pegar (sugestão: mão fechada) e depois segurar "Gravar gesto de soltar" fazendo o outro gesto (sugestão: mão aberta).
3. Mover a mão para levar o cursor até uma peça, fazer o gesto de pegar, levar até outra casa e fazer o gesto de soltar.

O treino fica salvo no navegador (`localStorage`); "Apagar treino" recomeça do zero. "Tirar foto" usa o quadro da webcam naquele instante e "Importar foto" usa uma imagem do computador; as duas recomeçam a partida com a foto nova.

## Pipeline

```text
webcam (320 x 240, espelhada)
  -> TensorFlow.js: detector de mão MediaPipe Hands acha a mão e 21 pontos
  -> recorte quadrado em volta da mão (160 x 160)
  -> OpenCV.js: suavização gaussiana e equalização do brilho em HSV
  -> TensorFlow.js: MobileNet resume a aparência do recorte; KNN compara
     aparência e formato da mão com os exemplos gravados e diz "pegar" ou "soltar"
  -> confirmação do gesto (3 previsões seguidas com confiança mínima)
  -> Three.js: cursor sobre a face, pegar, soltar e trocar as peças
```

Em tempo real, a cada quadro:

1. **Captura.** O quadro da webcam é desenhado espelhado num canvas de 320 x 240. A análise roda em segundo plano, sobre uma cópia do quadro, e a animação não espera por ela.
2. **IA, achar a mão.** O modelo MediaPipe Hands (`@tensorflow-models/hand-pose-detection`, versão `tfjs`) devolve 21 pontos da mão. O centro da palma (média do pulso e da base dos quatro dedos) vira a posição do cursor.
3. **PDI, preparar o recorte.** Um quadrado em volta da mão é recortado e passa pelo OpenCV.js: suavização gaussiana para tirar o ruído da câmera e equalização do histograma do canal V (brilho) em HSV, para o gesto ficar parecido com os exemplos gravados mesmo que a luz da sala mude.
4. **IA, reconhecer o gesto.** A MobileNet transforma o recorte em 1.280 números que resumem a aparência. Os 21 pontos viram 42 números que descrevem o formato da mão, sem depender do tamanho nem da posição dela na imagem. Um KNN escrito no projeto dá uma nota a cada exemplo gravado (30% aparência, pelo cosseno, e 70% formato, pela distância) e os 5 exemplos de nota mais alta votam.
5. **Cena 3D.** O cursor se move sobre a face que está de frente, com um ímã que o puxa para o centro da casa mais próxima. Quando o gesto muda de "soltar" para "pegar" e se mantém por 3 previsões seguidas, a peça é pegada; na mudança contrária, é solta e troca de lugar com a peça daquela casa.

Fora do tempo real, a foto passa uma vez pelo OpenCV.js (recorte, tamanho, contraste e os seis filtros) e o resultado vira as texturas das faces do cubo. Os ajustes do painel "Ajustes da foto" refazem as faces na hora.

![Cubo girado mostrando as faces de bordas, preto e branco e original](docs/capturas/2-cubo-girado.png)

## Técnicas de PDI (OpenCV.js)

| Categoria | Operação | Onde | Ajuste no painel |
|---|---|---|---|
| Transformação geométrica | Recorte do quadrado central (`roi`) e redimensionamento para 512 x 512 (`resize`) | Foto | |
| Espaço de cor | RGB para HSV, RGB para tons de cinza (`cvtColor`) | Foto, face "Preto e branco", recorte da mão | |
| Histograma | Equalização do canal V em HSV (`equalizeHist`) | Foto e recorte da mão | "Realçar claro e escuro", "Igualar a luz" |
| Intensidade | Contraste e brilho (`convertScaleAbs`) | Foto | "Contraste", "Brilho" |
| Suavização | Filtro gaussiano (`GaussianBlur`) | Face "Desfocada", face "Bordas" (antes do Canny) e recorte da mão | "Desfocada: força", "Suavizar a mão" |
| Detecção de bordas | Canny | Face "Bordas" | "Bordas: sensibilidade" |
| Morfologia | Dilatação (`dilate`) para engrossar os traços do Canny | Face "Bordas" | |
| Transformação de cor | Matriz 3x3 do sépia (`transform`) | Face "Sépia" | |
| Operação lógica | Negativo (`bitwise_not`) | Face "Negativo" | |

Todo `cv.Mat` criado é apagado com `delete()`, a maioria dentro de um `finally`. Os `cv.Mat` do recorte da mão são criados uma vez, reaproveitados a cada análise e apagados ao sair da página.

![Nove peças por face e o painel de ajustes da foto aberto](docs/capturas/3-nove-pecas-e-ajustes.png)

## Aprendizado de máquina (TensorFlow.js)

- **Detector de mão:** MediaPipe Hands, modelo `lite`, no backend WebGL. Roda em tempo real sobre o quadro de 320 x 240.
- **Classificador treinado pelo jogador:** transfer learning com a MobileNet v2 (alpha 0,5), como no tutorial da disciplina, mais o formato da mão. O KNN é escrito no próprio projeto (`src/vision/classificador.ts`), sem o pacote `knn-classifier`.
- **Memória:** `tf.tidy()` em toda extração de características e `dispose()` nos exemplos ao apagar o treino. O painel "Ajustes da mão" mostra o número de tensores, que fica estável durante o jogo.

Os pesos dos modelos ficam no próprio projeto, em `public/models/`, para o jogo não depender de site de terceiros.

## Cena 3D (Three.js)

- Câmera em perspectiva orbitando o cubo com `OrbitControls`. A face ativa é a de maior produto escalar entre a sua direção e a direção da câmera; ao terminar uma face, a câmera viaja em arco (`slerp`) até a próxima.
- Três luzes: `AmbientLight`, `DirectionalLight` com sombra (presa à câmera) e um `SpotLight` que acompanha a peça segurada (e, mais fraco, o cursor).
- Cubo de vidro (`BoxGeometry` com `MeshStandardMaterial` transparente) com as arestas em `LineSegments`; peças em `PlaneGeometry`, eixos com `AxesHelper`.
- Texturas dinâmicas (`CanvasTexture`): as fotos das faces, redesenhadas quando um ajuste muda, e o quadro da câmera com o desenho da mão, atualizado todo quadro numa tela presa à câmera da cena.
- Animações com o tempo decorrido (`THREE.Timer`) dentro do `renderer.setAnimationLoop`: embaralhar, levantar a peça, trocar em arco, brilho ao encaixar e voo da câmera.
- FPS na tela com o stats.js.

## Estrutura do código

```text
src/
├── main.ts              liga captura, visão, jogo e interface; mouse, loop e modo mão
├── contrato.ts          dados que a visão entrega ao jogo a cada quadro
├── capture.ts           webcam, foto na hora, imagem de arquivo e imagem de exemplo
├── ui.ts                status, placar, painel lil-gui e stats.js
├── vision/
│   ├── opencv.ts        carregamento do OpenCV.js
│   ├── foto.ts          OpenCV na foto: recorte, tamanho, contraste e os seis filtros
│   ├── recorte.ts       OpenCV no recorte da mão: gaussiano e equalização em HSV
│   ├── mao.ts           detector de mão, centro da palma e formato da mão
│   ├── classificador.ts MobileNet, KNN e treino no localStorage
│   ├── visao.ts         junta captura, detector, recorte e classificador
│   └── semMediapipe.ts  substituto do @mediapipe/hands no build
└── game/
    ├── cena.ts          renderer, câmera, luzes, OrbitControls e loop
    ├── cubo.ts          seis tabuleiros nas faces e a face de frente
    ├── tabuleiro.ts     uma face: casas, peças, embaralhar e trocar
    ├── pecas.ts         peça com o pedaço da foto e as animações
    └── controle.ts      cursor com ímã, pegar, soltar e confirmação do gesto
```

## Publicação

O repositório tem um workflow (`.github/workflows/deploy.yml`) que, a cada push na branch `main`, roda `npm ci` e `npm run build` e publica a pasta `dist` no GitHub Pages, em https://eax11.github.io/computacao-grafica-quebra-cabeca/. Para ativar num fork: em Settings, Pages, escolher "GitHub Actions" como fonte. O `vite.config.ts` usa `base: './'`, então o build funciona com qualquer nome de repositório. O GitHub Pages usa HTTPS, o que permite a webcam.

## Uso de IA

O código, os textos e esta documentação foram gerados com o Claude Code (Anthropic) e revisados pelos integrantes, que conduziram as decisões do projeto: o tema, a troca de peças em vez de arrastar, a mão achada por modelo em vez da cor da pele, o visual simples e o que entra ou sai do jogo. O roteiro de estudo usado para dominar o código está em `docs/defesa.md`.

O classificador segue a ideia do tutorial "Nave 3D controlada pela webcam", da disciplina: MobileNet como extrator de características e KNN treinado no navegador.
