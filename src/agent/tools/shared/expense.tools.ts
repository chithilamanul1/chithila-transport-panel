import { z } from "zod";
import { AgentTool } from "../plugin.interface";
import { expenseRepository } from "../../../db/repositories/expense.repository";
import { formatLKR } from "../../../utils/currency";

export const logExpenseLkrTool: AgentTool = {
  name: "log_expense_lkr",
  description: "Logs an expense in Sri Lankan Rupees (LKR) with category, merchant, and optional date.",
  adminOnly: false,
  schema: z.object({
    amount_lkr: z.number().positive().describe("Amount spent in LKR"),
    merchant: z.string().optional().describe("Store, vendor, or merchant name (e.g. 'Keells', 'Dialog', 'Cargills')"),
    category: z.string().optional().default("General").describe("Category e.g. Food, Fuel, Groceries, Transport, Bills, Shopping"),
    date: z.string().optional().describe("Date in YYYY-MM-DD or leave empty for today"),
    description: z.string().optional().describe("Notes on items bought"),
  }),
  execute: async (args, context) => {
    const expense = await expenseRepository.logExpense({
      userId: context.user.id,
      workspace: context.workspace,
      amountLkr: args.amount_lkr,
      merchant: args.merchant,
      category: args.category,
      expenseDate: args.date,
      rawText: args.description,
    });

    return {
      success: true,
      result: {
        id: expense.id,
        amount: formatLKR(Number(expense.amount_lkr)),
        merchant: expense.merchant,
        category: expense.category,
        date: expense.expense_date,
      },
    };
  },
};

export const summarizeExpensesLkrTool: AgentTool = {
  name: "summarize_expenses_lkr",
  description: "Summarizes LKR spending across a given date range or this month.",
  adminOnly: false,
  schema: z.object({
    start_date: z.string().optional().describe("Start date YYYY-MM-DD"),
    end_date: z.string().optional().describe("End date YYYY-MM-DD"),
  }),
  execute: async (args, context) => {
    const summary = await expenseRepository.summarizeExpenses({
      userId: context.user.id,
      workspace: context.user.role === "admin" ? context.workspace : undefined,
      startDate: args.start_date,
      endDate: args.end_date,
    });

    return {
      success: true,
      result: {
        total: formatLKR(summary.total_lkr),
        count: summary.count,
        breakdown: summary.by_category.map((c) => ({
          category: c.category,
          amount: formatLKR(c.amount_lkr),
          count: c.count,
        })),
      },
    };
  },
};

export const deleteExpenseLkrTool: AgentTool = {
  name: "delete_expense_lkr",
  description:
    "Deletes one specific or the most recent accidentally added expense in LKR. Supports matching by expense ID, amount, or merchant/description keyword.",
  adminOnly: false,
  schema: z.object({
    expense_id: z.string().optional().describe("Exact expense UUID if known"),
    amount_lkr: z.number().positive().optional().describe("Amount in LKR to match"),
    merchant_query: z.string().optional().describe("Merchant, category, or description keyword to match"),
  }),
  execute: async (args, context) => {
    const deleted = await expenseRepository.deleteLatestOrMatchingExpense({
      userId: context.user.id,
      workspace: context.user.role === "admin" ? context.workspace : undefined,
      expenseId: args.expense_id,
      amountLkr: args.amount_lkr,
      merchantQuery: args.merchant_query,
    });

    if (!deleted) {
      return {
        success: false,
        error: "No matching expense found to delete.",
      };
    }

    return {
      success: true,
      result: {
        deleted_id: deleted.id,
        amount: formatLKR(Number(deleted.amount_lkr)),
        merchant: deleted.merchant,
        category: deleted.category,
        date: deleted.expense_date,
      },
    };
  },
};

export const clearAllExpensesLkrTool: AgentTool = {
  name: "clear_all_expenses_lkr",
  description:
    "Clears ALL logged expenses for the current user so they can reset test data and start fresh from LKR 0.00. Only call when the user explicitly confirms they want to wipe all expenses.",
  adminOnly: false,
  schema: z.object({
    confirmed: z.boolean().describe("Must be true only after the user explicitly confirmed clearing all expenses"),
  }),
  execute: async (args, context) => {
    if (!args.confirmed) {
      return {
        success: false,
        error: "Confirmation required before clearing all expenses.",
      };
    }

    const cleared = await expenseRepository.clearAllExpenses({
      userId: context.user.id,
      workspace: context.user.role === "admin" ? context.workspace : undefined,
    });

    return {
      success: true,
      result: {
        deleted_count: cleared.deleted_count,
        deleted_total: formatLKR(cleared.deleted_total_lkr),
        remaining_total: formatLKR(0),
      },
    };
  },
};
