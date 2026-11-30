-- AlterTable
ALTER TABLE "diagram_nodes" ADD COLUMN     "parentId" UUID;

-- CreateIndex
CREATE INDEX "diagram_nodes_parentId_idx" ON "diagram_nodes"("parentId");

-- AddForeignKey
ALTER TABLE "diagram_nodes" ADD CONSTRAINT "diagram_nodes_parentId_fkey" FOREIGN KEY ("parentId") REFERENCES "diagram_nodes"("id") ON DELETE CASCADE ON UPDATE CASCADE;
