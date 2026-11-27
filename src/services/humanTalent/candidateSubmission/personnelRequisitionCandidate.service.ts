import prisma from "../../../config/client.js";

import type {
    CreatePersonnelRequisitionCandidateData,
    PersonnelCandidateAuthenticatedUser,
    UpdatePersonnelRequisitionCandidateData,
} from "../../../interfaces/humanTalent/candidateSubmission/personnelRequisitionCandidate.interface.js";

import {
    validatePersonnelCandidateManager
} from "../../../helpers/humanTalent/candidateSubmission/personnelCandidateManager.helper.js";
import {
    getRequisitionOwnerUserId,
    isRequisitionOwner,
} from "../../../helpers/humanTalent/requisitions/requisitionOwner.helper.js";

import {
    notifyCandidatesPreselectedService,
    notifyCandidatesReopenedService,
    notifyCandidatesUploadedService,
} from "../../notifications/humanTalent/humanTalentNotification.service.js";
import { getPersonnelRequisitionByIdService } from "../requisitions/personnelRequisition.service.js";

import {
    createAuditLog,
    shortenAuditText,
    toAuditActor,
} from "../../../helpers/audit/auditLog.helper.js";

import {
    AUDIT_ACTIONS,
    AUDIT_MODULES,
} from "../../../constants/audit/auditLog.constants.js";

// Registra un candidato y su hoja de vida.
export const createPersonnelRequisitionCandidateService = async (
    data: CreatePersonnelRequisitionCandidateData,
    authenticatedUser: PersonnelCandidateAuthenticatedUser
) => {
    await validatePersonnelCandidateManager(
        prisma,
        authenticatedUser.id
    );

    const requisition =
        await prisma.personnelRequisition.findUnique({
            where: {
                id: data.requisitionId,
            },
            select: {
                id: true,
                status: true,
                candidateSubmissionStatus: true,
                _count: {
                    select: {
                        candidates: true,
                    },
                },
            },
        });

    if (!requisition) {
        throw new Error(
            "La requisición de personal no existe"
        );
    }

    if (requisition.status !== "APROBADA") {
        throw new Error(
            "Solo se pueden cargar candidatos en una requisición aprobada"
        );
    }

    if (
        requisition.candidateSubmissionStatus ===
        "NO_INICIADA"
    ) {
        throw new Error(
            "El cargue de candidatos todavía no está habilitado"
        );
    }

    if (
        requisition.candidateSubmissionStatus ===
        "CERRADA"
    ) {
        throw new Error(
            "El cargue de candidatos ya fue cerrado"
        );
    }

    if (requisition._count.candidates >= 10) {
        throw new Error(
            "La requisición ya tiene el máximo de 10 candidatos"
        );
    }

       // Si se envía el tipo de identificación, debe existir y estar activo.
    if (data.identificationTypeId !== null) {
        const identificationType =
            await prisma.identificationType.findFirst({
                where: {
                    id: data.identificationTypeId,
                    isActive: true,
                },
                select: {
                    id: true,
                },
            });

        if (!identificationType) {
            throw new Error(
                "El tipo de identificación no existe o está inactivo"
            );
        }
    }

        // Solo se puede detectar un candidato repetido cuando tiene identificación.
    if (
        data.identificationTypeId !== null &&
        data.identificationNumber !== null
    ) {
        const existingCandidate =
            await prisma.personnelRequisitionCandidate.findFirst({
                where: {
                    requisitionId: data.requisitionId,
                    identificationTypeId:
                        data.identificationTypeId,
                    identificationNumber:
                        data.identificationNumber,
                },
                select: {
                    id: true,
                },
            });

        if (existingCandidate) {
            throw new Error(
                "Ya existe un candidato con esta identificación en la requisición"
            );
        }
    }

    const candidate = await prisma.$transaction(async (tx) => {
        const createdCandidate =
            await tx.personnelRequisitionCandidate.create({
                data: {
                    requisitionId: data.requisitionId,

                    identificationTypeId:
                        data.identificationTypeId,

                    identificationNumber:
                        data.identificationNumber,

                    name: data.name,
                    observation: data.observation,

                    originalName: data.originalName,
                    fileName: data.fileName,
                    fileUrl: data.fileUrl,
                    mimeType: data.mimeType,
                    fileSize: data.fileSize,

                    uploadedById: authenticatedUser.id,
                },

                select: {
                    id: true,
                    requisitionId: true,

                    identificationTypeId: true,
                    identificationNumber: true,

                    name: true,
                    observation: true,

                    originalName: true,
                    fileName: true,
                    fileUrl: true,
                    mimeType: true,
                    fileSize: true,

                    uploadedById: true,

                    createdAt: true,
                    updatedAt: true,

                    identificationType: {
                        select: {
                            id: true,
                            code: true,
                            name: true,
                        },
                    },

                    uploadedBy: {
                        select: {
                            id: true,
                            name: true,
                            email: true,
                            role: true,
                        },
                    },
                },
            });

        // Registra el cargue del candidato en la auditoría.
        await createAuditLog(tx, {
            actor: toAuditActor(authenticatedUser),
            module: AUDIT_MODULES.HUMAN_TALENT,
            action: AUDIT_ACTIONS.CANDIDATE_UPLOADED,
            entityType: "PersonnelRequisitionCandidate",
            entityId: createdCandidate.id,
            description: `Requisición #${data.requisitionId} – ${createdCandidate.name}`,
        });

        return createdCandidate;
    });

    return candidate;
};

