import type {
    Prisma,
} from "@prisma/client";

import bcrypt from "bcryptjs";

import prisma from "../../config/client.js";

import {
    Role,
} from "@prisma/client";


import type {
    UserListFilters,
} from "../../interfaces/users/user.interface.js";

import type {
    OffsetPagination,
} from "../../helpers/common/pagination.helper.js";

import {
    createAuditLog,
} from "../../helpers/audit/auditLog.helper.js";

import {
    AUDIT_ACTIONS,
    AUDIT_MODULES,
} from "../../constants/audit/auditLog.constants.js";

import type {
    AuditActor,
} from "../../interfaces/audit/auditLog.interface.js";

// Nombre legible de cada rol para la auditoría.
const roleLabels: Record<Role, string> = {
    ADMIN: "Administrador",
    AGENT: "Agente",
    USER: "Usuario",
};

// Arma las condiciones de los filtros de la tabla de usuarios.
const buildUserFiltersWhere = (
    filters: UserListFilters
): Prisma.UserWhereInput => {
    const and: Prisma.UserWhereInput[] = [];

    if (filters.role) {
        and.push({
            role: filters.role,
        });
    }

    if (filters.status) {
        and.push({
            isActive: filters.status === "ACTIVE",
        });
    }

    // Busca por nombre, correo o nombre del cargo activo.
    if (filters.search) {
        and.push({
            OR: [
                {
                    name: {
                        contains: filters.search,
                    },
                },
                {
                    email: {
                        contains: filters.search,
                    },
                },
                {
                    positionAssignments: {
                        some: {
                            isActive: true,
                            endDate: null,
                            position: {
                                name: {
                                    contains: filters.search,
                                },
                            },
                        },
                    },
                },
            ],
        });
    }

    return and.length > 0
        ? { AND: and }
        : {};
};

// Consulta una página de la tabla de usuarios y el total que cumple los filtros.
export const getAllUsersService = async (
    filters: UserListFilters,
    pagination: OffsetPagination
) => {
    const where = buildUserFiltersWhere(filters);

    const [users, total] = await Promise.all([
        prisma.user.findMany({
            where,
            orderBy: {
                id: "desc",
            },

            // Salta los usuarios de las páginas anteriores
            // y trae solo los de la página pedida.
            skip: (pagination.page - 1) * pagination.pageSize,
            take: pagination.pageSize,
            select: {
                id: true,
                name: true,
                email: true,
                role: true,
                signatureUrl: true,
                isActive: true,
                deactivatedAt: true,

                // Cargo activo del usuario.
                positionAssignments: {
                    where: {
                        isActive: true,
                        endDate: null,
                    },
                    orderBy: {
                        startDate: "desc",
                    },
                    take: 1,
                    select: {
                        id: true,
                        startDate: true,
                        position: {
                            select: {
                                id: true,
                                code: true,
                                name: true,
                            },
                        },
                    },
                },
            },
        }),
        prisma.user.count({
            where,
        }),
    ]);

    // Devuelve el cargo activo como un objeto en lugar de una lista.
    return {
        users: users.map(
            ({
                positionAssignments,
                ...user
            }) => ({
                ...user,
                currentPosition:
                    positionAssignments[0] ?? null,
            })
        ),
        total,
        page: pagination.page,
        pageSize: pagination.pageSize,
    };
};

// Lista corta de todos los usuarios (id, nombre y correo),
// para las listas desplegables, por ejemplo el filtro "Usuario" de la auditoría.
export const getUserOptionsService = async () => {
    return prisma.user.findMany({
        orderBy: {
            name: "asc",
        },
        select: {
            id: true,
            name: true,
            email: true,
        },
    });
};

// Consulta la existencia de un usuario mediante su identificador.
export const getUserByIdService = async (
    id: number
) => {
    const user = await prisma.user.findUnique({
        where: {
            id,
        },
        select: {
            id: true,
        },
    });

    return user;
};

