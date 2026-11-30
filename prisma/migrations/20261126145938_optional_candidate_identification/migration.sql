-- AlterTable
ALTER TABLE `personnelcandidatesubmissionbatchitem` MODIFY `identificationTypeCode` VARCHAR(20) NULL,
    MODIFY `identificationNumber` VARCHAR(50) NULL;

-- AlterTable
ALTER TABLE `personnelrequisitioncandidate` MODIFY `identificationNumber` VARCHAR(50) NULL,
    MODIFY `identificationTypeId` INTEGER NULL;
