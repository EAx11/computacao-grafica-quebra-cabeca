import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { LADO_TABULEIRO, MARGEM } from './tabuleiro';

const MEIO_CUBO = LADO_TABULEIRO / 2 + MARGEM;
const LADO_FACE = LADO_TABULEIRO + 2 * MARGEM;
const FOLGA_ALTURA = 1.9;
const FOLGA_LARGURA = 2.0;
// A câmera olha cada face um pouco de cima; nas faces de cima e de baixo o desvio vai para +z
const INCLINACAO = 0.2;

interface Voo {
  de: THREE.Vector3;
  para: THREE.Vector3;
  distanciaInicial: number;
  progresso: number;
}

export class Cena {
  readonly renderer: THREE.WebGLRenderer;
  readonly cena = new THREE.Scene();
  readonly camera: THREE.PerspectiveCamera;
  private readonly controles: OrbitControls;
  private readonly destaque: THREE.SpotLight;
  private readonly relogio = new THREE.Timer();
  private readonly raycaster = new THREE.Raycaster();
  private voo: Voo | null = null;
  private readonly telas: (() => void)[] = [];

  constructor(container: HTMLElement) {
    this.renderer = new THREE.WebGLRenderer({ antialias: true });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.setSize(window.innerWidth, window.innerHeight);
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    container.appendChild(this.renderer.domElement);
    this.cena.background = new THREE.Color(0x15171c);
    this.cena.add(new THREE.AxesHelper(MEIO_CUBO + 3));

    this.camera = new THREE.PerspectiveCamera(40, window.innerWidth / window.innerHeight, 0.1, 100);
    this.cena.add(this.camera);

    this.controles = new OrbitControls(this.camera, this.renderer.domElement);
    this.controles.enableDamping = true;
    this.controles.enablePan = false;
    this.controles.mouseButtons = {
      LEFT: THREE.MOUSE.ROTATE,
      MIDDLE: THREE.MOUSE.DOLLY,
      RIGHT: THREE.MOUSE.ROTATE,
    };
    this.controles.minDistance = MEIO_CUBO + 3;
    this.controles.maxDistance = 30;
    this.controles.addEventListener('start', () => (this.voo = null));

    this.cena.add(new THREE.AmbientLight(0xffffff, 1.1));

    // Preso à câmera, ilumina sempre a face que está de frente
    const sol = new THREE.DirectionalLight(0xfff4e6, 1.7);
    sol.position.set(4, 5, 3);
    sol.castShadow = true;
    sol.shadow.mapSize.set(2048, 2048);
    sol.shadow.radius = 5;
    sol.shadow.bias = -0.0005;
    sol.shadow.normalBias = 0.02;
    const area = sol.shadow.camera;
    area.left = area.bottom = -4.5;
    area.right = area.top = 4.5;
    area.near = 1;
    area.far = 40;
    this.camera.add(sol);
    this.cena.add(sol.target);

    this.destaque = new THREE.SpotLight(0xffd59a, 18, 0, 0.32, 0.7, 2);
    this.cena.add(this.destaque, this.destaque.target);

    this.olharPara(new THREE.Vector3(0, 0, 1), false);
    window.addEventListener('resize', () => this.redimensionar());
  }

  get anisotropia(): number {
    return this.renderer.capabilities.getMaxAnisotropy();
  }

  private get distanciaIdeal(): number {
    const meioCampo = Math.tan(THREE.MathUtils.degToRad(this.camera.fov / 2));
    const ateFace = Math.max(
      (LADO_FACE * FOLGA_ALTURA) / 2 / meioCampo,
      (LADO_FACE * FOLGA_LARGURA) / 2 / (meioCampo * this.camera.aspect),
    );
    return MEIO_CUBO + ateFace;
  }

  olharPara(direcao: THREE.Vector3, animar = true): void {
    const para = direcao.clone();
    if (Math.abs(para.y) > 0.99) para.z += INCLINACAO;
    else para.y += INCLINACAO;
    para.normalize();
    this.controles.target.set(0, 0, 0);
    if (animar) {
      this.voo = {
        de: this.camera.position.clone().normalize(),
        para,
        distanciaInicial: this.camera.position.length(),
        progresso: 0,
      };
    } else {
      this.camera.position.copy(para).multiplyScalar(this.distanciaIdeal);
      this.voo = null;
    }
  }

