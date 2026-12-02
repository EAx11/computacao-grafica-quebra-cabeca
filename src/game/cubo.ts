import * as THREE from 'three';
import { LADO_TABULEIRO, MARGEM, Tabuleiro } from './tabuleiro';

export const MEIO_CUBO = LADO_TABULEIRO / 2 + MARGEM;

// Mesma ordem dos filtros em foto.ts; cada face é vizinha da anterior
const FACES: { normal: THREE.Vector3; rotacao: THREE.Euler }[] = [
  { normal: new THREE.Vector3(0, 0, 1), rotacao: new THREE.Euler(0, 0, 0) }, // frente
  { normal: new THREE.Vector3(1, 0, 0), rotacao: new THREE.Euler(0, Math.PI / 2, 0) }, // direita
  { normal: new THREE.Vector3(0, 1, 0), rotacao: new THREE.Euler(-Math.PI / 2, 0, 0) }, // cima
  { normal: new THREE.Vector3(0, 0, -1), rotacao: new THREE.Euler(0, Math.PI, 0) }, // trás
  { normal: new THREE.Vector3(-1, 0, 0), rotacao: new THREE.Euler(0, -Math.PI / 2, 0) }, // esquerda
  { normal: new THREE.Vector3(0, -1, 0), rotacao: new THREE.Euler(Math.PI / 2, 0, 0) }, // baixo
];

export class Cubo {
  readonly grupo = new THREE.Group();
  readonly faces: Tabuleiro[];
  private readonly descartaveis: { dispose(): void }[] = [];

  constructor(colunas: number, fotos: HTMLCanvasElement[], anisotropia: number) {
    // depthWrite desligado: o vidro não esconde as peças de trás
    const lado = 2 * MEIO_CUBO;
    const caixa = new THREE.BoxGeometry(lado, lado, lado);
    const vidro = new THREE.MeshStandardMaterial({
      color: 0x8fa3bf,
      transparent: true,
      opacity: 0.18,
      depthWrite: false,
    });
    const corpo = new THREE.Mesh(caixa, vidro);
    corpo.receiveShadow = true;
    const contorno = new THREE.EdgesGeometry(caixa);
    const linha = new THREE.LineBasicMaterial({ color: 0xaab4c6 });
    this.grupo.add(corpo, new THREE.LineSegments(contorno, linha));
    this.descartaveis.push(caixa, vidro, contorno, linha);

    this.faces = FACES.map((face, i) => {
      const tabuleiro = new Tabuleiro(colunas, fotos[i], anisotropia);
      tabuleiro.grupo.position.copy(face.normal).multiplyScalar(MEIO_CUBO);
      tabuleiro.grupo.rotation.copy(face.rotacao);
      this.grupo.add(tabuleiro.grupo);
      return tabuleiro;
    });
  }

  get facesCompletas(): number {
    return this.faces.filter((face) => face.completo).length;
  }

  get movimentos(): number {
    return this.faces.reduce((soma, face) => soma + face.movimentos, 0);
  }

  direcaoDaFace(indice: number): THREE.Vector3 {
    return FACES[indice].normal.clone();
  }

  /** Face de maior produto escalar entre a normal e a direção da câmera */
  faceDeFrente(camera: THREE.Camera): number {
    const paraCamera = camera.position.clone().normalize();
    let melhor = 0;
    let maiorCosseno = -Infinity;
    FACES.forEach((face, i) => {
      const cosseno = face.normal.dot(paraCamera);
      if (cosseno > maiorCosseno) {
        maiorCosseno = cosseno;
        melhor = i;
      }
    });
    return melhor;
  }

  proximaFaceIncompleta(atual: number): number | null {
    for (let passo = 1; passo <= this.faces.length; passo++) {
      const indice = (atual + passo) % this.faces.length;
      if (!this.faces[indice].completo) return indice;
    }
    return null;
  }

  /** Devolve a duração da animação */
  embaralhar(agora: number): number {
    return Math.max(...this.faces.map((face) => face.embaralhar(agora)));
  }

  // Cada peça desenha um clone da foto, e o clone precisa do próprio needsUpdate
  atualizarFotos(): void {
    for (const face of this.faces) for (const peca of face.pecas) peca.atualizarFoto();
  }

  atualizar(agora: number, dt: number): void {
    for (const face of this.faces) face.atualizar(agora, dt);
  }

  liberar(): void {
    this.grupo.removeFromParent();
    for (const recurso of this.descartaveis) recurso.dispose();
    for (const face of this.faces) face.liberar();
  }
}
