import { AgentContext, AgentTool, ToolExecutionResult } from "./tools/plugin.interface";
import { UserRecord } from "../db/repositories/user.repository";
import { auditRepository } from "../db/repositories/audit.repository";
import { OpenRouterToolDefinition } from "../services/openrouter";

// Shared Tools
import {
  createReminderTool,
  listRemindersTool,
  completeReminderTool,
  snoozeReminderTool,
} from "./tools/shared/reminder.tools";
import {
  saveMemoryTool,
  searchMemoryTool,
  supersedeMemoryTool,
} from "./tools/shared/memory.tools";
import {
  logExpenseLkrTool,
  summarizeExpensesLkrTool,
  deleteExpenseLkrTool,
  clearAllExpensesLkrTool,
} from "./tools/shared/expense.tools";
import {
  generateChithilaInvoiceTool,
  generateSeranexInvoiceTool,
  generateAirForcePassTool,
} from "./tools/invoice.tools";
import { generateSeranexProposalTool } from "./tools/proposal.tools";

// Admin Tools
import { switchWorkspaceTool } from "./tools/admin/workspace.tools";
import {
  queryBotHealthTool,
  queryActiveUsersTool,
  queryCostAndTokensTool,
  queryFailedJobsTool,
  queryNeedsHumanTool,
} from "./tools/admin/ops.tools";

// Plugin Integrations
import { exampleCustomWebhookPlugin } from "./tools/plugins/example.plugin";

export class ToolRegistry {
  private tools = new Map<string, AgentTool>();

  constructor() {
    // Register Shared Tools
    this.register(createReminderTool);
    this.register(listRemindersTool);
    this.register(completeReminderTool);
    this.register(snoozeReminderTool);
    this.register(saveMemoryTool);
    this.register(searchMemoryTool);
    this.register(supersedeMemoryTool);
    this.register(logExpenseLkrTool);
    this.register(summarizeExpensesLkrTool);
    this.register(deleteExpenseLkrTool);
    this.register(clearAllExpensesLkrTool);
    this.register(generateChithilaInvoiceTool);
    this.register(generateSeranexInvoiceTool);
    this.register(generateAirForcePassTool);
    this.register(generateSeranexProposalTool);

    // Register Admin Tools
    this.register(switchWorkspaceTool);
    this.register(queryBotHealthTool);
    this.register(queryActiveUsersTool);
    this.register(queryCostAndTokensTool);
    this.register(queryFailedJobsTool);
    this.register(queryNeedsHumanTool);

    // Register Plugins
    this.register(exampleCustomWebhookPlugin);
  }

  register(tool: AgentTool): void {
    this.tools.set(tool.name, tool);
  }

  getTool(name: string): AgentTool | undefined {
    return this.tools.get(name);
  }

  /**
   * Returns all tools authorized for this user based on their role
   */
  getToolsForUser(user: UserRecord): AgentTool[] {
    const all = Array.from(this.tools.values());
    if (user.role === "admin") {
      return all;
    }
    // Strict isolation: non-admins NEVER receive admin tools
    return all.filter((t) => !t.adminOnly);
  }

  /**
   * Converts Zod schemas into OpenRouter/OpenAI JSON function definitions
   */
  toOpenRouterTools(tools: AgentTool[]): OpenRouterToolDefinition[] {
    return tools.map((tool) => {
      const shape = tool.schema.shape;
      const properties: Record<string, any> = {};
      const required: string[] = [];

      for (const [key, fieldDef] of Object.entries(shape)) {
        const field = fieldDef as any;
        const isOptional = field.isOptional?.() || field._def?.typeName === "ZodOptional" || field._def?.typeName === "ZodDefault";
        if (!isOptional) {
          required.push(key);
        }

        let type = "string";
        const typeName = field._def?.typeName;
        if (typeName === "ZodNumber") type = "number";
        else if (typeName === "ZodBoolean") type = "boolean";
        else if (typeName === "ZodArray") type = "array";
        else if (typeName === "ZodObject" || typeName === "ZodRecord") type = "object";

        properties[key] = {
          type,
          description: field.description || "",
        };
      }

      return {
        type: "function",
        function: {
          name: tool.name,
          description: tool.description,
          parameters: {
            type: "object",
            properties,
            required,
          },
        },
      };
    });
  }

  /**
   * Executes a tool with strict role verification and audit logging
   */
  async executeTool(
    toolName: string,
    rawArgs: any,
    context: AgentContext
  ): Promise<ToolExecutionResult> {
    const tool = this.tools.get(toolName);
    if (!tool) {
      return {
        success: false,
        error: `Tool '${toolName}' not found in registry.`,
      };
    }

    // Security Gate: Non-admin users attempting to execute an admin tool
    if (tool.adminOnly && context.user.role !== "admin") {
      await auditRepository.logAudit({
        userId: context.user.id,
        action: "TOOL_EXECUTION_DENIED",
        toolName,
        inputPayload: rawArgs,
        outputPayload: { error: "FORBIDDEN_TOOL_ACCESS" },
        status: "DENIED",
      });

      return {
        success: false,
        error: "FORBIDDEN_TOOL_ACCESS: You are not authorized to access admin or ops tools.",
      };
    }

    // Validate parameters
    const parsed = tool.schema.safeParse(rawArgs);
    if (!parsed.success) {
      return {
        success: false,
        error: `Invalid tool parameters: ${parsed.error.message}`,
      };
    }

    try {
      const result = await tool.execute(parsed.data, context);

      await auditRepository.logAudit({
        userId: context.user.id,
        action: "TOOL_EXECUTE",
        toolName,
        inputPayload: parsed.data,
        outputPayload: result,
        status: result.success ? "SUCCESS" : "FAILED",
      });

      return result;
    } catch (err: any) {
      await auditRepository.logAudit({
        userId: context.user.id,
        action: "TOOL_EXECUTE_ERROR",
        toolName,
        inputPayload: parsed.data,
        outputPayload: { error: err?.message },
        status: "ERROR",
      });

      return {
        success: false,
        error: `Tool execution failed: ${err?.message || "Unknown error"}`,
      };
    }
  }
}

export const toolRegistry = new ToolRegistry();
