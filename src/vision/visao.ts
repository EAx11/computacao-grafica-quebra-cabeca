import type { PacoteDeQuadro } from '../contrato';
import { centroDaPalma, desenharMao, type DetectorDeMao, type Ponto } from './mao';

const LARGURA = 320;
const ALTURA = 240;

export class Visao {
  private readonly video: HTMLVideoElement;
  private readonly detector: DetectorDeMao;
  private readonly quadro: CanvasRenderingContext2D;
  /** Cópia do quadro em análise */
  private readonly analisado: CanvasRenderingContext2D;
  private readonly saida: CanvasRenderingContext2D;
  private analisando = false;
  private pontos: Ponto[] | null = null;

  constructor(video: HTMLVideoElement, saida: HTMLCanvasElement, detector: DetectorDeMao) {
    this.video = video;
    this.detector = detector;
    this.quadro = criarContexto(LARGURA, ALTURA);
    this.analisado = criarContexto(LARGURA, ALTURA);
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
    if (this.pontos) desenharMao(this.saida, this.pontos);

    const centro = this.pontos ? centroDaPalma(this.pontos) : null;
    return {
      maoVisivel: centro !== null,
      cursor: centro ? { x: centro.x / LARGURA, y: centro.y / ALTURA } : { x: 0.5, y: 0.5 },
      gesto: null,
      confianca: 0,
      numeroDaPrevisao: 0,
    };
  }

  private async analisar(): Promise<void> {
    const [mao] = await this.detector.estimateHands(this.analisado.canvas, {
      flipHorizontal: false,
    });
    this.pontos = mao ? mao.keypoints.map(({ x, y }) => ({ x, y })) : null;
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
