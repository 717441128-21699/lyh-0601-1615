import dayjs from 'dayjs';
import { db } from '../database';
import { LoanApplication, LoanType, PreAuditReport, Loan, RepaymentPlanItem } from '../types';
import { getConfig } from '../utils/response';
import { notificationService } from './notification.service';

export interface LoanSubmitRequest {
  personalId: string;
  loanType: LoanType;
  applyAmount: number;
  applyTerm: number;
  houseAssessmentPrice: number;
  houseAddress: string;
}

export class LoanService {
  private config = getConfig();

  calculateMonthlyPayment(principal: number, annualRate: number, months: number): number {
    const monthlyRate = annualRate / 12;
    if (monthlyRate === 0) return principal / months;
    const factor = Math.pow(1 + monthlyRate, months);
    return Math.round((principal * monthlyRate * factor) / (factor - 1) * 100) / 100;
  }

  calculateMaxLoanAmount(personalId: string, loanType: LoanType, houseAssessmentPrice: number): {
    maxLoanAmount: number;
    interestRate: number;
    continuousMonths: number;
    creditScore: number;
    issues: string[];
  } {
    const issues: string[] = [];
    const account = db.accounts.find(a => a.ownerId === personalId && a.accountType === 'personal');
    const personal = db.personals.find(p => p.id === personalId);

    if (!account || !personal) {
      return { maxLoanAmount: 0, interestRate: 0, continuousMonths: 0, creditScore: 0, issues: ['个人账户不存在'] };
    }

    const continuousMonths = account.continuousDepositMonths;
    const creditScore = personal.creditScore;

    if (continuousMonths < this.config.MIN_CONTINUOUS_MONTHS_LOAN) {
      issues.push(`连续缴存时长不足，需连续缴存${this.config.MIN_CONTINUOUS_MONTHS_LOAN}个月，当前${continuousMonths}个月`);
    }

    if (creditScore < 600) {
      issues.push(`信用评分过低（当前${creditScore}分），低于最低要求600分`);
    }

    const maxLoanByDeposit = account.balance * 15 + account.baseAmount * continuousMonths * 2;

    const houseRatio = loanType === 'first_home'
      ? this.config.MAX_LOAN_RATIO_FIRST_HOME
      : loanType === 'second_home'
        ? this.config.MAX_LOAN_RATIO_SECOND_HOME
        : 0.6;
    const maxLoanByHouse = houseAssessmentPrice * houseRatio;

    let maxLoanAmount = Math.min(maxLoanByDeposit, maxLoanByHouse, this.config.MAX_LOAN_AMOUNT_CAP);
    maxLoanAmount = Math.floor(maxLoanAmount * 100) / 100;

    let interestRate = this.config.BASE_INTEREST_RATE;
    if (loanType === 'second_home') {
      interestRate += this.config.SECOND_HOME_RATE_PREMIUM;
    }
    if (creditScore < 700) {
      interestRate += 0.005;
    } else if (creditScore >= 850) {
      interestRate -= 0.002;
    }

    if (issues.length > 0) {
      maxLoanAmount = 0;
    }

    return { maxLoanAmount, interestRate, continuousMonths, creditScore, issues };
  }

