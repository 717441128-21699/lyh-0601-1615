import dayjs from 'dayjs';
import { db } from '../database';
import { DepositDeclaration, DepositRecord } from '../types';
import { getConfig } from '../utils/response';
import { notificationService } from './notification.service';

export interface DepositItem {
  personalId: string;
  baseAmount: number;
  personalRatio: number;
  unitRatio: number;
}

export interface DeclarationSubmitRequest {
  unitId: string;
  period: string;
  items: DepositItem[];
}

export class DepositService {
  private config = getConfig();

  validateBaseAmount(baseAmount: number): { valid: boolean; message?: string } {
    if (baseAmount < this.config.MIN_BASE_AMOUNT) {
      return { valid: false, message: `缴存基数${baseAmount}低于最低标准${this.config.MIN_BASE_AMOUNT}元` };
    }
    if (baseAmount > this.config.MAX_BASE_AMOUNT) {
      return { valid: false, message: `缴存基数${baseAmount}超过最高标准${this.config.MAX_BASE_AMOUNT}元` };
    }
    return { valid: true };
  }

  validateRatio(ratio: number, type: 'personal' | 'unit'): { valid: boolean; message?: string } {
    if (ratio < this.config.MIN_RATIO || ratio > this.config.MAX_RATIO) {
      return { valid: false, message: `${type === 'personal' ? '个人' : '单位'}缴存比例${(ratio * 100).toFixed(1)}%不在${(this.config.MIN_RATIO * 100).toFixed(0)}%-${(this.config.MAX_RATIO * 100).toFixed(0)}%范围内` };
    }
    return { valid: true };
  }

  calculateAmount(baseAmount: number, personalRatio: number, unitRatio: number) {
    const personalAmount = Math.round(baseAmount * personalRatio * 100) / 100;
    const unitAmount = Math.round(baseAmount * unitRatio * 100) / 100;
    return {
      personalAmount,
      unitAmount,
      totalAmount: Math.round((personalAmount + unitAmount) * 100) / 100
    };
  }

  async submitDeclaration(request: DeclarationSubmitRequest): Promise<{ declaration: DepositDeclaration; errors?: string[] }> {
    const errors: string[] = [];
    const records: DepositRecord[] = [];
    let totalEmployees = 0;
    let totalBaseAmount = 0;
    let totalAmount = 0;

    const unit = db.units.find(u => u.id === request.unitId);
    if (!unit) {
      throw new Error('单位不存在');
    }

    for (const item of request.items) {
      const personal = db.personals.find(p => p.id === item.personalId);
      if (!personal || personal.unitId !== request.unitId) {
        errors.push(`职工${item.personalId}不属于该单位或不存在`);
        continue;
      }

      const baseCheck = this.validateBaseAmount(item.baseAmount);
      if (!baseCheck.valid) {
        errors.push(`职工${personal.name}: ${baseCheck.message}`);
        continue;
      }

      const personalRatioCheck = this.validateRatio(item.personalRatio, 'personal');
      if (!personalRatioCheck.valid) {
        errors.push(`职工${personal.name}: ${personalRatioCheck.message}`);
        continue;
      }

      const unitRatioCheck = this.validateRatio(item.unitRatio, 'unit');
      if (!unitRatioCheck.valid) {
        errors.push(`职工${personal.name}: ${unitRatioCheck.message}`);
        continue;
      }

      const amounts = this.calculateAmount(item.baseAmount, item.personalRatio, item.unitRatio);

      const record: DepositRecord = {
        id: db.generateId('DR'),
        unitId: request.unitId,
        personalId: item.personalId,
        period: request.period,
        baseAmount: item.baseAmount,
        personalRatio: item.personalRatio,
        unitRatio: item.unitRatio,
        personalAmount: amounts.personalAmount,
        unitAmount: amounts.unitAmount,
        totalAmount: amounts.totalAmount,
        status: 'pending',
        submitDate: dayjs().format('YYYY-MM-DD HH:mm:ss')
      };

      records.push(record);
      totalEmployees++;
      totalBaseAmount += item.baseAmount;
      totalAmount += amounts.totalAmount;
    }

    const declaration: DepositDeclaration = {
      id: db.generateId('DD'),
      unitId: request.unitId,
      period: request.period,
      totalEmployees,
      totalBaseAmount,
      totalAmount: Math.round(totalAmount * 100) / 100,
      records,
      status: errors.length > 0 ? 'rejected' : 'pending',
      submitDate: dayjs().format('YYYY-MM-DD HH:mm:ss'),
      rejectReason: errors.length > 0 ? errors.join('；') : undefined
    };

    db.depositDeclarations.push(declaration);
    records.forEach(r => db.depositRecords.push(r));

    if (errors.length === 0) {
      await notificationService.push(
        'unit', request.unitId, 'deposit',
        '缴存申报已提交',
        `${unit.name}您好，${request.period}月公积金缴存申报已成功提交，合计${totalEmployees}人，总金额${totalAmount.toFixed(2)}元，等待审批。`
      );
    }

    return { declaration, errors: errors.length > 0 ? errors : undefined };
  }

  async confirmDeclaration(declarationId: string): Promise<DepositDeclaration> {
    const declaration = db.depositDeclarations.find(d => d.id === declarationId);
    if (!declaration) {
      throw new Error('缴存申报不存在');
    }
    if (declaration.status !== 'pending') {
      throw new Error(`缴存申报当前状态为${declaration.status}，无法确认`);
    }

    declaration.status = 'approved';
    declaration.approveDate = dayjs().format('YYYY-MM-DD HH:mm:ss');

    for (const record of declaration.records) {
      record.status = 'confirmed';
      record.confirmDate = dayjs().format('YYYY-MM-DD HH:mm:ss');

      const personalAccount = db.accounts.find(a => a.ownerId === record.personalId && a.accountType === 'personal');
      if (personalAccount) {
        personalAccount.balance += record.totalAmount;
        personalAccount.baseAmount = record.baseAmount;
        personalAccount.personalRatio = record.personalRatio;
        personalAccount.unitRatio = record.unitRatio;
        personalAccount.totalDeposited += record.totalAmount;
        personalAccount.lastDepositDate = dayjs().format('YYYY-MM-DD');
        personalAccount.continuousDepositMonths++;
      }

      const unitAccount = db.accounts.find(a => a.ownerId === declaration.unitId && a.accountType === 'unit');
      if (unitAccount) {
        unitAccount.balance += record.totalAmount;
        unitAccount.totalDeposited += record.totalAmount;
        unitAccount.lastDepositDate = dayjs().format('YYYY-MM-DD');
      }

      if (record.personalId) {
        await notificationService.pushDepositSuccess('personal', record.personalId, record.totalAmount, declaration.period);
      }
    }

    await notificationService.pushDepositSuccess('unit', declaration.unitId, declaration.totalAmount, declaration.period);

    return declaration;
  }

  getDeclarations(unitId?: string, status?: string) {
    return db.depositDeclarations.filter(d =>
      (!unitId || d.unitId === unitId) &&
      (!status || d.status === status)
    ).sort((a, b) => b.submitDate.localeCompare(a.submitDate));
  }

  getDeclarationDetail(declarationId: string) {
    return db.depositDeclarations.find(d => d.id === declarationId);
  }

  getDepositRecords(personalId: string, limit: number = 12) {
    return db.depositRecords
      .filter(r => r.personalId === personalId && r.status === 'confirmed')
      .sort((a, b) => b.period.localeCompare(a.period))
      .slice(0, limit);
  }
}

export const depositService = new DepositService();
