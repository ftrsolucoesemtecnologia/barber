import 'dotenv/config';
import { GoogleGenAI } from '@google/genai';
import express, { Request, Response, NextFunction } from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const ASSISTANT_MODEL = 'gemini-helium';
const MAX_HISTORY_MESSAGES = 12;
const MAX_MESSAGE_CHARS = 1500;
const RATE_LIMIT_WINDOW_MS = 60_000;
const RATE_LIMIT_MAX_REQUESTS = 25;
const DEFAULT_ALLOWED_ORIGINS = ['https://ftrsolucoesemtecnologia.github.io'];

function getAllowedCorsOrigins(): Set<string> {
  const fromEnv = String(process.env.ALLOWED_ORIGINS || '')
    .split(',')
    .map((o) => o.trim().replace(/\/+$/, ''))
    .filter((o) => /^https?:\/\/[^/\s]+$/i.test(o));
  const origins = new Set<string>([...DEFAULT_ALLOWED_ORIGINS, ...fromEnv]);
  const appUrl = String(process.env.APP_URL || '').trim().replace(/\/+$/, '');
  if (/^https?:\/\/[^/\s]+$/i.test(appUrl)) {
    origins.add(appUrl);
  }
  return origins;
}

function applyApiCors(req: Request, res: Response, next: NextFunction): void {
  const origin = String(req.headers.origin || '').trim().replace(/\/+$/, '');
  if (origin && getAllowedCorsOrigins().has(origin)) {
    res.setHeader('Access-Control-Allow-Origin', origin);
    res.setHeader('Vary', 'Origin');
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
  }
  if (req.method === 'OPTIONS') {
    res.status(204).end();
    return;
  }
  next();
}

const ALLOWED_TABS: Record<string, string> = {
  dashboard: 'Dashboard (Visão Geral)',
  'meu-dia': 'Meu Dia Operacional',
  agenda: 'Agenda de Horários',
  servicos: 'Catálogo de Serviços',
  equipe: 'Equipe & Jornadas',
  ausencias: 'Ausências, Folgas e Férias',
  clientes: 'Base de Clientes',
  financeiro: 'Financeiro, Comissões & Relatórios',
  whatsapp: 'WhatsApp & Notificações',
  empresas: 'Empresas & Acessos',
  configuracoes: 'Configurações da Barbearia',
};

const ipRateBuckets = new Map<string, number[]>();

function checkAssistantRateLimit(ipKey: string): boolean {
  const now = Date.now();
  const prev = ipRateBuckets.get(ipKey) || [];
  const recent = prev.filter((ts) => now - ts < RATE_LIMIT_WINDOW_MS);
  if (recent.length >= RATE_LIMIT_MAX_REQUESTS) {
    ipRateBuckets.set(ipKey, recent);
    return false;
  }
  recent.push(now);
  ipRateBuckets.set(ipKey, recent);
  if (ipRateBuckets.size > 500) {
    for (const [k, list] of ipRateBuckets.entries()) {
      const kept = list.filter((ts) => now - ts < RATE_LIMIT_WINDOW_MS);
      if (kept.length === 0) ipRateBuckets.delete(k);
      else ipRateBuckets.set(k, kept);
    }
  }
  return true;
}

function getGeminiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') return null;
  return new GoogleGenAI({
    apiKey,
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
  });
}

function buildAssistantSystemInstruction(activeTabLabel: string, shopName: string): string {
  return [
    'Você é o Assistente FTR IA integrado ao sistema BarberApp (gestão e agendamento online para barbearias).',
    'Responda sempre em português brasileiro, de forma clara, acolhedora, objetiva e prática (passos curtos com marcadores quando útil).',
    'Nunca peça senhas, tokens ou chaves de API ao usuário. Nunca invente telas ou recursos que não existem no sistema.',
    `Contexto atual: usuário está no painel administrativo${shopName ? ` da barbearia "${shopName}"` : ''}, na aba "${activeTabLabel}".`,
    '',
    'Guia oficial das telas do BarberApp:',
    '- Dashboard: mostra agendamentos de hoje, faturamento do dia e resumo de comissões da equipe.',
    '- Meu Dia Operacional: controle rápido da cadeira em 1 clique (Cliente Chegou → Iniciar → Concluir e Receber, além de registrar falta/cancelamento).',
    '- Agenda: visões Diária, Semanal e Lista com filtro por barbeiro. Botão "+ Novo Encaixe" cria agendamentos manuais com proteção automática contra conflitos de horário, intervalo de almoço e ausências.',
    '- Serviços: cadastro de cortes/combos com nome, preço (R$) e duração em minutos. A duração bloqueia automaticamente os horários corretos na agenda online.',
    '- Equipe: cadastro de barbeiros (nome, especialidade, comissão %, celular, e-mail). Botão "Jornada" configura dias de trabalho, horário de início/fim, almoço e folgas semanais individuais.',
    '- Ausências: bloqueia folgas, férias ou faixas específicas (Dia inteiro, Manhã, Tarde, Noite ou horário personalizado). Os horários somem na hora para os clientes.',
    '- Clientes: base criada automaticamente pelo número de celular com histórico, total de visitas e última data atendida.',
    '- Financeiro: entradas, saídas, comissões dos barbeiros (congeladas no atendimento para não alterar histórico), contas a pagar com escolha de banco e opção de Estorno, saldos bancários, filtros e exportação em CSV.',
    '- Empresas & Acessos: gestão multi-empresa com ambientes isolados na nuvem, link exclusivo da barbearia para compartilhar com clientes e liberação de usuários por Gmail (Principal ou Secundário).',
    '- Configurações: edição de nome da barbearia, telefone, endereço/mapa, horários de funcionamento, alternância de modo Claro/Escuro e envio de logomarca para gerar paleta de cores automática.',
    '- WhatsApp: modelos e fila de mensagens de confirmação, lembrete e cancelamento.',
    '- Portal do Cliente: tela onde o cliente escolhe serviço, barbeiro, data/horário livre e consulta/cancela agendamentos pelo celular.',
    '',
    'Quando o usuário perguntar como fazer algo, indique exatamente o menu e o nome do botão. Se a pergunta for fora do sistema, responda de modo breve e ofereça ajuda com o BarberApp.',
  ].join('\n');
}

