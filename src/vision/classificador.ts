// KNN sobre aparência (vetor da MobileNet) e formato da mão (42 números)
import * as tf from '@tensorflow/tfjs';
import * as mobilenet from '@tensorflow-models/mobilenet';
import type { Gesto } from '../contrato';

// Peso do formato na nota; o resto é a aparência
const PESO_DO_FORMATO = 0.7;
const ESCALA_DO_FORMATO = 2;

export const MAXIMO_POR_GESTO = 60;
const CHAVE_DO_TREINO = 'quebra-cabeca:treino:aparencia-e-formato';

interface Previsao {
  gesto: Gesto;
  confianca: number;
}

export class ClassificadorDeGestos {
  readonly contagem: Record<Gesto, number> = { pegar: 0, soltar: 0 };
  private modelo: mobilenet.MobileNet | null = null;
  private exemplos: tf.Tensor1D[] = [];
  private formatos: number[][] = [];
  private rotulos: Gesto[] = [];
  /** Aparências empilhadas numa matriz [n, d] */
  private matriz: tf.Tensor2D | null = null;

  async carregar(): Promise<void> {
    await tf.setBackend('webgl');
    await tf.ready();
    // Com modelUrl o pacote supõe pixels entre -1 e 1; este modelo espera entre 0 e 1
    this.modelo = await mobilenet.load({
      version: 2,
      alpha: 0.5,
      modelUrl: `${import.meta.env.BASE_URL}models/mobilenet/model.json`,
      inputRange: [0, 1],
    });
  }

  get treinado(): boolean {
    return this.contagem.pegar > 0 && this.contagem.soltar > 0;
  }

  adicionarExemplo(imagem: HTMLCanvasElement, formato: number[], gesto: Gesto): void {
    if (this.contagem[gesto] >= MAXIMO_POR_GESTO) return;
    const vetor = this.extrair(imagem);
    if (!vetor) return;
    this.exemplos.push(vetor);
    this.formatos.push(formato);
    this.rotulos.push(gesto);
    this.contagem[gesto]++;
    this.matriz?.dispose();
    this.matriz = tf.stack(this.exemplos) as tf.Tensor2D;
  }

  limpar(): void {
    this.limparMemoria();
    localStorage.removeItem(CHAVE_DO_TREINO);
  }

  private limparMemoria(): void {
    for (const vetor of this.exemplos) vetor.dispose();
    this.matriz?.dispose();
    this.exemplos = [];
    this.formatos = [];
    this.rotulos = [];
    this.matriz = null;
    this.contagem.pegar = 0;
    this.contagem.soltar = 0;
  }

  /** Guarda o treino no localStorage, com as aparências em base64 */
  salvar(): void {
    const matriz = this.matriz;
    if (!matriz) return;
    const [quantidade, dimensao] = matriz.shape;
    const numeros = matriz.dataSync() as Float32Array;
    const treino = {
      dimensao,
      quantidade,
      rotulos: this.rotulos,
      vetores: paraBase64(numeros),
      formatos: this.formatos,
    };
    try {
      localStorage.setItem(CHAVE_DO_TREINO, JSON.stringify(treino));
    } catch (erro) {
      console.warn('Não foi possível guardar o treino', erro);
    }
  }

  restaurar(): void {
    const texto = localStorage.getItem(CHAVE_DO_TREINO);
    if (!texto) return;
    try {
      const treino = JSON.parse(texto) as {
        dimensao: number;
        quantidade: number;
        rotulos: Gesto[];
        vetores: string;
        formatos: number[][];
      };
      const numeros = deBase64(treino.vetores);
      if (numeros.length !== treino.dimensao * treino.quantidade) return;
      if (treino.formatos?.length !== treino.quantidade) return;
      this.limparMemoria();
      this.matriz = tf.tensor2d(numeros, [treino.quantidade, treino.dimensao]);
      this.exemplos = tf.unstack(this.matriz) as tf.Tensor1D[];
      this.formatos = treino.formatos;
      this.rotulos = treino.rotulos;
      for (const gesto of this.rotulos) this.contagem[gesto]++;
    } catch (erro) {
      console.warn('Treino guardado inválido; ignorado', erro);
    }
  }

  async prever(imagem: HTMLCanvasElement, formato: number[], k: number): Promise<Previsao | null> {
    const matriz = this.matriz;
    if (!this.treinado || !matriz || !this.modelo) return null;
    // Vetores com norma 1: o produto escalar é a similaridade do cosseno
    const similaridades = tf.tidy(() => {
      const vetor = this.extrairSemTidy(imagem);
      return matriz.matMul(vetor.expandDims(1)).squeeze([1]);
    });
    const aparencias = await similaridades.data();
    similaridades.dispose();

    // Distância do formato vira semelhança de 0 a 1 com exp(-(d/escala)²)
    const notas = this.formatos.map((outro, i) => {
      const d = distancia(formato, outro) / ESCALA_DO_FORMATO;
      return (1 - PESO_DO_FORMATO) * aparencias[i] + PESO_DO_FORMATO * Math.exp(-d * d);
    });

    const kReal = Math.min(k, notas.length);
    const maisParecidos = Array.from(notas.keys())
      .sort((a, b) => notas[b] - notas[a])
      .slice(0, kReal);
    const votos: Record<Gesto, number> = { pegar: 0, soltar: 0 };
    for (const i of maisParecidos) votos[this.rotulos[i]]++;
    // Empate fica com "soltar"
    const gesto: Gesto = votos.pegar > votos.soltar ? 'pegar' : 'soltar';
    return { gesto, confianca: votos[gesto] / kReal };
  }

  private extrair(imagem: HTMLCanvasElement): tf.Tensor1D | null {
    if (!this.modelo) return null;
    return tf.tidy(() => this.extrairSemTidy(imagem));
  }

  /** Chamar dentro de um tf.tidy */
  private extrairSemTidy(imagem: HTMLCanvasElement): tf.Tensor1D {
    // true: devolve o vetor de características em vez das classes
    const vetor = this.modelo!.infer(imagem, true).squeeze() as tf.Tensor1D;
    return vetor.div(vetor.norm());
  }
}

function distancia(a: number[], b: number[]): number {
  let soma = 0;
  for (let i = 0; i < a.length; i++) soma += (a[i] - b[i]) ** 2;
  return Math.sqrt(soma);
}

// Aos pedaços, para não estourar a pilha
function paraBase64(numeros: Float32Array): string {
  const bytes = new Uint8Array(numeros.buffer, numeros.byteOffset, numeros.byteLength);
  let binario = '';
  for (let i = 0; i < bytes.length; i += 0x8000) {
    binario += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  }
  return btoa(binario);
}

function deBase64(texto: string): Float32Array {
  const binario = atob(texto);
  const bytes = new Uint8Array(binario.length);
  for (let i = 0; i < binario.length; i++) bytes[i] = binario.charCodeAt(i);
  return new Float32Array(bytes.buffer);
}
