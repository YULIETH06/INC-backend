import type { Role } from "@prisma/client";

// Filtros de la tabla de usuarios.
export interface UserListFilters {
    search?: string | undefined;
    role?: Role | undefined;
    status?: "ACTIVE" | "INACTIVE" | undefined;
}