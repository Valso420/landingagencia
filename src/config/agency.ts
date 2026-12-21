interface AgencyConfig {
  name: string;
  description: string;
  contact: {
    email: string | null;
    phones: readonly string[];
    whatsapp: string | null;
    instagram: string | null;
  };
  legal: {
    businessName: string | null;
    cuit: string | null;
    address: string | null;
    openingHours: string | null;
    consumerService: {
      area: string;
      channels: readonly { label: string; href: string }[];
      hours: string | null;
    } | null;
    rnavNumber: string | null;
    dataFiscal: { logoPath: string; href: string } | null;
    additionalLinks: readonly { label: string; href: string }[];
  };
}

// Only add approved commercial details and confirmed, complete contact URLs.
export const agency: AgencyConfig = {
  name: 'AGENCIA',
  description: 'Planificación, gestión y seguimiento de viajes por Argentina y el exterior, con Sonia y Federico, licenciados en Turismo con más de 15 años de trayectoria.',
  contact: { email: null, phones: [], whatsapp: null, instagram: null },
  legal: {
    businessName: null,
    cuit: null,
    address: null,
    openingHours: 'Lunes a viernes de 9 a 18 h',
    consumerService: null,
    rnavNumber: null,
    dataFiscal: null,
    additionalLinks: [],
  },
};

export const contactTitle = 'Contanos qué viaje tenés en mente.';
