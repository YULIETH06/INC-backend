import fs from "fs/promises";

import type { Response } from "express";
import {
    CandidateApplicationConcept,
    CandidatePositionType,
} from "@prisma/client";

import type { AuthRequest } from "../../../interfaces/auth/auth.interface.js";

import type {
    PersonnelCandidateCompetencyResult,
    PersonnelCandidateCompetencyValidationData,
    PersonnelCandidatePsychotechnicalTestData,
} from "../../../interfaces/humanTalent/candidateValidation/personnelCandidateValidation.interface.js";

import {
    approvePersonnelCandidateTechnicalEvaluationService,
    completePersonnelCandidateCompetencyEvaluationService,
    completePersonnelCandidateValidationService,
    createPersonnelCandidateValidationService,
    getPersonnelCandidateValidationDetailService,
    getPersonnelCandidateValidationsService,
    savePersonnelCandidateTechnicalEvaluationService,
    updatePersonnelCandidatePositionValidationService,
} from "../../../services/humanTalent/candidateValidation/index.js";

const removeUploadedTechnicalExamFile = async (
    file?: Express.Multer.File
) => {
    if (!file?.path) {
        return;
    }

    try {
        await fs.unlink(file.path);
    } catch (error) {
        if (
            !(
                error instanceof Error &&
                "code" in error &&
                error.code === "ENOENT"
            )
        ) {
            console.error(
                "No se pudo eliminar la evidencia del examen técnico:",
                error
            );
        }
    }
};

// Inicia la validación de cargo y postulante.
export const createPersonnelCandidateValidation = async (
    req: AuthRequest,
    res: Response
) => {
    try {
        const { candidateId } = req.params;
        const { applicationConcept } = req.body;

        const allowedApplicationConcepts: CandidateApplicationConcept[] = [
            "INGRESO",
            "MODIFICACION_CARGO",
        ];

        if (!req.user) {
            return res.status(401).json({
                message: "Usuario no autenticado",
            });
        }

        if (
            Number.isNaN(Number(candidateId)) ||
            Number(candidateId) <= 0
        ) {
            return res.status(400).json({
                message: "El candidato no es válido",
            });
        }

        if (!applicationConcept) {
            return res.status(400).json({
                message: "El concepto de aplicación es obligatorio",
            });
        }

        if (
            !allowedApplicationConcepts.includes(
                applicationConcept
            )
        ) {
            return res.status(400).json({
                message: "Concepto de aplicación no válido",
                allowedApplicationConcepts,
            });
        }

        const validation =
            await createPersonnelCandidateValidationService(
                {
                    candidateId: Number(candidateId),
                    applicationConcept,
                },
                req.user
            );

        return res.status(201).json({
            message: "Validación de candidato iniciada correctamente",
            validation,
        });
    } catch (error) {
        return res.status(400).json({
            message:
                error instanceof Error
                    ? error.message
                    : "Error al iniciar la validación del candidato",
        });
    }
};

// Guarda la Fase 2 de validación de cargo.
export const updatePersonnelCandidatePositionValidation = async (
    req: AuthRequest,
    res: Response
) => {
    try {
        const { candidateId } = req.params;
        const {
            positionType,
            changeControlCode,
        } = req.body;

        const allowedPositionTypes: CandidatePositionType[] = [
            "NUEVO_CARGO",
            "CARGO_EXISTENTE",
        ];

        if (!req.user) {
            return res.status(401).json({
                message: "Usuario no autenticado",
            });
        }

        if (
            Number.isNaN(Number(candidateId)) ||
            Number(candidateId) <= 0
        ) {
            return res.status(400).json({
                message: "El candidato no es válido",
            });
        }

        if (!positionType) {
            return res.status(400).json({
                message: "El tipo de cargo es obligatorio",
            });
        }

        if (!allowedPositionTypes.includes(positionType)) {
            return res.status(400).json({
                message: "Tipo de cargo no válido",
                allowedPositionTypes,
            });
        }

        const normalizedChangeControlCode =
            typeof changeControlCode === "string"
                ? changeControlCode.trim()
                : "";

        if (
            positionType === "NUEVO_CARGO" &&
            !normalizedChangeControlCode
        ) {
            return res.status(400).json({
                message:
                    "El código de control de cambio es obligatorio para un nuevo cargo",
            });
        }

        if (normalizedChangeControlCode.length > 100) {
            return res.status(400).json({
                message:
                    "El código de control de cambio no puede superar los 100 caracteres",
            });
        }

        const validation =
            await updatePersonnelCandidatePositionValidationService(
                {
                    candidateId: Number(candidateId),
                    positionType,
                    changeControlCode:
                        normalizedChangeControlCode || null,
                },
                req.user
            );

        return res.status(200).json({
            message:
                "Validación de cargo guardada correctamente",
            validation,
        });
    } catch (error) {
        return res.status(400).json({
            message:
                error instanceof Error
                    ? error.message
                    : "Error al guardar la validación de cargo",
        });
    }
};

