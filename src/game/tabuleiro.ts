// Uma face do cubo. No espaço local fica no plano XY, virada para +z.
import * as THREE from 'three';
import { ALTURA_PECA, Peca } from './pecas';

export const LADO_TABULEIRO = 4;
export const MARGEM = 0.12;
/** Fração da casa ocupada pela peça */
const FOLGA = 0.94;

const COR_DESTAQUE = new THREE.Color(0x4fd1ff);
const COR_DESTAQUE_SEGURANDO = new THREE.Color(0xffc857);

export class Tabuleiro {
  readonly grupo = new THREE.Group();
  readonly colunas: number;
  private readonly ladoCasa: number;
  /** Indexadas pelo id, que é a casa certa */
  readonly pecas: Peca[] = [];
  /** id da peça em cada casa; resolvido quando pecaNaCasa[c] === c */
  private readonly pecaNaCasa: number[];
  movimentos = 0;
  aoResolver: (() => void) | null = null;

  private readonly fotoBase: THREE.CanvasTexture;
  private readonly destaque: THREE.Mesh;
  private readonly materialDestaque: THREE.MeshBasicMaterial;
  private readonly descartaveis: { dispose(): void }[] = [];
  private resolvido = false;

  constructor(colunas: number, foto: HTMLCanvasElement, anisotropia: number) {
    this.colunas = colunas;
    this.ladoCasa = LADO_TABULEIRO / colunas;
    const total = colunas * colunas;
    this.pecaNaCasa = Array.from({ length: total }, (_, i) => i);

    this.fotoBase = new THREE.CanvasTexture(foto);
    this.fotoBase.colorSpace = THREE.SRGBColorSpace;
    this.fotoBase.anisotropy = anisotropia;

    // Destaque: quadrado vazado um pouco maior que a peça
    const externo = this.ladoCasa * 0.53;
    const interno = this.ladoCasa * 0.46;
    const forma = new THREE.Shape()
      .moveTo(-externo, -externo)
      .lineTo(externo, -externo)
      .lineTo(externo, externo)
      .lineTo(-externo, externo)
      .closePath();
    forma.holes.push(
      new THREE.Path()
        .moveTo(-interno, -interno)
        .lineTo(-interno, interno)
        .lineTo(interno, interno)
        .lineTo(interno, -interno)
        .closePath(),
    );
    this.materialDestaque = new THREE.MeshBasicMaterial({
      color: COR_DESTAQUE,
      transparent: true,
      toneMapped: false,
    });
    const geometriaDestaque = new THREE.ShapeGeometry(forma);
    this.destaque = new THREE.Mesh(geometriaDestaque, this.materialDestaque);
    this.destaque.visible = false;
    this.grupo.add(this.destaque);

    const geometriaPeca = new THREE.PlaneGeometry(this.ladoCasa * FOLGA, this.ladoCasa * FOLGA);
    this.descartaveis.push(geometriaDestaque, this.materialDestaque, geometriaPeca, this.fotoBase);
    for (let id = 0; id < total; id++) {
      const peca = new Peca(id, colunas, geometriaPeca, this.fotoBase);
      peca.colocarEm(this.centroDaCasa(id));
      this.pecas.push(peca);
      this.grupo.add(peca.malha);
    }
  }

  get completo(): boolean {
    return this.resolvido;
  }

  centroDaCasa(casa: number): THREE.Vector3 {
    const coluna = casa % this.colunas;
    const linha = Math.floor(casa / this.colunas);
    return new THREE.Vector3(
      -LADO_TABULEIRO / 2 + (coluna + 0.5) * this.ladoCasa,
      LADO_TABULEIRO / 2 - (linha + 0.5) * this.ladoCasa,
      ALTURA_PECA,
    );
  }

  pontoDoTabuleiro(u: number, v: number): THREE.Vector3 {
    return new THREE.Vector3((u - 0.5) * LADO_TABULEIRO, (0.5 - v) * LADO_TABULEIRO, ALTURA_PECA);
  }

  pecaEm(casa: number): Peca {
    return this.pecas[this.pecaNaCasa[casa]];
  }

  estaResolvido(): boolean {
    return this.pecaNaCasa.every((id, casa) => id === casa);
  }

  /** Sorteia as casas com pelo menos 3/4 das peças fora do lugar; devolve a duração */
  embaralhar(agora: number): number {
    const ordem = this.pecaNaCasa.map((_, i) => i);
    const minimoFora = Math.ceil(ordem.length * 0.75);
    do {
      // Fisher-Yates
      for (let i = ordem.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [ordem[i], ordem[j]] = [ordem[j], ordem[i]];
      }
    } while (ordem.filter((id, casa) => id !== casa).length < minimoFora);

    const duracao = 0.9;
    const atrasoMaximo = 0.5;
    ordem.forEach((id, casa) => {
      this.pecaNaCasa[casa] = id;
      const atraso = Math.random() * atrasoMaximo;
      this.pecas[id].moverPara(this.centroDaCasa(casa), agora, duracao, 1.4, atraso);
    });
    this.movimentos = 0;
    this.resolvido = false;
    return duracao + atrasoMaximo;
  }

  /** A peça segurada só desce no destino; a outra faz um arco até a origem */
  trocar(origem: number, destino: number, agora: number): void {
    const idSegurada = this.pecaNaCasa[origem];
    const idOutra = this.pecaNaCasa[destino];
    this.pecaNaCasa[origem] = idOutra;
    this.pecaNaCasa[destino] = idSegurada;
    this.movimentos++;
    this.pecas[idSegurada].moverPara(this.centroDaCasa(destino), agora, 0.3, 0, 0, () =>
      this.aoPousar(idSegurada, destino),
    );
    this.pecas[idOutra].moverPara(this.centroDaCasa(origem), agora, 0.55, 0.8, 0, () =>
      this.aoPousar(idOutra, origem),
    );
  }

  devolver(casa: number, agora: number): void {
    this.pecaEm(casa).moverPara(this.centroDaCasa(casa), agora, 0.3, 0);
  }

  destacar(casa: number | null, segurando: boolean): void {
    this.destaque.visible = casa !== null;
    if (casa === null) return;
    this.destaque.position.copy(this.centroDaCasa(casa)).setZ(0.003);
    this.materialDestaque.color.copy(segurando ? COR_DESTAQUE_SEGURANDO : COR_DESTAQUE);
  }

  atualizar(agora: number, dt: number): void {
    for (const peca of this.pecas) peca.atualizar(agora, dt);
    this.materialDestaque.opacity = 0.7 + 0.3 * Math.sin(agora * 6);
  }

  liberar(): void {
    this.grupo.removeFromParent();
    for (const peca of this.pecas) peca.liberar();
    for (const recurso of this.descartaveis) recurso.dispose();
  }

  private aoPousar(id: number, casa: number): void {
    if (id === casa) this.pecas[id].piscar();
    if (this.resolvido || !this.estaResolvido()) return;
    if (this.pecas.some((peca) => peca.emMovimento)) return;
    this.resolvido = true;
    this.aoResolver?.();
  }
}
