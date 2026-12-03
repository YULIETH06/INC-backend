import fs from "fs";
import path from "path";
import multer from "multer";

import type {
    NextFunction,
    Request,
    Response,
} from "express";

const hiringConfirmationUploadPath =
    "uploads/human-talent/hiring-confirmations";

if (!fs.existsSync(hiringConfirmationUploadPath)) {
    fs.mkdirSync(hiringConfirmationUploadPath, {
        recursive: true,
    });
}

const hiringConfirmationStorage = multer.diskStorage({
    destination: (req, file, cb) => {
        if (!fs.existsSync(hiringConfirmationUploadPath)) {
            fs.mkdirSync(hiringConfirmationUploadPath, {
                recursive: true,
            });
        }

        cb(null, hiringConfirmationUploadPath);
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
            `hiring-support-${Date.now()}-${fileBaseName}${fileExtension}`;

        cb(null, uniqueFileName);
    },
});

const hiringConfirmationSupportUpload = multer({
    storage: hiringConfirmationStorage,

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
                    "El soporte de la confirmación de contratación debe ser un archivo PDF"
                )
            );
        }

        cb(null, true);
    },
});

// Recibe el PDF que soporta los cambios de la confirmación de contratación.
// El archivo es opcional: el servicio decide si es obligatorio.
export const uploadHiringConfirmationSupport = (
    req: Request,
    res: Response,
    next: NextFunction
) => {
    const upload =
        hiringConfirmationSupportUpload.single("file");

    upload(req, res, (error) => {
        if (error instanceof multer.MulterError) {
            if (error.code === "LIMIT_FILE_SIZE") {
                return res.status(400).json({
                    message:
                        "El soporte de la confirmación de contratación no puede superar los 5 MB",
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