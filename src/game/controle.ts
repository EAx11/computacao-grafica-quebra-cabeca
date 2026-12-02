// Cursor com ímã e máquina de estados pegar/soltar, usados pelo mouse e pela mão
import * as THREE from 'three';
import type { Gesto } from '../contrato';
import type { Tabuleiro } from './tabuleiro';

// 0 = sem ímã, 1 = cola no centro da casa
const FORCA_IMA = 0.6;
// Folga para sair da casa atual; evita ficar trocando de casa na divisa
const MARGEM_PARA_TROCAR = 0.18;
const ELEVACAO_SOB_CURSOR = 0.12;
const ELEVACAO_SEGURADA = 0.75;
const ALTURA_CURSOR = 1.05;

const COR_CURSOR = new THREE.Color(0xffffff);
const COR_CURSOR_SEGURANDO = new THREE.Color(0xffc857);

export class Controle {
  readonly cursor3D: THREE.Mesh;
  ativo = false;
  janelaSuavizacao = 1;

  private tabuleiro: Tabuleiro | null = null;
  private amostras: { u: number; v: number }[] = [];
  private u = 0.5;
  private v = 0.5;
  private casa: number | null = null;
  /** Casa da peça segurada; null com a mão vazia */
  private origem: number | null = null;
  private agora = 0;
  private readonly materialCursor: THREE.MeshBasicMaterial;

  constructor() {
    this.materialCursor = new THREE.MeshBasicMaterial({
      color: COR_CURSOR,
      transparent: true,
      opacity: 0.9,
      depthTest: false,
      toneMapped: false,
    });
    this.cursor3D = new THREE.Mesh(new THREE.RingGeometry(0.13, 0.19, 48), this.materialCursor);
    this.cursor3D.renderOrder = 10;
    this.cursor3D.visible = false;
  }

  get segurando(): boolean {
    return this.origem !== null;
  }

  usarTabuleiro(tabuleiro: Tabuleiro): void {
    if (this.tabuleiro && this.tabuleiro !== tabuleiro) {
      for (const peca of this.tabuleiro.pecas) peca.elevacaoAlvo = 0;
      this.tabuleiro.destacar(null, false);
    }
    this.tabuleiro = tabuleiro;
    this.origem = null;
    this.casa = null;
    this.amostras = [];
    tabuleiro.grupo.add(this.cursor3D);
  }

  /** u e v de 0 a 1, a partir do canto de cima à esquerda */
  moverCursor(u: number, v: number): void {
    this.amostras.push({ u, v });
    while (this.amostras.length > this.janelaSuavizacao) this.amostras.shift();
    // Média móvel
    let somaU = 0;
    let somaV = 0;
    for (const amostra of this.amostras) {
      somaU += amostra.u;
      somaV += amostra.v;
    }
    this.u = limitar(somaU / this.amostras.length);
    this.v = limitar(somaV / this.amostras.length);
  }

  pegar(): void {
    const t = this.tabuleiro;
    if (!t || !this.ativo || this.segurando || this.casa === null) return;
    if (t.pecaEm(this.casa).emMovimento) return;
    this.origem = this.casa;
  }

  soltar(): void {
    const t = this.tabuleiro;
    if (!t || !this.ativo || this.origem === null || this.casa === null) return;
    if (this.casa === this.origem) {
      t.devolver(this.origem, this.agora);
    } else {
      if (t.pecaEm(this.casa).emMovimento) return;
      t.trocar(this.origem, this.casa, this.agora);
    }
    this.origem = null;
  }

  cancelar(): void {
    const t = this.tabuleiro;
    if (!t || !this.ativo || this.origem === null) return;
    t.devolver(this.origem, this.agora);
    this.origem = null;
  }

  alternar(): void {
    if (this.segurando) this.soltar();
    else this.pegar();
  }

  pontoDeInteresse(destino: THREE.Vector3): THREE.Vector3 {
    const t = this.tabuleiro;
    if (t && this.origem !== null) return t.pecaEm(this.origem).malha.getWorldPosition(destino);
    return this.cursor3D.getWorldPosition(destino);
  }

  atualizar(agora: number, dt: number): void {
    this.agora = agora;
    const t = this.tabuleiro;
    if (!t) return;
    this.cursor3D.visible = this.ativo;
    for (const peca of t.pecas) peca.elevacaoAlvo = 0;
    if (!this.ativo) {
      t.destacar(null, false);
      return;
    }

    const casa = this.casaComIma(t);
    this.casa = casa;
    t.destacar(casa, this.segurando);

    const real = t.pontoDoTabuleiro(this.u, this.v);
    const ima = real.lerp(t.centroDaCasa(casa), FORCA_IMA);
    const alvoCursor = ima.clone().setZ(ALTURA_CURSOR);
    this.cursor3D.position.lerp(alvoCursor, 1 - Math.exp(-dt * 20));
    this.materialCursor.color.copy(this.segurando ? COR_CURSOR_SEGURANDO : COR_CURSOR);

    if (this.origem !== null) {
      const segurada = t.pecaEm(this.origem);
      segurada.elevacaoAlvo = ELEVACAO_SEGURADA;
      segurada.seguir(ima);
    } else {
      const sobCursor = t.pecaEm(casa);
      if (!sobCursor.emMovimento) sobCursor.elevacaoAlvo = ELEVACAO_SOB_CURSOR;
    }
  }

  private casaComIma(t: Tabuleiro): number {
    const n = t.colunas;
    const coluna = this.u * n;
    const linha = this.v * n;
    if (this.casa !== null) {
      const c = this.casa % n;
      const l = Math.floor(this.casa / n);
      const m = MARGEM_PARA_TROCAR;
      const continuaNaCasa =
        coluna > c - m && coluna < c + 1 + m && linha > l - m && linha < l + 1 + m;
      if (continuaNaCasa) return this.casa;
    }
    const c = Math.min(n - 1, Math.floor(coluna));
    const l = Math.min(n - 1, Math.floor(linha));
    return l * n + c;
  }
}

function limitar(valor: number): number {
  return Math.min(1, Math.max(0, valor));
}

// A ação só acontece quando o gesto muda e o novo se repete em algumas previsões seguidas
export class ConfirmacaoDeGesto {
  private confirmado: Gesto | null = null;
  private candidato: Gesto | null = null;
  private vezes = 0;
  private ultimaPrevisao = -1;

  atualizar(
    gesto: Gesto | null,
    confianca: number,
    numeroDaPrevisao: number,
    confiancaMinima: number,
    confirmacoes: number,
  ): 'pegar' | 'soltar' | null {
    if (numeroDaPrevisao === this.ultimaPrevisao) return null;
    this.ultimaPrevisao = numeroDaPrevisao;

    if (!gesto || confianca < confiancaMinima) {
      this.candidato = null;
      this.vezes = 0;
      return null;
    }
    if (gesto === this.candidato) this.vezes++;
    else {
      this.candidato = gesto;
      this.vezes = 1;
    }
    if (this.vezes < confirmacoes || gesto === this.confirmado) return null;

    const anterior = this.confirmado;
    this.confirmado = gesto;
    // O primeiro gesto confirmado só define o ponto de partida
    if (anterior === 'soltar' && gesto === 'pegar') return 'pegar';
    if (anterior === 'pegar' && gesto === 'soltar') return 'soltar';
    return null;
  }
}