// Obtiene los candidatos registrados en una requisición de personal.
export const getPersonnelRequisitionCandidatesService = async (
    requisitionId: number,
    authenticatedUser: PersonnelCandidateAuthenticatedUser
) => {
    const requisition =
        await prisma.personnelRequisition.findUnique({
            where: {
                id: requisitionId,
            },
            select: {
                id: true,
                candidateSubmissionStatus: true,
            },
        });

    if (!requisition) {
        throw new Error(
            "La requisición de personal no existe"
        );
    }

    if (
        requisition.candidateSubmissionStatus ===
        "NO_INICIADA"
    ) {
        throw new Error(
            "El cargue de candidatos todavía no está habilitado"
        );
    }

    // Verifica si el usuario autenticado tiene activo
    // el cargo de Analista de Talento Humano.
    const candidateManagerAssignment =
        await prisma.userPositionAssignment.findFirst({
            where: {
                userId: authenticatedUser.id,
                isActive: true,

                position: {
                    is: {
                        code: "DPC-TH-0118",
                        isActive: true,
                    },
                },
            },
            select: {
                id: true,
            },
        });

    const isCandidateManager =
        Boolean(candidateManagerAssignment);

    // Mientras el cargue está abierto, solamente el
    // Analista de Talento Humano puede consultar candidatos.
    if (
        requisition.candidateSubmissionStatus ===
        "ABIERTA" &&
        !isCandidateManager
    ) {
        throw new Error(
            "Solo el Analista de Talento Humano activo puede gestionar los candidatos"
        );
    }

    // Cuando el cargue está cerrado, se aplican los permisos
    // generales del detalle de la requisición.
    if (
        requisition.candidateSubmissionStatus ===
        "CERRADA"
    ) {
        await getPersonnelRequisitionByIdService(
            requisitionId,
            authenticatedUser
        );
    }

    const candidates =
        await prisma.personnelRequisitionCandidate.findMany({
            where: {
                requisitionId,
            },
            select: {
                id: true,
                requisitionId: true,
                identificationTypeId: true,
                identificationNumber: true,

                identificationType: {
                    select: {
                        id: true,
                        code: true,
                        name: true,
                    },
                },

                name: true,
                observation: true,
                originalName: true,
                fileName: true,
                fileUrl: true,
                mimeType: true,
                fileSize: true,
                uploadedById: true,

                isPreselected: true,
                preselectedAt: true,
                preselectedById: true,

                createdAt: true,
                updatedAt: true,

                uploadedBy: {
                    select: {
                        id: true,
                        name: true,
                        email: true,
                        role: true,
                    },
                },

                preselectedBy: {
                    select: {
                        id: true,
                        name: true,
                        email: true,
                    },
                },

            },
            orderBy: {
                createdAt: "asc",
            },
        });

    return {
        candidates,
        isCandidateManager,
    };
};

// Obtiene el historial de reaperturas y cierres posteriores del cargue.
export const getPersonnelCandidateSubmissionHistoryService = async (
    requisitionId: number,
    authenticatedUser: PersonnelCandidateAuthenticatedUser
) => {
    const requisition =
        await prisma.personnelRequisition.findUnique({
            where: {
                id: requisitionId,
            },
            select: {
                id: true,
                candidateSubmissionStatus: true,
            },
        });

    if (!requisition) {
        throw new Error(
            "La requisición de personal no existe"
        );
    }

    if (
        requisition.candidateSubmissionStatus ===
        "NO_INICIADA"
    ) {
        throw new Error(
            "El cargue de candidatos todavía no está habilitado"
        );
    }

    // Verifica si el usuario es el Analista de Talento Humano activo.
    const candidateManagerAssignment =
        await prisma.userPositionAssignment.findFirst({
            where: {
                userId: authenticatedUser.id,
                isActive: true,
                position: {
                    is: {
                        code: "DPC-TH-0118",
                        isActive: true,
                    },
                },
            },
            select: {
                id: true,
            },
        });

    // Si no es el Analista, valida los permisos generales de la requisición.
    if (!candidateManagerAssignment) {
        await getPersonnelRequisitionByIdService(
            requisitionId,
            authenticatedUser
        );
    }

    const history =
        await prisma.personnelCandidateSubmissionHistory.findMany({
            where: {
                requisitionId,
            },
            select: {
                id: true,
                requisitionId: true,
                action: true,
                reason: true,
                performedById: true,
                performedAt: true,

                performedBy: {
                    select: {
                        id: true,
                        name: true,
                        email: true,
                        role: true,
                    },
                },
            },
            orderBy: [
                {
                    performedAt: "asc",
                },
                {
                    id: "asc",
                },
            ],
        });

    return history;
};

