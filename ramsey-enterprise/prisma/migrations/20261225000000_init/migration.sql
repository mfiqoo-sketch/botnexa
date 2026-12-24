CREATE TYPE "TenantStatus" AS ENUM ('ACTIVE', 'SUSPENDED');
CREATE TYPE "UserRole" AS ENUM ('OWNER', 'ADMIN', 'SUPPORT_AGENT', 'VIEWER');
CREATE TYPE "KnowledgeStatus" AS ENUM ('PENDING', 'INDEXED', 'FAILED', 'ARCHIVED');
CREATE TYPE "MessageRole" AS ENUM ('USER', 'ASSISTANT', 'SYSTEM');

CREATE TABLE "Tenant" (
  "id" TEXT NOT NULL, "name" TEXT NOT NULL, "slug" TEXT NOT NULL,
  "status" "TenantStatus" NOT NULL DEFAULT 'ACTIVE',
  "allowedDomains" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "Tenant_pkey" PRIMARY KEY ("id")
);
CREATE TABLE "User" (
  "id" TEXT NOT NULL, "tenantId" TEXT NOT NULL, "email" TEXT NOT NULL,
  "passwordHash" TEXT NOT NULL, "name" TEXT NOT NULL,
  "role" "UserRole" NOT NULL DEFAULT 'VIEWER', "isActive" BOOLEAN NOT NULL DEFAULT true,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "User_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "User_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE TABLE "AssistantConfig" (
  "id" TEXT NOT NULL, "tenantId" TEXT NOT NULL, "assistantName" TEXT NOT NULL DEFAULT 'RAMSEY',
  "welcomeMessage" TEXT NOT NULL DEFAULT 'Assalam-o-Alaikum! I am RAMSEY on BOTNEXA.',
  "tone" TEXT NOT NULL DEFAULT 'professional', "responseLength" TEXT NOT NULL DEFAULT 'concise',
  "primaryLanguage" TEXT NOT NULL DEFAULT 'auto', "languageLocked" BOOLEAN NOT NULL DEFAULT false,
  "customInstructions" TEXT NOT NULL DEFAULT '', "restrictedTopics" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  "neverInventPricing" BOOLEAN NOT NULL DEFAULT true, "neverInventStock" BOOLEAN NOT NULL DEFAULT true,
  "requireHumanHandover" BOOLEAN NOT NULL DEFAULT true, "isPaused" BOOLEAN NOT NULL DEFAULT false,
  "activeVersion" INTEGER NOT NULL DEFAULT 1, "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "AssistantConfig_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "AssistantConfig_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE TABLE "KnowledgeItem" (
  "id" TEXT NOT NULL, "tenantId" TEXT NOT NULL, "title" TEXT NOT NULL, "sourceType" TEXT NOT NULL,
  "content" TEXT NOT NULL, "sourceUrl" TEXT, "status" "KnowledgeStatus" NOT NULL DEFAULT 'PENDING',
  "embedding" DOUBLE PRECISION[] NOT NULL DEFAULT ARRAY[]::DOUBLE PRECISION[], "metadata" JSONB,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP, "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "KnowledgeItem_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "KnowledgeItem_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE TABLE "ChatSession" (
  "id" TEXT NOT NULL, "tenantId" TEXT NOT NULL, "visitorId" TEXT, "status" TEXT NOT NULL DEFAULT 'OPEN',
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP, "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "ChatSession_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "ChatSession_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE TABLE "ChatMessage" (
  "id" TEXT NOT NULL, "tenantId" TEXT NOT NULL, "sessionId" TEXT NOT NULL,
  "role" "MessageRole" NOT NULL, "content" TEXT NOT NULL, "citations" JSONB,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "ChatMessage_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "ChatMessage_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "ChatMessage_tenantId_sessionId_fkey" FOREIGN KEY ("tenantId", "sessionId") REFERENCES "ChatSession"("tenantId", "id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE TABLE "PublishVersion" (
  "id" TEXT NOT NULL, "tenantId" TEXT NOT NULL, "version" INTEGER NOT NULL,
  "snapshot" JSONB NOT NULL, "publishedBy" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "PublishVersion_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "PublishVersion_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE TABLE "AuditLog" (
  "id" TEXT NOT NULL, "tenantId" TEXT NOT NULL, "actorId" TEXT, "action" TEXT NOT NULL,
  "target" TEXT, "metadata" JSONB, "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "AuditLog_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "AuditLog_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "AuditLog_tenantId_actorId_fkey" FOREIGN KEY ("tenantId", "actorId") REFERENCES "User"("tenantId", "id") ON DELETE RESTRICT ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "Tenant_slug_key" ON "Tenant"("slug");
CREATE UNIQUE INDEX "User_tenantId_id_key" ON "User"("tenantId", "id");
CREATE UNIQUE INDEX "User_tenantId_email_key" ON "User"("tenantId", "email");
CREATE INDEX "User_tenantId_role_idx" ON "User"("tenantId", "role");
CREATE UNIQUE INDEX "AssistantConfig_tenantId_key" ON "AssistantConfig"("tenantId");
CREATE INDEX "KnowledgeItem_tenantId_status_createdAt_idx" ON "KnowledgeItem"("tenantId", "status", "createdAt");
CREATE INDEX "KnowledgeItem_tenantId_sourceType_idx" ON "KnowledgeItem"("tenantId", "sourceType");
CREATE UNIQUE INDEX "ChatSession_tenantId_id_key" ON "ChatSession"("tenantId", "id");
CREATE INDEX "ChatSession_tenantId_createdAt_idx" ON "ChatSession"("tenantId", "createdAt");
CREATE INDEX "ChatMessage_tenantId_sessionId_createdAt_idx" ON "ChatMessage"("tenantId", "sessionId", "createdAt");
CREATE UNIQUE INDEX "PublishVersion_tenantId_version_key" ON "PublishVersion"("tenantId", "version");
CREATE INDEX "PublishVersion_tenantId_createdAt_idx" ON "PublishVersion"("tenantId", "createdAt");
CREATE INDEX "AuditLog_tenantId_createdAt_idx" ON "AuditLog"("tenantId", "createdAt");
CREATE INDEX "AuditLog_tenantId_actorId_idx" ON "AuditLog"("tenantId", "actorId");
