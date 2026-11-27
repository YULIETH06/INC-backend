import fs from "fs/promises";
import path from "path";

import type { Response } from "express";

import type { AuthRequest } from "../../../interfaces/auth/auth.interface.js";

import {
    closePersonnelRequisitionCandidatesService,
    createPersonnelRequisitionCandidateService,
    deletePersonnelRequisitionCandidateService,
    getPersonnelCandidateSubmissionBatchesService,
    getPersonnelCandidateSubmissionHistoryService,
    getPersonnelRequisitionCandidatesService,
    preselectPersonnelRequisitionCandidatesService,
    reopenPersonnelRequisitionCandidatesService,
    updatePersonnelRequisitionCandidateService,
} from "../../../services/humanTalent/candidateSubmission/personnelRequisitionCandidate.service.js";
import type { UpdatePersonnelRequisitionCandidateData } from "../../../interfaces/humanTalent/candidateSubmission/personnelRequisitionCandidate.interface.js";
import {
    containsOnlyNumbers,
    containsOnlyLetters,
} from "../../../utils/validators.js";

// Elimina del servidor un archivo que no pudo registrarse en la base de datos.
const removeUploadedCandidateFile = async (
    file?: Express.Multer.File
) => {
    if (!file?.path) {
        return;
    }

    try {
        await fs.unlink(file.path);
    } catch (error) {
        // No interrumpe la respuesta si el archivo ya no existe.
        if (
            !(
                error instanceof Error &&
                "code" in error &&
                error.code === "ENOENT"
            )
        ) {
            console.error(
                "No se pudo eliminar la hoja de vida:",
                error
            );
        }
    }
};

// Registra un candidato y su hoja de vida.
export const createPersonnelRequisitionCandidate =
    async (
        req: AuthRequest,
        res: Response
    ) => {
        try {
            if (!req.user) {
                await removeUploadedCandidateFile(req.file);

                return res.status(401).json({
                    message: "Usuario no autenticado",
                });
            }

            const requisitionId = Number(req.params.id);

            if (
                !requisitionId ||
                Number.isNaN(requisitionId)
            ) {
                await removeUploadedCandidateFile(req.file);

                return res.status(400).json({
                    message:
                        "El id de la requisición no es válido",
                });
            }

            const body = req.body ?? {};

            const name =
                typeof body.name === "string"
                    ? body.name.trim()
                    : "";

            const observation =
                typeof body.observation === "string"
                    ? body.observation.trim()
                    : "";

                 // El tipo de identificación es opcional: null cuando no se envía.
            const hasIdentificationTypeId =
                body.identificationTypeId !== undefined &&
                body.identificationTypeId !== null &&
                String(body.identificationTypeId).trim() !== "";

            const identificationTypeId =
                hasIdentificationTypeId
                    ? Number(body.identificationTypeId)
                    : null;

            const identificationNumber =
                typeof body.identificationNumber === "string"
                    ? body.identificationNumber.trim()
                    : "";

            if (!name) {
                await removeUploadedCandidateFile(req.file);

                return res.status(400).json({
                    message:
                        "El nombre del candidato es obligatorio",
                });
            }

            if (name.length < 3) {
                await removeUploadedCandidateFile(req.file);

                return res.status(400).json({
                    message:
                        "El nombre del candidato debe tener mínimo 3 caracteres",
                });
            }

            if (name.length > 150) {
                await removeUploadedCandidateFile(req.file);

                return res.status(400).json({
                    message:
                        "El nombre del candidato no puede superar los 150 caracteres",
                });
            }

            if (!containsOnlyLetters(name)) {
                await removeUploadedCandidateFile(req.file);

                return res.status(400).json({
                    message:
                        "El nombre del candidato solo puede contener letras",
                });
            }

                      // Si se envía el tipo, debe ser un id válido.
            if (
                identificationTypeId !== null &&
                (
                    !Number.isInteger(identificationTypeId) ||
                    identificationTypeId <= 0
                )
            ) {
                await removeUploadedCandidateFile(req.file);

                return res.status(400).json({
                    message:
                        "El tipo de identificación no es válido",
                });
            }

            // La identificación es opcional, pero el tipo y el número van juntos.
            if (
                identificationTypeId !== null &&
                !identificationNumber
            ) {
                await removeUploadedCandidateFile(req.file);

                return res.status(400).json({
                    message:
                        "Si indicas el tipo de identificación, también debes indicar el número",
                });
            }

            if (
                identificationTypeId === null &&
                identificationNumber
            ) {
                await removeUploadedCandidateFile(req.file);

                return res.status(400).json({
                    message:
                        "Si indicas el número de identificación, también debes indicar el tipo",
                });
            }

            // Estas validaciones solo aplican cuando se envía el número.
            if (
                identificationNumber &&
                identificationNumber.length > 50
            ) {
                await removeUploadedCandidateFile(req.file);

                return res.status(400).json({
                    message:
                        "El número de identificación no puede superar los 50 caracteres",
                });
            }

            if (
                identificationNumber &&
                !containsOnlyNumbers(
                    identificationNumber
                )
            ) {
                await removeUploadedCandidateFile(req.file);

                return res.status(400).json({
                    message:
                        "El número de identificación solo puede contener números",
                });
            }

            if (observation.length > 500) {
                await removeUploadedCandidateFile(req.file);

                return res.status(400).json({
                    message:
                        "La observación no puede superar los 500 caracteres",
                });
            }

            if (!req.file) {
                return res.status(400).json({
                    message:
                        "La hoja de vida es obligatoria",
                });
            }

            const candidate =
                await createPersonnelRequisitionCandidateService(
                    {
                        requisitionId,

                        identificationTypeId,
                        identificationNumber:
                            identificationNumber || null,
                        name,
                        observation: observation || null,

                        originalName: req.file.originalname,
                        fileName: req.file.filename,
                        fileUrl:
                            `/uploads/human-talent/candidates/${req.file.filename}`,
                        mimeType: req.file.mimetype,
                        fileSize: req.file.size,

                        uploadedById: req.user.id,
                    },
                    req.user
                );

            return res.status(201).json({
                message:
                    "Candidato registrado correctamente",
                candidate,
            });
        } catch (error) {
            await removeUploadedCandidateFile(req.file);

            return res.status(400).json({
                message:
                    error instanceof Error
                        ? error.message
                        : "Error al registrar el candidato",
            });
        }
    };

