# Memorama — Tabla Periódica (completo)

Juego web estático (HTML/CSS/JS). Modo presentación para aula.

## Ejecutar local
1. Abre una terminal en la carpeta `public/`.
2. Ejecuta: `python -m http.server 8000`
3. Abre: http://localhost:8000

## Estructura
- `/public`: app y assets.
- `/public/data`: bancos `elements.json` y `narrators.json` (también se copian a localStorage al primer arranque).

## Controles
- **Iniciar**: comienza una ronda.
- **Pausa**: congela/continúa temporizadores.
- **Siguiente**: salta a la carta del elemento.
- **Repetir carta**: vuelve a mostrar la carta principal.
- **Saltar pregunta**: avanza sin puntuar (penaliza al pasar por RESOLVE si lo deseas).
- **Ruleta**: forzar selección de turno.
- **Silencio**: mutea sonidos (persistente).
- **⚙️**: configuración (renombrar equipos, maná inicial).
- **💾**: importar/exportar banco de elementos (JSON).

## Flujo
`lobby → roundIntro → masterCard → flashCards → pickTeam → question → resolve → eliminateCheck → (loop) → finalBattle → podium`

## Rondas y puntuación
- Acierto: +10 ⚗️ +5 ⚗️ si responde rápido (≤ 50% del tiempo).
- Error: - Maná según ronda (R1=1, R2=2, R3=3, R4+=4).
- KO: al llegar a 0 de maná el equipo queda fuera (se atenúa en el marcador).
- Cada ronda dura 3 preguntas por defecto.

## Batalla final
- Preguntas rápidas sobre **tendencias periódicas** y una de inferencia del **Elemento 119**.
- Parámetros: `flashIntervalMs≈350`, `parallelCards=3`, `manaPenalty=4`, `timePerQuestion=10`.

## Créditos
- Sonidos generados vía WebAudio.
- SVGs minimalistas incluidos en `/public/assets`.
