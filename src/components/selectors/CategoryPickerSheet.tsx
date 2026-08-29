import React, { useState, useMemo } from 'react';
import { Search, Check, Tag, Sparkles, Plus, X, Palette } from 'lucide-react';
import { BottomSheet } from '../ui/BottomSheet';
import { Category } from '../../types';
import { useTransactionStore } from '../../store/useTransactionStore';
import { useToastStore } from '../../store/useToastStore';
import { triggerHaptic } from '../../utils/haptics';

interface CategoryPickerSheetProps {
  isOpen: boolean;
  onClose: () => void;
  selectedCategoryId: string;
  selectedSubcategory?: string;
  onSelect: (categoryId: string, subcategory?: string) => void;
  type?: 'expense' | 'income' | 'all';
}

const CATEGORY_COLORS = [
  '#10B981', '#3B82F6', '#8B5CF6', '#EC4899', '#F59E0B', '#EF4444', '#14B8A6', '#6366F1'
];

export const CategoryPickerSheet: React.FC<CategoryPickerSheetProps> = ({
  isOpen,
  onClose,
  selectedCategoryId,
  selectedSubcategory,
  onSelect,
  type = 'expense',
}) => {
  const { categories, addCategory } = useTransactionStore();
  const { showToast } = useToastStore();
  const [searchQuery, setSearchQuery] = useState('');

  // Add custom category state
  const [isAddingCategory, setIsAddingCategory] = useState(false);
  const [newCatName, setNewCatName] = useState('');
  const [newCatColor, setNewCatColor] = useState(CATEGORY_COLORS[0]);
  const [newSubcats, setNewSubcats] = useState('');

  const filteredCategories = useMemo(() => {
    let list = (categories || []).filter(Boolean);
    if (type !== 'all') {
      list = list.filter((c) => c && c.type === type);
    }
    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase().trim();
      list = list.filter(
        (c) =>
          (c.name && c.name.toLowerCase().includes(q)) ||
          c.subcategories?.some((s) => s.toLowerCase().includes(q))
      );
    }
    return list;
  }, [categories, type, searchQuery]);

  // Top 4 recent / frequent categories
  const recentCategories = useMemo(() => {
    return (categories || []).filter((c) => c && (type === 'all' || c.type === type)).slice(0, 4);
  }, [categories, type]);

  const handleSelect = (catId: string, subcat?: string) => {
    triggerHaptic('selection');
    onSelect(catId, subcat);
    onClose();
  };

  const handleCreateCategory = async () => {
    if (!newCatName.trim()) {
      showToast('Please enter a category name');
      return;
    }

    const subcategoryList = newSubcats
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);

    try {
      const newCat = await addCategory({
        name: newCatName.trim(),
        type: type === 'income' ? 'income' : 'expense',
        color: newCatColor,
        icon: 'Tag',
        subcategories: subcategoryList.length > 0 ? subcategoryList : undefined,
        isDefault: false,
      });

      triggerHaptic('success');
      showToast(`Category "${newCat.name}" created`);
      setNewCatName('');
      setNewSubcats('');
      setIsAddingCategory(false);
      handleSelect(newCat.id);
    } catch {
      triggerHaptic('error');
      showToast('Failed to create category');
    }
  };

  return (
    <BottomSheet
      isOpen={isOpen}
      onClose={() => {
        setIsAddingCategory(false);
        onClose();
      }}
      title="Select Category"
      subtitle={type === 'income' ? 'Choose income category' : 'Choose expense category'}
    >
      <div className="space-y-4">
        {/* Search Bar */}
        <div className="relative">
          <Search className="w-4 h-4 text-slate-400 dark:text-neutral-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            placeholder="Search categories or subcategories..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="w-full glass-panel-subtle rounded-2xl pl-9.5 pr-4 py-2.5 text-xs text-slate-900 dark:text-neutral-100 placeholder:text-slate-400 dark:placeholder:text-neutral-500 focus:outline-none focus:border-slate-400 dark:focus:border-white/30"
          />
        </div>

        {/* Create Category Inline Form */}
        {isAddingCategory ? (
          <div className="p-3.5 glass-card rounded-2xl space-y-3 border border-[var(--color-accent)]/30 animate-in fade-in duration-200">
            <div className="flex items-center justify-between">
              <div className="text-xs font-bold text-slate-900 dark:text-neutral-100">
                New {type === 'income' ? 'Income' : 'Expense'} Category
              </div>
              <button
                type="button"
                onClick={() => setIsAddingCategory(false)}
                className="p-1 text-slate-400 hover:text-slate-200 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-2">
              <input
                type="text"
                placeholder="Category Name (e.g. Subscriptions, Pet Care)"
                value={newCatName}
                onChange={(e) => setNewCatName(e.target.value)}
                className="w-full glass-panel-subtle rounded-xl px-3 py-2 text-xs text-slate-900 dark:text-neutral-100 focus:outline-none focus:ring-1 focus:ring-[var(--color-accent)]"
              />

              <input
                type="text"
                placeholder="Subcategories comma separated (optional)"
                value={newSubcats}
                onChange={(e) => setNewSubcats(e.target.value)}
                className="w-full glass-panel-subtle rounded-xl px-3 py-2 text-xs text-slate-900 dark:text-neutral-100 focus:outline-none"
              />

              <div>
                <label className="text-[11px] font-medium text-slate-400 dark:text-neutral-500 mb-1 block">Badge Color</label>
                <div className="flex items-center gap-1.5">
                  {CATEGORY_COLORS.map((c) => (
                    <button
                      key={c}
                      type="button"
                      onClick={() => setNewCatColor(c)}
                      className={`w-6 h-6 rounded-full transition-transform cursor-pointer ${
                        newCatColor === c ? 'scale-110 ring-2 ring-[var(--text-primary)] ring-offset-2 ring-offset-[var(--bg-canvas)]' : 'opacity-70 hover:opacity-100'
                      }`}
                      style={{ backgroundColor: c }}
                    />
                  ))}
                </div>
              </div>

              <div className="pt-1">
                <button
                  type="button"
                  onClick={handleCreateCategory}
                  className="w-full py-2 px-3 rounded-xl bg-[var(--text-primary)] text-[var(--bg-canvas)] text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer shadow-sm hover:opacity-90"
                >
                  <Check className="w-3.5 h-3.5 stroke-[2.5]" />
                  <span>Create Category</span>
                </button>
              </div>
            </div>
          </div>
        ) : (
          <button
            type="button"
            onClick={() => {
              triggerHaptic('light');
              setIsAddingCategory(true);
            }}
            className="w-full py-2 px-3 rounded-xl glass-panel-subtle hover:glass-card border border-dashed border-slate-300 dark:border-white/10 flex items-center justify-center gap-2 text-xs font-semibold text-slate-700 dark:text-neutral-300 cursor-pointer transition-colors"
          >
            <Plus className="w-4 h-4 text-[var(--color-accent)]" />
            <span>Create Custom Category</span>
          </button>
        )}

        {/* Quick Recent Chips (if no search query) */}
        {!searchQuery.trim() && recentCategories.length > 0 && (
          <div className="space-y-1.5">
            <div className="text-[11px] font-medium text-slate-500 dark:text-neutral-400 flex items-center gap-1">
              <Sparkles className="w-3 h-3 text-slate-400 dark:text-neutral-400" />
              <span>Frequent</span>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {recentCategories.map((c) => (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => handleSelect(c.id)}
                  className={`py-1.5 px-3 rounded-full text-xs font-medium border transition-colors cursor-pointer flex items-center gap-1.5 ${
                    selectedCategoryId === c.id
                      ? 'bg-slate-900 text-white dark:bg-neutral-100 dark:text-neutral-950 border-transparent font-semibold shadow-xs'
                      : 'glass-panel-subtle hover:glass-card text-slate-700 dark:text-neutral-300'
                  }`}
                >
                  <span className="w-2 h-2 rounded-full" style={{ backgroundColor: c.color || '#10B981' }} />
                  <span>{c.name}</span>
                </button>
              ))}
            </div>
          </div>
        )}

        {/* Main List */}
        <div className="glass-card rounded-2xl p-1 divide-y divide-slate-100 dark:divide-white/[0.04] max-h-[42vh] overflow-y-auto">
          {filteredCategories.map((cat) => {
            const isSelected = selectedCategoryId === cat.id && !selectedSubcategory;

            return (
              <div key={cat.id} className="pt-1 first:pt-0">
                <button
                  type="button"
                  onClick={() => handleSelect(cat.id)}
                  className={`w-full py-2.5 px-3 rounded-xl flex items-center justify-between transition-colors cursor-pointer ${
                    isSelected ? 'bg-slate-100 dark:bg-white/[0.08]' : 'hover:bg-slate-50/60 dark:hover:bg-white/[0.03]'
                  }`}
                >
                  <div className="flex items-center gap-3">
                    <div
                      className="w-8 h-8 rounded-lg flex items-center justify-center text-xs font-semibold"
                      style={{
                        backgroundColor: `${cat.color || '#10B981'}15`,
                        color: cat.color || '#10B981',
                      }}
                    >
                      <Tag className="w-4 h-4" />
                    </div>
                    <span className="text-xs font-medium text-slate-900 dark:text-neutral-200">{cat.name}</span>
                  </div>

                  {isSelected && <Check className="w-4 h-4 text-emerald-500 dark:text-emerald-400 stroke-[2.5]" />}
                </button>

                {/* Subcategories */}
                {cat.subcategories && cat.subcategories.length > 0 && (
                  <div className="pl-11 pr-2 py-1 flex flex-wrap gap-1">
                    {cat.subcategories.map((sub) => {
                      const isSubSelected =
                        selectedCategoryId === cat.id && selectedSubcategory === sub;

                      return (
                        <button
                          key={sub}
                          type="button"
                          onClick={() => handleSelect(cat.id, sub)}
                          className={`text-[11px] py-1 px-2.5 rounded-lg border transition-colors cursor-pointer ${
                            isSubSelected
                              ? 'bg-emerald-500/20 text-emerald-700 dark:text-emerald-300 border-emerald-500/40 font-medium'
                              : 'glass-panel-subtle hover:glass-card text-slate-600 dark:text-neutral-400'
                          }`}
                        >
                          {sub}
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            );
          })}

          {filteredCategories.length === 0 && (
            <div className="py-8 text-center text-xs text-slate-400 dark:text-neutral-500">
              No categories match "{searchQuery}"
            </div>
          )}
        </div>
      </div>
    </BottomSheet>
  );
};
