# Roteiro de estudo para a defesa

Um bloco por assunto: o que o código faz, onde está e as perguntas que o professor provavelmente vai fazer, com resposta.

## Visão geral

O jogo tem duas linhas de montagem. A da foto roda uma vez, quando a foto muda: a imagem passa pelo OpenCV.js, que recorta, ajusta e cria os seis filtros, e cada versão vira a textura de uma face do cubo (`usarImagem` em `src/main.ts`). A da mão roda o tempo todo: o quadro da webcam passa pelo detector de mão do TensorFlow.js, o OpenCV.js prepara um recorte em volta da mão, a MobileNet e o KNN dizem qual é o gesto, e o resultado chega ao jogo num `PacoteDeQuadro` (`src/contrato.ts`).

O que faz a segunda linha rodar sem parar é o loop: `cena.iniciar` registra uma função que o Three.js chama a cada quadro, dentro do `renderer.setAnimationLoop`, e ela chama `processarVisao`.

**Por que separar visão e jogo com um contrato?**
O jogo só lê o pacote (posição da mão, gesto, confiança) e não sabe como ele foi calculado. Por isso o mouse e a mão usam o mesmo controle, e daria para trocar o modelo de mão sem mexer no jogo.

**Por que TypeScript, e por que fixado na versão 6?**
O TypeScript avisa antes de rodar quando um dado é usado do jeito errado; com `strict`, também obriga a tratar valores que podem não existir. A versão 7, que vem no modelo do Vite, ainda não é aceita pelo `typescript-eslint`, e forçar a instalação quebraria o `npm install` de quem clonar.

**Para que serve o `base: './'` no `vite.config.ts`?**
Faz o build usar caminhos relativos, para o site funcionar dentro de uma subpasta, como no GitHub Pages.

## OpenCV.js: a foto e as seis faces

`prepararFoto` (`src/vision/foto.ts`) recorta o quadrado central da imagem (`roi`), redimensiona para 512 x 512 (`resize`), equaliza o brilho se "Realçar claro e escuro" estiver ligado (`equalizeHist` no canal V do HSV) e aplica contraste e brilho (`convertScaleAbs`). `criarFaces` cria as seis versões: original, preto e branco (`cvtColor`), bordas (`GaussianBlur` 5 x 5, `Canny` e `dilate`), sépia (`transform` com uma matriz 3 x 3), desfocada (`GaussianBlur`) e negativo (`bitwise_not`). Todo `cv.Mat` é apagado com `delete()` dentro de um `finally`.

**Por que recortar a foto num quadrado?**
As peças são quadradas. Com uma foto retangular, cada pedaço sairia esticado.

**Como o contraste funciona sem clarear a foto toda?**
`convertScaleAbs` calcula pixel vezes alfa mais beta. Com beta igual a 128 vezes (1 menos alfa), o cinza médio (128) não muda: o contraste afasta os claros e os escuros do meio.

**Por que equalizar só o canal V do HSV?**
No HSV, o brilho (V) fica separado da cor (H e S). Equalizar só o V espalha claros e escuros sem mudar o tom das cores. Equalizar o R, o G e o B separados mudaria as cores.

**O que muda a "sensibilidade das bordas"?**
Os dois limiares do Canny. Um ponto vira borda se a variação de brilho passar do limiar alto, ou passar do baixo estando ligado a uma borda forte. Sensibilidade maior abaixa os limiares, e aparecem mais traços. A dilatação engrossa os traços para eles aparecerem nas peças.

**Por que suavizar antes do Canny?**
O Canny procura variações bruscas de brilho, e o ruído da imagem também é variação brusca. Sem o gaussiano 5 x 5 antes, a face sairia cheia de pontinhos soltos em vez de contornos.

**Como o sépia é feito?**
Cada canal novo é uma mistura dos três antigos: o R novo é 0,393 R + 0,769 G + 0,189 B, e assim para G e B. `transform` aplica essa matriz a todos os pixels.

## OpenCV.js no tempo real: o recorte da mão

`PreparoDoRecorte` (`src/vision/recorte.ts`) recebe o recorte de 160 x 160 em volta da mão e aplica o filtro gaussiano ("Suavizar a mão"), passa para HSV, equaliza o histograma do V ("Igualar a luz") e volta para RGB. O resultado aparece no canto do quadro da câmera: é exatamente o que o classificador vê. Os `cv.Mat` desse preparo são criados uma vez, reaproveitados a cada análise e apagados ao sair da página (`liberar`).

