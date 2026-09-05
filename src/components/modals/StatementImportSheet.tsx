import React, { useState, useMemo, useRef, useEffect } from 'react';
import {
  FileText,
  Check,
  Search,
  CheckSquare,
  Square,
  AlertTriangle,
  Upload,
  Loader2,
  Filter,
  Layers,
  Edit2,
  RotateCcw,
  SlidersHorizontal,
  ChevronDown,
  ChevronUp,
  Info,
  ArrowRight,
  ShieldCheck,
  CheckCircle2,
  X,
  FileSpreadsheet,
} from 'lucide-react';
import { BottomSheet } from '../ui/BottomSheet';
import { useTransactionStore } from '../../store/useTransactionStore';
import { useToastStore } from '../../store/useToastStore';
import { formatINR } from '../../utils/formatters';
import { PaymentMethod, TransactionType } from '../../types';
import { triggerHaptic } from '../../utils/haptics';
import { StatementService, computeSummary } from '../../domain/statement/statementService';
import {
  ColumnMapping,
  NormalizedStatementTransaction,
  StatementFileType,
  StatementParseResult,
  StatementParseSummary,
} from '../../domain/statement/types';
import { createSampleStatementFile } from '../../domain/statement/fixtures';

interface StatementImportSheetProps {
  isOpen: boolean;
  onClose: () => void;
  /** Pre-parsed statement result (e.g. from the document scanner OCR path). */
  preParsed?: StatementParseResult | null;
}

type FilterTab = 'all' | 'new' | 'duplicates' | 'expenses' | 'income' | 'transfers';

