import GUI from 'three/addons/libs/lil-gui.module.min.js';
import type { AjustesFoto } from './vision/foto';

interface AcoesDaInterface {
  ajustarFoto(): void;
}

export class Interface {
  private readonly status = elemento('status');
  private readonly fotoDaFace = elemento('foto-da-face');
  private readonly legendaFace = elemento('legenda-face');

  constructor(acoes: AcoesDaInterface, ajustesFoto: AjustesFoto) {
    const painel = new GUI({ title: 'Opções' });

    const foto = painel.addFolder('Ajustes da foto');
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

  mostrarFace(foto: HTMLCanvasElement, nome: string): void {
    this.fotoDaFace.replaceChildren(foto);
    this.legendaFace.textContent = `Face: ${nome}`;
  }
}

function elemento(id: string): HTMLElement {
  const encontrado = document.getElementById(id);
  if (!encontrado) throw new Error(`Elemento #${id} não existe no index.html`);
  return encontrado;
}
