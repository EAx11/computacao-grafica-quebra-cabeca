import * as THREE from 'three';
import './style.css';
import { carregarImagemDeExemplo } from './capture';
import { Cena } from './game/cena';
import { Controle } from './game/controle';
import { LADO_TABULEIRO, Tabuleiro } from './game/tabuleiro';

const PAUSA_ANTES_DE_EMBARALHAR = 1.0;
const TAMANHO_FOTO = 512;

const TEXTO_PEGAR = 'Clique numa peça para pegar. Arraste para girar a cena.';
const TEXTO_SOLTAR = 'Agora clique na casa para onde ela vai. As duas trocam de lugar.';

const cena = new Cena(document.getElementById('cena') as HTMLElement);
const controle = new Controle();
const status = document.getElementById('status') as HTMLElement;

let tabuleiro: Tabuleiro | null = null;
let agora = 0;
let embaralharEm: number | null = null;
let liberarEm: number | null = null;

carregarImagemDeExemplo().then((imagem) => {
  // Recorte quadrado do centro; as peças precisam de uma foto quadrada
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

  const novo = new Tabuleiro(2, foto, cena.anisotropia);
  novo.aoResolver = () => {
    controle.ativo = false;
    status.textContent = `Você montou a face: ${novo.movimentos} movimentos!`;
  };
  cena.cena.add(novo.grupo);
  controle.usarTabuleiro(novo);
  tabuleiro = novo;
  embaralharEm = agora + PAUSA_ANTES_DE_EMBARALHAR;
  status.textContent = 'Olhe bem a foto…';
});

// Mouse: mover = cursor, clicar = pegar ou soltar, arrastar = girar a cena
const MARGEM_DO_CLIQUE = 0.08;
// Pixels que o mouse pode andar com o botão apertado e ainda contar como clique
const TOLERANCIA_DO_CLIQUE = 6;
let mouseSobreFace = false;
let inicioDoClique: { x: number; y: number } | null = null;
const canvas = cena.renderer.domElement;

canvas.addEventListener('pointermove', (evento) => {
  if (!tabuleiro) return;
  const local = cena.pontoSobPonteiro(
    evento.clientX,
    evento.clientY,
    tabuleiro.grupo,
    tabuleiro.centroDaCasa(0).z,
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
  const t = tabuleiro;
  if (!t) return;

  if (embaralharEm !== null && agora >= embaralharEm) {
    embaralharEm = null;
    liberarEm = agora + t.embaralhar(agora);
    status.textContent = 'Embaralhando…';
  }
  if (liberarEm !== null && agora >= liberarEm) {
    liberarEm = null;
    controle.ativo = true;
  }
  if (t.completo) controle.ativo = false;

  t.atualizar(agora, dt);
  controle.atualizar(agora, dt);
  if (controle.ativo) status.textContent = controle.segurando ? TEXTO_SOLTAR : TEXTO_PEGAR;

  const intensidade = controle.segurando ? 26 : controle.ativo ? 8 : 0;
  cena.iluminar(controle.pontoDeInteresse(pontoDaLuz), intensidade);
});
