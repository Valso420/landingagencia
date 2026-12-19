export const legalPages = [
  { slug: 'datos-de-la-agencia', title: 'Datos de la agencia' },
  { slug: 'privacidad', title: 'Política de privacidad' },
  { slug: 'terminos-y-condiciones', title: 'Términos y condiciones' },
] as const;

export type LegalPage = typeof legalPages[number];

interface LegalSection {
  heading: string;
  paragraphs: readonly string[];
}

// Only approved sections belong here. An empty document shows its pending notice.
export const legalDocuments: Record<'privacidad' | 'terminos-y-condiciones', readonly LegalSection[]> = {
  privacidad: [],
  'terminos-y-condiciones': [],
};