// Obtiene las fotografías históricas de los diferentes cargues.
export const getPersonnelCandidateSubmissionBatchesService =
    async (
        requisitionId: number,
        authenticatedUser: PersonnelCandidateAuthenticatedUser
    ) => {
        const requisition =
            await prisma.personnelRequisition.findUnique({
                where: {
                    id: requisitionId,
                },
                select: {
                    id: true,
                    candidateSubmissionStatus: true,
                },
            });

        if (!requisition) {
            throw new Error(
                "La requisición de personal no existe"
            );
        }

        if (
            requisition.candidateSubmissionStatus ===
            "NO_INICIADA"
        ) {
            throw new Error(
                "El cargue de candidatos todavía no está habilitado"
            );
        }

        const candidateManagerAssignment =
            await prisma.userPositionAssignment.findFirst({
                where: {
                    userId: authenticatedUser.id,
                    isActive: true,

                    position: {
                        is: {
                            code: "DPC-TH-0118",
                            isActive: true,
                        },
                    },
                },
                select: {
                    id: true,
                },
            });

        // Si no es Analista de Talento Humano,
        // valida los permisos generales de la requisición.
        if (!candidateManagerAssignment) {
            await getPersonnelRequisitionByIdService(
                requisitionId,
                authenticatedUser
            );
        }

        const batches =
            await prisma.personnelCandidateSubmissionBatch.findMany({
                where: {
                    requisitionId,
                },

                select: {
                    id: true,
                    requisitionId: true,
                    submissionNumber: true,
                    closedById: true,
                    closedAt: true,

                    closedBy: {
                        select: {
                            id: true,
                            name: true,
                            email: true,
                        },
                    },

                    candidates: {
                        select: {
                            id: true,
                            itemNumber: true,
                            candidateId: true,
                            candidateName: true,
                            identificationTypeCode: true,
                            identificationNumber: true,
                        },

                        orderBy: {
                            itemNumber: "asc",
                        },
                    },
                },

                orderBy: {
                    submissionNumber: "asc",
                },
            });

        return batches;
    };

