import dayjs from 'dayjs';
import { db } from '../database';
import { FundReport } from '../types';

export class ReportService {
  async generateDailyReport(reportDate?: string, branchId?: string): Promise<FundReport> {
    const date = reportDate || dayjs().format('YYYY-MM-DD');
    const startOfDay = dayjs(date).startOf('day').format('YYYY-MM-DD HH:mm:ss');
    const endOfDay = dayjs(date).endOf('day').format('YYYY-MM-DD HH:mm:ss');

    let totalDeposit = 0;
    let totalExtraction = 0;
    let totalLoanDisburse = 0;
    let depositCount = 0;
    let extractionCount = 0;
    let loanCount = 0;

    const filteredPersonals = branchId
      ? db.personals.filter(p => p.branchId === branchId)
      : db.personals;
    const personalIds = new Set(filteredPersonals.map(p => p.id));

    const filteredUnits = branchId
      ? db.units.filter(u => u.branchId === branchId)
      : db.units;
    const unitIds = new Set(filteredUnits.map(u => u.id));

    for (const rec of db.depositRecords) {
      if (rec.status === 'confirmed' && rec.confirmDate) {
        if (rec.confirmDate >= startOfDay && rec.confirmDate <= endOfDay) {
          if (!branchId || (rec.personalId && personalIds.has(rec.personalId)) || (rec.unitId && unitIds.has(rec.unitId))) {
            totalDeposit += rec.totalAmount;
            depositCount++;
          }
        }
      }
    }

    for (const app of db.extractionApplications) {
      if (app.status === 'approved' && app.approveDate) {
        if (app.approveDate >= startOfDay && app.approveDate <= endOfDay) {
          if (!branchId || personalIds.has(app.personalId)) {
            totalExtraction += app.applyAmount;
            extractionCount++;
          }
        }
      }
    }

    for (const loan of db.loans) {
      if (loan.disburseDate === date) {
        if (!branchId || personalIds.has(loan.personalId)) {
          totalLoanDisburse += loan.principal;
          loanCount++;
        }
      }
    }

    let overdueCount = 0;
    const relevantLoans = branchId
      ? db.loans.filter(l => personalIds.has(l.personalId))
      : db.loans;
    for (const loan of relevantLoans) {
      if (loan.status === 'overdue') {
        overdueCount++;
      }
    }

    const activeLoanCount = relevantLoans.filter(l => l.status !== 'paid_off').length;
    const overdueRate = activeLoanCount > 0
      ? Math.round((overdueCount / activeLoanCount) * 10000) / 100
      : 0;

    const report: FundReport = {
      id: db.generateId('FR'),
      reportDate: date,
      branchId,
      totalDeposit: Math.round(totalDeposit * 100) / 100,
      totalExtraction: Math.round(totalExtraction * 100) / 100,
      totalLoanDisburse: Math.round(totalLoanDisburse * 100) / 100,
      overdueRate,
      depositCount,
      extractionCount,
      loanCount,
      overdueCount,
      generateTime: dayjs().format('YYYY-MM-DD HH:mm:ss')
    };

    db.fundReports.push(report);
    return report;
  }

  async generateRangeReport(
    startDate: string,
    endDate: string,
    branchId?: string
  ): Promise<FundReport[]> {
    const reports: FundReport[] = [];
    let current = dayjs(startDate);
    const end = dayjs(endDate);

    while (current.isBefore(end) || current.isSame(end, 'day')) {
      const report = await this.generateDailyReport(current.format('YYYY-MM-DD'), branchId);
      reports.push(report);
      current = current.add(1, 'day');
    }

    return reports;
  }

  getReports(reportDate?: string, branchId?: string) {
    return db.fundReports.filter(r =>
      (!reportDate || r.reportDate === reportDate) &&
      (!branchId || r.branchId === branchId)
    ).sort((a, b) => b.reportDate.localeCompare(a.reportDate));
  }

  getReportSummary(startDate: string, endDate: string, branchId?: string) {
    const reports = this.getReports().filter(r =>
      r.reportDate >= startDate && r.reportDate <= endDate &&
      (!branchId || r.branchId === branchId)
    );

    const summary = {
      startDate,
      endDate,
      branchId,
      totalDeposit: 0,
      totalExtraction: 0,
      totalLoanDisburse: 0,
      totalDepositCount: 0,
      totalExtractionCount: 0,
      totalLoanCount: 0,
      avgOverdueRate: 0,
      reportCount: reports.length
    };

    if (reports.length > 0) {
      summary.totalDeposit = reports.reduce((s, r) => s + r.totalDeposit, 0);
      summary.totalExtraction = reports.reduce((s, r) => s + r.totalExtraction, 0);
      summary.totalLoanDisburse = reports.reduce((s, r) => s + r.totalLoanDisburse, 0);
      summary.totalDepositCount = reports.reduce((s, r) => s + r.depositCount, 0);
      summary.totalExtractionCount = reports.reduce((s, r) => s + r.extractionCount, 0);
      summary.totalLoanCount = reports.reduce((s, r) => s + r.loanCount, 0);
      summary.avgOverdueRate = Math.round(
        reports.reduce((s, r) => s + r.overdueRate, 0) / reports.length * 100
      ) / 100;
    }

    return summary;
  }

  exportToCSV(reports: FundReport[]): string {
    const headers = [
      '报表日期', '分支机构', '缴存总额(元)', '提取总额(元)',
      '贷款发放额(元)', '逾期率(%)', '缴存笔数', '提取笔数',
      '贷款笔数', '逾期笔数', '生成时间'
    ];

    const rows = reports.map(r => [
      r.reportDate,
      r.branchId ? db.branches.find(b => b.id === r.branchId)?.name || r.branchId : '全部',
      r.totalDeposit.toFixed(2),
      r.totalExtraction.toFixed(2),
      r.totalLoanDisburse.toFixed(2),
      r.overdueRate.toFixed(2),
      r.depositCount.toString(),
      r.extractionCount.toString(),
      r.loanCount.toString(),
      r.overdueCount.toString(),
      r.generateTime
    ]);

    return [headers.join(','), ...rows.map(r => r.join(','))].join('\n');
  }

  getBranchStats(branchId: string) {
    const branch = db.branches.find(b => b.id === branchId);
    if (!branch) return null;

    const branchUnits = db.units.filter(u => u.branchId === branchId);
    const branchPersonals = db.personals.filter(p => p.branchId === branchId);
    const unitIds = new Set(branchUnits.map(u => u.id));
    const personalIds = new Set(branchPersonals.map(p => p.id));

    const branchAccounts = db.accounts.filter(a =>
      (a.accountType === 'unit' && unitIds.has(a.ownerId)) ||
      (a.accountType === 'personal' && personalIds.has(a.ownerId))
    );

    const totalBalance = branchAccounts.reduce((s, a) => s + a.balance, 0);

    return {
      branch,
      unitCount: branchUnits.length,
      personalCount: branchPersonals.length,
      totalBalance: Math.round(totalBalance * 100) / 100,
      officers: db.creditOfficers.filter(o => o.branchId === branchId)
    };
  }

  getAllBranches() {
    return db.branches;
  }
}

export const reportService = new ReportService();
