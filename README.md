# NBA Manager

Simulador de mánager de la NBA para Android, de uso privado. No se juegan partidos: todo se simula y tú tomas las decisiones de gestión.

Diseño del juego: ver el documento "Diseño del juego: mánager NBA" del proyecto.

## Estado

- [x] Motor de partidos por posesiones, con caja de estadísticas
- [x] Calendario de 82 partidos, play-in y playoffs
- [x] Progresión, envejecimiento y retiros
- [x] Datos reales 2026-27: 529 jugadores con plantillas, contratos y atributos calculados desde sus estadísticas
- [ ] Fichajes, intercambios, límite salarial y draft
- [ ] App y APK

## Uso

```bash
npm install
npm test                      # pruebas del motor
npm run sim:season -- 3 42    # simula 3 temporadas de la liga real con semilla 42 e imprime promedios
```

## Actualizar los datos reales

```bash
python3 scripts/data/fetch_bref.py 2027     # descarga plantillas, estadísticas y contratos (Basketball Reference)
npx tsx scripts/data/buildLeague.ts 2027    # calcula atributos y genera src/data/league-2027.json
```
