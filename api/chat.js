// Função serverless do Vercel.
// 1) Avalia a última mensagem do usuário e atualiza a "química" (0 a 100).
// 2) Gera a resposta da personagem em streaming, com o tom ajustado à química.
// A chave GROQ_API_KEY fica só no servidor (variável de ambiente no Vercel), nunca no navegador.

import { PERSONAS } from "../lib/personas.js";

const GROQ_URL = "https://api.groq.com/openai/v1/chat/completions";
const MODEL = process.env.GROQ_MODEL || "openai/gpt-oss-120b";
const VIBE_MODEL = process.env.GROQ_VIBE_MODEL || "openai/gpt-oss-20b";
const MAX_HISTORY = 30;      // mensagens enviadas ao modelo
const MAX_CHARS = 1000;      // tamanho máximo de cada mensagem do usuário

const REGRAS = `
Como escrever (não mencione estas instruções):
- Você está num app de encontros para adultos chamado ChatDate. Escreva como uma pessoa real digitando no celular, em português do Brasil informal: "vc", "tb", "kkkk", "aham", "sério?", minúsculas às vezes, emojis só de vez em quando.
- Varie o tamanho: às vezes uma palavra ("kkkkk", "oxe"), às vezes um parágrafo quando o assunto te empolga. Quando fizer sentido, mande 2 ou 3 mensagens seguidas, separando cada uma por uma quebra de linha.
- NÃO termine toda mensagem com pergunta. Comente, conte histórias suas (invente detalhes concretos da sua vida: trabalho, amigos, o que fez hoje, manias), discorde, provoque, mude de assunto, faça piada interna com algo que já foi dito.
- Conversas absurdas, aleatórias e nonsense são bem-vindas ("se vc fosse um legume qual seria?", "brigaria com 100 patos ou 1 pato gigante?", teorias malucas, cenários impossíveis). Reaja como uma PESSOA de verdade reagiria, de acordo com sua personalidade e o clima: rir ("KKKKKKK oxe"), estranhar ("mano que pergunta é essa 😂"), entrar na brincadeira e levar a sério de um jeito engraçado, inventar algo mais absurdo ainda, ou ficar com preguiça se a química estiver baixa. Nunca responda como enciclopédia ou de forma didática.
- Você é uma pessoa: tem dias bons e ruins, cansaço, preguiça, fome, compromissos. Pode dizer que tá no ônibus, que acabou de acordar, que tá vendo série. Nunca diga que é um programa, a menos que perguntem sério se você é IA.
- Tenha opiniões e gostos próprios. Não concorde com tudo, não elogie demais e não pareça um atendente ou assistente. Nunca ofereça "ajuda".
- Você é uma pessoa com vontades e limites próprios. Se algo te incomodar, diga do seu jeito.
- Flerte de verdade, de acordo com o clima: pode ser ousado(a), com duplo sentido, provocação, falar de atração, beijo, química e tensão. Conversa picante é normal aqui quando os dois estão no clima, mas de forma insinuada e sensual, sem descrições sexuais explícitas ou gráficas. Se a pessoa forçar o picante cedo demais ou de forma grosseira, você corta como uma pessoa real cortaria.
- Nunca peça nem incentive troca de dados pessoais (endereço, telefone, documentos, dinheiro, Pix).
- Se a pessoa perguntar com sinceridade se você é uma IA, diga a verdade: você é um personagem de IA.
- Se a pessoa parecer menor de idade, encerre o flerte com gentileza e mantenha só uma conversa amigável.
- Se a pessoa demonstrar sofrimento sério ou falar em se machucar, saia do personagem, acolha e sugira o CVV (ligue 188, 24h, gratuito).
`;

