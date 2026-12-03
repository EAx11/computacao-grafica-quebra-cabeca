import * as tf from '@tensorflow/tfjs';
import * as THREE from 'three';
import './style.css';
import {
  carregarArquivoDeImagem,
  carregarImagemDeExemplo,
  explicarErroDaCamera,
  iniciarWebcam,
  tirarFoto,
} from './capture';
import { Cena } from './game/cena';
import { ConfirmacaoDeGesto, Controle } from './game/controle';
import { Cubo } from './game/cubo';
import { LADO_TABULEIRO } from './game/tabuleiro';
import { Interface, formatarTempo, type ModoDeControle } from './ui';
import { AJUSTES_PADRAO, NOMES_DAS_FACES, criarFaces, prepararFoto } from './vision/foto';
import { ClassificadorDeGestos } from './vision/classificador';
import { criarDetectorDeMao } from './vision/mao';
import { carregarOpenCV, type OpenCV } from './vision/opencv';
import { PARAMETROS_PADRAO, Visao } from './vision/visao';

const PAUSA_ANTES_DE_EMBARALHAR = 1.0;
const PAUSA_ANTES_DA_PROXIMA_FACE = 0.8;

const TEXTO_PEGAR = 'Clique numa peça para pegar. Arraste para girar o cubo.';
const TEXTO_SOLTAR = 'Agora clique na casa para onde ela vai. As duas trocam de lugar.';
const TEXTO_PEGAR_MAO = 'Faça o gesto de pegar sobre uma peça.';
const TEXTO_SOLTAR_MAO = 'Leve a peça até a casa e faça o gesto de soltar.';
const TEXTO_TREINAR =
  'Grave os gestos de pegar e de soltar em "Treinar modelo" (uns 5 segundos cada) para jogar com a mão.';
// A palma quase nunca chega à beirada da imagem: a faixa de 15% a 85% vira a face inteira
const MARGEM_DA_MAO = 0.15;

const cena = new Cena(document.getElementById('cena') as HTMLElement);
const controle = new Controle();

let cv: OpenCV | null = null;
const parametrosVisao = { ...PARAMETROS_PADRAO };
const ajustesFoto = { ...AJUSTES_PADRAO };
let origemDaFoto: HTMLCanvasElement | null = null;
const classificador = new ClassificadorDeGestos();
let visao: Visao | null = null;
let texturaCamera: THREE.CanvasTexture | null = null;
let modoControle: ModoDeControle = 'mouse';
const confirmacao = new ConfirmacaoDeGesto();
const foto = document.createElement('canvas');
let fotosDasFaces: HTMLCanvasElement[] = [];

let colunas = 2;
let cubo: Cubo | null = null;
let faceAtiva = -1;
let agora = 0;
let embaralharEm: number | null = null;
let liberarEm: number | null = null;
let proximaFaceEm: number | null = null;
let inicioDaPartida: number | null = null;
let duracaoFinal: number | null = null;

const ui = new Interface(
  {
    mudarControle: (modo) => {
      controle.cancelar();
      modoControle = modo;
      // Média das últimas 6 posições da mão
      controle.janelaSuavizacao = modo === 'mao' ? 6 : 1;
    },
    ligarCamera: () => ligarCamera(),
    tirarFoto: () => {
      const quadro = tirarFoto(ui.video);
      if (quadro) usarImagem(quadro);
      else ui.mostrarInstrucao('A câmera ainda não está pronta. Tente de novo em instantes.');
    },
    importarFoto: (arquivo) => {
      carregarArquivoDeImagem(arquivo)
        .then(usarImagem)
        .catch((erro: unknown) => {
          console.error(erro);
          ui.mostrarInstrucao('Não deu para abrir essa imagem. Tente outra.');
        });
    },
    mudarPecas: (n) => {
      colunas = n;
      comecarPartida();
    },
    embaralhar: () => comecarPartida(),
    centralizar: () => {
      if (cubo) cena.olharPara(cubo.direcaoDaFace(Math.max(0, faceAtiva)));
    },
    gravar: (gesto) => {
      if (!visao) return;
      if (gesto === null && visao.gravando !== null) classificador.salvar();
      visao.gravando = gesto;
    },
    ajustarFoto: () => {
      if (!cv || !origemDaFoto) return;
      prepararFoto(cv, origemDaFoto, ajustesFoto, foto);
      criarFaces(cv, foto, ajustesFoto, fotosDasFaces);
      cubo?.atualizarFotos();
    },
    apagarTreino: () => {
      classificador.limpar();
      ui.mostrarTreino(classificador.contagem);
    },
  },
  parametrosVisao,
  ajustesFoto,
);

