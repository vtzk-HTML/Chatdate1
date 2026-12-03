# ChatDate 💘

App de encontros fictício: você desliza perfis, dá match e conversa com personagens de IA que respondem em tempo real pela **Groq**. Pronto para hospedar no **Vercel**, sem build e sem dependências.

## Estrutura

```
chatdate/
├── public/index.html   ← o site inteiro (HTML + CSS + JS)
├── api/chat.js         ← função serverless que chama a Groq (streaming)
├── api/personas.js     ← lista pública dos perfis
├── lib/personas.js     ← perfis e personalidades (edite aqui)
└── package.json
```

A chave da Groq fica **só no servidor** (variável de ambiente). O navegador nunca a vê.

## Publicar no Vercel (5 minutos)

1. **Crie sua chave na Groq:** entre em https://console.groq.com/keys → *Create API Key* e copie.
2. **Suba o projeto pro GitHub** (crie um repositório e envie a pasta `chatdate`).
3. No **Vercel** → *Add New… → Project* → importe o repositório.
   - Framework Preset: **Other** (não precisa de build).
4. Em **Environment Variables**, adicione:
   - `GROQ_API_KEY` = sua chave
   - (opcional) `GROQ_MODEL` = outro modelo, ex.: `openai/gpt-oss-20b` (mais rápido) ou `llama-3.3-70b-versatile`
5. Clique em **Deploy**. Pronto!

### Alternativa pela linha de comando

```bash
npm i -g vercel
cd chatdate
vercel                      # primeiro deploy (responda as perguntas)
vercel env add GROQ_API_KEY # cole a chave
vercel --prod
```

### Rodar localmente

```bash
vercel dev   # abre em http://localhost:3000 (usa as variáveis do projeto)
```

## Medidor de química 🔥

A cada mensagem, um modelo rápido (`GROQ_VIBE_MODEL`, padrão `openai/gpt-oss-20b`) avalia sua última mensagem do ponto de vista da personagem e ajusta a química (0 a 100, começa em 50):

- **Sobe:** perguntas interessantes, humor, gentileza, escuta.
- **Desce:** respostas secas, falar só de si, pressa, clichês.
- **Despenca:** grosseria, comentários sobre o corpo, insistir depois de um "não", pedir fotos, endereço ou dinheiro.

A personagem muda o tom conforme a química (animada → morna → fria). Se a química zerar ou houver assédio/ofensa grave, ela se despede e **encerra a conversa** — o chat fica bloqueado, como uma pessoa real faria. Os critérios estão na função `avaliar()` em `api/chat.js`.

## Personalizar

- **Perfis:** edite `lib/personas.js` (nome, idade, cidade, emoji, cores, bio, frase de abertura e `prompt` com a personalidade).
- **Modelo:** padrão `openai/gpt-oss-120b`. Troque pela variável `GROQ_MODEL` sem mexer no código. Lista atual: https://console.groq.com/docs/models
- **Regras de comportamento** (tom, limites, segurança): constante `REGRAS` em `api/chat.js`.

## Observações

- As conversas ficam salvas no `localStorage` do navegador de cada pessoa (nada é guardado em banco).
- O plano gratuito da Groq tem limite de requisições por minuto; se estourar, o app mostra um aviso amigável.
- Os perfis são claramente personagens de IA, o app pede confirmação de 18+ e as personas não pedem dados pessoais nem dinheiro. Mantenha isso se for publicar.
