/**
 * Central editable configuration.
 * Every commercial link or pending text lives here. Links set to `null`
 * render as disabled/"pendiente" states instead of fake URLs.
 */
/** Public contact channels. Shown in the footer; WhatsApp is also the purchase channel (payment is verified manually). */
const contact = {
  /** General enquiries, legal/privacy requests and refunds. */
  email: 'contacto@sublimrebirth.com',
  /** Technical problems: installation, activation, plugin errors. */
  supportEmail: 'soporte@sublimrebirth.com',
  /** Sales outreach (reserved for the planned prospect e-mail automation; not shown on the site yet). */
  salesEmail: 'ventas@sublimrebirth.com',
  whatsappDisplay: '+593 96 931 5320',
  /** International number, digits only, for wa.me links. */
  whatsappNumber: '593969315320',
  whatsappMessage: 'Hola, quiero información sobre el plugin SublimRebirth.',
} as const;

export const socialLinks = [
  { name: 'Instagram', icon: '/img/social/instagram.svg', url: 'https://www.instagram.com/sublimrebirth/' },
  { name: 'Facebook', icon: '/img/social/facebook.svg', url: 'https://www.facebook.com/profile.php?id=61597779789406' },
  { name: 'TikTok', icon: '/img/social/tiktok.svg', url: 'https://www.tiktok.com/@sublimrebirth' },
] as const;

export const whatsappUrl = `https://wa.me/${contact.whatsappNumber}?text=${encodeURIComponent(contact.whatsappMessage)}`;
/** Builds a WhatsApp link with an arbitrary prefilled message. */
export const whatsappLink = (message: string) =>
  `https://wa.me/${contact.whatsappNumber}?text=${encodeURIComponent(message)}`;
export const mailtoUrl = `mailto:${contact.email}`;
export const supportMailtoUrl = `mailto:${contact.supportEmail}`;

export const site = {
  name: 'SublimRebirth',
  version: 'v0.9.4',
  tagline: 'Tú diseñas una. Salen todas.',
  description:
    'Plugin para Adobe Illustrator que automatiza la generación y distribución de piezas textiles de sublimación: uniformes personalizados y mesas DTF a tamaño real.',
  url: 'https://sublimrebirth.com',

  /** Search/social metadata. The OG image (1200x630) lives in /public. */
  seo: {
    title: 'Plugin de sublimación para Illustrator | SublimRebirth',
    description:
      'Genera uniformes sublimados en Illustrator con nombres, números y tallas desde una lista CSV. Acomoda las piezas y prepara mesas DTF a tamaño real. Empieza gratis, sin tarjeta.',
    ogImage: '/og.jpg',
    ogImageAlt: 'SublimRebirth: plugin de Adobe Illustrator para generar uniformes sublimados',
  },

  /** Technical requirements, shown on the home page, /descargar and next to the paid plans. */
  requirements: {
    illustrator: 'Adobe Illustrator 2017–2026',
    windows: 'Windows 10 u 11',
    dotnet: '.NET Framework 4.8',
    unsupported: 'Aún no está disponible para macOS ni para CorelDRAW.',
  },

  contact,

  links: {
    /** Main "Obtener el plugin" CTA. Internal page with the free signup (accepts an external URL or anchor too). null = disabled state. */
    getPlugin: '/descargar/' as string | null,
    /** Footer contact link. null = hidden. */
    contact: mailtoUrl as string | null,
  },

  ctaLabel: 'Descargar gratis',
  ctaPendingNote: 'Enlace de adquisición disponible próximamente.',

  platforms: {
    illustrator: { name: 'Adobe Illustrator', status: 'Disponible' },
    coreldraw: { name: 'CorelDRAW', status: 'Próximamente' },
  },

  /** Real test result shown in the performance section. Do not edit without new evidence. */
  benchmark: {
    seconds: 30,
    uniforms: 10,
    pieces: 40,
    artboards: 9,
    mode: 'Ahorro de material',
  },

  /** Short trademark disclaimer shown in the Compatibility section. */
  disclaimer:
    'Adobe e Illustrator son marcas de Adobe Inc. CorelDRAW es marca de Corel Corporation. SublimRebirth es un desarrollo independiente sin afiliación oficial con dichas compañías.',
  /**
   * Legal identity of the seller, rendered in /terminos, /licencia, /privacidad and /reembolsos.
   * Replace every 'PENDIENTE' before going to production (a build-time warning reminds you).
   */
  legal: {
    ownerName: 'Jean Villamar',
    ruc: '0951656735001',
    city: 'Guayaquil, Ecuador',
    email: contact.email,
    whatsapp: contact.whatsappDisplay,
    lastUpdated: '2026-12-09',
  },
} as const;

