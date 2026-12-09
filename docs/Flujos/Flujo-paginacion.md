# Relación general del flujo de paginación

Los listados que pueden crecer mucho se consultan por bloques, en lugar de traer todos los registros de una sola vez. El frontend pide el primer bloque y, cuando el usuario llega al final de la lista, pide el siguiente (scroll infinito).

Se aplica a estos listados:

* `GET /api/pqrs`
* `GET /api/pqrs/my`
* `GET /api/pqrs/available`
* `GET /api/pqrs/assigned/my`
* `GET /api/human-talent/requisitions`
* `GET /api/notifications`

Los catálogos pequeños (ciudades, departamentos, tipos de identificación, perfiles de cargo, agentes y cargos asignables) no se paginan.

## 1. Reglas de la paginación

* Los registros se ordenan por `id` de mayor a menor, es decir, del más reciente al más antiguo.
* Cada bloque trae `20` registros por defecto (`DEFAULT_PAGE_SIZE`). Se puede pedir otra cantidad con `limit`, hasta un máximo de `50` (`MAX_PAGE_SIZE`). Si se pide más, se usan `50`.
* Para pedir el siguiente bloque se envía en `cursor` el valor de `nextCursor` de la respuesta anterior. El backend devuelve los registros con `id` menor que ese cursor.
* Se usa el `id` como cursor (y no números de página) para que no se repitan ni se salten registros cuando se crean PQR nuevas mientras el usuario está bajando por la lista.
* Los filtros y la búsqueda se aplican en la base de datos. El `total` cuenta todos los registros que cumplen los filtros, no solo los del bloque.
* `limit` y `cursor` deben ser números enteros mayores que cero. Si no, se responde `400` con `Los datos de paginación no son válidos`.
* Un filtro con un valor que no existe (por ejemplo, un estado inventado) responde `400`.
* La búsqueda se recorta a 100 caracteres.

## 2. Cómo se arma un bloque

1. El controlador lee y valida los filtros y la paginación de la URL con (`parsePqrListQuery` en PQR y `parseRequisitionListQuery` en requisiciones).
2. El servicio combina dos condiciones para buscar: las reglas de acceso de cada listado, que definen qué registros puede ver el usuario, y los filtros que el usuario seleccionó en la pantalla. Solo se devuelven los registros que cumplen ambas.
3. Prisma busca `limit + 1` registros. Si llega uno de más, significa que quedan registros por cargar (`hasMore: true`), y ese registro extra no se envía.
4. Al mismo tiempo se cuenta el total con las mismas condiciones, sin el cursor.
5. `nextCursor` es el `id` del último registro del bloque, o `null` si no quedan más.

## 3. Funciones reutilizables

```txt
src/constants/common/pagination.constants.ts
src/helpers/common/pagination.helper.ts
```

| Función | Descripción |
| ------- | ----------- |
| `parseCursorPagination(query)` | Lee `limit` y `cursor` de la URL. Devuelve `null` si no son válidos. |
| `buildCursorPage(items, limit)` | Recibe los `limit + 1` registros y devuelve el bloque, `hasMore` y `nextCursor`. |
| `getQueryText(value)` | Lee un texto de la URL y lo devuelve sin espacios a los lados, o `undefined` si está vacío. |
| `validateDateRange(dateFrom, dateTo)` | Valida el formato `AAAA-MM-DD` y que la fecha inicial no sea mayor que la final. |
| `buildDateRangeFilter(dateFrom, dateTo)` | Convierte las fechas en el filtro de Prisma, incluyendo todo el día en hora de Colombia (`-05:00`). |

## 4. Resúmenes de las pantallas de PQR

Como la lista llega por bloques, las tarjetas de resumen ya no se pueden calcular con las PQR cargadas. Se consultan aparte, contando directo en la base de datos:

| Endpoint | Pantalla | Totales |
| -------- | -------- | ------- |
| `GET /api/pqrs/my/summary` | Mis PQR | Total, en seguimiento, cerradas y por calificar |
| `GET /api/pqrs/agent/summary` | PQR del agente | Disponibles, asignadas, en seguimiento y cerradas |

Los resúmenes no usan los filtros de la pantalla: siempre muestran los totales generales.

## 5. Tablas con números de página

Las tablas (auditoría, usuarios y validación de cargo y postulante) no usan scroll infinito sino números de página: el usuario puede ir a la página 1, 2, 3... Por eso usan otra forma de paginar:

* El frontend envía `page` (número de página, empezando en `1`) y `pageSize` (registros por página).
* El backend salta los registros de las páginas anteriores (`skip = (page - 1) * pageSize`) y trae solo los de la página pedida (`take = pageSize`).
* La respuesta incluye el `total`, para que la tabla sepa cuántas páginas hay.
* `pageSize` es `20` por defecto y como máximo `50`.
* Si `page` o `pageSize` no son números enteros mayores que cero, se responde `400` con `Los datos de paginación no son válidos`.
* Al cambiar un filtro o la búsqueda, el frontend vuelve a la página 1.

| Endpoint | Pantalla |
| -------- | -------- |
| `GET /api/audit-logs` | Auditoría |
| `GET /api/users` | Usuarios |
| `GET /api/human-talent/candidate-validations` | Validación de cargo y postulante |

La función del helper es `parseOffsetPagination(query)`: lee `page` y `pageSize` y devuelve `null` si alguno no es válido.