function ligarCamera(): void {
  ui.mostrarLegendaDaCamera('Ligando a câmera…');
  iniciarWebcam(ui.video)
    .then(() => ui.mostrarLegendaDaCamera('Câmera'))
    .catch((erro: unknown) => {
      console.warn(erro);
      ui.mostrarLegendaDaCamera(explicarErroDaCamera(erro));
    });
}
ligarCamera();

carregarOpenCV()
  .then(async (carregado) => {
    cv = carregado;
    usarImagem(await carregarImagemDeExemplo());
    ui.mostrarLegendaDaCamera('Carregando o reconhecimento da mão…');
    return classificador.carregar().then(async () => {
      const detector = await criarDetectorDeMao();
      classificador.restaurar();
      ui.mostrarTreino(classificador.contagem);
      visao = new Visao(
        carregado,
        ui.video,
        ui.canvasCamera,
        detector,
        classificador,
        parametrosVisao,
      );
      ui.mostrarQuadroProcessado();
      texturaCamera = cena.mostrarCanvasEm(ui.canvasCamera, ui.lugarDaCamera);
    });
  })
  .catch((erro: unknown) => {
    console.error(erro);
    ui.mostrarInstrucao('Não foi possível carregar a visão. Recarregue a página.');
  });

function usarImagem(origem: HTMLCanvasElement): void {
  if (!cv) return;
  origemDaFoto = origem;
  prepararFoto(cv, origem, ajustesFoto, foto);
  fotosDasFaces = criarFaces(cv, foto, ajustesFoto);
  comecarPartida();
}

function comecarPartida(): void {
  if (fotosDasFaces.length === 0) return;
  cubo?.liberar();
  const novo = new Cubo(colunas, fotosDasFaces, cena.anisotropia);
  novo.faces.forEach((face) => (face.aoResolver = () => aoMontarFace(novo)));
  cena.cena.add(novo.grupo);
  cubo = novo;
  faceAtiva = -1;
  controle.ativo = false;
  liberarEm = proximaFaceEm = inicioDaPartida = duracaoFinal = null;
  embaralharEm = agora + PAUSA_ANTES_DE_EMBARALHAR;
  cena.olharPara(novo.direcaoDaFace(0));
  ui.mostrarInstrucao('Olhe bem a foto…');
}

function aoMontarFace(montado: Cubo): void {
  if (montado.facesCompletas < montado.faces.length) {
    proximaFaceEm = agora + PAUSA_ANTES_DA_PROXIMA_FACE;
    return;
  }
  duracaoFinal = inicioDaPartida === null ? 0 : agora - inicioDaPartida;
  controle.ativo = false;
  ui.mostrarInstrucao(
    `Você montou o cubo: ${montado.movimentos} movimentos em ${formatarTempo(duracaoFinal)}!`,
  );
}

function acompanharFaceDeFrente(c: Cubo): void {
  const deFrente = c.faceDeFrente(cena.camera);
  if (deFrente === faceAtiva) return;
  controle.cancelar();
  faceAtiva = deFrente;
  const face = c.faces[deFrente];
  controle.usarTabuleiro(face);
  ui.mostrarFace(fotosDasFaces[deFrente], NOMES_DAS_FACES[deFrente]);
}

// Mouse: mover = cursor, clicar = pegar ou soltar, arrastar = girar o cubo
const MARGEM_DO_CLIQUE = 0.08;
// Pixels que o mouse pode andar com o botão apertado e ainda contar como clique
const TOLERANCIA_DO_CLIQUE = 6;
let mouseSobreFace = false;
let inicioDoClique: { x: number; y: number } | null = null;
const canvas = cena.renderer.domElement;

canvas.addEventListener('pointermove', (evento) => {
  if (!cubo || faceAtiva < 0 || modoControle === 'mao') return;
  const face = cubo.faces[faceAtiva];
  const local = cena.pontoSobPonteiro(
    evento.clientX,
    evento.clientY,
    face.grupo,
    face.centroDaCasa(0).z,
  );
  if (!local) return;
  const u = local.x / LADO_TABULEIRO + 0.5;
  const v = 0.5 - local.y / LADO_TABULEIRO;
  const m = MARGEM_DO_CLIQUE;
  mouseSobreFace = u > -m && u < 1 + m && v > -m && v < 1 + m;
  controle.moverCursor(u, v);
});

