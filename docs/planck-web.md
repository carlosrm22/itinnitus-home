# Planck para la web

Mascota animada autónoma de itinnitus.com. El módulo reproduce las 12
secuencias de Bulldog Planck desde un solo atlas WebP y conserva las
temporizaciones y probabilidades de la aplicación de escritorio.

La versión de escritorio y los cuadros originales viven en
[Bulldog Planck](https://github.com/carlosrm22/bulldog-planck).

## Uso

```html
<link rel="stylesheet" href="/assets/planck/planck-pet.css">
<script type="module" src="/assets/planck/planck-pet.js"></script>
```

El módulo se inicia automáticamente. También puede importarse:

```js
import { createPlanckPet } from "/assets/planck/planck-pet.js";

createPlanckPet({
  desktopHeight: 112,
  mobileHeight: 88,
});
```

Para desactivarlo en una página concreta:

```html
<html data-planck-pet-off>
```

La mascota respeta `prefers-reduced-motion`, permite pausar o reanudar la
animación y guarda esa preferencia localmente. Un clic hace que salude y un
doble clic provoca el salto.