**Onde está o OpenCV enquanto o jogo roda?**
Entre os dois modelos do TensorFlow.js: depois que o detector acha a mão e antes de a MobileNet ver o recorte.

**Por que equalizar o brilho ajuda o classificador?**
Se a sala do jogo for mais escura que a do treino, a mão inteira fica mais escura e menos parecida com os exemplos gravados. A equalização espalha os tons pela faixa toda de brilho, e a mão fica com contraste parecido nas duas situações.

**Por que o filtro precisa ter tamanho ímpar?**
O filtro gaussiano tem um pixel central, com o mesmo número de vizinhos de cada lado. Por isso o código soma 1 quando o valor do painel é par.

## TensorFlow.js: achar a mão

O MediaPipe Hands, na versão `tfjs` (`src/vision/mao.ts`), tem duas partes: um detector, que acha onde a mão está, e um modelo de pontos, que marca 21 pontos (pulso e juntas dos dedos). O centro da palma é a média do pulso com a base dos quatro dedos (pontos 0, 5, 9, 13 e 17) e vira o cursor. Os pesos ficam no projeto, em `public/models/mao/`.

**Por que não procurar a mão pela cor da pele?**
Foi testado e falhou: a cortina bege do quarto tinha, na câmera, o mesmo tom e a mesma saturação da pele, medidos em HSV. O modelo olha o formato da mão (palma e dedos), não só a cor.

**Por que o cursor segue o centro da palma?**
Esses pontos quase não se mexem ao abrir e fechar a mão, então o cursor não pula quando a pessoa pega uma peça.

**Por que a análise roda em segundo plano?**
O detector e a MobileNet levam mais tempo que um quadro. A análise trabalha numa cópia do quadro, com uma trava (`analisando`) para não começar outra antes de terminar, e a animação continua sem esperar.

## TensorFlow.js: reconhecer o gesto

O classificador (`src/vision/classificador.ts`) guarda duas coisas de cada exemplo gravado. A aparência é o recorte resumido pela MobileNet em 1.280 números, divididos pelo próprio tamanho (norma 1). O formato são os 21 pontos em 42 números, medidos a partir do pulso e divididos pelo tamanho da mão. Para reconhecer, o KNN dá uma nota a cada exemplo: 30% vêm da aparência (cosseno) e 70% do formato (distância, virada em nota com exp(-(d/2)²)). Os 5 de nota mais alta votam, e a confiança é a fração dos votos.

**Por que usar a MobileNet em vez de treinar uma rede do zero?**
Treinar do zero exigiria milhares de fotos de mãos. A MobileNet já aprendeu a reconhecer formas com milhões de fotos; usamos só a parte que resume a imagem em números (transfer learning). Com isso, algumas dezenas de exemplos de cada gesto bastam.

**Por que o KNN não precisa de um treino demorado?**
Ele não ajusta pesos: só guarda os exemplos. A "inteligência" está em comparar o quadro atual com os exemplos e deixar os mais parecidos votarem.

**Por que somar aparência e formato?**
Alguns gestos se parecem muito na imagem: a pinça e a mão aberta, por exemplo, mantêm três dedos esticados. O formato separa esses casos, porque mede a posição de cada ponto.

**Por que o formato usa distância e não o cosseno?**
O cosseno mede se dois vetores apontam para o mesmo lado, e duas mãos quaisquer apontam quase para o mesmo lado: pinça e mão aberta deram 0,97. A distância mede quanto cada ponto se afastou.

**Por que dividir as posições pelo tamanho da mão?**
Para o formato não mudar quando a mão está mais perto ou mais longe da câmera, nem conforme o lugar da imagem em que ela está.

**Como vocês garantem que a memória não vaza?**
A extração de características roda dentro de `tf.tidy()`, que apaga os tensores intermediários, e os exemplos são apagados com `dispose()` em "Apagar treino". O painel "Ajustes da mão" mostra os tensores na memória, e o número fica parado durante o jogo.

**Onde o treino fica guardado?**
No `localStorage` do navegador, ao soltar um botão de gravar (`salvar`); ao abrir a página, ele volta (`restaurar`). As aparências vão como bytes em base64, que ocupa cerca de um quarto do tamanho de escrever os números como texto (uns 5 caracteres por número, contra uns 20). Cada gesto guarda no máximo 60 exemplos, menos de 1 MB no total.

