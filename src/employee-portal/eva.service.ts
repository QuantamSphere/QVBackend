import { BadGatewayException, Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { KnowledgeService } from './knowledge.service';

type EvaReply = { answer: string; model?: string; sources?: string[] };

@Injectable()
export class EvaService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly knowledge: KnowledgeService,
  ) {}

  async history(employeeId: string, sessionId?: string) {
    const session = sessionId
      ? await this.prisma.chatSession.findFirst({ where: { id: sessionId, employeeId } })
      : await this.prisma.chatSession.findFirst({ where: { employeeId }, orderBy: { updatedAt: 'desc' } });
    if (!session) return { sessionId: null, messages: [] };
    const messages = await this.prisma.chatMessage.findMany({ where: { sessionId: session.id }, orderBy: { createdAt: 'asc' }, take: 100 });
    return {
      sessionId: session.id,
      messages: messages.map((message) => ({ id: message.id, role: message.role, content: message.content, citations: message.citations })),
    };
  }

  async chat(employee: { employeeId: string; displayName: string }, message: string, sessionId?: string) {
    const isUuid = (value: string): boolean => /^[0-9a-f-]{36}$/i.test(value);
    let session = sessionId && isUuid(sessionId)
      ? await this.prisma.chatSession.findFirst({ where: { id: sessionId, employeeId: employee.employeeId } })
      : null;
    if (sessionId && !session) throw new NotFoundException('Chat session not found.');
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

  private async askEva(
    userName: string,
    question: string,
    history: Array<{ role: string; content: string }>,
    context: Array<{ id: string; title: string; content: string }>,
  ): Promise<EvaReply> {
    const baseUrl = process.env.AI_API_BASE_URL ?? 'http://localhost:8001';
    try {
      const response = await fetch(`${baseUrl}/api/v1/chat`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'x-internal-secret': process.env.INTERNAL_SERVICE_SECRET ?? '' },
        body: JSON.stringify({ user_name: userName, question, history, context: context.map(({ id, title, content }) => ({ id, title, content })) }),
        signal: AbortSignal.timeout(45_000),
      });
      if (!response.ok) throw new Error(`EVA responded with ${response.status}`);
      return (await response.json()) as EvaReply;
    } catch {
      throw new BadGatewayException('EVA is unavailable right now. Please try again shortly.');
    }
  }
}
