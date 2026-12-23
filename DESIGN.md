# Sistema de diseño (IPC Alabanza)

Los dispositivos principales son **celulares y tablets**. Toda pantalla se diseña y se prueba en ambos, la tablet en vertical y en horizontal.

## Ideas que ordenan la app
1. **Lo próximo primero.** Inicio muestra el próximo servicio en un único bloque naranja (`.hero`): cuándo es, qué te toca y la respuesta. El día del servicio ese bloque pasa a ser el botón del atril.
2. **Cuatro pestañas**: Inicio, Agenda, Canciones y Perfil (Equipo para líderes).
3. **Una acción principal por pantalla.** Lo secundario va en una hoja (`Sheet`, `ActionSheet`), no en más botones a la vista.
4. **Quien canta se destaca.** El nombre va en una etiqueta de tinta (`LeadPill`); ninguna otra etiqueta usa ese contraste.
5. **Palabras simples.** "Avisos" en vez de "push", "Sí, voy" en vez de "Confirmar", oraciones sin símbolos.

## Visual (tokens en `src/index.css`)
- **Letra**: Onest en todo; JetBrains Mono solo donde los acordes deben coincidir con la letra. Mínimo 0,9rem.
- **Color**: superficies neutras, tinta para los controles y el naranja del logo para lo próximo y la acción principal. Como fondo, el naranja lleva texto oscuro (`--accent-on`); para texto o iconos se usa `--accent-text`. Los líderes pueden cambiar el color de la iglesia.
- **Acordes** en naranja; **bajos (`/C#`)** en verde sobre fondo verde suave; **notas para el equipo dentro de la letra** en azul sobre fondo azul suave, con ícono (`.note-line`). Ese azul no se usa para otra cosa.
- **Fondo de Inicio** (`HomeBackground`): líneas de pentagrama en el color de la iglesia, solo en esa pestaña. Fluyen con un movimiento que se nota a simple vista (pedido de Mateo), y quedan quietas si el dispositivo pide menos movimiento. Se desvanecen detrás del saludo y las tarjetas siguen siendo opacas, salvo el bloque naranja (`.hero`), que deja ver las líneas por detrás.
- **Toque**: 44px o más. Listas de una sola superficie (`.list-group`), sin tarjetas dentro de tarjetas.
- **Espera** (`Busy.tsx`): todo botón que guarda, envía o busca es un `BusyButton`, que muestra el spinner y no se puede tocar dos veces. Una pantalla sin datos todavía muestra el spinner, nunca un "está vacío".

## Tamaños
| Ancho | Qué cambia |
| --- | --- |
| menos de 744px (celular) | Una columna, pestañas abajo. En el atril, los ajustes se abren con su botón. |
| 744px o más (tablet vertical) | Pestañas al costado, dos columnas (`.columns`, `.cards`, `.list-group.wide`), ajustes del atril siempre visibles y letra más grande. |
| 1000px o más (tablet horizontal) | Agenda con la lista y el detalle lado a lado (`.split`); el atril abre en dos columnas sin separar un acorde de su letra. |