// Completa la Fase 3 de validación del postulante.
export const completePersonnelCandidateValidation = async (
    req: AuthRequest,
    res: Response
) => {
    try {
        const { candidateId } = req.params;
        const {
            isSuitable,
            requirementValidations,
        } = req.body;

        if (!req.user) {
            return res.status(401).json({
                message: "Usuario no autenticado",
            });
        }

        if (
            Number.isNaN(Number(candidateId)) ||
            Number(candidateId) <= 0
        ) {
            return res.status(400).json({
                message: "El candidato no es válido",
            });
        }

        if (typeof isSuitable !== "boolean") {
            return res.status(400).json({
                message: "Debe indicar si el postulante es apto o no",
            });
        }

        if (
            !Array.isArray(requirementValidations) ||
            requirementValidations.length === 0
        ) {
            return res.status(400).json({
                message: "Debe enviar la validación de los requisitos",
            });
        }

        for (const requirement of requirementValidations) {
            if (
                !Number.isInteger(
                    Number(requirement.requirementDescriptionId)
                ) ||
                Number(requirement.requirementDescriptionId) <= 0
            ) {
                return res.status(400).json({
                    message:
                        "La descripción del requisito no es válida",
                });
            }

            if (typeof requirement.complies !== "boolean") {
                return res.status(400).json({
                    message:
                        "Debe indicar si el postulante cumple cada requisito",
                });
            }

            if (
                requirement.evidence != null &&
                typeof requirement.evidence !== "string"
            ) {
                return res.status(400).json({
                    message: "La evidencia no es válida",
                });
            }

            if (
                requirement.gapClosure != null &&
                typeof requirement.gapClosure !== "string"
            ) {
                return res.status(400).json({
                    message: "El cierre de brecha no es válido",
                });
            }
        }

        const validation =
            await completePersonnelCandidateValidationService(
                {
                    candidateId: Number(candidateId),
                    isSuitable,
                    requirementValidations:
                        requirementValidations.map(
                            (requirement) => ({
                                requirementDescriptionId:
                                    Number(
                                        requirement.requirementDescriptionId
                                    ),
                                complies: requirement.complies,
                                evidence:
                                    requirement.evidence ?? null,
                                gapClosure:
                                    requirement.gapClosure ?? null,
                            })
                        ),
                },
                req.user
            );

        return res.status(200).json({
            message:
                "Validación del postulante completada correctamente",
            validation,
        });
    } catch (error) {
        return res.status(400).json({
            message:
                error instanceof Error
                    ? error.message
                    : "Error al completar la validación del postulante",
        });
    }
};