// Cierra el proceso de cargue de candidatos de una requisición.
export const closePersonnelRequisitionCandidatesService = async (
    requisitionId: number,
    authenticatedUser: PersonnelCandidateAuthenticatedUser,
    lateReason?: string
) => {
    await validatePersonnelCandidateManager(
        prisma,
        authenticatedUser.id
    );

    const requisition =
        await prisma.personnelRequisition.findUnique({
            where: {
                id: requisitionId,
            },
            select: {
                id: true,
                status: true,
                createdById: true,
                ownerPositionId: true,
                candidateSubmissionStatus: true,
                candidateSubmissionDeadlineAt: true,
                candidateSubmissionClosedAt: true,
                candidateSubmissionLateReason: true,

                position: {
                    select: {
                        name: true,
                    },
                },

                _count: {
                    select: {
                        candidates: true,
                    },
                },
            },
        });

    if (!requisition) {
        throw new Error(
            "La requisición de personal no existe"
        );
    }

    if (requisition.status !== "APROBADA") {
        throw new Error(
            "Solo se puede cerrar el cargue de una requisición aprobada"
        );
    }

    if (
        requisition.candidateSubmissionStatus ===
        "NO_INICIADA"
    ) {
        throw new Error(
            "El cargue de candidatos todavía no está habilitado"
        );
    }

    if (
        requisition.candidateSubmissionStatus ===
        "CERRADA"
    ) {
        throw new Error(
            "El cargue de candidatos ya fue cerrado"
        );
    }

    if (requisition._count.candidates === 0) {
        throw new Error(
            "Debe registrar por lo menos un candidato antes de cerrar el cargue"
        );
    }

    const closedAt = new Date();

    // Si todavía no existe fecha de cierre, esta es la primera entrega.
    const isFirstClosure =
        requisition.candidateSubmissionClosedAt === null;

    const isLateFirstClosure =
        isFirstClosure &&
        requisition.candidateSubmissionDeadlineAt !== null &&
        closedAt > requisition.candidateSubmissionDeadlineAt;

    const cleanLateReason =
        lateReason?.trim() || null;

    if (
        isLateFirstClosure &&
        cleanLateReason &&
        cleanLateReason.length < 3
    ) {
        throw new Error(
            "El motivo del retraso debe tener mínimo 3 caracteres"
        );
    }

    if (
        isLateFirstClosure &&
        cleanLateReason &&
        cleanLateReason.length > 500
    ) {
        throw new Error(
            "El motivo del retraso no puede superar los 500 caracteres"
        );
    }

    // Si la primera entrega está vencida, exige justificación.
    if (isLateFirstClosure && !cleanLateReason) {
        throw new Error(
            "Debe indicar el motivo del retraso para cerrar el cargue de candidatos"
        );
    }

    const updatedRequisition =
        await prisma.$transaction(async (tx) => {
            // Obtiene la fotografía completa de los candidatos
            // existentes al momento exacto del cierre.
            const candidatesAtClosure =
                await tx.personnelRequisitionCandidate.findMany({
                    where: {
                        requisitionId,
                    },
                    select: {
                        id: true,
                        name: true,
                        identificationNumber: true,

                        identificationType: {
                            select: {
                                code: true,
                            },
                        },
                    },
                    orderBy: [
                        {
                            createdAt: "asc",
                        },
                        {
                            id: "asc",
                        },
                    ],
                });

            if (candidatesAtClosure.length === 0) {
                throw new Error(
                    "Debe registrar por lo menos un candidato antes de cerrar el cargue"
                );
            }

            // Obtiene el último número de cargue registrado
            // para generar el siguiente consecutivo.
            const lastSubmissionBatch =
                await tx.personnelCandidateSubmissionBatch.findFirst({
                    where: {
                        requisitionId,
                    },
                    select: {
                        submissionNumber: true,
                    },
                    orderBy: {
                        submissionNumber: "desc",
                    },
                });

            const submissionNumber =
                (lastSubmissionBatch?.submissionNumber ?? 0) + 1;

            const updated =
                await tx.personnelRequisition.update({
                    where: {
                        id: requisitionId,
                    },
                    data: {
                        candidateSubmissionStatus: "CERRADA",

                        // Conserva siempre la fecha del primer cierre.
                        candidateSubmissionClosedAt:
                            requisition.candidateSubmissionClosedAt ??
                            closedAt,

                        // Solo registra justificación si el primer cierre fue tardío.
                        candidateSubmissionLateReason:
                            isLateFirstClosure
                                ? cleanLateReason
                                : requisition.candidateSubmissionLateReason,
                    },
                    select: {
                        id: true,
                        status: true,
                        candidateSubmissionStatus: true,
                        candidateSubmissionClosedAt: true,
                        candidateSubmissionDeadlineAt: true,
                        candidateSubmissionLateReason: true,
                        updatedAt: true,

                        _count: {
                            select: {
                                candidates: true,
                            },
                        },
                    },
                });

            // Solo registra en el historial de movimientos
            // los cierres posteriores a una reapertura.
            if (!isFirstClosure) {
                await tx.personnelCandidateSubmissionHistory.create({
                    data: {
                        requisitionId,
                        action: "CIERRE",
                        reason: null,
                        performedById: authenticatedUser.id,
                        performedAt: closedAt,
                    },
                });
            }

            // Crea la fotografía histórica correspondiente
            // a este cierre: Cargue 1, Cargue 2, Cargue 3...
            await tx.personnelCandidateSubmissionBatch.create({
                data: {
                    requisitionId,
                    submissionNumber,
                    closedById: authenticatedUser.id,
                    closedAt,

                    candidates: {
                        create: candidatesAtClosure.map(
                            (candidate, index) => ({
                                itemNumber: index + 1,

                                candidateId: candidate.id,

                                candidateName:
                                    candidate.name,

                                identificationTypeCode:
                                    candidate.identificationType?.code ?? null,

                                identificationNumber:
                                    candidate.identificationNumber,
                            })
                        ),
                    },
                },
            });

            // Registra el cierre en la auditoría.
            const lateReasonText =
                isLateFirstClosure && cleanLateReason
                    ? `. Motivo del retraso: ${shortenAuditText(cleanLateReason)}`
                    : "";

            await createAuditLog(tx, {
                actor: toAuditActor(authenticatedUser),
                module: AUDIT_MODULES.HUMAN_TALENT,
                action: AUDIT_ACTIONS.CANDIDATE_SUBMISSION_CLOSED,
                entityType: "PersonnelRequisition",
                entityId: requisitionId,
                description: `Requisición #${requisitionId} – cerró la recepción de candidatos (cargue ${submissionNumber}, ${candidatesAtClosure.length} ${candidatesAtClosure.length === 1 ? "candidato" : "candidatos"})${lateReasonText}`,
            });

            return updated;
        });

    // Notifica al responsable actual de la requisición.
    const ownerUserId =
        await getRequisitionOwnerUserId(
            prisma,
            requisition
        );

    if (ownerUserId !== null) {
        await notifyCandidatesUploadedService(
            ownerUserId,
            requisition.id,
            requisition.position.name
        );
    }

    return updatedRequisition;
};