  /** Mostra o canvas num plano preso à câmera, por cima do elemento `lugar` da página */
  mostrarCanvasEm(canvas: HTMLCanvasElement, lugar: HTMLElement): THREE.CanvasTexture {
    const textura = new THREE.CanvasTexture(canvas);
    textura.colorSpace = THREE.SRGBColorSpace;
    const material = new THREE.MeshBasicMaterial({
      map: textura,
      depthTest: false,
      toneMapped: false,
    });
    const tela = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), material);
    tela.renderOrder = 10;
    this.camera.add(tela);

    const posicionar = (): void => {
      // A 1 unidade da câmera, a altura visível é 2 * tan(fov / 2)
      const distancia = 1;
      const meioCampo = Math.tan(THREE.MathUtils.degToRad(this.camera.fov / 2));
      const porPixel = (2 * distancia * meioCampo) / window.innerHeight;
      const r = lugar.getBoundingClientRect();
      tela.scale.set(r.width * porPixel, r.height * porPixel, 1);
      tela.position.set(
        (r.left + r.width / 2 - window.innerWidth / 2) * porPixel,
        (window.innerHeight / 2 - (r.top + r.height / 2)) * porPixel,
        -distancia,
      );
    };
    posicionar();
    this.telas.push(posicionar);
    return textura;
  }

  iluminar(ponto: THREE.Vector3, intensidade: number): void {
    this.destaque.target.position.copy(ponto);
    const paraCamera = this.camera.position.clone().sub(ponto).normalize();
    const acima = new THREE.Vector3(0, 1, 0).applyQuaternion(this.camera.quaternion);
    this.destaque.position.copy(ponto).addScaledVector(paraCamera, 4.5).addScaledVector(acima, 1.2);
    this.destaque.intensity += (intensidade - this.destaque.intensity) * 0.15;
  }

  /** Ponto onde o raio do mouse cruza o plano das peças, nas coordenadas do objeto */
  pontoSobPonteiro(
    clienteX: number,
    clienteY: number,
    objeto: THREE.Object3D,
    alturaDoPlano: number,
  ): THREE.Vector3 | null {
    const retangulo = this.renderer.domElement.getBoundingClientRect();
    const ponteiro = new THREE.Vector2(
      ((clienteX - retangulo.left) / retangulo.width) * 2 - 1,
      -((clienteY - retangulo.top) / retangulo.height) * 2 + 1,
    );
    this.raycaster.setFromCamera(ponteiro, this.camera);
    const plano = new THREE.Plane(new THREE.Vector3(0, 0, 1), -alturaDoPlano).applyMatrix4(
      objeto.matrixWorld,
    );
    const ponto = this.raycaster.ray.intersectPlane(plano, new THREE.Vector3());
    return ponto ? objeto.worldToLocal(ponto) : null;
  }

  iniciar(aoCadaQuadro: (agora: number, dt: number) => void): void {
    this.renderer.setAnimationLoop((instante) => {
      // Limite de 0,1 s para não dar salto depois de trocar de aba
      this.relogio.update(instante);
      const dt = Math.min(this.relogio.getDelta(), 0.1);
      const agora = this.relogio.getElapsed();
      aoCadaQuadro(agora, dt);
      this.animarVoo(dt);
      this.controles.update(dt);
      for (const posicionar of this.telas) posicionar();
      this.renderer.render(this.cena, this.camera);
    });
  }

  private animarVoo(dt: number): void {
    const voo = this.voo;
    if (!voo) return;
    voo.progresso = Math.min(1, voo.progresso + dt * 1.4);
    const t = voo.progresso;
    const suave = t * t * (3 - 2 * t);
    const rotacao = new THREE.Quaternion().setFromUnitVectors(voo.de, voo.para);
    const parcial = new THREE.Quaternion().slerp(rotacao, suave);
    const distancia = THREE.MathUtils.lerp(voo.distanciaInicial, this.distanciaIdeal, suave);
    this.camera.position.copy(voo.de).applyQuaternion(parcial).multiplyScalar(distancia);
    if (t >= 1) this.voo = null;
  }

  private redimensionar(): void {
    this.camera.aspect = window.innerWidth / window.innerHeight;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(window.innerWidth, window.innerHeight);
    this.camera.position.setLength(this.distanciaIdeal);
  }
}