// Guarda las calificaciones de la Fase 4 - Evaluación Técnica.
export const savePersonnelCandidateTechnicalEvaluation = async (
    req: AuthRequest,
    res: Response
) => {
    try {
        const { candidateId } = req.params;

        if (!req.user) {
            await removeUploadedTechnicalExamFile(req.file);

            return res.status(401).json({
                message: "Usuario no autenticado",
            });
        }

        if (
            Number.isNaN(Number(candidateId)) ||
            Number(candidateId) <= 0
        ) {
            await removeUploadedTechnicalExamFile(req.file);

            return res.status(400).json({
                message: "El candidato no es válido",
            });
        }

        const rawInterviewScore =
            req.body?.interviewScore;

        const rawExamScore =
            req.body?.examScore;

        const hasInterviewScore =
            rawInterviewScore !== undefined &&
            rawInterviewScore !== null &&
            String(rawInterviewScore).trim() !== "";

        const hasExamScore =
            rawExamScore !== undefined &&
            rawExamScore !== null &&
            String(rawExamScore).trim() !== "";

        if (req.file && !hasExamScore) {
            await removeUploadedTechnicalExamFile(req.file);

            return res.status(400).json({
                message:
                    "Debe registrar la calificación del examen para adjuntar su evidencia",
            });
        }

        if (!hasInterviewScore && !hasExamScore) {
            await removeUploadedTechnicalExamFile(req.file);

            return res.status(400).json({
                message:
                    "Debe diligenciar por lo menos una calificación",
            });
        }

        const interviewScore =
            hasInterviewScore
                ? Number(rawInterviewScore)
                : undefined;

        const examScore =
            hasExamScore
                ? Number(rawExamScore)
                : undefined;

        if (
            interviewScore !== undefined &&
            (
                !Number.isFinite(interviewScore) ||
                interviewScore < 0 ||
                interviewScore > 5
            )
        ) {
            await removeUploadedTechnicalExamFile(req.file);

            return res.status(400).json({
                message:
                    "La calificación de la entrevista debe estar entre 0.0 y 5.0",
            });
        }

        if (
            interviewScore !== undefined &&
            Number(interviewScore.toFixed(1)) !== interviewScore
        ) {
            await removeUploadedTechnicalExamFile(req.file);

            return res.status(400).json({
                message:
                    "La calificación de la entrevista solo puede tener un decimal",
            });
        }

        if (
            examScore !== undefined &&
            (
                !Number.isFinite(examScore) ||
                examScore < 0 ||
                examScore > 5
            )
        ) {
            await removeUploadedTechnicalExamFile(req.file);

            return res.status(400).json({
                message:
                    "La calificación del examen debe estar entre 0.0 y 5.0",
            });
        }

        if (
            examScore !== undefined &&
            Number(examScore.toFixed(1)) !== examScore
        ) {
            await removeUploadedTechnicalExamFile(req.file);

            return res.status(400).json({
                message:
                    "La calificación del examen solo puede tener un decimal",
            });
        }

        if (examScore !== undefined && !req.file) {
            return res.status(400).json({
                message:
                    "Debe adjuntar la evidencia PDF del examen",
            });
        }

        const evaluation =
            await savePersonnelCandidateTechnicalEvaluationService(
                {
                    candidateId: Number(candidateId),

                    ...(interviewScore !== undefined
                        ? { interviewScore }
                        : {}),

                    ...(examScore !== undefined
                        ? { examScore }
                        : {}),

                    ...(req.file
                        ? {
                            examEvidence: {
                                originalName:
                                    req.file.originalname,
                                fileName:
                                    req.file.filename,
                                fileUrl:
                                    `/uploads/human-talent/technical-exams/${req.file.filename}`,
                                mimeType:
                                    req.file.mimetype,
                                fileSize:
                                    req.file.size,
                            },
                        }
                        : {}),
                },
                req.user
            );

        return res.status(200).json({
            message:
                evaluation.status ===
                    "PENDIENTE_APROBACION"
                    ? "Evaluación Técnica enviada para aprobación correctamente"
                    : "Calificación de la Evaluación Técnica guardada correctamente",
            evaluation,
        });
    } catch (error) {
        await removeUploadedTechnicalExamFile(req.file);

        return res.status(400).json({
            message:
                error instanceof Error
                    ? error.message
                    : "Error al guardar la Evaluación Técnica",
        });
    }
};

