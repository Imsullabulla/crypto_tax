import { create } from 'zustand';
import type { Transaction, ImportedFile, TaxYearSummary, ValidationIssue, TransferMatch } from '@/lib/types';

interface TaxStore {
  transactions: Transaction[];
  importedFiles: ImportedFile[];
  selectedYear: number;
  taxSummary: TaxYearSummary | null;
  isCalculating: boolean;
  validationIssues: ValidationIssue[];
  transferMatches: TransferMatch[];

  addTransactions: (transactions: Transaction[], file: ImportedFile) => void;
  removeFile: (fileId: string) => void;
  setSelectedYear: (year: number) => void;
  setTaxSummary: (summary: TaxYearSummary | null) => void;
  setIsCalculating: (calculating: boolean) => void;
  setValidationIssues: (issues: ValidationIssue[]) => void;
  setTransferMatches: (matches: TransferMatch[]) => void;
  clearAll: () => void;
}

export const useTaxStore = create<TaxStore>((set) => ({
  transactions: [],
  importedFiles: [],
  selectedYear: new Date().getFullYear() - 1,
  taxSummary: null,
  isCalculating: false,
  validationIssues: [],
  transferMatches: [],

  addTransactions: (newTransactions, file) =>
    set((state) => ({
      transactions: [...state.transactions, ...newTransactions],
      importedFiles: [...state.importedFiles, file],
    })),

  removeFile: (fileId) =>
    set((state) => ({
      importedFiles: state.importedFiles.filter((f) => f.id !== fileId),
      transactions: state.transactions.filter(
        (t) => t.sourceFileId !== fileId
      ),
      taxSummary: null,
    })),

  setSelectedYear: (year) => set({ selectedYear: year }),

  setTaxSummary: (summary) => set({ taxSummary: summary }),

  setIsCalculating: (calculating) => set({ isCalculating: calculating }),

  setValidationIssues: (issues) => set({ validationIssues: issues }),

  setTransferMatches: (matches) => set({ transferMatches: matches }),

  clearAll: () =>
    set({
      transactions: [],
      importedFiles: [],
      taxSummary: null,
      isCalculating: false,
      validationIssues: [],
      transferMatches: [],
    }),
}));
