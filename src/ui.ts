import GUI from 'three/addons/libs/lil-gui.module.min.js';
import Stats from 'three/addons/libs/stats.module.js';
import type { AjustesFoto } from './vision/foto';

interface AcoesDaInterface {
  ligarCamera(): void;
  tirarFoto(): void;
  importarFoto(arquivo: File): void;
  mudarPecas(colunas: number): void;
  embaralhar(): void;
  centralizar(): void;
  ajustarFoto(): void;
}

const PECAS_POR_FACE = { '4 peças': 2, '9 peças': 3, '16 peças': 4 };

export class Interface {
  readonly stats = new Stats();
  readonly video = elemento('webcam') as HTMLVideoElement;
  readonly canvasCamera = elemento('canvas-camera') as HTMLCanvasElement;
  readonly lugarDaCamera = elemento('lugar-da-camera');
  private readonly status = elemento('status');
  private readonly placar = elemento('placar');
  private readonly legendaCamera = elemento('legenda-camera');
  private readonly fotoDaFace = elemento('foto-da-face');
  private readonly legendaFace = elemento('legenda-face');

  constructor(acoes: AcoesDaInterface, ajustesFoto: AjustesFoto) {
    document.body.appendChild(this.stats.dom);

    const entrada = elemento('entrada-arquivo') as HTMLInputElement;
    entrada.addEventListener('change', () => {
      const arquivo = entrada.files?.[0];
      entrada.value = '';
      if (arquivo) acoes.importarFoto(arquivo);
    });

    const painel = new GUI({ title: 'Opções' });
    const opcoes = {
      ligarCamera: () => acoes.ligarCamera(),
      tirarFoto: () => acoes.tirarFoto(),
      importarFoto: () => entrada.click(),
      colunas: 2,
      embaralhar: () => acoes.embaralhar(),
      centralizar: () => acoes.centralizar(),
    };
    painel.add(opcoes, 'ligarCamera').name('Ligar câmera');
    painel.add(opcoes, 'tirarFoto').name('Tirar foto');
    painel.add(opcoes, 'importarFoto').name('Importar foto');
    painel
      .add(opcoes, 'colunas', PECAS_POR_FACE)
      .name('Peças por face')
      .onChange((colunas: number) => acoes.mudarPecas(colunas));
    painel.add(opcoes, 'embaralhar').name('Embaralhar de novo');
    painel.add(opcoes, 'centralizar').name('Centralizar');

    const foto = painel.addFolder('Ajustes da foto').close();
    const refazer = (): void => acoes.ajustarFoto();
    foto.add(ajustesFoto, 'contraste', 0.5, 2, 0.05).name('Contraste').onFinishChange(refazer);
    foto.add(ajustesFoto, 'brilho', -80, 80, 1).name('Brilho').onFinishChange(refazer);
    foto.add(ajustesFoto, 'realcarCores').name('Realçar claro e escuro').onChange(refazer);
    foto
      .add(ajustesFoto, 'sensibilidadeBordas', 1, 100, 1)
      .name('Bordas: sensibilidade')
      .onFinishChange(refazer);
    foto
      .add(ajustesFoto, 'forcaDesfoque', 3, 41, 2)
      .name('Desfocada: força')
      .onFinishChange(refazer);
  }

  mostrarInstrucao(texto: string): void {
    if (this.status.textContent !== texto) this.status.textContent = texto;
  }

  mostrarPlacar(movimentos: number, segundos: number, facesProntas: number): void {
    const texto = `Movimentos: ${movimentos}    Tempo: ${formatarTempo(segundos)}    Faces: ${facesProntas}/6`;
    if (this.placar.textContent !== texto) this.placar.textContent = texto;
  }

  mostrarFace(foto: HTMLCanvasElement, nome: string): void {
    this.fotoDaFace.replaceChildren(foto);
    this.legendaFace.textContent = `Face: ${nome}`;
  }

  mostrarLegendaDaCamera(texto: string): void {
    if (this.legendaCamera.textContent !== texto) this.legendaCamera.textContent = texto;
  }

  mostrarQuadroProcessado(): void {
    this.video.hidden = true;
    this.lugarDaCamera.hidden = false;
  }
}

function elemento(id: string): HTMLElement {
  const encontrado = document.getElementById(id);
  if (!encontrado) throw new Error(`Elemento #${id} não existe no index.html`);
  return encontrado;
}

export function formatarTempo(segundos: number): string {
  const total = Math.floor(segundos);
  const minutos = Math.floor(total / 60);
  return `${minutos}:${String(total % 60).padStart(2, '0')}`;
}