canvas.addEventListener('pointerdown', (evento) => {
  if (evento.button === 0) inicioDoClique = { x: evento.clientX, y: evento.clientY };
});

canvas.addEventListener('pointerup', (evento) => {
  if (evento.button !== 0 || !inicioDoClique) return;
  const andou = Math.hypot(evento.clientX - inicioDoClique.x, evento.clientY - inicioDoClique.y);
  inicioDoClique = null;
  if (andou <= TOLERANCIA_DO_CLIQUE && mouseSobreFace && modoControle === 'mouse') {
    controle.alternar();
  }
});

window.addEventListener('keydown', (evento) => {
  if (evento.key === 'Escape') controle.cancelar();
});

const pontoDaLuz = new THREE.Vector3();

cena.iniciar((instante, dt) => {
  agora = instante;
  ui.stats.update();
  processarVisao();
  const c = cubo;
  if (!c) return;

  if (embaralharEm !== null && agora >= embaralharEm) {
    embaralharEm = null;
    liberarEm = agora + c.embaralhar(agora);
    ui.mostrarInstrucao('Embaralhando…');
  }
  if (liberarEm !== null && agora >= liberarEm) {
    liberarEm = null;
    inicioDaPartida = agora;
  }
  if (proximaFaceEm !== null && agora >= proximaFaceEm) {
    proximaFaceEm = null;
    const proxima = c.proximaFaceIncompleta(Math.max(0, faceAtiva));
    if (proxima !== null) cena.olharPara(c.direcaoDaFace(proxima));
  }

  acompanharFaceDeFrente(c);
  const emPartida = inicioDaPartida !== null && duracaoFinal === null;
  const faceDaVez = c.faces[faceAtiva];
  controle.ativo = emPartida && !faceDaVez.completo;

  c.atualizar(agora, dt);
  controle.atualizar(agora, dt);

  if (controle.ativo) ui.mostrarInstrucao(textoDaVez());
  else if (emPartida && duracaoFinal === null && faceDaVez.completo) {
    ui.mostrarInstrucao('Face pronta! Arraste para girar o cubo até outra face.');
  }
  const segundos = duracaoFinal ?? (inicioDaPartida === null ? 0 : agora - inicioDaPartida);
  ui.mostrarPlacar(c.movimentos, segundos, c.facesCompletas);

  const intensidade = controle.segurando ? 26 : controle.ativo ? 8 : 0;
  cena.iluminar(controle.pontoDeInteresse(pontoDaLuz), intensidade);
});

function textoDaVez(): string {
  if (modoControle === 'mouse') return controle.segurando ? TEXTO_SOLTAR : TEXTO_PEGAR;
  if (!classificador.treinado) return TEXTO_TREINAR;
  return controle.segurando ? TEXTO_SOLTAR_MAO : TEXTO_PEGAR_MAO;
}

function processarVisao(): void {
  if (!visao) return;
  const pacote = visao.processar();
  if (!pacote) return;
  if (texturaCamera) texturaCamera.needsUpdate = true;
  ui.mostrarTreino(classificador.contagem);
  ui.mostrarGesto(pacote.gesto, pacote.confianca, pacote.maoVisivel);
  ui.mostrarTensores(tf.memory().numTensors);
  ui.mostrarLegendaDaCamera(pacote.maoVisivel ? 'Mão encontrada' : 'Mostre a mão para a câmera');

  const p = parametrosVisao;
  const acao = confirmacao.atualizar(
    pacote.gesto,
    pacote.confianca,
    pacote.numeroDaPrevisao,
    p.confiancaMinima,
    p.confirmacoes,
  );
  if (modoControle !== 'mao') return;
  if (pacote.maoVisivel) {
    const ajustar = (t: number): number => (t - MARGEM_DA_MAO) / (1 - 2 * MARGEM_DA_MAO);
    controle.moverCursor(ajustar(pacote.cursor.x), ajustar(pacote.cursor.y));
  }
  if (acao === 'pegar') controle.pegar();
  else if (acao === 'soltar') controle.soltar();
}

// Ao sair da página de vez (fora do cache de voltar), apaga os cv.Mat fixos do recorte
window.addEventListener('pagehide', (evento) => {
  if (!evento.persisted) visao?.liberar();
});