// Reabre el proceso de cargue de candidatos de una requisición.
export const reopenPersonnelRequisitionCandidatesService = async (
    requisitionId: number,
    authenticatedUser: PersonnelCandidateAuthenticatedUser,
    reason: string
) => {
    await validatePersonnelCandidateManager(
        prisma,
        authenticatedUser.id
    );

    const requisition =
        await prisma.personnelRequisition.findUnique({
            where: {
                id: requisitionId,
            },
            select: {
                id: true,
                status: true,
                createdById: true,
                ownerPositionId: true,
                candidateSubmissionStatus: true,

                position: {
                    select: {
                        name: true,
                    },
                },
            },
        });

    if (!requisition) {
        throw new Error(
            "La requisición de personal no existe"
        );
    }

    // Solo las requisiciones aprobadas pueden tener
    // nuevamente habilitado el cargue de candidatos.
    if (requisition.status !== "APROBADA") {
        throw new Error(
            "Solo se puede reabrir el cargue de una requisición aprobada"
        );
    }

    // El cargue debe haber sido habilitado previamente.
    if (
        requisition.candidateSubmissionStatus ===
        "NO_INICIADA"
    ) {
        throw new Error(
            "El cargue de candidatos todavía no está habilitado"
        );
    }

    // Evita intentar reabrir un cargue que ya se encuentra abierto.
    if (
        requisition.candidateSubmissionStatus ===
        "ABIERTA"
    ) {
        throw new Error(
            "El cargue de candidatos ya se encuentra abierto"
        );
    }

    const cleanReason = reason?.trim();

    if (!cleanReason) {
        throw new Error(
            "Debe indicar el motivo para reabrir el cargue de candidatos"
        );
    }

    if (cleanReason.length < 3) {
        throw new Error(
            "El motivo de reapertura debe tener mínimo 3 caracteres"
        );
    }

    if (cleanReason.length > 500) {
        throw new Error(
            "El motivo de reapertura no puede superar los 500 caracteres"
        );
    }

    const reopenedAt = new Date();

    const updatedRequisition =
        await prisma.$transaction(async (tx) => {
            const updated =
                await tx.personnelRequisition.update({
                    where: {
                        id: requisitionId,
                    },
                    data: {
                        candidateSubmissionStatus: "ABIERTA",
                    },
                    select: {
                        id: true,
                        status: true,
                        candidateSubmissionStatus: true,
                        candidateSubmissionClosedAt: true,
                        updatedAt: true,

                        _count: {
                            select: {
                                candidates: true,
                            },
                        },
                    },
                });

            // Guarda esta reapertura como un registro independiente.
            await tx.personnelCandidateSubmissionHistory.create({
                data: {
                    requisitionId,
                    action: "REAPERTURA",
                    reason: cleanReason,
                    performedById: authenticatedUser.id,
                    performedAt: reopenedAt,
                },
            });

            // Registra la reapertura en la auditoría.
            await createAuditLog(tx, {
                actor: toAuditActor(authenticatedUser),
                module: AUDIT_MODULES.HUMAN_TALENT,
                action: AUDIT_ACTIONS.CANDIDATE_SUBMISSION_REOPENED,
                entityType: "PersonnelRequisition",
                entityId: requisitionId,
                description: `Requisición #${requisitionId} – reabrió la recepción de candidatos. Motivo: ${shortenAuditText(cleanReason)}`,
            });

            return updated;
        });

    // Notifica al responsable actual de la requisición,
    // el mismo que recibe la notificación cuando el cargue es cerrado.
    const ownerUserId =
        await getRequisitionOwnerUserId(
            prisma,
            requisition
        );

    if (ownerUserId !== null) {
        await notifyCandidatesReopenedService(
            ownerUserId,
            requisition.id,
            requisition.position.name
        );
    }

    return updatedRequisition;
};



