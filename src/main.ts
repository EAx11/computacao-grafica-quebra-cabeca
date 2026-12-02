import * as THREE from 'three';
import './style.css';
import { carregarImagemDeExemplo } from './capture';
import { Cena } from './game/cena';
import { Controle } from './game/controle';
import { Cubo } from './game/cubo';
import { LADO_TABULEIRO } from './game/tabuleiro';

const PAUSA_ANTES_DE_EMBARALHAR = 1.0;
const PAUSA_ANTES_DA_PROXIMA_FACE = 0.8;
const TAMANHO_FOTO = 512;

const TEXTO_PEGAR = 'Clique numa peça para pegar. Arraste para girar o cubo.';
const TEXTO_SOLTAR = 'Agora clique na casa para onde ela vai. As duas trocam de lugar.';

const cena = new Cena(document.getElementById('cena') as HTMLElement);
const controle = new Controle();
const status = document.getElementById('status') as HTMLElement;

let fotosDasFaces: HTMLCanvasElement[] = [];
const colunas = 2;
let cubo: Cubo | null = null;
let faceAtiva = -1;
let agora = 0;
let embaralharEm: number | null = null;
let liberarEm: number | null = null;
let proximaFaceEm: number | null = null;
let inicioDaPartida: number | null = null;
let duracaoFinal: number | null = null;

carregarImagemDeExemplo().then((imagem) => {
  const foto = recortarQuadrado(imagem);
  fotosDasFaces = Array.from({ length: 6 }, () => foto);
  comecarPartida();
});

// As peças precisam de uma foto quadrada: recorta o centro
function recortarQuadrado(imagem: HTMLCanvasElement): HTMLCanvasElement {
  const lado = Math.min(imagem.width, imagem.height);
  const foto = document.createElement('canvas');
  foto.width = foto.height = TAMANHO_FOTO;
  foto
    .getContext('2d')
    ?.drawImage(
      imagem,
      (imagem.width - lado) / 2,
      (imagem.height - lado) / 2,
      lado,
      lado,
      0,
      0,
      TAMANHO_FOTO,
      TAMANHO_FOTO,
    );
  return foto;
}

function comecarPartida(): void {
  if (fotosDasFaces.length === 0) return;
  cubo?.liberar();
  const novo = new Cubo(colunas, fotosDasFaces, cena.anisotropia);
  novo.faces.forEach((face) => (face.aoResolver = () => aoMontarFace(novo)));
  cena.cena.add(novo.grupo);
  cubo = novo;
  faceAtiva = -1;
  controle.ativo = false;
  liberarEm = proximaFaceEm = inicioDaPartida = duracaoFinal = null;
  embaralharEm = agora + PAUSA_ANTES_DE_EMBARALHAR;
  cena.olharPara(novo.direcaoDaFace(0));
  status.textContent = 'Olhe bem a foto…';
}

function aoMontarFace(montado: Cubo): void {
  if (montado.facesCompletas < montado.faces.length) {
    proximaFaceEm = agora + PAUSA_ANTES_DA_PROXIMA_FACE;
    return;
  }
  duracaoFinal = inicioDaPartida === null ? 0 : agora - inicioDaPartida;
  controle.ativo = false;
  status.textContent = `Você montou o cubo: ${montado.movimentos} movimentos!`;
}

function acompanharFaceDeFrente(c: Cubo): void {
  const deFrente = c.faceDeFrente(cena.camera);
  if (deFrente === faceAtiva) return;
  controle.cancelar();
  faceAtiva = deFrente;
  controle.usarTabuleiro(c.faces[deFrente]);
}

// Mouse: mover = cursor, clicar = pegar ou soltar, arrastar = girar o cubo
const MARGEM_DO_CLIQUE = 0.08;
// Pixels que o mouse pode andar com o botão apertado e ainda contar como clique
const TOLERANCIA_DO_CLIQUE = 6;
let mouseSobreFace = false;
let inicioDoClique: { x: number; y: number } | null = null;
const canvas = cena.renderer.domElement;

canvas.addEventListener('pointermove', (evento) => {
  if (!cubo || faceAtiva < 0) return;
  const face = cubo.faces[faceAtiva];
  const local = cena.pontoSobPonteiro(
    evento.clientX,
    evento.clientY,
    face.grupo,
    face.centroDaCasa(0).z,
  );
  if (!local) return;
  const u = local.x / LADO_TABULEIRO + 0.5;
  const v = 0.5 - local.y / LADO_TABULEIRO;
  const m = MARGEM_DO_CLIQUE;
  mouseSobreFace = u > -m && u < 1 + m && v > -m && v < 1 + m;
  controle.moverCursor(u, v);
});

canvas.addEventListener('pointerdown', (evento) => {
  if (evento.button === 0) inicioDoClique = { x: evento.clientX, y: evento.clientY };
});

canvas.addEventListener('pointerup', (evento) => {
  if (evento.button !== 0 || !inicioDoClique) return;
  const andou = Math.hypot(evento.clientX - inicioDoClique.x, evento.clientY - inicioDoClique.y);
  inicioDoClique = null;
  if (andou <= TOLERANCIA_DO_CLIQUE && mouseSobreFace) controle.alternar();
});

window.addEventListener('keydown', (evento) => {
  if (evento.key === 'Escape') controle.cancelar();
});

const pontoDaLuz = new THREE.Vector3();

cena.iniciar((instante, dt) => {
  agora = instante;
  const c = cubo;
  if (!c) return;

  if (embaralharEm !== null && agora >= embaralharEm) {
    embaralharEm = null;
    liberarEm = agora + c.embaralhar(agora);
    status.textContent = 'Embaralhando…';
  }
  if (liberarEm !== null && agora >= liberarEm) {
    liberarEm = null;
    inicioDaPartida = agora;
  }
  if (proximaFaceEm !== null && agora >= proximaFaceEm) {
    proximaFaceEm = null;
    const proxima = c.proximaFaceIncompleta(Math.max(0, faceAtiva));
    if (proxima !== null) cena.olharPara(c.direcaoDaFace(proxima));
  }

  acompanharFaceDeFrente(c);
  const emPartida = inicioDaPartida !== null && duracaoFinal === null;
  const faceDaVez = c.faces[faceAtiva];
  controle.ativo = emPartida && !faceDaVez.completo;

  c.atualizar(agora, dt);
  controle.atualizar(agora, dt);

  if (controle.ativo) status.textContent = controle.segurando ? TEXTO_SOLTAR : TEXTO_PEGAR;
  else if (emPartida && faceDaVez.completo) {
    status.textContent = 'Face pronta! Arraste para girar o cubo até outra face.';
  }

  const intensidade = controle.segurando ? 26 : controle.ativo ? 8 : 0;
  cena.iluminar(controle.pontoDeInteresse(pontoDaLuz), intensidade);
});
