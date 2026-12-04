/**
 * Central editable configuration.
 * Every commercial link or pending text lives here. Links set to `null`
 * render as disabled/"pendiente" states instead of fake URLs.
 */
export const site = {
  name: 'SublimRebirth',
  version: 'v0.9.1',
  tagline: 'Automatiza lo repetitivo. Domina lo creativo.',
  description:
    'Plugin para Adobe Illustrator que automatiza la generación y distribución de piezas textiles de sublimación: uniformes personalizados y mesas de trabajo listas para producción.',
  url: 'https://sublimrebirth.example', // TODO: production domain

  links: {
    /** TODO: purchase / download URL. While null, CTAs point to #contacto-pendiente state. */
    getPlugin: null as string | null,
    /** Optional contact (email, WhatsApp, form). null = hidden. */
    contact: null as string | null,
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
