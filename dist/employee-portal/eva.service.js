"use strict";
var __decorate = (this && this.__decorate) || function (decorators, target, key, desc) {
    var c = arguments.length, r = c < 3 ? target : desc === null ? desc = Object.getOwnPropertyDescriptor(target, key) : desc, d;
    if (typeof Reflect === "object" && typeof Reflect.decorate === "function") r = Reflect.decorate(decorators, target, key, desc);
    else for (var i = decorators.length - 1; i >= 0; i--) if (d = decorators[i]) r = (c < 3 ? d(r) : c > 3 ? d(target, key, r) : d(target, key)) || r;
    return c > 3 && r && Object.defineProperty(target, key, r), r;
};
var __metadata = (this && this.__metadata) || function (k, v) {
    if (typeof Reflect === "object" && typeof Reflect.metadata === "function") return Reflect.metadata(k, v);
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.EvaService = void 0;
const common_1 = require("@nestjs/common");
const prisma_service_1 = require("../prisma/prisma.service");
const knowledge_service_1 = require("./knowledge.service");
let EvaService = class EvaService {
    prisma;
    knowledge;
    constructor(prisma, knowledge) {
        this.prisma = prisma;
        this.knowledge = knowledge;
    }
    async history(employeeId, sessionId) {
        const session = sessionId
            ? await this.prisma.chatSession.findFirst({ where: { id: sessionId, employeeId } })
            : await this.prisma.chatSession.findFirst({ where: { employeeId }, orderBy: { updatedAt: 'desc' } });
        if (!session)
            return { sessionId: null, messages: [] };
        const messages = await this.prisma.chatMessage.findMany({ where: { sessionId: session.id }, orderBy: { createdAt: 'asc' }, take: 100 });
        return {
            sessionId: session.id,
            messages: messages.map((message) => ({ id: message.id, role: message.role, content: message.content, citations: message.citations })),
        };
    }
    async chat(employee, message, sessionId) {
        const isUuid = (value) => /^[0-9a-f-]{36}$/i.test(value);
        let session = sessionId && isUuid(sessionId)
            ? await this.prisma.chatSession.findFirst({ where: { id: sessionId, employeeId: employee.employeeId } })
            : null;
        if (sessionId && !session)
            throw new common_1.NotFoundException('Chat session not found.');
        session ??= await this.prisma.chatSession.create({ data: { employeeId: employee.employeeId, title: message.slice(0, 80) } });
        const previous = await this.prisma.chatMessage.findMany({ where: { sessionId: session.id }, orderBy: { createdAt: 'desc' }, take: 6 });
        const chunks = await this.knowledge.candidates(employee.employeeId);
        const reply = await this.askEva(employee.displayName, message, previous.reverse().map((item) => ({ role: item.role, content: item.content })), chunks);
        const used = new Set(reply.sources ?? []);
        const citations = chunks.filter((chunk) => used.has(chunk.id)).map((chunk) => ({ id: chunk.id, title: chunk.title }));
        await this.prisma.$transaction([
            this.prisma.chatMessage.create({ data: { sessionId: session.id, role: 'user', content: message } }),
            this.prisma.chatMessage.create({ data: { sessionId: session.id, role: 'assistant', content: reply.answer, citations } }),
            this.prisma.chatSession.update({ where: { id: session.id }, data: { updatedAt: new Date() } }),
        ]);
        return { sessionId: session.id, answer: reply.answer, citations };
    }
    async askEva(userName, question, history, context) {
        const baseUrl = process.env.AI_API_BASE_URL ?? 'http://localhost:8001';
        try {
            const response = await fetch(`${baseUrl}/api/v1/chat`, {
                method: 'POST',
                headers: { 'content-type': 'application/json', 'x-internal-secret': process.env.INTERNAL_SERVICE_SECRET ?? '' },
                body: JSON.stringify({ user_name: userName, question, history, context: context.map(({ id, title, content }) => ({ id, title, content })) }),
                signal: AbortSignal.timeout(45_000),
            });
            if (!response.ok)
                throw new Error(`EVA responded with ${response.status}`);
            return (await response.json());
        }
        catch {
            throw new common_1.BadGatewayException('EVA is unavailable right now. Please try again shortly.');
        }
    }
};
exports.EvaService = EvaService;
exports.EvaService = EvaService = __decorate([
    (0, common_1.Injectable)(),
    __metadata("design:paramtypes", [prisma_service_1.PrismaService,
        knowledge_service_1.KnowledgeService])
], EvaService);
//# sourceMappingURL=eva.service.js.map