  generatePreAuditReport(
    application: LoanApplication,
    calcResult: { maxLoanAmount: number; interestRate: number; continuousMonths: number; creditScore: number; issues: string[] }
  ): PreAuditReport {
    const account = db.accounts.find(a => a.ownerId === application.personalId && a.accountType === 'personal')!;

    const maxLoanByDeposit = account.balance * 15 + account.baseAmount * account.continuousDepositMonths * 2;
    const houseRatio = application.loanType === 'first_home'
      ? this.config.MAX_LOAN_RATIO_FIRST_HOME
      : application.loanType === 'second_home'
        ? this.config.MAX_LOAN_RATIO_SECOND_HOME
        : 0.6;
    const maxLoanByHouse = application.houseAssessmentPrice * houseRatio;

    let riskLevel: 'low' | 'medium' | 'high' = 'low';
    let suggestion = '建议通过';

    if (calcResult.issues.length > 0) {
      riskLevel = 'high';
      suggestion = `存在以下问题：${calcResult.issues.join('；')}，建议驳回`;
    } else if (calcResult.creditScore < 700 || calcResult.continuousMonths < 24) {
      riskLevel = 'medium';
      suggestion = '信用评分或缴存时长一般，建议审慎审批，可适当降低额度';
    } else if (application.applyAmount > calcResult.maxLoanAmount * 0.9) {
      riskLevel = 'medium';
      suggestion = '申请金额接近最高额度，建议核实材料真实性后审批';
    }

    const report: PreAuditReport = {
      id: db.generateId('PAR'),
      loanApplicationId: application.id,
      continuousMonths: calcResult.continuousMonths,
      creditScore: calcResult.creditScore,
      houseAssessmentPrice: application.houseAssessmentPrice,
      maxLoanByDeposit: Math.floor(maxLoanByDeposit * 100) / 100,
      maxLoanByHouse: Math.floor(maxLoanByHouse * 100) / 100,
      finalMaxLoan: calcResult.maxLoanAmount,
      interestRate: calcResult.interestRate,
      riskLevel,
      suggestion,
      generateDate: dayjs().format('YYYY-MM-DD HH:mm:ss')
    };

    db.preAuditReports.push(report);
    return report;
  }

  generateRepaymentPlan(principal: number, annualRate: number, months: number): RepaymentPlanItem[] {
    const plan: RepaymentPlanItem[] = [];
    const monthlyRate = annualRate / 12;
    const monthlyPayment = this.calculateMonthlyPayment(principal, annualRate, months);
    let remainingPrincipal = principal;

    for (let i = 1; i <= months; i++) {
      const interestPayment = Math.round(remainingPrincipal * monthlyRate * 100) / 100;
      const principalPayment = Math.round((monthlyPayment - interestPayment) * 100) / 100;
      remainingPrincipal = Math.round((remainingPrincipal - principalPayment) * 100) / 100;
      if (remainingPrincipal < 0) remainingPrincipal = 0;

      plan.push({
        period: i,
        dueDate: dayjs().add(i, 'month').format('YYYY-MM-DD'),
        principalPayment,
        interestPayment,
        totalPayment: monthlyPayment,
        remainingPrincipal,
        status: 'pending'
      });
    }

    if (plan.length > 0) {
      plan[plan.length - 1].remainingPrincipal = 0;
      const lastItem = plan[plan.length - 1];
      lastItem.principalPayment = Math.round((lastItem.principalPayment + lastItem.remainingPrincipal) * 100) / 100;
    }

    return plan;
  }

  async submitApplication(request: LoanSubmitRequest): Promise<{
    application: LoanApplication;
    preAuditReport?: PreAuditReport;
  }> {
    const personal = db.personals.find(p => p.id === request.personalId);
    if (!personal) {
      throw new Error('个人信息不存在');
    }

    const calcResult = this.calculateMaxLoanAmount(
      request.personalId,
      request.loanType,
      request.houseAssessmentPrice
    );

    const monthlyPayment = this.calculateMonthlyPayment(
      Math.min(request.applyAmount, calcResult.maxLoanAmount),
      calcResult.interestRate,
      request.applyTerm
    );
    const totalPayment = monthlyPayment * request.applyTerm;
    const totalInterest = Math.round((totalPayment - Math.min(request.applyAmount, calcResult.maxLoanAmount)) * 100) / 100;

    const application: LoanApplication = {
      id: db.generateId('LA'),
      personalId: request.personalId,
      loanType: request.loanType,
      applyAmount: request.applyAmount,
      applyTerm: request.applyTerm,
      houseAssessmentPrice: request.houseAssessmentPrice,
      houseAddress: request.houseAddress,
      maxLoanAmount: calcResult.maxLoanAmount,
      interestRate: calcResult.interestRate,
      monthlyPayment,
      totalInterest,
      status: calcResult.issues.length > 0 ? 'rejected' : 'pending',
      submitDate: dayjs().format('YYYY-MM-DD HH:mm:ss'),
      rejectReason: calcResult.issues.length > 0 ? calcResult.issues.join('；') : undefined
    };

    db.loanApplications.push(application);

    const report = this.generatePreAuditReport(application, calcResult);
    application.preAuditReport = report;

    if (calcResult.issues.length > 0) {
      await notificationService.pushLoanResult(
        request.personalId,
        false,
        undefined,
        application.rejectReason
      );
    } else {
      await notificationService.push(
        'personal', request.personalId, 'loan',
        '贷款申请已提交',
        `${personal.name}您好，您的贷款申请已提交。预审最高额度${calcResult.maxLoanAmount.toFixed(2)}元，年利率${(calcResult.interestRate * 100).toFixed(2)}%，等待审批。`
      );
    }

    return { application, preAuditReport: report };
  }

