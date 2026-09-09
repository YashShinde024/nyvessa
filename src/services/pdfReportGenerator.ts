import { Transaction, Category, Account } from '../types';
import { formatCurrencyAmount } from '../constants/currencies';
import { APP_CONFIG } from '../constants/appConfig';
import { getNativePlugin } from '../native/nativeBridge';
import { summarizePeriod } from '../finance/periodSummary';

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
  /** Translated report labels (Hindi/Marathi support). Falls back to English. */
  labels?: Partial<Record<string, string>>;
}

export class PdfReportGenerator {
  private static logoDataUri: string | null | undefined;

  /**
   * Embeds the real NYVESSA wordmark as a data URI so the offline PDF render
   * never depends on a relative asset path. Falls back to the relative path
   * (plus the styled text mark) when the asset cannot be read.
   */
  private static async resolveLogoDataUri(): Promise<string | null> {
    if (this.logoDataUri !== undefined) return this.logoDataUri;
    try {
      const res = await fetch('brand/nyvessa-wordmark.png');
      if (!res.ok) throw new Error(`logo HTTP ${res.status}`);
      const blob = await res.blob();
      const dataUri: string = await new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(reader.result as string);
        reader.onerror = () => reject(reader.error);
        reader.readAsDataURL(blob);
      });
      this.logoDataUri = dataUri.startsWith('data:image/') ? dataUri : null;
    } catch {
      this.logoDataUri = null;
    }
    return this.logoDataUri;
  }

  /** Async variant: same report with the brand asset embedded. Preferred. */
  public static async generateReportHtmlAsync(params: ReportGenerationParams): Promise<string> {
    const html = this.generateReportHtml(params);
    const logo = await this.resolveLogoDataUri();
    // Embed the real wordmark bytes; when the asset cannot be read the
    // slot stays empty and the styled text mark stands alone — a relative
    // image path NEVER reaches the offline renderer.
    return html.replace('<!--NYVESSA_LOGO_SLOT-->', logo ? `<img src="${logo}" alt="NYVESSA" />` : '');
  }

  /** Test seam: pre-seed or clear the cached logo (keeps tests hermetic). */
  public static __setLogoForTests(uri: string | null | undefined): void {
    this.logoDataUri = uri;
  }
  /**
   * Generates a printable, styled HTML document for the financial report.
   * Professional financial-report presentation: branded cover/header, opening
   * → income → expenses → transfers → closing overview, category breakdown,
   * itemized ledger with repeated table headers, real pagination (@page +
   * thead repeat + page numbers), branded footer. Data source unchanged.
   */
  public static generateReportHtml(params: ReportGenerationParams): string {
    const {
      startDate,
      endDate,
      periodLabel,
      transactions,
      categories,
      accounts,
      currency,
      userName,
    } = params;

    // Translated label lookup with English fallback (Hindi/Marathi reports).
    // All interpolated strings go through escapeHtml — statement imports carry
    // third-party content.
    const L = (key: string, fallback: string): string => params.labels?.[key] || fallback;
    const esc = escapeHtml;
    const safeColor = (c: string): string => (/^#[0-9a-fA-F]{3,8}$/.test(c) ? c : '#008F7A');

    // Filter transactions strictly within range
    const filteredTxs = transactions.filter((t) => {
      if (!t.date) return false;
      return t.date >= startDate && t.date <= endDate;
    }).sort((a, b) => (b.date > a.date ? 1 : b.date < a.date ? -1 : (b.time || '').localeCompare(a.time || '')));

    // Single shared aggregation (Phase 16): Home, Insights, Wrapped and PDF
    // all read the same numbers. Transfers never count as income/expense.
    const period = summarizePeriod(transactions, accounts, categories, startDate, endDate);
    const totalIncome = period.income;
    const totalExpense = period.expense;
    const totalTransfers = period.transfer;
    const totalExpensePaise = period.expensePaise;
    const netCashFlow = period.netFlow;
    const openingBalance = period.openingBalance;
    const closingBalance = period.closingBalance;
    const sortedCategories = period.categoryTotals.map((c) => ({
      name: c.name,
      paise: c.amountPaise,
      count: c.txCount,
      color: c.color,
    }));
    const sortedMerchants = period.merchantTotals
      .slice(0, 5)
      .map((m) => ({ name: m.merchant, amount: m.amount }));

    const generatedDate = new Date().toLocaleDateString('en-GB', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
    });

    // Large datasets: cap rendered ledger rows so the offscreen WebView never
    // lays out a multi-megapixel bitmap (OOM). Totals always cover ALL rows.
    const MAX_LEDGER_ROWS = 1500;
    const renderedTxs = filteredTxs.slice(0, MAX_LEDGER_ROWS);
    const truncated = filteredTxs.length - renderedTxs.length;
    const accountById = new Map((accounts || []).map((a) => [a.id, a]));

    return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <title>${esc(`Nyvessa Financial Report — ${periodLabel}`)}</title>
  <style>
    @page {
      size: A4;
      margin: 14mm 12mm 16mm 12mm;
      @bottom-center {
        content: "NYVESSA · Know Your Money · by NYXEN — Page " counter(page) " of " counter(pages);
        font-size: 8px;
        color: #71717A;
        font-family: sans-serif;
      }
    }
    * {
      box-sizing: border-box;
      margin: 0;
      padding: 0;
    }

    body {
      font-family: sans-serif;
      background-color: #FFFFFF;
      color: #18181B;
      padding: 0;
      line-height: 1.4;
      -webkit-print-color-adjust: exact;
      print-color-adjust: exact;
    }

    .report-container {
      max-width: 800px;
      margin: 0 auto;
      background: #FFFFFF;
      padding: 8px 4px 24px 4px;
    }

    .cover {
      border: 1px solid #E2DCD0;
      border-radius: 18px;
      padding: 28px 28px 22px 28px;
      margin-bottom: 24px;
      background: #FAF8F5;
      page-break-inside: avoid;
    }

    .brand-row {
      display: flex;
      align-items: center;
      gap: 14px;
    }

    .brand-row img {
      height: 40px;
      max-width: 220px;
      object-fit: contain;
    }

    .brand-mono {
      width: 44px;
      height: 44px;
      border-radius: 12px;
      background: #0E1513;
      color: #5EEAD4;
      font-weight: 800;
      font-size: 24px;
      display: flex;
      align-items: center;
      justify-content: center;
    }

    .brand-title {
      font-size: 26px;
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

    .brand-sub {
      font-size: 11px;
      color: #52525B;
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

    .overview-table {
      width: 100%;
      border-collapse: collapse;
      font-size: 12px;
      margin: 12px 0 28px 0;
      page-break-inside: avoid;
    }

    .overview-table td {
      padding: 9px 12px;
      border-bottom: 1px solid #F4F0E8;
    }

    .overview-table tr.total td {
      font-weight: 800;
      border-top: 2px solid #18181B;
      border-bottom: none;
      font-size: 13px;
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
      page-break-inside: avoid;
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
      font-family: monospace;
      font-size: 20px;
      font-weight: 700;
      color: #18181B;
    }

    .income-text { color: #008F7A; }
    .expense-text { color: #E11D48; }

    /* Section Styles */
    .section {
      page-break-inside: avoid;
    }

    .section-title {
      font-size: 13px;
      font-weight: 800;
      text-transform: uppercase;
      letter-spacing: 1px;
      color: #18181B;
      margin: 26px 0 14px 0;
      display: flex;
      align-items: center;
      justify-content: space-between;
      page-break-after: avoid;
    }

    .category-bar-container {
      background: #FAF8F5;
      border: 1px solid #E2DCD0;
      border-radius: 16px;
      padding: 18px;
      margin-bottom: 24px;
      page-break-inside: avoid;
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
      font-family: monospace;
      font-weight: 600;
    }

    /* Table Styles */
    table.ledger {
      width: 100%;
      border-collapse: collapse;
      font-size: 11px;
      margin-top: 8px;
    }

    table.ledger thead {
      display: table-header-group;
    }

    table.ledger tr {
      page-break-inside: avoid;
    }

    table.ledger th {
      text-align: left;
      font-size: 10px;
      font-weight: 700;
      text-transform: uppercase;
      letter-spacing: 0.8px;
      color: #52525B;
      padding: 10px 8px;
      background: #FAF8F5;
      border-bottom: 1px solid #E2DCD0;
    }

    table.ledger th:last-child,
    table.ledger td:last-child {
      text-align: right;
    }

    table.ledger td {
      padding: 8px;
      border-bottom: 1px solid #F4F0E8;
      color: #18181B;
      word-wrap: break-word;
      overflow-wrap: anywhere;
    }

    .footer {
      margin-top: 32px;
      padding-top: 16px;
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
    .badge-transfer { background: rgba(99, 102, 241, 0.12); color: #4F46E5; }

    .truncated-note {
      font-size: 11px;
      color: #52525B;
      background: #FAF8F5;
      border: 1px solid #E2DCD0;
      border-radius: 12px;
      padding: 10px 14px;
      margin-top: 12px;
    }

    @media print {
      body {
        padding: 0;
        background: #FFFFFF;
      }
      .report-container {
        border: none;
        box-shadow: none;
        padding: 0;
        max-width: 100%;
      }
    }
  </style>
</head>
<body>
  <div class="report-container">
    <!-- Cover / header with real NYVESSA brand assets -->
    <div class="cover">
      <div class="brand-row">
        <!--NYVESSA_LOGO_SLOT-->
        <div>
          <div class="brand-title">${esc(APP_CONFIG.APP_NAME).toUpperCase()}</div>
          <div class="brand-tagline">${esc(APP_CONFIG.APP_TAGLINE)}</div>
          <div class="brand-sub">by ${esc(APP_CONFIG.APP_COMPANY_NAME)}</div>
        </div>
        <div style="margin-left:auto" class="meta-box">
          <div><strong>${esc(L('reportRange', 'Range'))}:</strong> ${esc(startDate)} ${esc(L('reportTo', 'to'))} ${esc(endDate)}</div>
          <div><strong>${esc(L('reportPeriod', 'Period'))}:</strong> ${esc(periodLabel)}</div>
          <div><strong>${esc(L('reportGenerated', 'Generated'))}:</strong> ${esc(generatedDate)}</div>
        </div>
      </div>
      <div style="font-size: 11px; color: #52525B; margin-top: 10px;">
        ${userName ? `${esc(L('reportPreparedFor', 'Report prepared for'))} <strong>${esc(userName)}</strong>` : esc(L('reportConfidential', 'Confidential Financial Statement'))}
      </div>
    </div>

    <!-- Financial overview: opening → income → expenses → transfers → closing -->
    <div class="section-title"><span>${esc(L('financialOverview', 'Financial Overview'))}</span></div>
    <table class="overview-table">
      <tr><td>${esc(L('openingBalance', 'Opening Balance'))}</td><td style="text-align:right" class="amount-mono">${formatCurrencyAmount(openingBalance, currency)}</td></tr>
      <tr><td>${esc(L('totalInflow', 'Income'))}</td><td style="text-align:right" class="amount-mono income-text">+${formatCurrencyAmount(totalIncome, currency)}</td></tr>
      <tr><td>${esc(L('totalOutflow', 'Expenses'))}</td><td style="text-align:right" class="amount-mono expense-text">−${formatCurrencyAmount(totalExpense, currency)}</td></tr>
      <tr><td>${esc(L('transfers', 'Transfers'))}</td><td style="text-align:right" class="amount-mono">${formatCurrencyAmount(totalTransfers, currency)}</td></tr>
      <tr class="total"><td>${esc(L('closingBalance', 'Closing Balance'))}</td><td style="text-align:right" class="amount-mono">${formatCurrencyAmount(closingBalance, currency)}</td></tr>
    </table>

    <!-- Summary Overview -->
    <div class="summary-grid">
      <div class="summary-card">
        <div class="summary-label">${esc(L('totalInflow', 'Total Inflow'))}</div>
        <div class="summary-value income-text">${formatCurrencyAmount(totalIncome, currency)}</div>
      </div>
      <div class="summary-card">
        <div class="summary-label">${esc(L('totalOutflow', 'Total Outflow'))}</div>
        <div class="summary-value expense-text">${formatCurrencyAmount(totalExpense, currency)}</div>
      </div>
      <div class="summary-card accent">
        <div class="summary-label">${esc(L('netFlow', 'Net Flow'))}</div>
        <div class="summary-value ${netCashFlow >= 0 ? 'income-text' : 'expense-text'}">
          ${netCashFlow >= 0 ? '+' : ''}${formatCurrencyAmount(netCashFlow, currency)}
        </div>
      </div>
    <!-- Cashflow Trajectory Vector Visual (Print Safe - Item 78) -->
    <div class="section">
      <div class="section-title">
        <span>${esc(L('cashflowTrajectory', 'Cashflow Trajectory'))}</span>
        <span style="font-size: 10px; font-weight: normal; color: #52525B;">${esc(periodLabel)}</span>
      </div>
      <div style="background: #FAF8F5; border: 1px solid #E2DCD0; border-radius: 16px; padding: 16px; margin-bottom: 24px;">
        <svg viewBox="0 0 600 120" style="width: 100%; height: auto; overflow: visible;">
          <line x1="10" y1="90" x2="590" y2="90" stroke="#E2DCD0" stroke-width="1" />
          <line x1="10" y1="50" x2="590" y2="50" stroke="#E2DCD0" stroke-width="0.8" stroke-dasharray="3 3" />
          <line x1="10" y1="15" x2="590" y2="15" stroke="#E2DCD0" stroke-width="0.8" stroke-dasharray="3 3" />
          <!-- Inflow & Outflow baseline indicators -->
          <text x="14" y="44" font-size="9" fill="#008F7A" font-weight="700">INFLOW: +${formatCurrencyAmount(totalIncome, currency)}</text>
          <text x="14" y="84" font-size="9" fill="#E11D48" font-weight="700">OUTFLOW: −${formatCurrencyAmount(totalExpense, currency)}</text>
          <!-- Stylized Flow Geometry -->
          <rect x="240" y="32" width="120" height="58" rx="8" fill="#FFFFFF" stroke="#E2DCD0" stroke-width="1" />
          <text x="300" y="52" text-anchor="middle" font-size="9" fill="#52525B" font-weight="700">NET CAPITAL FLOW</text>
          <text x="300" y="74" text-anchor="middle" font-size="14" font-weight="800" font-family="monospace" fill="${netCashFlow >= 0 ? '#008F7A' : '#E11D48'}">
            ${netCashFlow >= 0 ? '+' : ''}${formatCurrencyAmount(netCashFlow, currency)}
          </text>
        </svg>
      </div>
    </div>

    <!-- Category Spending Section -->
    ${sortedCategories.length > 0 ? `
    <div class="section">
    <div class="section-title">
      <span>${esc(L('categoryDistribution', 'Spending Breakdown'))}</span>
      <span style="font-size: 10px; font-weight: normal; color: #52525B;">${sortedCategories.length} ${esc(L('categories', 'Categories'))}</span>
    </div>
    <div class="category-bar-container">
      <div class="stacked-bar">
        ${sortedCategories.map((c) => {
          const pct = totalExpensePaise > 0 ? (c.paise / totalExpensePaise) * 100 : 0;
          return `<div style="width: ${Math.max(pct, 2)}%; background: ${safeColor(c.color)};" title="${esc(c.name)}"></div>`;
        }).join('')}
      </div>
      <div class="category-grid">
        ${sortedCategories.slice(0, 8).map((c, i) => {
          const pct = totalExpensePaise > 0 ? ((c.paise / totalExpensePaise) * 100).toFixed(1) : '0';
          return `
            <div class="category-item">
              <div class="category-name-wrapper">
                <span class="category-dot" style="background: ${safeColor(c.color)};"></span>
                <span style="font-weight: 600;">${esc(c.name)}</span>
                <span style="color: #52525B; font-size: 10px;">(${esc(pct)}%)</span>
              </div>
              <span class="amount-mono">${formatCurrencyAmount(c.paise / 100, currency)}</span>
            </div>
          `;
        }).join('')}
      </div>
    </div>
    </div>
    ` : ''}

    <!-- Top Merchants -->
    ${sortedMerchants.length > 0 ? `
    <div class="section">
    <div class="section-title"><span>${esc(L('topPayees', 'Top Payees & Merchants'))}</span></div>
    <div style="background: #FAF8F5; border: 1px solid #E2DCD0; border-radius: 16px; padding: 14px 18px; margin-bottom: 24px;">
      ${sortedMerchants.map((m) => `
        <div style="display: flex; justify-content: space-between; align-items: center; padding: 6px 0; font-size: 11px; border-bottom: 1px solid #F4F0E8;">
          <span style="font-weight: 600;">${esc(m.name)}</span>
          <span class="amount-mono">${formatCurrencyAmount(m.amount, currency)}</span>
        </div>
      `).join('')}
    </div>
    </div>
    ` : ''}

    <!-- Itemized Ledger — starts on a fresh page when printing -->
    <div class="section-title" style="page-break-before: auto;">
      <span>${esc(L('itemizedTransactions', 'Transaction Summary'))}</span>
      <span style="font-size: 10px; font-weight: normal; color: #52525B;">${filteredTxs.length} ${esc(L('entries', 'entries'))}</span>
    </div>
    <table class="ledger">
      <thead>
        <tr>
          <th>${esc(L('reportDate', 'Date'))}</th>
          <th>${esc(L('reportMerchantDetails', 'Merchant / Narration'))}</th>
          <th>${esc(L('reportCategory', 'Category'))}</th>
          <th>${esc(L('reportMethod', 'Payment Method'))}</th>
          <th>${esc(L('reportAccount', 'Account'))}</th>
          <th>${esc(L('reportAmount', 'Amount'))}</th>
        </tr>
      </thead>
      <tbody>
        ${filteredTxs.length === 0 ? `
          <tr>
            <td colspan="6" style="text-align: center; padding: 24px; color: #52525B;">
              ${esc(L('noTransactionsInPeriod', 'No transactions recorded for this period.'))}
            </td>
          </tr>
        ` : renderedTxs.map((t) => {
          const cat = esc(categories.find((c) => c.id === t.categoryId)?.name || L('reportGeneral', 'General'));
          const method = esc(t.paymentMethod || 'Other');
          const acc = esc(accountById.get(t.accountId)?.name || '');
          const badge = t.type === 'income' ? 'badge-income' : t.type === 'transfer' ? 'badge-transfer' : 'badge-expense';
          const typeLabel = esc(t.type === 'income' ? L('reportIncome', 'income') : t.type === 'transfer' ? L('reportTransfer', 'transfer') : L('reportExpense', 'expense'));
          const sign = t.type === 'income' ? '+' : t.type === 'transfer' ? '⇄ ' : '-';
          return `
            <tr>
              <td style="font-family: monospace; font-size: 10px; color: #52525B;">
                ${esc(t.date)}${t.time ? ` · ${esc(t.time)}` : ''}
              </td>
              <td>
                <div style="font-weight: 600;">${esc(t.merchant || L('directTransfer', 'Direct Transfer'))}</div>
                ${t.notes ? `<div style="font-size: 9px; color: #52525B;">${esc(t.notes)}</div>` : ''}
              </td>
              <td style="color: #52525B;">${cat}</td>
              <td style="color: #52525B;">${method}</td>
              <td style="color: #52525B;">${acc}</td>
              <td class="amount-mono" style="font-weight: 700; ${t.type === 'income' ? 'color: #008F7A;' : ''}">
                ${sign}${formatCurrencyAmount(t.amount, currency)}
              </td>
            </tr>
          `;
        }).join('')}
      </tbody>
      ${renderedTxs.length > 0 ? `
      <tfoot>
        <tr style="page-break-inside: avoid;">
          <td colspan="5" style="text-align: right; font-weight: 800; font-size: 11px; padding: 10px 8px; border-top: 2px solid #18181B;">
            ${esc(L('ledgerTotals', 'Period totals (income / expenses / net)'))}
          </td>
          <td class="amount-mono" style="font-weight: 800; padding: 10px 8px; border-top: 2px solid #18181B;">
            +${formatCurrencyAmount(totalIncome, currency)} / −${formatCurrencyAmount(totalExpense, currency)}
          </td>
        </tr>
      </tfoot>
      ` : ''}
    </table>
    ${truncated > 0 ? `<div class="truncated-note">${esc(L('reportTruncated', `Showing first ${renderedTxs.length} of ${filteredTxs.length} transactions in print. Totals above cover all ${filteredTxs.length}. Export a narrower period for the full list.`))}</div>` : ''}

    <!-- Confidentiality + local-processing note -->
    <div class="truncated-note">${esc(L('reportConfidentialNote', 'Confidential — generated locally on this device from your on-device ledger. No data left your phone to create this report.'))}</div>

    <!-- Footer -->
    <div class="footer">
      <div>${esc(APP_CONFIG.APP_NAME)} ${esc(APP_CONFIG.APP_VERSION_DISPLAY)} · ${esc(L('footerPrivateByDefault', 'Private by Default'))} · by ${esc(APP_CONFIG.APP_COMPANY_NAME)}</div>
      <div>${esc(L('footerGeneratedLocally', 'Generated locally on-device. No telemetry.'))}</div>
    </div>
  </div>
</body>
</html>`;

  }

  /**
   * Exports the financial report.
   *
   * Android (primary runtime): renders a REAL PDF via the native
   * NyvessaNative.renderHtmlToPdf (offscreen WebView → PdfDocument, A4 pages,
   * fully on-device — ₹ and Devanagari render exactly as the system fonts do),
   * then opens the SYSTEM SHARE SHEET via FileProvider (application/pdf).
   * If the native PDF render fails, falls back to sharing the HTML report so
   * the export never silently dies.
   *
   * Web preview: opens the report in a new tab with a print dialog, falling
   * back to a download when pop-ups are blocked.
   */
  public static async exportReport(params: ReportGenerationParams): Promise<void> {
    const html = await this.generateReportHtmlAsync(params);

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
      const title = `Nyvessa Report ${params.startDate} → ${params.endDate}`;

      // Primary path: genuine PDF, shared as application/pdf.
      try {
        // Strip the remote @import so the offscreen WebView never waits on a
        // network fetch — the report must render identically in airplane mode.
        const offlineHtml = html.replace(/@import\s+url\([^)]*\)\s*;?/g, '');
        const rendered = await native.renderHtmlToPdf({
          html: offlineHtml,
          fileName: `Nyvessa_Report_${params.startDate}_to_${params.endDate}.pdf`,
        });
        const pdfPath = rendered?.path;
        if (pdfPath) {
          const res = await native.shareFile({ path: pdfPath, mime: 'application/pdf', title });
          if (res?.ok) return;
          throw new Error('Could not open the Android share sheet for the PDF report.');
        }
      } catch (pdfErr) {
        if (import.meta.env.DEV) {
          // eslint-disable-next-line no-console
          console.warn('Native PDF render failed, falling back to HTML report:', pdfErr);
        }
      }

      // Fallback path: HTML report (still shareable, still offline).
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
        title,
      });
      if (!res?.ok) {
        throw new Error('Could not open the Android share sheet for the report.');
      }
      return;
    }

    // Web preview path
    const blob = new Blob([html], { type: 'text/html;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    // Release the blob URL once the print/download hand-off has completed
    const revokeLater = () => {
      setTimeout(() => URL.revokeObjectURL(url), 30_000);
    };

    const printWindow = window.open(url, '_blank');
    if (printWindow) {
      printWindow.onload = () => {
        printWindow.focus();
        try {
          printWindow.print();
        } catch {
          // print fallback
        }
        revokeLater();
      };
    } else {
      const a = document.createElement('a');
      a.href = url;
      a.download = `Nyvessa_Report_${params.startDate}_to_${params.endDate}.html`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      revokeLater();
    }
  }
}
