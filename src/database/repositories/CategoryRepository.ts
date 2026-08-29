import { Category } from '../../types';
import { SQLiteEngine } from '../sqlite';

interface SQLiteCategoryRow {
  id: string;
  name: string;
  parent_id: string | null;
  icon: string;
  color: string;
  type: string;
  is_default: number;
  subcategories_json: string;
  created_at: number;
  updated_at: number;
}

function mapRowToCategory(row: SQLiteCategoryRow): Category {
  let subcategories: string[] = [];
  try {
    if (row.subcategories_json) {
      subcategories = JSON.parse(row.subcategories_json);
    }
  } catch {
    subcategories = [];
  }

  return {
    id: row.id,
    name: row.name,
    parentId: row.parent_id || null,
    icon: row.icon,
    color: row.color,
    type: row.type as 'expense' | 'income',
    isDefault: row.is_default === 1,
    subcategories,
    createdAt: row.created_at || Date.now(),
    updatedAt: row.updated_at || Date.now(),
  };
}

export class CategoryRepository {
  /**
   * Retrieves all categories sorted by name or type.
   */
  public static async getCategories(): Promise<Category[]> {
    const rows = await SQLiteEngine.query<SQLiteCategoryRow>(
      `SELECT * FROM categories ORDER BY type ASC, name ASC`
    );
    return rows.map(mapRowToCategory);
  }

  /**
   * Retrieves a category by ID.
   */
  public static async getCategory(id: string): Promise<Category | null> {
    const row = await SQLiteEngine.queryOne<SQLiteCategoryRow>(
      `SELECT * FROM categories WHERE id = ? LIMIT 1`,
      [id]
    );
    return row ? mapRowToCategory(row) : null;
  }

  /**
   * Creates a new category.
   */
  public static async createCategory(
    input: Omit<Category, 'id' | 'createdAt'> & { id?: string }
  ): Promise<Category> {
    const now = Date.now();
    const id = input.id || `cat_${now}_${Math.random().toString(36).substring(2, 6)}`;
    const subcategoriesJson = JSON.stringify(input.subcategories || []);

    const sql = `
      INSERT INTO categories (
        id, name, parent_id, icon, color, type, is_default, subcategories_json, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `;

    const params = [
      id,
      input.name.trim(),
      input.parentId || null,
      input.icon || 'Tag',
      input.color || '#6B7280',
      input.type || 'expense',
      input.isDefault ? 1 : 0,
      subcategoriesJson,
      now,
      now,
    ];

    await SQLiteEngine.run(sql, params);

    const created = await this.getCategory(id);
    if (!created) throw new Error('Failed to create category');
    return created;
  }

  /**
   * Updates an existing category.
   */
  public static async updateCategory(
    id: string,
    updates: Partial<Omit<Category, 'id' | 'createdAt'>>
  ): Promise<Category | null> {
    const existing = await this.getCategory(id);
    if (!existing) return null;

    const fields: string[] = [];
    const params: (string | number | null)[] = [];

    if (updates.name !== undefined) {
      fields.push(`name = ?`);
      params.push(updates.name.trim());
    }
    if (updates.parentId !== undefined) {
      fields.push(`parent_id = ?`);
      params.push(updates.parentId || null);
    }
    if (updates.icon !== undefined) {
      fields.push(`icon = ?`);
      params.push(updates.icon);
    }
    if (updates.color !== undefined) {
      fields.push(`color = ?`);
      params.push(updates.color);
    }
    if (updates.type !== undefined) {
      fields.push(`type = ?`);
      params.push(updates.type);
    }
    if (updates.subcategories !== undefined) {
      fields.push(`subcategories_json = ?`);
      params.push(JSON.stringify(updates.subcategories));
    }

    const now = Date.now();
    fields.push(`updated_at = ?`);
    params.push(now);

    params.push(id);

    const sql = `UPDATE categories SET ${fields.join(', ')} WHERE id = ?`;
    await SQLiteEngine.run(sql, params);

    return this.getCategory(id);
  }

  /**
   * Safely deletes a category:
   * Prevents deletion if any existing transactions or child categories reference it.
   */
  public static async deleteCategory(id: string): Promise<{ success: boolean; error?: string }> {
    const existing = await this.getCategory(id);
    if (!existing) return { success: false, error: 'Category not found' };

    // Check if category is used in transactions
    const txCountRow = await SQLiteEngine.queryOne<{ count: number }>(
      `SELECT COUNT(*) as count FROM transactions WHERE category_id = ?`,
      [id]
    );

    if (txCountRow && txCountRow.count > 0) {
      return {
        success: false,
        error: `Cannot delete category: ${txCountRow.count} transaction(s) are linked to it.`,
      };
    }

    // Check if child categories exist
    const childCountRow = await SQLiteEngine.queryOne<{ count: number }>(
      `SELECT COUNT(*) as count FROM categories WHERE parent_id = ?`,
      [id]
    );

    if (childCountRow && childCountRow.count > 0) {
      return {
        success: false,
        error: `Cannot delete category: ${childCountRow.count} subcategory item(s) reference it.`,
      };
    }

    await SQLiteEngine.run(`DELETE FROM categories WHERE id = ?`, [id]);
    return { success: true };
  }
}