// Confirma la Fase 4 - Evaluación Técnica.
export const approvePersonnelCandidateTechnicalEvaluation = async (
    req: AuthRequest,
    res: Response
) => {
    try {
        const { candidateId } = req.params;
        const { isSuitable } = req.body;

        if (!req.user) {
            return res.status(401).json({
                message: "Usuario no autenticado",
            });
        }

        if (
            Number.isNaN(Number(candidateId)) ||
            Number(candidateId) <= 0
        ) {
            return res.status(400).json({
                message: "El candidato no es válido",
            });
        }

        if (typeof isSuitable !== "boolean") {
            return res.status(400).json({
                message:
                    "Debe indicar si el postulante es apto para continuar el proceso",
            });
        }

        const result =
            await approvePersonnelCandidateTechnicalEvaluationService(
                {
                    candidateId:
                        Number(candidateId),
                    isSuitable,
                },
                req.user
            );

        return res.status(200).json({
            message:
                isSuitable
                    ? "Evaluación Técnica aprobada. El postulante puede continuar el proceso."
                    : "Evaluación Técnica finalizada. El postulante no continuará el proceso.",
            ...result,
        });
    } catch (error) {
        return res.status(400).json({
            message:
                error instanceof Error
                    ? error.message
                    : "Error al validar la Evaluación Técnica",
        });
    }
};

// Completa la Fase 5 - Evaluación de Competencias.
// Recibe pruebas psicotécnicas, competencias evaluadas,
// concepto general y resultado en una sola petición.
export const completePersonnelCandidateCompetencyEvaluation = async (
    req: AuthRequest,
    res: Response
) => {
    try {
        if (!req.user) {
            return res.status(401).json({
                message: "Usuario no autenticado",
            });
        }

        const candidateId =
            Number(req.params.candidateId);

        if (
            !Number.isInteger(candidateId) ||
            candidateId <= 0
        ) {
            return res.status(400).json({
                message: "El candidato no es válido",
            });
        }

        const body = req.body ?? {};

        const {
            psychotechnicalTests,
            competencyValidations,
            isSuitable,
        } = body;

        // ----- Pruebas psicotécnicas -----

        if (
            !Array.isArray(psychotechnicalTests) ||
            psychotechnicalTests.length === 0
        ) {
            return res.status(400).json({
                message:
                    "Debe registrar por lo menos una prueba psicotécnica",
            });
        }

        const normalizedTests:
            PersonnelCandidatePsychotechnicalTestData[] = [];

        for (const [index, test] of psychotechnicalTests.entries()) {
            const registro = index + 1;

            if (typeof test !== "object" || test === null) {
                return res.status(400).json({
                    message:
                        `La prueba psicotécnica ${registro} no es válida`,
                });
            }

            const appliedTest =
                typeof test.appliedTest === "string"
                    ? test.appliedTest.trim()
                    : "";

            const evaluationAspects =
                typeof test.evaluationAspects === "string"
                    ? test.evaluationAspects.trim()
                    : "";

            const resultDescription =
                typeof test.resultDescription === "string"
                    ? test.resultDescription.trim()
                    : "";

            if (!appliedTest) {
                return res.status(400).json({
                    message:
                        `La prueba aplicada es obligatoria en el registro ${registro}`,
                });
            }

            if (appliedTest.length > 150) {
                return res.status(400).json({
                    message:
                        `La prueba aplicada no puede superar los 150 caracteres en el registro ${registro}`,
                });
            }

            if (!evaluationAspects) {
                return res.status(400).json({
                    message:
                        `Los aspectos a evaluar son obligatorios en el registro ${registro}`,
                });
            }

            if (evaluationAspects.length > 1000) {
                return res.status(400).json({
                    message:
                        `Los aspectos a evaluar no pueden superar los 1000 caracteres en el registro ${registro}`,
                });
            }

            if (!resultDescription) {
                return res.status(400).json({
                    message:
                        `La descripción de resultados es obligatoria en el registro ${registro}`,
                });
            }

            if (resultDescription.length > 5000) {
                return res.status(400).json({
                    message:
                        `La descripción de resultados no puede superar los 5000 caracteres en el registro ${registro}`,
                });
            }

            normalizedTests.push({
                appliedTest,
                evaluationAspects,
                resultDescription,
            });
        }

        // ----- Competencias evaluadas -----

        if (
            !Array.isArray(competencyValidations) ||
            competencyValidations.length === 0
        ) {
            return res.status(400).json({
                message:
                    "Debe evaluar por lo menos una competencia",
            });
        }

        const allowedResults:
            PersonnelCandidateCompetencyResult[] = [
                "Detectada",
                "Por desarrollar",
            ];

        const normalizedCompetencies:
            PersonnelCandidateCompetencyValidationData[] = [];

        for (const [index, competency] of competencyValidations.entries()) {
            const registro = index + 1;

            if (
                typeof competency !== "object" ||
                competency === null
            ) {
                return res.status(400).json({
                    message:
                        `La competencia del registro ${registro} no es válida`,
                });
            }

            const competencyDescriptionId =
                Number(competency.competencyDescriptionId);

            if (
                !Number.isInteger(competencyDescriptionId) ||
                competencyDescriptionId <= 0
            ) {
                return res.status(400).json({
                    message:
                        `La competencia del registro ${registro} no es válida`,
                });
            }

            if (!allowedResults.includes(competency.result)) {
                return res.status(400).json({
                    message:
                        `El resultado de la competencia ${registro} no es válido`,
                    allowedResults,
                });
            }

            normalizedCompetencies.push({
                competencyDescriptionId,
                result: competency.result,
            });
        }

        // ----- Concepto general y resultado -----

        const generalConcept =
            typeof body.generalConcept === "string"
                ? body.generalConcept.trim()
                : "";

        if (!generalConcept) {
            return res.status(400).json({
                message:
                    "El concepto general es obligatorio",
            });
        }

        if (generalConcept.length > 500) {
            return res.status(400).json({
                message:
                    "El concepto general no puede superar los 500 caracteres",
            });
        }

        if (typeof isSuitable !== "boolean") {
            return res.status(400).json({
                message:
                    "Debe indicar si el postulante es apto para continuar el proceso",
            });
        }

        const result =
            await completePersonnelCandidateCompetencyEvaluationService(
                {
                    candidateId,
                    psychotechnicalTests:
                        normalizedTests,
                    competencyValidations:
                        normalizedCompetencies,
                    generalConcept,
                    isSuitable,
                },
                req.user
            );

        return res.status(200).json({
            message:
                "Evaluación de Competencias finalizada correctamente",
            competencyEvaluation:
                result.competencyEvaluation,
            validation:
                result.validation,
        });
    } catch (error) {
        return res.status(400).json({
            message:
                error instanceof Error
                    ? error.message
                    : "Error al finalizar la Evaluación de Competencias",
        });
    }
};

