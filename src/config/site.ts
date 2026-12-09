/**
 * Central editable configuration.
 * Every commercial link or pending text lives here. Links set to `null`
 * render as disabled/"pendiente" states instead of fake URLs.
 */
/** Public contact channels. Shown in the footer; WhatsApp is also the purchase channel (payment is verified manually). */
const contact = {
  email: 'contacto@sublimrebirth.com',
  whatsappDisplay: '+593 98 170 0234',
  /** International number, digits only, for wa.me links. */
  whatsappNumber: '593981700234',
  whatsappMessage: 'Hola, quiero información sobre el plugin SublimRebirth.',
} as const;

export const whatsappUrl = `https://wa.me/${contact.whatsappNumber}?text=${encodeURIComponent(contact.whatsappMessage)}`;
/** Builds a WhatsApp link with an arbitrary prefilled message. */
export const whatsappLink = (message: string) =>
  `https://wa.me/${contact.whatsappNumber}?text=${encodeURIComponent(message)}`;
export const mailtoUrl = `mailto:${contact.email}`;

export const site = {
  name: 'SublimRebirth',
  version: 'v0.9.1',
  tagline: 'Automatiza lo repetitivo. Domina lo creativo.',
  description:
    'Plugin para Adobe Illustrator que automatiza la generación y distribución de piezas textiles de sublimación: uniformes personalizados y mesas de trabajo listas para producción.',
  url: 'https://sublimrebirth.com',

  contact,

  links: {
    /** Main "Obtener el plugin" CTA. Internal anchor to the pricing section (accepts an external URL too). null = disabled state. */
    getPlugin: '#precios' as string | null,
    /** Footer contact link. null = hidden. */
    contact: mailtoUrl as string | null,
  },

  ctaLabel: 'Obtener el plugin',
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
    lastUpdated: '2026-12-08',
  },
} as const;

if ([site.legal.ownerName, site.legal.ruc].some((v: string) => v === 'PENDIENTE')) {
  console.warn('[legal] ownerName/ruc siguen en PENDIENTE en src/config/site.ts: complétalos antes de publicar.');
}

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
      checkoutUrl: { monthly: null, yearly: null },
      ctaLabel: 'Elegir Individual',
      features: [
        'Generación automática de uniformes desde la lista del pedido (nombres y números)',
        'Distribución de piezas en mesas de trabajo',
        'Modo ahorro de material',
        'Modelos y plantillas propias reutilizables',
        'Sin límites diarios de generación',
        'Actualizaciones incluidas',
        'Funciona sin internet hasta 7 días',
        'Soporte por WhatsApp y correo',
      ],
    },
    {
      id: 'taller',
      name: 'Taller',
      seats: '3 computadoras',
      featured: true,
      badge: 'Más elegido',
      price: { monthly: 17.99, yearly: 179.9 },
      checkoutUrl: { monthly: null, yearly: null },
      ctaLabel: 'Elegir Taller',
      featuresIntro: 'Todo lo de Individual, y además:',
      features: [
        '3 computadoras con una sola licencia',
        'Cambio de computadora desde soporte, sin costo',
        'Soporte prioritario (respuesta en menos de 24 h hábiles)',
        'Sesión de configuración inicial por videollamada (1 h)',
      ],
    },
    {
      id: 'fabrica',
      name: 'Fábrica',
      seats: '4 o más computadoras',
      price: null,
      checkoutUrl: { monthly: null, yearly: null },
      ctaLabel: 'Cotizar',
      featuresIntro: 'Todo lo de Taller, y además:',
      features: [
        'Computadoras según tu producción',
        'Configuración de tus modelos y tallas por nuestro equipo',
        'Capacitación para tu equipo',
        'Factura y condiciones comerciales a medida',
        'Acceso anticipado a nuevas funciones (CorelDRAW en desarrollo)',
      ],
    },
  ] satisfies Plan[],
  comparisonNote: 'Sin límites diarios en ningún plan: pagas por computadora, no por créditos, programas ni diseños.',
  /** Free trial offer. Fulfilled manually for now (owner issues a 7-day license from the admin panel). */
  trial: {
    label: 'Prueba gratis 7 días',
    text: 'Prueba todas las funciones en tu computadora durante 7 días, sin tarjeta y sin compromiso.',
    cta: 'Pedir mi prueba gratis',
    message: 'Hola, quiero la prueba gratis de 7 días de SublimRebirth.',
  },
  payments: {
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
