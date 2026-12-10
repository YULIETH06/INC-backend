import type {
    Prisma,
} from "@prisma/client";

import prisma from "../../../config/client.js";

import type {
    OffsetPagination,
} from "../../../helpers/common/pagination.helper.js";

import type {
    PersonnelCandidateAuthenticatedUser,
} from "../../../interfaces/humanTalent/candidateSubmission/personnelRequisitionCandidate.interface.js";

import {
    validatePersonnelCandidateValidationAccess,
} from "../../../helpers/humanTalent/candidateValidation/personnelCandidateValidationAccess.helper.js";

import {
    buildRequisitionOwnerWhere,
    getActivePositionIdsByUser,
    isRequisitionOwner,
} from "../../../helpers/humanTalent/requisitions/requisitionOwner.helper.js";

// Busca por nombre, identificación, tipo de identificación, cargo o área.
const buildCandidateSearchWhere = (
    search: string | undefined
): Prisma.PersonnelRequisitionCandidateWhereInput => {
    if (!search) {
        return {};
    }

    return {
        OR: [
            {
                name: {
                    contains: search,
                },
            },
            {
                identificationNumber: {
                    contains: search,
                },
            },
            {
                identificationType: {
                    code: {
                        contains: search,
                    },
                },
            },
            {
                identificationType: {
                    name: {
                        contains: search,
                    },
                },
            },
            {
                requisition: {
                    position: {
                        name: {
                            contains: search,
                        },
                    },
                },
            },
            {
                requisition: {
                    department: {
                        name: {
                            contains: search,
                        },
                    },
                },
            },
        ],
    };
};

// Obtiene una página de los candidatos preseleccionados disponibles
// para validación de cargo y postulante, y el total que cumple la búsqueda.
export const getPersonnelCandidateValidationsService = async (
    authenticatedUser: PersonnelCandidateAuthenticatedUser,
    search: string | undefined,
    pagination: OffsetPagination
) => {
    const access =
        await validatePersonnelCandidateValidationAccess(
            prisma,
            authenticatedUser.id,
            authenticatedUser.role
        );

    // Candidatos que el usuario puede ver, más la búsqueda.
    const where: Prisma.PersonnelRequisitionCandidateWhereInput = {
        AND: [
            {
                isPreselected: true,
                requisition: {
                    status: "APROBADA",

                    // Quien no ve todas las validaciones solo ve las requisiciones
                    // de las que es responsable hoy por su cargo.
                    ...(
                        access.canViewAllValidations
                            ? {}
                            : buildRequisitionOwnerWhere(
                                authenticatedUser.id,
                                await getActivePositionIdsByUser(
                                    prisma,
                                    authenticatedUser.id
                                )
                            )
                    ),
                },
            },
            buildCandidateSearchWhere(search),
        ],
    };

    const [candidates, total] = await Promise.all([
        prisma.personnelRequisitionCandidate.findMany({
            where,
            select: {
                id: true,
                requisitionId: true,
                identificationNumber: true,
                name: true,
                createdAt: true,

                identificationType: {
                    select: {
                        id: true,
                        code: true,
                        name: true,
                    },
                },

                requisition: {
                    select: {
                        id: true,
                        candidateSubmissionStatus: true,

                        department: {
                            select: {
                                id: true,
                                code: true,
                                name: true,
                            },
                        },

                        position: {
                            select: {
                                id: true,
                                code: true,
                                name: true,
                            },
                        },
                    },
                },

                validation: {
                    select: {
                        id: true,
                        applicationConcept: true,
                        positionType: true,
                        isPositionProfileCurrent: true,
                        isSuitable: true,
                        completedStep: true,
                        validatedAt: true,

                        personnelCandidateTechnicalEvaluation: {
                            select: {
                                status: true,
                                isSuitable: true,
                            },
                        },

                        competencyEvaluation: {
                            select: {
                                isSuitable: true,
                            },
                        },
                    },
                },
            },

            orderBy: [
                {
                    createdAt: "desc",
                },
                {
                    id: "desc",
                },
            ],

            // Salta los candidatos de las páginas anteriores y trae solo los de la página pedida.
            skip: (pagination.page - 1) * pagination.pageSize,
            take: pagination.pageSize,
        }),
        prisma.personnelRequisitionCandidate.count({
            where,
        }),
    ]);

    const formattedCandidates =
        candidates.map(
            (candidate) => {
                let validationStatus =
                    "SIN_INICIAR";

                if (
                    candidate.validation
                        ?.completedStep === 1
                ) {
                    validationStatus =
                        "CONCEPTO_APLICACION_COMPLETADO";
                }

                if (
                    candidate.validation
                        ?.completedStep === 2
                ) {
                    validationStatus =
                        "VALIDACION_CARGO_COMPLETADA";
                }

                if (
                    candidate.validation
                        ?.completedStep === 3
                ) {
                    const technicalStatus =
                        candidate.validation
                            ?.personnelCandidateTechnicalEvaluation
                            ?.status;

                    if (!technicalStatus) {
                        validationStatus =
                            "VALIDACION_COMPLETADA";
                    }

                    if (
                        technicalStatus ===
                        "EN_REGISTRO"
                    ) {
                        validationStatus =
                            "EVALUACION_TECNICA_EN_REGISTRO";
                    }

                    if (
                        technicalStatus ===
                        "PENDIENTE_APROBACION"
                    ) {
                        validationStatus =
                            "EVALUACION_TECNICA_PENDIENTE_APROBACION";
                    }
                }

                if (
                    candidate.validation
                        ?.completedStep === 4
                ) {
                    validationStatus =
                        "EVALUACION_TECNICA_COMPLETADA";
                }

                // Fase 5 finalizada.
                if (
                    candidate.validation
                        ?.completedStep === 5
                ) {
                    validationStatus =
                        "EVALUACION_COMPETENCIAS_COMPLETADA";
                }

                return {
                    ...candidate,
                    validationStatus,
                };
            }
        );

    return {
        candidates:
            formattedCandidates,

        total,
        page: pagination.page,
        pageSize: pagination.pageSize,

        canManageValidation:
            access.canManageValidation,
    };
};