// Elimina un candidato registrado en una requisición de personal.
export const deletePersonnelRequisitionCandidateService =
    async (
        requisitionId: number,
        candidateId: number,
        authenticatedUser: PersonnelCandidateAuthenticatedUser
    ) => {
        await validatePersonnelCandidateManager(
            prisma,
            authenticatedUser.id
        );

        const requisition =
            await prisma.personnelRequisition.findUnique({
                where: {
                    id: requisitionId,
                },
                select: {
                    id: true,
                    status: true,
                    candidateSubmissionStatus: true,
                },
            });

        if (!requisition) {
            throw new Error(
                "La requisición de personal no existe"
            );
        }

        if (requisition.status !== "APROBADA") {
            throw new Error(
                "Solo se pueden eliminar candidatos de una requisición aprobada"
            );
        }

        if (
            requisition.candidateSubmissionStatus ===
            "NO_INICIADA"
        ) {
            throw new Error(
                "El cargue de candidatos todavía no está habilitado"
            );
        }

        if (
            requisition.candidateSubmissionStatus ===
            "CERRADA"
        ) {
            throw new Error(
                "No se pueden eliminar candidatos porque el cargue ya fue cerrado"
            );
        }

        const candidate =
            await prisma.personnelRequisitionCandidate.findFirst({
                where: {
                    id: candidateId,
                    requisitionId,
                },
                select: {
                    id: true,
                    requisitionId: true,
                    name: true,
                    originalName: true,
                    fileName: true,
                    fileUrl: true,
                    isPreselected: true,
                },
            });

        if (!candidate) {
            throw new Error(
                "El candidato no existe o no pertenece a esta requisición"
            );
        }

        if (candidate.isPreselected) {
            throw new Error(
                "No se puede eliminar el candidato porque ya fue preseleccionado"
            );
        }

        await prisma.$transaction(async (tx) => {
            await tx.personnelRequisitionCandidate.delete({
                where: {
                    id: candidate.id,
                },
            });

            // Registra la eliminación en la auditoría.
            await createAuditLog(tx, {
                actor: toAuditActor(authenticatedUser),
                module: AUDIT_MODULES.HUMAN_TALENT,
                action: AUDIT_ACTIONS.CANDIDATE_DELETED,
                entityType: "PersonnelRequisitionCandidate",
                entityId: candidate.id,
                description: `Requisición #${requisitionId} – ${candidate.name}`,
            });
        });

        return candidate;
    };