// Obtiene los candidatos disponibles para validación.
export const getPersonnelCandidateValidations = async (
    req: AuthRequest,
    res: Response
) => {
    try {
        if (!req.user) {
            return res.status(401).json({
                message: "Usuario no autenticado",
            });
        }

        const result =
            await getPersonnelCandidateValidationsService(
                req.user
            );

        return res.status(200).json({
            message:
                "Candidatos para validación obtenidos correctamente",
            ...result,
        });
    } catch (error) {
        return res.status(400).json({
            message:
                error instanceof Error
                    ? error.message
                    : "Error al obtener los candidatos para validación",
        });
    }
};

// Obtiene el detalle de la validación de un candidato.
export const getPersonnelCandidateValidationDetail = async (
    req: AuthRequest,
    res: Response
) => {
    try {
        const { candidateId } = req.params;

        if (!req.user) {
            return res.status(401).json({
                message: "Usuario no autenticado",
            });
        }

        if (
            Number.isNaN(Number(candidateId)) ||
            Number(candidateId) <= 0
        ) {
            return res.status(400).json({
                message: "El candidato no es válido",
            });
        }

        const result =
            await getPersonnelCandidateValidationDetailService(
                Number(candidateId),
                req.user
            );

        return res.status(200).json({
            message:
                "Detalle de la validación obtenido correctamente",
            ...result,
        });
    } catch (error) {
        return res.status(400).json({
            message:
                error instanceof Error
                    ? error.message
                    : "Error al obtener el detalle de la validación",
        });
    }
};