// Obtiene los candidatos registrados en una requisición de personal.
export const getPersonnelRequisitionCandidates =
    async (
        req: AuthRequest,
        res: Response
    ) => {
        try {
            if (!req.user) {
                return res.status(401).json({
                    message: "Usuario no autenticado",
                });
            }

            const requisitionId = Number(req.params.id);

            if (
                !Number.isInteger(requisitionId) ||
                requisitionId <= 0
            ) {
                return res.status(400).json({
                    message:
                        "El id de la requisición no es válido",
                });
            }

            const result =
                await getPersonnelRequisitionCandidatesService(
                    requisitionId,
                    req.user
                );

            return res.status(200).json({
                message:
                    "Candidatos obtenidos correctamente",
                candidates: result.candidates,
                isCandidateManager: result.isCandidateManager,
            });
        } catch (error) {
            return res.status(400).json({
                message:
                    error instanceof Error
                        ? error.message
                        : "Error al obtener los candidatos",
            });
        }
    };

// Obtiene el historial de reaperturas y cierres posteriores del cargue.
export const getPersonnelCandidateSubmissionHistory =
    async (
        req: AuthRequest,
        res: Response
    ) => {
        try {
            if (!req.user) {
                return res.status(401).json({
                    message: "Usuario no autenticado",
                });
            }

            const requisitionId = Number(req.params.id);

            if (
                !Number.isInteger(requisitionId) ||
                requisitionId <= 0
            ) {
                return res.status(400).json({
                    message:
                        "El id de la requisición no es válido",
                });
            }

            const history =
                await getPersonnelCandidateSubmissionHistoryService(
                    requisitionId,
                    req.user
                );

            return res.status(200).json({
                message:
                    "Historial del cargue de candidatos obtenido correctamente",
                history,
            });
        } catch (error) {
            return res.status(400).json({
                message:
                    error instanceof Error
                        ? error.message
                        : "Error al obtener el historial del cargue de candidatos",
            });
        }
    };

