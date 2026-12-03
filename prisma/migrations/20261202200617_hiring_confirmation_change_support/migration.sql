-- AlterTable
ALTER TABLE `personnelhiringconfirmation` ADD COLUMN `changeSupportFileName` VARCHAR(255) NULL,
    ADD COLUMN `changeSupportFileSize` INTEGER NULL,
    ADD COLUMN `changeSupportFileUrl` VARCHAR(500) NULL,
    ADD COLUMN `changeSupportMimeType` VARCHAR(100) NULL,
    ADD COLUMN `changeSupportOriginalName` VARCHAR(255) NULL,
    ADD COLUMN `changeSupportUploadedAt` DATETIME(3) NULL;
