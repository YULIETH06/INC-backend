import type {
  PqrCaseType,
  PqrPriority,
  PqrStatus,
} from "@prisma/client";

// Datos necesarios para crear una nueva PQR.
export interface CreatePqrData {
  caseType: PqrCaseType;
  description: string;
  userId: number;
  file?: Express.Multer.File | undefined;
}

// Datos necesarios para calificar una PQR.
export interface RatePqrData {
  rating: number;
  ratingComment?: string;
}

// Filtros de los listados de PQR.
// Cada filtro puede no venir o venir como undefined cuando no se envió.
export interface PqrListFilters {
  search?: string | undefined;
  status?: PqrStatus | undefined;
  priority?: PqrPriority | undefined;
  caseType?: PqrCaseType | undefined;
  agent?: "WITH_AGENT" | "WITHOUT_AGENT" | undefined;
  dateFrom?: string | undefined;
  dateTo?: string | undefined;
}