// Milestones with celebrations, and the color their brick keeps for good.
export type Medal = { m: number; n: string; lbl: string; a: string; b: string; x: string };

export const MEDALS: Medal[] = [
  { m: 30, n: 'Bronze', lbl: '30 days', a: '#e7a86f', b: '#8c5326', x: 'One month. Thirty mornings you chose this.' },
  { m: 60, n: 'Silver', lbl: '60 days', a: '#f4f6fa', b: '#949cab', x: "Two months, and it's starting to feel like yours." },
  { m: 90, n: 'Gold', lbl: '90 days', a: '#ffe08a', b: '#bf870f', x: 'Ninety days. In a lot of rooms, this is the number people remember.' },
  { m: 180, n: 'Platinum', lbl: '6 months', a: '#f5f8fc', b: '#a9b6c9', x: 'Six months. Half a year of honest days.' },
  { m: 270, n: 'Emerald', lbl: '9 months', a: '#7ce8b8', b: '#0f7a54', x: 'Nine months. Long enough to grow something new.' },
  { m: 365, n: 'Diamond', lbl: '1 year', a: '#ecfcff', b: '#7cc9ef', x: 'One year. Every single day of it, chosen.' },
];

/** The "farther than last time" brick. */
export const BEAT = { a: '#ffb38a', b: '#e0a020' };

/** Days that bring a milestone postcard (also the milestones counted on Today). */
export const MS = [7, 14, 30, 60, 90, 100, 120, 180, 270, 365];

/** Days when Pass it on asks for a note. */
export const FWD = [7, 14, 21, 30, 42, 60, 90, 120, 180, 270, 365];

/** Milestones a sealed letter can open at. */
export const LETTER_DAYS = [30, 60, 90, 180, 270, 365];

export const medalFor = (m: number) => MEDALS.find((x) => x.m === m);
