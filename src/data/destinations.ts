import type { ImageMetadata } from 'astro';
import japan from '../assets/japan.jpg';
import portugal from '../assets/portugal.jpg';
import italy from '../assets/cinque-terre.jpg';
import thailand from '../assets/thailand.jpg';
import vietnam from '../assets/vietnam.jpg';
import indonesia from '../assets/indonesia.jpg';
import peru from '../assets/peru.jpg';
import mexico from '../assets/mexico.jpg';
import patagonia from '../assets/patagonia.jpg';
import iguazu from '../assets/iguazu.jpg';
import rioDeJaneiro from '../assets/rio-de-janeiro.jpg';
import florianopolis from '../assets/florianopolis.jpg';
import nuevaYork from '../assets/nueva-york.jpg';
import miami from '../assets/miami.jpg';
import puntaCana from '../assets/punta-cana.jpg';
import cancun from '../assets/cancun.jpg';

export type RegionSlug = 'argentina' | 'brasil' | 'eeuu' | 'caribe' | 'resto-america' | 'europa' | 'exoticos';

export interface DestinationStop {
  city: string;
  area: string;
  description: string;
}

interface DestinationContent {
  slug: string;
  name: string;
  region: RegionSlug;
  selectorLabel?: string;
  headline: string;
  description: string;
  image: ImageMetadata;
  imageAlt: string;
}

interface BriefDestination extends DestinationContent {
  kind: 'brief';
}

interface ItineraryDestination extends DestinationContent {
  kind: 'itinerary';
  stops: readonly DestinationStop[];
}

export type Destination = BriefDestination | ItineraryDestination;

export interface Region {
  slug: RegionSlug;
  name: string;
  description: string;
  destinationSlugs: readonly string[];
}

