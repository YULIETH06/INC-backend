import fs from "fs";
import path from "path";
import multer from "multer";

import type {
    NextFunction,
    Request,
    Response,
} from "express";

const competencyEvidenceUploadPath =
    "uploads/human-talent/competency-evaluations";

if (!fs.existsSync(competencyEvidenceUploadPath)) {
    fs.mkdirSync(competencyEvidenceUploadPath, {
        recursive: true,
    });
}

const competencyEvidenceStorage = multer.diskStorage({
    destination: (req, file, cb) => {
        if (!fs.existsSync(competencyEvidenceUploadPath)) {
            fs.mkdirSync(competencyEvidenceUploadPath, {
                recursive: true,
            });
        }

        cb(null, competencyEvidenceUploadPath);
    },

    filename: (req, file, cb) => {
        const fileExtension = path
            .extname(file.originalname)
            .toLowerCase();

        const fileBaseName = path
            .basename(file.originalname, fileExtension)
            .normalize("NFD")
            .replace(/[\u0300-\u036f]/g, "")
            .replace(/[^a-zA-Z0-9]+/g, "-")
            .replace(/^-+|-+$/g, "")
            .toLowerCase();

        const uniqueFileName =
            `competency-evidence-${Date.now()}-${fileBaseName}${fileExtension}`;

        cb(null, uniqueFileName);
    },
});

const candidateCompetencyEvidenceUpload = multer({
    storage: competencyEvidenceStorage,

    limits: {
        fileSize: 5 * 1024 * 1024,
    },

    fileFilter: (req, file, cb) => {
        const fileExtension = path
            .extname(file.originalname)
            .toLowerCase();

        const allowedMimeTypes = [
            "application/pdf",
            "application/x-pdf",
            "application/octet-stream",
        ];

        const validMimeType =
            allowedMimeTypes.includes(file.mimetype);

        const validExtension =
            fileExtension === ".pdf";

        if (!validMimeType || !validExtension) {
            return cb(
                new Error(
                    "Los soportes de las pruebas psicotécnicas y la evaluación de competencias deben ser archivos PDF"
                )
            );
        }

        cb(null, true);
    },
});

// Recibe los PDF que soportan el resultado de la Evaluación de Competencias.
// Se pueden enviar varios archivos en el campo "files", sin límite de cantidad.
// La exigencia de al menos un PDF la valida el controlador.
export const uploadCandidateCompetencyEvidence = (
    req: Request,
    res: Response,
    next: NextFunction
) => {
    const upload =
        candidateCompetencyEvidenceUpload.array("files");

    upload(req, res, (error) => {
        if (error instanceof multer.MulterError) {
            if (error.code === "LIMIT_FILE_SIZE") {
                return res.status(400).json({
                    message:
                        "Cada soporte de las pruebas psicotécnicas y la evaluación de competencias no puede superar los 5 MB",
                });
            }

            return res.status(400).json({
                message: error.message,
            });
        }

        if (error instanceof Error) {
            return res.status(400).json({
                message: error.message,
            });
        }

        next();
    });
};