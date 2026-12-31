import { query } from "../client";

export interface ExpenseRecord {
  id: string;
  user_id: string;
  workspace: string;
  amount_lkr: number;
  merchant: string | null;
  category: string;
  expense_date: string;
  raw_text: string | null;
  receipt_url: string | null;
  created_at: Date;
}

export interface ExpenseSummary {
  total_lkr: number;
  count: number;
  by_category: { category: string; amount_lkr: number; count: number }[];
  recent: ExpenseRecord[];
}

export class ExpenseRepository {
  async logExpense(params: {
    userId: string;
    workspace?: string;
    amountLkr: number;
    merchant?: string | null;
    category?: string;
    expenseDate?: string;
    rawText?: string | null;
    receiptUrl?: string | null;
  }): Promise<ExpenseRecord> {
    const res = await query<ExpenseRecord>(
      `INSERT INTO expenses (
        user_id, workspace, amount_lkr, merchant, category, expense_date, raw_text, receipt_url
      ) VALUES ($1, $2, $3, $4, $5, COALESCE($6::date, CURRENT_DATE), $7, $8)
      RETURNING *`,
      [
        params.userId,
        params.workspace || "finance",
        params.amountLkr,
        params.merchant || null,
        params.category || "General",
        params.expenseDate || null,
        params.rawText || null,
        params.receiptUrl || null,
      ]
    );
    return res.rows[0];
  }

  async summarizeExpenses(params: {
    userId: string;
    workspace?: string;
    startDate?: string;
    endDate?: string;
  }): Promise<ExpenseSummary> {
    let whereSql = `WHERE user_id = $1`;
    const queryParams: any[] = [params.userId];

    if (params.workspace) {
      queryParams.push(params.workspace);
      whereSql += ` AND workspace = $${queryParams.length}`;
    }

    if (params.startDate) {
      queryParams.push(params.startDate);
      whereSql += ` AND expense_date >= $${queryParams.length}::date`;
    }

    if (params.endDate) {
      queryParams.push(params.endDate);
      whereSql += ` AND expense_date <= $${queryParams.length}::date`;
    }

    const totalRes = await query<{ total: string; count: string }>(
      `SELECT COALESCE(SUM(amount_lkr), 0) as total, COUNT(*) as count FROM expenses ${whereSql}`,
      queryParams
    );

    const catRes = await query<{ category: string; amount: string; count: string }>(
      `SELECT category, SUM(amount_lkr) as amount, COUNT(*) as count
       FROM expenses ${whereSql}
       GROUP BY category
       ORDER BY amount DESC`,
      queryParams
    );

    const recentRes = await query<ExpenseRecord>(
      `SELECT * FROM expenses ${whereSql} ORDER BY expense_date DESC, created_at DESC LIMIT 5`,
      queryParams
    );

    return {
      total_lkr: parseFloat(totalRes.rows[0]?.total || "0"),
      count: parseInt(totalRes.rows[0]?.count || "0", 10),
      by_category: catRes.rows.map((r) => ({
        category: r.category,
        amount_lkr: parseFloat(r.amount),
        count: parseInt(r.count, 10),
      })),
      recent: recentRes.rows,
    };
  }

  async getYesterdaysExpenses(userId: string, workspace?: string): Promise<{ total_lkr: number; count: number; items: ExpenseRecord[] }> {
    let sql = `
      SELECT * FROM expenses
      WHERE user_id = $1
        AND expense_date = (CURRENT_DATE - INTERVAL '1 day')::date
    `;
    const params: any[] = [userId];
    if (workspace) {
      params.push(workspace);
      sql += ` AND workspace = $${params.length}`;
    }
    sql += ` ORDER BY created_at ASC`;

    const res = await query<ExpenseRecord>(sql, params);
    const total = res.rows.reduce((sum, item) => sum + Number(item.amount_lkr), 0);

    return {
      total_lkr: total,
      count: res.rows.length,
      items: res.rows,
    };
  }

  async deleteLatestOrMatchingExpense(params: {
    userId: string;
    workspace?: string;
    expenseId?: string;
    amountLkr?: number;
    merchantQuery?: string;
  }): Promise<ExpenseRecord | null> {
    if (params.expenseId) {
      const res = await query<ExpenseRecord>(
        `DELETE FROM expenses WHERE id = $1 AND user_id = $2 RETURNING *`,
        [params.expenseId, params.userId]
      );
      return res.rows[0] || null;
    }

    let sql = `SELECT * FROM expenses WHERE user_id = $1`;
    const args: any[] = [params.userId];
    if (params.workspace) {
      args.push(params.workspace);
      sql += ` AND workspace = $${args.length}`;
    }
    if (params.amountLkr) {
      args.push(params.amountLkr);
      sql += ` AND ABS(amount_lkr - $${args.length}) < 1`;
    }
    if (params.merchantQuery) {
      args.push(`%${params.merchantQuery.trim()}%`);
      sql += ` AND (LOWER(COALESCE(merchant, '')) LIKE LOWER($${args.length}) OR LOWER(COALESCE(raw_text, '')) LIKE LOWER($${args.length}) OR LOWER(category) LIKE LOWER($${args.length}))`;
    }
    sql += ` ORDER BY created_at DESC LIMIT 1`;

    const found = await query<ExpenseRecord>(sql, args);
    const target = found.rows[0];
    if (!target) return null;

    const deleted = await query<ExpenseRecord>(
      `DELETE FROM expenses WHERE id = $1 AND user_id = $2 RETURNING *`,
      [target.id, params.userId]
    );
    return deleted.rows[0] || null;
  }

  async clearAllExpenses(params: {
    userId: string;
    workspace?: string;
  }): Promise<{ deleted_count: number; deleted_total_lkr: number }> {
    let sql = `DELETE FROM expenses WHERE user_id = $1`;
    const args: any[] = [params.userId];
    if (params.workspace) {
      args.push(params.workspace);
      sql += ` AND workspace = $${args.length}`;
    }
    sql += ` RETURNING amount_lkr`;

    const res = await query<{ amount_lkr: string }>(sql, args);
    const deletedTotal = res.rows.reduce((sum, r) => sum + Number(r.amount_lkr || 0), 0);
    return {
      deleted_count: res.rowCount || res.rows.length,
      deleted_total_lkr: deletedTotal,
    };
  }
}

export const expenseRepository = new ExpenseRepository();
