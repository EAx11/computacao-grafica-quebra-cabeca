import GUI from 'three/addons/libs/lil-gui.module.min.js';
import Stats from 'three/addons/libs/stats.module.js';
import type { Gesto, ParametrosVisao } from './contrato';
import { MAXIMO_POR_GESTO } from './vision/classificador';
import type { AjustesFoto } from './vision/foto';

export type ModoDeControle = 'mouse' | 'mao';

interface AcoesDaInterface {
  mudarControle(modo: ModoDeControle): void;
  ligarCamera(): void;
  tirarFoto(): void;
  importarFoto(arquivo: File): void;
  mudarPecas(colunas: number): void;
  embaralhar(): void;
  centralizar(): void;
  gravar(gesto: Gesto | null): void;
  apagarTreino(): void;
  ajustarFoto(): void;
}

const PECAS_POR_FACE = { '4 peças': 2, '9 peças': 3, '16 peças': 4 };

const NOME_DO_GESTO: Record<Gesto, string> = { pegar: 'gesto de pegar', soltar: 'gesto de soltar' };

interface BotaoDoPainel {
  domElement: HTMLElement;
  name(texto: string): unknown;
}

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
  private readonly leitura = { gesto: '—', tensores: 0 };
  private readonly botoesDeGravar: Record<Gesto, BotaoDoPainel>;

  constructor(acoes: AcoesDaInterface, parametros: ParametrosVisao, ajustesFoto: AjustesFoto) {
    document.body.appendChild(this.stats.dom);

    const entrada = elemento('entrada-arquivo') as HTMLInputElement;
    entrada.addEventListener('change', () => {
      const arquivo = entrada.files?.[0];
      entrada.value = '';
      if (arquivo) acoes.importarFoto(arquivo);
    });

    const painel = new GUI({ title: 'Opções' });
    const opcoes = {
      controle: 'mouse' as ModoDeControle,
      ligarCamera: () => acoes.ligarCamera(),
      tirarFoto: () => acoes.tirarFoto(),
      importarFoto: () => entrada.click(),
      colunas: 2,
      embaralhar: () => acoes.embaralhar(),
      centralizar: () => acoes.centralizar(),
      gravarPegar: () => {},
      gravarSoltar: () => {},
      apagarTreino: () => acoes.apagarTreino(),
    };
    painel
      .add(opcoes, 'controle', { Mouse: 'mouse', Mão: 'mao' })
      .name('Controle')
      .onChange((modo: ModoDeControle) => acoes.mudarControle(modo));
    painel.add(opcoes, 'ligarCamera').name('Ligar câmera');
    painel.add(opcoes, 'tirarFoto').name('Tirar foto');
    painel.add(opcoes, 'importarFoto').name('Importar foto');
    painel
      .add(opcoes, 'colunas', PECAS_POR_FACE)
      .name('Peças por face')
      .onChange((colunas: number) => acoes.mudarPecas(colunas));
    painel.add(opcoes, 'embaralhar').name('Embaralhar de novo');
    painel.add(opcoes, 'centralizar').name('Centralizar');

    const treino = painel.addFolder('Treinar modelo');
    this.botoesDeGravar = {
      pegar: treino.add(opcoes, 'gravarPegar'),
      soltar: treino.add(opcoes, 'gravarSoltar'),
    };
    segurarParaGravar(this.botoesDeGravar.pegar, 'pegar', acoes);
    segurarParaGravar(this.botoesDeGravar.soltar, 'soltar', acoes);
    treino.add(opcoes, 'apagarTreino').name('Apagar treino');
    treino.add(this.leitura, 'gesto').name('Gesto').listen().disable();
    this.mostrarTreino({ pegar: 0, soltar: 0 });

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

    const ajustes = painel.addFolder('Ajustes da mão').close();
    ajustes.add(parametros, 'suavizarRecorte', 1, 9, 2).name('Suavizar a mão');
    ajustes.add(parametros, 'igualarLuz').name('Igualar a luz');
    ajustes.add(parametros, 'kVizinhos', 1, 15, 1).name('Exemplos comparados');
    ajustes.add(parametros, 'confiancaMinima', 0.3, 1, 0.05).name('Confiança mínima');
    ajustes.add(parametros, 'confirmacoes', 1, 8, 1).name('Confirmações do gesto');
    ajustes.add(this.leitura, 'tensores').name('Tensores na memória').listen().disable();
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

  mostrarTreino(contagem: Record<Gesto, number>): void {
    for (const gesto of ['pegar', 'soltar'] as const) {
      const n = contagem[gesto];
      const nome = `Gravar ${NOME_DO_GESTO[gesto]} (${n >= MAXIMO_POR_GESTO ? `${n}, máximo` : n})`;
      const botao = this.botoesDeGravar[gesto];
      if (botao.domElement.textContent !== nome) botao.name(nome);
    }
  }

  mostrarGesto(gesto: Gesto | null, confianca: number, maoVisivel: boolean): void {
    if (!maoVisivel) this.leitura.gesto = 'mão não encontrada';
    else if (!gesto) this.leitura.gesto = 'grave os dois gestos';
    else this.leitura.gesto = `${NOME_DO_GESTO[gesto]} (${Math.round(confianca * 100)}%)`;
  }

  mostrarTensores(quantidade: number): void {
    this.leitura.tensores = quantidade;
  }
}

// Grava enquanto o botão estiver apertado
function segurarParaGravar(botao: BotaoDoPainel, gesto: Gesto, acoes: AcoesDaInterface): void {
  const elementoDoBotao = botao.domElement;
  elementoDoBotao.addEventListener('pointerdown', () => acoes.gravar(gesto));
  for (const evento of ['pointerup', 'pointerleave', 'pointercancel']) {
    elementoDoBotao.addEventListener(evento, () => acoes.gravar(null));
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
