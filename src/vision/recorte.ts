// Recorte da mão: GaussianBlur -> HSV -> equalizeHist no V -> RGB
import type { Mat, MatVector } from '@techstark/opencv-js';
import type { ParametrosVisao } from '../contrato';
import type { OpenCV } from './opencv';

export class PreparoDoRecorte {
  private readonly cv: OpenCV;
  private readonly lado: number;
  // Criados uma vez e reutilizados a cada análise
  private readonly entrada: Mat;
  private readonly suave: Mat;
  private readonly rgb: Mat;
  private readonly hsv: Mat;
  private readonly canais: MatVector;
  private readonly saida: Mat;

  constructor(cv: OpenCV, lado: number) {
    this.cv = cv;
    this.lado = lado;
    this.entrada = new cv.Mat(lado, lado, cv.CV_8UC4);
    this.suave = new cv.Mat();
    this.rgb = new cv.Mat();
    this.hsv = new cv.Mat();
    this.canais = new cv.MatVector();
    this.saida = new cv.Mat();
  }

  preparar(origem: HTMLCanvasElement, p: ParametrosVisao, destino: HTMLCanvasElement): void {
    const cv = this.cv;
    const contexto = origem.getContext('2d', { willReadFrequently: true });
    if (!contexto) return;
    this.entrada.data.set(contexto.getImageData(0, 0, this.lado, this.lado).data);

    // Kernel ímpar
    const k = p.suavizarRecorte % 2 === 0 ? p.suavizarRecorte + 1 : p.suavizarRecorte;
    if (k > 1)
      cv.GaussianBlur(this.entrada, this.suave, new cv.Size(k, k), 0, 0, cv.BORDER_DEFAULT);
    else this.entrada.copyTo(this.suave);
    cv.cvtColor(this.suave, this.rgb, cv.COLOR_RGBA2RGB);

    if (p.igualarLuz) {
      cv.cvtColor(this.rgb, this.hsv, cv.COLOR_RGB2HSV);
      cv.split(this.hsv, this.canais);
      const v = this.canais.get(2);
      try {
        cv.equalizeHist(v, v);
        this.canais.set(2, v);
      } finally {
        v.delete();
      }
      cv.merge(this.canais, this.hsv);
      cv.cvtColor(this.hsv, this.rgb, cv.COLOR_HSV2RGB);
    }

    cv.cvtColor(this.rgb, this.saida, cv.COLOR_RGB2RGBA);
    cv.imshow(destino, this.saida);
  }

  liberar(): void {
    for (const mat of [this.entrada, this.suave, this.rgb, this.hsv, this.saida]) mat.delete();
    this.canais.delete();
  }
}