// Obtiene las fotografías históricas de los diferentes cargues.
export const getPersonnelCandidateSubmissionBatches =
    async (
        req: AuthRequest,
        res: Response
    ) => {
        try {
            if (!req.user) {
                return res.status(401).json({
                    message: "Usuario no autenticado",
                });
            }

            const requisitionId = Number(req.params.id);

            if (
                !Number.isInteger(requisitionId) ||
                requisitionId <= 0
            ) {
                return res.status(400).json({
                    message:
                        "El id de la requisición no es válido",
                });
            }

            const batches =
                await getPersonnelCandidateSubmissionBatchesService(
                    requisitionId,
                    req.user
                );

            return res.status(200).json({
                message:
                    "Historial de cargues obtenido correctamente",
                batches,
            });
        } catch (error) {
            return res.status(400).json({
                message:
                    error instanceof Error
                        ? error.message
                        : "Error al obtener el historial de cargues",
            });
        }
    };

// Cierra el proceso de cargue de candidatos de una requisición.
export const closePersonnelRequisitionCandidates =
    async (
        req: AuthRequest,
        res: Response
    ) => {
        try {
            if (!req.user) {
                return res.status(401).json({
                    message: "Usuario no autenticado",
                });
            }

            const requisitionId = Number(req.params.id);

            if (
                !Number.isInteger(requisitionId) ||
                requisitionId <= 0
            ) {
                return res.status(400).json({
                    message:
                        "El id de la requisición no es válido",
                });
            }

            const body = req.body ?? {};

            const lateReason =
                typeof body.lateReason === "string"
                    ? body.lateReason.trim()
                    : undefined;

            const requisition =
                await closePersonnelRequisitionCandidatesService(
                    requisitionId,
                    req.user,
                    lateReason
                );

            return res.status(200).json({
                message:
                    "Cargue de candidatos cerrado correctamente",
                requisition,
            });
        } catch (error) {
            return res.status(400).json({
                message:
                    error instanceof Error
                        ? error.message
                        : "Error al cerrar el cargue de candidatos",
            });
        }
    };

// Reabre el proceso de cargue de candidatos de una requisición.
export const reopenPersonnelRequisitionCandidates =
    async (
        req: AuthRequest,
        res: Response
    ) => {
        try {
            // Valida que exista un usuario autenticado.
            if (!req.user) {
                return res.status(401).json({
                    message: "Usuario no autenticado",
                });
            }

            const requisitionId = Number(req.params.id);

            // Valida que el id recibido sea un número entero válido.
            if (
                !Number.isInteger(requisitionId) ||
                requisitionId <= 0
            ) {
                return res.status(400).json({
                    message:
                        "El id de la requisición no es válido",
                });
            }

            const body = req.body ?? {};

            const reason =
                typeof body.reason === "string"
                    ? body.reason.trim()
                    : "";

            // Reabre el cargue de candidatos de la requisición.
            const requisition =
                await reopenPersonnelRequisitionCandidatesService(
                    requisitionId,
                    req.user,
                    reason
                );

            return res.status(200).json({
                message:
                    "Cargue de candidatos reabierto correctamente",
                requisition,
            });
        } catch (error) {
            return res.status(400).json({
                message:
                    error instanceof Error
                        ? error.message
                        : "Error al reabrir el cargue de candidatos",
            });
        }
    };

// Confirma la preselección de uno o varios candidatos.
export const preselectPersonnelRequisitionCandidates =
    async (
        req: AuthRequest,
        res: Response
    ) => {
        try {
            if (!req.user) {
                return res.status(401).json({
                    message: "Usuario no autenticado",
                });
            }

            const requisitionId = Number(req.params.id);

            if (
                !Number.isInteger(requisitionId) ||
                requisitionId <= 0
            ) {
                return res.status(400).json({
                    message:
                        "El id de la requisición no es válido",
                });
            }

            const body = req.body ?? {};

            const candidateIds = body.candidateIds;

            if (!Array.isArray(candidateIds)) {
                return res.status(400).json({
                    message:
                        "Debe enviar una lista de candidatos para preseleccionar",
                });
            }

            if (candidateIds.length === 0) {
                return res.status(400).json({
                    message:
                        "Debe seleccionar por lo menos un candidato",
                });
            }

            const normalizedCandidateIds =
                candidateIds.map((candidateId) =>
                    Number(candidateId)
                );

            const hasInvalidCandidateId =
                normalizedCandidateIds.some(
                    (candidateId) =>
                        !Number.isInteger(candidateId) ||
                        candidateId <= 0
                );

            if (hasInvalidCandidateId) {
                return res.status(400).json({
                    message:
                        "Uno o más ids de candidatos no son válidos",
                });
            }

            const candidates =
                await preselectPersonnelRequisitionCandidatesService(
                    requisitionId,
                    normalizedCandidateIds,
                    req.user
                );

            return res.status(200).json({
                message:
                    "Candidatos preseleccionados correctamente",
                candidates,
            });
        } catch (error) {
            return res.status(400).json({
                message:
                    error instanceof Error
                        ? error.message
                        : "Error al preseleccionar candidatos",
            });
        }
    };

