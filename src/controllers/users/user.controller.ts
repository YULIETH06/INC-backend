import type {
  Request,
  Response,
} from "express";

import {
  removeUploadedFile,
} from "../../helpers/common/file.helper.js";

import {
  Role,
} from "@prisma/client";

import {
  getQueryText,
  parseOffsetPagination,
} from "../../helpers/common/pagination.helper.js";

import {
  getUserOptionsService,
  getAllUsersService,
  getUserByIdService,
  updateUserRoleService,
  getAgentsService,
  resetUserPasswordService,
  getUserSignatureService,
  updateUserSignatureService,
} from "../../services/users/user.service.js";

import type {
  AuthRequest,
} from "../../interfaces/auth/auth.interface.js";

import {
  getAuditActor,
} from "../../helpers/audit/auditLog.helper.js";

// Roles y estados permitidos en los filtros de la tabla de usuarios.
const validRoles: string[] = Object.values(Role);
const validStatuses = ["ACTIVE", "INACTIVE"];

// Consulta una página de la tabla de usuarios, con búsqueda y filtros.
export const getUsers = async (
  req: Request,
  res: Response
) => {
  try {
    const pagination =
      parseOffsetPagination(req.query);

    if (!pagination) {
      return res.status(400).json({
        message:
          "Los datos de paginación no son válidos",
      });
    }

    const search = getQueryText(req.query.search);
    const role = getQueryText(req.query.role);
    const status = getQueryText(req.query.status);

    if (role && !validRoles.includes(role)) {
      return res.status(400).json({
        message: "El rol no es válido",
      });
    }

    if (status && !validStatuses.includes(status)) {
      return res.status(400).json({
        message: "El estado no es válido",
      });
    }

    const result =
      await getAllUsersService(
        {
          search: search?.slice(0, 100),
          role: role as Role | undefined,
          status: status as "ACTIVE" | "INACTIVE" | undefined,
        },
        pagination
      );

    return res.status(200).json({
      message:
        "Usuarios obtenidos correctamente",
      ...result,
    });
  } catch (error) {
    return res.status(500).json({
      message:
        "Error al obtener los usuarios",
    });
  }
};

// Lista corta de todos los usuarios para las listas desplegables.
export const getUserOptions = async (
  req: Request,
  res: Response
) => {
  try {
    const users =
      await getUserOptionsService();

    return res.status(200).json({
      message:
        "Usuarios obtenidos correctamente",
      users,
    });
  } catch (error) {
    console.error(error);

    return res.status(500).json({
      message:
        "Error al obtener los usuarios",
    });
  }
};

export const getAgents = async (
  req: Request,
  res: Response
) => {
  try {
    const agents =
      await getAgentsService();

    return res.status(200).json({
      message:
        "Agentes obtenidos correctamente",
      agents,
    });
  } catch (error) {
    return res.status(500).json({
      message:
        "Error al obtener los agentes",
    });
  }
};

export const updateUserRole = async (
  req: AuthRequest,
  res: Response
) => {
  try {
    const {
      id,
    } = req.params;

    const {
      role,
    } = req.body;

    const userId = Number(id);

    if (
      !Number.isInteger(userId) ||
      userId <= 0
    ) {
      return res.status(400).json({
        message:
          "El id del usuario no es válido",
      });
    }

    if (!role) {
      return res.status(400).json({
        message:
          "El rol es obligatorio",
      });
    }

    const allowedRoles = [
      "USER",
      "ADMIN",
      "AGENT",
    ];

    if (!allowedRoles.includes(role)) {
      return res.status(400).json({
        message:
          "Rol no válido",
        allowedRoles,
      });
    }

    const userExists =
      await getUserByIdService(
        userId
      );

    if (!userExists) {
      return res.status(404).json({
        message:
          "El usuario no existe",
      });
    }

    const updatedUser =
      await updateUserRoleService(
        userId,
        role,
        getAuditActor(req)
      );

    return res.status(200).json({
      message:
        "Rol del usuario actualizado correctamente",
      user: updatedUser,
    });
  } catch (error) {
    return res.status(500).json({
      message:
        "Error al actualizar el rol del usuario",
      error,
    });
  }
};

// Permite al administrador restablecer la contraseña de un usuario.
export const resetUserPassword = async (
  req: AuthRequest,
  res: Response
) => {
  try {
    const {
      id,
    } = req.params;

    const {
      newPassword,
    } = req.body;

    const userId = Number(id);

    if (
      !Number.isInteger(userId) ||
      userId <= 0
    ) {
      return res.status(400).json({
        message:
          "El id del usuario no es válido",
      });
    }

    if (
      typeof newPassword !==
      "string" ||
      !newPassword.trim()
    ) {
      return res.status(400).json({
        message:
          "La nueva contraseña es obligatoria",
      });
    }

    if (newPassword.length < 6) {
      return res.status(400).json({
        message:
          "La nueva contraseña debe tener mínimo 6 caracteres",
      });
    }

    const updatedUser =
      await resetUserPasswordService(
        userId,
        newPassword,
        getAuditActor(req)
      );

    if (!updatedUser) {
      return res.status(404).json({
        message:
          "El usuario no existe",
      });
    }

    return res.status(200).json({
      message:
        "Contraseña del usuario actualizada correctamente",
      user: updatedUser,
    });
  } catch (error) {
    if (
      error instanceof Error &&
      error.message ===
      "La nueva contraseña debe ser diferente a la contraseña actual"
    ) {
      return res.status(400).json({
        message:
          error.message,
      });
    }

    return res.status(500).json({
      message:
        "Error al actualizar la contraseña del usuario",
    });
  }
};

// Obtiene la firma registrada del usuario autenticado.
export const getUserSignatureController =
  async (
    req: AuthRequest,
    res: Response
  ) => {
    try {
      if (!req.user) {
        return res.status(401).json({
          message:
            "Usuario no autenticado",
        });
      }

      const signatureUrl =
        await getUserSignatureService(
          req.user.id
        );

      return res.status(200).json({
        message:
          "Firma obtenida correctamente",
        signatureUrl,
      });
    } catch (error) {
      const message =
        error instanceof Error
          ? error.message
          : "Error al obtener la firma";

      return res.status(400).json({
        message,
      });
    }
  };

// Sube y guarda la firma del usuario autenticado.
export const uploadUserSignatureController =
  async (
    req: AuthRequest,
    res: Response
  ) => {
    try {
      if (!req.user) {
        return res.status(401).json({
          message:
            "Usuario no autenticado",
        });
      }

      if (!req.file) {
        return res.status(400).json({
          message:
            "Debes seleccionar una imagen para la firma",
        });
      }

      const signatureUrl =
        `/uploads/signatures/${req.file.filename}`;

      const user =
        await updateUserSignatureService(
          req.user.id,
          signatureUrl,
          getAuditActor(req)
        );

      return res.status(200).json({
        message:
          "Firma registrada correctamente",
        user,
      });
    } catch (error) {
      /*
       * Si multer ya guardó el archivo, pero luego falla la validación
       * porque el usuario ya tenía firma, se elimina el archivo nuevo.
       */
      await removeUploadedFile(req.file);

      const message =
        error instanceof Error
          ? error.message
          : "Error al subir la firma";

      return res.status(400).json({
        message,
      });
    }
  };