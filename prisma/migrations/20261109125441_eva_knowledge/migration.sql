-- CreateTable
CREATE TABLE "eva_knowledge_chunks" (
    "id" UUID NOT NULL,
    "employee_id" UUID,
    "source_type" VARCHAR(40) NOT NULL,
    "source_key" VARCHAR(160) NOT NULL,
    "title" VARCHAR(200) NOT NULL,
    "content" TEXT NOT NULL,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "eva_knowledge_chunks_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "eva_knowledge_chunks_employee_id_source_type_idx" ON "eva_knowledge_chunks"("employee_id", "source_type");

-- CreateIndex
CREATE UNIQUE INDEX "eva_knowledge_chunks_employee_id_source_key_key" ON "eva_knowledge_chunks"("employee_id", "source_key");

-- AddForeignKey
ALTER TABLE "eva_knowledge_chunks" ADD CONSTRAINT "eva_knowledge_chunks_employee_id_fkey" FOREIGN KEY ("employee_id") REFERENCES "employees"("id") ON DELETE CASCADE ON UPDATE CASCADE;
