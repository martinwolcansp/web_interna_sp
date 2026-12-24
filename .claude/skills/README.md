# Skills de diseño — Web Interna SP

Skills que usa el agente (Claude) para el rediseño UX/UI de la intranet.
Plan completo: doc "Plan UX/UI Web Interna SP — Taste Skill".

## Origen (Taste Skill, licencia MIT, ver LICENSE-taste-skill.txt)

| Carpeta | Origen | Para qué |
| --- | --- | --- |
| `redesign-existing-projects/` | github.com/Leonxlnx/taste-skill, commit ce26fc25 (26/09/2026), `skills/redesign-skill` | Auditar y mejorar el sitio existente sin cambiar de stack |
| `full-output-enforcement/` | mismo commit, `skills/output-skill` | Archivos completos, sin `// ...` ni placeholders |
| `taste-style-workspace/` | commit bada7b7 (17/12/2026, v2.6), `skills/taste-skill/subskills/workspace` | Editores, paneles admin, configuraciones |
| `taste-style-operations/` | mismo commit v2.6, `subskills/operations` | Monitoreo, conciliación, informes |

Las copias están congeladas a propósito: Taste Skill cambia seguido (la v2.6 eliminó
`redesign-skill` y pasó a pesar 122 MB). No actualizar sin revisar.

## Reglas de Taste Skill que NO aplican a la intranet

Prevalece `sp-intranet-ui` (se crea en la Fase 2) sobre estas reglas de `redesign-existing-projects`:

- Cambiar la tipografía por Geist/Satoshi/Outfit: usamos **IBM Plex Sans + IBM Plex Mono**, autoalojadas.
- Texturas de ruido, gradientes, glassmorphism, imágenes de relleno (picsum), parallax y scroll animado.
- Romper la simetría o superponer elementos: la intranet es una herramienta de trabajo, layouts previsibles.
- Diales: `DESIGN_VARIANCE 3`, `MOTION_INTENSITY 2`, `VISUAL_DENSITY 6`.

## Restricciones del proyecto

- No renombrar clases CSS: `ficha-renderer.js`, `eje-renderer.js`, `home.js` y los editores generan HTML con ellas.
- Sin build ni framework: HTML + CSS + JS vanilla, tokens en `css/tokens.css`.
- Modo oscuro fuera de alcance por ahora; los tokens se nombran para sumarlo después.

## Taste Skill 2.6 completa (opcional, por desarrollador)

No se versiona en el repo (122 MB, scripts Node y un hook de cierre). Quien la quiera:
`npx skills add Leonxlnx/taste-skill --skill design-taste-frontend -g` (requiere Node 22+).

## Capas del rediseño (para páginas e informes nuevos)

- Páginas del sitio: enlazar `/css/sp-ui.css` al final del `<head>` y `/js/sp-ui.js` después de `components/header/header.js`. Ahí viven el menú, el buscador, el diálogo propio (`window.spConfirmar`), los avisos (`window.spAviso`) y las herramientas de tabla.
- Informes embebidos (iframes): enlazar `/css/informe-base.css` al final del `<head>`. Un informe de receptora con el formato de datos común (`const D = {...}`) se muestra con `pages/comunicacion-receptoras/informe-receptora.html?r=<id>&embed=1`.
- No usar `alert()` ni `confirm()`: usar `window.spAviso` y `window.spConfirmar`.
- Fecha de actualización en el encabezado: agregar `<meta name="sp-actualizado" content="AAAA-MM-DD">` en el `<head>` de la página.
- Al cambiar `sp-ui.css`, `sp-ui.js`, `informe-base.css` o los archivos de la plantilla de informes, subir la versión `?v=AAAAMMDD` en sus enlaces de todas las páginas, para que los navegadores no sigan usando la copia vieja.
