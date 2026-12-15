# SublimRebirth — Landing page

Landing de SublimRebirth, plugin de automatización de sublimación textil para Adobe Illustrator (CorelDRAW: próximamente).
Especificación de origen: [`sdd.md`](./sdd.md).

## Desarrollo (Docker)

Todo corre en contenedor; no hace falta Node en el host.

```bash
docker compose up -d --build                # dev server → http://localhost:4321
docker compose run --rm app npm run check    # astro check en contenedor aparte
docker compose run --rm app npm run build    # check + build (no comparte la caché de Vite del dev server)
```

## Contenido editable

Todo texto/enlace comercial pendiente está en **`src/config/site.ts`**:

- `contact` — correo (`contacto@sublimrebirth.com`) y WhatsApp (`+593 98 170 0234`) que se muestran en el footer, más el mensaje que llega prellenado por WhatsApp.
- `links.getPlugin` — destino del botón «Obtener el plugin». Hoy es el ancla interna `#precios` (acepta también una URL externa). Si se pone en `null`, el botón vuelve al estado deshabilitado «Enlace de adquisición disponible próximamente».
- `pricing` — planes y precios (sección «Planes y precios», `#precios`). **Los precios actuales son propuestas pendientes de confirmar.** Cada plan tiene `price` (`{ monthly, yearly }` en USD; `null` = «A medida»), `features`, `badge`/`featured` y `checkoutUrl: { monthly, yearly }`. Mientras `checkoutUrl` sea `null`, el botón del plan abre WhatsApp con el mensaje «Hola, quiero el plan X (anual) de SublimRebirth.»; al poner una URL de la pasarela de pago en un periodo, ese botón la usa en su lugar. El selector Mensual/Anual es una mejora progresiva: sin JS se ve el precio mensual con el anual anotado debajo.
- El enlace `mailto:` del footer se deriva de `contact.email` (y el de soporte de `contact.supportEmail`): edita esos campos; `links.contact` no controla el footer.
- `benchmark` — resultado real de la prueba (30 s · 10 uniformes · 40 piezas · 9 mesas, modo «Ahorro de material»).
- `url` / `site` en `astro.config.mjs` — dominio de producción `https://sublimrebirth.com` (mantener ambos iguales).

## Estructura

```
src/
  config/site.ts          textos y enlaces centralizados
  layouts/Base.astro      <head>, SEO, Open Graph, JSON-LD, grano
  components/             una sección por componente
    Navbar · Hero · Performance · Showcase · Modes · Pricing
    Workflow · Compatibility · Finale · Footer · Lightbox
    Cta · SectionHead · CompatInline (piezas reutilizables)
  scripts/motion.ts       GSAP + ScrollTrigger
  styles/global.css       tokens (Tailwind v4 @theme) y componentes base
  assets/                 copias de las imágenes para optimización
```

Las imágenes originales (`imagen2.png`, `imagen3.png`, `referencia1.png`, `referencia2.png`) se conservan intactas en la raíz.

## Decisiones técnicas

- **Stack:** Astro 5 + TypeScript estricto + Tailwind CSS v4 (`@tailwindcss/vite`). Salida 100 % estática; solo se envía JS para animaciones, selector de modos y lightbox.
- **Override de Vite:** `package.json` fija `vite@^6` porque `@tailwindcss/vite` arrastraba Vite 7 y Astro 5 usa Vite 6 (rompía `astro check`).
- **Imágenes:** `astro:assets` genera AVIF/WebP con `srcset`. El hero (`imagen2`, PNG con transparencia) carga `eager` + `fetchpriority="high"`; el resto `lazy`. Las capturas reales no se recortan ni deforman; el lightbox (`<dialog>` nativo) muestra la versión de 1600 px.
- **Hero en tres capas:** «MASTER THE» sólido detrás → valquiria (máscara CSS que funde su base) → «PATTERN» con `-webkit-text-stroke` delante. Cada capa tiene parallax propio y la figura un flotado sutil.
- **Modos de distribución:** tabs ARIA (flechas, Home/End) con esquemas SVG generados desde datos en el frontmatter. Están rotulados como *ilustración conceptual*; no representan el algoritmo real. Los rellenos de trama (liso, rayado, punteado) identifican jugadores sin salir de la paleta monocroma.
- **Contenido verificado contra las capturas:** pestañas Plantilla/Pedidos, piezas Frente/Espalda/Mangas/Tira opcional, jugadores con Nombre/Dorsal/Talla/Cant., carga CSV, Ancho útil/Largo por tramo/Margen/Separación/Distribución. No se mencionan IA, fechas, testimonios ni métricas adicionales.
- **Marcas:** identificadores tipográficos discretos («Ai», «CDR») en lugar de logotipos oficiales, con aviso de no afiliación.
- **Animación:** GSAP + ScrollTrigger sin scroll hijacking (revelados one-shot y parallax con `scrub` ligero). Con `prefers-reduced-motion` no se carga ninguna animación y el contenido es visible sin JS (la clase `js-motion` solo se añade si hay movimiento).
- **Accesibilidad:** HTML semántico, skip link, `aria-labelledby` por sección, `alt` descriptivos, focus visible en naranja, contraste AA del texto secundario (#999 sobre #141517).
- **Fondo estelar lateral:** `Starfield.astro` genera en build (PRNG con semilla, sin JS en runtime) tres capas SVG de estrellas fijas; solo se ven en los márgenes cuando la ventana supera 1440 px, donde el contenido queda enmarcado en una columna con bordes y marcas de esquina. El parpadeo se desactiva con `prefers-reduced-motion`.
- **Tipografías:** Anton (titulares), Space Grotesk (texto), IBM Plex Mono (etiquetas), vía Google Fonts con `display=swap`.

## Validación realizada

- `astro check`: 0 errores, 0 warnings.
- `astro build`: OK.
- Revisión visual en escritorio (1440×900) y móvil (390×844): sin overflow horizontal, todos los revelados se completan, tabs operables con teclado, lightbox abre/cierra con Escape.

## Pendiente

- Self-hosting de fuentes si se quiere eliminar la dependencia de Google Fonts.