if ([site.legal.ownerName, site.legal.ruc].some((v: string) => v === 'PENDIENTE')) {
  console.warn('[legal] ownerName/ruc siguen en PENDIENTE en src/config/site.ts: complétalos antes de publicar.');
}

/**
 * Payment gateway (Polar) and license server.
 * `mode: 'sandbox'` shows a "test mode" note near the pricing CTAs and uses the sandbox checkout links.
 * When going live: set mode to 'live' and replace the `checkoutLink` base with the production one
 * (https://api.polar.sh/v1/checkout-links/<id>/redirect), using the production link ids.
 */
export const payments = {
  mode: 'sandbox' as 'sandbox' | 'live',
  licenseApi: 'https://licencias.sublimrebirth.com',
  sandboxNote: 'Modo de prueba: los pagos aún no son reales.',
};
const polarBase = payments.mode === 'sandbox' ? 'https://sandbox-api.polar.sh' : 'https://api.polar.sh';
const checkoutLink = (id: string) => `${polarBase}/v1/checkout-links/${id}/redirect`;

export type BillingPeriod = 'monthly' | 'yearly';

export interface Plan {
  id: string;
  name: string;
  /** Short seat description shown under the name. */
  seats: string;
  /** Highlighted plan (badge + accent border). */
  featured?: boolean;
  badge?: string;
  /** USD per period; null = custom quote (no price shown). */
  price: { monthly: number; yearly: number } | null;
  /** Checkout URL per period for the future payment gateway. null = use WhatsApp with a prefilled message. */
  checkoutUrl: { monthly: string | null; yearly: string | null };
  ctaLabel: string;
  /** Intro line for the feature list. */
  featuresIntro?: string;
  features: string[];
  /** Announced but not built yet: always rendered with a "Próximamente" mark. Move to `features` once shipped. */
  soon?: string[];
  /** One line saying who the plan is for. */
  pitch: string;
}

/**
 * Plans and prices.
 * PROPOSED PRICES (USD) - pending owner confirmation. Change them here only.
 * Until a payment gateway exists, every plan CTA opens WhatsApp with a message
 * naming the plan and billing period. Set `checkoutUrl` to switch a plan/period to the gateway.
 */