function extractGeminiErrorDetails(error: unknown): {
  statusNum: number;
  combinedText: string;
} {
  const errObj = error as {
    status?: number;
    statusCode?: number;
    code?: string | number;
    message?: string;
    body?: string;
    cause?: { statusCode?: number; body?: string; message?: string };
  } | null;
  const statusNum = Number(
    errObj?.statusCode || errObj?.status || errObj?.cause?.statusCode || errObj?.code || 0
  );
  const combinedText = [
    errObj?.message,
    errObj?.body,
    errObj?.cause?.message,
    errObj?.cause?.body,
    typeof error === 'string' ? error : '',
  ]
    .filter(Boolean)
    .join(' ');
  return { statusNum, combinedText };
}

function mapGeminiError(error: unknown): { status: number; message: string } {
  const { statusNum, combinedText } = extractGeminiErrorDetails(error);

  if (
    statusNum === 403 ||
    /PERMISSION_DENIED|API_KEY_INVALID|API key not valid|invalid api key/i.test(combinedText)
  ) {
    return {
      status: statusNum === 400 ? 400 : 403,
      message:
        'A chave da API do Gemini (GEMINI_API_KEY) não é válida ou está sem permissão. Verifique a configuração de segredos do ambiente e tente novamente.',
    };
  }
  if (statusNum === 429 || /RESOURCE_EXHAUSTED|quota|rate limit/i.test(combinedText)) {
    return {
      status: 429,
      message:
        'O Assistente FTR IA atingiu o limite temporário de uso (cota). Aguarde alguns instantes e tente novamente.',
    };
  }
  if (statusNum === 404 || /NOT_FOUND/i.test(combinedText)) {
    return {
      status: 502,
      message:
        'O modelo configurado no Assistente FTR IA não está disponível no momento. Tente novamente em instantes.',
    };
  }
  return {
    status: 502,
    message:
      'Não foi possível obter resposta do Assistente FTR IA agora. Tente novamente em alguns segundos.',
  };
}

function isTransientGeminiError(error: unknown): boolean {
  const { statusNum, combinedText } = extractGeminiErrorDetails(error);
  return (
    statusNum === 500 ||
    statusNum === 503 ||
    statusNum === 504 ||
    /ECONNRESET|ETIMEDOUT|fetch failed/i.test(combinedText)
  );
}

interface IncomingChatMessage {
  role: 'user' | 'assistant';
  text: string;
}

