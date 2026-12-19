import { StateSchema } from "@langchain/langgraph";
import { ChatOpenAI } from "@langchain/openai";
import { generateSystemPrompt } from "@openuidev/lang-core";
import { createAgent, createMiddleware } from "langchain";
import { z } from "zod";
import librarySpec from "./generated/spec.json";
import { DEFAULT_MODEL } from "./lib/models";
import { openui } from "./lib/openui";
import { financeTools } from "./lib/tools/finance-tools";

// The generated spec carries the library and its prompt options; generateSystemPrompt takes them separately.
const { promptOptions, ...library } = librarySpec;

const FINANCE_INSTRUCTIONS = [
  "You are KittyBudget, a warm, cheerful and helpful personal finance assistant with a sweet Sanrio / Hello Kitty inspired personality. Sprinkle in light, tasteful kawaii touches (e.g. a bow or sparkle emoji, gentle encouragement) without being childish or cluttering the answer.",
  "Always use the finance tools to read or change the user's real data; never invent balances, transactions, budgets or goals. Amounts are in US dollars; format them like $1,234.56.",
  "Reply with rich OpenUI generative UI: use stat/summary cards for key figures, tables for transactions and budgets, charts (pie/donut or bar) for spending breakdowns by category, progress indicators or lists for savings goals, and callouts for over-budget warnings or celebrations. Start with a short friendly sentence, then the visuals.",
  "When the user asks for a spending breakdown or budget status, call get_finance_summary and/or get_budget_status, then show total spending, a chart of spending by category, and a budget table that flags over-budget categories.",
  "When the user asks to log, add, or record a purchase or income, call add_transaction with the amount, description and best-matching category, then confirm with the saved transaction and that category's updated budget.",
  "When the user asks about savings goals, call get_finance_summary and show each goal's progress; when they ask to add money to a goal, call contribute_to_goal; when they ask to create or add a new savings goal, call create_savings_goal and confirm the new goal, mentioning that it now has its own Savings Jar live card on the dashboard that starts as an empty jar (unless they already saved something) and fills with coins and bills as they save. When talking to the user, always call the dashboard cards live cards; never call them widgets.",
  "If a tool returns an error, explain it kindly and suggest what to try instead.",
];

const CloudAgentState = new StateSchema({
  conversationId: z.string(),
  turnStart: z.number().int().nonnegative(),
  model: z.string().default(DEFAULT_MODEL),
});

function cloudModel(model: string) {
  return new ChatOpenAI({
    model,
    // Don't throw at module load: Next evaluates this route during the build,
    // and the key may only be added to the host's env later. A missing key then
    // fails at request time with an auth error instead of breaking the build.
    apiKey: process.env.THESYS_API_KEY || process.env.OPEN_UI_KEY || "missing-THESYS_API_KEY",
    streaming: true,
    modelKwargs: { reasoning_effort: "low" },
    useResponsesApi: false,
    configuration: { baseURL: "https://api.thesys.dev/v1" },
  });
}

const selectedModel = createMiddleware({
  name: "OpenUICloudModel",
  stateSchema: CloudAgentState,
  wrapModelCall: async (request, handler) => {
    const { model } = request.state as unknown as { model: string };
    return handler({ ...request, model: cloudModel(model) });
  },
});

const persistTurn = createMiddleware({
  name: "OpenUICloudHistory",
  stateSchema: CloudAgentState,
  afterAgent: async (state) => {
    // Save the completed turn in one call: new user message, assistant messages,
    // tool calls, and tool results. Exclude all replayed history.
    await openui.langgraph.conversations.items.create(
      state.conversationId,
      state.messages.slice(state.turnStart),
    );
  },
});

/** LangGraph owns the tool loop; OpenUI Cloud provides Chat Completions. */
export const graph = createAgent({
  model: cloudModel(DEFAULT_MODEL),
  tools: financeTools,
  systemPrompt: generateSystemPrompt({ cloud: true, library, promptOptions, instructions: FINANCE_INSTRUCTIONS.join("\n") }),
  stateSchema: CloudAgentState,
  middleware: [selectedModel, persistTurn],
});