export const StatementImportSheet: React.FC<StatementImportSheetProps> = ({
  isOpen,
  onClose,
  preParsed,
}) => {
  const { categories, accounts, addBulkTransactions } = useTransactionStore();
  const { showToast } = useToastStore();

  const [step, setStep] = useState<'upload' | 'analyzing' | 'preview' | 'importing'>('upload');
  const [currentFile, setCurrentFile] = useState<File | null>(null);
  const [parseResult, setParseResult] = useState<StatementParseResult | null>(null);
  const [rows, setRows] = useState<NormalizedStatementTransaction[]>([]);
  const [selectedSheet, setSelectedSheet] = useState<string>('');
  const [searchQuery, setSearchQuery] = useState('');
  const [activeFilterTab, setActiveFilterTab] = useState<FilterTab>('all');
  const [selectedAccountId, setSelectedAccountId] = useState(accounts[0]?.id || 'acc_primary_bank');
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  // Column Mapping State
  const [showMappingDrawer, setShowMappingDrawer] = useState(false);
  const [customMapping, setCustomMapping] = useState<ColumnMapping>({
    dateColumn: '',
    descriptionColumn: '',
    debitColumn: '',
    creditColumn: '',
    amountColumn: '',
    referenceColumn: '',
    balanceColumn: '',
  });

  // Inline Quick Edit Modal State
  const [editingRow, setEditingRow] = useState<NormalizedStatementTransaction | null>(null);

  // Import Progress
  const [importProgress, setImportProgress] = useState<{ current: number; total: number; percent: number }>({
    current: 0,
    total: 0,
    percent: 0,
  });
  const [analyzeProgress, setAnalyzeProgress] = useState<{ current: number; total: number; stage: string } | null>(null);

  const fileInputRef = useRef<HTMLInputElement>(null);

  // Mounted guard: async parse/import continuations must not setState
  // after the sheet unmounted (close mid-flight). Toasts stay — they are
  // the user's only record of a background completion/failure.
  const mountedRef = useRef(true);
  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  // Reset on modal open; jump straight to preview when a pre-parsed result
  // (e.g. scanned/OCR statement from the document scanner) was supplied.
  useEffect(() => {
    if (isOpen) {
      setStep('upload');
      setCurrentFile(null);
      setParseResult(null);
      setRows([]);
      setSearchQuery('');
      setActiveFilterTab('all');
      setErrorMessage(null);
      setShowMappingDrawer(false);
      setEditingRow(null);
      if (accounts.length > 0 && !selectedAccountId) {
        setSelectedAccountId(accounts[0].id);
      }
      if (preParsed && preParsed.success && preParsed.transactions.length > 0) {
        setParseResult(preParsed);
        setRows(preParsed.transactions);
        if (preParsed.selectedSheet) setSelectedSheet(preParsed.selectedSheet);
        if (preParsed.detectedColumns) setCustomMapping(preParsed.detectedColumns);
        setStep('preview');
        triggerHaptic('success');
      }
    }
  }, [isOpen, accounts, preParsed]);

  /**
   * Processes a statement file through the local pipeline.
   */
  const processFile = async (file: File) => {
    setCurrentFile(file);
    setStep('analyzing');
    setErrorMessage(null);
    setAnalyzeProgress({ current: 0, total: 100, stage: 'Reading file' });
    triggerHaptic('medium');

    try {
      const result = await StatementService.processStatementFile(file, {
        onProgress: (c, t, stage) => {
          if (mountedRef.current) setAnalyzeProgress({ current: c, total: t, stage });
        },
      });
      if (!mountedRef.current) return;
      if (!result.success) {
        setErrorMessage(result.error || 'Failed to parse statement.');
        setStep('upload');
        triggerHaptic('error');
        showToast(result.error || 'Failed to parse statement', { type: 'error' });
        return;
      }

      setParseResult(result);
      setRows(result.transactions);
      if (result.selectedSheet) {
        setSelectedSheet(result.selectedSheet);
      }
      if (result.detectedColumns) {
        setCustomMapping(result.detectedColumns);
      }
      setStep('preview');
      triggerHaptic('success');
      showToast(`Extracted ${result.transactions.length} transactions locally`, { type: 'success' });
    } catch (err: any) {
      if (import.meta.env.DEV) {
        console.error('Error importing statement:', err?.message || err);
      }
      if (!mountedRef.current) {
        showToast(err?.message || 'Failed to read statement file.', { type: 'error' });
        return;
      }
      setErrorMessage(err?.message || 'Failed to read statement file.');
      setStep('upload');
      triggerHaptic('error');
    }
  };

  /**
   * File selection handler via file picker.
   */
  const handleFileInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      processFile(file);
    }
    if (e.target) e.target.value = '';
  };

  /**
   * Load synthetic bank statement samples for testing & demonstration.
   * Hard-gated to development builds only — never available in production.
   */
  const handleLoadSample = async (format: 'hdfc_csv' | 'sbi_csv' | 'axis_csv' | 'icici_xlsx') => {
    if (!import.meta.env.DEV) return;
    const sampleFile = await createSampleStatementFile(format);
    processFile(sampleFile);
  };

  /**
   * Switch worksheet in Excel workbook.
   */
  const handleSwitchSheet = async (sheetName: string) => {
    if (!currentFile || sheetName === selectedSheet) return;
    setStep('analyzing');
    triggerHaptic('light');

    try {
      const result = await StatementService.switchSheet(currentFile, sheetName, customMapping);
      if (result.success) {
        setParseResult(result);
        setRows(result.transactions);
        setSelectedSheet(sheetName);
        if (result.detectedColumns) setCustomMapping(result.detectedColumns);
        setStep('preview');
        triggerHaptic('success');
      } else {
        showToast(result.error || 'Failed to parse sheet', { type: 'error' });
        setStep('preview');
      }
    } catch (err: any) {
      showToast(err?.message || 'Failed to switch sheet', { type: 'error' });
      setStep('preview');
    }
  };

  /**
   * Re-parse with custom user column mapping.
   */
  const handleApplyMapping = async () => {
    if (!currentFile) return;
    setStep('analyzing');
    setShowMappingDrawer(false);
    triggerHaptic('light');

    try {
      const result = await StatementService.applyCustomMapping(currentFile, customMapping, selectedSheet);
      if (result.success) {
        setParseResult(result);
        setRows(result.transactions);
        setStep('preview');
        triggerHaptic('success');
        showToast('Updated column mapping', { type: 'success' });
      } else {
        showToast(result.error || 'Mapping failed', { type: 'error' });
        setStep('preview');
      }
    } catch (err: any) {
      showToast(err?.message || 'Failed to apply mapping', { type: 'error' });
      setStep('preview');
    }
  };

  /**
   * Row selection toggles.
   */
  const toggleRow = (id: string) => {
    triggerHaptic('selection');
    setRows((prev) =>
      prev.map((r) => (r.id === id ? { ...r, selected: !r.selected } : r))
    );
  };

  const handleSelectAll = (select: boolean) => {
    triggerHaptic('light');
    setRows((prev) => prev.map((r) => ({ ...r, selected: select })));
  };

  const handleSelectOnlyNonDuplicates = () => {
    triggerHaptic('light');
    setRows((prev) =>
      prev.map((r) => ({
        ...r,
        selected: r.duplicateStatus === 'new',
      }))
    );
  };

  /**
   * Save changes from the Quick-Edit modal — re-evaluates merchant/type/
   * duplicate state so an edited amount/date cannot keep a stale verdict.
   */
  const handleSaveRowEdit = (updated: NormalizedStatementTransaction) => {
    setRows((prev) => {
      const next = prev.map((r) => (r.id === updated.id ? { ...updated, isEdited: true } : r));
      // Recompute duplicate flags locally: same ref or same amount+merchant+date
      // among the edited set. Full DB check stays in the import service; this
      // keeps the preview consistent without a DB round-trip per keystroke.
      const refCount = new Map<string, number>();
      const rowCount = new Map<string, number>();
      for (const r of next) {
        const ref = r.referenceNumber?.trim().toLowerCase();
        if (ref) refCount.set(ref, (refCount.get(ref) || 0) + 1);
        const k = `${r.amountPaise}|${r.date}|${r.merchant.trim().toLowerCase()}`;
        rowCount.set(k, (rowCount.get(k) || 0) + 1);
      }
      return next.map((r) => {
        if (r.id !== updated.id) return r;
        const ref = r.referenceNumber?.trim().toLowerCase();
        const k = `${r.amountPaise}|${r.date}|${r.merchant.trim().toLowerCase()}`;
        let dup = r.duplicateStatus;
        if (ref && (refCount.get(ref) || 0) > 1) dup = 'likely_duplicate';
        else if ((rowCount.get(k) || 0) > 1) dup = 'possible_duplicate';
        else if (r.duplicateStatus !== 'new' && r.isEdited) {
          // Edited away from the colliding values: clear stale duplicate.
          dup = 'new';
        }
        return { ...r, duplicateStatus: dup, selected: dup === 'new' ? true : r.selected };
      });
    });
    setEditingRow(null);
    triggerHaptic('success');
    showToast('Transaction updated', { type: 'success' });
  };

  /**
   * Summary calculations.
   */
  const summary: StatementParseSummary = useMemo(() => {
    return computeSummary(rows);
  }, [rows]);

  const detectedCount = rows.length;
  const duplicatesCount = rows.filter((r) => r.duplicateStatus !== 'new').length;
  // Mutually exclusive groups: Ready (new+clean), Needs Review (new+transfer
  // suspect), Duplicates (likely or possible). Possible duplicates live in
  // Duplicates only — never double-counted in Needs Review.
  const needsReviewCount = rows.filter(
    (r) => r.duplicateStatus === 'new' && r.isTransferSuspect
  ).length;
  const readyCount = rows.filter(
    (r) => r.duplicateStatus === 'new' && !r.isTransferSuspect
  ).length;

  /**
   * Filtered rows based on search query & active filter tab.
   */
  const filteredRows = useMemo(() => {
    let list = rows;

    // Filter Tab
    if (activeFilterTab === 'new') {
      list = list.filter((r) => r.duplicateStatus === 'new');
    } else if (activeFilterTab === 'duplicates') {
      list = list.filter((r) => r.duplicateStatus !== 'new');
    } else if (activeFilterTab === 'expenses') {
      list = list.filter((r) => r.type === 'expense');
    } else if (activeFilterTab === 'income') {
      list = list.filter((r) => r.type === 'income');
    } else if (activeFilterTab === 'transfers') {
      list = list.filter((r) => r.isTransferSuspect || r.type === 'transfer');
    }

    // Search Query
    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase().trim();
      list = list.filter(
        (r) =>
          r.merchant.toLowerCase().includes(q) ||
          r.rawDescription.toLowerCase().includes(q) ||
          (r.referenceNumber && r.referenceNumber.toLowerCase().includes(q)) ||
          r.date.includes(q)
      );
    }

    return list;
  }, [rows, activeFilterTab, searchQuery]);

  /**
   * Performs bulk import into SQLite database (single atomic transaction).
   * Single write path via StatementService.importToDatabase — never hand-build
   * txInputs here (drift risk). Guarded against double-tap.
   */
  const handleImport = async () => {
    if (step === 'importing') return;
    const selectedRows = rows.filter((r) => r.selected);
    if (selectedRows.length === 0) return;

    setStep('importing');
    setImportProgress({ current: 0, total: selectedRows.length, percent: 0 });
    triggerHaptic('medium');

    try {
      const { importedCount } = await StatementService.importToDatabase(
        rows,
        selectedAccountId,
        (current, total) => {
          if (!mountedRef.current) return;
          setImportProgress({
            current,
            total,
            percent: Math.round((current / total) * 100),
          });
        }
      );

      triggerHaptic('success');
      showToast(`Successfully imported ${importedCount} transactions into SQLite!`, { type: 'success' });
      if (mountedRef.current) {
        onClose();
      }
    } catch (err: any) {
      if (import.meta.env.DEV) {
        console.error('Batch import failed:', err?.message || err);
      }
      showToast(err?.message || 'Batch import failed', { type: 'error' });
      if (mountedRef.current) {
        setStep('preview');
      }
      triggerHaptic('error');
    }
  };

  return (
    <BottomSheet
      isOpen={isOpen}
      onClose={onClose}
      title="Import Bank Statement"
      subtitle={
        step === 'upload'
          ? 'Offline PDF, CSV, or Excel parser'
          : step === 'analyzing'
          ? 'Parsing & categorizing...'
          : `${currentFile?.name || 'Statement'} (${summary.totalFound} items)`
      }
      maxHeight="max-h-[92vh]"
    >
      {/* STEP 1: UPLOAD & FORMAT SELECTION */}
      {step === 'upload' && (
        <div className="space-y-4 py-2">
          {errorMessage && (
            <div className="p-3.5 rounded-xl bg-rose-500/10 border border-rose-500/20 text-rose-600 dark:text-rose-400 text-xs flex items-start gap-2.5">
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
              <div>
                <div className="font-semibold">Statement Processing Notice</div>
                <div className="mt-0.5 opacity-90">{errorMessage}</div>
              </div>
            </div>
          )}

          {/* Drag and drop / file selector box */}
          <div
            onClick={() => {
              triggerHaptic('medium');
              fileInputRef.current?.click();
            }}
            className="border-2 border-dashed border-slate-200 dark:border-white/10 rounded-2xl p-7 text-center hover:border-slate-400 dark:hover:border-white/30 transition-all cursor-pointer bg-slate-50/50 dark:bg-white/[0.02] space-y-3"
          >
            <div className="w-12 h-12 rounded-2xl bg-slate-100 dark:bg-white/[0.06] text-slate-700 dark:text-neutral-300 flex items-center justify-center mx-auto">
              <Upload className="w-6 h-6" />
            </div>
            <div>
              <div className="text-sm font-semibold text-slate-900 dark:text-neutral-100">
                Choose a Bank Statement File
              </div>
              <div className="text-xs text-slate-500 dark:text-neutral-400 mt-1">
                Supports PDF, CSV, and Excel (.xlsx / .xls)
              </div>
            </div>

            <div className="flex items-center justify-center gap-1.5 pt-1">
              <span className="text-[10px] font-mono px-2 py-0.5 rounded-md bg-slate-200/70 dark:bg-white/10 text-slate-700 dark:text-neutral-300 font-medium">
                .CSV
              </span>
              <span className="text-[10px] font-mono px-2 py-0.5 rounded-md bg-slate-200/70 dark:bg-white/10 text-slate-700 dark:text-neutral-300 font-medium">
                .XLSX
              </span>
              <span className="text-[10px] font-mono px-2 py-0.5 rounded-md bg-slate-200/70 dark:bg-white/10 text-slate-700 dark:text-neutral-300 font-medium">
                .XLS
              </span>
              <span className="text-[10px] font-mono px-2 py-0.5 rounded-md bg-slate-200/70 dark:bg-white/10 text-slate-700 dark:text-neutral-300 font-medium">
                .PDF
              </span>
            </div>

            <input
              ref={fileInputRef}
              type="file"
              accept=".csv,.pdf,.xlsx,.xls,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,application/vnd.ms-excel,text/csv,application/pdf"
              className="hidden"
              onChange={handleFileInputChange}
            />
          </div>

          {/* 100% Offline Privacy Guarantee Badge */}
          <div className="flex items-center gap-2 p-3 rounded-xl bg-emerald-500/5 dark:bg-emerald-500/10 border border-emerald-500/15 text-emerald-700 dark:text-emerald-400 text-xs">
            <ShieldCheck className="w-4 h-4 shrink-0" />
            <span>100% On-Device & Private. Statements are parsed in memory and saved to your local SQLite database.</span>
          </div>

          {/* Quick 1-Tap Sample Statements — development builds only.
              Production must never ship fake statement data (mission §44). */}
          {import.meta.env.DEV && (
          <div className="space-y-2 pt-2">
            <div className="text-[11px] font-semibold tracking-wider text-slate-500 dark:text-neutral-400 uppercase">
              Or Try a Sample Bank Statement:
            </div>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => handleLoadSample('hdfc_csv')}
                className="p-2.5 text-left rounded-xl bg-white dark:bg-[#161822] border border-slate-200/80 dark:border-white/[0.06] hover:border-slate-400 dark:hover:border-white/20 transition-colors cursor-pointer text-xs space-y-0.5"
              >
                <div className="font-semibold text-slate-900 dark:text-neutral-100 flex items-center gap-1.5">
                  <FileText className="w-3.5 h-3.5 text-blue-500" />
                  <span>HDFC Bank CSV</span>
                </div>
                <div className="text-[10px] text-slate-500 dark:text-neutral-400">
                  Withdrawal / Deposit columns
                </div>
              </button>

              <button
                type="button"
                onClick={() => handleLoadSample('sbi_csv')}
                className="p-2.5 text-left rounded-xl bg-white dark:bg-[#161822] border border-slate-200/80 dark:border-white/[0.06] hover:border-slate-400 dark:hover:border-white/20 transition-colors cursor-pointer text-xs space-y-0.5"
              >
                <div className="font-semibold text-slate-900 dark:text-neutral-100 flex items-center gap-1.5">
                  <FileText className="w-3.5 h-3.5 text-sky-500" />
                  <span>SBI CSV History</span>
                </div>
                <div className="text-[10px] text-slate-500 dark:text-neutral-400">
                  Indian dates (DD-MMM-YYYY)
                </div>
              </button>

              <button
                type="button"
                onClick={() => handleLoadSample('axis_csv')}
                className="p-2.5 text-left rounded-xl bg-white dark:bg-[#161822] border border-slate-200/80 dark:border-white/[0.06] hover:border-slate-400 dark:hover:border-white/20 transition-colors cursor-pointer text-xs space-y-0.5"
              >
                <div className="font-semibold text-slate-900 dark:text-neutral-100 flex items-center gap-1.5">
                  <FileText className="w-3.5 h-3.5 text-purple-500" />
                  <span>Axis Bank CSV</span>
                </div>
                <div className="text-[10px] text-slate-500 dark:text-neutral-400">
                  CR/DR type column
                </div>
              </button>

              <button
                type="button"
                onClick={() => handleLoadSample('icici_xlsx')}
                className="p-2.5 text-left rounded-xl bg-white dark:bg-[#161822] border border-slate-200/80 dark:border-white/[0.06] hover:border-slate-400 dark:hover:border-white/20 transition-colors cursor-pointer text-xs space-y-0.5"
              >
                <div className="font-semibold text-slate-900 dark:text-neutral-100 flex items-center gap-1.5">
                  <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-500" />
                  <span>ICICI Multi-Sheet</span>
                </div>
                <div className="text-[10px] text-slate-500 dark:text-neutral-400">
                  Excel (.xlsx) with 2 sheets
                </div>
              </button>
            </div>
          </div>
          )}
        </div>
      )}

      {/* STEP 2: ANALYZING SPINNER */}
      {step === 'analyzing' && (
        <div className="py-14 text-center space-y-3">
          <Loader2 className="w-9 h-9 text-slate-900 dark:text-neutral-100 animate-spin mx-auto" />
          <div className="text-sm font-semibold text-slate-900 dark:text-neutral-100">
            Analyzing bank statement...
          </div>
          <div className="text-xs text-slate-500 dark:text-neutral-400 max-w-xs mx-auto">
            {analyzeProgress
              ? `${analyzeProgress.stage} — ${analyzeProgress.current}/${analyzeProgress.total}`
              : 'Extracting transactions, normalizing amounts into paise, suggesting categories, and checking SQLite for duplicates.'}
          </div>
          {analyzeProgress && (
            <div className="w-full max-w-xs mx-auto bg-slate-100 dark:bg-white/10 h-2 rounded-full overflow-hidden">
              <div
                className="bg-slate-900 dark:bg-neutral-100 h-full transition-all duration-200 rounded-full"
                style={{ width: `${Math.min(100, Math.round((analyzeProgress.current / Math.max(1, analyzeProgress.total)) * 100))}%` }}
              />
            </div>
          )}
        </div>
      )}

      {/* STEP 3: IMPORTING PROGRESS BAR */}
      {step === 'importing' && (
        <div className="py-12 space-y-4 text-center">
          <Loader2 className="w-8 h-8 text-emerald-600 dark:text-emerald-400 animate-spin mx-auto" />
          <div>
            <div className="text-sm font-semibold text-slate-900 dark:text-neutral-100">
              Saving to SQLite Database...
            </div>
            <div className="text-xs text-slate-500 dark:text-neutral-400 mt-0.5">
              {importProgress.current} of {importProgress.total} transactions
            </div>
          </div>

          <div className="w-full bg-slate-100 dark:bg-white/10 h-2.5 rounded-full overflow-hidden">
            <div
              className="bg-emerald-500 h-full transition-all duration-200 rounded-full"
              style={{ width: `${importProgress.percent}%` }}
            />
          </div>
        </div>
      )}

      {/* STEP 4: INTERACTIVE PREVIEW & REVIEW MATRIX */}
      {step === 'preview' && (
        <div className="space-y-3.5 py-1">
          {/* Header File Info & Format Badge */}
          <div className="flex items-center justify-between text-xs bg-slate-50 dark:bg-[#161822] p-2.5 rounded-xl border border-slate-200/80 dark:border-white/[0.06]">
            <div className="flex items-center gap-2 min-w-0 pr-2">
              <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-slate-200/80 dark:bg-white/10 font-bold text-slate-800 dark:text-neutral-200 uppercase">
                {parseResult?.fileType || 'FILE'}
              </span>
              <span className="font-semibold text-slate-900 dark:text-neutral-100 truncate">
                {currentFile?.name}
              </span>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => setShowMappingDrawer(!showMappingDrawer)}
                className="flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white dark:bg-[#202330] border border-slate-200 dark:border-white/[0.08] text-[11px] font-medium text-slate-700 dark:text-neutral-300 hover:text-slate-900 dark:hover:text-white cursor-pointer"
              >
                <SlidersHorizontal className="w-3 h-3" />
                <span>Columns</span>
                {showMappingDrawer ? <ChevronUp className="w-3 h-3" /> : <ChevronDown className="w-3 h-3" />}
              </button>

              <button
                type="button"
                onClick={() => {
                  setStep('upload');
                  triggerHaptic('light');
                }}
                className="p-1 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-neutral-200 cursor-pointer"
                title="Choose different file"
              >
                <RotateCcw className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          {/* Worksheet Switcher if Multi-Sheet Excel */}
          {parseResult?.sheets && parseResult.sheets.length > 1 && (
            <div className="space-y-1.5">
              <div className="text-[11px] font-medium text-slate-500 dark:text-neutral-400 flex items-center gap-1.5">
                <Layers className="w-3 h-3" />
                <span>Worksheet:</span>
              </div>
              <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
                {parseResult.sheets.map((sheet) => (
                  <button
                    key={sheet.name}
                    type="button"
                    onClick={() => handleSwitchSheet(sheet.name)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap cursor-pointer transition-colors ${
                      selectedSheet === sheet.name
                        ? 'bg-slate-900 text-white dark:bg-neutral-100 dark:text-neutral-950 font-semibold'
                        : 'bg-slate-100 dark:bg-white/[0.06] text-slate-600 dark:text-neutral-400 hover:text-slate-900 dark:hover:text-white'
                    }`}
                  >
                    {sheet.name} ({sheet.rowCount} rows)
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Expandable Column Mapping Review & Customization Panel */}
          {showMappingDrawer && (
            <div className="p-3.5 rounded-xl bg-slate-100/80 dark:bg-[#13151D] border border-slate-200 dark:border-white/[0.08] space-y-3">
              <div className="text-xs font-semibold text-slate-900 dark:text-neutral-100 flex items-center justify-between">
                <span>Column Field Mappings</span>
                <span className="text-[10px] text-slate-500 font-normal">Auto-detected</span>
              </div>

              {parseResult?.rawHeaders && parseResult.rawHeaders.length > 0 && (
                <div className="grid grid-cols-2 gap-2 text-xs">
                  <div>
                    <label className="block text-[10px] text-slate-500 dark:text-neutral-400 mb-0.5">
                      Date Column *
                    </label>
                    <select
                      value={customMapping.dateColumn}
                      onChange={(e) => setCustomMapping({ ...customMapping, dateColumn: e.target.value })}
                      className="w-full bg-white dark:bg-[#1C1F2B] border border-slate-200 dark:border-white/[0.08] rounded-lg px-2 py-1 text-xs text-slate-800 dark:text-neutral-200"
                    >
                      <option value="">-- Select --</option>
                      {parseResult.rawHeaders.map((h) => (
                        <option key={h} value={h}>
                          {h}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="block text-[10px] text-slate-500 dark:text-neutral-400 mb-0.5">
                      Narration / Description *
                    </label>
                    <select
                      value={customMapping.descriptionColumn}
                      onChange={(e) =>
                        setCustomMapping({ ...customMapping, descriptionColumn: e.target.value })
                      }
                      className="w-full bg-white dark:bg-[#1C1F2B] border border-slate-200 dark:border-white/[0.08] rounded-lg px-2 py-1 text-xs text-slate-800 dark:text-neutral-200"
                    >
                      <option value="">-- Select --</option>
                      {parseResult.rawHeaders.map((h) => (
                        <option key={h} value={h}>
                          {h}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="block text-[10px] text-slate-500 dark:text-neutral-400 mb-0.5">
                      Debit / Withdrawal Column
                    </label>
                    <select
                      value={customMapping.debitColumn || ''}
                      onChange={(e) => setCustomMapping({ ...customMapping, debitColumn: e.target.value })}
                      className="w-full bg-white dark:bg-[#1C1F2B] border border-slate-200 dark:border-white/[0.08] rounded-lg px-2 py-1 text-xs text-slate-800 dark:text-neutral-200"
                    >
                      <option value="">(None / Combined Amount)</option>
                      {parseResult.rawHeaders.map((h) => (
                        <option key={h} value={h}>
                          {h}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="block text-[10px] text-slate-500 dark:text-neutral-400 mb-0.5">
                      Credit / Deposit Column
                    </label>
                    <select
                      value={customMapping.creditColumn || ''}
                      onChange={(e) => setCustomMapping({ ...customMapping, creditColumn: e.target.value })}
                      className="w-full bg-white dark:bg-[#1C1F2B] border border-slate-200 dark:border-white/[0.08] rounded-lg px-2 py-1 text-xs text-slate-800 dark:text-neutral-200"
                    >
                      <option value="">(None / Combined Amount)</option>
                      {parseResult.rawHeaders.map((h) => (
                        <option key={h} value={h}>
                          {h}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
              )}

              <button
                type="button"
                onClick={handleApplyMapping}
                className="w-full py-1.5 rounded-lg bg-slate-900 text-white dark:bg-neutral-100 dark:text-neutral-950 text-xs font-semibold cursor-pointer"
              >
                Re-apply Column Mappings
              </button>
            </div>
          )}

          {/* SUMMARY HEADER: detected / duplicates / need review / ready */}
          <div className="grid grid-cols-4 gap-1.5 bg-[var(--bg-surface-1)] p-2.5 rounded-2xl border border-[var(--border-glass)] text-center">
            <div>
              <div className="text-[10px] text-slate-500 dark:text-neutral-400 font-medium">Detected</div>
              <div className="text-xs font-bold font-mono text-slate-900 dark:text-neutral-100">
                {detectedCount}
              </div>
            </div>
            <div className="border-l border-slate-200 dark:border-white/[0.06]">
              <div className="text-[10px] text-slate-500 dark:text-neutral-400 font-medium">Ready</div>
              <div className="text-xs font-bold font-mono text-emerald-600 dark:text-emerald-400">
                {readyCount}
              </div>
            </div>
            <div className="border-l border-slate-200 dark:border-white/[0.06]">
              <div className="text-[10px] text-slate-500 dark:text-neutral-400 font-medium">Need review</div>
              <div className="text-xs font-bold font-mono text-amber-600 dark:text-amber-400">
                {needsReviewCount}
              </div>
            </div>
            <div className="border-l border-slate-200 dark:border-white/[0.06]">
              <div className="text-[10px] text-slate-500 dark:text-neutral-400 font-medium">Duplicates</div>
              <div className="text-xs font-bold font-mono text-amber-600 dark:text-amber-400">
                {duplicatesCount}
              </div>
            </div>
          </div>

          {/* Target Account Selector */}
          <div className="flex items-center justify-between bg-white dark:bg-[#161822] px-3 py-2.5 rounded-xl border border-slate-200/80 dark:border-white/[0.06] text-xs">
            <span className="text-slate-600 dark:text-neutral-400 font-medium">Import Into Account:</span>
            <select
              value={selectedAccountId}
              onChange={(e) => setSelectedAccountId(e.target.value)}
              className="bg-slate-50 dark:bg-[#10121A] border border-slate-200 dark:border-white/[0.08] rounded-lg px-2.5 py-1 text-xs text-slate-800 dark:text-neutral-200 font-medium focus:outline-none"
            >
              {accounts.map((acc) => (
                <option key={acc.id} value={acc.id}>
                  {acc.name} ({acc.bankName || acc.type})
                </option>
              ))}
            </select>
          </div>

          {/* Filter Pills */}
          <div className="flex items-center gap-1 overflow-x-auto pb-1">
            {[
              { id: 'all', label: `All (${rows.length})` },
              { id: 'new', label: `New (${rows.filter((r) => r.duplicateStatus === 'new').length})` },
              {
                id: 'duplicates',
                label: `Duplicates (${rows.filter((r) => r.duplicateStatus !== 'new').length})`,
              },
              { id: 'expenses', label: `Expenses (${summary.expensesCount})` },
              { id: 'income', label: `Income (${summary.incomeCount})` },
            ].map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => {
                  setActiveFilterTab(tab.id as FilterTab);
                  triggerHaptic('selection');
                }}
                className={`px-2.5 py-1 min-h-[44px] rounded-lg text-[11px] font-medium whitespace-nowrap cursor-pointer transition-colors ${
                  activeFilterTab === tab.id
                    ? 'bg-slate-900 text-white dark:bg-neutral-100 dark:text-neutral-950 font-semibold'
                    : 'bg-slate-100 dark:bg-white/[0.05] text-slate-600 dark:text-neutral-400'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          {/* Search & Bulk Select Controls */}
          <div className="space-y-2">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 dark:text-neutral-500 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="search"
                enterKeyHint="search"
                autoCapitalize="none"
                autoCorrect="off"
                spellCheck={false}
                aria-label="Search imported transactions"
                placeholder="Search merchant, narration, or reference..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="w-full bg-white dark:bg-[#161822] border border-slate-200/80 dark:border-white/[0.08] rounded-xl pl-8 pr-3 py-1.5 text-xs text-slate-900 dark:text-neutral-100 placeholder:text-slate-400 dark:placeholder:text-neutral-500 focus:outline-none"
              />
            </div>

            <div className="flex items-center justify-between text-[11px] text-slate-500 dark:text-neutral-400 px-1">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={handleSelectOnlyNonDuplicates}
                  className="text-emerald-600 dark:text-emerald-400 hover:underline cursor-pointer font-medium"
                >
                  Select valid ({rows.filter((r) => r.duplicateStatus === 'new').length})
                </button>
                <span>·</span>
                <button
                  type="button"
                  onClick={() => handleSelectAll(true)}
                  className="hover:text-slate-900 dark:hover:text-neutral-200 cursor-pointer"
                >
                  All
                </button>
                <span>·</span>
                <button
                  type="button"
                  onClick={() => handleSelectAll(false)}
                  className="hover:text-slate-900 dark:hover:text-neutral-200 cursor-pointer"
                >
                  None
                </button>
              </div>

              <span className="font-mono text-slate-700 dark:text-neutral-300 font-semibold">
                {summary.selectedCount} of {rows.length} selected
              </span>
            </div>
          </div>

          {/* Grouped Transaction Rows: Needs Review / Ready / Duplicates */}
          <div className="space-y-4 max-h-[38vh] overflow-y-auto pr-0.5">
            {filteredRows.length === 0 ? (
              <div className="py-8 text-center text-xs text-slate-400 dark:text-neutral-500">
                No matching transactions found for this filter.
              </div>
            ) : (
              ([
                {
                  key: 'review',
                  title: `Needs Review (${filteredRows.filter((r) => r.isTransferSuspect || r.duplicateStatus === 'possible_duplicate').length})`,
                  items: filteredRows.filter((r) => r.isTransferSuspect || r.duplicateStatus === 'possible_duplicate'),
                },
                {
                  key: 'ready',
                  title: `Ready (${filteredRows.filter((r) => r.duplicateStatus === 'new' && !r.isTransferSuspect).length})`,
                  items: filteredRows.filter((r) => r.duplicateStatus === 'new' && !r.isTransferSuspect),
                },
                {
                  key: 'dups',
                  title: `Duplicates (${filteredRows.filter((r) => r.duplicateStatus !== 'new' && !r.isTransferSuspect).length})`,
                  items: filteredRows.filter((r) => r.duplicateStatus !== 'new' && !r.isTransferSuspect),
                },
              ] as const).map((group) =>
                group.items.length === 0 ? null : (
                  <div key={group.key} className="space-y-1.5">
                    <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400 dark:text-neutral-400 px-1">
                      {group.title}
                    </div>
                    {group.items.map((r) => {
                      const cat = categories.find((c) => c.id === r.categoryId);
                      const statusLabel =
                        r.duplicateStatus === 'likely_duplicate'
                          ? 'Duplicate'
                          : r.duplicateStatus === 'possible_duplicate'
                          ? 'Possible dup'
                          : r.isTransferSuspect
                          ? 'Review'
                          : r.isEdited
                          ? 'Edited'
                          : 'Ready';
                      return (
                        <div
                          key={r.id}
                          className={`p-2.5 rounded-2xl border min-h-[64px] active:scale-[0.99] transition-transform flex items-center justify-between gap-2.5 ${
                            r.selected
                              ? 'bg-white dark:bg-[#161822] border-slate-300 dark:border-white/20 shadow-xs'
                              : 'bg-slate-50/50 dark:bg-[#10121A] opacity-60 border-slate-100 dark:border-white/[0.04]'
                          }`}
                        >
                          <button
                            type="button"
                            onClick={() => toggleRow(r.id)}
                            aria-pressed={r.selected}
                            className="flex items-center gap-2.5 min-w-0 pr-1 flex-1 cursor-pointer text-left min-h-[44px]"
                          >
                            <span className="text-slate-400 shrink-0 min-h-[44px] min-w-[44px] flex items-center justify-center">
                              {r.selected ? (
                                <CheckSquare className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                              ) : (
                                <Square className="w-4 h-4 text-slate-400 dark:text-neutral-600" />
                              )}
                            </span>

                            <span className="truncate">
                              <span className="text-[13px] font-semibold text-slate-900 dark:text-neutral-200 truncate flex items-center gap-1.5">
                                <span className="truncate">{r.merchant}</span>
                                <span className="text-[9px] px-1.5 py-0.5 rounded-full bg-[var(--bg-surface-2)] border border-[var(--border-subtle)] text-slate-600 dark:text-neutral-300 font-bold shrink-0">
                                  {statusLabel}
                                </span>
                              </span>

                              <span className="block text-[11px] text-slate-500 dark:text-neutral-500 font-mono mt-0.5 truncate">
                                {r.date} · {cat?.name || 'General'} · {r.paymentMethod}
                                {r.referenceNumber ? ` · Ref: ${r.referenceNumber}` : ''}
                              </span>
                            </span>
                          </button>

                          <div className="flex items-center gap-1 shrink-0">
                            <div className="text-right">
                              <div
                                className={`text-xs font-bold font-mono tabular-nums ${
                                  r.type === 'income'
                                    ? 'text-emerald-600 dark:text-emerald-400'
                                    : 'text-slate-900 dark:text-neutral-100'
                                }`}
                              >
                                {r.type === 'income' ? '+' : '−'}
                                {formatINR(r.amount)}
                              </div>
                            </div>

                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                setEditingRow(r);
                                triggerHaptic('light');
                              }}
                              className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-lg text-slate-400 cursor-pointer"
                              title="Quick edit row"
                            >
                              <Edit2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )
              )
            )}
          </div>

          {/* Bulk bar — sticky bottom, safe-area aware */}
          <div className="sticky bottom-0 -mx-1 px-1 pt-2 pb-safe bg-[var(--bg-surface-1)]/95 backdrop-blur border-t border-[var(--border-subtle)]">
            <button
              type="button"
              disabled={summary.selectedCount === 0 || step === 'importing'}
              onClick={handleImport}
              className="w-full py-3 px-4 min-h-[52px] rounded-2xl bg-slate-900 text-white dark:bg-neutral-100 dark:text-neutral-950 font-semibold text-xs flex items-center justify-center gap-2 shadow-sm active:scale-[0.99] transition-transform cursor-pointer disabled:opacity-40"
              aria-live="polite"
            >
              {step === 'importing' ? (
                <span>Importing… please wait</span>
              ) : (
                <>
                  <Check className="w-4 h-4 stroke-[2.5]" />
                  <span>
                    Import {summary.selectedCount} Transactions ({formatINR(summary.totalExpenseRupees)} out,{' '}
                    {formatINR(summary.totalIncomeRupees)} in)
                  </span>
                </>
              )}
            </button>
          </div>
        </div>
      )}

      {/* QUICK EDIT MODAL */}
      {editingRow && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4" style={{ paddingTop: 'max(16px, var(--safe-top))', paddingBottom: 'max(16px, var(--safe-bottom))' }}>
          <div className="bg-white dark:bg-[#161822] rounded-2xl p-5 w-full max-w-sm border border-slate-200 dark:border-white/10 shadow-xl space-y-4">
            <div className="flex items-center justify-between">
              <div className="text-sm font-semibold text-slate-900 dark:text-neutral-100">
                Quick Edit Transaction
              </div>
              <button
                type="button"
                onClick={() => setEditingRow(null)}
                aria-label="Close quick edit"
                className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl text-slate-400 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-3 text-xs">
              <div>
                <label className="block text-[11px] text-slate-500 dark:text-neutral-400 mb-1">
                  Merchant Name
                </label>
                <input
                  type="text"
                  value={editingRow.merchant}
                  onChange={(e) => setEditingRow({ ...editingRow, merchant: e.target.value })}
                  autoCapitalize="words"
                  autoCorrect="on"
                  spellCheck
                  enterKeyHint="done"
                  aria-label="Merchant name"
                  className="w-full bg-slate-50 dark:bg-[#1C1F2B] border border-slate-200 dark:border-white/[0.08] rounded-xl px-3 py-2 text-xs text-slate-900 dark:text-neutral-100 focus:outline-none"
                />
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-[11px] text-slate-500 dark:text-neutral-400 mb-1">
                    Amount (₹)
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    inputMode="decimal"
                    enterKeyHint="done"
                    aria-label="Transaction amount in rupees"
                    value={editingRow.amount}
                    onChange={(e) => {
                      const val = parseFloat(e.target.value) || 0;
                      setEditingRow({
                        ...editingRow,
                        amount: val,
                        amountPaise: Math.round(val * 100),
                      });
                    }}
                    className="w-full bg-slate-50 dark:bg-[#1C1F2B] border border-slate-200 dark:border-white/[0.08] rounded-xl px-3 py-2 text-xs text-slate-900 dark:text-neutral-100 font-mono focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block text-[11px] text-slate-500 dark:text-neutral-400 mb-1">
                    Type
                  </label>
                  <select
                    value={editingRow.type}
                    onChange={(e) =>
                      setEditingRow({ ...editingRow, type: e.target.value as TransactionType })
                    }
                    className="w-full bg-slate-50 dark:bg-[#1C1F2B] border border-slate-200 dark:border-white/[0.08] rounded-xl px-2.5 py-2 text-xs text-slate-900 dark:text-neutral-100 focus:outline-none"
                  >
                    <option value="expense">Expense</option>
                    <option value="income">Income</option>
                    <option value="transfer">Transfer</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-[11px] text-slate-500 dark:text-neutral-400 mb-1">
                    Date
                  </label>
                  <input
                    type="date"
                    value={editingRow.date}
                    onChange={(e) => setEditingRow({ ...editingRow, date: e.target.value })}
                    className="w-full bg-slate-50 dark:bg-[#1C1F2B] border border-slate-200 dark:border-white/[0.08] rounded-xl px-2.5 py-2 text-xs text-slate-900 dark:text-neutral-100 font-mono focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block text-[11px] text-slate-500 dark:text-neutral-400 mb-1">
                    Category
                  </label>
                  <select
                    value={editingRow.categoryId}
                    onChange={(e) => setEditingRow({ ...editingRow, categoryId: e.target.value })}
                    className="w-full bg-slate-50 dark:bg-[#1C1F2B] border border-slate-200 dark:border-white/[0.08] rounded-xl px-2.5 py-2 text-xs text-slate-900 dark:text-neutral-100 focus:outline-none"
                  >
                    {categories.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-[11px] text-slate-500 dark:text-neutral-400 mb-1">
                  Raw Narration
                </label>
                <div className="p-2 rounded-lg bg-slate-100 dark:bg-white/[0.04] text-[10px] text-slate-600 dark:text-neutral-400 font-mono break-all">
                  {editingRow.rawDescription}
                </div>
              </div>
            </div>

            <div className="flex items-center gap-2 pt-2">
              <button
                type="button"
                onClick={() => setEditingRow(null)}
                className="flex-1 py-2.5 rounded-xl bg-slate-100 dark:bg-white/[0.08] text-slate-700 dark:text-neutral-300 text-xs font-semibold cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => handleSaveRowEdit(editingRow)}
                className="flex-1 py-2.5 rounded-xl bg-slate-900 text-white dark:bg-neutral-100 dark:text-neutral-950 text-xs font-semibold cursor-pointer"
              >
                Save
              </button>
            </div>
          </div>
        </div>
      )}
    </BottomSheet>
  );
};
