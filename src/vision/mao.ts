// Detector de mão (MediaPipe Hands na versão tfjs): 21 pontos por mão
import * as deteccaoDeMao from '@tensorflow-models/hand-pose-detection';

export interface Ponto {
  x: number;
  y: number;
}

export type DetectorDeMao = deteccaoDeMao.HandDetector;

export async function criarDetectorDeMao(): Promise<DetectorDeMao> {
  const pasta = `${import.meta.env.BASE_URL}models/mao`;
  return deteccaoDeMao.createDetector(deteccaoDeMao.SupportedModels.MediaPipeHands, {
    runtime: 'tfjs',
    modelType: 'lite',
    maxHands: 1,
    detectorModelUrl: `${pasta}/detector/model.json`,
    landmarkModelUrl: `${pasta}/pontos/model.json`,
  });
}

// Pulso e base dos quatro dedos
const PALMA = [0, 5, 9, 13, 17];

export function centroDaPalma(pontos: Ponto[]): Ponto {
  let x = 0;
  let y = 0;
  for (const i of PALMA) {
    x += pontos[i].x;
    y += pontos[i].y;
  }
  return { x: x / PALMA.length, y: y / PALMA.length };
}

/** Quadrado em volta da mão, com folga, dentro do quadro */
export function quadradoDaMao(
  pontos: Ponto[],
  largura: number,
  altura: number,
): { x: number; y: number; lado: number } {
  const xs = pontos.map((p) => p.x);
  const ys = pontos.map((p) => p.y);
  const minX = Math.min(...xs);
  const maxX = Math.max(...xs);
  const minY = Math.min(...ys);
  const maxY = Math.max(...ys);
  const lado = Math.min(Math.max(maxX - minX, maxY - minY) * 1.4, largura, altura);
  const x = Math.min(Math.max((minX + maxX) / 2 - lado / 2, 0), largura - lado);
  const y = Math.min(Math.max((minY + maxY) / 2 - lado / 2, 0), altura - lado);
  return { x, y, lado };
}

/** (x, y) de cada ponto em relação ao pulso, dividido pelo tamanho da mão */
export function formatoDaMao(pontos: Ponto[]): number[] {
  const pulso = pontos[0];
  const baseDoMedio = pontos[9];
  const tamanho = Math.hypot(baseDoMedio.x - pulso.x, baseDoMedio.y - pulso.y) || 1;
  return pontos.flatMap((p) => [(p.x - pulso.x) / tamanho, (p.y - pulso.y) / tamanho]);
}

const LIGACOES = [
  [0, 1, 2, 3, 4],
  [0, 5, 6, 7, 8],
  [5, 9, 10, 11, 12],
  [9, 13, 14, 15, 16],
  [13, 17, 18, 19, 20],
  [0, 17],
];

export function desenharMao(ctx: CanvasRenderingContext2D, pontos: Ponto[]): void {
  ctx.strokeStyle = 'rgb(60, 230, 110)';
  ctx.lineWidth = 2;
  for (const cadeia of LIGACOES) {
    ctx.beginPath();
    cadeia.forEach((i, n) => {
      if (n === 0) ctx.moveTo(pontos[i].x, pontos[i].y);
      else ctx.lineTo(pontos[i].x, pontos[i].y);
    });
    ctx.stroke();
  }
  const centro = centroDaPalma(pontos);
  ctx.fillStyle = 'rgb(255, 60, 60)';
  ctx.beginPath();
  ctx.arc(centro.x, centro.y, 5, 0, Math.PI * 2);
  ctx.fill();
}
