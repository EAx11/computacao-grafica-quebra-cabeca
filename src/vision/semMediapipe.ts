// Substitui @mediapipe/hands no build (alias no vite.config.ts): esse pacote não é módulo ES
// e só a versão tfjs do detector é usada.
export class Hands {
  constructor() {
    throw new Error('A versão mediapipe não é usada neste projeto; use a versão tfjs.');
  }
}
