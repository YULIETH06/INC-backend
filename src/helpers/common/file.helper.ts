import fs from "fs/promises";
import path from "path";

// Arma la ruta completa de un archivo guardado dentro de la carpeta uploads.
export const getUploadFilePath = (
    ...segments: string[]
) => {
    return path.join(
        process.cwd(),
        "uploads",
        ...segments
    );
};

// Elimina un archivo del servidor.
// Si el archivo no existe, no se considera un error.
// Si falla por otro motivo, solo se registra en consola para no interrumpir la respuesta.
export const removeFile = async (
    filePath?: string | null
) => {
    if (!filePath) {
        return;
    }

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
                `No se pudo eliminar el archivo ${filePath}:`,
                error
            );
        }
    }
};

// Elimina un archivo que multer acaba de subir.
// Se usa cuando la petición falla y el archivo no alcanzó a registrarse.
export const removeUploadedFile = async (
    file?: Express.Multer.File
) => {
    await removeFile(file?.path);
};

// Elimina varios archivos que multer acaba de subir (campo con varios archivos).
// Se usa cuando la petición falla y los archivos no alcanzaron a registrarse.
export const removeUploadedFiles = async (
    files?: Express.Multer.File[]
) => {
    await Promise.all(
        (files ?? []).map((file) => removeFile(file.path))
    );
};
