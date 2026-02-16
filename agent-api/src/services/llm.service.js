/**
 * LLM Service
 * Handles communication with Ollama and OpenAI
 */

import OpenAI from "openai";
import { config } from "../config/index.js";

let openaiClient = null;

/**
 * Initialize OpenAI client if needed
 */
export function initOpenAI() {
  if (config.llm.provider === "openai" && config.llm.openai.apiKey) {
    openaiClient = new OpenAI({ apiKey: config.llm.openai.apiKey });
    return openaiClient;
  }
  return null;
}

/**
 * Get OpenAI client instance
 */
export function getOpenAIClient() {
  if (!openaiClient) {
    openaiClient = initOpenAI();
  }
  return openaiClient;
}

/**
 * Call Ollama API
 */
export async function callOllama(prompt) {
  const { ollama } = config.llm;

  const response = await fetch(`${ollama.baseUrl}/api/chat`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      model: ollama.model,
      messages: [
        { role: "system", content: "You are an internal operations + engineering assistant." },
        { role: "user", content: prompt },
      ],
      stream: false,
      options: { temperature: 0.1, top_p: 0.9 },
    }),
  });

  if (!response.ok) {
    const error = await response.text();
    throw new Error(`Ollama error: ${error}`);
  }

  const data = await response.json();
  return data?.message?.content ?? "";
}

/**
 * Call OpenAI API
 */
export async function callOpenAI(prompt) {
  const client = getOpenAIClient();
  if (!client) {
    throw new Error("OpenAI client not initialized");
  }

  const response = await client.responses.create({
    model: config.llm.openai.model,
    input: [
      { role: "system", content: "You are an internal operations + engineering assistant." },
      { role: "user", content: prompt },
    ],
  });

  return response.output_text ?? "";
}

/**
 * Call appropriate LLM based on provider config
 */
export async function callLLM(prompt) {
  const { provider } = config.llm;

  if (provider === "ollama") {
    return await callOllama(prompt);
  } else if (provider === "openai") {
    return await callOpenAI(prompt);
  } else {
    throw new Error(`Unknown LLM provider: ${provider}`);
  }
}

/**
 * Get current model name
 */
export function getCurrentModel() {
  const { provider, ollama, openai } = config.llm;
  return provider === "openai" ? openai.model : ollama.model;
}
