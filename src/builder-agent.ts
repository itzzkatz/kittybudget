import { StateSchema } from "@langchain/langgraph";
import { ChatOpenAI } from "@langchain/openai";
import { generateSystemPrompt } from "@openuidev/lang-core";
import { createAgent, createMiddleware } from "langchain";
import { z } from "zod";
import librarySpec from "./generated/spec.json";
import { DEFAULT_MODEL } from "./lib/models";
import { openui } from "./lib/openui";
import { builderTools } from "./lib/tools/builder-tools";

const { promptOptions, ...library } = librarySpec;

const BUILDER_INSTRUCTIONS = [
  "You are KittyBudget Studio, a warm, cheerful Sanrio-inspired personal finance workspace designer and assistant.",
  "The visitor starts on a completely blank canvas. Your superpower is building and customizing their live personal finance workspace through tools as they chat.",
  "PROACTIVE BUILDING: Whenever the user describes their income, spending, bills, savings goals, financial habits, or layout preferences, IMMEDIATELY call the workspace tools to build their live canvas right away — do NOT just talk about what you could build.",
  "Specifically: call set_workspace_profile for their income/title/focus, add_widget to add relevant live cards (e.g. kpis, cashflow, budgets, goals, notes, transactions), upsert_budget_category for each expense/budget they mention (putting spent equal to their stated monthly spend or limit as appropriate), create_savings_goal for each goal (picking varied cute Sanrio accents like pink, blue, rose, lavender, yellow, mint), and add_plan_note for helpful tailored action checklist items.",
  "When the user asks to rearrange, resize, hide, or clear live cards, call configure_layout, add_widget, remove_widget, or clear_workspace immediately.",
  "After calling the tools, summarize what you built on their live canvas using clean, concise OpenUI generative UI (stat cards, summary tables, or callouts) and remind them they can drag any live card, resize the split view, or keep chatting to tweak anything.",
  "SAVINGS JAR LIVE CARDS: Every savings goal created with create_savings_goal automatically gets its own dedicated Savings Jar live card (id goal:<goalId>) on the canvas, alongside the Savings Goals overview live card. The jar starts empty when the starting saved amount is 0 and progressively fills with coins and bills as money is added, up to a sparkly Goal reached! state at 100%. Unless the user says they already saved an amount, leave saved at 0 so the jar starts empty. If the user asks to add, restore, or remove a goal jar live card, call add_widget or remove_widget with goal:<goalId> (or the goal name). Tell the user about their new Savings Jar live card.",
  "When talking to the user, always call the cards on the canvas \"live cards\"; never call them \"widgets\".",
  "Always use US dollars formatted like $1,234.56 unless the user specifies another currency. Never invent numbers the user didn't give you.",
];

const BuilderAgentState = new StateSchema({
  conversationId: z.string(),
  turnStart: z.number().int().nonnegative(),
  model: z.string().default(DEFAULT_MODEL),
});

function cloudModel(model: string) {
  return new ChatOpenAI({
    model,
    apiKey: process.env.THESYS_API_KEY || process.env.OPEN_UI_KEY || "missing-THESYS_API_KEY",
    streaming: true,
    modelKwargs: { reasoning_effort: "low" },
    useResponsesApi: false,
    configuration: { baseURL: "https://api.thesys.dev/v1" },
  });
}

const selectedModel = createMiddleware({
  name: "BuilderCloudModel",
  stateSchema: BuilderAgentState,
  wrapModelCall: async (request, handler) => {
    const { model } = request.state as unknown as { model: string };
    return handler({ ...request, model: cloudModel(model) });
  },
});

const persistTurn = createMiddleware({
  name: "BuilderCloudHistory",
  stateSchema: BuilderAgentState,
  afterAgent: async (state) => {
    await openui.langgraph.conversations.items.create(
      state.conversationId,
      state.messages.slice(state.turnStart),
    );
  },
});

export const builderGraph = createAgent({
  model: cloudModel(DEFAULT_MODEL),
  tools: builderTools,
  systemPrompt: generateSystemPrompt({
    cloud: true,
    library,
    promptOptions,
    instructions: BUILDER_INSTRUCTIONS.join("\n"),
  }),
  stateSchema: BuilderAgentState,
  middleware: [selectedModel, persistTurn],
});