export const pricing = {
  currency: 'USD',
  yearlyNote: '2 meses gratis',
  toggle: { monthly: 'Mensual', yearly: 'Anual' },
  plans: [
    {
      id: 'individual',
      name: 'Individual',
      seats: '1 computadora',
      price: { monthly: 9.99, yearly: 99.9 },
      checkoutUrl: { monthly: checkoutLink('polar_cl_eEmqpiIY6FH5mP8asbxWxT0a2YlL2G3p0lPFN1MYGFI'), yearly: checkoutLink('polar_cl_BkD4u97d6GJrgQDucytvsxuHv0eNAXQKWOfyu1YoYTE') },
      ctaLabel: 'Elegir Individual',
      pitch: 'Para quien diseña y produce solo.',
      featuresIntro: 'Lo del plan gratis, y además:',
      features: [
        'Generas las veces que quieras, sin límite diario',
        'Modo ahorro de material',
        'Tus propios moldes y tallas',
        'Trabajas hasta 7 días sin internet',
        'Ayuda por WhatsApp y correo',
      ],
      soon: ['Vectorizador: pasa un logo borroso a trazos limpios'],
    },
    {
      id: 'taller',
      name: 'Taller',
      seats: '3 computadoras',
      featured: true,
      badge: 'Recomendado',
      price: { monthly: 17.99, yearly: 179.9 },
      checkoutUrl: { monthly: checkoutLink('polar_cl_a2YrSc52OVy0bBhitMcoHe5Slemb4MriOaD8w4MiuPI'), yearly: checkoutLink('polar_cl_X0bdPR7vtvtussg0XTD3erNgX2P3pAIlrRpmU2hjj16') },
      ctaLabel: 'Elegir Taller',
      pitch: 'Para talleres que reciben pedidos todos los días.',
      featuresIntro: 'Lo de Individual, y además:',
      features: [
        '3 computadoras con una sola licencia',
        'Cambio de computadora desde soporte, sin costo',
        'Te respondemos primero, en menos de 24 h hábiles',
        'Lo dejamos configurado contigo en una videollamada de 1 h',
      ],
      soon: [
        'Extractor: de la foto de una camiseta a sus logos y estampados por separado',
        'Mockup 3D con enlace para que tu cliente apruebe antes de imprimir',
      ],
    },
    {
      id: 'fabrica',
      name: 'Fábrica',
      seats: '4 o más computadoras',
      price: null,
      checkoutUrl: { monthly: null, yearly: null },
      ctaLabel: 'Cotizar',
      pitch: 'Para producción grande, con varios diseñadores.',
      featuresIntro: 'Lo de Taller, y además:',
      features: [
        'Las computadoras que necesites',
        'Cargamos tus moldes y tallas por ti',
        'Capacitamos a tu equipo',
        'Factura y condiciones a tu medida',
      ],
      soon: ['Más cupo en las funciones con IA', 'Acceso anticipado a la versión para CorelDRAW'],
    },
  ] satisfies Plan[],
  comparisonNote: 'En los planes de pago no hay límite diario de generaciones, con hasta 30 uniformes por pedido: pagas por computadora, no por pedido. Las funciones con IA que vienen en camino tendrán un cupo al mes.',
  /** Side-by-side table. Columns: free, then `plans` in order. `true` = included, `null` = not included. */
  comparison: [
    { label: 'Computadoras', values: ['1', '1', '3', '4 o más'] },
    { label: 'Veces que puedes generar', values: ['2 al día', 'Sin límite', 'Sin límite', 'Sin límite'] },
    { label: 'Nombres, números y tallas desde tu lista', values: [true, true, true, true] },
    { label: 'Modo ahorro de material', values: [null, true, true, true] },
    { label: 'Tus propios moldes', values: [null, true, true, true] },
    { label: 'Trabajar sin internet', values: [null, '7 días', '7 días', '7 días'] },
    { label: 'Puesta en marcha', values: [null, null, 'Videollamada', 'La hacemos nosotros'] },
    { label: 'Vectorizador', soon: true, values: [null, true, true, true] },
    { label: 'Extractor de logos y estampados', soon: true, values: [null, null, true, true] },
    { label: 'Mockup 3D para tu cliente', soon: true, values: [null, null, true, true] },
  ] as { label: string; soon?: boolean; values: (string | true | null)[] }[],
  /** Free plan: downloadable at /descargar, license issued automatically by the license server. */
  free: {
    label: 'Gratis',
    headline: 'Genera 2 veces al día en 1 computadora, con cupo compartido entre uniformes y DTF',
    cta: 'Descargar gratis',
    href: '/descargar/',
    included: ['Nombres, números y tallas desde tu lista', 'Piezas acomodadas en mesas de trabajo', 'Mesas DTF y exportación PNG transparente', 'Moldes incluidos'],
    notIncluded: ['Modo ahorro de material', 'Moldes propios'],
    note: 'Sin tarjeta. Necesitas internet para generar.',
  },
  transferText: '¿Pagas desde Ecuador por transferencia?',
  transferLink: 'Escríbenos por WhatsApp.',
  transferMessage: 'Hola, quiero pagar por transferencia bancaria el plan de SublimRebirth.',
  paymentMethods: {
    methods: ['Tarjeta de crédito/débito internacional', 'Tarjeta en Ecuador con PayPhone', 'Transferencia bancaria (Ecuador)'],
    note: 'Pagos nacionales e internacionales. El plan anual también se paga con tarjeta. Activación de la licencia al confirmar el pago.',
  },
  helpLabel: '¿Tienes dudas? Escríbenos',
  helpMessage: 'Hola, tengo dudas sobre los planes de SublimRebirth.',
} as const;

/** CTA link for a plan/period: gateway URL when configured, otherwise WhatsApp with a prefilled message. */
export function planHref(plan: Plan, period: BillingPeriod): string {
  const checkout = plan.checkoutUrl[period];
  if (checkout) return checkout;
  if (!plan.price) return whatsappLink(`Hola, quiero cotizar el plan ${plan.name} de SublimRebirth.`);
  const label = period === 'yearly' ? 'anual' : 'mensual';
  return whatsappLink(`Hola, quiero el plan ${plan.name} (${label}) de SublimRebirth.`);
}

export type Site = typeof site;