// Actualiza los datos o la hoja de vida de un candidato.
export const updatePersonnelRequisitionCandidateService =
    async (
        data: UpdatePersonnelRequisitionCandidateData,
        authenticatedUser: PersonnelCandidateAuthenticatedUser
    ) => {
        await validatePersonnelCandidateManager(
            prisma,
            authenticatedUser.id
        );

        const requisition =
            await prisma.personnelRequisition.findUnique({
                where: {
                    id: data.requisitionId,
                },
                select: {
                    id: true,
                    status: true,
                    candidateSubmissionStatus: true,
                },
            });

        if (!requisition) {
            throw new Error(
                "La requisición de personal no existe"
            );
        }

        if (requisition.status !== "APROBADA") {
            throw new Error(
                "Solo se pueden actualizar candidatos de una requisición aprobada"
            );
        }

        if (
            requisition.candidateSubmissionStatus ===
            "NO_INICIADA"
        ) {
            throw new Error(
                "El cargue de candidatos todavía no está habilitado"
            );
        }

        if (
            requisition.candidateSubmissionStatus ===
            "CERRADA"
        ) {
            throw new Error(
                "No se pueden actualizar candidatos porque el cargue ya fue cerrado"
            );
        }

        const currentCandidate =
            await prisma.personnelRequisitionCandidate.findFirst({
                where: {
                    id: data.candidateId,
                    requisitionId: data.requisitionId,
                },
                select: {
                    id: true,
                    name: true,
                    fileName: true,
                    identificationTypeId: true,
                    identificationNumber: true,
                    isPreselected: true,
                },
            });

        if (!currentCandidate) {
            throw new Error(
                "El candidato no existe o no pertenece a esta requisición"
            );
        }

        if (currentCandidate.isPreselected) {
            throw new Error(
                "No se puede actualizar el candidato porque ya fue preseleccionado"
            );
        }

        const newFileName = data.fileName;

        if (
            data.name === undefined &&
            data.observation === undefined &&
            data.identificationTypeId === undefined &&
            data.identificationNumber === undefined &&
            newFileName === undefined
        ) {
            throw new Error(
                "Debe enviar al menos un dato para actualizar"
            );
        }

        const updateData: {
            identificationTypeId?: number | null;
            identificationNumber?: string | null;
            name?: string;
            observation?: string | null;
            originalName?: string;
            fileName?: string;
            fileUrl?: string;
            mimeType?: string;
            fileSize?: number;
        } = {};

               if (data.identificationTypeId !== undefined) {
            // Si se envía un tipo con valor, debe existir y estar activo.
            // Si llega null, se quita el tipo de identificación.
            if (data.identificationTypeId !== null) {
                const identificationType =
                    await prisma.identificationType.findFirst({
                        where: {
                            id: data.identificationTypeId,
                            isActive: true,
                        },
                        select: {
                            id: true,
                        },
                    });

                if (!identificationType) {
                    throw new Error(
                        "El tipo de identificación no existe o está inactivo"
                    );
                }
            }

            updateData.identificationTypeId =
                data.identificationTypeId;
        }
        if (data.identificationNumber !== undefined) {
            updateData.identificationNumber =
                data.identificationNumber;
        }

        if (
            data.identificationTypeId !== undefined ||
            data.identificationNumber !== undefined
        ) {
            // Valores con los que quedará el candidato.
            // Se usa el actual solo cuando el campo no se envió (undefined);
            // null significa que se quita la identificación.
            const finalIdentificationTypeId =
                data.identificationTypeId !== undefined
                    ? data.identificationTypeId
                    : currentCandidate.identificationTypeId;

            const finalIdentificationNumber =
                data.identificationNumber !== undefined
                    ? data.identificationNumber
                    : currentCandidate.identificationNumber;

            // La identificación es opcional, pero el tipo y el número van juntos.
            if (
                (finalIdentificationTypeId === null) !==
                (finalIdentificationNumber === null)
            ) {
                throw new Error(
                    "El tipo y el número de identificación deben registrarse juntos"
                );
            }

            // Solo se puede detectar un candidato repetido cuando tiene identificación.
            if (
                finalIdentificationTypeId !== null &&
                finalIdentificationNumber !== null
            ) {
                const duplicateCandidate =
                    await prisma.personnelRequisitionCandidate.findFirst({
                        where: {
                            requisitionId: data.requisitionId,
                            identificationTypeId:
                                finalIdentificationTypeId,
                            identificationNumber:
                                finalIdentificationNumber,

                            NOT: {
                                id: currentCandidate.id,
                            },
                        },
                        select: {
                            id: true,
                        },
                    });

                if (duplicateCandidate) {
                    throw new Error(
                        "Ya existe un candidato con esta identificación en la requisición"
                    );
                }
            }
        }

        if (data.name !== undefined) {
            updateData.name = data.name;
        }

        if (data.observation !== undefined) {
            updateData.observation =
                data.observation;
        }

        if (newFileName !== undefined) {
            const newOriginalName =
                data.originalName;

            const newFileUrl =
                data.fileUrl;

            const newMimeType =
                data.mimeType;

            const newFileSize =
                data.fileSize;

            if (
                newOriginalName === undefined ||
                newFileUrl === undefined ||
                newMimeType === undefined ||
                newFileSize === undefined
            ) {
                throw new Error(
                    "La información de la nueva hoja de vida está incompleta"
                );
            }

            updateData.originalName =
                newOriginalName;

            updateData.fileName =
                newFileName;

            updateData.fileUrl =
                newFileUrl;

            updateData.mimeType =
                newMimeType;

            updateData.fileSize =
                newFileSize;
        }

        const updatedCandidate = await prisma.$transaction(async (tx) => {
            const candidateAfterUpdate =
                await tx.personnelRequisitionCandidate.update({
                    where: {
                        id: currentCandidate.id,
                    },
                    data: updateData,
                    select: {
                        id: true,
                        requisitionId: true,

                        identificationTypeId: true,
                        identificationNumber: true,

                        identificationType: {
                            select: {
                                id: true,
                                code: true,
                                name: true,
                            },
                        },

                        name: true,
                        observation: true,
                        originalName: true,
                        fileName: true,
                        fileUrl: true,
                        mimeType: true,
                        fileSize: true,
                        uploadedById: true,
                        createdAt: true,
                        updatedAt: true,
                        uploadedBy: {
                            select: {
                                id: true,
                                name: true,
                                email: true,
                                role: true,
                            },
                        },
                    },
                });

            // Registra la actualización en la auditoría.
            const nameText =
                currentCandidate.name !== candidateAfterUpdate.name
                    ? `${currentCandidate.name} → ${candidateAfterUpdate.name}`
                    : candidateAfterUpdate.name;

            const resumeText =
                newFileName !== undefined
                    ? " (actualizó la hoja de vida)"
                    : "";

            await createAuditLog(tx, {
                actor: toAuditActor(authenticatedUser),
                module: AUDIT_MODULES.HUMAN_TALENT,
                action: AUDIT_ACTIONS.CANDIDATE_UPDATED,
                entityType: "PersonnelRequisitionCandidate",
                entityId: currentCandidate.id,
                description: `Requisición #${data.requisitionId} – ${nameText}${resumeText}`,
            });

            return candidateAfterUpdate;
        });

        return {
            candidate: updatedCandidate,

            // Se devuelve para eliminar el archivo anterior.
            previousFileName:
                newFileName !== undefined
                    ? currentCandidate.fileName
                    : null,
        };
    };

