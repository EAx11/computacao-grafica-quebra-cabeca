import cvModule from '@techstark/opencv-js';

export type OpenCV = typeof cvModule;

// O import entrega uma Promise enquanto o WebAssembly inicializa
export async function carregarOpenCV(): Promise<OpenCV> {
  const modulo = cvModule as unknown as OpenCV | Promise<OpenCV>;
  return modulo instanceof Promise ? await modulo : modulo;
}