// Editorial examples for the internal review; these are not bookable packages.
export const destinations: readonly Destination[] = [
  {
    slug: 'patagonia',
    name: 'Patagonia',
    region: 'argentina',
    kind: 'brief',
    headline: 'Entre glaciares y lagos',
    description: 'De los lagos de agua turquesa a las paredes de hielo de los glaciares.',
    image: patagonia,
    imageAlt: 'Frente de un glaciar junto a un lago turquesa y montañas en la Patagonia argentina.',
  },
  {
    slug: 'iguazu',
    name: 'Iguazú',
    region: 'argentina',
    kind: 'brief',
    headline: 'Las cataratas',
    description: 'Recorré las pasarelas entre la selva y los saltos de agua del Iguazú.',
    image: iguazu,
    imageAlt: 'Saltos de las cataratas del Iguazú entre vegetación y nubes de agua.',
  },
  {
    slug: 'rio-de-janeiro',
    name: 'Río de Janeiro',
    region: 'brasil',
    selectorLabel: 'Río',
    kind: 'brief',
    headline: 'La bahía de Río',
    description: 'Mirá la ciudad, las montañas y el mar desde el Pan de Azúcar.',
    image: rioDeJaneiro,
    imageAlt: 'Pan de Azúcar y embarcaciones en la bahía de Río de Janeiro.',
  },
  {
    slug: 'florianopolis',
    name: 'Florianópolis',
    region: 'brasil',
    kind: 'brief',
    headline: 'Playas de la isla',
    description: 'Combiná días de playa con caminatas entre los morros de la isla.',
    image: florianopolis,
    imageAlt: 'Playa de arena y mar azul junto a colinas cubiertas de vegetación en Florianópolis.',
  },
  {
    slug: 'nueva-york',
    name: 'Nueva York',
    region: 'eeuu',
    kind: 'brief',
    headline: 'El sur de Manhattan',
    description: 'Desde el río, seguí la silueta de los rascacielos de Manhattan.',
    image: nuevaYork,
    imageAlt: 'Rascacielos del sur de Manhattan vistos desde el agua, con el One World Trade Center.',
  },
  {
    slug: 'miami',
    name: 'Miami',
    region: 'eeuu',
    kind: 'brief',
    headline: 'A orillas de la bahía',
    description: 'Caminá entre palmeras junto al agua con vistas al centro de Miami.',
    image: miami,
    imageAlt: 'Edificios altos y paseo costero con palmeras junto a la bahía de Miami.',
  },
  {
    slug: 'punta-cana',
    name: 'Punta Cana',
    region: 'caribe',
    kind: 'brief',
    headline: 'Playas del Caribe',
    description: 'Pasá el día entre palmeras, playas de arena blanca y mar turquesa.',
    image: puntaCana,
    imageAlt: 'Palmeras sobre una playa de arena blanca y mar turquesa en Punta Cana.',
  },
  {
    slug: 'cancun',
    name: 'Cancún',
    region: 'caribe',
    kind: 'brief',
    headline: 'La costa de Cancún',
    description: 'Recorré las playas de arena clara a orillas del mar Caribe.',
    image: cancun,
    imageAlt: 'Olas de agua turquesa sobre una playa de arena clara en Cancún.',
  },
  {
    slug: 'japon',
    name: 'Japón',
    region: 'exoticos',
    kind: 'itinerary',
    headline: 'Tokio y Kioto',
    description: 'De las calles comerciales de Asakusa a las casas de madera de Gion.',
    image: japan,
    imageAlt: 'Calle tradicional de Kioto con la pagoda de Yasaka al fondo.',
    stops: [
      {
        city: 'Tokio',
        area: 'Asakusa',
        description: 'Pasá por el templo Sensō-ji y recorré los puestos de Nakamise.',
      },
      {
        city: 'Kioto',
        area: 'Gion e Higashiyama',
        description: 'Caminá entre casas tradicionales, templos y callejones del casco histórico.',
      },
    ],
  },
  {
    slug: 'tailandia',
    name: 'Tailandia',
    region: 'exoticos',
    kind: 'itinerary',
    headline: 'Bangkok y Chiang Mai',
    description: 'Templos, mercados y un recorrido entre la capital y el norte del país.',
    image: thailand,
    imageAlt: 'Pabellón tailandés con techos verdes y dorados.',
    stops: [
      {
        city: 'Bangkok',
        area: 'Barrios y templos',
        description: 'Una primera parada para explorar sus barrios y templos junto al río.',
      },
      {
        city: 'Chiang Mai',
        area: 'La ciudad antigua',
        description: 'Una segunda parada entre templos y calles del norte de Tailandia.',
      },
    ],
  },
  {
    slug: 'vietnam',
    name: 'Vietnam',
    region: 'exoticos',
    kind: 'itinerary',
    headline: 'De Hanói a Hoi An',
    description: 'De la capital a las calles de Hoi An, con una parada en Ha Long.',
    image: vietnam,
    imageAlt: 'Formaciones de roca y embarcaciones en las aguas de la bahía de Ha Long.',
    stops: [
      {
        city: 'Hanói',
        area: 'Barrios de la capital',
        description: 'Recorré el centro y sus calles comerciales para comenzar el viaje.',
      },
      {
        city: 'Ha Long',
        area: 'La bahía',
        description: 'Conocé el paisaje de islas y formaciones de piedra que emerge del agua.',
      },
      {
        city: 'Hoi An',
        area: 'La ciudad histórica',
        description: 'Una última parada entre casas antiguas y arquitectura de distintas tradiciones.',
      },
    ],
  },
  {
    slug: 'indonesia',
    name: 'Indonesia',
    region: 'exoticos',
    kind: 'itinerary',
    headline: 'La isla de Bali',
    description: 'De los talleres de Ubud a los acantilados de Uluwatu, al sur de Bali.',
    image: indonesia,
    imageAlt: 'Paisaje de Bali entre vegetación, templos y agua.',
    stops: [
      {
        city: 'Ubud',
        area: 'Arte y paisaje',
        description: 'Explorá el entorno cultural y natural del interior de Bali.',
      },
      {
        city: 'Uluwatu',
        area: 'Templos y acantilados',
        description: 'Terminá el recorrido junto al océano, en los paisajes del sur de la isla.',
      },
    ],
  },
  {
    slug: 'portugal',
    name: 'Portugal',
    region: 'europa',
    kind: 'itinerary',
    headline: 'Del Tajo al Duero',
    description: 'Recorré a pie los barrios junto al río de Lisboa y Oporto.',
    image: portugal,
    imageAlt: 'Fachadas de colores y embarcaciones junto al Duero en Oporto.',
    stops: [
      {
        city: 'Lisboa',
        area: 'Alfama y el Tajo',
        description: 'Recorré las calles de Alfama y bajá a la Praça do Comércio, abierta al río.',
      },
      {
        city: 'Oporto',
        area: 'Ribeira y el Duero',
        description: 'Paseá junto al agua entre fachadas de colores y vistas al puente Dom Luís I.',
      },
    ],
  },
  {
    slug: 'italia',
    name: 'Italia',
    region: 'europa',
    kind: 'itinerary',
    headline: 'De Roma al mar',
    description: 'De Roma a los pueblos de Cinque Terre, con una parada en Florencia.',
    image: italy,
    imageAlt: 'Casas de colores de Manarola sobre los acantilados de Cinque Terre.',
    stops: [
      {
        city: 'Roma',
        area: 'Centro histórico',
        description: 'Dedicá una parada a recorrer sus plazas y monumentos.',
      },
      {
        city: 'Florencia',
        area: 'Arte y arquitectura',
        description: 'Explorá el centro histórico y el entorno de la catedral.',
      },
      {
        city: 'Cinque Terre',
        area: 'Pueblos junto al mar',
        description: 'Recorré los pueblos costeros y sus miradores.',
      },
    ],
  },
  {
    slug: 'peru',
    name: 'Perú',
    region: 'resto-america',
    kind: 'itinerary',
    headline: 'Cusco y Machu Picchu',
    description: 'Del centro de Cusco a las ruinas de Machu Picchu entre montañas.',
    image: peru,
    imageAlt: 'Ruinas de Machu Picchu entre las montañas de los Andes.',
    stops: [
      {
        city: 'Cusco',
        area: 'La ciudad',
        description: 'Una primera parada para recorrer la ciudad y sus alrededores.',
      },
      {
        city: 'Machu Picchu',
        area: 'Paisaje e historia',
        description: 'Una segunda parada para conocer el sitio arqueológico entre montañas.',
      },
    ],
  },
  {
    slug: 'mexico',
    name: 'México',
    region: 'resto-america',
    kind: 'itinerary',
    headline: 'De la capital a Oaxaca',
    description: 'Explorá los barrios de Ciudad de México y los mercados de Oaxaca.',
    image: mexico,
    imageAlt: 'Calle empedrada de San Miguel de Allende con fachadas de colores y banderines.',
    stops: [
      {
        city: 'Ciudad de México',
        area: 'La capital',
        description: 'Una primera parada para explorar barrios y espacios culturales.',
      },
      {
        city: 'Oaxaca',
        area: 'La ciudad',
        description: 'Una segunda parada para recorrer sus calles, plazas y mercados.',
      },
    ],
  },
];

