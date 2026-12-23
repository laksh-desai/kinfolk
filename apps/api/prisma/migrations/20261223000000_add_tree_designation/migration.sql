-- CreateEnum
CREATE TYPE "TreeDesignation" AS ENUM ('client', 'prospect', 'referral');

-- AlterTable
ALTER TABLE "Tree" ADD COLUMN "designation" "TreeDesignation";