  async approveApplication(applicationId: string, approverId: string, approvedAmount?: number): Promise<{
    application: LoanApplication;
    loan?: Loan;
  }> {
    const application = db.loanApplications.find(a => a.id === applicationId);
    if (!application) {
      throw new Error('贷款申请不存在');
    }
    if (application.status !== 'pending') {
      throw new Error(`申请当前状态为${application.status}，无法审批`);
    }

    const finalAmount = approvedAmount || Math.min(application.applyAmount, application.maxLoanAmount);
    if (finalAmount > application.maxLoanAmount) {
      throw new Error(`批准金额${finalAmount.toFixed(2)}元超过最高可贷额度${application.maxLoanAmount.toFixed(2)}元`);
    }

    application.status = 'approved';
    application.approverId = approverId;
    application.approveDate = dayjs().format('YYYY-MM-DD HH:mm:ss');

    const repaymentPlan = this.generateRepaymentPlan(finalAmount, application.interestRate, application.applyTerm);
    const totalPayment = repaymentPlan.reduce((sum, item) => sum + item.totalPayment, 0);

    const loan: Loan = {
      id: db.generateId('LN'),
      applicationId: application.id,
      personalId: application.personalId,
      principal: finalAmount,
      interestRate: application.interestRate,
      termMonths: application.applyTerm,
      monthlyPayment: application.monthlyPayment,
      totalInterest: Math.round((totalPayment - finalAmount) * 100) / 100,
      totalPayment: Math.round(totalPayment * 100) / 100,
      remainingPrincipal: finalAmount,
      status: 'normal',
      disburseDate: dayjs().format('YYYY-MM-DD'),
      repaymentPlan
    };

    db.loans.push(loan);

    await notificationService.pushLoanResult(application.personalId, true, finalAmount);

    return { application, loan };
  }

  async rejectApplication(applicationId: string, approverId: string, reason: string): Promise<LoanApplication> {
    const application = db.loanApplications.find(a => a.id === applicationId);
    if (!application) {
      throw new Error('贷款申请不存在');
    }
    if (application.status !== 'pending') {
      throw new Error(`申请当前状态为${application.status}，无法退回`);
    }

    application.status = 'rejected';
    application.approverId = approverId;
    application.approveDate = dayjs().format('YYYY-MM-DD HH:mm:ss');
    application.rejectReason = reason;

    await notificationService.pushLoanResult(application.personalId, false, undefined, reason);

    return application;
  }

  getApplications(personalId?: string, status?: string) {
    return db.loanApplications.filter(a =>
      (!personalId || a.personalId === personalId) &&
      (!status || a.status === status)
    ).sort((a, b) => b.submitDate.localeCompare(a.submitDate));
  }

  getApplicationDetail(applicationId: string) {
    const app = db.loanApplications.find(a => a.id === applicationId);
    if (app && app.preAuditReport) {
      app.preAuditReport = db.preAuditReports.find(r => r.loanApplicationId === applicationId);
    }
    return app;
  }

  getLoans(personalId?: string, status?: string) {
    return db.loans.filter(l =>
      (!personalId || l.personalId === personalId) &&
      (!status || l.status === status)
    );
  }

  getLoanDetail(loanId: string) {
    return db.loans.find(l => l.id === loanId);
  }
}

export const loanService = new LoanService();