// Obtiene el detalle de la validación de un candidato preseleccionado.
export const getPersonnelCandidateValidationDetailService = async (
    candidateId: number,
    authenticatedUser: PersonnelCandidateAuthenticatedUser
) => {
    const access =
        await validatePersonnelCandidateValidationAccess(
            prisma,
            authenticatedUser.id,
            authenticatedUser.role
        );

    const candidate =
        await prisma.personnelRequisitionCandidate.findFirst({
            where: {
                id: candidateId,
                isPreselected: true,

                requisition: {
                    status: "APROBADA",

                    // Quien no ve todas las validaciones solo ve las requisiciones
                    // de las que es responsable hoy por su cargo.
                    ...(
                        access.canViewAllValidations
                            ? {}
                            : buildRequisitionOwnerWhere(
                                authenticatedUser.id,
                                await getActivePositionIdsByUser(
                                    prisma,
                                    authenticatedUser.id
                                )
                            )
                    ),
                },
            },

            select: {
                id: true,
                requisitionId: true,
                identificationNumber: true,
                name: true,

                identificationType: {
                    select: {
                        id: true,
                        code: true,
                        name: true,
                    },
                },

                requisition: {
                    select: {
                        id: true,
                        candidateSubmissionStatus: true,
                        positionRevisionId: true,
                        createdById: true,
                        ownerPositionId: true,

                        createdBy: {
                            select: {
                                id: true,
                                name: true,
                            },
                        },

                        department: {
                            select: {
                                id: true,
                                code: true,
                                name: true,
                            },
                        },

                        position: {
                            select: {
                                id: true,
                                code: true,
                                name: true,
                            },
                        },

                        positionRevision: {
                            select: {
                                id: true,
                                revisionNumber: true,
                                status: true,

                                requirementDescriptions: {
                                    where: {
                                        deletedAt: null,
                                    },

                                    select: {
                                        id: true,
                                        description: true,

                                        requirement: {
                                            select: {
                                                id: true,
                                                name: true,
                                            },
                                        },
                                    },

                                    orderBy: {
                                        id: "asc",
                                    },
                                },

                                positionCompetencyDescriptions: {
                                    where: {
                                        deletedAt: null,
                                    },

                                    select: {
                                        id: true,
                                        competency: true,

                                        competencyType: {
                                            select: {
                                                id: true,
                                                name: true,
                                            },
                                        },
                                    },

                                    orderBy: {
                                        id: "asc",
                                    },
                                },
                            },
                        },
                    },
                },

                validation: {
                    select: {
                        id: true,
                        applicationConcept: true,
                        positionType: true,
                        changeControlCode: true,
                        isPositionProfileCurrent: true,
                        isSuitable: true,
                        completedStep: true,
                        validatedAt: true,

                        performedBy: {
                            select: {
                                id: true,
                                name: true,
                            },
                        },

                        personnelCandidateRequirementValidations: {
                            select: {
                                id: true,
                                requirementDescriptionId: true,
                                complies: true,
                                evidence: true,
                                gapClosure: true,
                            },
                        },

                        competencyValidations: {
                            select: {
                                id: true,
                                competencyDescriptionId: true,
                                result: true,

                                competencyDescription: {
                                    select: {
                                        id: true,
                                        competency: true,

                                        competencyType: {
                                            select: {
                                                id: true,
                                                name: true,
                                            },
                                        },
                                    },
                                },
                            },

                            orderBy: {
                                id: "asc",
                            },
                        },

                        competencyEvaluation: {
                            select: {
                                id: true,
                                candidateValidationId: true,
                                generalConcept: true,
                                isSuitable: true,
                                validatedAt: true,
                                performedById: true,
                                createdAt: true,
                                updatedAt: true,

                                performedBy: {
                                    select: {
                                        id: true,
                                        name: true,
                                    },
                                },

                                evidences: {
                                    select: {
                                        id: true,
                                        originalName: true,
                                        fileUrl: true,
                                        fileSize: true,
                                        uploadedAt: true,
                                    },
                                    orderBy: {
                                        id: "asc",
                                    },
                                },
                            },
                        },

                        psychotechnicalTests: {
                            select: {
                                id: true,
                                appliedTest: true,
                                appliedAt: true,
                                evaluationAspects: true,
                                resultDescription: true,
                                createdById: true,
                                createdAt: true,
                                updatedAt: true,

                                createdBy: {
                                    select: {
                                        id: true,
                                        name: true,
                                    },
                                },
                            },

                            orderBy: {
                                id: "asc",
                            },
                        },

                        personnelCandidateTechnicalEvaluation: {
                            select: {
                                id: true,

                                interviewScore: true,
                                interviewRecordedAt: true,

                                examScore: true,
                                examRecordedAt: true,

                                examEvidenceOriginalName: true,
                                examEvidenceFileName: true,
                                examEvidenceFileUrl: true,
                                examEvidenceMimeType: true,
                                examEvidenceFileSize: true,
                                examEvidenceUploadedAt: true,

                                status: true,
                                isSuitable: true,

                                enteredById: true,

                                enteredBy: {
                                    select: {
                                        id: true,
                                        name: true,
                                    },
                                },

                                approvedById: true,

                                approvedBy: {
                                    select: {
                                        id: true,
                                        name: true,
                                    },
                                },

                                approvedAt: true,
                            },
                        },
                    },
                },
            },
        });

    if (!candidate) {
        throw new Error(
            "El candidato no existe, no ha sido preseleccionado o no está disponible para validación"
        );
    }

    return {
        candidate,

        canManageValidation:
            access.canManageValidation,

        // El responsable actual de la requisición confirma la Evaluación Técnica.
        canApproveTechnicalEvaluation:
            await isRequisitionOwner(
                prisma,
                authenticatedUser.id,
                candidate.requisition
            ),
    };
};