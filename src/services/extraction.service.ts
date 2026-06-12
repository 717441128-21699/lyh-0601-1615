import dayjs from 'dayjs';
import { db } from '../database';
import { ExtractionApplication, ExtractionType } from '../types';
import { notificationService } from './notification.service';

export interface ExtractionSubmitRequest {
  personalId: string;
  extractionType: ExtractionType;
  applyAmount: number;
  materials: Record<string, string>;
}

interface ExtractionRule {
  minMonths: number;
  maxRatio: number;
  maxAmount?: number;
  description: string;
  requiredMaterials: string[];
}

const EXTRACTION_RULES: Record<ExtractionType, ExtractionRule> = {
  purchase: {
    minMonths: 6,
    maxRatio: 1.0,
    description: '购房提取',
    requiredMaterials: ['购房合同', '首付款发票', '身份证']
  },
  rent: {
    minMonths: 3,
    maxRatio: 0.5,
    maxAmount: 30000,
    description: '租房提取',
    requiredMaterials: ['租房合同', '租金发票', '无房证明']
  },
  retirement: {
    minMonths: 0,
    maxRatio: 1.0,
    description: '退休提取',
    requiredMaterials: ['退休证明', '身份证']
  },
  medical: {
    minMonths: 12,
    maxRatio: 0.8,
    maxAmount: 200000,
    description: '重大疾病提取',
    requiredMaterials: ['医院诊断证明', '医疗费用发票', '身份证']
  },
  decoration: {
    minMonths: 12,
    maxRatio: 0.3,
    maxAmount: 100000,
    description: '装修提取',
    requiredMaterials: ['装修合同', '房产证', '身份证']
  }
};

export class ExtractionService {
  calculateEligibleAmount(personalId: string, extractionType: ExtractionType): {
    eligible: number;
    maxExtractable: number;
    reasons: string[];
  } {
    const reasons: string[] = [];
    const account = db.accounts.find(a => a.ownerId === personalId && a.accountType === 'personal');
    const personal = db.personals.find(p => p.id === personalId);

    if (!account || !personal) {
      return { eligible: 0, maxExtractable: 0, reasons: ['个人账户不存在'] };
    }

    if (personal.status !== 'active') {
      return { eligible: 0, maxExtractable: 0, reasons: ['账户状态异常，当前无法办理提取'] };
    }

    const rule = EXTRACTION_RULES[extractionType];

    if (account.continuousDepositMonths < rule.minMonths) {
      reasons.push(`连续缴存时长不足，${rule.description}需连续缴存${rule.minMonths}个月，当前${account.continuousDepositMonths}个月`);
    }

    let maxExtractable = Math.floor(account.balance * rule.maxRatio * 100) / 100;
    if (rule.maxAmount && maxExtractable > rule.maxAmount) {
      maxExtractable = rule.maxAmount;
    }

    const minBalance = account.baseAmount * 3;
    if (account.balance - maxExtractable < minBalance) {
      maxExtractable = Math.max(0, account.balance - minBalance);
    }

    const eligible = reasons.length === 0 ? maxExtractable : 0;

    return { eligible, maxExtractable, reasons };
  }

  validateMaterials(extractionType: ExtractionType, materials: Record<string, string>): string[] {
    const rule = EXTRACTION_RULES[extractionType];
    const missing: string[] = [];
    for (const required of rule.requiredMaterials) {
      if (!materials[required] || materials[required].trim() === '') {
        missing.push(required);
      }
    }
    return missing;
  }

  async submitApplication(request: ExtractionSubmitRequest): Promise<{
    application: ExtractionApplication;
    rejected: boolean;
    rejectReason?: string;
  }> {
    const personal = db.personals.find(p => p.id === request.personalId);
    if (!personal) {
      throw new Error('个人信息不存在');
    }

    const missingMaterials = this.validateMaterials(request.extractionType, request.materials);
    const { eligible, reasons } = this.calculateEligibleAmount(request.personalId, request.extractionType);

    const allReasons = [...reasons];
    if (missingMaterials.length > 0) {
      allReasons.push(`缺少必备材料：${missingMaterials.join('、')}`);
    }

    if (request.applyAmount > eligible) {
      allReasons.push(`申请金额${request.applyAmount.toFixed(2)}元超过可提取额度${eligible.toFixed(2)}元`);
    }

    const rejected = allReasons.length > 0;

    const application: ExtractionApplication = {
      id: db.generateId('EA'),
      personalId: request.personalId,
      extractionType: request.extractionType,
      applyAmount: request.applyAmount,
      materials: request.materials,
      eligibleAmount: eligible,
      status: rejected ? 'rejected' : 'pending',
      submitDate: dayjs().format('YYYY-MM-DD HH:mm:ss'),
      rejectReason: rejected ? allReasons.join('；') : undefined
    };

    db.extractionApplications.push(application);

    if (rejected) {
      await notificationService.pushExtractionResult(
        request.personalId,
        false,
        undefined,
        application.rejectReason
      );
    } else {
      await notificationService.push(
        'personal', request.personalId, 'extraction',
        '提取申请已提交',
        `${personal.name}您好，您的${EXTRACTION_RULES[request.extractionType].description}申请已提交，申请金额${request.applyAmount.toFixed(2)}元，等待审批。`
      );
    }

    return {
      application,
      rejected,
      rejectReason: rejected ? application.rejectReason : undefined
    };
  }

  async approveApplication(applicationId: string, approverId: string): Promise<ExtractionApplication> {
    const application = db.extractionApplications.find(a => a.id === applicationId);
    if (!application) {
      throw new Error('提取申请不存在');
    }
    if (application.status !== 'pending') {
      throw new Error(`申请当前状态为${application.status}，无法审批`);
    }

    const account = db.accounts.find(ac => ac.ownerId === application.personalId && ac.accountType === 'personal');
    if (!account || account.balance < application.applyAmount) {
      throw new Error('账户余额不足');
    }

    application.status = 'approved';
    application.approverId = approverId;
    application.approveDate = dayjs().format('YYYY-MM-DD HH:mm:ss');

    account.balance -= application.applyAmount;
    account.totalExtracted += application.applyAmount;

    await notificationService.pushExtractionResult(application.personalId, true, application.applyAmount);

    return application;
  }

  async rejectApplication(applicationId: string, approverId: string, reason: string): Promise<ExtractionApplication> {
    const application = db.extractionApplications.find(a => a.id === applicationId);
    if (!application) {
      throw new Error('提取申请不存在');
    }
    if (application.status !== 'pending') {
      throw new Error(`申请当前状态为${application.status}，无法退回`);
    }

    application.status = 'rejected';
    application.approverId = approverId;
    application.approveDate = dayjs().format('YYYY-MM-DD HH:mm:ss');
    application.rejectReason = reason;

    await notificationService.pushExtractionResult(application.personalId, false, undefined, reason);

    return application;
  }

  getApplications(personalId?: string, status?: string) {
    return db.extractionApplications.filter(a =>
      (!personalId || a.personalId === personalId) &&
      (!status || a.status === status)
    ).sort((a, b) => b.submitDate.localeCompare(a.submitDate));
  }

  getApplicationDetail(applicationId: string) {
    return db.extractionApplications.find(a => a.id === applicationId);
  }

  getExtractionRules() {
    return Object.entries(EXTRACTION_RULES).map(([type, rule]) => ({
      type,
      ...rule
    }));
  }
}

export const extractionService = new ExtractionService();