// Elimina del servidor la hoja de vida de un candidato registrado.
const removeStoredCandidateFile = async (
    fileName: string
) => {
    const filePath = path.join(
        process.cwd(),
        "uploads",
        "human-talent",
        "candidates",
        fileName
    );

    try {
        await fs.unlink(filePath);
    } catch (error) {
        if (
            !(
                error instanceof Error &&
                "code" in error &&
                error.code === "ENOENT"
            )
        ) {
            console.error(
                "No se pudo eliminar la hoja de vida del candidato:",
                error
            );
        }
    }
};

// Elimina un candidato y su hoja de vida de una requisición.
export const deletePersonnelRequisitionCandidate =
    async (
        req: AuthRequest,
        res: Response
    ) => {
        try {
            if (!req.user) {
                return res.status(401).json({
                    message: "Usuario no autenticado",
                });
            }

            const requisitionId = Number(req.params.id);
            const candidateId = Number(
                req.params.candidateId
            );

            if (
                !Number.isInteger(requisitionId) ||
                requisitionId <= 0
            ) {
                return res.status(400).json({
                    message:
                        "El id de la requisición no es válido",
                });
            }

            if (
                !Number.isInteger(candidateId) ||
                candidateId <= 0
            ) {
                return res.status(400).json({
                    message:
                        "El id del candidato no es válido",
                });
            }

            const candidate =
                await deletePersonnelRequisitionCandidateService(
                    requisitionId,
                    candidateId,
                    req.user
                );

            await removeStoredCandidateFile(
                candidate.fileName
            );

            return res.status(200).json({
                message:
                    "Candidato eliminado correctamente",
                candidate,
            });
        } catch (error) {
            return res.status(400).json({
                message:
                    error instanceof Error
                        ? error.message
                        : "Error al eliminar el candidato",
            });
        }
    };

