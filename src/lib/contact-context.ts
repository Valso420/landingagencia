interface ContactOption { slug: string; name: string }

export function resolveContactContext(search: string, destinations: readonly ContactOption[], categories: readonly ContactOption[]) {
  const params = new URLSearchParams(search);
  const origin = params.get('origen') === 'inicio' ? 'inicio' : 'destinos';
  const destination = destinations.find(item => item.slug === params.get('destino'));
  const trip = destination ?? categories.find(item => item.slug === params.get('categoria'));
  if (!trip) return null;

  const slug = encodeURIComponent(trip.slug);
  const key = destination ? 'destino' : 'categoria';
  return {
    name: trip.name,
    label: destination ? 'Destino' : 'Categoría',
    contactHref: `/contacto/?${key}=${slug}&origen=${origin}`,
    backHref: destination
      ? `/destinos/${slug}/?origen=${origin}`
      : `${origin === 'inicio' ? '/' : '/destinos/'}#region-${slug}`,
  };
}
