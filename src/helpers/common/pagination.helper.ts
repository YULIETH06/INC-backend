import {
    DEFAULT_PAGE_SIZE,
    MAX_PAGE_SIZE,
} from "../../constants/common/pagination.constants.js";

// Zona horaria del sistema, para que las fechas de los filtros
// se interpreten como días de Colombia.
const TIME_ZONE_OFFSET = "-05:00";

// Formato de fecha esperado en los filtros: AAAA-MM-DD.
const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

// Datos de paginación que llegan en la consulta.
export interface CursorPagination {
    // Id del último registro que ya tiene el frontend.
    // Si no llega, se devuelve el primer bloque.
    cursor: number | undefined;
    limit: number;
}

// Datos de paginación por números de página (tablas).
export interface OffsetPagination {
    page: number;
    pageSize: number;
}

// Lee un texto del query. Devuelve undefined si no llegó o está vacío.
export const getQueryText = (
    value: unknown
): string | undefined => {
    if (typeof value !== "string") {
        return undefined;
    }

    const cleanValue = value.trim();

    return cleanValue || undefined;
};

// Lee el cursor y el tamaño del bloque. Devuelve null si alguno no es válido.
export const parseCursorPagination = (
    query: Record<string, unknown>
): CursorPagination | null => {
    const cursorText = getQueryText(query.cursor);
    const limitText = getQueryText(query.limit);

    const cursor = cursorText
        ? Number(cursorText)
        : undefined;

    const limit = limitText
        ? Number(limitText)
        : DEFAULT_PAGE_SIZE;

    if (
        cursor !== undefined &&
        (!Number.isInteger(cursor) || cursor <= 0)
    ) {
        return null;
    }

    if (
        !Number.isInteger(limit) ||
        limit <= 0
    ) {
        return null;
    }

    return {
        cursor,
        limit: Math.min(limit, MAX_PAGE_SIZE),
    };
};

// Lee el número de página y la cantidad de registros por página.
// Se usa en las tablas con números de página.
export const parseOffsetPagination = (
    query: Record<string, unknown>
): OffsetPagination | null => {
    const pageText = getQueryText(query.page);
    const pageSizeText = getQueryText(query.pageSize);

    const page = pageText
        ? Number(pageText)
        : 1;

    const pageSize = pageSizeText
        ? Number(pageSizeText)
        : DEFAULT_PAGE_SIZE;

    if (
        !Number.isInteger(page) ||
        page <= 0 ||
        !Number.isInteger(pageSize) ||
        pageSize <= 0
    ) {
        return null;
    }

    return {
        page,
        pageSize: Math.min(pageSize, MAX_PAGE_SIZE),
    };
};

// Arma la respuesta de un bloque.
// La consulta debe pedir limit + 1 registros: si llega uno de más,
// significa que hay más registros después de este bloque.
export const buildCursorPage = <T extends { id: number }>(
    items: T[],
    limit: number
) => {
    const hasMore = items.length > limit;

    const pageItems = hasMore
        ? items.slice(0, limit)
        : items;

    const lastItem = pageItems[pageItems.length - 1];

    return {
        items: pageItems,
        hasMore,
        nextCursor:
            hasMore && lastItem
                ? lastItem.id
                : null,
    };
};

// Valida las fechas de un filtro. Devuelve un mensaje de error o null si están bien.
export const validateDateRange = (
    dateFrom: string | undefined,
    dateTo: string | undefined
): string | null => {
    if (
        (dateFrom && !DATE_PATTERN.test(dateFrom)) ||
        (dateTo && !DATE_PATTERN.test(dateTo))
    ) {
        return "Las fechas deben tener el formato AAAA-MM-DD";
    }

    if (dateFrom && dateTo && dateFrom > dateTo) {
        return "La fecha inicial no puede ser mayor que la fecha final";
    }

    return null;
};

// Convierte el rango de fechas en el filtro de Prisma,
// desde el inicio del primer día hasta el final del último, en hora de Colombia.
export const buildDateRangeFilter = (
    dateFrom: string | undefined,
    dateTo: string | undefined
) => {
    if (!dateFrom && !dateTo) {
        return undefined;
    }

    return {
        ...(dateFrom && {
            gte: new Date(`${dateFrom}T00:00:00.000${TIME_ZONE_OFFSET}`),
        }),
        ...(dateTo && {
            lte: new Date(`${dateTo}T23:59:59.999${TIME_ZONE_OFFSET}`),
        }),
    };
};