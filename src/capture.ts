// Fotos de celular passam de 4000 pixels; reduzir evita um Mat enorme no OpenCV
const LADO_MAXIMO = 1280;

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