export const regions: readonly Region[] = [
  {
    slug: 'argentina',
    name: 'Argentina',
    description: 'Patagonia e Iguazú: ideas de viaje por Argentina.',
    destinationSlugs: ['patagonia', 'iguazu'],
  },
  {
    slug: 'brasil',
    name: 'Brasil',
    description: 'Río y Florianópolis: ideas para recorrer Brasil.',
    destinationSlugs: ['rio-de-janeiro', 'florianopolis'],
  },
  {
    slug: 'eeuu',
    name: 'EE. UU.',
    description: 'Nueva York y Miami: dos ideas de viaje por Estados Unidos.',
    destinationSlugs: ['nueva-york', 'miami'],
  },
  {
    slug: 'caribe',
    name: 'Caribe',
    description: 'Punta Cana y Cancún: ideas para disfrutar del Caribe.',
    destinationSlugs: ['punta-cana', 'cancun'],
  },
  {
    slug: 'resto-america',
    name: 'Resto de América',
    description: 'Dos recorridos por Perú y México.',
    destinationSlugs: ['peru', 'mexico'],
  },
  {
    slug: 'europa',
    name: 'Europa',
    description: 'Ciudades junto al río, pueblos de costa y recorridos entre Portugal e Italia.',
    destinationSlugs: ['portugal', 'italia'],
  },
  {
    slug: 'exoticos',
    name: 'Exóticos',
    description: 'Japón y otros destinos para explorar nuevas culturas y paisajes.',
    destinationSlugs: ['japon', 'tailandia', 'vietnam', 'indonesia'],
  },
];
