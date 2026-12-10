-- CreateTable
CREATE TABLE `PersonnelCandidateCompetencyEvidence` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `competencyEvaluationId` INTEGER NOT NULL,
    `originalName` VARCHAR(255) NOT NULL,
    `fileName` VARCHAR(255) NOT NULL,
    `fileUrl` VARCHAR(500) NOT NULL,
    `mimeType` VARCHAR(100) NOT NULL,
    `fileSize` INTEGER NOT NULL,
    `uploadedAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `PersonnelCandidateCompetencyEvidence_competencyEvaluationId_idx`(`competencyEvaluationId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `PersonnelCandidateCompetencyEvidence` ADD CONSTRAINT `PersonnelCandidateCompetencyEvidence_competencyEvaluationId_fkey` FOREIGN KEY (`competencyEvaluationId`) REFERENCES `PersonnelCandidateCompetencyEvaluation`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;
