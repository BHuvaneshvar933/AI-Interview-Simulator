const defaultOllamaBaseUrl = "http://localhost:11434";

const getEnv = (key, fallback) => {
  const v = process.env[key];
  return v === undefined || v === "" ? fallback : v;
};

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const withTimeout = async (fn, ms, label) => {
  const controller = new AbortController();
  const t = setTimeout(() => controller.abort(), ms);
  try {
    return await fn(controller.signal);
  } catch (err) {
    if (err?.name === "AbortError") {
      const e = new Error(`${label} timed out after ${ms}ms`);
      e.statusCode = 504;
      throw e;
    }
    throw err;
  } finally {
    clearTimeout(t);
  }
};

const extractFirstJsonObject = (text) => {
  if (!text) return null;
  const start = text.indexOf("{");
  if (start === -1) return null;

  // Bracket-balance scan to find the first complete JSON object.
  let depth = 0;
  for (let i = start; i < text.length; i += 1) {
    const ch = text[i];
    if (ch === "{") depth += 1;
    if (ch === "}") depth -= 1;
    if (depth === 0) {
      const candidate = text.slice(start, i + 1);
      try {
        return JSON.parse(candidate);
      } catch {
        return null;
      }
    }
  }
  return null;
};

const callOllama = async (prompt) => {
  const base = getEnv("OLLAMA_URL", defaultOllamaBaseUrl).replace(/\/$/, "");
  const model = getEnv("OLLAMA_MODEL", "phi");
  const url = `${base}/api/generate`;

  return withTimeout(
    async (signal) => {
      const resp = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ model, prompt, stream: false }),
        signal,
      });

      if (!resp.ok) {
        const body = await resp.text().catch(() => "");
        const e = new Error(`Ollama error: ${resp.status} ${body}`);
        e.statusCode = 502;
        throw e;
      }

      const data = await resp.json();
      return data?.response ?? "";
    },
    Number(getEnv("AI_TIMEOUT_MS", "30000")),
    "Ollama",
  );
};

const callOpenAI = async (prompt) => {
  const key = getEnv("OPENAI_API_KEY", "");
  if (!key) {
    const e = new Error("OPENAI_API_KEY is not set");
    e.statusCode = 500;
    throw e;
  }

  const model = getEnv("OPENAI_MODEL", "gpt-4o-mini");
  const url = "https://api.openai.com/v1/chat/completions";

  return withTimeout(
    async (signal) => {
      const resp = await fetch(url, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${key}`,
        },
        body: JSON.stringify({
          model,
          messages: [
            { role: "system", content: "You are a precise interview assistant." },
            { role: "user", content: prompt },
          ],
          temperature: 0.4,
        }),
        signal,
      });

      if (!resp.ok) {
        const body = await resp.text().catch(() => "");
        const e = new Error(`OpenAI error: ${resp.status} ${body}`);
        e.statusCode = 502;
        throw e;
      }

      const data = await resp.json();
      return data?.choices?.[0]?.message?.content ?? "";
    },
    Number(getEnv("AI_TIMEOUT_MS", "30000")),
    "OpenAI",
  );
};

const generateText = async (prompt) => {
  const provider = getEnv("AI_PROVIDER", "auto").toLowerCase();
  if (provider === "ollama") return callOllama(prompt);
  if (provider === "openai") return callOpenAI(prompt);

  // auto: Ollama primary, OpenAI fallback
  try {
    return await callOllama(prompt);
  } catch (err) {
    // Small backoff helps if ollama is warming up.
    await sleep(250);
    return callOpenAI(prompt);
  }
};

export const generateQuestion = async ({ role, topic, difficulty, mode }) => {
  const prompt = `
You are a strict interview question generator.

Generate ONE concise interview question.

Context:
- Role: ${role}
- Mode: ${mode}
- Topic: ${topic}
- Difficulty: ${difficulty}

Rules:
- Return ONLY the question text.
- No markdown.
- No preamble.
- If topic is DSA, ask a clear problem statement (inputs/outputs) but do NOT provide solution.
- If topic is HR, ask a behavioral question.
`;

  return (await generateText(prompt)).trim();
};

export const evaluateAnswer = async ({ question, answer, topic }) => {
  const prompt = `
You are an expert interviewer evaluating a candidate.

Question:
${question}

Candidate answer:
${answer}

Topic: ${topic}

Score each category from 0 to 10:
- understanding
- approach
- optimization
- communication

Return STRICT JSON only. No markdown. No explanation outside JSON.
Schema:
{
  "understanding": number,
  "approach": number,
  "optimization": number,
  "communication": number,
  "strengths": string[],
  "improvements": string[],
  "feedback": string
}
`;

  const text = await generateText(prompt);
  const parsed = extractFirstJsonObject(text);
  if (parsed) return parsed;

  // Fallback: keep the system running even if the model returns junk.
  return {
    understanding: 5,
    approach: 5,
    optimization: 5,
    communication: 5,
    strengths: [],
    improvements: ["Response could not be parsed; try again with more structure."],
    feedback: "Could not evaluate properly.",
  };
};

export const generateInsights = async ({ sessionSummary }) => {
  const prompt = `
You are an interview coach.

Given this session summary, generate a short improvement plan with next topics to study.
Return STRICT JSON only.

Session summary:
${sessionSummary}

Schema:
{
  "strengths": string[],
  "weaknesses": string[],
  "nextTopics": string[],
  "plan": string
}
`;

  const text = await generateText(prompt);
  return (
    extractFirstJsonObject(text) || {
      strengths: [],
      weaknesses: [],
      nextTopics: [],
      plan: "",
    }
  );
};
