// Tipos compartilhados entre a visão e o jogo

export type Gesto = 'pegar' | 'soltar';

export interface PacoteDeQuadro {
  maoVisivel: boolean;
  /** Centro da palma, de 0 a 1 nos dois eixos */
  cursor: { x: number; y: number };
  /** null enquanto o classificador não foi treinado */
  gesto: Gesto | null;
  /** Fração dos k vizinhos que votaram no gesto */
  confianca: number;
  /** Muda só quando há uma previsão nova (o classificador não roda todo quadro) */
  numeroDaPrevisao: number;
}

export interface ParametrosVisao {
  /** Tamanho do filtro gaussiano no recorte da mão (ímpar; 1 = sem suavizar) */
  suavizarRecorte: number;
  /** Equalizar o brilho do recorte da mão */
  igualarLuz: boolean;
  /** k do KNN */
  kVizinhos: number;
  confiancaMinima: number;
  /** Previsões seguidas do gesto novo para pegar ou soltar */
  confirmacoes: number;
}
