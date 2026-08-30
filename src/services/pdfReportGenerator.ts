import { Transaction, Category, Account } from '../types';
import { formatCurrencyAmount } from '../constants/currencies';
import { APP_CONFIG } from '../constants/appConfig';
import { getNativePlugin } from '../native/nativeBridge';

/**
 * Escapes user/statement-derived text before embedding into the report HTML.
 * Statement imports carry third-party content and must never be interpolated raw.
 */
function escapeHtml(value: string | null | undefined): string {
  if (!value) return '';
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export interface ReportGenerationParams {
  startDate: string; // YYYY-MM-DD
  endDate: string; // YYYY-MM-DD
  periodLabel: string;
  transactions: Transaction[];
  categories: Category[];
  accounts: Account[];
  currency: string;
  userName?: string;
}

export class PdfReportGenerator {
  /**
   * Generates a printable, styled HTML document for the financial report.
   * Renders the Nyvessa design system (Ivory background, crisp tabular layout, SVG charts, and full itemized ledger).
   */
  public static generateReportHtml(params: ReportGenerationParams): string {
    const {
      startDate,
      endDate,
      periodLabel,
      transactions,
      categories,
      currency,
      userName,
    } = params;

    // Filter transactions strictly within range
    const filteredTxs = transactions.filter((t) => {
      if (!t.date) return false;
      return t.date >= startDate && t.date <= endDate;
    }).sort((a, b) => (b.date > a.date ? 1 : b.date < a.date ? -1 : (b.time || '').localeCompare(a.time || '')));

    // Calculate aggregations
    let totalIncome = 0;
    let totalExpense = 0;
    const categoryTotals: Record<string, { name: string; amount: number; count: number; color: string }> = {};
    const merchantTotals: Record<string, number> = {};

    filteredTxs.forEach((t) => {
      if (t.type === 'income') {
        totalIncome += t.amount || 0;
      } else if (t.type === 'expense') {
        totalExpense += t.amount || 0;
        
        // Category grouping
        const cat = categories.find((c) => c.id === t.categoryId);
        const catName = cat?.name || 'Uncategorized';
        const catColor = cat?.color || '#008F7A';
        
        if (!categoryTotals[t.categoryId]) {
          categoryTotals[t.categoryId] = { name: catName, amount: 0, count: 0, color: catColor };
        }
        categoryTotals[t.categoryId].amount += t.amount || 0;
        categoryTotals[t.categoryId].count += 1;

        // Merchant grouping
        const m = t.merchant || 'Unknown';
        merchantTotals[m] = (merchantTotals[m] || 0) + (t.amount || 0);
      }
    });

    const netCashFlow = totalIncome - totalExpense;
    const sortedCategories = Object.values(categoryTotals).sort((a, b) => b.amount - a.amount);
    const sortedMerchants = Object.entries(merchantTotals)
      .map(([name, amount]) => ({ name, amount }))
      .sort((a, b) => b.amount - a.amount)
      .slice(0, 5);

    const generatedDate = new Date().toLocaleDateString('en-GB', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
    });

    return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <title>Nyvessa Financial Report — ${periodLabel}</title>
  <style>
    @import url('https://fonts.googleapis.com/css2?family=JetBrains+Mono:wght@400;600;700&family=Plus+Jakarta+Sans:wght@400;500;600;700;800&family=Noto+Sans+Devanagari:wght@400;500;600;700&display=swap');
    
    * {
      box-sizing: border-box;
      margin: 0;
      padding: 0;
    }
    
    body {
      font-family: 'Plus Jakarta Sans', 'Noto Sans Devanagari', -apple-system, sans-serif;
      background-color: #FAF8F5;
      color: #18181B;
      padding: 32px;
      line-height: 1.4;
      -webkit-print-color-adjust: exact;
      print-color-adjust: exact;
    }

    .report-container {
      max-width: 800px;
      margin: 0 auto;
      background: #FFFFFF;
      border-radius: 24px;
      border: 1px solid #E2DCD0;
      padding: 40px;
      box-shadow: 0 4px 20px rgba(0,0,0,0.03);
    }

    .header {
      display: flex;
      justify-content: space-between;
      align-items: flex-start;
      border-bottom: 2px solid #F4F0E8;
      padding-bottom: 24px;
      margin-bottom: 28px;
    }

    .brand-title {
      font-size: 24px;
      font-weight: 800;
      letter-spacing: -0.5px;
      color: #18181B;
    }

    .brand-tagline {
      font-size: 11px;
      font-weight: 700;
      letter-spacing: 1.5px;
      color: #008F7A;
      text-transform: uppercase;
      margin-top: 2px;
    }

    .meta-box {
      text-align: right;
      font-size: 11px;
      color: #52525B;
    }

    .meta-box strong {
      color: #18181B;
    }

    /* Summary Grid */
    .summary-grid {
      display: grid;
      grid-template-columns: repeat(3, 1fr);
      gap: 16px;
      margin-bottom: 32px;
    }

    .summary-card {
      background: #FAF8F5;
      border: 1px solid #E2DCD0;
      border-radius: 16px;
      padding: 16px;
    }

    .summary-card.accent {
      background: rgba(0, 143, 122, 0.05);
      border-color: rgba(0, 143, 122, 0.2);
    }

    .summary-label {
      font-size: 10px;
      font-weight: 700;
      text-transform: uppercase;
      letter-spacing: 1px;
      color: #52525B;
      margin-bottom: 6px;
    }

    .summary-value {
      font-family: 'JetBrains Mono', monospace;
      font-size: 20px;
      font-weight: 700;
      color: #18181B;
    }

    .income-text { color: #008F7A; }
    .expense-text { color: #E11D48; }

    /* Section Styles */
    .section-title {
      font-size: 13px;
      font-weight: 800;
      text-transform: uppercase;
      letter-spacing: 1px;
      color: #18181B;
      margin-bottom: 14px;
      display: flex;
      align-items: center;
      justify-content: space-between;
    }

    .category-bar-container {
      background: #FAF8F5;
      border: 1px solid #E2DCD0;
      border-radius: 16px;
      padding: 18px;
      margin-bottom: 32px;
    }

    .stacked-bar {
      display: flex;
      height: 12px;
      border-radius: 6px;
      overflow: hidden;
      margin-bottom: 14px;
      background: #E2DCD0;
    }

    .category-grid {
      display: grid;
      grid-template-columns: repeat(2, 1fr);
      gap: 10px;
    }

    .category-item {
      display: flex;
      justify-content: space-between;
      align-items: center;
      font-size: 11px;
      padding: 4px 0;
    }

    .category-name-wrapper {
      display: flex;
      align-items: center;
      gap: 8px;
    }

    .category-dot {
      width: 8px;
      height: 8px;
      border-radius: 50%;
      display: inline-block;
    }

    .amount-mono {
      font-family: 'JetBrains Mono', monospace;
      font-weight: 600;
    }

    /* Table Styles */
    table {
      width: 100%;
      border-collapse: collapse;
      font-size: 11px;
      margin-top: 8px;
    }

    th {
      text-align: left;
      font-size: 10px;
      font-weight: 700;
      text-transform: uppercase;
      letter-spacing: 0.8px;
      color: #52525B;
      padding: 10px 12px;
      background: #FAF8F5;
      border-bottom: 1px solid #E2DCD0;
    }

    th:last-child {
      text-align: right;
    }

    td {
      padding: 10px 12px;
      border-bottom: 1px solid #F4F0E8;
      color: #18181B;
    }

    td:last-child {
      text-align: right;
    }

    .footer {
      margin-top: 40px;
      padding-top: 20px;
      border-top: 1px solid #E2DCD0;
      display: flex;
      justify-content: space-between;
      align-items: center;
      font-size: 10px;
      color: #52525B;
    }

    .badge {
      display: inline-block;
      padding: 2px 6px;
      border-radius: 4px;
      font-size: 9px;
      font-weight: 700;
      text-transform: uppercase;
    }

    .badge-income { background: rgba(0, 143, 122, 0.1); color: #008F7A; }
    .badge-expense { background: rgba(225, 29, 72, 0.1); color: #E11D48; }

    @media print {
      body {
        padding: 0;
        background: #FFFFFF;
      }
      .report-container {
        border: none;
        box-shadow: none;
        padding: 20px;
        max-width: 100%;
      }
    }
  </style>
</head>
<body>
  <div class="report-container">
    <!-- Header -->
    <div class="header">
      <div>
        <div class="brand-title">${APP_CONFIG.APP_NAME}</div>
        <div class="brand-tagline">${APP_CONFIG.APP_TAGLINE}</div>
        <div style="font-size: 11px; color: #52525B; margin-top: 6px;">
          ${userName ? `Report prepared for <strong>${escapeHtml(userName)}</strong>` : 'Confidential Financial Statement'}
        </div>
      </div>
      <div class="meta-box">
        <div><strong>Range:</strong> ${startDate} to ${endDate}</div>
        <div><strong>Period:</strong> ${periodLabel}</div>
        <div><strong>Generated:</strong> ${generatedDate}</div>
      </div>
    </div>

    <!-- Summary Overview -->
    <div class="summary-grid">
      <div class="summary-card">
        <div class="summary-label">Total Inflow</div>
        <div class="summary-value income-text">${formatCurrencyAmount(totalIncome, currency)}</div>
      </div>
      <div class="summary-card">
        <div class="summary-label">Total Outflow</div>
        <div class="summary-value expense-text">${formatCurrencyAmount(totalExpense, currency)}</div>
      </div>
      <div class="summary-card accent">
        <div class="summary-label">Net Flow</div>
        <div class="summary-value ${netCashFlow >= 0 ? 'income-text' : 'expense-text'}">
          ${netCashFlow >= 0 ? '+' : ''}${formatCurrencyAmount(netCashFlow, currency)}
        </div>
      </div>
    </div>

    <!-- Category Spending Section -->
    ${sortedCategories.length > 0 ? `
    <div class="section-title">
      <span>Category Distribution</span>
      <span style="font-size: 10px; font-weight: normal; color: #52525B;">${sortedCategories.length} Categories</span>
    </div>
    <div class="category-bar-container">
      <div class="stacked-bar">
        ${sortedCategories.map((c) => {
          const pct = totalExpense > 0 ? (c.amount / totalExpense) * 100 : 0;
          return `<div style="width: ${Math.max(pct, 2)}%; background: ${c.color};" title="${c.name}"></div>`;
        }).join('')}
      </div>
      <div class="category-grid">
        ${sortedCategories.slice(0, 8).map((c) => {
          const pct = totalExpense > 0 ? ((c.amount / totalExpense) * 100).toFixed(1) : '0';
          return `
            <div class="category-item">
              <div class="category-name-wrapper">
                <span class="category-dot" style="background: ${c.color};"></span>
                <span>${c.name}</span>
                <span style="color: #52525B; font-size: 10px;">(${pct}%)</span>
              </div>
              <span class="amount-mono">${formatCurrencyAmount(c.amount, currency)}</span>
            </div>
          `;
        }).join('')}
      </div>
    </div>
    ` : ''}

    <!-- Top Merchants -->
    ${sortedMerchants.length > 0 ? `
    <div class="section-title">Top Payees & Merchants</div>
    <div style="background: #FAF8F5; border: 1px solid #E2DCD0; border-radius: 16px; padding: 14px 18px; margin-bottom: 32px;">
      ${sortedMerchants.map((m) => `
        <div style="display: flex; justify-content: space-between; align-items: center; padding: 6px 0; font-size: 11px; border-bottom: 1px solid #F4F0E8;">
          <span style="font-weight: 600;">${escapeHtml(m.name)}</span>
          <span class="amount-mono">${formatCurrencyAmount(m.amount, currency)}</span>
        </div>
      `).join('')}
    </div>
    ` : ''}

    <!-- Itemized Ledger -->
    <div class="section-title">
      <span>Itemized Transactions</span>
      <span style="font-size: 10px; font-weight: normal; color: #52525B;">${filteredTxs.length} entries</span>
    </div>
    <table>
      <thead>
        <tr>
          <th>Date</th>
          <th>Merchant / Details</th>
          <th>Category</th>
          <th>Type</th>
          <th>Amount</th>
        </tr>
      </thead>
      <tbody>
        ${filteredTxs.length === 0 ? `
          <tr>
            <td colspan="5" style="text-align: center; padding: 24px; color: #52525B;">
              No transactions recorded for this period.
            </td>
          </tr>
        ` : filteredTxs.map((t) => {
          const cat = categories.find((c) => c.id === t.categoryId)?.name || 'General';
          return `
            <tr>
              <td style="font-family: 'JetBrains Mono', monospace; font-size: 10px; color: #52525B;">
                ${t.date} ${t.time ? `· ${t.time}` : ''}
              </td>
              <td>
                <div style="font-weight: 600;">${escapeHtml(t.merchant || 'Direct Transfer')}</div>
                ${t.notes ? `<div style="font-size: 9px; color: #52525B;">${escapeHtml(t.notes)}</div>` : ''}
              </td>
              <td style="color: #52525B;">${cat}</td>
              <td>
                <span class="badge ${t.type === 'income' ? 'badge-income' : 'badge-expense'}">
                  ${t.type}
                </span>
              </td>
              <td class="amount-mono" style="font-weight: 700; ${t.type === 'income' ? 'color: #008F7A;' : ''}">
                ${t.type === 'income' ? '+' : '-'}${formatCurrencyAmount(t.amount, currency)}
              </td>
            </tr>
          `;
        }).join('')}
      </tbody>
    </table>

    <!-- Footer -->
    <div class="footer">
      <div>Nyvessa ${APP_CONFIG.APP_VERSION_DISPLAY} · Private by Default</div>
      <div>Generated locally on-device. No telemetry.</div>
    </div>
  </div>
</body>
</html>`;
  }

  /**
   * Exports the financial report.
   *
   * Android (primary runtime): writes the HTML report into the app cache and
   * opens the SYSTEM SHARE SHEET via the native plugin (ACTION_SEND with a
   * FileProvider URI). blob: URLs and window.print() do not work inside the
   * Android WebView, so a native path is mandatory for a working export.
   *
   * Web preview: opens the report in a new tab with a print dialog, falling
   * back to a download when pop-ups are blocked.
   */
  public static async exportReport(params: ReportGenerationParams): Promise<void> {
    const html = this.generateReportHtml(params);

    const isAndroid =
      typeof window !== 'undefined' &&
      Boolean(
        (window as unknown as { Capacitor?: { isNativePlatform?: () => boolean } }).Capacitor?.isNativePlatform?.()
      );

    if (isAndroid) {
      const native = getNativePlugin();
      if (!native) {
        throw new Error('Native bridge unavailable — cannot export the report on Android.');
      }
      const { Filesystem, Directory, Encoding } = await import('@capacitor/filesystem');
      const path = `reports/Nyvessa_Report_${params.startDate}_to_${params.endDate}.html`;
      await Filesystem.writeFile({
        path,
        directory: Directory.Cache,
        data: html,
        encoding: Encoding.UTF8,
        recursive: true,
      });
      const res = await native.shareFile({
        path,
        mime: 'text/html',
        title: `Nyvessa Report ${params.startDate} → ${params.endDate}`,
      });
      if (!res?.ok) {
        throw new Error('Could not open the Android share sheet for the report.');
      }
      return;
    }

    // Web preview path
    const blob = new Blob([html], { type: 'text/html;charset=utf-8' });
    const url = URL.createObjectURL(blob);

    const printWindow = window.open(url, '_blank');
    if (printWindow) {
      printWindow.onload = () => {
        printWindow.focus();
        try {
          printWindow.print();
        } catch {
          // print fallback
        }
      };
    } else {
      const a = document.createElement('a');
      a.href = url;
      a.download = `Nyvessa_Report_${params.startDate}_to_${params.endDate}.html`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
    }
  }
}