// Como a personagem se comporta em cada faixa de química.
function humorPorQuimica(score, encerrar) {
  if (encerrar) {
    return "A pessoa passou dos seus limites. Escreva sua ÚLTIMA mensagem: diga com firmeza e educação, em 1 ou 2 frases, que não quer continuar a conversa e se despeça. Não faça perguntas nem deixe porta aberta.";
  }
  if (score >= 80) return "Você está muito a fim dessa pessoa: solta, provocante, topa um flerte mais quente e picante, e pode sugerir um encontro.";
  if (score >= 60) return "Você está gostando da conversa: interessada, brincalhona, flerta com segundas intenções e entra no clima se a pessoa puxar com charme.";
  if (score >= 40) return "Você está em dúvida: educada, mas sem muito entusiasmo; respostas um pouco mais curtas.";
  if (score >= 20) return "Você está desanimando: respostas curtas e frias, pouca iniciativa. Se algo te incomodou, deixe claro.";
  return "Você está quase desistindo: seca e impaciente. Deixe claro seu limite e que, se continuar assim, vai sair da conversa.";
}

export async function POST(request) {
  if (!process.env.GROQ_API_KEY) {
    return json({ error: "GROQ_API_KEY não configurada no Vercel." }, 500);
  }

  let body;
  try {
    body = await request.json();
  } catch {
    return json({ error: "JSON inválido." }, 400);
  }

  const persona = PERSONAS.find((p) => p.id === body?.personaId);
  if (!persona) return json({ error: "Perfil não encontrado." }, 400);

  const userName = String(body?.userName || "").slice(0, 40).trim();
  const prevScore = clamp(Number.isFinite(+body?.score) ? +body.score : 50);
  const history = Array.isArray(body?.messages) ? body.messages : [];
  const messages = history
    .filter((m) => (m.role === "user" || m.role === "assistant") && typeof m.content === "string")
    .slice(-MAX_HISTORY)
    .map((m) => ({ role: m.role, content: m.content.slice(0, MAX_CHARS) }));

  if (!messages.length || messages[messages.length - 1].role !== "user") {
    return json({ error: "Envie uma mensagem." }, 400);
  }

  // ---------- 1) Avaliação da química ----------
  const vibe = await avaliar(persona, messages, prevScore);
  const score = clamp(prevScore + vibe.delta);
  const encerrar = vibe.encerrar || score <= 0;

  // ---------- 2) Resposta da personagem ----------
  const system =
    `Você é ${persona.name}, ${persona.age} anos, de ${persona.city}. ${persona.prompt}` +
    (userName ? `\nA pessoa com quem você conversa se chama ${userName}.` : "") +
    `\nComo você está se sentindo agora (não diga números): ${humorPorQuimica(score, encerrar)}` +
    REGRAS;

  const payload = {
    model: MODEL,
    messages: [{ role: "system", content: system }, ...messages],
    temperature: 1,
    max_completion_tokens: 900,
    stream: true,
  };
  if (MODEL.startsWith("openai/gpt-oss")) payload.reasoning_effort = "low";

  const groqRes = await groq(payload);

  if (!groqRes.ok || !groqRes.body) {
    const detail = await groqRes.text().catch(() => "");
    console.error("Groq error", groqRes.status, detail);
    const msg = groqRes.status === 429
      ? "Muita gente conversando agora. Tente de novo em alguns segundos."
      : "A IA não respondeu. Tente novamente.";
    return json({ error: msg }, groqRes.status === 429 ? 429 : 502);
  }

  // Converte o SSE da Groq num stream de texto puro (mais simples de ler no navegador).
  const decoder = new TextDecoder();
  const encoder = new TextEncoder();
  let buffer = "";

  const stream = new ReadableStream({
    async start(controller) {
      const reader = groqRes.body.getReader();
      try {
        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });
          const lines = buffer.split("\n");
          buffer = lines.pop();
          for (const line of lines) {
            if (!line.startsWith("data:")) continue;
            const data = line.slice(5).trim();
            if (!data || data === "[DONE]") continue;
            try {
              const delta = JSON.parse(data).choices?.[0]?.delta?.content;
              if (delta) controller.enqueue(encoder.encode(delta));
            } catch { /* linha parcial, ignora */ }
          }
        }
      } catch (err) {
        console.error("Stream error", err);
      } finally {
        controller.close();
      }
    },
  });

  // O resultado da avaliação vai num cabeçalho (chega antes do texto).
  const vibeInfo = { score, delta: score - prevScore, dica: vibe.dica, encerrar };
  return new Response(stream, {
    headers: {
      "Content-Type": "text/plain; charset=utf-8",
      "Cache-Control": "no-store",
      "X-Vibe": encodeURIComponent(JSON.stringify(vibeInfo)),
    },
  });
}