export const updateUserRoleService = async (
    id: number,
    role: Role,
    auditActor: AuditActor
) => {
    return prisma.$transaction(async (tx) => {
        // Rol anterior, para registrar el cambio.
        const currentUser = await tx.user.findUnique({
            where: {
                id,
            },
            select: {
                name: true,
                role: true,
            },
        });

        const user = await tx.user.update({
            where: {
                id,
            },
            data: {
                role,
            },
            select: {
                id: true,
                name: true,
                email: true,
                role: true,
            },
        });

        // Solo se registra si el rol realmente cambió.
        if (
            currentUser &&
            currentUser.role !== role
        ) {
            await createAuditLog(tx, {
                actor: auditActor,
                module: AUDIT_MODULES.USERS,
                action: AUDIT_ACTIONS.USER_ROLE_CHANGED,
                entityType: "User",
                entityId: id,
                description: `${currentUser.name}: ${roleLabels[currentUser.role]} → ${roleLabels[role]}`,
            });
        }

        return user;
    });
};

export const getAgentsService = async () => {
    // Solo los agentes activos pueden recibir PQR.
    const agents = await prisma.user.findMany({
        where: {
            role: Role.AGENT,
            isActive: true,
        },
        orderBy: {
            name: "asc",
        },
        select: {
            id: true,
            name: true,
            email: true,
            role: true,
            signatureUrl: true,
        },
    });

    return agents;
};

// Restablece la contraseña de un usuario desde la administración.
export const resetUserPasswordService = async (
    userId: number,
    newPassword: string,
    auditActor: AuditActor
) => {
    const user = await prisma.user.findUnique({
        where: {
            id: userId,
        },
        select: {
            id: true,
            name: true,
            password: true,
        },
    });

    if (!user) {
        return null;
    }

    const isSamePassword = await bcrypt.compare(
        newPassword,
        user.password
    );

    if (isSamePassword) {
        throw new Error(
            "La nueva contraseña debe ser diferente a la contraseña actual"
        );
    }

    const hashedPassword = await bcrypt.hash(
        newPassword,
        10
    );

    return prisma.$transaction(async (tx) => {
        const updatedUser = await tx.user.update({
            where: {
                id: userId,
            },
            data: {
                password: hashedPassword,
            },
            select: {
                id: true,
                name: true,
                email: true,
                role: true,
            },
        });

        await createAuditLog(tx, {
            actor: auditActor,
            module: AUDIT_MODULES.USERS,
            action: AUDIT_ACTIONS.USER_PASSWORD_RESET,
            entityType: "User",
            entityId: userId,
            description: `Restableció la contraseña de ${user.name}`,
        });

        return updatedUser;
    });
};

// Obtiene la firma registrada del usuario autenticado.
export const getUserSignatureService = async (
    userId: number
) => {
    const user = await prisma.user.findUnique({
        where: {
            id: userId,
        },
        select: {
            signatureUrl: true,
        },
    });

    if (!user) {
        throw new Error("El usuario no existe");
    }

    return user.signatureUrl;
};

// Actualiza la firma del usuario autenticado.
export const updateUserSignatureService = async (
    userId: number,
    signatureUrl: string,
    auditActor: AuditActor
) => {
    const currentUser = await prisma.user.findUnique({
        where: {
            id: userId,
        },
        select: {
            id: true,
            signatureUrl: true,
        },
    });

    if (!currentUser) {
        throw new Error("El usuario no existe");
    }

    if (currentUser.signatureUrl) {
        throw new Error(
            "El usuario ya tiene una firma registrada"
        );
    }

    return prisma.$transaction(async (tx) => {
        const user = await tx.user.update({
            where: {
                id: userId,
            },
            data: {
                signatureUrl,
            },
            select: {
                id: true,
                name: true,
                email: true,
                role: true,
                signatureUrl: true,
            },
        });

        await createAuditLog(tx, {
            actor: auditActor,
            module: AUDIT_MODULES.USERS,
            action: AUDIT_ACTIONS.USER_SIGNATURE_UPDATED,
            entityType: "User",
            entityId: userId,
            description: "Registró su firma",
        });

        return user;
    });
};