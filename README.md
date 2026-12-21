# NBA Manager

Simulador de mánager de la NBA para Android, de uso privado. No se juegan partidos: todo se simula y tú tomas las decisiones de gestión.

Diseño del juego: ver el documento "Diseño del juego: mánager NBA" del proyecto.

## Estado

- [x] Motor de partidos por posesiones, con caja de estadísticas
- [x] Calendario de 82 partidos, play-in y playoffs
- [x] Progresión, envejecimiento y retiros
- [x] Datos reales 2026-27: 529 jugadores con plantillas, contratos y atributos calculados desde sus estadísticas
- [x] Simulación por día, semana, mes, hasta un hito (fecha límite de cambios, fin de temporada regular, playoffs, draft, agencia libre) o temporada completa
- [x] Límite salarial 2026-27: nómina, impuesto progresivo, primer y segundo apron, excepciones mid-level, mínimos y tope duro
- [x] Agencia libre: ofertas del usuario y de la IA, los jugadores eligen según dinero, años y nivel del equipo
- [x] Renovaciones con derechos Bird, opciones de jugador y de equipo
- [x] Intercambios con reglas salariales: propones, la IA te manda ofertas y hace cambios entre sus equipos
- [x] Draft con lotería real, selecciones futuras intercambiables y contratos de novato
- [x] Bandeja de mensajes con fichajes, lesiones, ofertas y resultados
- [x] App para el celular: panel, plantilla, rotación, renovaciones, liga, mercado, intercambios, draft, finanzas y mensajes
- [x] APK de Android compilado automáticamente en GitHub Actions

## Uso

```bash
npm install
npm test                      # pruebas del motor
npm run sim:season -- 3 42    # simula 3 temporadas de la liga real con semilla 42 e imprime promedios
npm run sim:career -- 5 1     # juega 5 temporadas completas (draft, mercado, cambios) en piloto automático
```

## Actualizar los datos reales

```bash
python3 scripts/data/fetch_bref.py 2027     # descarga plantillas, estadísticas y contratos (Basketball Reference)
npx tsx scripts/data/buildLeague.ts 2027    # calcula atributos y genera src/data/league-2027.json
```

## Instalar en Android

Cada vez que se sube un cambio a `main`, GitHub Actions compila el APK y lo publica en la versión
[ultima](../../releases/tag/ultima). Desde el teléfono, entra a esa página con tu cuenta de GitHub,
descarga `nba-manager.apk` e instálalo (Android pedirá permiso para instalar apps de origen desconocido).
Para pasárselo a otra persona, mándale el archivo APK directamente.

## Probar en el PC

```bash
npm run dev      # abre http://localhost:5173 (mejor con la vista de celular del navegador)
```