// Confirma la preselección de uno o varios candidatos.
export const preselectPersonnelRequisitionCandidatesService =
    async (
        requisitionId: number,
        candidateIds: number[],
        authenticatedUser: PersonnelCandidateAuthenticatedUser
    ) => {
        const uniqueCandidateIds = [
            ...new Set(candidateIds),
        ];

        if (uniqueCandidateIds.length === 0) {
            throw new Error(
                "Debe seleccionar por lo menos un candidato"
            );
        }

        const requisition =
            await prisma.personnelRequisition.findUnique({
                where: {
                    id: requisitionId,
                },
                select: {
                    id: true,
                    status: true,
                    createdById: true,
                    ownerPositionId: true,
                    candidateSubmissionStatus: true,

                    position: {
                        select: {
                            name: true,
                        },
                    },
                },
            });

        if (!requisition) {
            throw new Error(
                "La requisición de personal no existe"
            );
        }

        if (requisition.status !== "APROBADA") {
            throw new Error(
                "Solo se pueden preseleccionar candidatos de una requisición aprobada"
            );
        }

        if (
            requisition.candidateSubmissionStatus !==
            "CERRADA"
        ) {
            throw new Error(
                "La preselección solo puede realizarse cuando el cargue de candidatos está cerrado"
            );
        }

        // Solo el responsable actual de la requisición
        // (quien tiene hoy el cargo responsable) puede confirmar la preselección.
        const canPreselect =
            await isRequisitionOwner(
                prisma,
                authenticatedUser.id,
                requisition
            );

        if (!canPreselect) {
            throw new Error(
                "Solo el responsable de la requisición puede preseleccionar candidatos"
            );
        }

        const candidates =
            await prisma.personnelRequisitionCandidate.findMany({
                where: {
                    requisitionId,
                    id: {
                        in: uniqueCandidateIds,
                    },
                },
                select: {
                    id: true,
                    name: true,
                    isPreselected: true,
                },
            });

        if (
            candidates.length !==
            uniqueCandidateIds.length
        ) {
            throw new Error(
                "Uno o más candidatos no existen o no pertenecen a esta requisición"
            );
        }

        const alreadyPreselected =
            candidates.filter(
                (candidate) =>
                    candidate.isPreselected
            );

        if (alreadyPreselected.length > 0) {
            throw new Error(
                "Uno o más candidatos ya fueron preseleccionados"
            );
        }

        const preselectedAt = new Date();

        await prisma.$transaction(async (tx) => {
            await tx.personnelRequisitionCandidate.updateMany({
                where: {
                    requisitionId,
                    id: {
                        in: uniqueCandidateIds,
                    },
                    isPreselected: false,
                },
                data: {
                    isPreselected: true,
                    preselectedAt,
                    preselectedById:
                        authenticatedUser.id,
                },
            });

            // Registra la preselección en la auditoría.
            const candidateNames =
                candidates
                    .map((candidate) => candidate.name)
                    .join(", ");

            await createAuditLog(tx, {
                actor: toAuditActor(authenticatedUser),
                module: AUDIT_MODULES.HUMAN_TALENT,
                action: AUDIT_ACTIONS.CANDIDATES_PRESELECTED,
                entityType: "PersonnelRequisition",
                entityId: requisitionId,
                description: `Requisición #${requisitionId} – ${candidates.length} ${candidates.length === 1 ? "candidato preseleccionado" : "candidatos preseleccionados"}: ${shortenAuditText(candidateNames, 300)}`,
            });
        });

        const preselectedCandidates =
            await prisma.personnelRequisitionCandidate.findMany({
                where: {
                    requisitionId,
                    id: {
                        in: uniqueCandidateIds,
                    },
                },
                select: {
                    id: true,
                    requisitionId: true,
                    name: true,
                    identificationNumber: true,
                    isPreselected: true,
                    preselectedAt: true,
                    preselectedById: true,

                    identificationType: {
                        select: {
                            id: true,
                            code: true,
                            name: true,
                        },
                    },

                    preselectedBy: {
                        select: {
                            id: true,
                            name: true,
                            email: true,
                        },
                    },
                },
                orderBy: {
                    createdAt: "asc",
                },
            });

        // Busca al Analista de Talento Humano activo.
        const activeHumanTalentAssistant =
            await prisma.userPositionAssignment.findFirst({
                where: {
                    isActive: true,
                    endDate: null,

                    position: {
                        is: {
                            code: "DPC-TH-0118",
                            isActive: true,
                        },
                    },
                },
                select: {
                    userId: true,
                },
                orderBy: {
                    startDate: "desc",
                },
            });

        // Si existe un Analista activo, le notifica la nueva preselección.
        if (activeHumanTalentAssistant) {
            await notifyCandidatesPreselectedService(
                activeHumanTalentAssistant.userId,
                requisition.id,
                preselectedCandidates.length,
                requisition.position.name
            );
        }

        return preselectedCandidates;
    };