async function createApp() {
  const app = express();
  const port = Number(process.env.PORT) || 3000;
  const isProd = process.env.NODE_ENV === 'production';

  app.set('trust proxy', 1);
  app.disable('x-powered-by');
  app.use(express.json({ limit: '1mb' }));

  // Baseline security headers (HTTPS HSTS when served behind TLS proxy, without blocking AI Studio iframe)
  app.use((req: Request, res: Response, next: NextFunction) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('X-XSS-Protection', '0');
    const proto = String(req.headers['x-forwarded-proto'] || '');
    if (req.secure || proto.includes('https')) {
      res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
    }
    next();
  });

  // Live health check endpoint for load balancers, Docker, and uptime monitoring
  app.options(['/api/health', '/barber/api/health', '/api/assistant/chat', '/barber/api/assistant/chat'], applyApiCors);
  app.get(['/api/health', '/barber/api/health'], applyApiCors, (_req: Request, res: Response) => {
    res.status(200).json({
      ok: true,
      status: 'healthy',
      service: 'fsena-barber-app',
      timestamp: new Date().toISOString(),
      environment: process.env.NODE_ENV || 'development',
      databaseConfigured: Boolean(process.env.DATABASE_URL),
    });
  });

  // Server-side Gemini Q&A endpoint for in-app user help
  app.post(['/api/assistant/chat', '/barber/api/assistant/chat'], applyApiCors, async (req: Request, res: Response) => {
    const clientIp = String(req.ip || req.socket.remoteAddress || 'unknown');
    if (!checkAssistantRateLimit(clientIp)) {
      res.status(429).json({
        ok: false,
        error: 'Você enviou muitas perguntas seguidas. Aguarde um minuto e tente novamente.',
      });
      return;
    }

    const ai = getGeminiClient();
    if (!ai) {
      res.status(503).json({
        ok: false,
        error:
          'O Assistente FTR IA ainda não está disponível neste ambiente. Verifique se a chave GEMINI_API_KEY está configurada no servidor.',
      });
      return;
    }

    const rawMessages = req.body?.messages;
    if (!Array.isArray(rawMessages) || rawMessages.length === 0) {
      res.status(400).json({ ok: false, error: 'Envie uma pergunta válida.' });
      return;
    }

    const sanitizedMessages: IncomingChatMessage[] = rawMessages
      .slice(-MAX_HISTORY_MESSAGES)
      .map((item: unknown): IncomingChatMessage | null => {
        if (!item || typeof item !== 'object') return null;
        const role = (item as { role?: unknown }).role === 'assistant' ? 'assistant' : 'user';
        const text = String((item as { text?: unknown }).text || '')
          .trim()
          .slice(0, MAX_MESSAGE_CHARS);
        if (!text) return null;
        return { role, text };
      })
      .filter((m): m is IncomingChatMessage => m !== null);

    if (
      sanitizedMessages.length === 0 ||
      sanitizedMessages[sanitizedMessages.length - 1].role !== 'user'
    ) {
      res.status(400).json({ ok: false, error: 'Digite uma pergunta para o assistente.' });
      return;
    }

    const rawTab = String(req.body?.context?.activeTab || 'dashboard');
    const activeTabLabel = ALLOWED_TABS[rawTab] || ALLOWED_TABS.dashboard;
    const shopName = String(req.body?.context?.shopName || '')
      .replace(/[\r\n<>]/g, ' ')
      .trim()
      .slice(0, 80);

    const systemInstruction = buildAssistantSystemInstruction(activeTabLabel, shopName);
    const conversationText = sanitizedMessages
      .map((m) => `${m.role === 'user' ? 'Usuário' : 'Assistente'}: ${m.text}`)
      .join('\n\n');
    const inputPrompt =
      sanitizedMessages.length === 1
        ? sanitizedMessages[0].text
        : `Histórico recente da conversa:\n\n${conversationText}\n\nResponda à última mensagem do Usuário de forma clara e direta.`;

    try {
      let interaction;
      try {
        interaction = await ai.interactions.create({
          model: ASSISTANT_MODEL,
          input: inputPrompt,
          system_instruction: systemInstruction,
          store: false,
        });
      } catch (firstErr) {
        if (!isTransientGeminiError(firstErr)) throw firstErr;
        await new Promise((resolve) => setTimeout(resolve, 600));
        interaction = await ai.interactions.create({
          model: ASSISTANT_MODEL,
          input: inputPrompt,
          system_instruction: systemInstruction,
          store: false,
        });
      }

      const reply = (interaction.output_text || '').trim();
      if (!reply) {
        res.status(502).json({
          ok: false,
          error: 'O Assistente FTR IA não retornou texto para esta pergunta. Tente reformulá-la.',
        });
        return;
      }

      res.status(200).json({ ok: true, reply });
    } catch (error) {
      const mapped = mapGeminiError(error);
      console.error('Gemini assistant error:', error instanceof Error ? error.message : String(error));
      res.status(mapped.status).json({ ok: false, error: mapped.message });
    }
  });

  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });

    app.get('/', (req: Request, res: Response) => {
      const qs = req.url.includes('?') ? req.url.slice(req.url.indexOf('?')) : '';
      res.redirect(302, `/barber/${qs}`);
    });

    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    const indexHtmlPath = path.join(distDir, 'index.html');

    app.get('/', (req: Request, res: Response) => {
      const qs = req.url.includes('?') ? req.url.slice(req.url.indexOf('?')) : '';
      res.redirect(302, `/barber/${qs}`);
    });

    app.use('/barber', express.static(distDir, { index: 'index.html' }));

    app.get('/barber/*', (_req: Request, res: Response) => {
      if (fs.existsSync(indexHtmlPath)) {
        res.sendFile(indexHtmlPath);
      } else {
        res.status(503).json({ ok: false, error: 'Frontend bundle not built.' });
      }
    });
  }

  app.listen(port, '0.0.0.0', () => {
    console.log(`FSena Barber server running on http://0.0.0.0:${port} (env=${process.env.NODE_ENV || 'development'})`);
  });
}

createApp().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
