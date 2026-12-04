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
    /** Purchase URL. While null, CTAs point to the disabled "pendiente" state. Now: WhatsApp chat with a prefilled message. */
    getPlugin: whatsappUrl as string | null,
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

  legal:
    'Adobe e Illustrator son marcas de Adobe Inc. CorelDRAW es marca de Corel Corporation. SublimRebirth es un desarrollo independiente sin afiliación oficial con dichas compañías.',
} as const;

export type Site = typeof site;
