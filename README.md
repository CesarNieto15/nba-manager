# NBA Manager

Simulador de mánager de la NBA para Android, de uso privado. No se juegan partidos: todo se simula y tú tomas las decisiones de gestión.

Diseño del juego: ver el documento "Diseño del juego: mánager NBA" del proyecto.

## Estado

- [x] Motor de partidos por posesiones, con caja de estadísticas
- [x] Calendario de 82 partidos, play-in y playoffs
- [x] Progresión, envejecimiento y retiros
- [ ] Datos reales 2026-27 (plantillas, atributos, contratos)
- [ ] Fichajes, intercambios, límite salarial y draft
- [ ] App y APK

## Uso

```bash
npm install
npm test                      # pruebas del motor
npm run sim:season -- 3 42    # simula 3 temporadas con semilla 42 e imprime promedios
```
