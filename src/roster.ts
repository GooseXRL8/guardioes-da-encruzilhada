// A ordem precisa bater com `fighter(id)` em core/src/lib.rs.
export type Look = 'tranca' | 'marabo' | 'ze' | 'padilha' | 'mulambo' | 'rosa' | 'cigana';

export interface Entity {
  id: string; // nome do arquivo em public/models/<id>.glb
  name: string;
  kind: 'Exu' | 'Pombagira';
  style: string;
  special: string;
  main: number;
  accent: number;
  look: Look;
  stats: { vida: number; forca: number; velocidade: number };
  // Efeito visual do especial; espelha o `special` de fighter() no Rust.
  fx: ['circle', number] | ['cone', number, number] | ['line', number, number] | ['shots'];
}

export const ROSTER: Entity[] = [
  { id: 'tranca-ruas', name: 'Tranca-Ruas', kind: 'Exu', style: 'Forte e equilibrado', special: 'Corrente de fogo', main: 0x111111, accent: 0xb3121b, look: 'tranca', stats: { vida: 4, forca: 4, velocidade: 3 }, fx: ['circle', 5] },
  { id: 'marabo', name: 'Marabô', kind: 'Exu', style: 'Pesado e implacável', special: 'Tridente que atravessa', main: 0x0b0b0b, accent: 0xd4a017, look: 'marabo', stats: { vida: 5, forca: 5, velocidade: 2 }, fx: ['line', 9, 1.2] },
  { id: 'ze-pilintra', name: 'Zé Pilintra', kind: 'Exu', style: 'Rápido nos combos', special: 'Navalhada relâmpago', main: 0xf2f2f2, accent: 0xc8102e, look: 'ze', stats: { vida: 3, forca: 3, velocidade: 5 }, fx: ['cone', 3, 0.9] },
  { id: 'maria-padilha', name: 'Maria Padilha', kind: 'Pombagira', style: 'Alcance e elegância', special: 'Leque de pétalas de fogo', main: 0x8b0000, accent: 0x111111, look: 'padilha', stats: { vida: 3, forca: 4, velocidade: 4 }, fx: ['cone', 7, 0.8] },
  { id: 'maria-mulambo', name: 'Maria Mulambo', kind: 'Pombagira', style: 'Controle da multidão', special: 'Rodopio da saia', main: 0x5b2a86, accent: 0xe08e0b, look: 'mulambo', stats: { vida: 4, forca: 3, velocidade: 4 }, fx: ['circle', 6] },
  { id: 'rosa-caveira', name: 'Rosa Caveira', kind: 'Pombagira', style: 'Golpes devastadores', special: 'Foice em meia-lua', main: 0x1a1a1a, accent: 0x7b1fa2, look: 'rosa', stats: { vida: 4, forca: 5, velocidade: 2 }, fx: ['cone', 4.5, 1.6] },
  { id: 'cigana', name: 'Cigana', kind: 'Pombagira', style: 'Ágil, ataca de longe', special: 'Leque de punhais', main: 0xd81b60, accent: 0xffc107, look: 'cigana', stats: { vida: 2, forca: 3, velocidade: 5 }, fx: ['shots'] },
];
