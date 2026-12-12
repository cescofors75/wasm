# Grainray

[Estudio web](https://wasm-neon.vercel.app/) · [Fuente de RayDrone](https://github.com/cescofors75/RayDrone) · [SDK](SDK.md)

Este repositorio publica el estudio de RayDrone. El estudio y el laboratorio
usan el mismo módulo WebAssembly. El archivo [raydrone-source.json](raydrone-source.json)
identifica el commit de origen y los SHA-256 de los 13 archivos generados.

## Probar la distribución

Ejecuta `python3 -m http.server 8080 --bind 127.0.0.1` y abre
[localhost](http://127.0.0.1:8080/). En Windows también puedes usar
`start_wasm_server.bat`. El motor ya está compilado.

## Publicar una revisión

Los cambios en la interfaz, el SDK, el DSP, el plugin y las pruebas se hacen en
[RayDrone](https://github.com/cescofors75/RayDrone). Clona ambos repositorios en
carpetas contiguas llamadas `RayDrone` y `wasm`. Desde un commit limpio de RayDrone
con Rust 1.100.1, el destino wasm32-unknown-unknown, Node 24 y Python 3, ejecuta

```bash
node wasm/test_all.mjs
node formal/check.cjs
python3 tools/export_web.py ../wasm
python3 tools/export_web.py ../wasm --check
```

Revisa el diff de este repositorio y la vista previa antes de fusionar en main.
La integración continua recompila desde la revisión indicada y comprueba todo
el manifiesto. El historial de ensayos, las figuras y los renders se conservan
como material de referencia de las versiones en las que se produjeron.
