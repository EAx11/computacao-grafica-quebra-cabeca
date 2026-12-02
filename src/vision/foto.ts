// Foto: recorte quadrado, resize, equalização opcional, contraste e brilho; depois os filtros das faces
import type { Mat } from '@techstark/opencv-js';
import type { OpenCV } from './opencv';

const TAMANHO_FOTO = 512;

export interface AjustesFoto {
  contraste: number;
  brilho: number;
  realcarCores: boolean;
  sensibilidadeBordas: number;
  forcaDesfoque: number;
}

export const AJUSTES_PADRAO: AjustesFoto = {
  contraste: 1.1,
  brilho: 0,
  realcarCores: false,
  sensibilidadeBordas: 80,
  forcaDesfoque: 21,
};

export function prepararFoto(
  cv: OpenCV,
  origem: HTMLCanvasElement,
  ajustes: AjustesFoto,
  destino: HTMLCanvasElement,
): void {
  const imagem = cv.imread(origem); // RGBA
  const lado = Math.min(imagem.cols, imagem.rows);
  const x = Math.floor((imagem.cols - lado) / 2);
  const y = Math.floor((imagem.rows - lado) / 2);
  // A roi não copia pixels, mas também precisa de delete()
  const quadrado = imagem.roi(new cv.Rect(x, y, lado, lado));
  const redimensionada = new cv.Mat();
  const rgb = new cv.Mat();
  const hsv = new cv.Mat();
  const canais = new cv.MatVector();
  try {
    const interpolacao = lado > TAMANHO_FOTO ? cv.INTER_AREA : cv.INTER_LINEAR;
    cv.resize(
      quadrado,
      redimensionada,
      new cv.Size(TAMANHO_FOTO, TAMANHO_FOTO),
      0,
      0,
      interpolacao,
    );
    cv.cvtColor(redimensionada, rgb, cv.COLOR_RGBA2RGB);

    if (ajustes.realcarCores) {
      // Equaliza só o V do HSV, sem mudar o matiz
      cv.cvtColor(rgb, hsv, cv.COLOR_RGB2HSV);
      cv.split(hsv, canais);
      const v = canais.get(2);
      try {
        cv.equalizeHist(v, v);
        canais.set(2, v);
      } finally {
        v.delete();
      }
      cv.merge(canais, hsv);
      cv.cvtColor(hsv, rgb, cv.COLOR_HSV2RGB);
    }

    // pixel * alfa + beta; com beta = 128 * (1 - alfa) o cinza médio não muda
    const alfa = ajustes.contraste;
    const beta = 128 * (1 - alfa) + ajustes.brilho;
    cv.convertScaleAbs(rgb, rgb, alfa, beta);

    cv.cvtColor(rgb, redimensionada, cv.COLOR_RGB2RGBA);
    cv.imshow(destino, redimensionada);
  } finally {
    imagem.delete();
    quadrado.delete();
    redimensionada.delete();
    rgb.delete();
    hsv.delete();
    canais.delete();
  }
}

interface Filtro {
  nome: string;
  aplicar(cv: OpenCV, foto: Mat, saida: Mat, ajustes: AjustesFoto): void;
}

// Ordem das faces: frente, direita, cima, trás, esquerda, baixo
const FILTROS: Filtro[] = [
  {
    nome: 'Original',
    aplicar: (_cv, foto, saida) => foto.copyTo(saida),
  },
  {
    nome: 'Preto e branco',
    aplicar: (cv, foto, saida) => {
      const cinza = new cv.Mat();
      try {
        cv.cvtColor(foto, cinza, cv.COLOR_RGBA2GRAY);
        cv.cvtColor(cinza, saida, cv.COLOR_GRAY2RGBA);
      } finally {
        cinza.delete();
      }
    },
  },
  {
    nome: 'Bordas',
    aplicar: (cv, foto, saida, ajustes) => {
      const cinza = new cv.Mat();
      const bordas = new cv.Mat();
      const kernel = cv.getStructuringElement(cv.MORPH_ELLIPSE, new cv.Size(3, 3));
      try {
        cv.cvtColor(foto, cinza, cv.COLOR_RGBA2GRAY);
        cv.GaussianBlur(cinza, cinza, new cv.Size(5, 5), 0);
        // Mais sensibilidade, limiares menores
        const limiar = 210 - 2 * ajustes.sensibilidadeBordas;
        cv.Canny(cinza, bordas, limiar, limiar * 2.5);
        cv.dilate(bordas, bordas, kernel);
        cv.cvtColor(bordas, saida, cv.COLOR_GRAY2RGBA);
      } finally {
        cinza.delete();
        bordas.delete();
        kernel.delete();
      }
    },
  },
  {
    nome: 'Sépia',
    aplicar: (cv, foto, saida) => {
      const rgb = new cv.Mat();
      const sepia = new cv.Mat();
      const matriz = cv.matFromArray(
        3,
        3,
        cv.CV_32F,
        [0.393, 0.769, 0.189, 0.349, 0.686, 0.168, 0.272, 0.534, 0.131],
      );
      try {
        cv.cvtColor(foto, rgb, cv.COLOR_RGBA2RGB);
        cv.transform(rgb, sepia, matriz);
        cv.cvtColor(sepia, saida, cv.COLOR_RGB2RGBA);
      } finally {
        rgb.delete();
        sepia.delete();
        matriz.delete();
      }
    },
  },
  {
    nome: 'Desfocada',
    aplicar: (cv, foto, saida, ajustes) => {
      const k = ajustes.forcaDesfoque % 2 === 0 ? ajustes.forcaDesfoque + 1 : ajustes.forcaDesfoque;
      cv.GaussianBlur(foto, saida, new cv.Size(k, k), 0);
    },
  },
  {
    nome: 'Negativo',
    aplicar: (cv, foto, saida) => {
      const rgb = new cv.Mat();
      try {
        cv.cvtColor(foto, rgb, cv.COLOR_RGBA2RGB);
        cv.bitwise_not(rgb, rgb);
        cv.cvtColor(rgb, saida, cv.COLOR_RGB2RGBA);
      } finally {
        rgb.delete();
      }
    },
  },
];

export const NOMES_DAS_FACES = FILTROS.map((filtro) => filtro.nome);

/** Com `destinos`, redesenha nos mesmos canvas; sem, cria canvas novos */
export function criarFaces(
  cv: OpenCV,
  foto: HTMLCanvasElement,
  ajustes: AjustesFoto,
  destinos: HTMLCanvasElement[] = [],
): HTMLCanvasElement[] {
  const original = cv.imread(foto);
  try {
    return FILTROS.map((filtro, i) => {
      const saida = new cv.Mat();
      const canvas = destinos[i] ?? document.createElement('canvas');
      try {
        filtro.aplicar(cv, original, saida, ajustes);
        cv.imshow(canvas, saida);
      } finally {
        saida.delete();
      }
      return canvas;
    });
  } finally {
    original.delete();
  }
}