// Actualiza los datos o la hoja de vida de un candidato.
export const updatePersonnelRequisitionCandidate =
    async (
        req: AuthRequest,
        res: Response
    ) => {
        try {
            if (!req.user) {
                await removeUploadedCandidateFile(req.file);

                return res.status(401).json({
                    message: "Usuario no autenticado",
                });
            }

            const requisitionId = Number(req.params.id);
            const candidateId = Number(
                req.params.candidateId
            );

            if (
                !Number.isInteger(requisitionId) ||
                requisitionId <= 0
            ) {
                await removeUploadedCandidateFile(req.file);

                return res.status(400).json({
                    message:
                        "El id de la requisición no es válido",
                });
            }

            if (
                !Number.isInteger(candidateId) ||
                candidateId <= 0
            ) {
                await removeUploadedCandidateFile(req.file);

                return res.status(400).json({
                    message:
                        "El id del candidato no es válido",
                });
            }

            const body = req.body ?? {};

            const hasIdentificationTypeId =
                Object.prototype.hasOwnProperty.call(
                    body,
                    "identificationTypeId"
                );

            const hasIdentificationNumber =
                Object.prototype.hasOwnProperty.call(
                    body,
                    "identificationNumber"
                );

            const hasName =
                Object.prototype.hasOwnProperty.call(
                    body,
                    "name"
                );

            const hasObservation =
                Object.prototype.hasOwnProperty.call(
                    body,
                    "observation"
                );

            const hasFile = Boolean(req.file);

            if (
                !hasName &&
                !hasObservation &&
                !hasIdentificationTypeId &&
                !hasIdentificationNumber &&
                !hasFile
            ) {
                return res.status(400).json({
                    message:
                        "Debe enviar al menos un dato para actualizar",
                });
            }

                       // undefined = no se envió (no se modifica).
            // null = se envió vacío (se quita la identificación).
            const identificationTypeId =
                hasIdentificationTypeId
                    ? String(body.identificationTypeId ?? "").trim() !== ""
                        ? Number(body.identificationTypeId)
                        : null
                    : undefined;

            const identificationNumber =
                hasIdentificationNumber
                    ? typeof body.identificationNumber === "string" &&
                        body.identificationNumber.trim() !== ""
                        ? body.identificationNumber.trim()
                        : null
                    : undefined;

            const name =
                hasName &&
                    typeof body.name === "string"
                    ? body.name.trim()
                    : "";

            const observation =
                hasObservation &&
                    typeof body.observation === "string"
                    ? body.observation.trim()
                    : "";

                       // Si se envía un tipo con valor, debe ser un id válido.
            if (
                typeof identificationTypeId === "number" &&
                (
                    !Number.isInteger(identificationTypeId) ||
                    identificationTypeId <= 0
                )
            ) {
                await removeUploadedCandidateFile(req.file);

                return res.status(400).json({
                    message:
                        "El tipo de identificación no es válido",
                });
            }

                        // El número ya no es obligatorio: enviarlo vacío quita la identificación.
            // La regla de que tipo y número van juntos se valida en el servicio,
            // porque necesita los datos actuales del candidato.

            if (
                identificationNumber &&
                identificationNumber.length > 50
            ) {
                await removeUploadedCandidateFile(req.file);

                return res.status(400).json({
                    message:
                        "El número de identificación no puede superar los 50 caracteres",
                });
            }

            if (
                identificationNumber &&
                !containsOnlyNumbers(
                    identificationNumber
                )
            ) {
                await removeUploadedCandidateFile(req.file);

                return res.status(400).json({
                    message:
                        "El número de identificación solo puede contener números",
                });
            }

            if (hasName && !name) {
                await removeUploadedCandidateFile(req.file);

                return res.status(400).json({
                    message:
                        "El nombre del candidato es obligatorio",
                });
            }

            if (
                hasName &&
                name.length < 3
            ) {
                await removeUploadedCandidateFile(req.file);

                return res.status(400).json({
                    message:
                        "El nombre del candidato debe tener mínimo 3 caracteres",
                });
            }

            if (
                hasName &&
                name.length > 150
            ) {
                await removeUploadedCandidateFile(req.file);

                return res.status(400).json({
                    message:
                        "El nombre del candidato no puede superar los 150 caracteres",
                });
            }

            if (
                hasName &&
                !containsOnlyLetters(name)
            ) {
                await removeUploadedCandidateFile(req.file);

                return res.status(400).json({
                    message:
                        "El nombre del candidato solo puede contener letras",
                });
            }

            if (
                hasObservation &&
                observation.length > 500
            ) {
                await removeUploadedCandidateFile(req.file);

                return res.status(400).json({
                    message:
                        "La observación no puede superar los 500 caracteres",
                });
            }

            const updateData:
                UpdatePersonnelRequisitionCandidateData = {
                requisitionId,
                candidateId,
            };

            if (identificationTypeId !== undefined) {
                updateData.identificationTypeId =
                    identificationTypeId;
            }

            if (identificationNumber !== undefined) {
                updateData.identificationNumber =
                    identificationNumber;
            }

            if (hasName) {
                updateData.name = name;
            }

            if (hasObservation) {
                updateData.observation =
                    observation || null;
            }

            if (req.file) {
                updateData.originalName =
                    req.file.originalname;

                updateData.fileName =
                    req.file.filename;

                updateData.fileUrl =
                    `/uploads/human-talent/candidates/${req.file.filename}`;

                updateData.mimeType =
                    req.file.mimetype;

                updateData.fileSize =
                    req.file.size;
            }

            const result =
                await updatePersonnelRequisitionCandidateService(
                    updateData,
                    req.user
                );

            if (result.previousFileName) {
                await removeStoredCandidateFile(
                    result.previousFileName
                );
            }

            return res.status(200).json({
                message:
                    "Candidato actualizado correctamente",
                candidate: result.candidate,
            });
        } catch (error) {
            await removeUploadedCandidateFile(req.file);

            return res.status(400).json({
                message:
                    error instanceof Error
                        ? error.message
                        : "Error al actualizar el candidato",
            });
        }
    };