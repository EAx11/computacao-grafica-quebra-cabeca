import './style.css';
import { Cena } from './game/cena';

const cena = new Cena(document.getElementById('cena') as HTMLElement);

const status = document.getElementById('status');
if (status) status.textContent = 'Arraste para girar a cena.';

cena.iniciar(() => {});