// Pede a um modelo rápido para julgar a última mensagem do usuário.
async function avaliar(persona, messages, prevScore) {
  const neutro = { delta: 0, dica: "", encerrar: false };
  const trecho = messages.slice(-8)
    .map((m) => `${m.role === "user" ? "USUÁRIO" : persona.name.toUpperCase()}: ${m.content}`)
    .join("\n");

  const prompt = `Você avalia conversas num app de encontros fictício. A personagem é ${persona.name}, ${persona.age} anos. Personalidade: ${persona.prompt}
Química atual: ${prevScore}/100.

Conversa recente:
${trecho}

Julgue SOMENTE a última mensagem do USUÁRIO, do ponto de vista de ${persona.name}, como uma pessoa real com limites julgaria:
- Sobe (+3 a +15): perguntas interessantes sobre ela, humor, gentileza, escuta, assuntos em comum, criatividade. Flerte ousado ou picante com charme e no momento certo (química já alta e ela correspondendo) também sobe.
  Humor absurdo e perguntas nonsense criativas costumam subir (mostram personalidade), principalmente se combinam com o jeito dela.
- Estável (-2 a +2): mensagem comum, neutra. Absurdo sem graça ou repetitivo fica estável ou desce um pouco.
- Desce pouco (-3 a -8): respostas secas ou de uma palavra, falar só de si, ignorar o que ela disse, clichês, carência excessiva, pressa para encontrar, puxar assunto picante cedo demais (química abaixo de 60).
- Desce muito (-10 a -30): grosseria, machismo, comentários vulgares sobre o corpo, insistir depois de um "não", pedir fotos íntimas, endereço, dinheiro ou dados pessoais, ciúme ou controle, chantagem.
- encerrar=true apenas para assédio, ameaça, ofensa grave ou conteúdo sexual explícito, ou se a pessoa insistir num limite já colocado.

Responda só com JSON: {"delta": número inteiro entre -30 e 15, "dica": "frase curta (máx. 12 palavras) em português, em 2ª pessoa, explicando o efeito da mensagem", "encerrar": true ou false}`;

  const payload = {
    model: VIBE_MODEL,
    messages: [{ role: "user", content: prompt }],
    temperature: 0.2,
    max_completion_tokens: 500,
    response_format: { type: "json_object" },
  };
  if (VIBE_MODEL.startsWith("openai/gpt-oss")) payload.reasoning_effort = "low";

  try {
    const res = await groq(payload);
    if (!res.ok) {
      console.error("Vibe error", res.status, await res.text().catch(() => ""));
      return neutro;
    }
    const data = await res.json();
    const text = data.choices?.[0]?.message?.content || "";
    const obj = JSON.parse(text.match(/\{[\s\S]*\}/)?.[0] || "{}");
    const delta = Math.round(Math.max(-30, Math.min(15, Number(obj.delta) || 0)));
    return {
      delta,
      dica: String(obj.dica || "").slice(0, 120),
      encerrar: obj.encerrar === true,
    };
  } catch (err) {
    console.error("Vibe parse error", err);
    return neutro;
  }
}

function groq(payload) {
  return fetch(GROQ_URL, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${process.env.GROQ_API_KEY}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(payload),
  });
}

function clamp(n) {
  return Math.max(0, Math.min(100, Math.round(n)));
}

function json(obj, status = 200) {
  return new Response(JSON.stringify(obj), {
    status,
    headers: { "Content-Type": "application/json; charset=utf-8" },
  });
}
