# clean

Herramienta estática para "limpiar"/ofuscar texto: se define una tabla de reglas
`llave → valor`, donde la llave es una expresión regular y el valor el reemplazo,
y el texto de entrada se transforma en vivo.

Es HTML + CSS + JS sin build ni dependencias de runtime: se puede publicar tal cual
en GitHub Pages.

## Uso

```sh
python3 -m http.server 8099
# abrir http://127.0.0.1:8099/
```

Servirla por HTTP (en vez de abrir el archivo con `file://`) es necesario para que
funcionen `crypto.subtle` y el cifrado del estado.

- Cada fila aplica su regex con flags `ig` (global, sin distinguir mayúsculas).
- En el reemplazo se pueden usar `$1`, `$2`, … para los grupos de captura.
- Las reglas se aplican en orden, de arriba hacia abajo.
- El estado se guarda cifrado (AES-GCM) en `sessionStorage` asociado a la clave
  ingresada; `Exportar`/`Importar` mueven solo las reglas en JSON.
- Cada textarea tiene dos iconos arriba a la derecha: **pegar** desde el portapapeles
  (en la posición del cursor) y **copiar** su contenido. Requieren contexto seguro
  (HTTPS o localhost), igual que el cifrado.

## Versión

La app muestra `versión timestamp` en la esquina inferior izquierda, en letra chica:

```
0.2.0 20261128_030525
```

- `versión` sigue semver y es la de `package.json`.
- `timestamp` es el momento en que se creó esa versión, en UTC (`AAAAMMDD_HHMMSS`).
- La fuente que consume la app es `version.js`, generado por el script; no editarlo a mano.

Para cortar una versión nueva:

```sh
npm run set-version -- 0.3.0
```

El script valida el semver, actualiza `package.json` y `package-lock.json`, y
reescribe `version.js` con la fecha UTC del momento. `version.js` es un archivo
estático más: no agrega build ni dependencias de runtime, así que Pages lo sirve
igual que el resto.

## Tests

```sh
npm install
npx playwright install chromium   # una sola vez
npm test                          # levanta el server solo (python3)
```

Los tests son end-to-end con Playwright y corren contra los mismos archivos que se
publican: ningún paso de build ni bundle se interpone entre el código y el sitio.

Algunas comprobaciones están marcadas como `test.fail()` porque describen
comportamiento esperado que todavía no está implementado (por ejemplo, `loadState()`
al recargar o `$$` literal). Si alguna empieza a pasar, la suite falla para avisar
que hay que quitar la marca.

## Tests y GitHub Pages

Agregar tests no cambia la forma de publicar el sitio:

- La app sigue siendo archivos estáticos; `index.html`, `app.js`, `style.css` y
  `favicon.png` se sirven sin compilación.
- Los tests viven en `tests/` y usan `devDependencies`; `node_modules/` está en
  `.gitignore`, así que no se publica.
- `.github/workflows/tests.yml` corre la suite en cada push a `main` y en cada PR.
  No toca el despliegue: GitHub Pages sigue publicando la rama como hasta ahora.
- Si en el futuro se despliega con un workflow de Pages, conviene subir como
  artefacto solo los archivos de la app para no publicar `tests/` ni `package.json`.

## Estructura

```
index.html        UI (tabla de reglas, entrada, salida, versión)
app.js            reglas, reemplazo, cifrado y persistencia
version.js        versión + timestamp (generado, no editar)
scripts/set-version.mjs
style.css         estilos
tests/app.spec.js suite end-to-end
playwright.config.js
.github/workflows/tests.yml
```