**O treino guardado funciona em outra sala?**
O recorte em volta da mão, a equalização do brilho e o formato da mão ajudam bastante. Mesmo assim, se a luz for muito diferente, o certo é apagar o treino e gravar de novo, o que leva menos de um minuto.

## Three.js: a cena e o cubo

A cena (`src/game/cena.ts`) tem uma câmera em perspectiva que orbita o cubo com os `OrbitControls`, três luzes (ambiente, direcional com sombra presa à câmera e um spot que acompanha a peça segurada) e os eixos X, Y e Z (`AxesHelper`) como referência. O cubo (`src/game/cubo.ts`) é uma caixa de vidro com as arestas em `LineSegments`, e cada face é um tabuleiro girado para o seu lado. Cada peça (`src/game/pecas.ts`) é um `PlaneGeometry` com o seu pedaço da foto.

**Como o programa sabe qual face está de frente?**
Cada face tem uma direção (a normal). O programa calcula o produto escalar entre essa direção e a direção do centro do cubo até a câmera, que é o cosseno do ângulo entre as duas. A face de maior cosseno é a que está mais de frente (`faceDeFrente`).

**Como um pedaço da foto vira uma peça?**
A foto da face é uma `CanvasTexture`. Cada peça usa um clone dela que muda só o `repeat` (o tamanho do pedaço) e o `offset` (onde ele começa). A imagem vai para a GPU uma vez só, mesmo com 16 peças.

**Onde estão as texturas dinâmicas?**
São duas. As fotos das faces, redesenhadas quando um ajuste da foto muda: cada peça recebe `needsUpdate = true` e a imagem nova vai para a GPU (`atualizarFotos`). E o quadro da câmera com o desenho da mão, atualizado a cada quadro num plano preso à câmera da cena (`mostrarCanvasEm`).

**Por que a câmera não atravessa o cubo quando vai de uma face para outra?**
Ela gira em volta do centro: o código calcula a rotação que leva a direção atual até a da face nova (um quatérnion) e aplica essa rotação aos poucos (interpolação esférica, o `slerp`).

**Por que as animações têm a mesma velocidade em qualquer computador?**
Elas usam o tempo decorrido (`THREE.Timer`), não a contagem de quadros. A 20 ou a 60 FPS, a peça leva o mesmo tempo para trocar de lugar.

**Como vocês garantem que o embaralhamento tem solução?**
Num quebra-cabeça de troca, qualquer arrumação tem solução, porque dá para levar cada peça à casa certa, uma troca por vez. O sorteio usa o Fisher-Yates e se repete até pelo menos 3/4 das peças estarem fora do lugar, para nunca começar resolvido.

## Integração: do gesto à peça

O controle (`src/game/controle.ts`) não sabe se o comando vem do mouse ou da mão: recebe a posição de 0 a 1 sobre a face e os pedidos de pegar e soltar. No modo mão, a faixa de 15% a 85% da imagem vira a face inteira (`MARGEM_DA_MAO` em `src/main.ts`), a média das últimas 6 posições tira a tremedeira e o ímã puxa o cursor para o centro da casa mais próxima.

**Por que as peças trocam de lugar em vez de serem arrastadas?**
A mão na webcam treme e não tem precisão para encaixar uma peça solta num ponto exato. Trocando casas, basta escolher a casa certa, e o ímã ajuda nisso.

**Como vocês evitam que um erro do classificador solte a peça no meio do caminho?**
A ação só acontece quando o gesto muda e o gesto novo aparece em 3 previsões seguidas, cada uma com pelo menos 60% de confiança (`ConfirmacaoDeGesto`). Uma ou duas previsões erradas no meio são ignoradas.

**Por que às vezes o primeiro gesto não pega a peça?**
O primeiro gesto confirmado só marca o ponto de partida, porque a ação é a mudança de gesto. Quem começa com a mão no gesto de pegar precisa fazer o gesto de soltar e depois o de pegar de novo.

**Por que contar previsões e não quadros?**
A análise demora mais que um quadro, então o mesmo resultado chega em vários quadros seguidos. Contar quadros faria uma única previsão valer como várias. Cada previsão tem um número (`numeroDaPrevisao`), e só um número novo conta.

**E se a luz da sala atrapalhar na apresentação?**
O jogo inteiro funciona com o mouse: clicar pega e solta, arrastar gira o cubo. Basta trocar "Controle" para "Mouse" no painel.
