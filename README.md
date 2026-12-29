# Pulso 2027 · RayDrone 0.3.1

[Motor de audio](https://github.com/cescofors75/RayDrone) · [SDK](SDK.md) · [Origen de la compilación](raydrone-source.json)

Esta rama contiene la interfaz de Pulso para RayDrone y el mapeo MIDI del Akai MPD218. Con HOLD apagado, soltar la última nota detiene la reproducción iniciada desde los pads o el teclado. Play permite mantener el transporte en marcha. El pad 16 de la asignación estándar activa Stop.

## Probar la distribución

Ejecuta `python3 -m http.server 8328 --bind 127.0.0.1` y abre
[localhost](http://127.0.0.1:8328/). El motor ya está compilado.
Para probar el control MIDI sin hardware, ejecuta en otra terminal
`python3 .audit/midi_pulso.py` con Playwright y Chromium instalados.
La variable `CHROMIUM_BIN` permite elegir el ejecutable.

## Actualizar el motor

En cada actualización cambia la versión de `pulso.js?v=…` en `index.html` antes de exportar. La interfaz muestra esa versión en el menú y la usa también al cargar el procesador de audio y el WASM para evitar que el navegador mezcle versiones.

Usa dos directorios contiguos, `RayDrone` y `wasm`. En el segundo, trabaja sobre una rama derivada de `pulso-2027`. En el primero, parte de un commit limpio con Rust 1.100.1, el destino wasm32-unknown-unknown, Node 24 y Python 3.

```bash
node wasm/test_all.mjs
node formal/check.cjs
python3 tools/export_web.py ../wasm --pulso
python3 tools/export_web.py ../wasm --pulso --check
node formal/compare.cjs ../wasm/raydrone.wasm
```

El exportador copia 12 archivos compartidos, incluido el WASM. Conserva los cuatro archivos propios de Pulso y registra sus SHA-256 junto con la revisión de origen. Revisa los cambios en `index.html`, `pulso.js`, `pulso-midi.js` y `pulso.css` antes de regenerar el manifiesto. El campo `interface.base` indica el origen histórico de la interfaz. El campo `revision` identifica la versión exacta del motor.

Comprueba la vista previa antes de integrar los cambios en `pulso-2027`.
