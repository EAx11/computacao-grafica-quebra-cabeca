// Fotos de celular passam de 4000 pixels; reduzir evita um Mat enorme no OpenCV
const LADO_MAXIMO = 1280;

export async function iniciarWebcam(video: HTMLVideoElement): Promise<void> {
  // Fora de localhost ou HTTPS, mediaDevices fica indefinido
  if (!navigator.mediaDevices?.getUserMedia) {
    throw new Error('pagina-insegura');
  }
  video.srcObject = await navigator.mediaDevices.getUserMedia({
    video: { width: 640, height: 480, facingMode: 'user' },
    audio: false,
  });
  await video.play();
}

export function explicarErroDaCamera(erro: unknown): string {
  const nome = erro instanceof Error ? erro.name : '';
  const mensagem = erro instanceof Error ? erro.message : '';
  if (mensagem === 'pagina-insegura') {
    return 'A câmera só funciona abrindo por http://localhost:5173 (ou HTTPS).';
  }
  switch (nome) {
    case 'NotAllowedError':
      return 'O navegador bloqueou a câmera. Clique no cadeado ao lado do endereço e permita.';
    case 'NotFoundError':
    case 'OverconstrainedError':
      return 'Nenhuma câmera encontrada neste computador.';
    case 'NotReadableError':
      return 'A câmera está em uso por outro programa (Teams, Zoom, outra aba). Feche e tente de novo.';
    default:
      return `A câmera não abriu (${nome || mensagem || 'erro desconhecido'}).`;
  }
}

// Copia o quadro atual da webcam, espelhado como na prévia
export function tirarFoto(video: HTMLVideoElement): HTMLCanvasElement | null {
  if (video.readyState < HTMLMediaElement.HAVE_CURRENT_DATA || video.videoWidth === 0) return null;
  const canvas = document.createElement('canvas');
  canvas.width = video.videoWidth;
  canvas.height = video.videoHeight;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  ctx.translate(canvas.width, 0);
  ctx.scale(-1, 1);
  ctx.drawImage(video, 0, 0);
  return canvas;
}

export async function carregarArquivoDeImagem(arquivo: File): Promise<HTMLCanvasElement> {
  const url = URL.createObjectURL(arquivo);
  try {
    const imagem = new Image();
    imagem.src = url;
    await imagem.decode();
    return desenharEmCanvas(imagem, imagem.naturalWidth, imagem.naturalHeight);
  } finally {
    URL.revokeObjectURL(url);
  }
}

function desenharEmCanvas(
  origem: CanvasImageSource,
  largura: number,
  altura: number,
): HTMLCanvasElement {
  const escala = Math.min(1, LADO_MAXIMO / Math.max(largura, altura));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(largura * escala);
  canvas.height = Math.round(altura * escala);
  canvas.getContext('2d')?.drawImage(origem, 0, 0, canvas.width, canvas.height);
  return canvas;
}

export async function carregarImagemDeExemplo(): Promise<HTMLCanvasElement> {
  const imagem = new Image();
  imagem.src = `${import.meta.env.BASE_URL}exemplo.jpg`;
  await imagem.decode();
  return desenharEmCanvas(imagem, imagem.naturalWidth, imagem.naturalHeight);
}
