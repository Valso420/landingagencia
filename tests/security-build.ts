import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readdir, readFile } from 'node:fs/promises';
import { join, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';
import { agency } from '../src/config/agency';
import { legalDocuments } from '../src/data/legal';
import { resolveContactContext } from '../src/lib/contact-context';

const outputDirectory = fileURLToPath(new URL('../dist/', import.meta.url));
const legalPages = ['/legal/datos-de-la-agencia/', '/legal/privacidad/', '/legal/terminos-y-condiciones/'];
const consumerProtectionUrl = 'https://www.argentina.gob.ar/servicio/iniciar-un-reclamo-ante-defensa-del-consumidor';
const assetCheckOrigin = 'https://example.invalid';

async function listFiles(directory: string): Promise<string[]> {
  const entries = await readdir(directory, { withFileTypes: true });
  const files = await Promise.all(entries.map(entry => {
    const path = join(directory, entry.name);
    return entry.isDirectory() ? listFiles(path) : [path];
  }));
  return files.flat().sort();
}

function decodeAttribute(value: string): string {
  const entities: Record<string, string> = { amp: '&', quot: '"', apos: "'", lt: '<', gt: '>' };
  return value.replace(/&(#x[\da-f]+|#\d+|amp|quot|apos|lt|gt);/gi, (entity: string, name: string) => {
    if (!name.startsWith('#')) return entities[name.toLowerCase()] ?? entity;
    return String.fromCodePoint(parseInt(name.slice(name[1]?.toLowerCase() === 'x' ? 2 : 1), name[1]?.toLowerCase() === 'x' ? 16 : 10));
  });
}

interface Tag {
  name: string;
  attributes: Map<string, string>;
  content?: string;
  index: number;
}

// This tokenizer targets generated Astro HTML, not arbitrary untrusted HTML.
function tagsFrom(html: string): Tag[] {
  const markup = html.replace(/<!--[\s\S]*?-->/g, comment => ' '.repeat(comment.length));
  const tags: Tag[] = [];
  const pattern = /<(script|style)\b((?:"[^"]*"|'[^']*'|[^'">])*)>([\s\S]*?)<\/\1\s*>|<([a-z][\w:-]*)\b((?:"[^"]*"|'[^']*'|[^'">])*)>/gi;
  for (const match of markup.matchAll(pattern)) {
    const attributes = new Map<string, string>();
    const source = match[2] ?? match[5] ?? '';
    for (const attribute of source.matchAll(/(?:^|\s)([^\s"'<>/=]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+)))?/g)) {
      attributes.set(attribute[1]!.toLowerCase(), decodeAttribute(attribute[2] ?? attribute[3] ?? attribute[4] ?? ''));
    }
    tags.push({
      name: (match[1] ?? match[4])!.toLowerCase(),
      attributes,
      content: match[3],
      index: match.index,
    });
  }
  return tags;
}

function hasClass(tag: Tag, className: string): boolean {
  return tag.attributes.get('class')?.split(/\s+/).includes(className) ?? false;
}

function tagsInside(html: string, tags: Tag[], parent: Tag): Tag[] {
  const end = html.indexOf(`</${parent.name}>`, parent.index);
  assert.ok(end > parent.index, `Missing closing tag for ${parent.name}.`);
  return tags.filter(tag => tag.index > parent.index && tag.index < end);
}

function elementText(html: string, tag: Tag): string {
  const end = html.indexOf(`</${tag.name}>`, tag.index);
  assert.ok(end > tag.index, `Missing closing tag for ${tag.name}.`);
  return decodeAttribute(html.slice(tag.index, end).replace(/<[^>]*>/g, '')).replace(/\s+/g, ' ').trim();
}

function checkResource(url: string, files: Set<string>, description: string) {
  assert.match(url, /^\/(?!\/)/, `${description} must use a local resource.`);
  const { origin, pathname } = new URL(url, assetCheckOrigin);
  assert.equal(origin, assetCheckOrigin, `${description} must use a local resource.`);
  assert.ok(files.has(join(outputDirectory, decodeURIComponent(pathname))), `Missing resource: ${description}=${url}`);
}

function checkDestinationImage(image: Tag | undefined) {
  assert.ok(image?.name === 'img', 'Missing destination image.');
  const candidates = image.attributes.get('srcset')?.split(',').map(entry => entry.trim().split(/\s+/));
  assert.ok(candidates?.length, 'Destination images require responsive candidates.');
  const largest = candidates.reduce((a, b) => parseInt(b[1]!, 10) > parseInt(a[1]!, 10) ? b : a);
  assert.equal(image.attributes.get('src'), largest[0], 'Reuse the largest candidate as the fallback image.');
}

function directivesFrom(policy: string): Map<string, string[]> {
  const directives = new Map<string, string[]>();
  for (const directive of policy.split(';').map(value => value.trim()).filter(Boolean)) {
    const [name, ...values] = directive.split(/\s+/);
    assert.ok(name && !directives.has(name), `Duplicate CSP directive: ${name}`);
    directives.set(name, values);
  }
  return directives;
}

function checkFooter(html: string, tags: Tag[], hasConsultationPanel: boolean) {
  const main = tags.find(tag => tag.name === 'main');
  const footers = tags.filter(tag => tag.name === 'footer');
  assert.equal(footers.length, 1, 'Each content page must have exactly one footer.');
  const footer = footers[0]!;
  const footerEnd = html.indexOf('</footer>', footer.index);
  assert.ok(main && main.index < footer.index && footerEnd > footer.index && html.indexOf('</main>', main.index) > footerEnd,
    'The footer must be inside main to participate in page navigation.');
  const footerTags = tags.filter(tag => tag.index > footer.index && tag.index < footerEnd);

  const legalNavigation = tags.filter(tag => tag.attributes.get('id') === 'informacion-legal');
  assert.equal(legalNavigation.length, 1, 'The legal section must have a unique fragment target.');
  const legalNav = legalNavigation[0]!;
  const legalEnd = html.indexOf('</nav>', legalNav.index);
  assert.ok(legalNav.name === 'nav' && footerTags.includes(legalNav) && legalEnd > legalNav.index && legalEnd < footerEnd,
    'The footer must contain the legal links as a navigation landmark.');
  const legalLinks = new Set(footerTags.filter(tag => tag.name === 'a' && tag.index > legalNav.index && tag.index < legalEnd)
    .map(tag => tag.attributes.get('href')));
  for (const href of [...legalPages, consumerProtectionUrl, ...agency.legal.additionalLinks.map(link => link.href)]) {
    assert.ok(legalLinks.has(href), `The footer must link to ${href}.`);
  }

  const menu = tags.find(tag => tag.name === 'nav' && tag.attributes.get('id') === 'main-menu');
  assert.ok(menu);
  const menuEnd = html.indexOf('</nav>', menu.index);
  assert.ok(tags.some(tag => tag.index > menu.index && tag.index < menuEnd && tag.name === 'a'
    && tag.attributes.get('href') === '#informacion-legal'), 'The mobile menu must link to the legal section.');

  assert.equal(footerTags.some(tag => tag.attributes.get('class')?.split(/\s+/).includes('consultation-footer-main')), hasConsultationPanel,
    'Only home and the destination index must use the full consultation footer.');
  const footerLinks = footerTags.filter(tag => tag.name === 'a');
  if (hasConsultationPanel) assert.ok(footerLinks.some(tag => tag.attributes.get('href') === '/contacto/'));
  if (hasConsultationPanel) {
    assert.ok(!footerLinks.some(tag => hasClass(tag, 'back-to-top')), 'The footer after Exóticos must not show a return arrow.');
  } else {
    assert.ok(footerLinks.some(tag => tag.attributes.get('href') === '#contenido'));
  }
  const { businessName, cuit, rnavNumber, dataFiscal } = agency.legal;
  const registration = footerTags.find(tag => tag.name === 'small');
  const registrationText = [businessName, cuit && `CUIT ${cuit}`, rnavNumber && `RNAV ${rnavNumber}`].filter(Boolean).join(' · ');
  assert.equal(registration ? elementText(html, registration) : '', registrationText);
  const fiscalImage = footerTags.find(tag => tag.name === 'img' && tag.attributes.get('alt') === 'Data Fiscal de ARCA');
  assert.equal(fiscalImage?.attributes.get('src'), dataFiscal?.logoPath);
  if (dataFiscal) {
    assert.ok(fiscalImage && footerLinks.some(tag => tag.attributes.get('href') === dataFiscal.href && tagsInside(html, tags, tag).includes(fiscalImage)),
      'The Data Fiscal image must link to its configured portal.');
  }
}

test('built pages enforce the static-site privacy policy', async context => {
  let files: string[];
  try {
    files = await listFiles(outputDirectory);
  } catch (error) {
    throw new Error('Build the site with npm run build before running the security checks.', { cause: error });
  }
  const pages = files.filter(path => path.endsWith('.html'));
  const builtFiles = new Set(files);
  assert.ok(pages.length >= 5, 'The home, contact and destination pages must be generated.');
  for (const href of legalPages) {
    assert.ok(pages.includes(join(outputDirectory, href.slice(1), 'index.html')), `${href} must be built as a static page.`);
  }
  assert.ok(!files.some(path => path.endsWith('.map')), 'Source maps must not be published.');
  for (const path of files.filter(path => /\.(?:html|m?js|css|json|txt|xml)$/i.test(path))) {
    const content = await readFile(path, 'utf8');
    assert.doesNotMatch(content, /sourceMappingURL|figma\.com\/(?:design|file)\//i, `Private design references and source maps must not enter ${relative(outputDirectory, path)}.`);
    assert.doesNotMatch(content, /[a-z]:[\\/](?:Users|Dev|Mate)[\\/]/i, `Local machine paths must not enter ${relative(outputDirectory, path)}.`);
  }

  for (const path of pages) {
    await context.test(relative(outputDirectory, path), async () => {
      const html = await readFile(path, 'utf8');
      const tags = tagsFrom(html);
      const isHomePage = path === join(outputDirectory, 'index.html');
      if (path !== join(outputDirectory, 'agencia', 'index.html')) {
        checkFooter(html, tags, isHomePage || path === join(outputDirectory, 'destinos', 'index.html'));
        const header = tags.find(tag => tag.name === 'header' && hasClass(tag, 'site-header'));
        assert.ok(header);
        const slug = tags.find(tag => tag.attributes.has('data-destination-page'))?.attributes.get('data-destination-slug');
        const contactLinks = tagsInside(html, tags, header).filter(tag => tag.name === 'a' && tag.attributes.has('data-header-contact'));
        assert.deepEqual(contactLinks.map(tag => tag.attributes.get('href')), Array(4).fill(slug ? `/contacto/?destino=${slug}` : '/contacto/'),
          'Both header and menu must expose Contacto and Consultar for the current page.');
      }
      const videos = tags.filter(tag => tag.name === 'video');
      if (isHomePage) {
        assert.equal(videos.length, 1, 'The home hero uses a single video.');
        const attributes = videos[0]!.attributes;
        assert.equal(attributes.get('data-src'), '/media/clouds.mp4');
        assert.ok(files.includes(join(outputDirectory, 'media', 'clouds.mp4')));
        assert.ok(!attributes.has('src') && !attributes.has('autoplay'), 'Check the motion preference before loading the video.');
        assert.ok(!attributes.has('controls'), 'The decorative video must not expose native playback controls.');
        for (const attribute of ['loop', 'muted', 'playsinline']) assert.ok(attributes.has(attribute));
        for (const asset of ['clouds.webp', 'window-wing.webp', 'window-frame.webp']) {
          assert.ok(files.includes(join(outputDirectory, 'media', asset)));
          assert.ok(tags.some(tag => tag.name === 'img' && tag.attributes.get('src') === `/media/${asset}`));
        }
        assert.ok(!tags.some(tag => tag.attributes.get('class')?.split(/\s+/).includes('window-motion')), 'The hero must not expose a motion toggle.');
        assert.ok(!tags.some(tag => tag.attributes.has('data-phase-picker')), 'Manual phase previews are development-only.');
      } else {
        assert.equal(videos.length, 0, 'Internal pages use a still for the window backdrop.');
      }
      const policies = tags.filter(tag => tag.name === 'meta' && tag.attributes.get('http-equiv')?.toLowerCase() === 'content-security-policy');
      assert.equal(policies.length, 1, 'Each page must have one CSP meta element.');
      const policy = policies[0]!;
      const directives = directivesFrom(policy.attributes.get('content') ?? '');
      for (const name of ['default-src', 'base-uri', 'form-action', 'connect-src', 'object-src', 'frame-src', 'script-src-attr', 'style-src-attr']) {
        assert.deepEqual(directives.get(name), ["'none'"], `${name} must deny unused capabilities.`);
      }
      for (const name of ['img-src', 'font-src', 'media-src']) {
        assert.deepEqual(directives.get(name), ["'self'"], `${name} must allow only local resources.`);
      }
      for (const name of ['script-src', 'style-src']) {
        assert.ok((directives.get(`${name}-elem`) ?? directives.get(name))?.length, `${name} must have an explicit effective element policy.`);
        for (const directive of [name, `${name}-elem`]) {
          for (const value of directives.get(directive) ?? []) {
            assert.ok(value === "'self'" || /^'sha256-[A-Za-z\d+/]+={0,2}'$/.test(value), `${directive} permits an unexpected source: ${value}`);
          }
        }
      }

      const resources = tags.filter(tag => tag.name === 'script' || tag.name === 'style' || (tag.name === 'link' && tag.attributes.get('rel')?.split(/\s+/).includes('stylesheet')));
      for (const resource of resources) {
        assert.ok(policy.index < resource.index, 'CSP must precede executable scripts and styles.');
        if (resource.content !== undefined && !resource.attributes.has('src') && resource.content.trim()) {
          const hash = `'sha256-${createHash('sha256').update(resource.content).digest('base64')}'`;
          const name = resource.name === 'script' ? 'script-src' : 'style-src';
          const allowed = directives.get(`${name}-elem`) ?? directives.get(name) ?? [];
          assert.ok(allowed.includes(hash), `The emitted inline ${resource.name} must match an allowed CSP hash.`);
        }
      }

      const referrers = tags.filter(tag => tag.name === 'meta' && tag.attributes.get('name')?.toLowerCase() === 'referrer');
      assert.equal(referrers.length, 1, 'Referrer policy must be explicit.');
      assert.equal(referrers[0]!.attributes.get('content'), 'no-referrer');
      for (const tag of tags) {
        assert.ok(![...tag.attributes.keys()].some(name => /^on[a-z]+$/.test(name)), 'Inline event handlers must not be emitted.');
        for (const name of ['src', 'poster', ...(tag.name === 'video' ? ['data-src'] : []), ...(tag.name === 'link' ? ['href'] : [])]) {
          const value = tag.attributes.get(name);
          if (value !== undefined) checkResource(value, builtFiles, `${tag.name}[${name}]`);
        }
        const srcset = tag.attributes.get('srcset');
        if (srcset) {
          for (const candidate of srcset.split(',')) {
            const url = candidate.trim().split(/\s+/, 1)[0]!;
            checkResource(url, builtFiles, 'Responsive image');
          }
        }
      }
    });
  }

  await context.test('legal pages show approved details and documents or their pending notice', async () => {
    const agencyHtml = await readFile(join(outputDirectory, 'legal', 'datos-de-la-agencia', 'index.html'), 'utf8');
    const agencyTags = tagsFrom(agencyHtml);
    const { businessName, cuit, address, openingHours, rnavNumber, consumerService } = agency.legal;
    const { email, phones, whatsapp, instagram } = agency.contact;
    const expectedDetails = [
      { label: 'Razón social', value: businessName },
      { label: 'CUIT', value: cuit },
      { label: 'Domicilio', value: address },
      { label: 'Registro Nacional de Agencias de Viajes', value: rnavNumber },
      { label: 'Horarios de atención', value: openingHours },
      { label: 'Correo electrónico', value: email, href: email && `mailto:${email}` },
      ...phones.map(phone => ({ label: 'Teléfono', value: phone, href: `tel:${phone}` })),
      { label: 'WhatsApp', value: whatsapp && 'Consultar por WhatsApp', href: whatsapp },
      { label: 'Instagram', value: instagram && 'Ver perfil', href: instagram },
      { label: 'Área responsable de atención al consumidor', value: consumerService?.area },
      ...(consumerService?.channels.map(channel => ({ label: 'Consultas y reclamos', value: channel.label, href: channel.href })) ?? []),
      { label: 'Horarios de consultas y reclamos', value: consumerService?.hours },
    ].filter(detail => detail.value).sort((a, b) => a.label.localeCompare(b.label));
    const fields = agencyTags.filter(tag => tag.name === 'dt' || tag.name === 'dd');
    assert.equal(fields.length, expectedDetails.length * 2, 'Render only the configured details.');
    assert.equal(agencyTags.some(tag => hasClass(tag, 'notice')), expectedDetails.length === 0);
    const renderedDetails = expectedDetails.map((_, index) => {
      const term = fields[index * 2]!;
      const value = fields[index * 2 + 1]!;
      assert.equal(term.name, 'dt');
      assert.equal(value.name, 'dd');
      const link = tagsInside(agencyHtml, agencyTags, value).find(tag => tag.name === 'a');
      return { label: elementText(agencyHtml, term), value: elementText(agencyHtml, value), href: link?.attributes.get('href') };
    }).sort((a, b) => a.label.localeCompare(b.label));
    for (const [index, detail] of expectedDetails.entries()) {
      const rendered = renderedDetails[index]!;
      assert.equal(rendered.label, detail.label);
      assert.ok(rendered.value === detail.value?.replace(/\s+/g, ' ').trim(), `Expected the configured ${detail.label}.`);
      assert.ok(rendered.href === (detail.href || undefined), `Invalid link for ${detail.label}.`);
    }

    for (const [slug, sections] of Object.entries(legalDocuments)) {
      const html = await readFile(join(outputDirectory, 'legal', slug, 'index.html'), 'utf8');
      const tags = tagsFrom(html);
      const currentLink = tags.filter(tag => tag.name === 'a' && tag.attributes.get('aria-current') === 'page');
      assert.deepEqual(currentLink.map(tag => tag.attributes.get('href')), [`/legal/${slug}/`]);
      const pending = tags.some(tag => hasClass(tag, 'notice'));
      assert.equal(pending, sections.length === 0, slug);
      if (sections.length) {
        const article = tags.find(tag => hasClass(tag, 'legal-page'));
        assert.ok(article);
        const documentText = tagsInside(html, tags, article).filter(tag => tag.name === 'h2' || tag.name === 'p');
        assert.deepEqual(documentText.map(tag => [tag.name, elementText(html, tag)]), sections.flatMap(section => [
          ['h2', section.heading.replace(/\s+/g, ' ').trim()],
          ...section.paragraphs.map(paragraph => ['p', paragraph.replace(/\s+/g, ' ').trim()]),
        ]));
      }
      if (slug === 'privacidad') {
        assert.ok(tags.some(tag => tag.attributes.get('href') === 'https://www.argentina.gob.ar/aaip/datospersonales'));
      }
    }
  });

  await context.test('contact preserves destination context without collecting or submitting data', async () => {
    const html = await readFile(join(outputDirectory, 'contacto', 'index.html'), 'utf8');
    const tags = tagsFrom(html);
    assert.ok(!tags.some(tag => ['form', 'input', 'textarea'].includes(tag.name)), 'Contact must not collect personal data or provide native submission.');
    assert.ok(!tags.some(tag => tag.attributes.get('type') === 'submit' || tag.attributes.has('formaction')), 'Submit controls must not be emitted.');
    const { email, whatsapp, phones, instagram } = agency.contact;
    const panel = tags.find(tag => hasClass(tag, 'contact-content'));
    assert.ok(panel);
    const links = tagsInside(html, tags, panel).filter(tag => tag.name === 'a');
    const emailLink = links.find(tag => tag.attributes.has('data-inquiry-email'));
    const whatsappLink = links.find(tag => tag.attributes.has('data-inquiry-whatsapp'));
    assert.equal(Boolean(emailLink), Boolean(email));
    assert.equal(Boolean(whatsappLink), Boolean(whatsapp));
    if (email) assert.ok(emailLink?.attributes.get('href')?.startsWith(`mailto:${email}?`), 'Expected the configured email link.');
    if (whatsapp) assert.ok(whatsappLink?.attributes.get('href') === whatsapp, 'Expected the configured WhatsApp link.');
    const phoneLinks = links.map(tag => tag.attributes.get('href')).filter(href => href?.startsWith('tel:'));
    assert.ok(phoneLinks.length === phones.length && phones.every((phone, index) => phoneLinks[index] === `tel:${phone}`),
      'Expected one link per configured phone.');
    if (instagram) assert.ok(links.some(tag => tag.attributes.get('href') === instagram), 'Expected the configured Instagram link.');
    assert.ok(tags.some(tag => tag.name === 'a' && tag.attributes.get('id') === 'back-destination' && tag.attributes.get('href') === '/destinos/'),
      'Contact must have a native return to the destination index.');
    if (!email && !whatsapp && !phones.length && !instagram) {
      assert.ok(tags.some(tag => tag.attributes.get('id') === 'contact-status'), 'The unconfirmed channel must stay explicitly pending.');
      assert.ok(tags.some(tag => tag.name === 'button' && tag.attributes.has('disabled') && tag.attributes.get('aria-describedby') === 'contact-status'));
    } else {
      assert.ok(!tags.some(tag => tag.attributes.get('id') === 'contact-status'));
    }
    assert.ok(tags.find(tag => tag.attributes.get('id') === 'selected-destination')?.attributes.has('hidden'), 'Unknown destination queries must start without a selected destination.');
    const catalogue = JSON.parse(panel.attributes.get('data-destinations') ?? '[]') as { slug: string; name: string }[];
    const categories = JSON.parse(panel.attributes.get('data-categories') ?? '[]') as { slug: string; name: string }[];
    assert.equal(resolveContactContext('?destino=unknown&origen=inicio', catalogue, categories), null);
    assert.deepEqual(resolveContactContext('?destino=japon&categoria=europa&origen=unknown', catalogue, categories),
      resolveContactContext('?destino=japon&origen=destinos', catalogue, categories));
    assert.equal(catalogue.length, 16, 'Every editorial destination must be available to the contact flow.');
    assert.equal(new Set(catalogue.map(item => item.slug)).size, catalogue.length);
    const destinationHtmlPaths = pages.filter(path => path.startsWith(join(outputDirectory, 'destinos') + sep)
      && path !== join(outputDirectory, 'destinos', 'index.html'));
    assert.deepEqual(destinationHtmlPaths, catalogue.map(destination => join(outputDirectory, 'destinos', destination.slug, 'index.html')).sort(),
      'Every built destination page must appear in the contact flow.');
    const expectedCategories = ['argentina', 'brasil', 'eeuu', 'caribe', 'resto-america', 'europa', 'exoticos'];
    assert.deepEqual(categories.map(category => category.slug), expectedCategories);
    const catalogueBySlug = new Map(catalogue.map(destination => [destination.slug, destination]));
    const regionsByDestination = new Map<string, string>();
    const briefDestinations = new Set(['patagonia', 'iguazu', 'rio-de-janeiro', 'florianopolis', 'nueva-york', 'miami', 'punta-cana', 'cancun']);
    let commonCoverLayout: string[] | undefined;
    for (const { slug, name } of catalogue) {
      assert.match(slug, /^[a-z]+(?:-[a-z]+)*$/);
      assert.ok(name.length > 0);
      const destinationHtml = await readFile(join(outputDirectory, 'destinos', slug, 'index.html'), 'utf8');
      const destinationTags = tagsFrom(destinationHtml);
      const destinationPage = destinationTags.find(tag => tag.attributes.has('data-destination-page'));
      assert.equal(destinationPage?.attributes.get('data-destination-slug'), slug);
      const region = destinationPage?.attributes.get('data-destination-region');
      assert.ok(region && expectedCategories.includes(region));
      regionsByDestination.set(slug, region);
      const title = destinationTags.find(tag => tag.name === 'h1' && tag.attributes.get('id') === 'destination-name');
      assert.ok(title && elementText(destinationHtml, title) === name, `${slug} must match its name in Contact.`);

      const brief = briefDestinations.has(slug);
      const inquiryLinks = destinationTags.filter(tag => tag.name === 'a' && tag.attributes.has('data-destination-contact'));
      const returnLinks = destinationTags.filter(tag => tag.name === 'a' && tag.attributes.has('data-destination-return'));
      assert.deepEqual(inquiryLinks.map(tag => tag.attributes.get('href')), [`/contacto/?destino=${slug}`],
        `${slug} must preserve the destination on every inquiry button.`);
      assert.deepEqual(returnLinks.map(tag => tag.attributes.get('href')), [`/destinos/?seleccion=${slug}#region-${region}`],
        `${slug} must return to its selected card on every return link.`);
      assert.ok(destinationPage);
      const cover = tagsInside(destinationHtml, destinationTags, destinationPage);
      const summary = cover.find(tag => hasClass(tag, 'destination-summary'));
      assert.ok(summary);
      const summaryTags = tagsInside(destinationHtml, cover, summary);
      const routes = destinationTags.filter(tag => tag.attributes.get('id') === 'recorrido');
      assert.equal(routes.length, brief ? 0 : 1, `${slug} must only show an itinerary when there is one.`);
      const route = routes[0];
      if (route) {
        assert.equal(route.name, 'ol');
        assert.ok(summaryTags.includes(route), `${slug} must show the route inside its summary.`);
        const stops = tagsInside(destinationHtml, cover, route).filter(tag => tag.name === 'li');
        assert.ok(stops.length >= 2 && stops.length <= 3, `${slug} must show its two or three stops.`);
      }
      const optionalTags = new Set(route ? [route, ...tagsInside(destinationHtml, cover, route)] : []);
      const layout = [destinationPage, ...cover].filter(tag => !optionalTags.has(tag))
        .map(tag => [tag.name, tag.attributes.get('class')].join(' ').trim());
      commonCoverLayout ??= layout;
      assert.deepEqual(layout, commonCoverLayout, `${slug} must use the same cover elements and classes regardless of itinerary.`);
      checkDestinationImage(cover.find(tag => hasClass(tag, 'destination-cover-image')));
      assert.ok(cover.includes(inquiryLinks[0]!) && cover.includes(returnLinks[0]!), `${slug} must include inquiry and return links in its cover.`);
      assert.equal(destinationTags.some(tag => tag.attributes.get('id') === 'recorrido'), !brief, 'Only itinerary examples must present a list of trip stops.');
      const subtitle = cover.find(tag => tag.name === 'p');
      const regionName = categories.find(item => item.slug === region)?.name;
      assert.ok(subtitle && elementText(destinationHtml, subtitle) === regionName, `${slug} must show its region under the title.`);
      const disclaimer = cover.find(tag => tag.name === 'small');
      assert.ok(disclaimer && elementText(destinationHtml, disclaimer) === 'Propuesta ilustrativa',
        `${slug} must identify its content as illustrative.`);
      assert.ok(!destinationHtml.includes('Destino de ejemplo'), 'Keep internal placeholder labels out of the published cover.');
      assert.ok(!destinationTags.some(tag => hasClass(tag, 'destination-consult')), 'The itinerary must not add a separate consultation screen.');
    }
    for (const page of ['index.html', 'destinos/index.html']) {
      const explorerHtml = await readFile(join(outputDirectory, page), 'utf8');
      const explorer = tagsFrom(explorerHtml);
      const origin = page === 'index.html' ? 'inicio' : 'destinos';
      const regions = explorer.filter(tag => tag.name === 'article' && tag.attributes.has('data-region'));
      assert.deepEqual(regions.map(tag => tag.attributes.get('data-region')), expectedCategories);
      for (const [index, region] of regions.entries()) {
        const { slug, name } = categories[index]!;
        assert.equal(region.attributes.get('id'), `region-${slug}`);
        const regionTags = tagsInside(explorerHtml, explorer, region);
        const title = regionTags.find(tag => tag.attributes.get('id') === region.attributes.get('aria-labelledby'));
        assert.ok(title && elementText(explorerHtml, title) === name, `${page}: ${slug} must match its name in Contact.`);
        const guides = regionTags.filter(tag => tag.name === 'a' && tag.attributes.has('data-region-choice'));
        assert.deepEqual(guides.map(tag => tag.attributes.get('href')), expectedCategories.filter(category => category !== slug).map(category => `#region-${category}`),
          `${page}: ${slug} must link to all other categories without repeating the active one.`);
        assert.ok(!regionTags.some(tag => hasClass(tag, 'region-description')), 'A category must not include a subtitle.');
        const arrows = regionTags.filter(tag => tag.name === 'a' && tag.attributes.has('data-frame-link') && !tag.attributes.has('data-region-choice'));
        const adjacent = [categories[index - 1], categories[index + 1]].filter(Boolean);
        const arrowTargets = adjacent.map(item => `#region-${item!.slug}`);
        if (index === regions.length - 1) {
          arrowTargets.push('#contacto');
          assert.ok(explorer.some(tag => tag.name === 'footer' && tag.attributes.get('id') === 'contacto'), 'Exóticos must point to the footer.');
          assert.equal(arrows.at(-1)?.attributes.get('aria-label'), 'Ir a contacto e información legal');
        }
        assert.deepEqual(arrows.map(tag => tag.attributes.get('href')), arrowTargets,
          `${page}: ${slug} must link to its adjacent sections in order.`);
        adjacent.forEach((item, i) => assert.ok(arrows[i]?.attributes.get('aria-label')?.includes(item!.name)));
        assert.ok(!regionTags.some(tag => tag.name === 'a' && tag.attributes.get('href')?.startsWith('/contacto/')),
          `${page}: ${slug} should lead to destination pages without a separate inquiry button.`);
        const categoryQuery = `?categoria=${slug}&origen=${origin}`;
        assert.deepEqual(resolveContactContext(categoryQuery, catalogue, categories), {
          name, label: 'Categoría', contactHref: `/contacto/${categoryQuery}`,
          backHref: `${origin === 'inicio' ? '/' : '/destinos/'}#region-${slug}`,
        });
        const cards = regionTags.filter(tag => tag.name === 'li' && hasClass(tag, 'destination-card-item'));
        assert.ok(cards.length > 0, `${page}: ${slug} must include at least one destination.`);
        const expectedCards = [...regionsByDestination].filter(([, regionSlug]) => regionSlug === slug).map(([destination]) => destination);
        assert.deepEqual(cards.map(tag => tag.attributes.get('data-destination-slug')).sort(), expectedCards.sort(),
          `${page}: all expected cards must appear once inside ${slug}.`);
        for (const card of cards) {
          const destination = card.attributes.get('data-destination-slug')!;
          assert.equal(card.attributes.get('data-destination-name'), catalogueBySlug.get(destination)?.name);
          const query = `?destino=${destination}&origen=${origin}`;
          assert.deepEqual(resolveContactContext(query, catalogue, categories), {
            name: catalogueBySlug.get(destination)?.name, label: 'Destino',
            contactHref: `/contacto/${query}`, backHref: `/destinos/${destination}/?origen=${origin}`,
          });
          const cardTags = tagsInside(explorerHtml, regionTags, card);
          checkDestinationImage(cardTags.find(tag => tag.name === 'img'));
          checkDestinationImage(regionTags.find(tag => tag.attributes.get('data-destination-background') === destination));
          const cardTitle = cardTags.find(tag => tag.name === 'h3');
          assert.ok(cardTitle && elementText(explorerHtml, cardTitle) === catalogueBySlug.get(destination)?.name);
          const cardLink = cardTags.find(tag => tag.name === 'a' && hasClass(tag, 'destination-card'));
          assert.equal(cardLink?.attributes.get('href'), `/destinos/${destination}/?origen=${origin}`,
            `${page}: the ${destination} card must link to its own page and keep the origin.`);
        }
      }
    }
  });
});
