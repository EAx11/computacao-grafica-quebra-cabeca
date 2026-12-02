import * as THREE from 'three';

export const ALTURA_PECA = 0.01;

interface Trajeto {
  de: THREE.Vector3;
  para: THREE.Vector3;
  inicio: number;
  duracao: number;
  altura: number;
  aoChegar?: () => void;
}

export class Peca {
  readonly malha: THREE.Mesh;
  elevacaoAlvo = 0;
  private elevacao = 0;
  private readonly frente: THREE.MeshStandardMaterial;
  private readonly textura: THREE.Texture;
  private readonly posicao = new THREE.Vector3();
  private alvoSeguir: THREE.Vector3 | null = null;
  private trajeto: Trajeto | null = null;
  private brilho = 0;

  /** id: casa certa da peça */
  constructor(
    id: number,
    colunas: number,
    geometria: THREE.PlaneGeometry,
    fotoBase: THREE.Texture,
  ) {
    const coluna = id % colunas;
    const linha = Math.floor(id / colunas);

    // clone() compartilha a imagem; offset e repeat escolhem o pedaço.
    // Na textura, v = 0 é a base da imagem, por isso a linha de cima tem o maior offset.
    this.textura = fotoBase.clone();
    this.textura.repeat.set(1 / colunas, 1 / colunas);
    this.textura.offset.set(coluna / colunas, (colunas - 1 - linha) / colunas);

    this.frente = new THREE.MeshStandardMaterial({
      map: this.textura,
      roughness: 0.55,
      metalness: 0,
      emissive: new THREE.Color(0xffffff),
      emissiveIntensity: 0,
    });
    this.malha = new THREE.Mesh(geometria, this.frente);
    this.malha.castShadow = true;
  }

  get emMovimento(): boolean {
    return this.trajeto !== null;
  }

  colocarEm(ponto: THREE.Vector3): void {
    this.trajeto = null;
    this.alvoSeguir = null;
    this.posicao.copy(ponto);
    this.aplicarPosicao();
  }

  moverPara(
    destino: THREE.Vector3,
    agora: number,
    duracao: number,
    altura: number,
    atraso = 0,
    aoChegar?: () => void,
  ): void {
    this.alvoSeguir = null;
    this.trajeto = {
      de: this.posicao.clone(),
      para: destino.clone(),
      inicio: agora + atraso,
      duracao,
      altura,
      aoChegar,
    };
  }

  seguir(ponto: THREE.Vector3): void {
    if (this.trajeto) return;
    this.alvoSeguir = ponto.clone();
  }

  piscar(): void {
    this.brilho = 1;
  }

  atualizarFoto(): void {
    this.textura.needsUpdate = true;
  }

  atualizar(agora: number, dt: number): void {
    if (this.trajeto) {
      const t = this.trajeto.duracao > 0 ? (agora - this.trajeto.inicio) / this.trajeto.duracao : 1;
      if (t >= 1) {
        const { para, aoChegar } = this.trajeto;
        this.trajeto = null;
        this.posicao.copy(para);
        aoChegar?.();
      } else if (t > 0) {
        const suave = t * t * (3 - 2 * t);
        this.posicao.lerpVectors(this.trajeto.de, this.trajeto.para, suave);
        this.posicao.z += this.trajeto.altura * Math.sin(Math.PI * t);
      }
    } else if (this.alvoSeguir) {
      this.posicao.lerp(this.alvoSeguir, 1 - Math.exp(-dt * 14));
    }

    this.elevacao += (this.elevacaoAlvo - this.elevacao) * (1 - Math.exp(-dt * 12));
    if (this.brilho > 0) {
      this.brilho = Math.max(0, this.brilho - dt * 2.5);
      this.frente.emissiveIntensity = 0.55 * this.brilho;
    }
    this.aplicarPosicao();
  }

  liberar(): void {
    this.textura.dispose();
    this.frente.dispose();
  }

  private aplicarPosicao(): void {
    this.malha.position.set(this.posicao.x, this.posicao.y, this.posicao.z + this.elevacao);
  }
}
