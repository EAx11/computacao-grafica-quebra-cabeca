// Por análise: acha a mão -> recorta -> OpenCV prepara o recorte -> grava exemplo ou reconhece
import type { Gesto, PacoteDeQuadro, ParametrosVisao } from '../contrato';
import type { ClassificadorDeGestos } from './classificador';
import {
  centroDaPalma,
  desenharMao,
  formatoDaMao,
  quadradoDaMao,
  type DetectorDeMao,
  type Ponto,
} from './mao';
import type { OpenCV } from './opencv';
import { PreparoDoRecorte } from './recorte';

const LARGURA = 320;
const ALTURA = 240;
const LADO_DO_RECORTE = 160;

export const PARAMETROS_PADRAO: ParametrosVisao = {
  suavizarRecorte: 3,
  igualarLuz: true,
  kVizinhos: 5,
  confiancaMinima: 0.6,
  confirmacoes: 3,
};

export class Visao {
  gravando: Gesto | null = null;
  private readonly video: HTMLVideoElement;
  private readonly detector: DetectorDeMao;
  private readonly classificador: ClassificadorDeGestos;
  private readonly parametros: ParametrosVisao;
  private readonly quadro: CanvasRenderingContext2D;
  /** Cópia do quadro em análise */
  private readonly analisado: CanvasRenderingContext2D;
  private readonly recorte: CanvasRenderingContext2D;
  private readonly recortePreparado: HTMLCanvasElement;
  private readonly preparo: PreparoDoRecorte;
  private readonly saida: CanvasRenderingContext2D;
  private analisando = false;
  private pontos: Ponto[] | null = null;
  private ultimo: { gesto: Gesto | null; confianca: number } = { gesto: null, confianca: 0 };
  private numeroDaPrevisao = 0;

  constructor(
    cv: OpenCV,
    video: HTMLVideoElement,
    saida: HTMLCanvasElement,
    detector: DetectorDeMao,
    classificador: ClassificadorDeGestos,
    parametros: ParametrosVisao,
  ) {
    this.video = video;
    this.detector = detector;
    this.classificador = classificador;
    this.parametros = parametros;
    this.quadro = criarContexto(LARGURA, ALTURA);
    this.analisado = criarContexto(LARGURA, ALTURA);
    this.recorte = criarContexto(LADO_DO_RECORTE, LADO_DO_RECORTE);
    this.recortePreparado = criarContexto(LADO_DO_RECORTE, LADO_DO_RECORTE).canvas;
    this.preparo = new PreparoDoRecorte(cv, LADO_DO_RECORTE);
    saida.width = LARGURA;
    saida.height = ALTURA;
    const contexto = saida.getContext('2d');
    if (!contexto) throw new Error('Canvas 2D indisponível neste navegador');
    this.saida = contexto;
  }

  processar(): PacoteDeQuadro | null {
    const video = this.video;
    if (video.readyState < HTMLMediaElement.HAVE_CURRENT_DATA || video.videoWidth === 0) {
      return null;
    }
    // Espelhado
    const ctx = this.quadro;
    ctx.save();
    ctx.translate(LARGURA, 0);
    ctx.scale(-1, 1);
    ctx.drawImage(video, 0, 0, LARGURA, ALTURA);
    ctx.restore();

    // Análise em segundo plano, uma de cada vez
    if (!this.analisando) {
      this.analisando = true;
      this.analisado.drawImage(ctx.canvas, 0, 0);
      this.analisar()
        .catch((erro: unknown) => console.warn('Falha ao analisar o quadro', erro))
        .finally(() => (this.analisando = false));
    }

    this.saida.drawImage(ctx.canvas, 0, 0);
    if (this.pontos) {
      desenharMao(this.saida, this.pontos);
      // Recorte preparado no canto
      const lado = 80;
      this.saida.drawImage(this.recortePreparado, LARGURA - lado - 4, 4, lado, lado);
      this.saida.strokeStyle = 'white';
      this.saida.lineWidth = 1;
      this.saida.strokeRect(LARGURA - lado - 4, 4, lado, lado);
    }

    const centro = this.pontos ? centroDaPalma(this.pontos) : null;
    return {
      maoVisivel: centro !== null,
      cursor: centro ? { x: centro.x / LARGURA, y: centro.y / ALTURA } : { x: 0.5, y: 0.5 },
      gesto: this.ultimo.gesto,
      confianca: this.ultimo.confianca,
      numeroDaPrevisao: this.numeroDaPrevisao,
    };
  }

  private async analisar(): Promise<void> {
    const imagem = this.analisado.canvas;
    const [mao] = await this.detector.estimateHands(imagem, { flipHorizontal: false });
    if (!mao) {
      this.pontos = null;
      this.ultimo = { gesto: null, confianca: 0 };
      return;
    }
    const pontos = mao.keypoints.map(({ x, y }) => ({ x, y }));
    this.pontos = pontos;

    const q = quadradoDaMao(pontos, LARGURA, ALTURA);
    this.recorte.drawImage(
      imagem,
      q.x,
      q.y,
      q.lado,
      q.lado,
      0,
      0,
      LADO_DO_RECORTE,
      LADO_DO_RECORTE,
    );
    this.preparo.preparar(this.recorte.canvas, this.parametros, this.recortePreparado);
    const formato = formatoDaMao(pontos);

    if (this.gravando) {
      this.classificador.adicionarExemplo(this.recortePreparado, formato, this.gravando);
    } else if (this.classificador.treinado) {
      const previsao = await this.classificador.prever(
        this.recortePreparado,
        formato,
        this.parametros.kVizinhos,
      );
      if (previsao) {
        this.ultimo = previsao;
        this.numeroDaPrevisao++;
      }
    } else {
      this.ultimo = { gesto: null, confianca: 0 };
    }
  }

  liberar(): void {
    this.preparo.liberar();
  }
}

function criarContexto(largura: number, altura: number): CanvasRenderingContext2D {
  const canvas = document.createElement('canvas');
  canvas.width = largura;
  canvas.height = altura;
  const contexto = canvas.getContext('2d');
  if (!contexto) throw new Error('Canvas 2D indisponível neste navegador');
  return contexto;
}
